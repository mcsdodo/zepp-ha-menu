"""The button "Make a watch token" (DESIGN.md 9.3)."""

from __future__ import annotations

from typing import Any

import pytest

from homeassistant.auth.const import GROUP_ID_USER
from homeassistant.auth.models import TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN
from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry

from custom_components.ha_menu.const import CONF_WATCH_USER_ID
from custom_components.ha_menu.runtime import HaMenuRuntime


@pytest.fixture
async def ws(hass: HomeAssistant, hass_ws_client: Any, entry: MockConfigEntry) -> Any:
    return await hass_ws_client(hass)


async def create(ws: Any, **params: Any) -> dict[str, Any]:
    await ws.send_json_auto_id({"type": "ha_menu/token/create", **params})
    return await ws.receive_json()


async def test_no_owner_is_an_error(hass: HomeAssistant, ws: Any) -> None:
    assert await hass.auth.async_get_owner() is None
    users_before = len(await hass.auth.async_get_users())
    msg = await create(ws)
    assert msg["error"] == {"code": "failed", "message": "Finish the HA onboarding first"}
    assert len(await hass.auth.async_get_users()) == users_before  # no user made


async def test_create_and_replace(
    hass: HomeAssistant,
    ws: Any,
    hass_owner_user: Any,
    entry: MockConfigEntry,
    runtime: HaMenuRuntime,
    hass_client: Any,
) -> None:
    users_before = len(await hass.auth.async_get_users())
    msg = await create(ws)
    assert msg["success"], msg
    res = msg["result"]
    assert set(res) == {"token", "user_id", "user_name", "created_user"}
    assert res["created_user"] is True and res["user_name"] == "Watch"
    user = await hass.auth.async_get_user(res["user_id"])
    assert user is not None
    assert not user.is_admin and not user.is_owner and not user.system_generated
    assert [g.id for g in user.groups] == [GROUP_ID_USER]
    assert user.local_only is False and user.is_active
    assert user.credentials == []  # nobody can log in as this user
    assert entry.data[CONF_WATCH_USER_ID] == user.id
    assert user.id in entry.options["allowed_users"]
    assert len(await hass.auth.async_get_users()) == users_before + 1
    tokens = [t for t in user.refresh_tokens.values() if t.token_type == TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN]
    assert [t.client_name for t in tokens] == ["HA Menu"]

    old = await hass_client(res["token"])
    resp = await old.get("/api/ha_menu/info")
    assert resp.status == 200
    body = await resp.json()
    assert body["allowed"] is True and body["user"] == "Watch"

    # A second press: the same user, a new token; the old one stops at once.
    msg = await create(ws, name="Other name")
    res2 = msg["result"]
    assert res2["created_user"] is False and res2["user_id"] == user.id and res2["user_name"] == "Watch"
    assert res2["token"] != res["token"]
    assert len(await hass.auth.async_get_users()) == users_before + 1
    tokens = [t for t in user.refresh_tokens.values() if t.token_type == TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN]
    assert len(tokens) == 1
    assert (await (await hass_client(res["token"])).get("/api/ha_menu/info")).status == 401
    assert (await (await hass_client(res2["token"])).get("/api/ha_menu/info")).status == 200
    assert entry.options["allowed_users"].count(user.id) == 1


async def test_a_deactivated_user_is_replaced(
    hass: HomeAssistant, ws: Any, hass_owner_user: Any, entry: MockConfigEntry
) -> None:
    first = (await create(ws))["result"]
    user = await hass.auth.async_get_user(first["user_id"])
    await hass.auth.async_deactivate_user(user)
    second = (await create(ws))["result"]
    assert second["created_user"] is True and second["user_id"] != first["user_id"]
    assert entry.data[CONF_WATCH_USER_ID] == second["user_id"]
