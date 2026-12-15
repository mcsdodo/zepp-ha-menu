"""GET /api/ha_menu/history (DESIGN.md 4.7) with the in-memory recorder."""

from __future__ import annotations

import asyncio
from typing import Any
from unittest.mock import patch

import pytest

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant.components.recorder.common import async_wait_recording_done

from custom_components.ha_menu.history import _shown, make_bars
from custom_components.ha_menu.runtime import HaMenuRuntime

from .conftest import save_menu


@pytest.fixture(autouse=True)
def mock_recorder_before_hass(async_test_recorder: Any) -> None:
    """The recorder is set up before hass (pytest_homeassistant plugins.py)."""


HISTORY_MENU = {
    "version": 1,
    "title": "H",
    "chips": [],
    "card": {"tiles": [], "title": ""},
    "items": [
        {"id": "tmp001", "type": "info", "name": "Temp", "entity": "sensor.outside_temperature", "history": True},
        {"id": "tmp002", "type": "info", "name": "No history", "entity": "sensor.outside_temperature"},
        {"id": "tmp003", "type": "info", "name": "Hidden", "entity": "sensor.outside_temperature", "history": True, "hidden": True},
    ],
}


async def test_bars(recorder_mock: Any, hass: HomeAssistant, runtime: HaMenuRuntime, phone: Any) -> None:
    await save_menu(runtime, HISTORY_MENU)
    now = 1_800_000_000.0
    entity = "sensor.outside_temperature"
    unit = {"unit_of_measurement": "°C"}
    # Steps of 15 min from now - 6 h. A state in step 2, an unavailable in step 5, more in step 10.
    start = now - 6 * 3600
    for offset, value in ((2 * 900 + 10, "20.1"), (5 * 900 + 5, "unavailable"), (10 * 900 + 1, "20.8"), (10 * 900 + 60, "21.0")):
        hass.states.async_set(entity, value, unit, timestamp=start + offset)
    hass.states.async_set(entity, "21.5", unit, timestamp=now - 10)
    await async_wait_recording_done(hass)
    with patch("custom_components.ha_menu.clock.wall", return_value=now):
        resp = await phone.get("/api/ha_menu/history?id=tmp001")
    assert resp.status == 200, await resp.text()
    body = await resp.json()
    assert set(body) == {"id", "unit", "now", "from", "to", "step_s", "bars", "min", "max"}
    assert (body["id"], body["unit"], body["now"], body["step_s"]) == ("tmp001", "°C", "21.5", 900)
    assert (body["from"], body["to"]) == (int(start), int(now))
    bars = body["bars"]
    assert len(bars) == 24
    # The fixture state of the setup is older than the window: it is the start state.
    assert bars[0] == bars[1] == 15.6
    assert bars[2] == bars[4] == 20.1
    assert bars[5] == 20.1  # unavailable is not numeric: carried forward
    assert bars[10] == 21.0
    assert bars[23] == 21.5
    assert (body["min"], body["max"]) == (15.6, 21.5)


async def test_now_min_max_use_the_display_precision(
    recorder_mock: Any, hass: HomeAssistant, runtime: HaMenuRuntime, phone: Any
) -> None:
    """now, min and max are texts to read: they have the precision of HA. The bars keep the full numbers (4.7)."""
    registry = er.async_get(hass)
    entity = registry.async_get_or_create("sensor", "test", "hum", suggested_object_id="humidity").entity_id
    registry.async_update_entity_options(entity, "sensor", {"suggested_display_precision": 1})
    menu = {**HISTORY_MENU, "items": [{"id": "hum001", "type": "info", "name": "Humidity", "entity": entity, "history": True}]}
    now = 1_800_000_000.0
    unit = {"unit_of_measurement": "%"}
    hass.states.async_set(entity, "79.4399871826172", unit, timestamp=now - 3 * 3600)
    hass.states.async_set(entity, "81.5599975585938", unit, timestamp=now - 10)
    await save_menu(runtime, menu)
    await async_wait_recording_done(hass)
    with patch("custom_components.ha_menu.clock.wall", return_value=now):
        body = await (await phone.get("/api/ha_menu/history?id=hum001")).json()
    assert (body["now"], body["min"], body["max"]) == ("81.6", 79.4, 81.6)
    assert body["bars"][-1] == 81.5599975585938


@pytest.mark.parametrize(
    ("precision", "value", "shown"),
    [(None, 81.5599975585938, 81.5599975585938), (None, 1.2e-07, 1.2e-07), (1, 79.0, 79), (1, -0.04, 0.0), (0, 10.6, 11), (0, 11.4, 11)],
)
async def test_min_max_number(hass: HomeAssistant, precision: int | None, value: float, shown: float) -> None:
    """No precision: the full number. A spread below the precision gives equal numbers (a flat line on the watch)."""
    registry = er.async_get(hass)
    entity = registry.async_get_or_create("sensor", "test", "power", suggested_object_id="power").entity_id
    if precision is not None:
        registry.async_update_entity_options(entity, "sensor", {"display_precision": precision})
    assert _shown(hass, entity, value) == shown


def test_make_bars_null_before_first_state() -> None:
    from homeassistant.core import State
    from homeassistant.util import dt as dt_util

    start = 1_800_000_000.0
    st = State("sensor.x", "4", last_changed=dt_util.utc_from_timestamp(start + 3 * 900 + 1))
    bars = make_bars([st], start)
    assert bars[:3] == [None, None, None]
    assert bars[3:] == [4.0] * 21


async def test_cache_and_errors(recorder_mock: Any, hass: HomeAssistant, runtime: HaMenuRuntime, phone: Any) -> None:
    await save_menu(runtime, HISTORY_MENU)
    await async_wait_recording_done(hass)
    first = await (await phone.get("/api/ha_menu/history?id=tmp001")).json()
    hass.states.async_set("sensor.outside_temperature", "30", {"unit_of_measurement": "°C"})
    second = await (await phone.get("/api/ha_menu/history?id=tmp001")).json()
    assert second == first  # cached for 60 s
    for item_id, status, code in (("tmp002", 422, "no_history"), ("tmp003", 410, "unknown_item"), ("zzzzzz", 410, "unknown_item")):
        resp = await phone.get(f"/api/ha_menu/history?id={item_id}")
        assert resp.status == status
        assert (await resp.json())["code"] == code


async def test_history_slow(recorder_mock: Any, hass: HomeAssistant, runtime: HaMenuRuntime, phone: Any) -> None:
    await save_menu(runtime, HISTORY_MENU)

    async def slow(*_args: Any) -> None:
        await asyncio.sleep(10)

    with (
        patch("custom_components.ha_menu.history.HISTORY_LIMIT_S", 0.05),
        patch("custom_components.ha_menu.history.HistoryCache._read", side_effect=slow),
    ):
        resp = await phone.get("/api/ha_menu/history?id=tmp001")
    assert resp.status == 503
    assert (await resp.json())["code"] == "history_slow"


async def test_no_recorder_gives_422(hass: HomeAssistant, runtime: HaMenuRuntime, phone: Any) -> None:
    await save_menu(runtime, HISTORY_MENU)
    assert "recorder" not in hass.config.components
    resp = await phone.get("/api/ha_menu/history?id=tmp001")
    assert resp.status == 422
    assert (await resp.json())["code"] == "no_history"
