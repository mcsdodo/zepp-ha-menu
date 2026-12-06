"""Config flow (one entry) and options flow (DESIGN.md 9.2, 15.1).

The options flow is a plain OptionsFlow, not OptionsFlowWithReload, and the
entry has no update listener: the code reads the options at each request.
"""

from __future__ import annotations

from typing import Any

import probatio as vol

from homeassistant.config_entries import ConfigEntry, ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.core import callback
from homeassistant.helpers.selector import (
    NumberSelector,
    NumberSelectorConfig,
    NumberSelectorMode,
    SelectOptionDict,
    SelectSelector,
    SelectSelectorConfig,
)

from .const import (
    CONF_ALLOWED_USERS,
    CONF_HOLD_S,
    CONF_TEMPLATE_LIMIT_S,
    CONF_TOGGLE_WAIT_S,
    DEFAULT_OPTIONS,
    DOMAIN,
    NAME,
    OPTION_RANGES,
)


class HaMenuConfigFlow(ConfigFlow, domain=DOMAIN):
    """Add HA Menu: one step with a text, no fields."""

    VERSION = 1
    MINOR_VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if user_input is None:
            return self.async_show_form(step_id="user", data_schema=vol.Schema({}))
        return self.async_create_entry(title=NAME, data={}, options=dict(DEFAULT_OPTIONS))

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        return HaMenuOptionsFlow()


def _number(key: str, step: float, unit: str) -> NumberSelector:
    low, high = OPTION_RANGES[key]
    return NumberSelector(
        NumberSelectorConfig(min=low, max=high, step=step, unit_of_measurement=unit, mode=NumberSelectorMode.BOX)
    )


class HaMenuOptionsFlow(OptionsFlow):
    """Allowed users, hold, toggle wait, template limit."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        users = [
            u
            for u in await self.hass.auth.async_get_users()
            if not u.system_generated and u.is_active
        ]
        options = [SelectOptionDict(value=u.id, label=u.name or u.id) for u in users]
        current = {**DEFAULT_OPTIONS, **self.config_entry.options}
        if user_input is not None:
            known = {u.id for u in users}
            data = {**current, **user_input}
            data[CONF_ALLOWED_USERS] = [u for u in user_input.get(CONF_ALLOWED_USERS, []) if u in known]
            data[CONF_HOLD_S] = int(data[CONF_HOLD_S])
            data[CONF_TOGGLE_WAIT_S] = float(data[CONF_TOGGLE_WAIT_S])
            data[CONF_TEMPLATE_LIMIT_S] = float(data[CONF_TEMPLATE_LIMIT_S])
            return self.async_create_entry(title="", data=data)
        schema = vol.Schema(
            {
                vol.Optional(CONF_ALLOWED_USERS): SelectSelector(
                    SelectSelectorConfig(options=options, multiple=True)
                ),
                vol.Required(CONF_HOLD_S): _number(CONF_HOLD_S, 1, "s"),
                vol.Required(CONF_TOGGLE_WAIT_S): _number(CONF_TOGGLE_WAIT_S, 0.5, "s"),
                vol.Required(CONF_TEMPLATE_LIMIT_S): _number(CONF_TEMPLATE_LIMIT_S, 0.1, "s"),
            }
        )
        # Suggest only users that the select offers. The HA form sends the
        # suggested values back, and the select refuses an id that is not an
        # option (an inactive or deleted user), before this step runs.
        known = {u.id for u in users}
        suggested = {
            **current,
            CONF_ALLOWED_USERS: [u for u in current.get(CONF_ALLOWED_USERS) or [] if u in known],
        }
        return self.async_show_form(
            step_id="init", data_schema=self.add_suggested_values_to_schema(schema, suggested)
        )
