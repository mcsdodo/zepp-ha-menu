"""Icons (DESIGN.md 7.4): the font list and the domain and type defaults."""

from __future__ import annotations

import json
from pathlib import Path

from homeassistant.core import HomeAssistant

ICONS_FILE = Path(__file__).parent / "frontend" / "icons.json"

DOMAIN_ICONS: dict[str, str] = {
    "light": "lightbulb",
    "switch": "power-socket-eu",
    "fan": "fan",
    "lock": "lock",
    "cover": "garage",
    "valve": "valve",
    "climate": "thermostat",
    "media_player": "television",
    "alarm_control_panel": "shield-home",
    "sensor": "gauge",
    "input_number": "gauge",
    "number": "gauge",
    "input_boolean": "toggle-switch-variant",
    "script": "play",
    "button": "power",
}

TYPE_ICONS: dict[str, str] = {
    "action": "play",
    "toggle": "power",
    "info": "gauge",
    "group": "folder-home",
    "cover": "garage",
    "level": "gauge",
    "select": "home-switch",
    "app": "home-automation",
}

GROUP_FALLBACK = "folder-home"

# Glyphs that the watch font had before and has no more (DESIGN.md 7.4): the
# brand glyphs. A stored menu or an export file can still name them. The load
# and the import use the new name in place of the old one.
REMOVED_ICONS: dict[str, str] = {
    "home-assistant": "home-automation",
    "z-wave": "home-automation",
    "zigbee": "home-automation",
    "dolby": "speaker",
}

_names: frozenset[str] | None = None


def load_names_sync() -> frozenset[str]:
    """Read icons.json (blocking: run it in an executor)."""
    global _names  # noqa: PLW0603
    if _names is None:
        _names = frozenset(json.loads(ICONS_FILE.read_text(encoding="utf-8")))
    return _names


async def async_load_names(hass: HomeAssistant) -> frozenset[str]:
    """Read icons.json once per process."""
    if _names is not None:
        return _names
    return await hass.async_add_executor_job(load_names_sync)


def names() -> frozenset[str]:
    """Return the font names. async_load_names must have run."""
    if _names is None:
        return load_names_sync()
    return _names


def font_name(value: object) -> str | None:
    """Return the font name of "mdi:<name>", or None when it is not in the font."""
    if not isinstance(value, str):
        return None
    value = value.strip()
    if not value.startswith("mdi:"):
        return None
    name = value[4:]
    return name if name in names() else None
