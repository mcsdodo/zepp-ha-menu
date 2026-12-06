"""Setup and unload (DESIGN.md 4.1, 11.1, 15.2)."""

from __future__ import annotations

import re

from datetime import timedelta
from typing import Any
from unittest.mock import patch

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry, async_fire_time_changed

from custom_components.ha_menu import http_api
from custom_components.ha_menu.const import DATA_ENTRY, DATA_REGISTERED, DOMAIN
from custom_components.ha_menu.runtime import get_runtime

from .conftest import save_menu


async def test_setup_and_unload(hass: HomeAssistant, entry: MockConfigEntry, phone: Any) -> None:
    assert entry.state is ConfigEntryState.LOADED
    assert hass.data[DOMAIN][DATA_REGISTERED] is True
    assert get_runtime(hass) is entry.runtime_data
    assert (await phone.get("/api/ha_menu/info")).status == 200

    assert await hass.config_entries.async_unload(entry.entry_id)
    assert entry.state is ConfigEntryState.NOT_LOADED
    assert hass.data[DOMAIN][DATA_ENTRY] is None
    for path in ("info", "menu", "states", "history"):
        resp = await phone.get(f"/api/ha_menu/{path}")
        assert resp.status == 404
        assert (await resp.json())["code"] == "not_installed"
    resp = await phone.post("/api/ha_menu/call", json={})
    assert resp.status == 404


async def test_views_registered_once(
    hass: HomeAssistant, entry: MockConfigEntry, phone: Any, example_menu: dict[str, Any]
) -> None:
    with patch.object(http_api, "async_register_views", wraps=http_api.async_register_views) as reg:
        assert await hass.config_entries.async_unload(entry.entry_id)
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        assert reg.call_count == 0
    # The views answer with the data of the new runtime.
    runtime = get_runtime(hass)
    assert runtime is not None and runtime is entry.runtime_data
    menu = dict(example_menu, title="Again")
    await save_menu(runtime, menu)
    body = await (await phone.get("/api/ha_menu/menu")).json()
    assert body["title"] == "Again"
    assert body["rev"] == runtime.menu_store.rev
    # One route for each view path: no second resource behind the first.
    paths = [r.canonical for r in hass.http.app.router.resources() if r.canonical.startswith("/api/ha_menu/")]
    assert sorted(paths) == sorted(v.url for v in http_api.VIEWS)


async def test_setup_failure_leaves_no_runtime(hass: HomeAssistant, states: None) -> None:
    config_entry = MockConfigEntry(domain=DOMAIN, data={}, options={})
    config_entry.add_to_hass(hass)
    with patch("custom_components.ha_menu.runtime.HaMenuRuntime.async_load", side_effect=OSError("disk")):
        assert not await hass.config_entries.async_setup(config_entry.entry_id)
    assert hass.data[DOMAIN][DATA_ENTRY] is None


async def test_options_default_when_entry_has_none(hass: HomeAssistant, states: None) -> None:
    config_entry = MockConfigEntry(domain=DOMAIN, data={}, options={})
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    runtime = get_runtime(hass)
    assert runtime is not None
    assert runtime.options == {"allowed_users": [], "hold_s": 10, "toggle_wait_s": 2, "template_limit_s": 1}


async def test_503_while_the_stores_load(
    hass: HomeAssistant, states: None, hass_client: Any, hass_admin_user: Any
) -> None:
    """The views exist before the load: a request in the load gets 503, not 404."""
    import asyncio

    from custom_components.ha_menu.store import MenuStore

    gate = asyncio.Event()
    real_load = MenuStore.async_load

    async def slow_load(self: MenuStore) -> None:
        await gate.wait()
        await real_load(self)

    config_entry = MockConfigEntry(domain=DOMAIN, data={}, options={"allowed_users": [hass_admin_user.id]})
    config_entry.add_to_hass(hass)
    from homeassistant.setup import async_setup_component

    assert await async_setup_component(hass, "http", {})
    client = await hass_client()
    with patch.object(MenuStore, "async_load", slow_load):
        setup = hass.async_create_task(hass.config_entries.async_setup(config_entry.entry_id))
        await asyncio.sleep(0.05)
        resp = await client.get("/api/ha_menu/info")
        assert resp.status == 503
        assert (await resp.json())["code"] == "not_ready"
        gate.set()
        assert await setup
    assert (await client.get("/api/ha_menu/info")).status == 200


async def test_manifest_version_is_the_integration_version() -> None:
    import json
    from pathlib import Path

    from custom_components.ha_menu.const import INTEGRATION_VERSION

    manifest = json.loads((Path(__file__).parent.parent / "custom_components/ha_menu/manifest.json").read_text())
    assert manifest["version"] == INTEGRATION_VERSION
    assert manifest["integration_type"] == "service"
    assert manifest["single_config_entry"] is True and manifest["config_flow"] is True
    assert manifest["dependencies"] == ["http", "frontend", "panel_custom", "websocket_api"]
    assert manifest["after_dependencies"] == ["recorder"]
    # The key order of hassfest: domain, name, then alphabetical order.
    keys = list(manifest)
    assert keys[:2] == ["domain", "name"] and keys[2:] == sorted(keys[2:])


async def test_unload_writes_the_watches(
    hass: HomeAssistant, entry: MockConfigEntry, hass_storage: dict[str, Any]
) -> None:
    from custom_components.ha_menu.watches import Headers

    runtime = get_runtime(hass)
    runtime.watches.async_record("u1", Headers(api=1, app="1.0.0", device_source=1, watch="0badc0de"), view="info")
    assert "ha_menu.watches" not in hass_storage
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert "u1:0badc0de" in hass_storage["ha_menu.watches"]["data"]["watches"]


# ---------------------------------------------------------------- step 2: panel, static path, commands


async def test_panel_registered_and_removed(hass: HomeAssistant, entry: MockConfigEntry) -> None:
    from homeassistant.components.frontend import DATA_PANELS

    from custom_components.ha_menu import panel

    registered = hass.data[DATA_PANELS]["ha-menu"]
    assert registered.require_admin is True
    assert registered.sidebar_title == "HA Menu" and registered.sidebar_icon == "mdi:watch"
    assert registered.config_panel_domain == DOMAIN
    custom = registered.config["_panel_custom"]
    assert custom["name"] == "ha-menu-panel"
    assert custom["module_url"] == f"/ha_menu_static/1.0.0-{panel.FRONTEND_HASH}/ha-menu-panel.js" == panel.MODULE_URL

    assert await hass.config_entries.async_unload(entry.entry_id)
    assert "ha-menu" not in hass.data[DATA_PANELS]
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    assert "ha-menu" in hass.data[DATA_PANELS]


async def test_static_path_and_its_guard(hass: HomeAssistant, entry: MockConfigEntry, hass_client: Any) -> None:
    from custom_components.ha_menu import panel

    client = await hass_client()
    resp = await client.get(f"{panel.STATIC_URL}/icons.json")
    assert resp.status == 200
    assert "Cache-Control" not in resp.headers  # cache_headers=False
    # A second registration adds no second resource behind the first.
    def count() -> int:
        return sum(r.canonical == panel.STATIC_URL for r in hass.http.app.router.resources())

    before = count()
    await panel.async_register_static_path(hass)
    assert count() == before
    with patch.object(hass.http, "async_register_static_paths", side_effect=RuntimeError("frozen")):
        with patch.object(panel, "STATIC_URL", "/ha_menu_static/test-guard"):
            await panel.async_register_static_path(hass)  # the RuntimeError guard
    assert (await client.get(f"{panel.STATIC_URL}/icons.json")).status == 200


async def test_static_path_with_no_frontend_folder(hass: HomeAssistant, entry: MockConfigEntry, tmp_path: Any) -> None:
    """The panel builder may not have written its files yet: no failure."""
    from custom_components.ha_menu import panel

    with (
        patch.object(panel, "FRONTEND_DIR", tmp_path / "missing"),
        patch.object(panel, "STATIC_URL", "/ha_menu_static/test-missing"),
    ):
        await panel.async_register_static_path(hass)
        await panel.async_register_panel(hass)


async def test_commands_registered_once(hass: HomeAssistant, entry: MockConfigEntry, hass_ws_client: Any) -> None:
    from custom_components.ha_menu import panel, websocket_api

    with (
        patch.object(websocket_api, "async_register_commands") as commands,
        patch.object(panel, "async_register_static_path") as static,
    ):
        assert await hass.config_entries.async_unload(entry.entry_id)
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
    commands.assert_not_called()
    static.assert_not_called()
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "ha_menu/info"})
    msg = await ws.receive_json()
    assert msg["success"] and msg["result"]["entry_id"] == entry.entry_id


async def test_failed_setup_removes_the_panel(hass: HomeAssistant, states: None) -> None:
    from homeassistant.components.frontend import DATA_PANELS

    from custom_components.ha_menu import panel

    config_entry = MockConfigEntry(domain=DOMAIN, data={}, options={})
    config_entry.add_to_hass(hass)
    with patch.object(panel.panel_custom, "async_register_panel", side_effect=ValueError("x")):
        assert not await hass.config_entries.async_setup(config_entry.entry_id)
    assert "ha-menu" not in hass.data.get(DATA_PANELS, {})
    assert hass.data[DOMAIN][DATA_ENTRY] is None


async def test_remove_entry_removes_the_token_and_the_stores(
    hass: HomeAssistant,
    entry: MockConfigEntry,
    hass_owner_user: Any,
    hass_ws_client: Any,
    hass_storage: dict[str, Any],
) -> None:
    """Remove the entry: the token of HA Menu stops, the 3 stores go (DESIGN.md 9.4)."""
    from homeassistant.auth.models import TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN

    from custom_components.ha_menu.const import CONF_WATCH_USER_ID

    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "ha_menu/token/create"})
    msg = await ws.receive_json()
    assert msg["success"], msg
    token = msg["result"]["token"]
    user = await hass.auth.async_get_user(msg["result"]["user_id"])
    assert user is not None and entry.data[CONF_WATCH_USER_ID] == user.id
    other = await hass.auth.async_create_refresh_token(
        user, client_name="Other app", token_type=TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN
    )
    other_token = hass.auth.async_create_access_token(other)
    await get_runtime(hass).pins.async_set("lit001", "1234")
    get_runtime(hass).watches.async_record("u1", http_api.parse_headers({}), view="info")
    await hass.async_block_till_done()
    for key in ("ha_menu.menu", "ha_menu.secrets"):
        assert key in hass_storage

    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert hass.auth.async_validate_access_token(token) is None
    assert hass.auth.async_validate_access_token(other_token) is not None
    assert await hass.auth.async_get_user(user.id) is not None  # the user stays
    for key in ("ha_menu.menu", "ha_menu.secrets", "ha_menu.watches"):
        assert key not in hass_storage
    # No delayed write brings a store back.
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=120))
    await hass.async_block_till_done()
    for key in ("ha_menu.menu", "ha_menu.secrets", "ha_menu.watches"):
        assert key not in hass_storage


async def test_remove_entry_with_no_watch_user(
    hass: HomeAssistant, entry: MockConfigEntry, hass_storage: dict[str, Any]
) -> None:
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert "ha_menu.menu" not in hass_storage


async def test_remove_entry_goes_on_after_a_store_error(
    hass: HomeAssistant,
    entry: MockConfigEntry,
    hass_storage: dict[str, Any],
    caplog: Any,
) -> None:
    """An error on the menu store must not keep the PIN hashes."""
    from homeassistant.helpers.storage import Store

    await get_runtime(hass).pins.async_set("lit001", "1234")
    remove = Store.async_remove

    async def failing_remove(self: Store) -> None:
        if self.key == "ha_menu.menu":
            raise OSError("disk error")
        await remove(self)

    with patch.object(Store, "async_remove", failing_remove):
        assert await hass.config_entries.async_remove(entry.entry_id)
        await hass.async_block_till_done()
    assert "ha_menu.secrets" not in hass_storage and "ha_menu.watches" not in hass_storage
    assert "ha_menu.menu" in hass_storage
    assert "cannot remove the store ha_menu.menu" in caplog.text


async def test_remove_entry_with_a_save_in_flight(
    hass: HomeAssistant, entry: MockConfigEntry, hass_ws_client: Any, hass_storage: dict[str, Any]
) -> None:
    """A menu save that waits on the template time check writes no store after the removal."""
    import asyncio

    from custom_components.ha_menu import runtime as runtime_module

    runtime = get_runtime(hass)
    gate = asyncio.Event()
    validate = runtime_module.async_validate

    async def slow_validate(*args: Any, **kwargs: Any) -> Any:
        await gate.wait()
        return await validate(*args, **kwargs)

    ws = await hass_ws_client(hass)
    with patch.object(runtime_module, "async_validate", slow_validate):
        await ws.send_json_auto_id(
            {"type": "ha_menu/menu/save", "menu": runtime.menu_store.menu, "base_rev": runtime.menu_store.rev}
        )
        await asyncio.sleep(0.05)
        assert await hass.config_entries.async_remove(entry.entry_id)
        await hass.async_block_till_done()
        assert "ha_menu.menu" not in hass_storage
        gate.set()
        msg = await ws.receive_json()
    assert msg["success"] is False and msg["error"]["message"] == "not_installed"
    await hass.async_block_till_done()
    assert "ha_menu.menu" not in hass_storage


def test_frontend_hash_changes_with_the_files(tmp_path: Any) -> None:
    """A deploy that changes a panel file gives a new static URL (DESIGN.md 11.1)."""
    from custom_components.ha_menu import panel

    assert re.fullmatch(r"[0-9a-f]{8}", panel.FRONTEND_HASH)
    assert panel.STATIC_URL == f"/ha_menu_static/1.0.0-{panel.FRONTEND_HASH}"
    (tmp_path / "tabs").mkdir()
    (tmp_path / "a.js").write_text("a")
    (tmp_path / "tabs" / "b.js").write_text("b")
    first = panel.frontend_hash(tmp_path)
    assert panel.frontend_hash(tmp_path) == first
    (tmp_path / "tabs" / "b.js").write_text("b2")
    assert panel.frontend_hash(tmp_path) != first
    assert panel.frontend_hash(tmp_path / "missing") == "00000000"
