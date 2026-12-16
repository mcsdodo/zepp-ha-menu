"""The domain tables of DESIGN.md 6.6, and the level, select and cover rules."""

from __future__ import annotations

import math
from typing import Any

from homeassistant.components.sensor import async_rounded_state
from homeassistant.core import HomeAssistant, State

from .const import COVER_BUTTONS

# Toggle domains (DESIGN.md 6.6, I6).
TOGGLE_DOMAINS: dict[str, dict[str, Any]] = {
    "light": {"on_states": ["on"], "turn_on": "light.turn_on", "turn_off": "light.turn_off"},
    "switch": {"on_states": ["on"], "turn_on": "switch.turn_on", "turn_off": "switch.turn_off"},
    "fan": {"on_states": ["on"], "turn_on": "fan.turn_on", "turn_off": "fan.turn_off"},
    "input_boolean": {
        "on_states": ["on"],
        "turn_on": "input_boolean.turn_on",
        "turn_off": "input_boolean.turn_off",
    },
    "automation": {
        "on_states": ["on"],
        "turn_on": "automation.turn_on",
        "turn_off": "automation.turn_off",
    },
    "siren": {"on_states": ["on"], "turn_on": "siren.turn_on", "turn_off": "siren.turn_off"},
    "humidifier": {
        "on_states": ["on"],
        "turn_on": "humidifier.turn_on",
        "turn_off": "humidifier.turn_off",
    },
    "remote": {"on_states": ["on"], "turn_on": "remote.turn_on", "turn_off": "remote.turn_off"},
    "script": {"on_states": ["on"], "turn_on": "script.turn_on", "turn_off": "script.turn_off"},
    "media_player": {
        "on_states": ["on", "playing", "paused", "idle", "buffering"],
        "turn_on": "media_player.turn_on",
        "turn_off": "media_player.turn_off",
    },
    "lock": {"on_states": ["locked"], "turn_on": "lock.lock", "turn_off": "lock.unlock"},
    "cover": {
        "on_states": ["open", "opening"],
        "turn_on": "cover.open_cover",
        "turn_off": "cover.close_cover",
    },
    "valve": {
        "on_states": ["open", "opening"],
        "turn_on": "valve.open_valve",
        "turn_off": "valve.close_valve",
    },
}

# Toggle domains with a motor (DESIGN.md 4.6 step 14). At the end of the toggle
# wait with the old `on`, these states do not tell the result of the call.
# Not in the list, so a known result: jammed, unavailable, unknown.
LATE_STATES: dict[str, tuple[str, ...]] = {
    "lock": ("locked", "locking", "unlocked", "unlocking", "open", "opening"),
    "cover": ("open", "opening", "closed", "closing"),
    "valve": ("open", "opening", "closed", "closing"),
}

# Level domains (DESIGN.md 6.6, M4). None: from the entity attribute.
LEVEL_DOMAINS: dict[str, dict[str, Any]] = {
    "light": {"min": 0, "max": 100, "step": 10, "unit": "%", "service": "light.turn_on"},
    "fan": {"min": 0, "max": 100, "step": None, "unit": "%", "service": "fan.set_percentage"},
    "cover": {"min": 0, "max": 100, "step": 10, "unit": "%", "service": "cover.set_cover_position"},
    "valve": {"min": 0, "max": 100, "step": 10, "unit": "%", "service": "valve.set_valve_position"},
    "climate": {"min": None, "max": None, "step": None, "unit": None, "service": "climate.set_temperature"},
    "input_number": {"min": None, "max": None, "step": None, "unit": None, "service": "input_number.set_value"},
    "number": {"min": None, "max": None, "step": None, "unit": None, "service": "number.set_value"},
    "media_player": {"min": 0, "max": 100, "step": 5, "unit": "%", "service": "media_player.volume_set"},
    "humidifier": {"min": None, "max": None, "step": None, "unit": "%", "service": "humidifier.set_humidity"},
    "water_heater": {"min": None, "max": None, "step": None, "unit": None, "service": "water_heater.set_temperature"},
}

# Select domains (DESIGN.md 6.6, M5). `modes`: what a select item of the domain
# can choose. The item field `mode` names one; absent: the first one. The key of
# a mode is also the data field of its service. options: the attribute with the
# list. value: the attribute with the current option, None: the entity state.
SELECT_DOMAINS: dict[str, dict[str, Any]] = {
    "select": {"service": "select.select_option"},
    "input_select": {"service": "input_select.select_option"},
    "climate": {
        "service": "climate.set_hvac_mode",
        "modes": {
            "hvac_mode": {"service": "climate.set_hvac_mode", "options": "hvac_modes", "value": None},
            "preset_mode": {"service": "climate.set_preset_mode", "options": "preset_modes", "value": "preset_mode"},
            "fan_mode": {"service": "climate.set_fan_mode", "options": "fan_modes", "value": "fan_mode"},
        },
    },
    "fan": {
        "service": "fan.set_preset_mode",
        "modes": {"preset_mode": {"service": "fan.set_preset_mode", "options": "preset_modes", "value": "preset_mode"}},
    },
    "humidifier": {
        "service": "humidifier.set_mode",
        "modes": {"mode": {"service": "humidifier.set_mode", "options": "available_modes", "value": "mode"}},
    },
    "water_heater": {
        "service": "water_heater.set_operation_mode",
        "modes": {
            "operation_mode": {
                "service": "water_heater.set_operation_mode", "options": "operation_list", "value": "operation_mode",
            },
        },
    },
}

# Cover (DESIGN.md 6.6, M3).
COVER_DOMAINS: dict[str, dict[str, str]] = {
    "cover": {"open": "cover.open_cover", "stop": "cover.stop_cover", "close": "cover.close_cover"},
}

# System apps (DESIGN.md 6.6, M7).
SYSTEM_APPS: list[str] = ["music", "find_phone", "countdown", "alarm", "calendar", "todo"]

# The domains that each type accepts for `entity` (DESIGN.md 6.4, 6.6).
# None: any domain.
TYPE_DOMAINS: dict[str, tuple[str, ...] | None] = {
    "toggle": tuple(TOGGLE_DOMAINS),
    "cover": tuple(COVER_DOMAINS),
    "level": tuple(LEVEL_DOMAINS),
    "select": tuple(SELECT_DOMAINS),
    "action": None,
    "info": None,
}

UNAVAILABLE = ("unavailable", "unknown")


def domain_of(entity_id: str | None) -> str:
    """Return the domain of an entity id, or ""."""
    if not isinstance(entity_id, str) or "." not in entity_id:
        return ""
    return entity_id.split(".", 1)[0]


def is_on(entity_id: str, state: State | None) -> bool:
    """Return True when the state is an on state of its toggle domain."""
    spec = TOGGLE_DOMAINS.get(domain_of(entity_id))
    return bool(spec and state is not None and state.state in spec["on_states"])


def result_is_late(entity_id: str, state: State | None, sent_on: bool) -> bool:
    """True when a toggle ran, but its state does not tell the result yet."""
    late = LATE_STATES.get(domain_of(entity_id), ())
    return state is not None and state.state in late and is_on(entity_id, state) == sent_on


def toggle_service(entity_id: str, on_now: bool) -> str:
    """Return "<domain>.<service>" that changes an entity that is on_now."""
    spec = TOGGLE_DOMAINS[domain_of(entity_id)]
    return spec["turn_off"] if on_now else spec["turn_on"]


def display_number(hass: HomeAssistant, entity_id: str, state: State) -> str:
    """The number of a state as HA shows it, only to read (DESIGN.md 7.1, 4.7).

    A sensor gets the display precision of the entity registry, with the
    function of HA. Another domain, and a sensor with no precision, keep the
    state as it is. Never use it for `raw`, a `level` value or a call.
    """
    if domain_of(entity_id) != "sensor":
        return state.state
    return async_rounded_state(hass, entity_id, state)


def _num(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value) if math.isfinite(float(value)) else None
    if isinstance(value, str):
        try:
            out = float(value)
        except ValueError:
            return None
        return out if math.isfinite(out) else None
    return None


# The largest whole number that is exact in JavaScript. A larger int is also
# a risk for the JSON writer, which takes no int above 64 bits.
SAFE_INT = 2**53


def tidy(value: float | None) -> int | float | None:
    """Return an int when the value is whole, so 60.0 shows as 60.

    Only below SAFE_INT: a larger whole number stays a float, so one item
    with a very large `max` cannot break the full answer (DESIGN.md 7.2).
    """
    if value is None:
        return None
    number = float(value)
    if number.is_integer() and abs(number) < SAFE_INT:
        return int(number)
    return round(number, 6)


def whole(value: Any) -> int | None:
    """An int of a finite number below SAFE_INT, else None (cover `position`)."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if not math.isfinite(value) or abs(value) >= SAFE_INT:
        return None
    return int(value)


def fan_step(step: float) -> float:
    """The step of a fan for the level screen (DESIGN.md 6.6, "Fan steps").

    HA gives 100 / speeds, for example 33.333333. HA cuts the decimals of a
    percentage, and the watch rounds to the decimals of the step (max 4). So:
    100 / speeds, rounded up to the fewest decimals with which HA gets the
    percentage of speed k from k * step. Whole numbers, so no float error.
    """
    speeds = round(100 / step) if step > 0 else 0
    if speeds > 100:
        return 1  # HA takes only whole percents
    if speeds < 1 or abs(100 / speeds - step) > 0.005:
        return step  # not 100 / a whole number
    for scale in (1, 10, 100, 1000, 10000):
        units = -(-100 * scale // speeds)
        if all(k * units // scale == 100 * k // speeds for k in range(1, speeds)):
            return units / scale
    return step  # pragma: no cover - 4 decimals work for 1 to 100 speeds


def watch_level(item: dict[str, Any], spec: dict[str, Any]) -> dict[str, Any]:
    """The `level` of the record: the value of a fan moves onto its step.

    HA reports 33 for speed 1 of 3, and the step is 33.4. With the value 33,
    the first UP goes to 33.4, which is the same speed. An own step or an own
    minimum is another grid: the value stays.
    """
    value, step, over = spec["value"], spec["step"], item.get("level") or {}
    if domain_of(item.get("entity")) != "fan" or not value or not step or over.get("step") or spec["min"] != 0:
        return spec
    # HA rounds up to a speed (homeassistant/util/percentage.py), so that first.
    for k in (math.ceil(value / step), math.floor(value / step)):
        if abs(k * step - value) < 1:
            return {**spec, "value": tidy(min(round(k * step, 4), 100))}
    return spec


def level_spec(hass: HomeAssistant, item: dict[str, Any], state: State | None) -> dict[str, Any]:
    """Return {"value", "min", "max", "step", "unit"} of a level item.

    The item `level` overrides win over the defaults of 6.6. A value that is
    not known is None.
    """
    entity = item.get("entity", "")
    domain = domain_of(entity)
    table = LEVEL_DOMAINS.get(domain, {"min": None, "max": None, "step": None, "unit": None})
    attrs = state.attributes if state is not None else {}
    lo, hi, step, unit = table["min"], table["max"], table["step"], table["unit"]
    value: float | None = None
    available = state is not None and state.state not in UNAVAILABLE

    if domain == "light":
        if available:
            if state.state == "on":
                bri = _num(attrs.get("brightness"))
                value = round(bri * 100 / 255) if bri is not None else None
            else:
                value = 0
    elif domain == "fan":
        step = fan_step(_num(attrs.get("percentage_step")) or 10)
        if available:
            value = 0 if state.state == "off" else _num(attrs.get("percentage"))
    elif domain in ("cover", "valve"):
        if available:
            value = _num(attrs.get("current_position"))
    elif domain == "humidifier":
        lo = _num(attrs.get("min_humidity")) or 0
        hi = _num(attrs.get("max_humidity")) or 100
        step = _num(attrs.get("target_humidity_step")) or 5
        if available:
            value = _num(attrs.get("humidity"))
    elif domain in ("climate", "water_heater"):
        lo = _num(attrs.get("min_temp"))
        hi = _num(attrs.get("max_temp"))
        step = _num(attrs.get("target_temp_step")) or (0.5 if domain == "climate" else 1)
        unit = hass.config.units.temperature_unit
        if available:
            value = _num(attrs.get("temperature"))
    elif domain in ("input_number", "number"):
        lo = _num(attrs.get("min"))
        hi = _num(attrs.get("max"))
        step = _num(attrs.get("step"))
        unit = attrs.get("unit_of_measurement")
        if available:
            value = _num(state.state)
    elif domain == "media_player":
        if available:
            vol = _num(attrs.get("volume_level"))
            value = round(vol * 100) if vol is not None else None

    over = item.get("level") or {}
    if "min" in over and over["min"] is not None:
        lo = over["min"]
    if "max" in over and over["max"] is not None:
        hi = over["max"]
    if "step" in over and over["step"] is not None:
        step = over["step"]
    if "unit" in over and over["unit"] is not None:
        unit = over["unit"]
    if domain == "water_heater" and step and step > 0:
        # HA gives 43.3 as the default minimum in Celsius. The watch rounds each
        # value to the decimals of the step, so it cannot use 44.3 with step 1.
        if lo is not None and over.get("min") is None:
            lo = math.ceil(lo / step - 1e-6) * step
        if hi is not None and over.get("max") is None:
            hi = math.floor(hi / step + 1e-6) * step
    return {
        "value": tidy(value),
        "min": tidy(lo),
        "max": tidy(hi),
        "step": tidy(step),
        "unit": unit if isinstance(unit, str) else None,
    }


def level_value_ok(spec: dict[str, Any], value: Any) -> bool:
    """Check a level value: min <= value <= max, on the step grid or == max.

    A bound or a step that is not known is not checked.
    """
    v = _num(value)
    if v is None:
        return False
    lo, hi, step = spec["min"], spec["max"], spec["step"]
    if lo is not None and v < lo - 1e-9:
        return False
    if hi is not None and v > hi + 1e-9:
        return False
    if hi is not None and abs(v - hi) <= 1e-6:
        return True
    if step:
        base = lo if lo is not None else 0
        n = (v - base) / step
        return abs(n - round(n)) <= 1e-6
    return True


def level_call(entity_id: str, value: float) -> tuple[str, dict[str, Any]]:
    """Return the service and the data of a level call (DESIGN.md 6.6)."""
    domain = domain_of(entity_id)
    v = tidy(value)
    if domain == "light":
        if v == 0:
            return "light.turn_off", {}
        return "light.turn_on", {"brightness_pct": v}
    if domain == "fan":
        return "fan.set_percentage", {"percentage": v}
    if domain == "cover":
        return "cover.set_cover_position", {"position": v}
    if domain == "valve":
        return "valve.set_valve_position", {"position": v}
    if domain in ("climate", "water_heater"):
        return f"{domain}.set_temperature", {"temperature": v}
    if domain == "humidifier":
        return "humidifier.set_humidity", {"humidity": v}
    if domain in ("input_number", "number"):
        return f"{domain}.set_value", {"value": v}
    if domain == "media_player":
        return "media_player.volume_set", {"volume_level": round(float(value) / 100, 4)}
    raise ValueError(domain)


def _select_mode(item: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    """Return (data field, {service, options, value}) of a select item."""
    table = SELECT_DOMAINS.get(domain_of(item.get("entity")), {})
    modes = table.get("modes")
    if not modes:
        return "option", {"service": table.get("service", ""), "options": "options", "value": None}
    name = item.get("mode") or next(iter(modes))
    # A mode that is unknown or not text (a draft that is not valid) has no
    # options and no call.
    if not isinstance(name, str):
        name = ""
    return name, modes.get(name, {"service": "", "options": "", "value": None})


def select_options(item: dict[str, Any], state: State | None) -> list[str]:
    """Return the options of a select item (all of them).

    An entity that does not support the mode has no list: no options.
    """
    if state is None:
        return []
    options = state.attributes.get(_select_mode(item)[1]["options"])
    if not isinstance(options, (list, tuple)):
        return []
    return [str(o) for o in options]


def select_value(item: dict[str, Any], state: State | None) -> str:
    """Return the current option of a select item, "" when it is not known."""
    if state is None or state.state in UNAVAILABLE:
        return ""
    attribute = _select_mode(item)[1]["value"]
    if attribute is None:
        return state.state
    value = state.attributes.get(attribute)
    return "" if value is None else str(value)


def select_call(item: dict[str, Any], option: str) -> tuple[str, dict[str, Any]]:
    """Return the service and the data of a select call (DESIGN.md 6.6)."""
    name, spec = _select_mode(item)
    return spec["service"], {name: option}


def cover_buttons(item: dict[str, Any]) -> list[str]:
    """Return the buttons of a cover item, default all 3."""
    buttons = item.get("buttons")
    if not buttons:
        return list(COVER_BUTTONS)
    return [b for b in COVER_BUTTONS if b in buttons]
