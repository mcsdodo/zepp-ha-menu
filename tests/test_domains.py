"""The domain tables of DESIGN.md 6.6: toggle, level, select, cover; range and step checks."""

from __future__ import annotations

import pytest

from homeassistant.core import HomeAssistant, State

from custom_components.ha_menu.domains import (
    COVER_DOMAINS,
    LEVEL_DOMAINS,
    SELECT_DOMAINS,
    SYSTEM_APPS,
    TOGGLE_DOMAINS,
    cover_buttons,
    is_on,
    level_call,
    level_spec,
    level_value_ok,
    select_call,
    select_options,
    select_value,
    toggle_service,
)


def test_toggle_table() -> None:
    assert set(TOGGLE_DOMAINS) == {
        "light", "switch", "fan", "input_boolean", "automation", "siren", "humidifier", "remote", "script",
        "media_player", "lock", "cover", "valve",
    }
    assert "climate" not in TOGGLE_DOMAINS
    assert TOGGLE_DOMAINS["media_player"]["on_states"] == ["on", "playing", "paused", "idle", "buffering"]
    assert toggle_service("lock.x", True) == "lock.unlock"
    assert toggle_service("lock.x", False) == "lock.lock"
    assert toggle_service("cover.x", False) == "cover.open_cover"
    assert toggle_service("valve.x", True) == "valve.close_valve"
    assert is_on("lock.x", State("lock.x", "locked"))
    assert is_on("cover.x", State("cover.x", "opening"))
    assert not is_on("cover.x", State("cover.x", "closing"))
    assert is_on("media_player.x", State("media_player.x", "paused"))
    assert not is_on("light.x", None)


def test_other_tables() -> None:
    assert set(LEVEL_DOMAINS) == {"light", "fan", "cover", "valve", "climate", "input_number", "number", "media_player", "humidifier", "water_heater"}
    assert set(SELECT_DOMAINS) == {"select", "input_select", "climate", "fan", "humidifier", "water_heater"}
    assert SELECT_DOMAINS["select"] == {"service": "select.select_option"}
    assert SELECT_DOMAINS["input_select"] == {"service": "input_select.select_option"}
    assert list(SELECT_DOMAINS["climate"]["modes"]) == ["hvac_mode", "preset_mode", "fan_mode"]
    for spec in SELECT_DOMAINS.values():  # an old panel reads `service`: it is the one of the first mode
        for mode in list(spec.get("modes", {}).values())[:1]:
            assert mode["service"] == spec["service"]
    assert COVER_DOMAINS["cover"] == {"open": "cover.open_cover", "stop": "cover.stop_cover", "close": "cover.close_cover"}
    assert SYSTEM_APPS == ["music", "find_phone", "countdown", "alarm", "calendar", "todo"]
    assert cover_buttons({}) == ["open", "stop", "close"]
    assert cover_buttons({"buttons": ["close", "open"]}) == ["open", "close"]


CLIMATE = {
    "hvac_modes": ["off", "heat", "fan_only"], "preset_modes": ["none", "eco"], "preset_mode": "eco",
    "fan_modes": ["low", "high"], "fan_mode": "low",
}


@pytest.mark.parametrize(
    ("entity", "mode", "state", "attrs", "options", "value", "call"),
    [
        ("select.x", None, "b", {"options": ["a", "b"]}, ["a", "b"], "b", ("select.select_option", "option")),
        ("climate.x", None, "heat", CLIMATE, ["off", "heat", "fan_only"], "heat", ("climate.set_hvac_mode", "hvac_mode")),
        ("climate.x", "hvac_mode", "off", CLIMATE, ["off", "heat", "fan_only"], "off", ("climate.set_hvac_mode", "hvac_mode")),
        ("climate.x", "preset_mode", "heat", CLIMATE, ["none", "eco"], "eco", ("climate.set_preset_mode", "preset_mode")),
        ("climate.x", "fan_mode", "heat", CLIMATE, ["low", "high"], "low", ("climate.set_fan_mode", "fan_mode")),
        ("climate.x", "preset_mode", "unavailable", CLIMATE, ["none", "eco"], "", ("climate.set_preset_mode", "preset_mode")),
        # No support for presets: HA sends no attribute.
        ("climate.x", "preset_mode", "heat", {"hvac_modes": ["heat"]}, [], "", ("climate.set_preset_mode", "preset_mode")),
        ("fan.x", None, "on", {"preset_modes": ["auto", "sleep"], "preset_mode": "sleep"}, ["auto", "sleep"], "sleep",
         ("fan.set_preset_mode", "preset_mode")),
        # A fan with a speed and no preset: both attributes are None.
        ("fan.x", None, "on", {"preset_modes": None, "preset_mode": None}, [], "", ("fan.set_preset_mode", "preset_mode")),
        ("humidifier.x", None, "on", {"available_modes": ["home", "eco"], "mode": "home"}, ["home", "eco"], "home",
         ("humidifier.set_mode", "mode")),
        ("water_heater.x", None, "eco", {"operation_list": ["eco", "gas"], "operation_mode": "eco"}, ["eco", "gas"], "eco",
         ("water_heater.set_operation_mode", "operation_mode")),
    ],
)
def test_select_modes(
    entity: str, mode: str | None, state: str, attrs: dict, options: list, value: str, call: tuple[str, str]
) -> None:
    item = {"entity": entity, **({"mode": mode} if mode else {})}
    now = State(entity, state, attrs)
    assert select_options(item, now) == options
    assert select_value(item, now) == value
    assert select_call(item, "x") == (call[0], {call[1]: "x"})


@pytest.mark.parametrize(
    ("entity", "state", "attrs", "expected"),
    [
        ("light.x", "on", {"brightness": 128}, {"value": 50, "min": 0, "max": 100, "step": 10, "unit": "%"}),
        ("light.x", "off", {}, {"value": 0, "min": 0, "max": 100, "step": 10, "unit": "%"}),
        ("fan.x", "on", {"percentage": 33, "percentage_step": 33.333333}, {"value": 33, "min": 0, "max": 100, "step": 33.4, "unit": "%"}),
        ("fan.x", "off", {"percentage": 50}, {"value": 0, "min": 0, "max": 100, "step": 10, "unit": "%"}),
        ("cover.x", "open", {"current_position": 30}, {"value": 30, "min": 0, "max": 100, "step": 10, "unit": "%"}),
        ("valve.x", "open", {}, {"value": None, "min": 0, "max": 100, "step": 10, "unit": "%"}),
        ("climate.x", "heat", {"min_temp": 7, "max_temp": 35, "temperature": 21.5}, {"value": 21.5, "min": 7, "max": 35, "step": 0.5, "unit": "°C"}),
        ("climate.x", "off", {"min_temp": 7, "max_temp": 35, "temperature": None}, {"value": None, "min": 7, "max": 35, "step": 0.5, "unit": "°C"}),
        ("input_number.x", "3.0", {"min": 1, "max": 9, "step": 0.5, "unit_of_measurement": "kW"}, {"value": 3, "min": 1, "max": 9, "step": 0.5, "unit": "kW"}),
        ("number.x", "unavailable", {"min": 1, "max": 9, "step": 1}, {"value": None, "min": 1, "max": 9, "step": 1, "unit": None}),
        ("humidifier.x", "on", {"min_humidity": 30, "max_humidity": 80, "humidity": 45}, {"value": 45, "min": 30, "max": 80, "step": 5, "unit": "%"}),
        ("humidifier.x", "off", {"humidity": 50, "target_humidity_step": 1}, {"value": 50, "min": 0, "max": 100, "step": 1, "unit": "%"}),
        ("water_heater.x", "eco", {"min_temp": 30, "max_temp": 65, "temperature": 45}, {"value": 45, "min": 30, "max": 65, "step": 1, "unit": "°C"}),
        # The HA default limits in Celsius. The watch rounds a value to the decimals of the step, so the limits are on the step.
        ("water_heater.x", "eco", {"min_temp": 43.3, "max_temp": 60.5, "temperature": 45}, {"value": 45, "min": 44, "max": 60, "step": 1, "unit": "°C"}),
        ("water_heater.x", "off", {"min_temp": 30, "max_temp": 65, "target_temp_step": 0.5}, {"value": None, "min": 30, "max": 65, "step": 0.5, "unit": "°C"}),
        ("media_player.x", "playing", {"volume_level": 0.42}, {"value": 42, "min": 0, "max": 100, "step": 5, "unit": "%"}),
    ],
)
async def test_level_spec(hass: HomeAssistant, entity: str, state: str, attrs: dict, expected: dict) -> None:
    hass.states.async_set(entity, state, attrs)
    assert level_spec(hass, {"entity": entity}, hass.states.get(entity)) == expected


async def test_water_heater_override_wins_over_the_grid(hass: HomeAssistant) -> None:
    hass.states.async_set("water_heater.x", "eco", {"min_temp": 43.3, "max_temp": 60, "temperature": 45})
    now = hass.states.get("water_heater.x")
    assert level_spec(hass, {"entity": "water_heater.x", "level": {"min": 40, "step": 5}}, now)["min"] == 40
    assert level_spec(hass, {"entity": "water_heater.x", "level": {"step": 0.1}}, now)["min"] == 43.3


async def test_level_overrides(hass: HomeAssistant) -> None:
    hass.states.async_set("light.x", "on", {"brightness": 255})
    spec = level_spec(hass, {"entity": "light.x", "level": {"min": 5, "max": 50, "step": 5, "unit": "pct"}}, hass.states.get("light.x"))
    assert spec == {"value": 100, "min": 5, "max": 50, "step": 5, "unit": "pct"}


@pytest.mark.parametrize(
    ("spec", "value", "ok"),
    [
        ({"min": 0, "max": 100, "step": 10}, 50, True),
        ({"min": 0, "max": 100, "step": 10}, 55, False),
        ({"min": 0, "max": 100, "step": 10}, -10, False),
        ({"min": 0, "max": 100, "step": 10}, 110, False),
        ({"min": 5, "max": 100, "step": 10}, 100, True),
        ({"min": 5, "max": 100, "step": 10}, 95, True),
        ({"min": 5, "max": 100, "step": 10}, 90, False),
        ({"min": 7, "max": 35, "step": 0.5}, 21.5, True),
        ({"min": 0, "max": 1, "step": 0.1}, 0.3, True),
        ({"min": None, "max": None, "step": None}, 12345, True),
        ({"min": 0, "max": 100, "step": 10}, "50", True),
        ({"min": 0, "max": 100, "step": 10}, "x", False),
    ],
)
def test_level_value_ok(spec: dict, value: object, ok: bool) -> None:
    assert level_value_ok({**spec, "value": None, "unit": None}, value) is ok


def test_level_call() -> None:
    assert level_call("light.x", 0) == ("light.turn_off", {})
    assert level_call("light.x", 60) == ("light.turn_on", {"brightness_pct": 60})
    assert level_call("fan.x", 30) == ("fan.set_percentage", {"percentage": 30})
    assert level_call("cover.x", 40.0) == ("cover.set_cover_position", {"position": 40})
    assert level_call("valve.x", 40) == ("valve.set_valve_position", {"position": 40})
    assert level_call("climate.x", 21.5) == ("climate.set_temperature", {"temperature": 21.5})
    assert level_call("input_number.x", 3) == ("input_number.set_value", {"value": 3})
    assert level_call("number.x", 3) == ("number.set_value", {"value": 3})
    assert level_call("humidifier.x", 45) == ("humidifier.set_humidity", {"humidity": 45})
    assert level_call("water_heater.x", 47.5) == ("water_heater.set_temperature", {"temperature": 47.5})
    assert level_call("media_player.x", 35) == ("media_player.volume_set", {"volume_level": 0.35})
