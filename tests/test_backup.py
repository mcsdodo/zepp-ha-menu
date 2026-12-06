"""The import and the export of the own file format (DESIGN.md 6.9)."""

from __future__ import annotations

import copy
import time
from typing import Any

import pytest

from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry

from custom_components.ha_menu.backup import ImportFailed, export_file, import_file, menu_diff
from custom_components.ha_menu.runtime import HaMenuRuntime


async def test_import_own_format(hass: HomeAssistant, runtime: HaMenuRuntime, example_menu: dict[str, Any]) -> None:
    saved = runtime.menu_store.menu
    menu = copy.deepcopy(example_menu)
    menu["items"][2]["name"] = "Good night"
    menu["items"][3]["id"] = menu["items"][1]["id"]  # a duplicate id
    data = {"format": "ha_menu", "version": 1, "integration": "1.0.0", "menu": menu}
    result = import_file(hass, data, "auto", saved)
    assert result["format"] == "ha_menu"
    assert [n["path"] for n in result["notes"]] == ["items[3].id"]
    new_id = result["menu"]["items"][3]["id"]
    assert new_id != menu["items"][1]["id"]
    assert result["diff"] == {"added": [new_id], "changed": [menu["items"][2]["id"]], "removed": ["s4t1dd"]}


async def test_import_refuses_bad_files(hass: HomeAssistant) -> None:
    with pytest.raises(ImportFailed):
        import_file(hass, {"something": 1}, "auto", None)
    with pytest.raises(ImportFailed) as err:
        import_file(hass, {"format": "ha_menu", "menu": {"version": 2, "items": []}}, "auto", None)
    assert err.value.errors[0]["code"] == "bad_value"
    # A file of another format (here a GarminHomeAssistant menu.json) is refused.
    garmin = {"title": "Home", "items": [{"name": "TV", "type": "tap", "tap_action": {"service": "script.tv"}}]}
    with pytest.raises(ImportFailed):
        import_file(hass, garmin, "auto", None)
    with pytest.raises(ImportFailed):
        import_file(hass, {"version": 1, "items": []}, "ha_menu", None)  # a menu with no export wrapper


def test_menu_diff_group_children() -> None:
    old = {"items": [{"id": "aaaaaa", "type": "group", "name": "G", "items": [{"id": "bbbbbb", "type": "info", "name": "x"}]}]}
    new = copy.deepcopy(old)
    new["items"][0]["items"][0]["name"] = "y"
    assert menu_diff(old, new) == {"added": [], "changed": ["bbbbbb"], "removed": []}


async def test_export_then_import(hass: HomeAssistant, runtime: HaMenuRuntime, example_menu: dict[str, Any]) -> None:
    exported = export_file(example_menu, "1.0.0")
    assert exported["file_name"] == "ha-menu.json"
    assert exported["data"]["format"] == "ha_menu" and exported["data"]["menu"] == example_menu
    result = import_file(hass, copy.deepcopy(exported["data"]), "auto", example_menu)
    assert result["menu"] == example_menu and result["notes"] == [] and result["warnings"] == []
    assert result["diff"] == {"added": [], "changed": [], "removed": []}


# ---------------------------------------------------------------- the import warnings (6.9, 7.5)

SLOW = "{% for i in range(12000) %}{% for j in range(12000) %}{% endfor %}{% endfor %}x"


def _file(*items: dict[str, Any]) -> dict[str, Any]:
    menu = {"version": 1, "title": "Home", "chips": [], "card": {"tiles": [], "title": ""}, "items": list(items)}
    return {"format": "ha_menu", "version": 1, "integration": "1.0.0", "menu": menu}


async def test_import_runs_the_time_check_in_a_thread(
    hass: HomeAssistant, hass_ws_client: Any, runtime: HaMenuRuntime, entry: MockConfigEntry
) -> None:
    """A slow template gives the warning slow_template, and the import does not block HA."""
    hass.config_entries.async_update_entry(entry, options={**entry.options, "template_limit_s": 0.1})
    ws = await hass_ws_client(hass)
    data = _file({"id": "slow01", "type": "info", "name": "Slow", "state": SLOW})
    start = time.monotonic()
    await ws.send_json_auto_id({"type": "ha_menu/import", "data": data, "format": "auto"})
    msg = await ws.receive_json()
    took = time.monotonic() - start
    assert msg["success"], msg
    assert [(w["path"], w["code"]) for w in msg["result"]["warnings"]] == [("items[0].state", "slow_template")]
    assert took < 2, took
    # The import does not save, and it keeps the slow template for the preview (7.5).
    assert runtime.menu_store.slow == frozenset()
    assert runtime.import_slow == frozenset({SLOW})


async def test_import_gives_the_validate_warnings(hass: HomeAssistant, runtime: HaMenuRuntime) -> None:
    data = _file({"id": "miss01", "type": "toggle", "name": "Gone", "entity": "light.not_here"})
    result = import_file(hass, data, "auto", runtime.menu_store.menu)
    assert [(w["path"], w["code"]) for w in result["warnings"]] == [("items[0].entity", "entity_missing")]
