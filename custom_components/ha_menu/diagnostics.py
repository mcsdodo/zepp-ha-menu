"""Diagnostics (DESIGN.md 13, F6, E12).

The same content goes to the HA diagnostics download and to
ha_menu/diagnostics. Not in the file: addresses, tokens, user names and
ids, item names, entity ids, template texts, action names and data, PIN
data, the menu itself.
"""

from __future__ import annotations

from collections import Counter
from typing import TYPE_CHECKING, Any

from homeassistant.components.diagnostics import async_redact_data
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import __version__ as HA_VERSION
from homeassistant.core import HomeAssistant

from . import clock
from .const import (
    API,
    API_MIN,
    CONF_ALLOWED_USERS,
    CONF_HOLD_S,
    CONF_TEMPLATE_LIMIT_S,
    CONF_TOGGLE_WAIT_S,
    INTEGRATION_VERSION,
    TYPES,
)
from .schema import template_fields, walk

if TYPE_CHECKING:
    from .runtime import HaMenuRuntime

# A last guard: the content is built with none of these keys.
TO_REDACT = {
    "token",
    "access_token",
    "user_id",
    "user_name",
    "name",
    "entity",
    "entity_id",
    "template",
    "tap",
    "data",
    "target",
    "hash",
    "salt",
    "address",
    "url",
    "watch",
    "key",
}


def _menu_stats(runtime: HaMenuRuntime) -> dict[str, Any]:
    menu = runtime.menu_store.menu
    by_type: Counter[str] = Counter({t: 0 for t in TYPES})
    stats: Counter[str] = Counter()
    levels = 0
    for item, _path, level, parents in walk(menu.get("items") or []):
        by_type[str(item.get("type"))] += 1
        levels = max(levels, level)
        if item.get("hidden") is True or any(p.get("hidden") is True for p in parents):
            stats["hidden"] += 1
        confirm = item.get("confirm")
        if isinstance(confirm, dict):
            stats["confirm"] += 1
            if confirm.get("when"):
                stats["confirm_when"] += 1
        pin = item.get("pin")
        if isinstance(pin, dict):
            stats[f"pin_{pin.get('mode')}"] += 1
        if item.get("visible"):
            stats["visible"] += 1
    return {
        "items_by_type": dict(by_type),
        "groups": by_type["group"],
        "list_levels": levels,
        "hidden": stats["hidden"],
        "confirm": stats["confirm"],
        "confirm_when": stats["confirm_when"],
        "pin_check": stats["pin_check"],
        "pin_code": stats["pin_code"],
        "visible": stats["visible"],
        "chips": len(menu.get("chips") or []),
        "tiles": len((menu.get("card") or {}).get("tiles") or []),
        "template_fields": sum(1 for _ in template_fields(menu)),
        "rev": runtime.menu_store.rev,
        "load_errors": [e["code"] for e in runtime.menu_store.load_errors],
        "load_warnings": [e["code"] for e in runtime.menu_store.load_warnings],
    }


def _versions() -> dict[str, Any]:
    return {"integration": INTEGRATION_VERSION, "api": API, "api_min": API_MIN, "home_assistant": HA_VERSION}


async def async_build(hass: HomeAssistant, runtime: HaMenuRuntime) -> dict[str, Any]:
    """The diagnostics content of DESIGN.md 13."""
    options = runtime.options
    allowed = list(options.get(CONF_ALLOWED_USERS) or [])
    admin = False
    for user_id in allowed:
        user = await hass.auth.async_get_user(user_id)
        if user is not None and user.is_admin:
            admin = True
    menu = runtime.menu_store.menu
    types = {item["id"]: item.get("type") for item, *_ in walk(menu.get("items") or []) if isinstance(item.get("id"), str)}
    render = {
        item_id: {
            "type": types[item_id],
            "error_class": stats.error_class,
            "max_ms": round(stats.max_ms, 1),
        }
        for item_id, stats in runtime.renderer.stats.items()
        if item_id in types
    }
    pins: dict[str, Any] = {}
    for item, *_ in walk(menu.get("items") or []):
        if isinstance(item.get("pin"), dict) and isinstance(item.get("id"), str):
            pins[item["id"]] = {
                "mode": item["pin"].get("mode"),
                "set": runtime.pins.is_set(item["id"]),
                "locked": runtime.pins.locked_left(item["id"]) > 0,
            }
    now = clock.wall()
    watches = [
        {
            "model": record.get("model"),
            "app": record.get("app"),
            "api": record.get("api"),
            "rev_current": record.get("rev_seen") == runtime.menu_store.rev,
            "last_seen_h": round((now - record.get("last_seen", now)) / 3600, 1),
            "last_error": (record.get("last_error") or {}).get("code"),
            "counts": dict(record.get("counts") or {}),
        }
        for record in sorted(runtime.watches.records.values(), key=lambda r: -r.get("last_seen", 0))
    ]
    data = {
        "versions": _versions(),
        "options": {
            CONF_HOLD_S: options[CONF_HOLD_S],
            CONF_TOGGLE_WAIT_S: options[CONF_TOGGLE_WAIT_S],
            CONF_TEMPLATE_LIMIT_S: options[CONF_TEMPLATE_LIMIT_S],
            "allowed_users": len(allowed),
            "allowed_admin": admin,
        },
        "menu": _menu_stats(runtime),
        "render": render,
        "pin": pins,
        "calls": dict(sorted(runtime.call_counts.items())),
        "watches": watches,
    }
    return async_redact_data(data, TO_REDACT)


async def async_get_config_entry_diagnostics(hass: HomeAssistant, entry: ConfigEntry) -> dict[str, Any]:
    """The HA diagnostics download of the entry.

    An entry that did not load (for example setup_error) has no runtime data:
    the file then has the versions and the state of the entry only.
    """
    runtime = getattr(entry, "runtime_data", None)
    if runtime is None:
        return {"versions": _versions(), "entry_state": entry.state.value, "loaded": False}
    return await async_build(hass, runtime)
