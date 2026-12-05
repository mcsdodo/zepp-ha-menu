"""ha_menu/area/suggest (DESIGN.md 5.3, E13): a draft group from the entities of an area."""

from __future__ import annotations

from typing import Any

from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er

from . import icons
from .const import LIMITS
from .converter import new_id
from .domains import TOGGLE_DOMAINS, domain_of

MAX_ROWS = 30

# The domains of 5.3, in its order. The specific rows win over the toggle
# table: lock, cover, media_player and script have their own row.
_SPECIFIC = {
    "lock": "lock",
    "cover": "cover",
    "climate": "level",
    "input_number": "level",
    "number": "level",
    "media_player": "level",
    "select": "select",
    "input_select": "select",
    "sensor": "info",
    "binary_sensor": "info",
    "scene": "action",
    "script": "action",
    "button": "action",
}
_TOGGLES = [d for d in TOGGLE_DOMAINS if d not in _SPECIFIC]
DOMAIN_ORDER: list[str] = [*_TOGGLES, *_SPECIFIC]
ACTION_SERVICES = {"scene": "scene.turn_on", "script": "script.turn_on", "button": "button.press"}


class AreaNotFound(Exception):
    """No area with this id."""


def _row(domain: str) -> str | None:
    if domain in _TOGGLES:
        return "toggle"
    return _SPECIFIC.get(domain)


def _name(hass: HomeAssistant, entry: er.RegistryEntry) -> str:
    state = hass.states.get(entry.entity_id)
    name = state.attributes.get("friendly_name") if state is not None else None
    if not isinstance(name, str) or not name.strip():
        name = entry.name or entry.original_name or entry.entity_id.split(".", 1)[1]
    return str(name).strip()[: LIMITS["name"]]


def _item(hass: HomeAssistant, entry: er.RegistryEntry, taken: set[str]) -> dict[str, Any]:
    entity = entry.entity_id
    domain = domain_of(entity)
    row = _row(domain)
    item: dict[str, Any] = {"id": new_id(taken), "type": row, "name": _name(hass, entry), "entity": entity}
    if row == "lock":
        item["type"] = "toggle"
        item["confirm"] = {"when": "{{ is_state('%s', 'locked') }}" % entity}
    elif row == "action":
        item["tap"] = {"action": ACTION_SERVICES[domain], "target": {"entity_id": entity}}
    if entry.entity_category in (EntityCategory.CONFIG, EntityCategory.DIAGNOSTIC):
        item["hidden"] = True
    return item


def suggest(hass: HomeAssistant, area_id: str, taken: set[str]) -> dict[str, Any]:
    """Return {group, skipped}. Raises AreaNotFound."""
    area = ar.async_get(hass).async_get_area(area_id)
    if area is None:
        raise AreaNotFound(area_id)
    ent_reg = er.async_get(hass)
    dev_reg = dr.async_get(hass)
    found: list[er.RegistryEntry] = []
    for entry in ent_reg.entities.values():
        if entry.disabled_by is not None:
            continue
        if entry.area_id == area_id:
            found.append(entry)
        elif entry.area_id is None and entry.device_id:
            device = dev_reg.async_get(entry.device_id)
            if device is not None and device.area_id == area_id:
                found.append(entry)
    rows = [e for e in found if _row(domain_of(e.entity_id)) is not None]
    skipped = len(found) - len(rows)

    def key(e: er.RegistryEntry) -> tuple[int, int, str]:
        late = 1 if e.entity_category in (EntityCategory.CONFIG, EntityCategory.DIAGNOSTIC) else 0
        return late, DOMAIN_ORDER.index(domain_of(e.entity_id)), _name(hass, e).lower()

    rows.sort(key=key)
    skipped += max(len(rows) - MAX_ROWS, 0)
    rows = rows[:MAX_ROWS]
    taken = set(taken)
    group: dict[str, Any] = {
        "id": new_id(taken),
        "type": "group",
        "name": (area.name or area_id).strip()[: LIMITS["name"]] or area_id[: LIMITS["name"]],
        "icon": f"mdi:{icons.font_name(area.icon)}" if icons.font_name(area.icon) else "",
        "items": [_item(hass, e, taken) for e in rows],
    }
    return {"group": group, "skipped": skipped}
