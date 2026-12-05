"""HA Menu: the watch menu inside Home Assistant (DESIGN.md).

Setup order of an entry:
1. hass.data[DOMAIN]["entry"] gets the runtime at once, so a view answers
   503 not_ready while the stores load.
2. Once per HA run (guard flag hass.data[DOMAIN]["registered"]): the phone
   views. aiohttp cannot remove a route, so an unload does not remove them:
   with no loaded entry each view answers 404 not_installed (DESIGN.md 4.1).
3. The stores load (menu, secrets, Watches records).

Hooks for step 2 (websocket commands, static path, panel): see
_async_register_once() and the panel lines in setup and unload.
"""

from __future__ import annotations

import logging

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from . import http_api, icons
from .const import DATA_ENTRY, DATA_REGISTERED, DOMAIN
from .runtime import HaMenuRuntime

_LOGGER = logging.getLogger(__name__)

type HaMenuConfigEntry = ConfigEntry[HaMenuRuntime]


def _async_register_once(hass: HomeAssistant) -> None:
    """Register what lives for the whole HA run: once, with the guard flag.

    Step 2 adds here: the websocket commands of DESIGN.md 5 and the static
    path of the panel files (DESIGN.md 11.1).
    """
    data = hass.data[DOMAIN]
    if data[DATA_REGISTERED]:
        return
    http_api.async_register_views(hass)
    data[DATA_REGISTERED] = True


async def async_setup_entry(hass: HomeAssistant, entry: HaMenuConfigEntry) -> bool:
    """Set up HA Menu from its config entry."""
    data = hass.data.setdefault(DOMAIN, {DATA_REGISTERED: False, DATA_ENTRY: None})
    await icons.async_load_names(hass)
    runtime = HaMenuRuntime(hass, entry)
    data[DATA_ENTRY] = runtime
    # Register before the load, so a request in the load gets 503, not 404.
    _async_register_once(hass)
    try:
        await runtime.async_load()
    except Exception:
        data[DATA_ENTRY] = None
        raise
    # Step 2: register the panel here (DESIGN.md 11.1).
    entry.runtime_data = runtime
    return True


async def async_unload_entry(hass: HomeAssistant, entry: HaMenuConfigEntry) -> bool:
    """Unload: the views stay and answer 404 not_installed."""
    # Step 2: remove the panel here (frontend.async_remove_panel).
    data = hass.data.get(DOMAIN)
    if data is not None and data.get(DATA_ENTRY) is entry.runtime_data:
        data[DATA_ENTRY] = None
    await entry.runtime_data.async_unload()
    return True
