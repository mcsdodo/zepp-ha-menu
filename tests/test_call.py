"""POST /api/ha_menu/call: each status and code of DESIGN.md 4.6."""

from __future__ import annotations

import asyncio
import itertools
import logging
from datetime import timedelta
from typing import Any
from unittest.mock import patch

import pytest
import voluptuous as vol

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry, MockUser, async_capture_events, async_fire_time_changed

from custom_components.ha_menu.const import EVENT_ACTION
from custom_components.ha_menu.runtime import HaMenuRuntime
from custom_components.ha_menu.schema import item_arev

from .conftest import ServiceLog, save_menu

ECHO_DATA = {
    "door_id": 1,
    "n": "{{ 1 }}",
    "s": "plain",
    "mode": "{{ 'away' if is_state('input_boolean.guest_mode', 'off') else 'home' }}",
    "who": "{{ user_name }}",
    "item": "{{ item_id }}",
    "list": ["{{ 2 }}", "x"],
}

CALL_MENU: dict[str, Any] = {
    "version": 1,
    "title": "Calls",
    "chips": [],
    "card": {"tiles": [], "title": ""},
    "items": [
        {
            "id": "door01", "type": "toggle", "name": "Front door", "entity": "lock.front_door",
            "confirm": {"text": "Unlock?", "when": "{{ is_state('lock.front_door', 'locked') }}"},
        },
        {"id": "bed001", "type": "toggle", "name": "Bed", "entity": "light.bed_light"},
        {
            "id": "echo01", "type": "action", "name": "Echo",
            "tap": {"action": "test.echo", "target": {"entity_id": "light.bed_light"}, "data": ECHO_DATA},
        },
        {"id": "slow01", "type": "action", "name": "Slow", "tap": {"action": "test.slow"}},
        {"id": "badtp1", "type": "action", "name": "Bad", "tap": {"action": "test.echo", "data": {"x": "{{ 1 / 0 }}"}}},
        {"id": "nosvc1", "type": "action", "name": "None", "tap": {"action": "nothing.here"}},
        {"id": "conf01", "type": "action", "name": "Sure", "tap": {"action": "test.echo"}, "confirm": {}},
        {"id": "cov001", "type": "cover", "name": "Garage", "entity": "cover.garage_door"},
        {"id": "cov002", "type": "cover", "name": "Window", "entity": "cover.kitchen_window", "buttons": ["open", "close"]},
        {"id": "lvl001", "type": "level", "name": "Light", "entity": "light.kitchen_lights", "level": {"min": 5, "max": 100, "step": 10}},
        {"id": "lvl002", "type": "level", "name": "AC", "entity": "climate.hvac"},
        {"id": "lvl003", "type": "level", "name": "Light 2", "entity": "light.kitchen_lights"},
        {"id": "sel001", "type": "select", "name": "Speed", "entity": "select.speed"},
        {"id": "inf001", "type": "info", "name": "Info"},
        {"id": "app001", "type": "app", "name": "Music", "app": {"target": "music"}},
        {"id": "grp001", "type": "group", "name": "G", "items": [
            {"id": "chd001", "type": "toggle", "name": "Deco", "entity": "switch.decorative_lights"},
        ]},
        {"id": "hgr001", "type": "group", "name": "H", "hidden": True, "items": [
            {"id": "hch001", "type": "action", "name": "X", "tap": {"action": "test.echo"}},
        ]},
        {"id": "hid001", "type": "action", "name": "Hidden", "hidden": True, "tap": {"action": "test.echo"}},
        {"id": "pin001", "type": "action", "name": "Pin", "tap": {"action": "test.echo"}, "pin": {"mode": "check"}},
        {
            "id": "alm001", "type": "action", "name": "Disarm",
            "tap": {"action": "alarm_control_panel.alarm_disarm", "target": {"entity_id": "alarm_control_panel.house"}},
            "pin": {"mode": "code", "field": "code"},
        },
        {"id": "pcd001", "type": "action", "name": "Code", "tap": {"action": "test.echo"}, "pin": {"mode": "code", "field": "pass"}},
        {"id": "lck001", "type": "toggle", "name": "Lock", "entity": "lock.front_door", "pin": {"mode": "code"}},
    ],
}

_ids = itertools.count()


def rid() -> str:
    return f"9f03a1c2-test-{next(_ids):06d}"


def find(item_id: str) -> dict[str, Any]:
    def walk(items: list[dict[str, Any]]) -> Any:
        for item in items:
            if item["id"] == item_id:
                return item
            if "items" in item:
                hit = walk(item["items"])
                if hit:
                    return hit
        return None

    return walk(CALL_MENU["items"])


# The arev key of the runtime of the test (the calls fixture sets it).
AREV_KEY: list[bytes] = [b""]


def body(item_id: str, **extra: Any) -> dict[str, Any]:
    out = {"id": item_id, "arev": item_arev(find(item_id), AREV_KEY[0]), "request_id": rid()}
    out.update(extra)
    return out


@pytest.fixture
async def calls(hass: HomeAssistant, runtime: HaMenuRuntime, entry: MockConfigEntry) -> HaMenuRuntime:
    """The call menu saved, a manual alarm with the code 1234, a short toggle wait."""
    assert await async_setup_component(
        hass,
        "alarm_control_panel",
        {"alarm_control_panel": [{"platform": "manual", "name": "house", "code": "1234", "arming_time": 0}]},
    )
    await hass.async_block_till_done()
    hass.config_entries.async_update_entry(entry, options={**entry.options, "toggle_wait_s": 0.3})
    await save_menu(runtime, CALL_MENU)
    AREV_KEY[0] = runtime.secrets.arev_key
    return runtime


async def post(client: Any, data: Any) -> tuple[int, dict[str, Any]]:
    resp = await client.post("/api/ha_menu/call", json=data)
    return resp.status, await resp.json()


# ---------------------------------------------------------------- step 1 to 7


@pytest.mark.parametrize(
    "data",
    [
        None,
        [],
        {"arev": "a1b2c3d4", "request_id": "abcdefgh"},
        {"id": "BAD", "arev": "a1b2c3d4", "request_id": "abcdefgh"},
        {"id": "bed001", "arev": "XYZ", "request_id": "abcdefgh"},
        {"id": "bed001", "arev": "a1b2c3d4", "request_id": "short"},
        {"id": "bed001", "arev": "a1b2c3d4", "request_id": "bad id with spaces"},
    ],
)
async def test_400_bad_request(phone: Any, calls: HaMenuRuntime, data: Any) -> None:
    status, answer = await post(phone, data)
    assert (status, answer["code"]) == (400, "bad_request")


async def test_400_bad_json(phone: Any, calls: HaMenuRuntime) -> None:
    resp = await phone.post("/api/ha_menu/call", data=b"{nope", headers={"Content-Type": "application/json"})
    assert resp.status == 400
    assert (await resp.json())["code"] == "bad_request"


@pytest.mark.parametrize("item_id", ["zzzzzz", "hid001", "hch001"])
async def test_410_unknown_or_hidden(phone: Any, calls: HaMenuRuntime, item_id: str) -> None:
    status, answer = await post(phone, {"id": item_id, "arev": "a1b2c3d4", "request_id": rid()})
    assert (status, answer["code"]) == (410, "unknown_item")


async def test_409_stale_item(phone: Any, calls: HaMenuRuntime) -> None:
    status, answer = await post(phone, body("bed001", arev="00000000"))
    assert (status, answer) == (409, {"message": "The item changed", "code": "stale_item", "rev": calls.menu_store.rev})


@pytest.mark.parametrize("item_id", ["inf001", "app001", "grp001"])
async def test_400_no_action(phone: Any, calls: HaMenuRuntime, item_id: str) -> None:
    status, answer = await post(phone, body(item_id))
    assert (status, answer["code"]) == (400, "no_action")


@pytest.mark.parametrize(
    ("item_id", "extra"),
    [
        ("lvl001", {}),
        ("lvl001", {"value": 101}),
        ("lvl001", {"value": 0}),
        ("lvl001", {"value": 20}),
        ("lvl001", {"value": True}),
        ("lvl001", {"value": "55"}),
        ("lvl002", {"value": 40}),
        ("sel001", {"option": "warp"}),
        ("sel001", {}),
        ("cov002", {"button": "stop"}),
        ("cov001", {"button": "up"}),
    ],
)
async def test_422_bad_value(phone: Any, calls: HaMenuRuntime, services: ServiceLog, item_id: str, extra: dict[str, Any]) -> None:
    status, answer = await post(phone, body(item_id, **extra))
    assert (status, answer["code"]) == (422, "bad_value")
    assert services.calls == []


async def test_level_calls(phone: Any, calls: HaMenuRuntime, services: ServiceLog) -> None:
    # min 5, max 100, step 10: 100 is off the grid and allowed, 55 is on the grid.
    for value in (100, 55):
        status, answer = await post(phone, body("lvl001", value=value))
        assert status == 200, answer
        assert services.last().service == "turn_on"
        assert services.last().data["brightness_pct"] == value
    assert answer["item"]["level"]["value"] == 55
    status, _ = await post(phone, body("lvl003", value=0))
    assert status == 200
    assert (services.last().domain, services.last().service) == ("light", "turn_off")
    status, answer = await post(phone, body("lvl002", value=23))
    assert status == 200
    assert (services.last().service, services.last().data["temperature"]) == ("set_temperature", 23)
    assert answer["item"]["state"] == "23 °C"


async def test_select_and_cover(phone: Any, calls: HaMenuRuntime, services: ServiceLog) -> None:
    status, answer = await post(phone, body("sel001", option="light_speed"))
    assert status == 200
    assert (services.last().service, services.last().data["option"]) == ("select_option", "light_speed")
    assert answer["item"]["option"] == "light_speed"
    status, answer = await post(phone, body("cov001", button="open"))
    assert status == 200
    assert services.last().service == "open_cover"
    assert services.last().data["entity_id"] in ("cover.garage_door", ["cover.garage_door"])
    assert answer["item"]["raw"] == "open"


async def test_field_of_another_type_is_ignored(phone: Any, calls: HaMenuRuntime, services: ServiceLog) -> None:
    status, _ = await post(phone, body("bed001", value="x", option=5, button="nope"))
    assert status == 200


# ---------------------------------------------------------------- confirm


async def test_428_confirm_and_when_at_call_time(
    hass: HomeAssistant, phone: Any, calls: HaMenuRuntime, services: ServiceLog
) -> None:
    status, answer = await post(phone, body("door01"))
    assert (status, answer) == (428, {"message": "Confirm first", "code": "confirm_required", "confirm": "Unlock?"})
    status, answer = await post(phone, body("door01", confirmed="yes"))
    assert status == 428
    status, answer = await post(phone, body("door01", confirmed=True))
    assert status == 200
    assert (services.last().domain, services.last().service) == ("lock", "unlock")
    # Now unlocked: the when is false, no confirm.
    status, answer = await post(phone, body("door01"))
    assert status == 200, answer
    assert services.last().service == "lock"
    # A confirm with no when always asks, with "<name>?".
    status, answer = await post(phone, body("conf01"))
    assert (status, answer["confirm"]) == (428, "Sure?")


async def test_refusal_is_not_in_replay_table(phone: Any, calls: HaMenuRuntime, services: ServiceLog) -> None:
    data = body("conf01")
    status, _ = await post(phone, data)
    assert status == 428
    assert calls.calls.replay == {} and calls.calls.guard == {}
    status, answer = await post(phone, {**data, "confirmed": True})
    assert status == 200 and "replay" not in answer
    assert len(services.calls) == 1


# ---------------------------------------------------------------- toggle


async def test_toggle_service_from_on(hass: HomeAssistant, phone: Any, calls: HaMenuRuntime, services: ServiceLog) -> None:
    # The bed light is off. The watch showed it on: the tap turns it off.
    status, answer = await post(phone, body("bed001", on=True))
    assert status == 200
    assert services.last().service == "turn_off"
    # No on: the state now (off) gives turn_on.
    status, answer = await post(phone, body("bed001"))
    assert services.last().service == "turn_on"
    assert answer["item"]["on"] is True and answer["item"]["color"] == "on"


async def test_toggle_wait_no_change(hass: HomeAssistant, phone: Any, calls: HaMenuRuntime, services: ServiceLog) -> None:
    services.no_change.add("light.bed_light")
    start = hass.loop.time()
    status, answer = await post(phone, body("bed001", on=False))
    elapsed = hass.loop.time() - start
    assert status == 200 and "pending" not in answer
    assert answer["item"]["on"] is False
    assert 0.25 <= elapsed < 2


async def test_toggle_wait_with_late_change(
    hass: HomeAssistant, phone: Any, calls: HaMenuRuntime, services: ServiceLog
) -> None:
    services.no_change.add("light.bed_light")
    hass.loop.call_later(0.1, lambda: hass.states.async_set("light.bed_light", "on"))
    start = hass.loop.time()
    status, answer = await post(phone, body("bed001", on=False))
    elapsed = hass.loop.time() - start
    assert status == 200
    assert answer["item"]["on"] is True
    assert elapsed < 0.28


async def test_toggle_wait_capped_by_budget(
    hass: HomeAssistant, phone: Any, calls: HaMenuRuntime, entry: MockConfigEntry, services: ServiceLog
) -> None:
    hass.config_entries.async_update_entry(entry, options={**entry.options, "toggle_wait_s": 5})
    services.no_change.add("light.bed_light")
    start = hass.loop.time()
    status, answer = await post(phone, body("bed001", on=False, budget_ms=400))
    assert status == 200 and "pending" not in answer
    assert hass.loop.time() - start < 0.4


# A lock, a cover and a valve have a motor: the state can come after the toggle wait.
MOTOR_MENU: dict[str, Any] = {
    **CALL_MENU,
    "items": [
        {"id": "lok001", "type": "toggle", "name": "Lock", "entity": "lock.front_door"},
        {"id": "cvt001", "type": "toggle", "name": "Garage", "entity": "cover.garage_door"},
        {"id": "vlv001", "type": "toggle", "name": "Water", "entity": "valve.water"},
        {"id": "bed001", "type": "toggle", "name": "Bed", "entity": "light.bed_light"},
    ],
}


def motor_body(item_id: str, **extra: Any) -> dict[str, Any]:
    item = next(i for i in MOTOR_MENU["items"] if i["id"] == item_id)
    return {"id": item_id, "arev": item_arev(item, AREV_KEY[0]), "request_id": rid(), **extra}


@pytest.fixture
async def motors(hass: HomeAssistant, calls: HaMenuRuntime, services: ServiceLog) -> HaMenuRuntime:
    """The services run, and the entities do not change by themselves."""

    async def valve(call: Any) -> None:
        services.calls.append(call)

    hass.services.async_register("valve", "open_valve", valve)
    hass.services.async_register("valve", "close_valve", valve)
    services.no_change.update({"lock.front_door", "cover.garage_door", "light.bed_light"})
    await save_menu(calls, MOTOR_MENU)
    return calls


async def test_slow_lock_is_pending_not_unchanged(
    hass: HomeAssistant, phone: Any, motors: HaMenuRuntime, services: ServiceLog
) -> None:
    """unlocked -> locking (in the wait) -> locked (after the wait)."""
    events = async_capture_events(hass, EVENT_ACTION)
    hass.states.async_set("lock.front_door", "unlocked")
    hass.loop.call_later(0.1, lambda: hass.states.async_set("lock.front_door", "locking"))
    data = motor_body("lok001", on=False)
    status, answer = await post(phone, data)
    assert services.last().service == "lock"
    assert status == 200 and answer["ok"] is True
    assert (answer["item"]["raw"], answer["item"]["on"]) == ("locking", False)
    assert answer["pending"] is True
    # The call ended: no guard. The stored answer has the same pending.
    assert motors.calls.guard == {}
    hass.states.async_set("lock.front_door", "locked")
    status, again = await post(phone, data)
    assert again == {**answer, "replay": True}
    assert len(services.calls) == 1
    await hass.async_block_till_done()
    assert [e.data["result"] for e in events] == ["pending"]


@pytest.mark.parametrize(
    ("item_id", "entity", "before", "after", "on", "pending"),
    [
        # No report of the motor in the wait: HA does not know the result yet.
        ("lok001", "lock.front_door", "unlocked", "unlocked", False, True),
        ("lok001", "lock.front_door", "locked", "locked", True, True),
        ("cvt001", "cover.garage_door", "closed", "closed", False, True),
        ("cvt001", "cover.garage_door", "open", "open", True, True),
        ("vlv001", "valve.water", "closed", "closed", False, True),
        # The old on is gone: a normal good answer.
        ("lok001", "lock.front_door", "unlocked", "locked", False, False),
        ("lok001", "lock.front_door", "locked", "unlocking", True, False),
        ("cvt001", "cover.garage_door", "closed", "opening", False, False),
        ("cvt001", "cover.garage_door", "open", "closing", True, False),
        # A known failure: "unchanged" on the watch, as before.
        ("lok001", "lock.front_door", "unlocked", "jammed", False, False),
        ("lok001", "lock.front_door", "unlocked", "unavailable", False, False),
        ("lok001", "lock.front_door", "unlocked", "unknown", False, False),
        # No motor: as before.
        ("bed001", "light.bed_light", "off", "off", False, False),
    ],
)
async def test_toggle_answer_at_the_end_of_the_wait(
    hass: HomeAssistant, phone: Any, motors: HaMenuRuntime,
    item_id: str, entity: str, before: str, after: str, on: bool, pending: bool,
) -> None:
    hass.states.async_set(entity, before)
    hass.loop.call_later(0.1, lambda: hass.states.async_set(entity, after))
    status, answer = await post(phone, motor_body(item_id, on=on))
    assert status == 200 and answer["item"]["raw"] == after
    assert answer.get("pending", False) is pending


# ---------------------------------------------------------------- action data, context, event


async def test_action_data_templates_context_and_event(
    hass: HomeAssistant, phone: Any, calls: HaMenuRuntime, services: ServiceLog, phone_user: MockUser
) -> None:
    events = async_capture_events(hass, EVENT_ACTION)
    data = body("echo01")
    status, answer = await post(phone, data)
    assert status == 200 and answer["ok"] is True
    call = services.last()
    assert (call.domain, call.service) == ("test", "echo")
    assert call.data["door_id"] == 1 and call.data["n"] == 1
    assert call.data["s"] == "plain" and call.data["mode"] == "away"
    assert call.data["who"] == "Watch" and call.data["item"] == "echo01"
    assert call.data["list"] == [2, "x"]
    assert call.data["entity_id"] in ("light.bed_light", ["light.bed_light"])
    assert call.context.user_id == phone_user.id
    await hass.async_block_till_done()
    assert len(events) == 1
    assert events[0].data == {
        "item_id": "echo01", "name": "Echo", "type": "action", "user_id": phone_user.id,
        "request_id": data["request_id"], "result": "ok",
    }
    assert events[0].context.user_id == phone_user.id


async def test_422_template_error_and_no_service(phone: Any, calls: HaMenuRuntime, services: ServiceLog) -> None:
    status, answer = await post(phone, body("badtp1"))
    assert (status, answer["code"]) == (422, "template_error")
    # The phone gets no template text and no action name (DESIGN.md 4.1: message is for logs).
    assert answer == {"code": "template_error", "message": "Template error"}
    status, answer = await post(phone, body("nosvc1"))
    assert (status, answer["code"]) == (422, "no_service")
    assert answer == {"code": "no_service", "message": "No such action"}
    assert services.calls == []
    assert calls.calls.guard == {} and calls.calls.replay == {}


async def test_502_action_failed(hass: HomeAssistant, phone: Any, calls: HaMenuRuntime, services: ServiceLog) -> None:
    events = async_capture_events(hass, EVENT_ACTION)
    services.fail = HomeAssistantError("x" * 200)
    status, answer = await post(phone, body("echo01"))
    assert (status, answer["code"]) == (502, "action_failed")
    assert answer["detail"] == "x" * 80
    await hass.async_block_till_done()
    assert events[0].data["result"] == "failed"


async def test_502_other_exception_gives_the_class_name(
    phone: Any, calls: HaMenuRuntime, services: ServiceLog, caplog: Any
) -> None:
    """Only an HA error gives its text to the phone (4.6 step 12); the log has the full text."""
    services.fail = ConnectionError("cannot reach 10.1.2.3:8443")
    status, answer = await post(phone, body("echo01"))
    assert (status, answer["code"]) == (502, "action_failed")
    assert answer["detail"] == "ConnectionError" and answer["message"] == "ConnectionError"
    assert "10.1.2.3" in caplog.text
    # The schema check of the service data gives its text, as an HA error does.
    services.fail = vol.Invalid("expected int for dictionary value")
    status, answer = await post(phone, body("echo01"))
    assert (status, answer["detail"]) == (502, "expected int for dictionary value")


# ---------------------------------------------------------------- replay


async def test_replay_of_a_done_call(hass: HomeAssistant, phone: Any, calls: HaMenuRuntime, services: ServiceLog) -> None:
    events = async_capture_events(hass, EVENT_ACTION)
    data = body("echo01")
    first = await post(phone, data)
    second = await post(phone, data)
    assert first[0] == second[0] == 200
    assert second[1] == {**first[1], "replay": True}
    assert len(services.calls) == 1
    await hass.async_block_till_done()
    assert len(events) == 1
    # The same request_id with another id: 400.
    status, answer = await post(phone, {**body("bed001"), "request_id": data["request_id"]})
    assert (status, answer["code"]) == (400, "bad_request")


async def test_replay_key_is_per_user(
    hass: HomeAssistant, phone: Any, hass_client: Any, calls: HaMenuRuntime, entry: MockConfigEntry,
    services: ServiceLog, hass_admin_user: MockUser,
) -> None:
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, "allowed_users": [*entry.options["allowed_users"], hass_admin_user.id]}
    )
    admin = await hass_client()
    data = body("echo01")
    await post(phone, data)
    status, answer = await post(admin, data)
    assert status == 200 and "replay" not in answer
    assert len(services.calls) == 2


async def test_pending_then_retry_gets_final(
    hass: HomeAssistant, phone: Any, calls: HaMenuRuntime, services: ServiceLog
) -> None:
    events = async_capture_events(hass, EVENT_ACTION)
    services.gate = asyncio.Event()
    data = body("slow01", budget_ms=300)
    status, answer = await post(phone, data)
    assert status == 200 and answer["pending"] is True and answer["ok"] is True
    assert answer["item"]["raw"] == ""
    assert "slow01" in calls.calls.guard
    # A retry while it runs waits; the end of the task gives it the final answer.
    retry = asyncio.ensure_future(post(phone, {**data, "budget_ms": 6000}))
    await asyncio.sleep(0.05)
    assert not retry.done()
    services.gate.set()
    status, answer = await retry
    assert status == 200 and answer.get("replay") is True and "pending" not in answer
    # The shield: the task went on after the first answer.
    assert len(services.calls) == 1
    assert calls.calls.guard == {}
    status, again = await post(phone, data)
    assert again == answer
    await hass.async_block_till_done()
    assert [e.data["result"] for e in events] == ["pending"]


async def test_retry_while_running_gets_pending(phone: Any, calls: HaMenuRuntime, services: ServiceLog) -> None:
    services.gate = asyncio.Event()
    data = body("slow01", budget_ms=300)
    await post(phone, data)
    status, answer = await post(phone, data)
    assert status == 200 and answer["pending"] is True and answer["replay"] is True
    services.gate.set()


# ---------------------------------------------------------------- in-flight guard


async def test_in_flight_guard(phone: Any, calls: HaMenuRuntime, services: ServiceLog) -> None:
    services.gate = asyncio.Event()
    status, answer = await post(phone, body("slow01", budget_ms=300))
    assert answer["pending"] is True
    status, answer = await post(phone, body("slow01"))
    assert (status, answer["code"]) == (429, "busy")
    assert answer["retry_after_ms"] >= 500
    # A busy refusal is not stored.
    assert len(calls.calls.replay) == 1
    services.gate.set()
    await asyncio.sleep(0)
    for _ in range(10):
        if not calls.calls.guard:
            break
        await asyncio.sleep(0.01)
    status, answer = await post(phone, body("slow01"))
    assert status == 200


async def test_guard_ends_after_max_life(
    phone: Any, calls: HaMenuRuntime, services: ServiceLog, caplog: pytest.LogCaptureFixture
) -> None:
    services.gate = asyncio.Event()
    now = [5000.0]
    with patch("custom_components.ha_menu.clock.monotonic", side_effect=lambda: now[0]):
        status, answer = await post(phone, body("slow01", budget_ms=1000))
        assert answer.get("pending") is True
        now[0] += 30.9
        status, answer = await post(phone, body("slow01"))
        assert status == 429
        now[0] += 0.2  # 31.1 s: older than budget 1 s + 30 s
        with caplog.at_level(logging.WARNING):
            task = asyncio.ensure_future(post(phone, body("slow01", budget_ms=1000)))
            await asyncio.sleep(0.05)
            services.gate.set()
            status, answer = await task
        assert status == 200
    assert "call of slow01 still runs after 31 s" in caplog.text


async def test_cover_stop_while_open_runs(phone: Any, calls: HaMenuRuntime, services: ServiceLog) -> None:
    services.gate = asyncio.Event()
    status, answer = await post(phone, body("cov001", button="open", budget_ms=300))
    assert answer["pending"] is True
    status, answer = await post(phone, body("cov001", button="close"))
    assert status == 429
    stop = asyncio.ensure_future(post(phone, body("cov001", button="stop", budget_ms=300)))
    status, answer = await stop
    assert status == 200
    assert {"cov001", "cov001:stop"} <= set(calls.calls.guard)
    services.gate.set()


async def test_two_pin_calls_one_runs(phone: Any, calls: HaMenuRuntime, services: ServiceLog) -> None:
    await calls.pins.async_set("pin001", "4321")
    one, two = await asyncio.gather(
        post(phone, body("pin001", pin="4321")),
        post(phone, body("pin001", pin="4321")),
    )
    assert sorted([one[0], two[0]]) == [200, 429]
    assert len(services.calls) == 1


# ---------------------------------------------------------------- PIN


async def test_pin_check_mode(phone: Any, calls: HaMenuRuntime, services: ServiceLog) -> None:
    status, answer = await post(phone, body("pin001", pin="1234"))
    assert (status, answer["code"]) == (412, "pin_not_set")
    await calls.pins.async_set("pin001", "4321")
    status, answer = await post(phone, body("pin001"))
    assert (status, answer["code"], answer["tries_left"]) == (406, "pin_wrong", 5)
    status, answer = await post(phone, body("pin001", pin="1111"))
    assert (status, answer["code"], answer["tries_left"]) == (406, "pin_wrong", 4)
    status, answer = await post(phone, body("pin001", pin="4321"))
    assert status == 200
    assert services.last().data == {}
    for left in (4, 3, 2, 1):
        status, answer = await post(phone, body("pin001", pin="0000"))
        assert answer["tries_left"] == left
    status, answer = await post(phone, body("pin001", pin="0000"))
    assert (status, answer["code"], answer["retry_after_s"]) == (423, "pin_locked", 300)
    status, answer = await post(phone, body("pin001", pin="4321"))
    assert status == 423
    # Only the call with the good PIN reached step 12: the refusals are not stored.
    assert [e.item_id for e in calls.calls.replay.values()] == ["pin001"]


async def test_pin_code_mode_alarm(hass: HomeAssistant, phone: Any, calls: HaMenuRuntime) -> None:
    status, answer = await post(phone, body("alm001"))
    assert (status, answer["code"], answer["tries_left"]) == (406, "pin_wrong", 5)
    status, answer = await post(phone, body("alm001", pin="9999"))
    assert (status, answer["code"], answer["tries_left"]) == (406, "pin_wrong", 4)
    status, answer = await post(phone, body("alm001", pin="1234"))
    assert status == 200, answer
    assert calls.pins.tries_left("alm001") == 5
    assert hass.states.get("alarm_control_panel.house").state == "disarmed"


async def test_pin_code_mode_other_failure_does_not_count(
    phone: Any, calls: HaMenuRuntime, services: ServiceLog
) -> None:
    services.fail = HomeAssistantError("Alarm unavailable")
    status, answer = await post(phone, body("pcd001", pin="1234"))
    assert (status, answer["code"]) == (502, "action_failed")
    assert calls.pins.tries_left("pcd001") == 5
    services.fail = None
    status, _ = await post(phone, body("pcd001", pin="5678"))
    assert status == 200
    assert services.last().data == {"pass": "5678"}


async def test_pin_code_mode_on_lock_toggle(phone: Any, calls: HaMenuRuntime, services: ServiceLog) -> None:
    status, _ = await post(phone, body("lck001", pin="2468"))
    assert status == 200
    assert (services.last().service, services.last().data["code"]) == ("unlock", "2468")


async def test_wrong_code_answer_is_stored(phone: Any, calls: HaMenuRuntime) -> None:
    data = body("alm001", pin="9999")
    first = await post(phone, data)
    second = await post(phone, data)
    assert first[0] == second[0] == 406
    assert second[1]["replay"] is True
    assert calls.pins.tries_left("alm001") == 4


# ---------------------------------------------------------------- budget


async def test_budget_clamp(calls: HaMenuRuntime) -> None:
    from custom_components.ha_menu.actions import clamp_budget

    assert clamp_budget(None) == 6000
    assert clamp_budget("7000") == 6000
    assert clamp_budget(True) == 6000
    assert clamp_budget(10) == 1000
    assert clamp_budget(99999) == 6500
    assert clamp_budget(6300) == 6300


async def test_counts_and_watch_record(phone: Any, calls: HaMenuRuntime, phone_user: MockUser) -> None:
    await post(phone, body("echo01"))
    await post(phone, body("conf01"))
    record = calls.watches.records[f"{phone_user.id}:unknown"]
    assert record["counts"] == {"calls": 2, "errors": 1}
    assert record["last_error"]["code"] == "confirm_required"
    assert record["last_call"] is not None
    assert calls.call_counts["call:ok"] == 1 and calls.call_counts["call:confirm_required"] == 1


async def test_run_direct_hook(hass: HomeAssistant, calls: HaMenuRuntime, services: ServiceLog, hass_admin_user: MockUser) -> None:
    """The hook for ha_menu/test_call (step 2): no confirm, no replay, event with test."""
    events = async_capture_events(hass, EVENT_ACTION)
    (status, answer), pending, duration = await calls.calls.async_run_direct(
        find("conf01"), user_id=hass_admin_user.id, user_name="Admin"
    )
    assert status == 200 and pending is False and duration >= 0
    await hass.async_block_till_done()
    assert events[0].data["test"] is True
    assert calls.calls.replay == {}


# ---------------------------------------------------------------- real HA services


REAL_MENU: dict[str, Any] = {
    "version": 1,
    "title": "Real",
    "chips": [],
    "card": {"tiles": [], "title": ""},
    "items": [
        {"id": "rib001", "type": "toggle", "name": "Guest", "entity": "input_boolean.guest_mode"},
        {"id": "rnm001", "type": "level", "name": "Level", "entity": "input_number.level"},
        {"id": "rsl001", "type": "select", "name": "Mode", "entity": "input_select.mode"},
        {
            "id": "rac001", "type": "action", "name": "Set level",
            "tap": {"action": "input_number.set_value", "target": {"entity_id": "input_number.level"}, "data": {"value": "{{ 20 + 5 }}"}},
        },
    ],
}


async def test_real_services(hass: HomeAssistant, phone: Any, runtime: HaMenuRuntime, phone_user: MockUser) -> None:
    assert await async_setup_component(
        hass, "input_number", {"input_number": {"level": {"min": 0, "max": 50, "step": 5, "initial": 10}}}
    )
    assert await async_setup_component(
        hass, "input_select", {"input_select": {"mode": {"options": ["home", "away", "night"], "initial": "home"}}}
    )
    await save_menu(runtime, REAL_MENU)

    def real(item_id: str, **extra: Any) -> dict[str, Any]:
        item = next(i for i in REAL_MENU["items"] if i["id"] == item_id)
        return {"id": item_id, "arev": item_arev(item, runtime.secrets.arev_key), "request_id": rid(), **extra}

    status, answer = await post(phone, real("rib001", on=False))
    assert status == 200, answer
    assert answer["item"]["on"] is True and answer["item"]["raw"] == "on"
    state = hass.states.get("input_boolean.guest_mode")
    assert state.state == "on" and state.context.user_id == phone_user.id

    status, answer = await post(phone, real("rnm001", value=35))
    assert status == 200, answer
    assert hass.states.get("input_number.level").state == "35.0"
    assert answer["item"]["level"] == {"value": 35, "min": 0, "max": 50, "step": 5, "unit": None}
    assert answer["item"]["state"] == "35"
    status, answer = await post(phone, real("rnm001", value=37))
    assert (status, answer["code"]) == (422, "bad_value")

    status, answer = await post(phone, real("rsl001", option="night"))
    assert status == 200
    assert answer["item"]["option"] == "night" and answer["item"]["options"] == ["home", "away", "night"]

    status, answer = await post(phone, real("rac001"))
    assert status == 200, answer
    assert hass.states.get("input_number.level").state == "25.0"


DEMO_MENU: dict[str, Any] = {
    "version": 1,
    "title": "Demo",
    "chips": [],
    "card": {"tiles": [], "title": ""},
    "items": [
        {"id": "dhu001", "type": "level", "name": "Humidity", "entity": "humidifier.humidifier"},
        {"id": "dwh001", "type": "level", "name": "Boiler", "entity": "water_heater.demo_water_heater_celsius"},
        {"id": "dcl001", "type": "select", "name": "AC", "entity": "climate.ecobee"},
        {"id": "dcl002", "type": "select", "name": "Preset", "entity": "climate.ecobee", "mode": "preset_mode"},
        {"id": "dcl003", "type": "select", "name": "Fan", "entity": "climate.ecobee", "mode": "fan_mode"},
        {"id": "dcl004", "type": "select", "name": "None", "entity": "climate.heatpump", "mode": "preset_mode"},
        {"id": "dfa001", "type": "select", "name": "Fan", "entity": "fan.preset_only_limited_fan"},
        {"id": "dhu002", "type": "select", "name": "Mode", "entity": "humidifier.hygrostat"},
        {"id": "dhu003", "type": "select", "name": "None", "entity": "humidifier.humidifier"},
        {"id": "dwh002", "type": "select", "name": "Boiler", "entity": "water_heater.demo_water_heater_celsius"},
    ],
}


@pytest.fixture
async def demo(hass: HomeAssistant, runtime: HaMenuRuntime) -> Any:
    """The real climate, fan, humidifier and water heater entities of the demo integration.

    Returns a function that makes the call body of an item of DEMO_MENU.
    """
    platforms = ["climate", "fan", "humidifier", "water_heater"]
    assert await async_setup_component(hass, "homeassistant", {})
    demo_entry = MockConfigEntry(domain="demo")
    demo_entry.add_to_hass(hass)
    with (
        patch("homeassistant.components.demo.COMPONENTS_WITH_CONFIG_ENTRY_DEMO_PLATFORM", platforms),
        patch("homeassistant.components.demo.COMPONENTS_WITH_DEMO_PLATFORM", []),
    ):
        assert await hass.config_entries.async_setup(demo_entry.entry_id)
        await hass.async_block_till_done()
    await save_menu(runtime, DEMO_MENU)

    def make(item_id: str, **extra: Any) -> dict[str, Any]:
        item = next(i for i in DEMO_MENU["items"] if i["id"] == item_id)
        return {"id": item_id, "arev": item_arev(item, runtime.secrets.arev_key), "request_id": rid(), **extra}

    return make


async def test_level_of_demo_entities(hass: HomeAssistant, phone: Any, demo: Any) -> None:
    """The humidity and the water temperature reach the real HA services."""
    status, answer = await post(phone, demo("dhu001", value=45))
    assert status == 200, answer
    assert hass.states.get("humidifier.humidifier").attributes["humidity"] == 45
    assert answer["item"]["level"] == {"value": 45, "min": 0, "max": 100, "step": 5, "unit": "%"}
    assert answer["item"]["state"] == "45 %"
    assert (await post(phone, demo("dhu001", value=47)))[1]["code"] == "bad_value"

    water = "water_heater.demo_water_heater_celsius"
    attrs = hass.states.get(water).attributes
    assert (attrs["min_temp"], attrs["temperature"]) == (43.3, 45)
    assert (await post(phone, demo("dwh001", value=43)))[1]["code"] == "bad_value"
    status, answer = await post(phone, demo("dwh001", value=46))  # UP on the watch: 45 to 46
    assert status == 200, answer
    await hass.async_block_till_done()
    assert hass.states.get(water).attributes["temperature"] == 46


@pytest.mark.parametrize(
    ("item_id", "option", "entity", "attribute"),
    [
        ("dcl001", "off", "climate.ecobee", None),
        ("dcl001", "fan_only", "climate.ecobee", None),
        ("dcl002", "eco", "climate.ecobee", "preset_mode"),
        ("dcl003", "on_high", "climate.ecobee", "fan_mode"),
        ("dfa001", "sleep", "fan.preset_only_limited_fan", "preset_mode"),
        ("dhu002", "eco", "humidifier.hygrostat", "mode"),
        ("dwh002", "gas", "water_heater.demo_water_heater_celsius", None),
    ],
)
async def test_select_of_demo_entities(
    hass: HomeAssistant, phone: Any, demo: Any, item_id: str, option: str, entity: str, attribute: str | None
) -> None:
    """Each mode reaches the real HA service of its domain."""

    def now() -> str:
        state = hass.states.get(entity)
        return state.attributes[attribute] if attribute else state.state

    assert now() != option
    status, answer = await post(phone, demo(item_id, option=option))
    assert status == 200, answer
    await hass.async_block_till_done()
    assert now() == option
    assert option in answer["item"]["options"]
    assert (await post(phone, demo(item_id, option="nonsense")))[1]["code"] == "bad_value"


async def test_select_of_an_entity_with_no_modes(hass: HomeAssistant, phone: Any, demo: Any) -> None:
    """No support for the mode: no options, and the call stops before HA."""
    for item_id in ("dcl004", "dhu003"):
        status, answer = await post(phone, demo(item_id, option="eco"))
        assert (status, answer["code"]) == (422, "bad_value")
    menu = await (await phone.get("/api/ha_menu/menu")).json()
    record = next(i for i in menu["items"] if i["id"] == "dcl004")
    assert (record["options"], record["option"], record["state"]) == ([], "", "")


async def test_426_on_call(phone: Any, calls: HaMenuRuntime) -> None:
    resp = await phone.post("/api/ha_menu/call", json=body("bed001"), headers={"X-HA-Menu-Api": "0"})
    assert resp.status == 426
    assert await resp.json() == {"message": "Update the HA Menu app", "code": "app_too_old", "api": 1, "api_min": 1}


# ---------------------------------------------------------------- removal (DESIGN.md 9.4)


async def test_remove_entry_with_a_call_in_flight(
    hass: HomeAssistant,
    phone: Any,
    calls: HaMenuRuntime,
    services: ServiceLog,
    entry: MockConfigEntry,
    hass_storage: dict[str, Any],
) -> None:
    """A call that ends after the removal writes no store again (9.4 step 3).

    The old runtime records the watch (a delayed write) and, with a fail count,
    a good code saves ha_menu.secrets at once.
    """
    calls.pins._locks["pcd001"] = {"fails": 1, "locked_until": None}
    await calls.secrets.async_save()
    services.gate = asyncio.Event()
    task = asyncio.ensure_future(post(phone, body("pcd001", pin="1234", budget_ms=6000)))
    await asyncio.sleep(0.1)
    assert len(services.calls) == 1
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    stores = ("ha_menu.menu", "ha_menu.secrets", "ha_menu.watches")
    assert not [key for key in stores if key in hass_storage]
    services.gate.set()
    await task
    await hass.async_block_till_done()
    assert not [key for key in stores if key in hass_storage]
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=120))
    await hass.async_block_till_done()
    assert not [key for key in stores if key in hass_storage]
