"""The panel registration (DESIGN.md 11.1).

The static path holds the version, so an update gives each panel module
(also the relative imports) a new URL. It is registered once per HA run;
a second registration of the same path raises RuntimeError in aiohttp
("method GET is already registered"), so that error is caught. The panel
itself is registered on each setup and removed on each unload.
"""

from __future__ import annotations

import logging
from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant

from .const import DOMAIN, INTEGRATION_VERSION

_LOGGER = logging.getLogger(__name__)

PANEL_URL_PATH = "ha-menu"
PANEL_ELEMENT = "ha-menu-panel"
PANEL_TITLE = "HA Menu"
PANEL_ICON = "mdi:watch"
STATIC_URL = f"/ha_menu_static/{INTEGRATION_VERSION}"
FRONTEND_DIR = Path(__file__).parent / "frontend"
MODULE_URL = f"{STATIC_URL}/{PANEL_ELEMENT}.js"


async def async_register_static_path(hass: HomeAssistant) -> None:
    """Serve frontend/ at /ha_menu_static/<version>. Call once per HA run."""
    try:
        await hass.http.async_register_static_paths(
            [StaticPathConfig(STATIC_URL, str(FRONTEND_DIR), cache_headers=False)]
        )
    except RuntimeError:
        _LOGGER.debug("The static path %s is already registered", STATIC_URL)


async def async_register_panel(hass: HomeAssistant) -> None:
    """Add the sidebar page "HA Menu" (admin only)."""
    # A panel that a failed unload left behind would raise "Overwriting panel".
    frontend.async_remove_panel(hass, PANEL_URL_PATH, warn_if_unknown=False)
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL_PATH,
        webcomponent_name=PANEL_ELEMENT,
        sidebar_title=PANEL_TITLE,
        sidebar_icon=PANEL_ICON,
        module_url=MODULE_URL,
        require_admin=True,
        config={},
        config_panel_domain=DOMAIN,
    )


def async_remove_panel(hass: HomeAssistant) -> None:
    """Remove the sidebar page (unload)."""
    frontend.async_remove_panel(hass, PANEL_URL_PATH, warn_if_unknown=False)
