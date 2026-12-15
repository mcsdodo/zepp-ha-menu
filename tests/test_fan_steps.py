"""Fan speeds on the level screen (DESIGN.md 6.6, "Fan steps").

The step code is the real JS of the watch app, the percentage code is the
real code of HA. Each press must move the fan by exactly one speed.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import shutil
import subprocess
from typing import Any

import probatio as vol
import pytest

from homeassistant.components.fan import FanEntity, FanEntityFeature
from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component
from homeassistant.util.percentage import (
    ordered_list_item_to_percentage,
    percentage_to_ordered_list_item,
    percentage_to_ranged_value,
    ranged_value_to_percentage,
)
from pytest_homeassistant.common import setup_test_component_platform

from custom_components.ha_menu.domains import level_call, level_spec, level_value_ok, watch_level

NODE = shutil.which("node")
STEPS_JS = Path(__file__).parents[1] / "watch-app" / "app" / "shared" / "item-screens.js"
PRESS = """
import { readFileSync } from 'node:fs'
const { initLevel, stepLevel } = await import(process.argv[1])
const levels = JSON.parse(readFileSync(0, 'utf8'))
const press = (l, dir) => stepLevel(initLevel(l), dir).value
console.log(JSON.stringify(levels.map((l) => [press(l, 1), press(l, -1)])))
"""
# The schema of fan.set_percentage (homeassistant/components/fan/services.py): it cuts the decimals.
SET_PERCENTAGE = vol.All(vol.Coerce(int), vol.Percentage())
needs_node = pytest.mark.skipif(NODE is None, reason="no node")


def press_all(levels: list[dict[str, Any]]) -> list[list[float]]:
    """For each record level: the value after UP and the value after DOWN."""
    run = subprocess.run(
        [str(NODE), "--input-type=module", "-e", PRESS, STEPS_JS.as_uri()],
        input=json.dumps(levels), capture_output=True, text=True, check=True,
    )
    return json.loads(run.stdout)


def percent_of(speed: int, count: int) -> int:
    """The percentage that HA reports for a speed. The 2 helpers of HA agree."""
    if speed == 0:
        return 0
    percent = ranged_value_to_percentage((1, count), speed)
    assert percent == ordered_list_item_to_percentage(list(range(1, count + 1)), speed)
    return percent


def speed_of(percent: int, count: int) -> int:
    """The speed that HA sets for a percentage. The 2 helpers of HA agree."""
    if percent == 0:
        return 0
    speed = math.ceil(percentage_to_ranged_value((1, count), percent))
    assert speed == percentage_to_ordered_list_item(list(range(1, count + 1)), percent)
    return speed


def levels_of(hass: HomeAssistant, entity: str, item: dict[str, Any] | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
    """The level that the call checks, and the level of the record."""
    item = {"entity": entity, **(item or {})}
    spec = level_spec(hass, item, hass.states.get(entity))
    return spec, watch_level(item, spec)


@needs_node
async def test_each_press_is_one_speed_for_1_to_100_speeds(hass: HomeAssistant) -> None:
    cases: list[tuple[int, int, dict[str, Any], dict[str, Any]]] = []
    for count in range(1, 101):
        for speed in range(count + 1):
            attrs = {"percentage": percent_of(speed, count), "percentage_step": 100 / count}
            hass.states.async_set("fan.x", "on" if speed else "off", attrs)
            cases.append((count, speed, *levels_of(hass, "fan.x")))
    bad = []
    for (count, speed, spec, _), values in zip(cases, press_all([c[3] for c in cases]), strict=True):
        for value, want in zip(values, (min(speed + 1, count), max(speed - 1, 0)), strict=True):
            service, data = level_call("fan.x", value)
            assert service == "fan.set_percentage"
            # HA gets the same percentage that it reports for the wanted speed.
            percent = SET_PERCENTAGE(data["percentage"])
            if not level_value_ok(spec, value) or percent != percent_of(want, count) or speed_of(percent, count) != want:
                bad.append((count, speed, value, want))
    assert len(cases) == 5150
    assert not bad, f"{len(bad)} wrong presses with {len({b[0] for b in bad})} speed counts, first {bad[:5]}"


class RealFan(FanEntity):
    """A fan of HA core with `count` speeds."""

    _attr_should_poll = False
    _attr_supported_features = FanEntityFeature.SET_SPEED

    def __init__(self, count: int) -> None:
        self.entity_id = f"fan.s{count}"
        self._attr_name = f"s{count}"
        self._attr_speed_count = count

    async def async_set_percentage(self, percentage: int) -> None:
        self._attr_percentage = percent_of(speed_of(percentage, self.speed_count), self.speed_count)
        self.async_write_ha_state()


@needs_node
async def test_the_real_fan_service_walks_up_and_down(hass: HomeAssistant) -> None:
    fans = [RealFan(n) for n in (3, 6, 7, 8, 9, 11, 12)]
    setup_test_component_platform(hass, "fan", fans)
    assert await async_setup_component(hass, "fan", {"fan": {"platform": "test"}})
    await hass.async_block_till_done()
    up = {f.entity_id: [0] for f in fans}
    for direction, count in ((0, 12), (1, 12)):
        for _ in range(count):
            levels = [levels_of(hass, f.entity_id) for f in fans]
            for fan, (spec, _), values in zip(fans, levels, press_all([lv[1] for lv in levels]), strict=True):
                assert level_value_ok(spec, values[direction]), (fan.entity_id, values)
                service, data = level_call(fan.entity_id, values[direction])
                await hass.services.async_call(*service.split("."), {**data, "entity_id": fan.entity_id}, blocking=True)
                now = speed_of(hass.states.get(fan.entity_id).attributes["percentage"], fan.speed_count)
                if now != up[fan.entity_id][-1]:
                    up[fan.entity_id].append(now)
    for fan in fans:
        n = fan.speed_count
        assert up[fan.entity_id] == [*range(n + 1), *range(n - 1, -1, -1)]


@pytest.mark.parametrize(
    ("count", "step"),
    [(1, 100), (2, 50), (3, 33.4), (4, 25), (5, 20), (6, 16.7), (7, 14.3), (8, 12.5), (9, 11.12), (10, 10), (12, 8.34), (100, 1), (255, 1)],
)
async def test_fan_step(hass: HomeAssistant, count: int, step: float) -> None:
    hass.states.async_set("fan.x", "on", {"percentage": 100, "percentage_step": 100 / count})
    spec, level = levels_of(hass, "fan.x")
    assert spec["step"] == step and level == {"value": 100, "min": 0, "max": 100, "step": step, "unit": "%"}


@pytest.mark.parametrize(
    ("percent", "over", "value", "step"),
    [
        (33, {}, 33.4, 33.4),
        (66, {}, 66.8, 33.4),
        (67, {}, 66.8, 33.4),  # an integration that rounds up
        (50, {}, 50, 33.4),  # not near a speed: the real value stays
        (33, {"max": 70}, 33.4, 33.4),
        # An own step or minimum: another grid, so the real value stays.
        (33, {"step": 10}, 33, 10),
        (33, {"min": 10}, 33, 33.4),
    ],
)
async def test_fan_value_and_overrides(hass: HomeAssistant, percent: int, over: dict[str, Any], value: float, step: float) -> None:
    hass.states.async_set("fan.x", "on", {"percentage": percent, "percentage_step": 100 / 3})
    spec, level = levels_of(hass, "fan.x", {"level": over})
    assert spec["value"] == percent
    assert (level["value"], level["step"]) == (value, step)


async def test_a_fan_with_another_step_or_no_value(hass: HomeAssistant) -> None:
    # Not 100 / a whole number: the step stays as the integration gives it.
    hass.states.async_set("fan.x", "on", {"percentage": 30, "percentage_step": 15})
    assert levels_of(hass, "fan.x")[1]["step"] == 15
    # A preset mode: HA gives no percentage.
    hass.states.async_set("fan.x", "on", {"percentage": None, "percentage_step": 100 / 3})
    assert levels_of(hass, "fan.x")[1]["value"] is None
    # Other domains keep the real value.
    hass.states.async_set("light.x", "on", {"brightness": 110})
    spec, level = levels_of(hass, "light.x")
    assert level == spec and level["value"] == 43
