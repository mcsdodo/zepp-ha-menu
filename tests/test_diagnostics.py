"""Diagnostics (DESIGN.md 13): the content, and no private data in it."""

from __future__ import annotations

import json
from typing import Any

from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry
from pytest_homeassistant.components.diagnostics import get_diagnostics_for_config_entry

from custom_components.ha_menu.const import INTEGRATION_VERSION
from custom_components.ha_menu.runtime import HaMenuRuntime
from custom_components.ha_menu.schema import template_fields, walk

HEADERS = {"X-HA-Menu-Api": "1", "X-HA-Menu-App": "1.0.0", "X-HA-Menu-Device": "10551552", "X-HA-Menu-Watch": "9f03a1c2"}


async def test_content_and_redaction(
    hass: HomeAssistant,
    hass_client: Any,
    hass_ws_client: Any,
    entry: MockConfigEntry,
    runtime: HaMenuRuntime,
    phone: Any,
    phone_token: str,
    phone_user: Any,
    example_menu: dict[str, Any],
) -> None:
    await runtime.pins.async_set("a9l1gg", "1234")  # PIN data that must not show
    assert (await phone.get("/api/ha_menu/menu", headers=HEADERS)).status == 200
    resp = await phone.post(
        "/api/ha_menu/call", headers=HEADERS, json={"id": "q8w2cc", "arev": "00000000", "request_id": "abcdefgh1"}
    )
    assert resp.status == 409

    data = await get_diagnostics_for_config_entry(hass, hass_client, entry)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "ha_menu/diagnostics"})
    msg = await ws.receive_json()
    assert msg["result"] == data  # the same JSON

    assert data["versions"]["integration"] == INTEGRATION_VERSION and data["versions"]["api"] == 1
    assert data["versions"]["home_assistant"]
    assert data["options"] == {
        "hold_s": 10, "toggle_wait_s": 2, "template_limit_s": 1, "allowed_users": 1, "allowed_admin": False,
    }
    menu = data["menu"]
    assert menu["items_by_type"] == {
        "action": 3, "toggle": 4, "info": 1, "group": 1, "cover": 1, "level": 2, "select": 1, "app": 1,
    }
    assert menu["groups"] == 1 and menu["list_levels"] == 2 and menu["hidden"] == 1
    assert menu["pin_code"] == 1 and menu["pin_check"] == 0
    assert menu["chips"] == 2 and menu["tiles"] == 3
    assert menu["template_fields"] == sum(1 for _ in template_fields(example_menu))
    assert menu["rev"] == runtime.menu_store.rev and menu["load_errors"] == []
    assert set(data["render"]) >= {"k3f9aa", "m2x1bb"}
    assert set(data["render"]["k3f9aa"]) == {"type", "error_class", "max_ms"}
    assert data["pin"] == {"a9l1gg": {"mode": "code", "set": True, "locked": False}}
    assert data["calls"]["menu:ok"] == 1 and data["calls"]["call:stale_item"] == 1
    [watch] = data["watches"]
    assert watch["model"] == "T-Rex 3 Pro 48mm" and watch["rev_current"] is True
    assert watch["last_error"] == "stale_item" and watch["counts"] == {"calls": 1, "errors": 1}

    text = json.dumps(data, ensure_ascii=False)
    secret_texts = [phone_token, phone_user.id, "Watch", "9f03a1c2", "127.0.0.1"]
    pins = runtime.secrets.data["pins"]["a9l1gg"]
    secret_texts += [pins["hash"], pins["salt"]]
    for item, *_ in walk(example_menu["items"]):
        secret_texts.append(item["name"])
        if item.get("entity"):
            secret_texts.append(item["entity"])
        if item.get("tap"):
            secret_texts.append(item["tap"]["action"])
    secret_texts += [t for _p, t in template_fields(example_menu) if t]
    for secret in secret_texts:
        assert secret not in text, secret


async def test_load_errors_are_codes_only(hass: HomeAssistant, entry: MockConfigEntry, runtime: HaMenuRuntime) -> None:
    from custom_components.ha_menu.diagnostics import async_build

    runtime.menu_store.load_errors = [{"path": "items[0].name", "code": "too_long", "message": "Kitchen secret"}]
    data = await async_build(hass, runtime)
    assert data["menu"]["load_errors"] == ["too_long"]
    assert "Kitchen secret" not in json.dumps(data)


async def test_entry_that_failed_setup(hass: HomeAssistant, hass_client: Any) -> None:
    """A download for an entry in setup_error gives the versions, not a 500."""
    from unittest.mock import patch

    from homeassistant.config_entries import ConfigEntryState
    from homeassistant.setup import async_setup_component

    from custom_components.ha_menu.const import DOMAIN

    assert await async_setup_component(hass, "diagnostics", {})
    entry = MockConfigEntry(domain=DOMAIN, title="HA Menu", data={}, options={})
    entry.add_to_hass(hass)
    with patch("custom_components.ha_menu.runtime.HaMenuRuntime.async_load", side_effect=OSError("disk")):
        assert not await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    assert entry.state is ConfigEntryState.SETUP_ERROR
    data = await get_diagnostics_for_config_entry(hass, hass_client, entry)
    assert data["loaded"] is False
    assert data["entry_state"] == "setup_error"
    assert set(data["versions"]) == {"integration", "api", "api_min", "home_assistant"}
