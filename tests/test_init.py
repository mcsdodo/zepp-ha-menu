"""Setup and unload (DESIGN.md 4.1, 15.2). The panel parts come with step 2."""

from __future__ import annotations

from typing import Any
from unittest.mock import patch

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry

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


async def test_unload_writes_the_watches(
    hass: HomeAssistant, entry: MockConfigEntry, hass_storage: dict[str, Any]
) -> None:
    from custom_components.ha_menu.watches import Headers

    runtime = get_runtime(hass)
    runtime.watches.async_record("u1", Headers(api=1, app="1.0.0", device_source=1, watch="0badc0de"), view="info")
    assert "ha_menu.watches" not in hass_storage
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert "u1:0badc0de" in hass_storage["ha_menu.watches"]["data"]["watches"]
