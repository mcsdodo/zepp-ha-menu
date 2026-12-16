"""Rendering (DESIGN.md 7): order, truth rule, records, icons, cache."""

from __future__ import annotations

from pathlib import Path
import re
from typing import Any
from unittest.mock import patch

import pytest

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import TemplateError
from homeassistant.helpers import entity_registry as er, translation

from custom_components.ha_menu import icons
from custom_components.ha_menu.render import Renderer, card_select, truth
from custom_components.ha_menu.runtime import HaMenuRuntime, get_runtime
from custom_components.ha_menu.words import WATCH_STATES

from .conftest import load_fixture, save_menu

REPO = Path(__file__).parent.parent


@pytest.fixture
async def ws_admin(hass: HomeAssistant, hass_ws_client: Any, entry: Any) -> Any:
    """A websocket client of an admin."""
    return await hass_ws_client(hass)


@pytest.fixture
async def renderer(hass: HomeAssistant, states: None) -> Renderer:
    await icons.async_load_names(hass)
    return Renderer(hass)


def menu_of(*items: dict[str, Any], **top: Any) -> dict[str, Any]:
    menu = {"version": 1, "title": "Home", "chips": [], "card": {"tiles": [], "title": ""}, "items": list(items)}
    menu.update(top)
    return menu


def records(renderer: Renderer, *items: dict[str, Any], **kw: Any) -> dict[str, dict[str, Any]]:
    return renderer.render_menu(menu_of(*items), "r", **kw).records


@pytest.mark.parametrize(
    ("result", "expected"),
    [
        ("false", False), ("False", False), (" 0 ", False), ("no", False), ("OFF", False), ("none", False),
        ("", False), ("None", False), ("true", True), ("locked", True), ("unknown", True), ("1", True), ("x", True),
    ],
)
def test_truth_rule(result: str, expected: bool) -> None:
    assert truth(result) is expected


async def test_example_records_match_design(renderer: Renderer, example_menu: dict[str, Any]) -> None:
    """The records equal the MENU answer of DESIGN.md 7.7 (without the samples rev and arev)."""
    snap = renderer.render_menu(example_menu, "r")
    answer = load_fixture("menu_answer_example.json")
    static = {"id", "type", "name", "arev", "exit", "title", "items", "buttons", "app", "history"}

    def check(items: list[dict[str, Any]]) -> None:
        for item in items:
            expected = {k: v for k, v in item.items() if k not in static}
            assert snap.records[item["id"]] == expected, item["id"]
            if "items" in item:
                check(item["items"])

    check(answer["items"])
    assert snap.chips == answer["chips"]
    assert snap.card_title == answer["card"]["title"]
    assert "h0d3nn" not in snap.records


async def test_visible_false_record(renderer: Renderer) -> None:
    item = {"id": "aaaaa1", "type": "toggle", "name": "T", "entity": "light.bed_light", "visible": "{{ 'off' }}", "icon": "mdi:bed"}
    assert records(renderer, item)["aaaaa1"] == {"visible": False, "icon": "bed"}
    item["visible"] = "{{ 'locked' }}"
    assert "visible" not in records(renderer, item)["aaaaa1"]
    # A visible template that fails counts as true, with the error.
    item["visible"] = "{{ 1 / 0 }}"
    rec = records(renderer, item)["aaaaa1"]
    assert "visible" not in rec and rec["error"] == "template"


async def test_confirm_when_truth_rule(renderer: Renderer, hass: HomeAssistant) -> None:
    item = {
        "id": "aaaaa1", "type": "toggle", "name": "Door", "entity": "lock.front_door",
        "confirm": {"when": "{{ states('lock.front_door') }}"},
    }
    # "locked" is true by the truth rule: a confirm is needed.
    assert records(renderer, item)["aaaaa1"]["confirm"] == "Door?"
    item["confirm"] = {"text": "Sure?", "when": "{{ is_state('lock.front_door', 'unlocked') }}"}
    assert records(renderer, item)["aaaaa1"]["confirm"] == ""
    item["confirm"] = {"text": "Sure?", "when": "{{ 1 / 0 }}"}
    rec = records(renderer, item)["aaaaa1"]
    assert rec["confirm"] == "Sure?" and rec["error"] == "template"
    item["confirm"] = {}
    assert records(renderer, item)["aaaaa1"]["confirm"] == "Door?"


async def test_states_map_and_star(renderer: Renderer, hass: HomeAssistant) -> None:
    item = {
        "id": "aaaaa1", "type": "cover", "name": "G", "entity": "cover.garage_door",
        "states": {"closed": {"color": "ok", "text": "Zatvorená"}, "*": {"color": "on", "mark": "pause"}},
    }
    rec = records(renderer, item)["aaaaa1"]
    assert (rec["state"], rec["color"], rec["mark"]) == ("Zatvorená", "ok", "")
    hass.states.async_set("cover.garage_door", "opening")
    rec = records(renderer, item)["aaaaa1"]
    assert (rec["state"], rec["color"], rec["mark"]) == ("", "on", "pause")
    # With a state template, the key is the template result.
    item["state"] = "{{ 'closed' }}"
    rec = records(renderer, item)["aaaaa1"]
    assert (rec["state"], rec["color"]) == ("Zatvorená", "ok")


async def test_color_template_wins(renderer: Renderer) -> None:
    item = {
        "id": "aaaaa1", "type": "info", "name": "I", "entity": "lock.front_door",
        "states": {"locked": {"color": "ok", "mark": "lock"}}, "color": "{{ 'bad' }}",
    }
    rec = records(renderer, item)["aaaaa1"]
    assert (rec["color"], rec["mark"]) == ("bad", "lock")
    # A color result that is not one of the 4 colors is ignored.
    item["color"] = "{{ 'pink' }}"
    rec = records(renderer, item)["aaaaa1"]
    assert rec["color"] == "ok"


async def test_emoji_in_state_is_plain_text(renderer: Renderer) -> None:
    """The emoji rule is removed: an emoji gives no mark and no color."""
    item = {"id": "aaaaa1", "type": "info", "name": "I", "state": "\U0001f513 otvorená"}
    rec = records(renderer, item)["aaaaa1"]
    assert (rec["state"], rec["color"], rec["mark"]) == ("\U0001f513 otvorená", "muted", "")


async def test_domain_defaults(renderer: Renderer, hass: HomeAssistant) -> None:
    lock = {"id": "aaaaa1", "type": "toggle", "name": "L", "entity": "lock.front_door"}
    cover = {"id": "aaaaa2", "type": "cover", "name": "C", "entity": "cover.garage_door"}
    recs = records(renderer, lock, cover)
    assert (recs["aaaaa1"]["color"], recs["aaaaa1"]["mark"]) == ("ok", "lock")
    assert (recs["aaaaa2"]["color"], recs["aaaaa2"]["mark"]) == ("ok", "")
    for state, color, mark in (("unlocked", "bad", "lock-open"), ("jammed", "bad", "lock-open"), ("open", "bad", "lock-open")):
        hass.states.async_set("lock.front_door", state)
        rec = records(renderer, lock)["aaaaa1"]
        assert (rec["color"], rec["mark"]) == (color, mark)
    for state, color in (("open", "bad"), ("opening", "on"), ("closing", "on")):
        hass.states.async_set("cover.garage_door", state)
        assert records(renderer, cover)["aaaaa2"]["color"] == color
    # A states map or a color turns the domain default off.
    lock2 = dict(lock, states={"x": {"color": "ok"}})
    assert records(renderer, lock2)["aaaaa1"]["mark"] == ""


async def test_toggle_on_color(renderer: Renderer) -> None:
    on = {"id": "aaaaa1", "type": "toggle", "name": "A", "entity": "light.kitchen_lights"}
    off = {"id": "aaaaa2", "type": "toggle", "name": "B", "entity": "light.bed_light"}
    recs = records(renderer, on, off)
    assert (recs["aaaaa1"]["color"], recs["aaaaa1"]["on"]) == ("on", True)
    assert (recs["aaaaa2"]["color"], recs["aaaaa2"]["on"]) == ("muted", False)


async def test_group_count_and_color(renderer: Renderer, hass: HomeAssistant) -> None:
    a = {"id": "aaaaa1", "type": "toggle", "name": "A", "entity": "light.bed_light"}
    b = {"id": "aaaaa2", "type": "toggle", "name": "B", "entity": "light.kitchen_lights", "visible": "{{ false }}"}
    c = {"id": "aaaaa3", "type": "toggle", "name": "C", "entity": "switch.decorative_lights", "hidden": True}
    group = {"id": "ggggg1", "type": "group", "name": "G", "items": [a, b, c]}
    rec = records(renderer, group)["ggggg1"]
    # B is on but has visible false, C is on but hidden: the group is muted.
    assert rec["count"] is True and rec["color"] == "muted" and rec["state"] == "" and rec["raw"] == ""
    hass.states.async_set("light.bed_light", "on")
    assert records(renderer, group)["ggggg1"]["color"] == "on"
    # A group with a state or a color has no count.
    assert "count" not in records(renderer, dict(group, state="{{ 'x' }}"))["ggggg1"]
    rec = records(renderer, dict(group, color="{{ 'bad' }}"))["ggggg1"]
    assert "count" not in rec and rec["color"] == "bad"


async def test_icon_order(renderer: Renderer, hass: HomeAssistant) -> None:
    hass.states.async_set("light.attr", "on", {"icon": "mdi:ceiling-light"})
    hass.states.async_set("light.badattr", "on", {"icon": "mdi:no-such-icon"})
    items = [
        {"id": "aaaaa1", "type": "toggle", "name": "A", "entity": "light.attr", "icon": "mdi:bed"},
        {"id": "aaaaa2", "type": "toggle", "name": "B", "entity": "light.attr"},
        {"id": "aaaaa3", "type": "toggle", "name": "C", "entity": "light.badattr"},
        {"id": "aaaaa4", "type": "action", "name": "D", "tap": {"action": "a.b"}},
        {"id": "aaaaa5", "type": "toggle", "name": "E", "entity": "light.attr", "icon": "{{ 'mdi:not-there' }}"},
        {"id": "aaaaa6", "type": "toggle", "name": "F", "entity": "light.attr", "icon": "{{ 'mdi:door' }}"},
        {"id": "aaaaa7", "type": "info", "name": "G", "entity": "weather.home"},
        {"id": "aaaaa8", "type": "app", "name": "H", "app": {"target": "music"}},
    ]
    recs = records(renderer, *items)
    assert [recs[i["id"]]["icon"] for i in items] == [
        "bed", "ceiling-light", "lightbulb", "play", "ceiling-light", "door", "gauge", "home-automation",
    ]


async def test_group_icon_rule(renderer: Renderer) -> None:
    plain = {"id": "aaaaa1", "type": "action", "name": "A", "tap": {"action": "a.b"}}
    lamp = {"id": "aaaaa2", "type": "toggle", "name": "B", "entity": "light.bed_light"}
    group = {"id": "ggggg1", "type": "group", "name": "G", "items": [plain, lamp]}
    assert records(renderer, group)["ggggg1"]["icon"] == "lightbulb"
    group["items"] = [plain]
    assert records(renderer, group)["ggggg1"]["icon"] == "folder-home"
    group["icon"] = "mdi:sofa"
    assert records(renderer, group)["ggggg1"]["icon"] == "sofa"


async def test_one_bad_template_breaks_one_item(renderer: Renderer) -> None:
    bad = {"id": "aaaaa1", "type": "info", "name": "A", "entity": "sensor.outside_temperature", "state": "{{ 1 / 0 }}"}
    good = {"id": "aaaaa2", "type": "info", "name": "B", "state": "{{ 'fine' }}"}
    snap = renderer.render_menu(menu_of(bad, good), "r")
    # The failed field gets its default (7.1) and the record gets error: template.
    assert snap.records["aaaaa1"]["error"] == "template"
    assert snap.records["aaaaa1"]["state"] == "15.6 °C"
    assert "division by zero" in snap.errors["aaaaa1"]
    assert snap.records["aaaaa2"] == {"state": "fine", "raw": "", "color": "muted", "mark": "", "icon": "gauge"}
    assert renderer.stats["aaaaa1"].error_class == "TemplateError"


async def test_default_state_lines(renderer: Renderer, hass: HomeAssistant) -> None:
    hass.states.async_set("sensor.word", "sunny")
    hass.states.async_set("input_number.n", "60.0", {"min": 0, "max": 100, "step": 10, "unit_of_measurement": "%"})
    hass.states.async_set("light.dark", "unavailable")
    items = [
        {"id": "aaaaa1", "type": "action", "name": "A", "entity": "lock.front_door", "tap": {"action": "a.b"}},
        {"id": "aaaaa2", "type": "toggle", "name": "B", "entity": "lock.front_door"},
        {"id": "aaaaa3", "type": "info", "name": "C", "entity": "sensor.outside_temperature"},
        {"id": "aaaaa4", "type": "info", "name": "D", "entity": "sensor.word"},
        {"id": "aaaaa5", "type": "cover", "name": "E", "entity": "cover.garage_door"},
        {"id": "aaaaa6", "type": "level", "name": "F", "entity": "input_number.n"},
        {"id": "aaaaa7", "type": "level", "name": "G", "entity": "light.dark"},
        {"id": "aaaaa8", "type": "select", "name": "H", "entity": "select.speed"},
        {"id": "aaaaa9", "type": "app", "name": "I", "app": {"target": "todo"}},
        {"id": "aaaab1", "type": "toggle", "name": "J", "entity": "light.not_there"},
    ]
    recs = records(renderer, *items)
    got = [(recs[i["id"]]["state"], recs[i["id"]]["raw"]) for i in items]
    assert got == [
        ("", "locked"), ("", "locked"), ("15.6 °C", "15.6"), ("", "sunny"), ("", "closed"),
        ("60 %", "60.0"), ("", "unavailable"), ("ridiculous_speed", "ridiculous_speed"), ("", ""),
        ("", "unavailable"),
    ]
    assert recs["aaaaa6"]["level"] == {"value": 60, "min": 0, "max": 100, "step": 10, "unit": "%"}
    assert recs["aaaaa7"]["level"]["value"] is None
    # A fan: the row shows the percentage of HA, the level has the value on the step.
    hass.states.async_set("fan.hall", "on", {"percentage": 66, "percentage_step": 100 / 3})
    fan = records(renderer, {"id": "aaaab2", "type": "level", "name": "K", "entity": "fan.hall"})["aaaab2"]
    assert fan["state"] == "66 %"
    assert fan["level"] == {"value": 66.8, "min": 0, "max": 100, "step": 33.4, "unit": "%"}


async def test_info_number_uses_the_display_precision_of_ha(renderer: Renderer, hass: HomeAssistant) -> None:
    """An info row shows a sensor number as HA shows it (DESIGN.md 7.1). raw and the states key do not change."""
    registry = er.async_get(hass)
    entity = registry.async_get_or_create("sensor", "test", "hum", suggested_object_id="humidity").entity_id
    hass.states.async_set(entity, "81.5599975585938", {"unit_of_measurement": "%"})
    item = {"id": "aaaaa1", "type": "info", "name": "Humidity", "entity": entity}

    def row(**extra: Any) -> tuple[str, str]:
        rec = records(renderer, dict(item, **extra))["aaaaa1"]
        return rec["state"], rec["raw"]

    # No precision in the registry: the number stays as it is.
    assert row() == ("81.5599975585938 %", "81.5599975585938")
    # The precision of the integration, then the choice of the user (it wins).
    registry.async_update_entity_options(entity, "sensor", {"suggested_display_precision": 1})
    assert row() == ("81.6 %", "81.5599975585938")
    registry.async_update_entity_options(entity, "sensor", {"suggested_display_precision": 1, "display_precision": 0})
    assert row() == ("82 %", "81.5599975585938")
    # The states map still compares with the full value, and a template gets the full value.
    assert row(states={"81.5599975585938": {"text": "wet"}})[0] == "wet"
    assert row(states={"82": {"text": "never"}})[0] == "82 %"
    assert row(state="{{ states('%s') }}" % entity)[0] == "81.5599975585938"


async def test_level_value_is_not_rounded(renderer: Renderer, hass: HomeAssistant) -> None:
    """A level value goes back to HA in a call, so it keeps its decimals (DESIGN.md 7.1)."""
    hass.states.async_set("number.gain", "1.25", {"min": 0, "max": 2, "step": 0.05})
    er.async_get(hass).async_get_or_create("number", "test", "gain", suggested_object_id="gain")
    rec = records(renderer, {"id": "aaaaa1", "type": "level", "name": "Gain", "entity": "number.gain"})["aaaaa1"]
    assert rec["state"] == "1.25" and rec["level"]["value"] == 1.25


def info(item_id: str, entity: str, **fields: Any) -> dict[str, Any]:
    return {"id": item_id, "type": "info", "name": "N", "entity": entity, **fields}


@pytest.fixture
async def words_sk(hass: HomeAssistant, renderer: Renderer) -> Renderer:
    """HA in Slovak, with the state words of some integrations, as after a start of HA."""
    hass.config.language = "sk"
    await translation.async_load_integrations(
        hass, {"alarm_control_panel", "binary_sensor", "cover", "moon", "sensor", "update", "vacuum"}
    )
    return renderer


async def test_word_of_ha_for_a_state_that_the_watch_does_not_know(words_sk: Renderer, hass: HomeAssistant) -> None:
    moon = er.async_get(hass).async_get_or_create(
        "sensor", "moon", "m1", suggested_object_id="moon", translation_key="phase"
    )
    hass.states.async_set(moon.entity_id, "full_moon")
    hass.states.async_set("vacuum.robot", "returning")
    hass.states.async_set("alarm_control_panel.home", "armed_away")
    hass.states.async_set("cover.garage_door", "stopped")
    hass.states.async_set("sensor.word", "free_text")
    hass.states.async_set("update.core", "on")
    cover = {"id": "aaaaa6", "type": "cover", "name": "C", "entity": "cover.garage_door"}
    recs = records(
        words_sk,
        info("aaaaa1", moon.entity_id), info("aaaaa2", "vacuum.robot"), info("aaaaa3", "alarm_control_panel.home"),
        info("aaaaa4", "sensor.word"), info("aaaaa5", "update.core"), cover,
    )
    assert {k: (r["state"], r["raw"]) for k, r in recs.items()} == {
        "aaaaa1": ("Spln", "full_moon"),
        "aaaaa2": ("Návrat do doku", "returning"),
        "aaaaa3": ("Zabezpečený v neprítomnosti", "armed_away"),
        "aaaaa4": ("", "free_text"),
        "aaaaa5": ("Aktualizácia k dispozícii", "on"),
        "aaaaa6": ("Zastavené", "stopped"),
    }


async def test_word_of_a_binary_sensor_comes_from_its_device_class(words_sk: Renderer, hass: HomeAssistant) -> None:
    def word(state: str, **attrs: Any) -> str:
        hass.states.async_set("binary_sensor.b", state, attrs)
        return records(words_sk, info("aaaaa1", "binary_sensor.b"))["aaaaa1"]["state"]

    assert word("on", device_class="door") == "Otvorené"
    assert word("off", device_class="motion") == "Čisté"
    # A word that is only "on" or "off" stays with the watch, in the watch language.
    assert word("on") == word("on", device_class="power") == ""
    assert word("unavailable", device_class="door") == ""


async def test_watch_keeps_its_own_words(words_sk: Renderer, hass: HomeAssistant) -> None:
    await translation.async_load_integrations(hass, {"lock", "light"})
    items = []
    for n, (itype, entity, state) in enumerate((
        ("toggle", "lock.front_door", "locked"), ("info", "lock.back_door", "jammed"),
        ("toggle", "light.x", "on"), ("cover", "cover.garage_door", "opening"), ("info", "vacuum.robot", "unavailable"),
    )):
        hass.states.async_set(entity, state)
        items.append({"id": f"aaaaa{n}", "type": itype, "name": "N", "entity": entity})
    assert [r["state"] for r in records(words_sk, *items).values()] == [""] * 5


def test_watch_states_are_the_list_of_the_watch() -> None:
    source = (REPO / "watch-app/app/shared/texts.js").read_text(encoding="utf-8")
    keys = re.search(r"STATE_KEYS = \{(.*?)\}", source, re.S)
    assert keys is not None
    assert set(re.findall(r"^\s*'?(\w+)'?:", keys[1], re.M)) == WATCH_STATES


async def test_word_of_ha_changes_only_the_text(words_sk: Renderer, hass: HomeAssistant) -> None:
    """The key of the states map, the color, confirm.when and the tap hint use the raw state."""
    hass.states.async_set("vacuum.robot", "docked")
    states = {"docked": {"color": "ok", "mark": "lock"}, "V doku": {"color": "bad"}}
    recs = records(
        words_sk,
        info("aaaaa1", "vacuum.robot", states=states),
        info("aaaaa2", "vacuum.robot", states={"docked": {"text": "Doma"}}),
        info("aaaaa3", "vacuum.robot", state="{{ states('vacuum.robot') }}"),
        info("aaaaa4", "vacuum.robot", state="{{ 1 / 0 }}"),
        {
            "id": "aaaaa5", "type": "action", "name": "A", "entity": "vacuum.robot", "tap": {"action": "vacuum.start"},
            "confirm": {"text": "Štart?", "when": "{{ is_state('vacuum.robot', 'docked') }}"},
        },
    )
    first = recs["aaaaa1"]
    assert (first["state"], first["raw"], first["color"], first["mark"]) == ("V doku", "docked", "ok", "lock")
    assert recs["aaaaa2"]["state"] == "Doma"
    assert recs["aaaaa3"]["state"] == "docked"
    # The watch shows "template error" only with an empty state.
    assert (recs["aaaaa4"]["state"], recs["aaaaa4"]["error"]) == ("", "template")
    assert (recs["aaaaa5"]["state"], recs["aaaaa5"]["confirm"]) == ("", "Štart?")


async def test_no_word_before_the_translations_load(renderer: Renderer, hass: HomeAssistant) -> None:
    """No load and no error in the render: the watch shows the raw state, as before."""
    hass.config.language = "de"
    hass.states.async_set("vacuum.robot", "docked")
    rec = records(renderer, info("aaaaa1", "vacuum.robot"))["aaaaa1"]
    assert (rec["state"], rec["raw"]) == ("", "docked")


async def test_state_cut_to_64(renderer: Renderer) -> None:
    item = {"id": "aaaaa1", "type": "info", "name": "A", "state": "{{ 'x' * 100 }}"}
    assert records(renderer, item)["aaaaa1"]["state"] == "x" * 64


async def test_chips_and_card_title(renderer: Renderer) -> None:
    menu = menu_of(
        chips=[
            {"id": "cccc01", "icon": "mdi:lightbulb", "text": "{{ 'abcdefghijklmnop' }}", "color": "{{ 'on' }}"},
            {"id": "cccc02", "icon": "{{ 'mdi:nope' }}", "text": "x", "color": "pink"},
            {"id": "cccc03", "icon": "", "text": "{{ 1 / 0 }}", "color": "ok"},
        ],
        card={"tiles": [], "title": "{{ 1 / 0 }}"},
    )
    snap = renderer.render_menu(menu, "r")
    assert snap.chips == [
        {"id": "cccc01", "icon": "lightbulb", "text": "abcdefghijkl", "color": "on"},
        {"id": "cccc02", "icon": "", "text": "x", "color": "muted"},
        {"id": "cccc03", "icon": "", "text": "", "color": "muted", "error": "template"},
    ]
    assert snap.card_title == ""


async def test_hidden_and_preview(renderer: Renderer, example_menu: dict[str, Any]) -> None:
    group = {"id": "ggggg1", "type": "group", "name": "G", "hidden": True, "items": [
        {"id": "aaaaa1", "type": "info", "name": "A"},
    ]}
    menu = menu_of(group, {"id": "aaaaa2", "type": "info", "name": "B", "hidden": True})
    assert renderer.render_menu(menu, "r").records == {}
    snap = renderer.render_menu(menu, "r", include_hidden=True)
    assert {k: v.get("hidden") for k, v in snap.records.items()} == {"ggggg1": True, "aaaaa1": True, "aaaaa2": True}
    assert set(snap.timings_ms) == {"ggggg1", "aaaaa1", "aaaaa2"}


async def test_type_fields(renderer: Renderer, hass: HomeAssistant) -> None:
    hass.states.async_set("select.big", "o3", {"options": [f"o{i}" for i in range(25)]})
    hass.states.async_set("cover.pos", "open", {"current_position": 40})
    recs = records(
        renderer,
        {"id": "aaaaa1", "type": "select", "name": "S", "entity": "select.big"},
        {"id": "aaaaa2", "type": "cover", "name": "C", "entity": "cover.pos"},
        {"id": "aaaaa3", "type": "action", "name": "P", "tap": {"action": "a.b"}, "pin": {"mode": "check"}},
    )
    assert len(recs["aaaaa1"]["options"]) == 20 and recs["aaaaa1"]["option"] == "o3"
    assert recs["aaaaa2"]["position"] == 40
    assert recs["aaaaa3"]["pin"] is True and "pin_locked" not in recs["aaaaa3"]


async def test_select_of_a_mode(renderer: Renderer, hass: HomeAssistant) -> None:
    """A mode from an attribute: `raw` and the key of the states map are the option, not the climate state."""
    attrs = {"hvac_modes": ["off", "heat"], "preset_modes": ["none", "eco"], "preset_mode": "eco"}
    hass.states.async_set("climate.ac", "heat", attrs)
    hass.states.async_set("climate.off_line", "unavailable", {})
    hass.states.async_set("fan.box", "on", {"preset_modes": ["auto"], "preset_mode": None})
    item = {"type": "select", "name": "S", "entity": "climate.ac"}
    recs = records(
        renderer,
        {"id": "aaaaa1", **item},
        {"id": "aaaaa2", **item, "mode": "preset_mode", "states": {"eco": {"text": "Saving", "color": "ok"}}},
        {"id": "aaaaa3", **item, "mode": "fan_mode"},
        {"id": "aaaaa4", "type": "select", "name": "S", "entity": "climate.off_line", "mode": "preset_mode"},
        {"id": "aaaaa5", "type": "select", "name": "S", "entity": "fan.box"},
    )
    keep = ("state", "raw", "options", "option", "color")
    assert {k: [r[f] for f in keep] for k, r in recs.items()} == {
        "aaaaa1": ["heat", "heat", ["off", "heat"], "heat", "muted"],
        "aaaaa2": ["Saving", "eco", ["none", "eco"], "eco", "ok"],
        "aaaaa3": ["", "", [], "", "muted"],  # the entity has no fan modes
        "aaaaa4": ["", "unavailable", [], "", "muted"],
        "aaaaa5": ["", "", ["auto"], "", "muted"],  # no preset is active
    }


async def test_cache_two_seconds_and_clear_on_save(
    hass: HomeAssistant, runtime: HaMenuRuntime, example_menu: dict[str, Any]
) -> None:
    now = [1000.0]
    with patch("custom_components.ha_menu.clock.monotonic", side_effect=lambda: now[0]):
        runtime.renderer.clear()
        first = runtime.snapshot()
        assert first.chips[0]["text"] == "5 on"
        hass.states.async_set("light.bed_light", "on")
        now[0] += 1.9
        assert runtime.snapshot() is first
        now[0] += 0.2
        second = runtime.snapshot()
        assert second is not first and second.chips[0]["text"] == "6 on"
        # A save clears the cache at once.
        menu = dict(example_menu, title="New")
        await save_menu(runtime, menu)
        hass.states.async_set("light.bed_light", "off")
        third = runtime.snapshot()
        assert third is not second and third.chips[0]["text"] == "5 on"


def test_card_select_only_an_id_that_the_answer_has() -> None:
    menu = {"card": {"tiles": [], "title": "", "select": "aaaaa1"}}
    assert card_select(menu, {"aaaaa1": {}}) == "aaaaa1"
    assert card_select(menu, {}) == ""
    assert card_select({"card": {"tiles": [], "title": ""}}, {"aaaaa1": {}}) == ""
    assert card_select({}, {}) == ""


# ---------------------------------------------------------------- slow templates (7.5)

FAST = "{{ 'fast' }}"
SLOW_STATE = "{{ 'slow state' }}"
SLOW_WHEN = "{{ 'slow when' }}"


def _only_slow(texts: set[str]) -> Any:
    """A time check that finds the texts of `texts` slow (no real slow render in a test)."""

    async def will_timeout(self: Any, timeout: float, variables: Any = None, *args: Any, **kwargs: Any) -> bool:
        return self.template in texts

    return patch("homeassistant.helpers.template.Template.async_render_will_timeout", will_timeout)


async def test_renderer_skips_a_slow_template(hass: HomeAssistant, states: None) -> None:
    await icons.async_load_names(hass)
    renderer = Renderer(hass, slow=lambda: {SLOW_STATE, SLOW_WHEN})
    item = {"id": "aaaaa1", "type": "toggle", "name": "Door", "entity": "lock.front_door", "state": SLOW_STATE,
            "confirm": {"when": SLOW_WHEN}}
    other = {"id": "aaaaa2", "type": "info", "name": "Fast", "state": FAST}
    snap = renderer.render_menu(menu_of(item, other), "r")
    rec = snap.records["aaaaa1"]
    # The state line gets its default, the confirm is asked (a failed when counts as true).
    assert rec["error"] == "template" and rec["state"] != "slow state" and rec["confirm"] == "Door?"
    assert "time check" in snap.errors["aaaaa1"]
    assert snap.records["aaaaa2"]["state"] == "fast" and "error" not in snap.records["aaaaa2"]
    # A tap value at call time: a template error.
    with pytest.raises(TemplateError):
        renderer.render_value({"x": SLOW_STATE}, {})


async def test_save_keeps_the_slow_templates(
    hass: HomeAssistant, runtime: HaMenuRuntime, hass_storage: dict[str, Any]
) -> None:
    """A save stores the texts of its slow templates; the phone records do not render them (7.5)."""
    menu = menu_of(
        {"id": "aaaaa1", "type": "info", "name": "Slow", "state": SLOW_STATE},
        {"id": "aaaaa2", "type": "info", "name": "Fast", "state": FAST},
    )
    with _only_slow({SLOW_STATE}):
        result = await save_menu(runtime, menu)
    assert [w["code"] for w in result["warnings"]] == ["slow_template"]
    assert runtime.menu_store.slow == frozenset({SLOW_STATE})
    assert hass_storage["ha_menu.menu"]["data"]["slow_templates"] == [SLOW_STATE]
    snap = runtime.snapshot()
    assert snap.records["aaaaa1"]["error"] == "template" and snap.records["aaaaa2"]["state"] == "fast"

    # A restart keeps the list.
    await hass.config_entries.async_reload(runtime.entry.entry_id)
    await hass.async_block_till_done()
    new = get_runtime(hass)
    assert new is not None and new.menu_store.slow == frozenset({SLOW_STATE})
    assert new.snapshot().records["aaaaa1"]["error"] == "template"

    # A save with no slow template clears the list.
    with _only_slow(set()):
        await save_menu(new, menu)
    assert new.menu_store.slow == frozenset()
    assert hass_storage["ha_menu.menu"]["data"]["slow_templates"] == []
    assert new.snapshot().records["aaaaa1"]["state"] == "slow state"


async def test_preview_skips_the_slow_templates_of_the_import(runtime: HaMenuRuntime, ws_admin: Any) -> None:
    """The preview of a draft does not render a template that the last import found slow (7.5)."""
    data = {"format": "ha_menu", "version": 1, "integration": "1.0.0", "menu": menu_of(
        {"id": "aaaaa1", "type": "info", "name": "Slow", "state": SLOW_STATE},
        {"id": "aaaaa2", "type": "info", "name": "Fast", "state": FAST},
    )}
    with _only_slow({SLOW_STATE}):
        await ws_admin.send_json_auto_id({"type": "ha_menu/import", "data": data})
        imp = (await ws_admin.receive_json())["result"]
    assert [w["code"] for w in imp["warnings"]] == ["slow_template"]
    await ws_admin.send_json_auto_id({"type": "ha_menu/preview", "menu": imp["menu"]})
    res = (await ws_admin.receive_json())["result"]
    assert res["records"]["aaaaa1"]["error"] == "template" and "aaaaa1" in res["errors"]
    assert res["records"]["aaaaa2"]["state"] == "fast"
    # The saved menu does not change, and its records do not skip the import set.
    assert runtime.menu_store.slow == frozenset()
