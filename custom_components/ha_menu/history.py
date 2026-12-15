"""GET /api/ha_menu/history (DESIGN.md 4.7, M6): 24 bars of 15 min."""

from __future__ import annotations

import asyncio
from datetime import timedelta
from functools import partial
import math
from typing import Any

from homeassistant.core import HomeAssistant, State
from homeassistant.util import dt as dt_util

from . import clock
from .const import HISTORY_CACHE_S, HISTORY_DOMAINS, HISTORY_LIMIT_S, HISTORY_STEP_S, HISTORY_STEPS
from .domains import display_number, domain_of


def _number(text: Any) -> float | None:
    try:
        value = float(text)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) else None


def _shown(hass: HomeAssistant, entity_id: str, value: float) -> float | None:
    """A bar value with the display precision of HA, for `min` and `max` (4.7)."""
    return _number(display_number(hass, entity_id, State(entity_id, str(value))))


def has_history(hass: HomeAssistant, item: dict[str, Any]) -> bool:
    """An info item with history: true and a numeric entity, and the recorder loaded."""
    if item.get("type") != "info" or item.get("history") is not True:
        return False
    entity = item.get("entity") or ""
    if domain_of(entity) not in HISTORY_DOMAINS:
        return False
    if "recorder" not in hass.config.components:
        return False
    state = hass.states.get(entity)
    if state is None:
        return False
    return _number(state.state) is not None or bool(state.attributes.get("unit_of_measurement"))


def make_bars(states: list[State | dict[str, Any]], start_ts: float) -> list[float | None]:
    """The last numeric state in each step, carried forward; None before the first."""
    points: list[tuple[float, float | None]] = []
    for st in states:
        if isinstance(st, State):
            ts, value = st.last_changed.timestamp(), _number(st.state)
        else:  # a minimal response dict
            changed = st.get("last_changed")
            ts = dt_util.parse_datetime(changed).timestamp() if isinstance(changed, str) else start_ts
            value = _number(st.get("state"))
        points.append((max(ts, start_ts), value))
    points.sort(key=lambda p: p[0])
    bars: list[float | None] = []
    current: float | None = None
    i = 0
    for step in range(HISTORY_STEPS):
        end = start_ts + (step + 1) * HISTORY_STEP_S
        while i < len(points) and points[i][0] < end:
            if points[i][1] is not None:
                current = points[i][1]
            i += 1
        bars.append(current)
    return bars


class HistoryCache:
    """The history answers, 60 s per item."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._cache: dict[str, tuple[float, dict[str, Any]]] = {}

    def clear(self) -> None:
        self._cache.clear()

    async def async_get(self, item: dict[str, Any]) -> dict[str, Any]:
        """The answer of 4.7. Raises TimeoutError after 3 s."""
        item_id = item["id"]
        hit = self._cache.get(item_id)
        if hit is not None and clock.monotonic() - hit[0] < HISTORY_CACHE_S:
            return hit[1]
        async with asyncio.timeout(HISTORY_LIMIT_S):
            answer = await self._read(item)
        self._cache[item_id] = (clock.monotonic(), answer)
        return answer

    async def _read(self, item: dict[str, Any]) -> dict[str, Any]:
        from homeassistant.components.recorder import get_instance  # noqa: PLC0415
        from homeassistant.components.recorder.history import get_significant_states  # noqa: PLC0415

        entity = item["entity"]
        to_ts = int(clock.wall())
        from_ts = to_ts - HISTORY_STEPS * HISTORY_STEP_S
        start = dt_util.utc_from_timestamp(from_ts)
        end = start + timedelta(seconds=HISTORY_STEPS * HISTORY_STEP_S)
        result = await get_instance(self.hass).async_add_executor_job(
            partial(
                get_significant_states,
                self.hass,
                start,
                end,
                entity_ids=[entity],
                significant_changes_only=False,
                minimal_response=False,
                no_attributes=True,
            )
        )
        bars = make_bars(result.get(entity, []), from_ts)
        numbers = [b for b in bars if b is not None]
        state = self.hass.states.get(entity)
        return {
            "id": item["id"],
            "unit": (state.attributes.get("unit_of_measurement") if state else None) or "",
            "now": display_number(self.hass, entity, state) if state else "",
            "from": from_ts,
            "to": to_ts,
            "step_s": HISTORY_STEP_S,
            "bars": bars,
            "min": _shown(self.hass, entity, min(numbers)) if numbers else None,
            "max": _shown(self.hass, entity, max(numbers)) if numbers else None,
        }
