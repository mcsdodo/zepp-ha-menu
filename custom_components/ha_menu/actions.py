"""POST /api/ha_menu/call: the steps of DESIGN.md 4.6.

Replay table, in-flight guard, confirm, PIN, the per-domain service, the
shielded call, the toggle wait, the event ha_menu_action.

Steps 4 to 8 run with no await between the replay check and the insert of
the guard and replay entries, so 2 requests cannot both pass.
"""

from __future__ import annotations

import asyncio
import hmac
from collections.abc import Callable
from dataclasses import dataclass, field
import logging
import re
from typing import TYPE_CHECKING, Any

import probatio as vol

from homeassistant.core import Context, Event, EventStateChangedData, HomeAssistant, State, callback
from homeassistant.exceptions import HomeAssistantError, TemplateError
from homeassistant.helpers.event import async_track_state_change_event

from . import clock
from .const import (
    ACTION_DETAIL_MAX,
    API,
    API_MIN,
    BUDGET_DEFAULT_MS,
    BUDGET_MAX_MS,
    BUDGET_MIN_MS,
    BUSY_MIN_MS,
    CALL_TYPES,
    CONF_TOGGLE_WAIT_S,
    DEADLINE_MARGIN_S,
    EVENT_ACTION,
    GUARD_EXTRA_S,
    RE_ID,
    RE_REQUEST_ID,
    REPLAY_LIFE_S,
    TOGGLE_WAIT_MARGIN_S,
)
from .domains import (
    COVER_DOMAINS,
    SELECT_DOMAINS,
    cover_buttons,
    domain_of,
    is_on,
    level_call,
    level_spec,
    level_value_ok,
    result_is_late,
    select_options,
    toggle_service,
)
from .pin import PinResult
from .render import Renderer, phone_item, truth
from .schema import item_arev

if TYPE_CHECKING:
    from .runtime import HaMenuRuntime

_LOGGER = logging.getLogger(__name__)

Answer = tuple[int, dict[str, Any]]
RE_AREV = re.compile(r"^[0-9a-f]{8}\Z")
_REFUSED = object()


def error(status: int, code: str, message: str, **extra: Any) -> Answer:
    """An error answer in the shape of HA json_message plus extra fields."""
    body: dict[str, Any] = {"message": message, "code": code}
    body.update(extra)
    return status, body


def bad_request(message: str = "Bad request") -> Answer:
    return error(400, "bad_request", message)


@dataclass
class CallRequest:
    """One parsed POST /call body (DESIGN.md 4.6 step 1)."""

    user_id: str
    user_name: str
    item_id: str
    arev: str
    request_id: str
    budget_ms: int
    received: float
    on: bool | None = None
    confirmed: bool = False
    pin: str | None = None
    value: Any = None
    option: Any = None
    button: Any = None
    fields: set[str] = field(default_factory=set)

    @property
    def deadline(self) -> float:
        """received + budget_ms - 250 ms, in clock.monotonic() seconds."""
        return self.received + self.budget_ms / 1000 - DEADLINE_MARGIN_S


def clamp_budget(value: Any, low: int = BUDGET_MIN_MS) -> int:
    """budget_ms clamped to 1000 to 6500; a missing or wrong value is 6000 (4.2)."""
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value:
        return BUDGET_DEFAULT_MS
    return int(min(max(value, low), BUDGET_MAX_MS))


def parse_call(data: Any, user_id: str, user_name: str, received: float, budget_min_ms: int = BUDGET_MIN_MS) -> CallRequest | Answer:
    """Step 1. Return a CallRequest or a 400 answer."""
    if not isinstance(data, dict):
        return bad_request("The body is not a JSON object")
    item_id, arev, request_id = data.get("id"), data.get("arev"), data.get("request_id")
    if not isinstance(item_id, str) or not RE_ID.match(item_id):
        return bad_request("Missing or wrong id")
    if not isinstance(arev, str) or not RE_AREV.match(arev):
        return bad_request("Missing or wrong arev")
    if not isinstance(request_id, str) or not RE_REQUEST_ID.match(request_id):
        return bad_request("Missing or wrong request_id")
    on = data.get("on")
    pin = data.get("pin")
    return CallRequest(
        user_id=user_id,
        user_name=user_name,
        item_id=item_id,
        arev=arev,
        request_id=request_id,
        budget_ms=clamp_budget(data.get("budget_ms"), budget_min_ms),
        received=received,
        on=on if isinstance(on, bool) else None,
        confirmed=data.get("confirmed") is True,
        pin=pin if isinstance(pin, str) else None,
        value=data.get("value"),
        option=data.get("option"),
        button=data.get("button"),
        fields=set(data),
    )


@dataclass
class ReplayEntry:
    item_id: str
    item: dict[str, Any]
    created: float
    future: asyncio.Future[Any]
    final: Answer | None = None


@dataclass
class GuardEntry:
    future: asyncio.Future[Any]
    start: float
    max_life: float
    deadline: float


@dataclass
class Resolved:
    """Step 11: the service to call."""

    domain: str
    service: str
    data: dict[str, Any]
    target: dict[str, Any] | None
    sent_on: bool | None = None  # toggle: the on the watch sent, else the on now


def is_wrong_code(exc: BaseException) -> bool:
    """A wrong-code error of DESIGN.md 4.6 step 12."""
    if not isinstance(exc, HomeAssistantError):
        return False
    key = exc.translation_key or ""
    domain = exc.translation_domain or ""
    if key == "invalid_code":
        return True
    return domain in ("alarm_control_panel", "lock") and (key.startswith("code") or key == "add_default_code")


def _detail(exc: BaseException) -> str:
    text = str(exc) or type(exc).__name__
    return text[:ACTION_DETAIL_MAX]


def _phone_detail(exc: BaseException) -> str:
    """The `detail` of 502 action_failed for the phone (DESIGN.md 4.6 step 12).

    Only an HA error (or a schema error) gives its text. Another exception
    gives its class name: its text can hold a host address or a path. The
    full text goes to the HA log.
    """
    if isinstance(exc, (HomeAssistantError, vol.Invalid)):
        return _detail(exc)
    return type(exc).__name__[:ACTION_DETAIL_MAX]


class CallManager:
    """The replay table and the in-flight guard of one entry."""

    def __init__(self, hass: HomeAssistant, runtime: HaMenuRuntime) -> None:
        self.hass = hass
        self.runtime = runtime
        self.replay: dict[tuple[str, str], ReplayEntry] = {}
        self.guard: dict[str, GuardEntry] = {}
        self.tasks: set[asyncio.Task[Any]] = set()
        # Tests make this lower, so a `pending` test does not wait 1 s.
        self.budget_min_ms = BUDGET_MIN_MS

    # ---------------------------------------------------------------- helpers

    def _purge(self) -> None:
        now = clock.monotonic()
        for key in [k for k, e in self.replay.items() if now - e.created > REPLAY_LIFE_S]:
            self.replay.pop(key)

    def _record_now(self, item: dict[str, Any]) -> dict[str, Any]:
        return self.runtime.renderer.render_fresh(item, self.runtime.menu_store.rev)

    @staticmethod
    def _replayed(answer: Answer) -> Answer:
        status, body = answer
        body = dict(body)
        body["replay"] = True
        return status, body

    def check_type_fields(self, item: dict[str, Any], req_value: Any, req_option: Any, req_button: Any) -> Answer | None:
        """Step 7: the type can run, and its field is right."""
        itype = item.get("type")
        if itype not in CALL_TYPES:
            return error(400, "no_action", f"The type {itype} has no action")
        entity = item.get("entity", "")
        state = self.hass.states.get(entity) if entity else None
        if itype == "level":
            spec = level_spec(self.hass, item, state)
            if isinstance(req_value, bool) or not isinstance(req_value, (int, float)) or not level_value_ok(spec, req_value):
                return error(422, "bad_value", "The value is not in the range or not on the step")
        elif itype == "select":
            if not isinstance(req_option, str) or req_option not in select_options(state):
                return error(422, "bad_value", "The option is not in the list")
        elif itype == "cover":
            if req_button not in cover_buttons(item):
                return error(422, "bad_value", "The button is not in buttons")
        return None

    def confirm_needed(self, item: dict[str, Any]) -> str | None:
        """Step 9: the confirm text when the item needs a confirm now, else None."""
        confirm = item.get("confirm")
        if item.get("type") not in ("action", "toggle", "cover") or not isinstance(confirm, dict):
            return None
        when = confirm.get("when") or ""
        if when:
            renderer = self.runtime.renderer
            try:
                result = renderer.template(when).async_render(parse_result=False)
                needed = truth(result)
            except Exception:  # noqa: BLE001 - a when that fails counts as true
                needed = True
            if not needed:
                return None
        return confirm.get("text") or f"{item.get('name', '')}?"

    def resolve(
        self,
        item: dict[str, Any],
        *,
        user_id: str,
        user_name: str,
        on: bool | None,
        value: Any,
        option: Any,
        button: Any,
        code: str | None,
        renderer: Renderer | None = None,
        admin: bool = False,
    ) -> Resolved | Answer:
        """Step 11: the service of the item (DESIGN.md 6.6) and its data.

        A refusal of step 11 gives the phone a fixed message (DESIGN.md 4.1:
        message is for logs). The template error text and the action name go
        to the log. admin True (ha_menu/test_call): the message has them.
        """
        renderer = renderer or self.runtime.renderer

        def refused(code_: str, phone_text: str, text: str) -> Answer:
            if admin:
                return error(422, code_, text)
            _LOGGER.warning("Call of item %s: %s", item.get("id"), text)
            return error(422, code_, phone_text)
        itype = item["type"]
        entity = item.get("entity", "")
        state: State | None = self.hass.states.get(entity) if entity else None
        target: dict[str, Any] | None = {"entity_id": entity} if entity else None
        data: dict[str, Any] = {}
        sent_on: bool | None = None
        if itype == "action":
            tap = item.get("tap") or {}
            variables = {"item_id": item["id"], "user_id": user_id, "user_name": user_name}
            try:
                target = renderer.render_value(tap["target"], variables) if "target" in tap else None
                data = renderer.render_value(tap.get("data") or {}, variables)
            except TemplateError as exc:
                return refused("template_error", "Template error", _detail(exc))
            except Exception as exc:  # noqa: BLE001
                return refused("template_error", "Template error", _detail(exc))
            if not isinstance(data, dict):
                return refused("template_error", "Template error", "data is not an object")
            if target is not None and not isinstance(target, dict):
                return refused("template_error", "Template error", "target is not an object")
            action = tap.get("action", "")
        elif itype == "toggle":
            sent_on = on if on is not None else is_on(entity, state)
            action = toggle_service(entity, sent_on)
        elif itype == "cover":
            action = COVER_DOMAINS[domain_of(entity)][button]
        elif itype == "level":
            action, data = level_call(entity, value)
        elif itype == "select":
            action = SELECT_DOMAINS[domain_of(entity)]["service"]
            data = {"option": option}
        else:  # pragma: no cover - step 7 refused it
            return error(400, "no_action", "No action")
        if code is not None:
            pin = item.get("pin") or {}
            data = {**data, pin.get("field", "code"): code}
        domain, _, service = action.partition(".")
        if not self.hass.services.has_service(domain, service):
            return refused("no_service", "No such action", f"The action {action} does not exist")
        return Resolved(domain, service, data, target, sent_on)

    async def _toggle_wait(self, entity: str, sent_on: bool, until: float) -> None:
        """Step 13: wait until the on of the entity differs from sent_on."""
        # The wait ends TOGGLE_WAIT_MARGIN_S before the deadline, so the task is
        # done before the handler stops waiting for it (no `pending` by timer order).
        wait_s = min(
            float(self.runtime.options[CONF_TOGGLE_WAIT_S]),
            until - TOGGLE_WAIT_MARGIN_S - clock.monotonic(),
        )
        if wait_s <= 0 or is_on(entity, self.hass.states.get(entity)) != sent_on:
            return
        changed = asyncio.Event()

        @callback
        def _changed(event: Event[EventStateChangedData]) -> None:
            if is_on(entity, event.data["new_state"]) != sent_on:
                changed.set()

        unsub = async_track_state_change_event(self.hass, [entity], _changed)
        try:
            async with asyncio.timeout(wait_s):
                await changed.wait()
        except TimeoutError:
            pass
        finally:
            unsub()

    async def _execute(
        self,
        item: dict[str, Any],
        resolved: Resolved,
        context: Context,
        deadline: float,
        pin_mode: str | None,
        record: Callable[[dict[str, Any]], dict[str, Any]] | None = None,
        admin: bool = False,
    ) -> Answer:
        """The task of step 12, with step 13 and 14. It never raises.

        record: the render of the answer record; default the shared renderer.
        admin: ha_menu/test_call, which gets the full error text (step 11).
        """
        try:
            await self.hass.services.async_call(
                resolved.domain,
                resolved.service,
                resolved.data,
                blocking=True,
                context=context,
                target=resolved.target,
            )
        except Exception as exc:  # noqa: BLE001 - each failure is an answer
            if pin_mode == "code" and is_wrong_code(exc):
                res = await self.runtime.pins.async_wrong(item["id"])
                return self.pin_answer(res)
            if not isinstance(exc, (HomeAssistantError, vol.Invalid)):
                _LOGGER.exception("HA Menu: the action of %s failed", item.get("id"))
            detail = _detail(exc) if admin else _phone_detail(exc)
            return error(502, "action_failed", detail, detail=detail)
        if pin_mode == "code":
            await self.runtime.pins.async_good(item["id"])
        if item.get("type") == "toggle" and resolved.sent_on is not None:
            await self._toggle_wait(item["entity"], resolved.sent_on, deadline)
            if result_is_late(item["entity"], self.hass.states.get(item["entity"]), resolved.sent_on):
                # A slow motor. No `pending` here gives "unchanged" on the watch,
                # and the next tap can then undo the action (DESIGN.md 4.6).
                return 200, {"ok": True, "pending": True, "item": (record or self._record_now)(item)}
        return 200, {"ok": True, "item": (record or self._record_now)(item)}

    @staticmethod
    def pin_answer(res: PinResult) -> Answer:
        if res.status == "not_set":
            return error(412, "pin_not_set", "Set the PIN of this item in HA")
        if res.status == "locked":
            return error(423, "pin_locked", "The item is locked", retry_after_s=res.retry_after_s)
        return error(406, "pin_wrong", "Wrong PIN", tries_left=res.tries_left)

    @staticmethod
    def result_kind(answer: Answer) -> str:
        """The `result` of the event ha_menu_action for the answer of a done task."""
        status, body = answer
        if status != 200:
            return "failed"
        return "pending" if body.get("pending") else "ok"

    def _fire(self, item: dict[str, Any], user_id: str, request_id: str | None, result: str, context: Context, test: bool = False) -> None:
        data: dict[str, Any] = {
            "item_id": item["id"],
            "name": item.get("name", ""),
            "type": item.get("type"),
            "user_id": user_id,
            "request_id": request_id,
            "result": result,
        }
        if test:
            data["test"] = True
        self.hass.bus.async_fire(EVENT_ACTION, data, context=context)

    # ---------------------------------------------------------------- the call

    async def async_call(self, req: CallRequest) -> Answer:
        """Steps 4 to 15 for one parsed and allowed request."""
        while True:
            self._purge()
            key = (req.user_id, req.request_id)
            entry = self.replay.get(key)
            if entry is None:
                return await self._first(req, key)
            # Step 4: replay.
            if entry.item_id != req.item_id:
                return bad_request("The request_id belongs to another item")
            if entry.final is not None:
                return self._replayed(entry.final)
            remaining = req.deadline - clock.monotonic()
            try:
                async with asyncio.timeout(max(remaining, 0)):
                    result = await asyncio.shield(entry.future)
            except TimeoutError:
                return 200, {"ok": True, "pending": True, "item": self._record_now(entry.item), "replay": True}
            if result is _REFUSED:
                continue  # the first request was refused in steps 9 to 11: check again
            return self._replayed(result)

    async def _first(self, req: CallRequest, key: tuple[str, str]) -> Answer:
        runtime = self.runtime
        menu = runtime.menu_store.menu
        # Step 5.
        item = phone_item(menu, req.item_id)
        if item is None:
            return error(410, "unknown_item", "No such item")
        # Step 6.
        if not hmac.compare_digest(item_arev(item, runtime.secrets.arev_key), req.arev):
            return error(409, "stale_item", "The item changed", rev=runtime.menu_store.rev)
        # Step 7.
        refused = self.check_type_fields(item, req.value, req.option, req.button)
        if refused is not None:
            return refused
        # Step 8: the in-flight guard. No await from step 4 to here.
        gkey = f"{item['id']}:stop" if item["type"] == "cover" and req.button == "stop" else item["id"]
        now = clock.monotonic()
        held = self.guard.get(gkey)
        if held is not None:
            age = now - held.start
            if age < held.max_life:
                retry = max(BUSY_MIN_MS, int((held.deadline - now) * 1000))
                return error(429, "busy", "A call of this item still runs", retry_after_ms=retry)
            _LOGGER.warning("call of %s still runs after %d s", item["id"], int(age))
        future: asyncio.Future[Any] = self.hass.loop.create_future()
        guard_entry = GuardEntry(future, now, req.budget_ms / 1000 + GUARD_EXTRA_S, req.deadline)
        self.guard[gkey] = guard_entry
        self.replay[key] = ReplayEntry(item["id"], item, now, future)

        def release() -> None:
            if self.guard.get(gkey) is guard_entry:
                self.guard.pop(gkey)
            entry = self.replay.get(key)
            if entry is not None and entry.future is future:
                self.replay.pop(key)
            if not future.done():
                future.set_result(_REFUSED)

        try:
            refused, resolved, pin_mode = await self._checks(item, req)
        except BaseException:
            release()
            raise
        if refused is not None:
            release()
            return refused
        assert resolved is not None
        return await self._run(item, req, key, gkey, guard_entry, future, resolved, pin_mode)

    async def _checks(self, item: dict[str, Any], req: CallRequest) -> tuple[Answer | None, Resolved | None, str | None]:
        """Steps 9 to 11."""
        # Step 9: confirm.
        text = self.confirm_needed(item)
        if text is not None and not req.confirmed:
            return error(428, "confirm_required", "Confirm first", confirm=text), None, None
        # Step 10: PIN.
        pin = item.get("pin") if item.get("type") in ("action", "toggle", "cover") else None
        pin_mode = pin.get("mode") if isinstance(pin, dict) else None
        code: str | None = None
        if pin_mode == "check":
            res = await self.runtime.pins.async_check(item["id"], req.pin)
            if res.status != "ok":
                return self.pin_answer(res), None, None
        elif pin_mode == "code":
            res = self.runtime.pins.check_code_mode(item["id"], req.pin)
            if res.status != "ok":
                return self.pin_answer(res), None, None
            code = req.pin
        # Step 11.
        resolved = self.resolve(
            item,
            user_id=req.user_id,
            user_name=req.user_name,
            on=req.on,
            value=req.value,
            option=req.option,
            button=req.button,
            code=code,
        )
        if not isinstance(resolved, Resolved):
            return resolved, None, None
        return None, resolved, pin_mode

    async def _run(
        self,
        item: dict[str, Any],
        req: CallRequest,
        key: tuple[str, str],
        gkey: str,
        guard_entry: GuardEntry,
        future: asyncio.Future[Any],
        resolved: Resolved,
        pin_mode: str | None,
    ) -> Answer:
        """Steps 12 to 15."""
        context = Context(user_id=req.user_id)
        task = self.hass.async_create_background_task(
            self._execute(item, resolved, context, req.deadline, pin_mode),
            f"ha_menu call {item['id']}",
        )
        self.tasks.add(task)

        def done(t: asyncio.Task[Answer]) -> None:
            self.tasks.discard(t)
            if t.cancelled():
                answer = error(502, "action_failed", "cancelled", detail="cancelled")
            elif (exc := t.exception()) is not None:
                answer = error(502, "action_failed", _phone_detail(exc), detail=_phone_detail(exc))
            else:
                answer = t.result()
            if self.guard.get(gkey) is guard_entry:
                self.guard.pop(gkey)
            entry = self.replay.get(key)
            if entry is not None and entry.future is future:
                entry.final = answer
            if not future.done():
                future.set_result(answer)

        task.add_done_callback(done)
        result_kind = "pending"
        try:
            remaining = max(req.deadline - clock.monotonic(), 0)
            finished, _ = await asyncio.wait({task}, timeout=remaining)
            if finished:
                result_kind = self.result_kind(task.result())
                return task.result()
            return 200, {"ok": True, "pending": True, "item": self._record_now(item)}
        finally:
            self._fire(item, req.user_id, req.request_id, result_kind, context)

    # ---------------------------------------------------------------- ha_menu/test_call

    async def async_run_direct(
        self,
        item: dict[str, Any],
        *,
        user_id: str,
        user_name: str,
        value: Any = None,
        option: Any = None,
        button: Any = None,
        pin: str | None = None,
        budget_ms: int = BUDGET_DEFAULT_MS,
        test: bool = True,
    ) -> tuple[Answer, bool, float]:
        """Steps 7 and 11 to 14 with no confirm, no PIN check, no replay, no guard.

        For ha_menu/test_call (DESIGN.md 5.2): the item is a draft. It renders
        with its own Renderer, so a draft record never goes into the shared
        cache or the render stats. In PIN mode code the digits go into the
        data, but a wrong code does not count for the lockout (502).
        Returns (answer, pending, duration_ms). Fires ha_menu_action with
        "test": true.
        """
        start = clock.monotonic()
        refused = self.check_type_fields(item, value, option, button)
        if refused is not None:
            return refused, False, 0.0
        renderer = Renderer(self.hass, self.runtime.pins.locked_left)

        def record(it: dict[str, Any]) -> dict[str, Any]:
            return renderer.render_item(it)[0]

        pin_cfg = item.get("pin") if isinstance(item.get("pin"), dict) else {}
        code = pin if pin_cfg.get("mode") == "code" and isinstance(pin, str) else None
        resolved = self.resolve(
            item, user_id=user_id, user_name=user_name, on=None, value=value, option=option, button=button,
            code=code, renderer=renderer, admin=True,
        )
        if not isinstance(resolved, Resolved):
            return resolved, False, 0.0
        context = Context(user_id=user_id)
        deadline = start + clamp_budget(budget_ms) / 1000 - DEADLINE_MARGIN_S
        task = self.hass.async_create_background_task(
            self._execute(item, resolved, context, deadline, None, record, admin=True), f"ha_menu test {item.get('id')}"
        )
        finished, _ = await asyncio.wait({task}, timeout=max(deadline - clock.monotonic(), 0))
        duration = (clock.monotonic() - start) * 1000
        if finished:
            kind = self.result_kind(task.result())
            self._fire(item, user_id, None, kind, context, test=test)
            return task.result(), kind == "pending", duration
        self._fire(item, user_id, None, "pending", context, test=test)
        return (200, {"ok": True, "pending": True, "item": record(item)}), True, duration

    def api_answer(self) -> dict[str, int]:
        return {"api": API, "api_min": API_MIN}


__all__ = ["Answer", "CallManager", "CallRequest", "clamp_budget", "error", "parse_call"]
