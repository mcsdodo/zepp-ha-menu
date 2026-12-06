"""A stored menu in the legacy item shape (DESIGN.md 6, 7.5).

The fixture tests/fixtures/legacy_menu.json is frozen: it is the output of the
removed GarminHomeAssistant converter for a generic menu (generic entity ids).
A live HA can have a menu of this shape in .storage/ha_menu.menu: action items
with a state template, `emoji_marks: true` and the lock, open-lock and pause
emoji, `mdi:*` icons and empty icons. The code must load, render, export and
save it again with no change.
"""

from __future__ import annotations

import copy
from typing import Any

from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry

from custom_components.ha_menu.backup import export_file, import_file
from custom_components.ha_menu.const import DOMAIN, STORE_MENU, STORE_MINOR_VERSION, STORE_VERSION
from custom_components.ha_menu.runtime import get_runtime
from custom_components.ha_menu.schema import menu_rev, validate, walk

from .conftest import ServiceLog, load_fixture


async def test_legacy_menu_loads_renders_and_saves(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    states: None,
    services: ServiceLog,
    entry_options: dict[str, Any],
) -> None:
    menu = load_fixture("legacy_menu.json")
    items = {item["name"]: item for item, *_ in walk(menu["items"])}
    assert [n for n, i in items.items() if i.get("emoji_marks")] == ["Garage", "Car", "PC"]
    hass_storage[STORE_MENU] = {
        "version": STORE_VERSION,
        "minor_version": STORE_MINOR_VERSION,
        "key": STORE_MENU,
        "data": {"menu": copy.deepcopy(menu), "rev": menu_rev(menu), "saved_at": 1, "saved_by": None},
    }
    entry = MockConfigEntry(domain=DOMAIN, title="HA Menu", data={}, options=entry_options)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    runtime = get_runtime(hass)
    assert runtime is not None
    assert runtime.menu_store.load_errors == []
    assert runtime.menu_store.menu == menu
    assert validate(menu, hass)[0] == []

    def record(name: str) -> dict[str, Any]:
        return runtime.renderer.render_fresh(items[name], runtime.menu_store.rev)

    # The emoji rule (7.5): the watch shows the text, a mark and a color.
    hass.states.async_set("cover.garage_door", "closed")
    rec = record("Garage")
    assert (rec["state"], rec["mark"], rec["color"]) == ("closed", "lock", "ok")
    hass.states.async_set("cover.garage_door", "open")
    rec = record("Garage")
    assert (rec["state"], rec["mark"], rec["color"]) == ("open", "lock-open", "bad")
    hass.states.async_set("cover.garage_door", "opening")
    rec = record("Garage")
    assert (rec["state"], rec["mark"], rec["color"]) == ("opening", "pause", "muted")
    hass.states.async_set("lock.car", "unlocked")
    rec = record("Car")
    assert (rec["state"], rec["mark"], rec["color"]) == ("unlocked", "lock-open", "bad")
    hass.states.async_set("button.pc_sleep", "unavailable")
    rec = record("PC")
    assert (rec["state"], rec["mark"], rec["color"]) == ("asleep", "", "muted")  # no mapping: removed
    rec = record("TV")
    assert rec["state"] == "" and rec["raw"] == ""  # the watch shows the tap hint
    for name in items:
        assert "error" not in record(name), name

    # Backup: export then import gives the same menu, with no notes.
    data = export_file(menu, "1.0.0")["data"]
    result = import_file(hass, copy.deepcopy(data), "auto", menu)
    assert result["menu"] == menu and result["notes"] == []
    assert result["diff"] == {"added": [], "changed": [], "removed": []}
    # A new save of the loaded menu is accepted.
    out = await runtime.async_save_menu(copy.deepcopy(menu), runtime.menu_store.rev, None)
    assert out["ok"], out
