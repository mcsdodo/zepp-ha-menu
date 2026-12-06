"""PIN per item (DESIGN.md 6.5): set, check, lockout, unlock, restart."""

from __future__ import annotations

import copy
import json
from typing import Any
from unittest.mock import patch

from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry

from custom_components.ha_menu.pin import PinManager
from custom_components.ha_menu.runtime import HaMenuRuntime, get_runtime
from custom_components.ha_menu.store import SecretsStore


async def test_set_check_wrong_lock_unlock(hass: HomeAssistant, runtime: HaMenuRuntime, hass_storage: dict[str, Any]) -> None:
    pins = runtime.pins
    assert (await pins.async_check("pin001", "1234")).status == "not_set"
    await pins.async_set("pin001", "1234")
    assert pins.is_set("pin001")
    record = hass_storage["ha_menu.secrets"]["data"]["pins"]["pin001"]
    assert set(record) == {"salt", "hash", "algo", "iter"}
    assert record["algo"] == "pbkdf2_sha256" and record["iter"] == 100000 and len(record["salt"]) == 32
    assert "1234" not in json.dumps(hass_storage["ha_menu.secrets"])

    assert (await pins.async_check("pin001", "1234")).status == "ok"
    # No PIN or not 4 to 8 digits: wrong, but not counted.
    for bad in (None, "", "12", "12ab", "123456789"):
        res = await pins.async_check("pin001", bad)
        assert (res.status, res.tries_left) == ("wrong", 5)
    res = await pins.async_check("pin001", "9999")
    assert (res.status, res.tries_left) == ("wrong", 4)
    # A good PIN sets the count to 0.
    assert (await pins.async_check("pin001", "1234")).status == "ok"
    assert pins.tries_left("pin001") == 5
    for left in (4, 3, 2, 1):
        assert (await pins.async_check("pin001", "0000")).tries_left == left
    res = await pins.async_check("pin001", "0000")
    assert (res.status, res.retry_after_s) == ("locked", 300)
    assert (await pins.async_check("pin001", "1234")).status == "locked"
    assert pins.status()["pin001"]["set"] is True
    assert pins.status()["pin001"]["locked_until"] is not None
    await pins.async_unlock("pin001")
    assert (await pins.async_check("pin001", "1234")).status == "ok"


async def test_lock_ends_after_300_s(hass: HomeAssistant, runtime: HaMenuRuntime) -> None:
    now = [1_800_000_000.0]
    with patch("custom_components.ha_menu.clock.wall", side_effect=lambda: now[0]):
        await runtime.pins.async_set("pin001", "1234")
        for _ in range(5):
            await runtime.pins.async_check("pin001", "0000")
        assert runtime.pins.locked_left("pin001") == 300
        now[0] += 299.5
        assert runtime.pins.locked_left("pin001") == 1
        now[0] += 1
        assert runtime.pins.locked_left("pin001") == 0
        res = await runtime.pins.async_check("pin001", "0000")
        assert (res.status, res.tries_left) == ("wrong", 4)


async def test_restart_keeps_the_lock(hass: HomeAssistant, runtime: HaMenuRuntime, entry: MockConfigEntry) -> None:
    await runtime.pins.async_set("pin001", "1234")
    for _ in range(5):
        await runtime.pins.async_check("pin001", "0000")
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert await hass.config_entries.async_setup(entry.entry_id)
    again = get_runtime(hass)
    assert again is not runtime
    assert again.pins.locked_left("pin001") > 290
    # A fresh store from the same storage too.
    store = SecretsStore(hass)
    await store.async_load()
    assert PinManager(hass, store).locked_left("pin001") > 290


async def test_set_bad_pin_and_remove(hass: HomeAssistant, runtime: HaMenuRuntime) -> None:
    for bad in ("123", "123456789", "12a4", 1234):
        try:
            await runtime.pins.async_set("pin001", bad)  # type: ignore[arg-type]
        except ValueError:
            continue
        raise AssertionError(bad)
    await runtime.pins.async_set("pin001", "12345678")
    await runtime.pins.async_set("pin001", None)
    assert not runtime.pins.is_set("pin001")


async def test_hash_runs_in_executor(hass: HomeAssistant, runtime: HaMenuRuntime) -> None:
    with patch.object(hass, "async_add_executor_job", wraps=hass.async_add_executor_job) as job:
        await runtime.pins.async_set("pin001", "1234")
        await runtime.pins.async_check("pin001", "1234")
    assert job.call_count == 2


async def test_record_pin_fields(hass: HomeAssistant, runtime: HaMenuRuntime, phone: Any) -> None:
    body = await (await phone.get("/api/ha_menu/menu")).json()
    alarm = next(i for i in body["items"] if i["id"] == "a9l1gg")
    assert alarm["pin"] is True and "pin_locked" not in alarm
    for _ in range(5):
        await runtime.pins.async_wrong("a9l1gg")
    runtime.renderer.clear()
    body = await (await phone.get(f"/api/ha_menu/states?rev={runtime.menu_store.rev}")).json()
    assert 290 < body["records"]["a9l1gg"]["pin_locked"] <= 300


async def test_pin_not_in_menu_or_answers(hass: HomeAssistant, runtime: HaMenuRuntime, phone: Any, hass_storage: dict[str, Any]) -> None:
    await runtime.pins.async_set("a9l1gg", "86420")
    text = json.dumps(hass_storage["ha_menu.menu"]) + await (await phone.get("/api/ha_menu/menu")).text()
    assert "86420" not in text


async def test_save_forgets_pins_of_removed_items(
    hass: HomeAssistant, runtime: HaMenuRuntime, example_menu: dict[str, Any]
) -> None:
    from .conftest import save_menu

    await runtime.pins.async_set("gone01", "1234")
    # a9l1gg has pin mode code: it keeps its fail count.
    await runtime.pins.async_wrong("a9l1gg")
    await save_menu(runtime, dict(example_menu, title="Again"))
    assert runtime.pins.tries_left("a9l1gg") == 4
    assert not runtime.pins.is_set("gone01")


async def test_two_checks_of_one_item_at_once(hass: HomeAssistant, runtime: HaMenuRuntime) -> None:
    """A cover open and stop run at once (2 guard keys): no sixth guess."""
    import asyncio

    from custom_components.ha_menu import clock
    from custom_components.ha_menu.actions import CallRequest
    from custom_components.ha_menu.schema import item_arev

    hass.states.async_set("cover.g", "closed", {"supported_features": 15})
    item = {"id": "cov009", "type": "cover", "name": "G", "entity": "cover.g", "pin": {"mode": "check"}}
    menu = {"version": 1, "title": "Home", "chips": [], "card": {"tiles": [], "title": ""}, "items": [item]}
    assert (await runtime.async_save_menu(menu, runtime.menu_store.rev, None))["ok"]
    await runtime.pins.async_set("cov009", "1234")
    for _ in range(4):
        await runtime.pins.async_wrong("cov009")

    def request(request_id: str, button: str) -> CallRequest:
        return CallRequest(
            user_id="u", user_name="u", item_id="cov009", arev=item_arev(item, runtime.secrets.arev_key), request_id=request_id,
            budget_ms=6000, received=clock.monotonic(), pin="9999", button=button,
        )

    answers = await asyncio.gather(
        runtime.calls.async_call(request("aaaaaaaa1", "open")),
        runtime.calls.async_call(request("aaaaaaaa2", "stop")),
    )
    assert [(status, body["code"]) for status, body in answers] == [(423, "pin_locked"), (423, "pin_locked")]
    lock = runtime.secrets.data["locks"]["cov009"]
    assert lock["fails"] == 0 and lock["locked_until"] is not None


async def test_forget_drops_the_item_lock(hass: HomeAssistant, runtime: HaMenuRuntime) -> None:
    await runtime.pins.async_set("pin777", "1234")
    assert (await runtime.pins.async_check("pin777", "1234")).status == "ok"
    assert "pin777" in runtime.pins._mutex
    await runtime.pins.async_forget(set())
    assert "pin777" not in runtime.pins._mutex


async def test_save_drops_the_hash_of_an_item_with_no_check(
    hass: HomeAssistant, runtime: HaMenuRuntime, hass_ws_client: Any
) -> None:
    """A save keeps the hash only for `pin.mode: check`, the lockout for any `pin`."""
    ws = await hass_ws_client(hass)

    async def send(type_: str, **params: Any) -> dict[str, Any]:
        await ws.send_json_auto_id({"type": type_, **params})
        return await ws.receive_json()

    async def save(pin: dict[str, Any] | None) -> dict[str, Any]:
        menu = copy.deepcopy(runtime.menu_store.menu)
        menu["items"] = [i for i in menu["items"] if i["id"] != "pnc001"]
        item: dict[str, Any] = {"id": "pnc001", "type": "action", "name": "P", "tap": {"action": "test.echo"}}
        if pin is not None:
            item["pin"] = pin
        menu["items"].append(item)
        msg = await send("ha_menu/menu/save", menu=menu, base_rev=runtime.menu_store.rev)
        assert msg["success"] and msg["result"]["ok"], msg
        return msg["result"]

    await save({"mode": "check"})
    assert (await send("ha_menu/pin/set", item_id="pnc001", pin="1234"))["success"]
    assert (await runtime.pins.async_check("pnc001", "0000")).tries_left == 4
    # Mode code: the hash goes, the fail count stays.
    await save({"mode": "code"})
    assert not runtime.pins.is_set("pnc001")
    assert runtime.pins.tries_left("pnc001") == 4
    # No pin: the lockout goes too, and pin/status has no entry for it.
    await save(None)
    assert "pnc001" not in runtime.secrets.data["locks"]
    status = await send("ha_menu/pin/status")
    assert "pnc001" not in status["result"]
    # Mode check again: no old PIN is active, the save warns pin_not_set.
    result = await save({"mode": "check"})
    assert [w["code"] for w in result["warnings"] if w["code"] == "pin_not_set"] == ["pin_not_set"]
    assert (await runtime.pins.async_check("pnc001", "1234")).status == "not_set"
