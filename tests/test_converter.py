"""The GarminHomeAssistant converter (DESIGN.md 10) and the import (6.9).

The fixture tests/fixtures/garmin_menu.json is generic: it has one case for
each rule of 10.1, with generic entity ids.
"""

from __future__ import annotations

import copy
from typing import Any

import pytest

from homeassistant.core import HomeAssistant

from custom_components.ha_menu import converter
from custom_components.ha_menu.converter import (
    GarminConverter,
    ImportFailed,
    detect_format,
    house_icon,
    import_file,
    menu_diff,
)
from custom_components.ha_menu.runtime import HaMenuRuntime
from custom_components.ha_menu.schema import RE_ID, validate, walk

from .conftest import load_fixture, save_menu


@pytest.fixture
def garmin() -> dict[str, Any]:
    return load_fixture("garmin_menu.json")


def _convert(hass: HomeAssistant | None, data: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, str]]]:
    conv = GarminConverter(hass, set())
    menu = conv.convert(data)
    return menu, conv.notes


def _by_name(menu: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {item["name"]: item for item, *_ in walk(menu["items"])}


def _note_paths(notes: list[dict[str, str]]) -> list[str]:
    return [n["path"] for n in notes]


async def test_each_rule(hass: HomeAssistant, garmin: dict[str, Any]) -> None:
    menu, notes = _convert(hass, garmin)
    errors, _warnings = validate(menu, hass)
    assert errors == []
    items = _by_name(menu)
    paths = _note_paths(notes)

    # top: title cut to 24, $schema dropped (a note), no chips, no card title
    assert menu["title"] == "A home with a very long"
    assert "title" in paths and "$schema" in paths
    assert menu["chips"] == [] and menu["card"]["title"] == ""
    assert "$schema" not in menu

    # template with a valid tap_action: action; content to state; emoji: emoji_marks
    garage = items["Garage"]
    assert garage["type"] == "action"
    assert garage["entity"] == "cover.garage_door"
    assert garage["state"] == garmin["items"][0]["content"]
    assert garage["emoji_marks"] is True
    # data.entity_id moves to the target, where the panel action editor shows it
    assert garage["tap"] == {"action": "cover.stop_cover", "target": {"entity_id": "cover.garage_door"}}
    assert "confirm" not in garage

    # enabled false: hidden
    assert items["Porch (off)"]["hidden"] is True and items["Porch (off)"]["type"] == "toggle"

    # data as it is (an entity_id stays in data; a number stays a number)
    assert items["Car"]["tap"] == {"action": "script.car_lock_toggle", "data": {"lock_entity_id": "lock.car"}}
    gate = items["Open the gate"]
    assert gate["tap"]["data"] == {"door_id": 1}
    assert gate["confirm"] == {"text": "Open the front gate?"}
    assert "emoji_marks" not in gate

    # confirm text cut to 40 (a note)
    pc = items["PC"]
    assert pc["confirm"]["text"] == "Put the PC to sleep now and also lock it"
    assert len(pc["confirm"]["text"]) <= 40
    assert "items[4].tap_action.confirm" in paths
    assert pc["emoji_marks"] is True

    # tap: action; content on tap is dropped (a note)
    tv = items["TV"]
    assert tv["type"] == "action" and "state" not in tv and "entity" not in tv
    assert "items[5].content" in paths

    # template with no tap_action: info; info: info
    assert items["Outside"]["type"] == "info" and items["Outside"]["state"].startswith("{{")
    assert "emoji_marks" not in items["Outside"]  # the degree sign is not an emoji
    assert items["Humidity"]["type"] == "info"

    # toggle of a toggle domain; confirm on a toggle is dropped (a note)
    desk = items["Desk"]
    assert desk["type"] == "toggle" and "confirm" not in desk and "tap" not in desk
    assert "items[8].tap_action.confirm" in paths

    # toggle of another domain: action with <domain>.toggle (a note)
    heat = items["Heating"]
    assert heat["type"] == "action"
    assert heat["tap"] == {"action": "climate.toggle", "data": {"entity_id": "climate.hvac"}}
    assert heat["entity"] == "climate.hvac"
    assert "state" not in heat
    assert "items[9]" in paths

    # group: title kept; content dropped (a note); children
    group = items["Bedroom lights"]
    assert group["type"] == "group" and group["title"] == "Bedroom"
    assert [c["name"] for c in group["items"]] == ["left", "right"]
    assert group["items"][1]["hidden"] is True
    assert "items[10].content" in paths

    # other type: dropped (a note)
    assert "Unknown type" not in items
    assert "items[11]" in paths

    # tap_action.action; confirm true: {}; pin dropped (a note)
    fan = items["Fan switch"]
    assert fan["tap"]["action"] == "switch.turn_on"
    assert fan["confirm"] == {}
    assert "items[12].tap_action.pin" in paths

    # empty name: the object part of the entity id (a note)
    assert items["desk_lamp"]["type"] == "toggle"
    assert "items[13].name" in paths

    # name cut to 32 (a note)
    long = [i for i in menu["items"] if i.get("entity") == "switch.a_switch_with_a_very_long_name"][0]
    assert len(long["name"]) <= 32
    assert "items[14].name" in paths

    # a tap_action that is not <domain>.<service>: info, confirm dropped
    broken = items["Broken action"]
    assert broken["type"] == "info" and "tap" not in broken and "confirm" not in broken
    assert broken["state"] == "text"

    # a new id for each item, all different
    ids = [i["id"] for i, *_ in walk(menu["items"])]
    assert all(RE_ID.match(i) for i in ids) and len(set(ids)) == len(ids)

    # card.tiles: the first 3 top-level items that are not hidden
    assert menu["card"]["tiles"] == [garage["id"], items["Car"]["id"], gate["id"]]


async def test_icon_rules_with_no_attribute(hass: HomeAssistant, garmin: dict[str, Any]) -> None:
    menu, _notes = _convert(hass, garmin)
    items = _by_name(menu)
    assert items["Garage"]["icon"] == "mdi:garage"
    assert items["Car"]["icon"] == "mdi:car"  # the house rule: a lock gives car
    assert items["Open the gate"]["icon"] == "mdi:door"
    assert items["PC"]["icon"] == "mdi:desktop-tower"
    assert items["TV"]["icon"] == "mdi:television"
    assert items["Desk"]["icon"] == "mdi:lightbulb"
    assert items["Fan switch"]["icon"] == "mdi:lightbulb"
    assert items["Heating"]["icon"] == ""  # no rule
    assert items["Outside"]["icon"] == ""
    assert items["Bedroom lights"]["icon"] == "mdi:lightbulb"  # from the first child


async def test_icon_rules_with_an_attribute(hass: HomeAssistant, garmin: dict[str, Any]) -> None:
    hass.states.async_set("cover.garage_door", "closed", {"icon": "mdi:garage-variant"})
    hass.states.async_set("light.bed_left", "on", {"icon": "mdi:floor-lamp"})
    hass.states.async_set("lock.car", "locked", {"icon": "mdi:not-in-the-font"})
    menu, _notes = _convert(hass, garmin)
    items = _by_name(menu)
    assert items["Garage"]["icon"] == ""  # the runtime uses the same attribute
    assert items["Car"]["icon"] == "mdi:car"  # an attribute outside the font counts as none
    assert items["left"]["icon"] == ""
    assert items["Bedroom lights"]["icon"] == ""  # the first child icon is from its attribute


def test_house_icon_rules() -> None:
    assert house_icon("", "dahua.anything") == "door"
    assert house_icon("switch.front_door", "") == "door"
    assert house_icon("", "script.living_tv") == "television"
    assert house_icon("media_player.x", "") == "television"
    assert house_icon("", "script.pc_wake") == "desktop-tower"
    assert house_icon("", "script.npc") is None  # a word, not a part of a word
    assert house_icon("light.x", "") == "lightbulb"
    assert house_icon("sensor.x", "") is None
    # The order of icons.js: a cover service wins over a lock entity.
    assert house_icon("lock.x", "cover.stop_cover") == "garage"


async def test_emoji_items_render_as_the_watch_rendered_them(
    hass: HomeAssistant, runtime: HaMenuRuntime, garmin: dict[str, Any]
) -> None:
    menu, _notes = _convert(hass, garmin)
    await save_menu(runtime, menu)
    items = _by_name(menu)

    def record(name: str) -> dict[str, Any]:
        return runtime.renderer.render_fresh(items[name], runtime.menu_store.rev)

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


def test_detect_format() -> None:
    assert detect_format({"format": "ha_menu", "menu": {}}) == "ha_menu"
    assert detect_format({"$schema": "https://x/GarminHomeAssistant/schema.json", "items": []}) == "garmin"
    assert detect_format({"items": [{"type": "group", "items": [{"type": "tap"}]}]}) == "garmin"
    assert detect_format({"items": [{"type": "toggle", "entity": "light.x"}]}) is None
    assert detect_format({"format": "other", "items": [{"type": "tap"}]}) is None
    assert detect_format([1, 2]) is None


async def test_limits_of_the_converter(hass: HomeAssistant) -> None:
    deep = {"type": "group", "name": "g3", "items": [{"type": "group", "name": "g4", "items": []}]}
    data = {
        "items": [
            {"type": "group", "name": "g1", "items": [{"type": "group", "name": "g2", "items": [deep]}]},
            *[{"type": "info", "name": f"row {i}"} for i in range(45)],
            {"type": "toggle", "name": "no entity"},
            {"type": "info", "name": "", "content": "x"},
        ]
    }
    menu, notes = _convert(hass, data)
    assert validate(menu, hass)[0] == []
    assert len(menu["items"]) == 40
    g2 = menu["items"][0]["items"][0]
    assert g2["items"] == []  # g3 is on level 4: dropped
    assert any("list levels" in n["text"] for n in notes)
    assert sum("more than 40" in n["text"] for n in notes) == 8


async def test_import_garmin_with_diff(hass: HomeAssistant, runtime: HaMenuRuntime, garmin: dict[str, Any]) -> None:
    saved = runtime.menu_store.menu
    result = import_file(hass, garmin, "auto", saved)
    assert result["format"] == "garmin"
    assert result["notes"]
    new_ids = [i["id"] for i, *_ in walk(result["menu"]["items"])]
    assert result["diff"]["added"] == new_ids
    assert result["diff"]["changed"] == []
    assert set(result["diff"]["removed"]) == {i["id"] for i, *_ in walk(saved["items"])}
    assert not set(new_ids) & converter.menu_ids(saved)  # new ids do not take a saved id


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
    with pytest.raises(ImportFailed):
        import_file(hass, {"title": "x"}, "garmin", None)


def test_menu_diff_group_children() -> None:
    old = {"items": [{"id": "aaaaaa", "type": "group", "name": "G", "items": [{"id": "bbbbbb", "type": "info", "name": "x"}]}]}
    new = copy.deepcopy(old)
    new["items"][0]["items"][0]["name"] = "y"
    assert menu_diff(old, new) == {"added": [], "changed": ["bbbbbb"], "removed": []}
