"""Config flow and options flow (DESIGN.md 9.2, 15.1)."""

from __future__ import annotations

from typing import Any

from homeassistant import config_entries
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from pytest_homeassistant.common import MockConfigEntry, MockUser

from custom_components.ha_menu.const import DOMAIN
from custom_components.ha_menu.runtime import get_runtime


async def test_user_step_creates_one_entry(hass: HomeAssistant) -> None:
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    assert result["type"] is FlowResultType.FORM
    assert result["step_id"] == "user"
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {})
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["title"] == "HA Menu"
    assert result["data"] == {}
    assert result["options"] == {"allowed_users": [], "hold_s": 10, "toggle_wait_s": 2, "template_limit_s": 1}
    await hass.async_block_till_done()
    assert get_runtime(hass) is not None

    second = await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    assert second["type"] is FlowResultType.ABORT
    assert second["reason"] == "single_instance_allowed"


async def test_options_flow(
    hass: HomeAssistant, entry: MockConfigEntry, phone_user: MockUser, hass_admin_user: MockUser
) -> None:
    inactive = MockUser(name="Old", is_active=False).add_to_hass(hass)
    runtime = get_runtime(hass)
    result = await hass.config_entries.options.async_init(entry.entry_id)
    assert result["type"] is FlowResultType.FORM
    assert result["step_id"] == "init"
    schema = result["data_schema"].schema
    keys = {str(k): k for k in schema}
    assert set(keys) == {"allowed_users", "hold_s", "toggle_wait_s", "template_limit_s"}
    selector = schema[keys["allowed_users"]]
    values = {o["value"] for o in selector.config["options"]}
    assert phone_user.id in values and hass_admin_user.id in values and inactive.id not in values
    assert selector.config["multiple"] is True

    result = await hass.config_entries.options.async_configure(
        result["flow_id"],
        {"allowed_users": [hass_admin_user.id], "hold_s": 20, "toggle_wait_s": 1.5, "template_limit_s": 0.5},
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()
    assert entry.options == {
        "allowed_users": [hass_admin_user.id], "hold_s": 20, "toggle_wait_s": 1.5, "template_limit_s": 0.5,
    }
    # No reload: the same runtime reads the new options.
    assert get_runtime(hass) is runtime
    assert runtime.options["hold_s"] == 20


async def test_options_write_does_not_reload(hass: HomeAssistant, entry: MockConfigEntry, phone: Any) -> None:
    runtime = get_runtime(hass)
    hass.config_entries.async_update_entry(entry, options={**entry.options, "hold_s": 30})
    await hass.async_block_till_done()
    assert get_runtime(hass) is runtime
    body = await (await phone.get("/api/ha_menu/menu")).json()
    assert body["opts"] == {"hold_ms": 30000}


async def test_options_flow_with_stale_allowed_users(
    hass: HomeAssistant, entry: MockConfigEntry, phone_user: MockUser
) -> None:
    """An inactive or deleted user in allowed_users does not block the form.

    The HA form sends the suggested values back. The suggested list holds only
    users that the select offers, so the save passes, and the stale ids go.
    """
    inactive = MockUser(name="Old", is_active=False).add_to_hass(hass)
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, "allowed_users": [phone_user.id, inactive.id, "deleted0user0id"]}
    )
    result = await hass.config_entries.options.async_init(entry.entry_id)
    assert result["type"] is FlowResultType.FORM
    schema = result["data_schema"].schema
    form: dict[str, Any] = {}
    for key in schema:
        suggested = (key.description or {}).get("suggested_value")
        if suggested is not None:
            form[str(key)] = suggested
    assert form["allowed_users"] == [phone_user.id]

    result = await hass.config_entries.options.async_configure(result["flow_id"], form)
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()
    assert entry.options["allowed_users"] == [phone_user.id]
