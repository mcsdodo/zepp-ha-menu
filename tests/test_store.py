"""The stores of DESIGN.md 6.1: save, load, empty start, validate on load, migration."""

from __future__ import annotations

import copy
import logging
from typing import Any

import pytest

from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry

from custom_components.ha_menu.const import DOMAIN, EMPTY_MENU
from custom_components.ha_menu.runtime import get_runtime
from custom_components.ha_menu.schema import menu_rev
from custom_components.ha_menu.store import ConflictError, MenuStore, SecretsStore, make_store


async def setup_entry(hass: HomeAssistant) -> Any:
    entry = MockConfigEntry(domain=DOMAIN, data={}, options={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    return get_runtime(hass)


async def test_empty_start(hass: HomeAssistant) -> None:
    runtime = await setup_entry(hass)
    assert runtime.menu_store.menu == EMPTY_MENU
    assert runtime.menu_store.rev == menu_rev(EMPTY_MENU)
    assert runtime.menu_store.saved_at is None
    assert runtime.menu_store.load_errors == []


async def test_save_and_load(hass: HomeAssistant, hass_storage: dict[str, Any], example_menu: dict[str, Any]) -> None:
    runtime = await setup_entry(hass)
    result = await runtime.async_save_menu(copy.deepcopy(example_menu), runtime.menu_store.rev, "user1")
    assert result["ok"] is True
    stored = hass_storage["ha_menu.menu"]
    assert stored["version"] == 1 and stored["minor_version"] == 2
    assert stored["data"]["menu"] == example_menu
    assert stored["data"]["rev"] == menu_rev(example_menu) == result["rev"]
    assert stored["data"]["saved_by"] == "user1"
    assert isinstance(stored["data"]["saved_at"], int)

    store = MenuStore(hass)
    await store.async_load()
    assert store.menu == example_menu and store.rev == result["rev"] and store.saved_by == "user1"


async def test_save_conflict(hass: HomeAssistant, example_menu: dict[str, Any]) -> None:
    runtime = await setup_entry(hass)
    with pytest.raises(ConflictError):
        await runtime.async_save_menu(example_menu, "000000000000", None)


async def test_save_invalid_is_refused(hass: HomeAssistant, example_menu: dict[str, Any]) -> None:
    runtime = await setup_entry(hass)
    bad = copy.deepcopy(example_menu)
    bad["items"][0]["name"] = ""
    result = await runtime.async_save_menu(bad, runtime.menu_store.rev, None)
    assert result["ok"] is False
    assert result["errors"][0]["code"] == "required"
    assert runtime.menu_store.menu == EMPTY_MENU


async def test_validate_on_load_keeps_file(
    hass: HomeAssistant, hass_storage: dict[str, Any], example_menu: dict[str, Any], caplog: pytest.LogCaptureFixture
) -> None:
    bad = copy.deepcopy(example_menu)
    bad["items"][0]["type"] = "thing"
    hass_storage["ha_menu.menu"] = {
        "version": 1, "minor_version": 1, "key": "ha_menu.menu",
        "data": {"menu": bad, "rev": "x", "saved_at": 1, "saved_by": None},
    }
    with caplog.at_level(logging.ERROR):
        runtime = await setup_entry(hass)
    assert runtime.menu_store.menu == EMPTY_MENU
    assert runtime.menu_store.load_errors[0]["code"] == "bad_value"
    assert "not valid" in caplog.text
    # The file stays.
    assert hass_storage["ha_menu.menu"]["data"]["menu"] == bad


async def test_broken_file(hass: HomeAssistant, hass_storage: dict[str, Any]) -> None:
    hass_storage["ha_menu.menu"] = {
        "version": 1, "minor_version": 1, "key": "ha_menu.menu", "data": {"menu": "nonsense"},
    }
    runtime = await setup_entry(hass)
    assert runtime.menu_store.menu == EMPTY_MENU
    assert runtime.menu_store.load_errors[0]["code"] == "bad_type"


async def test_migration_hook(hass: HomeAssistant, hass_storage: dict[str, Any]) -> None:
    store = make_store(hass, "ha_menu.test")
    assert await store._async_migrate_func(1, 0, {"a": 1}) == {"a": 1}
    with pytest.raises(NotImplementedError):
        await store._async_migrate_func(2, 0, {})
    # An older minor version goes through the hook on load.
    hass_storage["ha_menu.test"] = {"version": 1, "minor_version": 0, "key": "ha_menu.test", "data": {"a": 2}}
    assert await store.async_load() == {"a": 2}


async def test_secrets_store_is_private(hass: HomeAssistant) -> None:
    runtime = await setup_entry(hass)
    assert runtime.secrets.store._io._private is True


async def test_two_saves_with_one_base_rev(hass: HomeAssistant, example_menu: dict[str, Any]) -> None:
    """The write yields to the executor: the second save must still get a conflict."""
    import asyncio
    from unittest.mock import patch

    runtime = await setup_entry(hass)
    store = runtime.menu_store.store
    write = store._async_write_data

    async def slow_write(data: Any) -> None:
        await asyncio.sleep(0.01)
        await write(data)

    base = runtime.menu_store.rev
    menu_a = copy.deepcopy(example_menu)
    menu_a["title"] = "Tab A"
    menu_b = copy.deepcopy(example_menu)
    menu_b["title"] = "Tab B"
    with patch.object(store, "_async_write_data", slow_write):
        results = await asyncio.gather(
            runtime.async_save_menu(menu_a, base, None),
            runtime.async_save_menu(menu_b, base, None),
            return_exceptions=True,
        )
    saved = [r for r in results if isinstance(r, dict) and r["ok"] is True]
    assert len(saved) == 1
    assert sum(isinstance(r, ConflictError) for r in results) == 1
    winner = "Tab A" if results[0] is saved[0] else "Tab B"
    assert runtime.menu_store.menu["title"] == winner
    assert runtime.menu_store.rev == saved[0]["rev"]


async def test_arev_key_made_once_and_kept(hass: HomeAssistant, hass_storage: dict[str, Any]) -> None:
    """The arev key (DESIGN.md 6.8): 32 random bytes in the private secrets store, made once."""
    runtime = await setup_entry(hass)
    key = runtime.secrets.arev_key
    assert len(key) == 32
    stored = hass_storage["ha_menu.secrets"]
    assert stored["data"]["arev_key"] == key.hex()
    # A new load reads the same key: the arev of the items does not change.
    store = SecretsStore(hass)
    await store.async_load()
    assert store.arev_key == key
    # Other secrets data stays next to the key.
    await runtime.pins.async_set("abc123", "1234")
    store = SecretsStore(hass)
    await store.async_load()
    assert store.arev_key == key and "abc123" in store.data["pins"]


async def test_arev_key_bad_value_is_replaced(hass: HomeAssistant, hass_storage: dict[str, Any]) -> None:
    hass_storage["ha_menu.secrets"] = {
        "version": 1, "minor_version": 2, "key": "ha_menu.secrets",
        "data": {"pins": {}, "locks": {}, "arev_key": "not hex"},
    }
    store = SecretsStore(hass)
    await store.async_load()
    assert len(store.arev_key) == 32
    assert hass_storage["ha_menu.secrets"]["data"]["arev_key"] == store.arev_key.hex()
