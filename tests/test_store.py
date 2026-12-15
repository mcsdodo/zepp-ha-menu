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
from custom_components.ha_menu.store import ConflictError, FailedMenuError, MenuStore, SecretsStore, make_store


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


# ---------------------------------------------------------------- a stored menu that fails on load (6.1)


def stored_bad(hass_storage: dict[str, Any], menu: Any) -> None:
    """A menu file with this menu, a PIN hash of the item abc123, and a slow template."""
    hass_storage["ha_menu.menu"] = {
        "version": 1, "minor_version": 2, "key": "ha_menu.menu",
        "data": {"menu": menu, "rev": "x", "saved_at": 1, "saved_by": None, "slow_templates": ["{{ 'slow' }}"]},
    }
    hass_storage["ha_menu.secrets"] = {
        "version": 1, "minor_version": 2, "key": "ha_menu.secrets",
        "data": {"pins": {"abc123": {"salt": "00", "hash": "00", "algo": "sha256", "iter": 1}}, "locks": {}, "arev_key": "11" * 32},
    }


def bad_menu() -> dict[str, Any]:
    """One good item with a PIN, and one item with a template that core does not parse."""
    return {
        "version": 1, "title": "Home", "chips": [], "card": {"tiles": [], "title": ""},
        "items": [
            {"id": "abc123", "type": "action", "name": "Gate", "tap": {"action": "script.gate"}, "pin": {"mode": "check"}},
            {"id": "abc124", "type": "info", "name": "Bad", "state": "{{ 1 | no_such_filter }}"},
        ],
    }


async def test_failed_menu_stays_and_a_repair_keeps_the_pin(hass: HomeAssistant, hass_storage: dict[str, Any]) -> None:
    stored_bad(hass_storage, bad_menu())
    runtime = await setup_entry(hass)
    store = runtime.menu_store
    # The watch gets the empty menu. The page gets the stored menu.
    assert store.menu == EMPTY_MENU and store.rev == menu_rev(EMPTY_MENU)
    assert [e["code"] for e in store.load_errors] == ["template_syntax"]
    assert store.repair_menu == bad_menu() == store.page_menu
    assert store.slow == frozenset({"{{ 'slow' }}"})

    # The repair: the same items, the template corrected. The PIN hash stays.
    good = bad_menu()
    good["items"][1]["state"] = "{{ 1 }}"
    result = await runtime.async_save_menu(good, store.rev, None, replace_failed=True)
    assert result["ok"], result
    assert store.load_errors == [] and store.repair_menu is None and store.page_menu == good
    assert runtime.pins.is_set("abc123")
    assert hass_storage["ha_menu.menu"]["data"]["menu"] == good


async def test_a_save_does_not_replace_a_failed_menu_silently(hass: HomeAssistant, hass_storage: dict[str, Any]) -> None:
    """A save that does not say replace_failed (an old page) changes nothing: not the file, not the PINs."""
    stored_bad(hass_storage, bad_menu())
    runtime = await setup_entry(hass)
    with pytest.raises(FailedMenuError):
        await runtime.async_save_menu(copy.deepcopy(EMPTY_MENU), runtime.menu_store.rev, None)
    assert hass_storage["ha_menu.menu"]["data"]["menu"] == bad_menu()
    assert runtime.pins.is_set("abc123")
    assert runtime.menu_store.load_errors


@pytest.mark.parametrize(
    "menu",
    [
        "nonsense",
        None,
        [],
        {"version": 1, "items": "x"},
        {"version": 1, "items": [None]},
        {"version": 1, "items": [{"id": "abc123", "type": "info"}, {"id": "abc123", "type": "info", "name": "B"}]},
        {"version": 1, "items": [{"type": "info", "name": "No id"}]},
        {"version": 1, "items": [{"id": "abc123", "name": "No type"}]},
        {"version": 2, "items": []},
        {"version": 1, "items": [{"id": "abc123", "type": "toggle", "name": "A", "entity": "light.a", "states": []}]},
    ],
)
async def test_a_menu_with_a_wrong_shape_goes_only_into_the_export(
    hass: HomeAssistant, hass_storage: dict[str, Any], menu: Any
) -> None:
    """The editor cannot draw or correct it, so the page gets no draft. The export file has it."""
    stored_bad(hass_storage, copy.deepcopy(menu))
    runtime = await setup_entry(hass)
    store = runtime.menu_store
    assert store.menu == EMPTY_MENU and store.load_errors
    assert store.repair_menu is None and store.page_menu == menu


async def test_icon_changes_of_a_failed_menu_show(hass: HomeAssistant, hass_storage: dict[str, Any]) -> None:
    menu = bad_menu()
    menu["items"][0]["icon"] = "mdi:no-such-icon"
    stored_bad(hass_storage, menu)
    store = (await setup_entry(hass)).menu_store
    assert store.repair_menu is not None and store.repair_menu["items"][0]["icon"] == ""
    assert [(w["path"], w["code"]) for w in store.load_warnings] == [("items[0].icon", "icon_unknown")]


async def test_an_unknown_type_or_field_can_be_repaired(hass: HomeAssistant, hass_storage: dict[str, Any]) -> None:
    """A menu of a newer version, after a rollback: the page can open it."""
    menu = bad_menu()
    menu["items"][1] = {"id": "abc124", "type": "thing", "name": "New type"}
    menu["items"][0]["new_field"] = 1
    stored_bad(hass_storage, menu)
    runtime = await setup_entry(hass)
    assert [e["code"] for e in runtime.menu_store.load_errors] == ["not_allowed_here", "bad_value"]
    assert runtime.menu_store.repair_menu == menu
