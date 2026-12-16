"""The websocket commands of the panel (DESIGN.md 5).

Every command is admin only. The commands are registered once per HA run
(the guard of DESIGN.md 4.1) and read the runtime of the loaded entry at
each message. With no loaded entry each command sends the error
`not_found` with the message "not_installed". While the stores load:
`failed` with the message "not_ready".

Error codes of HA Menu: invalid, conflict, not_found, not_allowed, failed.
A validation failure of menu/save and menu/validate is a result, not an
error: {"ok": false, "errors": [...]}.
"""

from __future__ import annotations

from collections.abc import Callable
import json
from typing import Any

import probatio as vol

from homeassistant.components import websocket_api
from homeassistant.components.websocket_api import ActiveConnection
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import TemplateError
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.template import Template

from . import area, backup, diagnostics, token
from .const import (
    API,
    API_MIN,
    CONF_ALLOWED_USERS,
    CONF_HOLD_S,
    CONF_TEMPLATE_LIMIT_S,
    CONF_TOGGLE_WAIT_S,
    CONF_WATCH_USER_ID,
    INTEGRATION_VERSION,
    LIMITS,
    OPTION_RANGES,
    RE_ENTITY,
    RE_PIN,
    SIGNAL_SAVED,
    SIGNAL_WATCH,
)
from .domains import COVER_DOMAINS, LEVEL_DOMAINS, SELECT_DOMAINS, SYSTEM_APPS, TOGGLE_DOMAINS
from .render import Renderer, card_tiles
from .runtime import HaMenuRuntime, get_runtime
from .schema import async_template_time_check, find_item, menu_rev, slow_texts, validate, walk
from .store import ConflictError, FailedMenuError, StoreClosedError

ERR_INVALID = "invalid"
ERR_CONFLICT = "conflict"
ERR_NOT_FOUND = "not_found"
ERR_FAILED = "failed"

Msg = dict[str, Any]

# The info tables: null is "from the entity attribute" (6.6). The fallback
# steps of 6.6 are shown where the attribute may be missing.
_LEVEL_FALLBACK_STEP = {"fan": 10, "climate": 0.5, "humidifier": 5, "water_heater": 1}


def _level_domains() -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for domain, spec in LEVEL_DOMAINS.items():
        row = dict(spec)
        if row["step"] is None and domain in _LEVEL_FALLBACK_STEP:
            row["step"] = _LEVEL_FALLBACK_STEP[domain]
        out[domain] = row
    return out


def _runtime(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> HaMenuRuntime | None:
    """The loaded runtime, or None after the error is sent."""
    runtime = get_runtime(hass)
    if runtime is None:
        connection.send_error(msg["id"], ERR_NOT_FOUND, "not_installed")
        return None
    if not runtime.ready:
        connection.send_error(msg["id"], ERR_FAILED, "not_ready")
        return None
    return runtime


def _send_invalid(connection: ActiveConnection, msg: Msg, errors: list[dict[str, str]], text: str = "") -> None:
    """Error `invalid` with the list as JSON text in the message (5.1)."""
    connection.send_error(msg["id"], ERR_INVALID, json.dumps(errors, ensure_ascii=False) if errors else text)


def _update_options(runtime: HaMenuRuntime, **changes: Any) -> dict[str, Any]:
    """Write the entry options. No reload (5.2): the code reads them at each request."""
    entry = runtime.entry
    runtime.hass.config_entries.async_update_entry(entry, options={**runtime.options, **changes})
    return runtime.options


# ---------------------------------------------------------------- info and menu


@websocket_api.websocket_command({vol.Required("type"): "ha_menu/info"})
@websocket_api.require_admin
@callback
def ws_info(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    connection.send_result(
        msg["id"],
        {
            "integration": INTEGRATION_VERSION,
            "api": API,
            "api_min": API_MIN,
            "rev": runtime.menu_store.rev,
            "saved_at": runtime.menu_store.saved_at,
            "entry_id": runtime.entry.entry_id,
            "toggle_domains": TOGGLE_DOMAINS,
            "level_domains": _level_domains(),
            "select_domains": SELECT_DOMAINS,
            "cover_domains": COVER_DOMAINS,
            "system_apps": SYSTEM_APPS,
            "limits": LIMITS,
        },
    )


@websocket_api.websocket_command({vol.Required("type"): "ha_menu/menu/get"})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_menu_get(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    store = runtime.menu_store
    saved_by = None
    if store.saved_by:
        user = await hass.auth.async_get_user(store.saved_by)
        saved_by = user.name if user is not None else None
    connection.send_result(
        msg["id"],
        {
            "menu": store.menu,
            "rev": store.rev,
            "saved_at": store.saved_at,
            "saved_by": saved_by,
            "load_errors": store.load_errors,
            "stored_menu": store.repair_menu,
            "load_warnings": store.load_warnings,
        },
    )


@websocket_api.websocket_command({vol.Required("type"): "ha_menu/menu/validate", vol.Required("menu"): object})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_menu_validate(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    errors, warnings = await runtime.async_validate(msg["menu"])
    connection.send_result(msg["id"], {"ok": not errors, "errors": errors, "warnings": warnings})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "ha_menu/menu/save",
        vol.Required("menu"): object,
        vol.Required("base_rev"): vol.Any(str, None),
        vol.Optional("replace_failed", default=False): bool,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_menu_save(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    if msg["base_rev"] != runtime.menu_store.rev:
        connection.send_error(msg["id"], ERR_CONFLICT, "The menu was saved in another window")
        return
    try:
        result = await runtime.async_save_menu(
            msg["menu"], msg["base_rev"], connection.user.id, msg["replace_failed"]
        )
    except ConflictError:
        connection.send_error(msg["id"], ERR_CONFLICT, "The menu was saved in another window")
        return
    except FailedMenuError:
        connection.send_error(msg["id"], ERR_CONFLICT, "The stored menu has errors. Load the page again to repair it")
        return
    except StoreClosedError:
        connection.send_error(msg["id"], ERR_NOT_FOUND, "not_installed")
        return
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command({vol.Required("type"): "ha_menu/subscribe"})
@websocket_api.require_admin
@callback
def ws_subscribe(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if _runtime(hass, connection, msg) is None:
        return
    msg_id = msg["id"]

    @callback
    def saved(rev: str) -> None:
        connection.send_message(websocket_api.event_message(msg_id, {"event": "saved", "rev": rev}))

    @callback
    def watch(key: str) -> None:
        connection.send_message(websocket_api.event_message(msg_id, {"event": "watch", "key": key}))

    unsubs: list[Callable[[], None]] = [
        async_dispatcher_connect(hass, SIGNAL_SAVED, saved),
        async_dispatcher_connect(hass, SIGNAL_WATCH, watch),
    ]

    @callback
    def unsubscribe() -> None:
        for unsub in unsubs:
            unsub()

    connection.subscriptions[msg_id] = unsubscribe
    connection.send_result(msg_id)


@websocket_api.websocket_command({vol.Required("type"): "ha_menu/preview", vol.Required("menu"): object})
@websocket_api.require_admin
@callback
def ws_preview(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    """Render a draft. Its own Renderer: no shared cache, no stats.

    No template time check here (the panel calls it every 10 s). The
    renderer skips the slow templates of the last save and import (7.5).
    """
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    menu = msg["menu"]
    errors, warnings = validate(menu, hass)
    if errors:
        connection.send_result(msg["id"], {"ok": False, "errors": errors, "warnings": warnings})
        return
    renderer = Renderer(hass, runtime.pins.locked_left, runtime.preview_slow)
    snap = renderer.render_menu(menu, menu_rev(menu), include_hidden=True)
    connection.send_result(
        msg["id"],
        {
            "ok": True,
            "records": snap.records,
            "chips": snap.chips,
            "card": {"tiles": card_tiles(menu, snap.records), "title": snap.card_title},
            "errors": snap.errors,
            "timings_ms": snap.timings_ms,
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "ha_menu/test_call",
        vol.Required("item"): dict,
        vol.Optional("value"): vol.Any(int, float),
        vol.Optional("option"): str,
        vol.Optional("button"): str,
        vol.Optional("pin"): vol.Any(str, None),
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_test_call(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    """Steps 7 and 11 to 14 of 4.6 for a draft item, with the admin context."""
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    item = msg["item"]
    errors, _warnings = validate({"version": 1, "title": "", "items": [item]}, hass)
    if errors:
        first = errors[0]
        connection.send_result(
            msg["id"],
            {"ok": False, "code": "invalid", "detail": f"{first['path']}: {first['message']}", "errors": errors},
        )
        return
    user = connection.user
    (status, body), pending, duration = await runtime.calls.async_run_direct(
        item,
        user_id=user.id,
        user_name=user.name or "",
        value=msg.get("value"),
        option=msg.get("option"),
        button=msg.get("button"),
        pin=msg.get("pin"),
    )
    if status == 200:
        result = {"ok": True, "item": body.get("item"), "duration_ms": round(duration), "pending": pending}
    else:
        result = {"ok": False, "code": body.get("code"), "detail": body.get("detail") or body.get("message", "")}
    connection.send_result(msg["id"], result)


# ---------------------------------------------------------------- import and export


@websocket_api.websocket_command(
    {
        vol.Required("type"): "ha_menu/import",
        vol.Required("data"): object,
        vol.Optional("format", default="auto"): vol.In(["auto", "ha_menu"]),
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_import(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    """The import of 6.9, with the template time check of 7.5.

    The check renders each template in a thread, and HA stops the thread at
    the limit, so a slow template does not block the event loop. The slow
    texts stay in the runtime: the preview does not render them (7.5).
    """
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    try:
        result = backup.import_file(hass, msg["data"], msg["format"], runtime.menu_store.page_menu)
    except backup.ImportFailed as err:
        _send_invalid(connection, msg, err.errors, str(err))
        return
    slow = await async_template_time_check(hass, result["menu"], float(runtime.options["template_limit_s"]))
    result["warnings"] += slow
    runtime.import_slow = slow_texts(result["menu"], slow)
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command({vol.Required("type"): "ha_menu/export"})
@websocket_api.require_admin
@callback
def ws_export(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    connection.send_result(msg["id"], backup.export_file(runtime.menu_store.page_menu, INTEGRATION_VERSION))


@websocket_api.websocket_command({vol.Required("type"): "ha_menu/area/suggest", vol.Required("area_id"): str})
@websocket_api.require_admin
@callback
def ws_area_suggest(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    try:
        result = area.suggest(hass, msg["area_id"], backup.menu_ids(runtime.menu_store.page_menu))
    except area.AreaNotFound:
        connection.send_error(msg["id"], ERR_NOT_FOUND, "No area with this id")
        return
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "ha_menu/entity/suggest",
        vol.Required("entity_ids"): vol.All(
            [vol.All(str, vol.Match(RE_ENTITY))], vol.Length(min=1, max=LIMITS["items_per_list"])
        ),
    }
)
@websocket_api.require_admin
@callback
def ws_entity_suggest(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    connection.send_result(
        msg["id"], area.suggest_entities(hass, msg["entity_ids"], backup.menu_ids(runtime.menu_store.menu))
    )


@websocket_api.websocket_command({vol.Required("type"): "ha_menu/check_template", vol.Required("template"): str})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_check_template(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    """{result, error, slow}. A slow template is not rendered in the event loop."""
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    text = msg["template"]
    if len(text) > LIMITS["template"]:
        connection.send_result(
            msg["id"], {"result": None, "error": f"A template is longer than {LIMITS['template']} characters", "slow": False}
        )
        return
    tpl = Template(text, hass)
    try:
        tpl.ensure_valid()
    except TemplateError as err:
        connection.send_result(msg["id"], {"result": None, "error": str(err), "slow": False})
        return
    try:
        slow = await tpl.async_render_will_timeout(float(runtime.options[CONF_TEMPLATE_LIMIT_S]))
    except TemplateError as err:  # the render in the thread failed
        connection.send_result(msg["id"], {"result": None, "error": str(err), "slow": False})
        return
    if slow:
        connection.send_result(msg["id"], {"result": None, "error": None, "slow": True})
        return
    try:
        result = tpl.async_render(parse_result=False)
    except TemplateError as err:
        connection.send_result(msg["id"], {"result": None, "error": str(err), "slow": False})
        return
    connection.send_result(msg["id"], {"result": str(result), "error": None, "slow": False})


# ---------------------------------------------------------------- PIN


@websocket_api.websocket_command(
    {vol.Required("type"): "ha_menu/pin/set", vol.Required("item_id"): str, vol.Required("pin"): vol.Any(str, None)}
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_pin_set(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    found = find_item(runtime.menu_store.menu, msg["item_id"])
    if found is None:
        connection.send_error(msg["id"], ERR_NOT_FOUND, "No item with this id in the saved menu")
        return
    pin_cfg = found[0].get("pin")
    if not isinstance(pin_cfg, dict) or pin_cfg.get("mode") != "check":
        connection.send_error(msg["id"], ERR_INVALID, "The item has no PIN in mode check in the saved menu")
        return
    pin = msg["pin"]
    if pin is not None and not RE_PIN.match(pin):
        connection.send_error(msg["id"], ERR_INVALID, "A PIN is 4 to 8 digits")
        return
    await runtime.pins.async_set(msg["item_id"], pin)
    runtime.renderer.clear()  # the cached records have pin_locked
    connection.send_result(msg["id"], {"ok": True})


@websocket_api.websocket_command({vol.Required("type"): "ha_menu/pin/status"})
@websocket_api.require_admin
@callback
def ws_pin_status(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    items = runtime.pins.status()
    for item, *_ in walk(runtime.menu_store.menu.get("items") or []):
        if isinstance(item.get("pin"), dict) and item.get("id") not in items:
            items[item["id"]] = {"set": runtime.pins.is_set(item["id"]), "locked_until": None}
    connection.send_result(msg["id"], {"items": items})


@websocket_api.websocket_command({vol.Required("type"): "ha_menu/pin/unlock", vol.Required("item_id"): str})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_pin_unlock(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    await runtime.pins.async_unlock(msg["item_id"])
    runtime.renderer.clear()
    connection.send_result(msg["id"], {"ok": True})


# ---------------------------------------------------------------- users, token, options


@websocket_api.websocket_command({vol.Required("type"): "ha_menu/users/list"})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_users_list(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    allowed = set(runtime.options.get(CONF_ALLOWED_USERS) or [])
    watch_user = runtime.entry.data.get(CONF_WATCH_USER_ID)
    users = [
        {
            "id": u.id,
            "name": u.name or "",
            "is_admin": u.is_admin,
            "is_active": u.is_active,
            "allowed": u.id in allowed,
            "watch_user": u.id == watch_user,
        }
        for u in await hass.auth.async_get_users()
        if not u.system_generated
    ]
    connection.send_result(msg["id"], {"users": users})


@websocket_api.websocket_command(
    {vol.Required("type"): "ha_menu/users/set_allowed", vol.Required("user_ids"): [str]}
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_users_set_allowed(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    known = {u.id for u in await hass.auth.async_get_users() if not u.system_generated}
    unknown = [u for u in msg["user_ids"] if u not in known]
    if unknown:
        connection.send_error(msg["id"], ERR_INVALID, f"Unknown user ids: {', '.join(unknown)}")
        return
    ids = list(dict.fromkeys(msg["user_ids"]))
    options = _update_options(runtime, **{CONF_ALLOWED_USERS: ids})
    connection.send_result(msg["id"], {"ok": True, "allowed_users": options[CONF_ALLOWED_USERS]})


@websocket_api.websocket_command(
    {vol.Required("type"): "ha_menu/token/create", vol.Optional("name", default="Watch"): vol.All(str, vol.Length(min=1, max=64))}
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_token_create(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    try:
        result = await token.async_create_watch_token(hass, runtime, msg["name"].strip() or "Watch")
    except token.TokenError as err:
        connection.send_error(msg["id"], ERR_FAILED, str(err))
        return
    except ValueError as err:
        connection.send_error(msg["id"], ERR_FAILED, str(err))
        return
    connection.send_result(msg["id"], result)


def _options_result(runtime: HaMenuRuntime) -> dict[str, Any]:
    options = runtime.options
    return {
        CONF_HOLD_S: options[CONF_HOLD_S],
        CONF_TOGGLE_WAIT_S: options[CONF_TOGGLE_WAIT_S],
        CONF_TEMPLATE_LIMIT_S: options[CONF_TEMPLATE_LIMIT_S],
        CONF_ALLOWED_USERS: list(options.get(CONF_ALLOWED_USERS) or []),
    }


@websocket_api.websocket_command({vol.Required("type"): "ha_menu/options/get"})
@websocket_api.require_admin
@callback
def ws_options_get(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    connection.send_result(msg["id"], _options_result(runtime))


_NUMBER = vol.Any(int, float)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "ha_menu/options/set",
        vol.Optional(CONF_HOLD_S): _NUMBER,
        vol.Optional(CONF_TOGGLE_WAIT_S): _NUMBER,
        vol.Optional(CONF_TEMPLATE_LIMIT_S): _NUMBER,
    }
)
@websocket_api.require_admin
@callback
def ws_options_set(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    changes: dict[str, Any] = {}
    for key, (low, high) in OPTION_RANGES.items():
        if key not in msg:
            continue
        value = msg[key]
        if isinstance(value, bool) or not low <= value <= high:
            connection.send_error(msg["id"], ERR_INVALID, f"{key} is {low} to {high}")
            return
        changes[key] = int(value) if float(value).is_integer() else float(value)
    if changes:
        _update_options(runtime, **changes)
    connection.send_result(msg["id"], {"ok": True, "options": _options_result(runtime)})


# ---------------------------------------------------------------- watches and diagnostics


@websocket_api.websocket_command({vol.Required("type"): "ha_menu/watches/list"})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_watches_list(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    rev = runtime.menu_store.rev
    out = []
    for key, record in sorted(runtime.watches.records.items(), key=lambda kv: -kv[1].get("last_seen", 0)):
        user = await hass.auth.async_get_user(record.get("user_id", ""))
        out.append(
            {
                "key": key,
                **record,
                "user_name": user.name if user is not None else None,
                "rev_current": record.get("rev_seen") == rev,
            }
        )
    connection.send_result(msg["id"], {"watches": out})


@websocket_api.websocket_command({vol.Required("type"): "ha_menu/watches/forget", vol.Required("key"): str})
@websocket_api.require_admin
@callback
def ws_watches_forget(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    if not runtime.watches.async_forget(msg["key"]):
        connection.send_error(msg["id"], ERR_NOT_FOUND, "No watch with this key")
        return
    connection.send_result(msg["id"], {"ok": True})


@websocket_api.websocket_command({vol.Required("type"): "ha_menu/diagnostics"})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_diagnostics(hass: HomeAssistant, connection: ActiveConnection, msg: Msg) -> None:
    if (runtime := _runtime(hass, connection, msg)) is None:
        return
    connection.send_result(msg["id"], await diagnostics.async_build(hass, runtime))


COMMANDS = (
    ws_info,
    ws_menu_get,
    ws_menu_validate,
    ws_menu_save,
    ws_subscribe,
    ws_preview,
    ws_test_call,
    ws_import,
    ws_export,
    ws_area_suggest,
    ws_entity_suggest,
    ws_check_template,
    ws_pin_set,
    ws_pin_status,
    ws_pin_unlock,
    ws_users_list,
    ws_users_set_allowed,
    ws_token_create,
    ws_options_get,
    ws_options_set,
    ws_watches_list,
    ws_watches_forget,
    ws_diagnostics,
)


@callback
def async_register_commands(hass: HomeAssistant) -> None:
    """Register the commands of DESIGN.md 5.2. Call it once per HA run."""
    for command in COMMANDS:
        websocket_api.async_register_command(hass, command)
