"""The button "Make a watch token" (DESIGN.md 9.3, critique I7 and N14).

The calls are the HA auth calls of DESIGN.md 9.3, in the same order. The
integration does not store or log the token.
"""

from __future__ import annotations

from datetime import timedelta
from typing import TYPE_CHECKING, Any

from homeassistant.auth.const import GROUP_ID_USER
from homeassistant.auth.models import TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN
from homeassistant.core import HomeAssistant

from .const import CONF_ALLOWED_USERS, CONF_WATCH_USER_ID, NAME

if TYPE_CHECKING:
    from .runtime import HaMenuRuntime

CLIENT_NAME = NAME  # "HA Menu"
TOKEN_LIFE = timedelta(days=3650)


class TokenError(Exception):
    """The token cannot be made (ha_menu/token/create gives `failed`)."""


async def async_create_watch_token(hass: HomeAssistant, runtime: HaMenuRuntime, name: str = "Watch") -> dict[str, Any]:
    """Make (or replace) the long-lived token of the watch user.

    Returns {token, user_id, user_name, created_user}.
    """
    # 1. HA must have an owner, else the new user would become the owner.
    if await hass.auth.async_get_owner() is None:
        raise TokenError("Finish the HA onboarding first")

    # 2. The user of entry.data, else a new normal user. No look-up by name.
    entry = runtime.entry
    user = None
    user_id = entry.data.get(CONF_WATCH_USER_ID)
    if isinstance(user_id, str):
        user = await hass.auth.async_get_user(user_id)
    created = False
    if user is None or not user.is_active or user.system_generated:
        user = await hass.auth.async_create_user(name, group_ids=[GROUP_ID_USER], local_only=False)
        created = True
        hass.config_entries.async_update_entry(entry, data={**entry.data, CONF_WATCH_USER_ID: user.id})

    # 3. Remove the old token of HA Menu: a second one with the same
    # client_name raises ValueError.
    for old in list(user.refresh_tokens.values()):
        if old.token_type == TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN and old.client_name == CLIENT_NAME:
            hass.auth.async_remove_refresh_token(old)

    # 4. and 5. The new long-lived token.
    refresh = await hass.auth.async_create_refresh_token(
        user,
        client_name=CLIENT_NAME,
        token_type=TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN,
        access_token_expiration=TOKEN_LIFE,
    )
    token = hass.auth.async_create_access_token(refresh)

    # 6. The user gets phone access.
    allowed = list(runtime.options.get(CONF_ALLOWED_USERS) or [])
    if user.id not in allowed:
        allowed.append(user.id)
        hass.config_entries.async_update_entry(entry, options={**entry.options, CONF_ALLOWED_USERS: allowed})

    # 7.
    return {"token": token, "user_id": user.id, "user_name": user.name or "", "created_user": created}
