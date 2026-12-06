"""The panel registration (DESIGN.md 11.1).

The static path holds the version and a hash of the panel files, so a
deploy that changes a panel file gives each panel module (also the
relative imports) a new URL, also when the version stays. The files have
no Cache-Control header, so a browser or the HA app can keep an old file
for the same URL (seen on the phone). It is registered once per HA run,
with the guard flag of __init__.py. A second registration of a folder path
does not raise in HA 2026.11.2: it adds a second resource with the same
path (seen in a test). So async_register_static_path also looks for the
path in the router first, and it still catches RuntimeError (DESIGN.md
11.1). The panel itself is registered on each setup and removed on each
unload.
"""

from __future__ import annotations

import hashlib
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
FRONTEND_DIR = Path(__file__).parent / "frontend"


def frontend_hash(folder: Path) -> str:
    """8 hex characters of SHA-256 over the paths and bytes of the files in folder."""
    digest = hashlib.sha256()
    if folder.is_dir():
        for file in sorted(p for p in folder.rglob("*") if p.is_file() and "__pycache__" not in p.parts):
            digest.update(file.relative_to(folder).as_posix().encode())
            digest.update(b"\0")
            digest.update(file.read_bytes())
            digest.update(b"\0")
    else:
        return "00000000"
    return digest.hexdigest()[:8]


# Read once at import: HA imports a custom integration in an executor.
FRONTEND_HASH = frontend_hash(FRONTEND_DIR)
STATIC_URL = f"/ha_menu_static/{INTEGRATION_VERSION}-{FRONTEND_HASH}"
MODULE_URL = f"{STATIC_URL}/{PANEL_ELEMENT}.js"


async def async_register_static_path(hass: HomeAssistant) -> None:
    """Serve frontend/ at /ha_menu_static/<version>-<hash>. Call once per HA run."""
    if any(r.canonical == STATIC_URL for r in hass.http.app.router.resources()):
        _LOGGER.debug("The static path %s is already registered", STATIC_URL)
        return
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
