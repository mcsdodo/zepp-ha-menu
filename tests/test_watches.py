"""The Watches records (DESIGN.md 12)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any
from unittest.mock import patch

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from pytest_homeassistant.common import MockConfigEntry, MockUser

from custom_components.ha_menu.const import MODELS, SIGNAL_WATCH
from custom_components.ha_menu.runtime import HaMenuRuntime, get_runtime
from custom_components.ha_menu.watches import Headers, model_name, parse_headers

GOOD = Headers(api=1, app="1.0.0", device_source=10551555, watch="9f03a1c2")


async def test_record_fields(hass: HomeAssistant, runtime: HaMenuRuntime) -> None:
    with patch("custom_components.ha_menu.clock.wall", return_value=1_800_000_000):
        key = runtime.watches.async_record("u1", GOOD, view="menu", rev_seen="abcabcabcabc")
    assert key == "u1:9f03a1c2"
    assert runtime.watches.records[key] == {
        "user_id": "u1",
        "device_source": 10551555,
        "model": "T-Rex 3 Pro 48mm",
        "app": "1.0.0",
        "api": 1,
        "rev_seen": "abcabcabcabc",
        "first_seen": 1_800_000_000,
        "last_seen": 1_800_000_000,
        "last_call": None,
        "last_error": None,
        "counts": {"calls": 0, "errors": 0},
    }
    with patch("custom_components.ha_menu.clock.wall", return_value=1_800_000_100):
        runtime.watches.async_record("u1", GOOD, view="call", error="busy")
    record = runtime.watches.records[key]
    assert record["first_seen"] == 1_800_000_000 and record["last_seen"] == 1_800_000_100
    assert record["last_call"] == 1_800_000_100
    assert record["last_error"] == {"code": "busy", "at": 1_800_000_100}
    assert record["counts"] == {"calls": 1, "errors": 1}
    assert record["rev_seen"] == "abcabcabcabc"


async def test_20_limit_and_90_days(hass: HomeAssistant, runtime: HaMenuRuntime) -> None:
    now = [1_800_000_000.0]
    with patch("custom_components.ha_menu.clock.wall", side_effect=lambda: now[0]):
        for i in range(21):
            now[0] += 1
            runtime.watches.async_record(f"user{i}", GOOD, view="info")
        assert len(runtime.watches.records) == 20
        assert "user0:9f03a1c2" not in runtime.watches.records
        now[0] += 90 * 24 * 3600 - 5
        runtime.watches.async_record("fresh", GOOD, view="info")
        # Older than 90 days: user1 to user15 (last seen 5 s or more before the line).
        assert "user1:9f03a1c2" not in runtime.watches.records
        assert "user20:9f03a1c2" in runtime.watches.records
        assert "fresh:9f03a1c2" in runtime.watches.records


async def test_saved_with_delay_and_loaded(
    hass: HomeAssistant, runtime: HaMenuRuntime, entry: MockConfigEntry, hass_storage: dict[str, Any]
) -> None:
    runtime.watches.async_record("u1", GOOD, view="info")
    assert "ha_menu.watches" not in hass_storage
    await runtime.watches.store.store._async_handle_write_data()
    assert hass_storage["ha_menu.watches"]["data"]["watches"]["u1:9f03a1c2"]["model"] == "T-Rex 3 Pro 48mm"
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert await hass.config_entries.async_setup(entry.entry_id)
    assert "u1:9f03a1c2" in get_runtime(hass).watches.records


async def test_no_ip_no_token_stored(
    hass: HomeAssistant, runtime: HaMenuRuntime, phone: Any, phone_token: str, phone_user: MockUser
) -> None:
    await phone.get("/api/ha_menu/menu", headers={"X-HA-Menu-Watch": "0badc0de"})
    text = json.dumps(runtime.watches.records)
    assert phone_token not in text
    assert "127.0.0.1" not in text
    assert "Watch" not in text  # the user name is not stored
    assert set(runtime.watches.records[f"{phone_user.id}:0badc0de"]) == {
        "user_id", "device_source", "model", "app", "api", "rev_seen", "first_seen", "last_seen",
        "last_call", "last_error", "counts",
    }


async def test_watch_event_at_most_each_10_s(hass: HomeAssistant, runtime: HaMenuRuntime) -> None:
    keys: list[str] = []

    # A callback runs in the event loop, in order. A plain function (keys.append)
    # runs in the executor, so the order of the events can change.
    @callback
    def got(key: str) -> None:
        keys.append(key)

    async_dispatcher_connect(hass, SIGNAL_WATCH, got)
    now = [100.0]
    with patch("custom_components.ha_menu.clock.monotonic", side_effect=lambda: now[0]):
        runtime.watches.async_record("u1", GOOD, view="info")
        runtime.watches.async_record("u1", GOOD, view="menu")
        now[0] += 10
        runtime.watches.async_record("u1", GOOD, view="menu")
        runtime.watches.async_record("u2", GOOD, view="menu")
    await hass.async_block_till_done()
    assert keys == ["u1:9f03a1c2", "u1:9f03a1c2", "u2:9f03a1c2"]


async def test_forget(hass: HomeAssistant, runtime: HaMenuRuntime) -> None:
    runtime.watches.async_record("u1", GOOD, view="info")
    assert runtime.watches.async_forget("u1:9f03a1c2") is True
    assert runtime.watches.async_forget("u1:9f03a1c2") is False


def test_parse_headers_and_model() -> None:
    assert parse_headers({}) == Headers(api=None, app="", device_source=None, watch="unknown")
    assert parse_headers({"X-HA-Menu-Api": "12345678901"}).api is None
    assert parse_headers({"X-HA-Menu-App": "1.0.0-beta+2"}).app == "1.0.0-beta+2"
    assert parse_headers({"X-HA-Menu-App": "x" * 25}).app == ""
    assert model_name(10551552) == model_name(10551553) == "T-Rex 3 Pro 48mm"
    assert model_name(8716545) == "T-Rex 3"
    assert model_name(10879233) == "T-Rex Ultra 2"
    assert model_name(8126721) == "Cheetah Pro"
    assert model_name(9978113) == "Cheetah 2 Ultra"
    assert model_name(9961729) == "Zepp OS watch 9961729"  # a code of the docs list, unknown to Zeus
    assert model_name(8126727) == "Cheetah Pro Kelvin Kiptum"
    assert model_name(10486017) == "Balance 2 XT"
    assert model_name(11145473) == "Balance 3 Ti"
    assert model_name(11092225) == "Balance Ultra"
    assert model_name(8519937) == "Balance"
    assert model_name(9568513) == "Balance 2"
    assert model_name(11141377) == "Balance 3"
    assert model_name(11075841) == "Balance Ultra"
    assert model_name(10813699) == "Active Max"
    assert model_name(10682625) == "Zepp OS watch 10682625"  # T-Rex 3 Pro 44mm: not supported
    assert model_name(42) == "Zepp OS watch 42"


def test_models_match_app_json() -> None:
    # The Watches tab names every watch that the app installs on, and no other.
    app_json = json.loads((Path(__file__).parents[1] / "watch-app/app/app.json").read_text())
    (target,) = app_json["targets"].values()
    assert sorted(p["deviceSource"] for p in target["platforms"]) == sorted(MODELS)


async def test_event_times_do_not_grow(hass: HomeAssistant, runtime: HaMenuRuntime) -> None:
    """A key that leaves the records also leaves the table of event times."""
    for i in range(500):
        runtime.watches.async_record("u1", Headers(api=1, app="", device_source=None, watch=f"{i:08x}"), view="info")
    assert len(runtime.watches.records) == 20
    assert set(runtime.watches._last_event) == set(runtime.watches.records)
    key = next(iter(runtime.watches.records))
    assert runtime.watches.async_forget(key)
    assert key not in runtime.watches._last_event


async def test_rev_seen_only_a_rev(hass: HomeAssistant, runtime: HaMenuRuntime) -> None:
    key = runtime.watches.async_record("u1", GOOD, view="states", rev_seen="0123456789ab")
    assert runtime.watches.records[key]["rev_seen"] == "0123456789ab"
    for bad in ("x" * 4000, "0123456789AB", "0123456789ab\n", "0123456789a"):
        runtime.watches.async_record("u1", GOOD, view="states", rev_seen=bad)
        assert runtime.watches.records[key]["rev_seen"] == "0123456789ab"


async def test_user_not_allowed_keeps_3_records(hass: HomeAssistant, runtime: HaMenuRuntime) -> None:
    now = [1_800_000_000.0]
    with patch("custom_components.ha_menu.clock.wall", side_effect=lambda: now[0]):
        runtime.watches.async_record("u1", GOOD, view="menu")
        for i in range(30):
            now[0] += 1
            watch = Headers(api=1, app="1.0.0", device_source=1, watch=f"{i:08x}")
            runtime.watches.async_record("other", watch, view="info", allowed=False)
        # A known key of the user updates its record and removes nothing.
        now[0] += 1
        runtime.watches.async_record("other", Headers(api=1, app="", device_source=1, watch=f"{27:08x}"), view="info", allowed=False)
    records = runtime.watches.records
    assert "u1:9f03a1c2" in records
    assert sorted(k for k in records if k.startswith("other:")) == [f"other:{i:08x}" for i in (27, 28, 29)]
    assert set(runtime.watches._last_event) <= set(records)
