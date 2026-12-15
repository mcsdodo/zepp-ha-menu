"""The 3 stores of DESIGN.md 6.1: the menu, the secrets and the Watches records."""

from __future__ import annotations

import asyncio
import copy
import logging
import secrets
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from . import clock
from .const import (
    EMPTY_MENU,
    STORE_MENU,
    STORE_MINOR_VERSION,
    STORE_SECRETS,
    STORE_VERSION,
    STORE_WATCHES,
)
from .schema import Issue, can_repair, drop_removed_fields, fix_icons, menu_rev, validate

_LOGGER = logging.getLogger(__name__)


class HaMenuStore(Store[dict[str, Any]]):
    """A Store with the migration hook of HA Menu (version 1, minor 2)."""

    async def _async_migrate_func(
        self, old_major_version: int, old_minor_version: int, old_data: dict[str, Any]
    ) -> dict[str, Any]:
        """Migrate stored data (DESIGN.md 6.1, 14.1).

        1.1 -> 1.2: the menu store drops the removed field emoji_marks of each
        item (the emoji rule is removed). The other stores do not change.
        """
        if old_major_version > STORE_VERSION:
            raise NotImplementedError(f"{self.key}: store version {old_major_version} is newer")
        if old_minor_version < 2 and self.key == STORE_MENU and isinstance(old_data, dict):
            menu = old_data.get("menu")
            if isinstance(menu, dict) and drop_removed_fields(menu):
                old_data["rev"] = menu_rev(menu)
        return old_data


def make_store(hass: HomeAssistant, key: str, private: bool = False) -> HaMenuStore:
    """Return one of the 3 stores."""
    return HaMenuStore(hass, STORE_VERSION, key, private=private, minor_version=STORE_MINOR_VERSION)


class ConflictError(Exception):
    """base_rev is not the current rev (ha_menu/menu/save gives `conflict`)."""


class FailedMenuError(Exception):
    """The stored menu failed on load, and the save does not say that it replaces it."""


class StoreClosedError(Exception):
    """The entry was unloaded while the save waited (ha_menu/menu/save gives `not_found`)."""


class MenuStore:
    """The stored menu: {"menu", "rev", "saved_at", "saved_by", "slow_templates"} (DESIGN.md 6.1)."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.store = make_store(hass, STORE_MENU)
        self.menu: dict[str, Any] = copy.deepcopy(EMPTY_MENU)
        self.rev: str = menu_rev(self.menu)
        self.saved_at: int | None = None
        self.saved_by: str | None = None
        # The template texts that failed the time check of the last save
        # (DESIGN.md 7.5). The renderer does not render them.
        self.slow: frozenset[str] = frozenset()
        self.load_errors: list[Issue] = []
        # With load_errors: the stored menu, with the icon changes of the load.
        # It can have any shape. The phone never gets it.
        self.failed_menu: Any = None
        # The icons that the load changed (fix_icons). The panel shows them
        # until the next save.
        self.load_warnings: list[Issue] = []
        # True after the unload: a save that was in flight writes nothing.
        self.closed = False
        # One save at a time: the write yields to the executor, and a second
        # save with the same base_rev must then get ConflictError.
        self._save_lock = asyncio.Lock()

    @property
    def page_menu(self) -> Any:
        """The menu of the export and the import diff: the stored one, also when it failed."""
        return self.failed_menu if self.load_errors else self.menu

    @property
    def repair_menu(self) -> dict[str, Any] | None:
        """The failed menu when the page can open it as a draft, else None (DESIGN.md 6.1)."""
        return self.failed_menu if self.load_errors and can_repair(self.load_errors) else None

    async def async_load(self) -> None:
        """Load and validate. A menu that fails: keep the file, serve an empty menu."""
        data = await self.store.async_load()
        self.load_errors = []
        self.failed_menu = None
        self.load_warnings = []
        if not data:
            return
        menu = data.get("menu") if isinstance(data, dict) else None
        # The migration drops removed fields. This is a second guard, for a
        # file that has the new minor version and still holds one.
        drop_removed_fields(menu)
        # An icon that the font does not have now: a new name or the default
        # icon, not an empty menu. The file does not change until a save.
        icon_issues = fix_icons(menu)
        self.load_warnings = icon_issues
        # Also for a menu that fails: the preview of its repair skips them (7.5).
        slow = data.get("slow_templates") if isinstance(data, dict) else None
        self.slow = frozenset(t for t in slow if isinstance(t, str)) if isinstance(slow, list) else frozenset()
        errors, _warnings = validate(menu, self.hass)
        if errors:
            # Template syntax counts too: a template that core does not parse now.
            self.load_errors = errors
            self.failed_menu = menu
            _LOGGER.error(
                "The stored HA Menu menu is not valid (%s errors, first: %s %s). "
                "The watch gets an empty menu. Repair the stored menu on the HA Menu page",
                len(errors),
                errors[0]["path"],
                errors[0]["code"],
            )
            return
        if icon_issues:
            _LOGGER.warning(
                "The stored HA Menu menu has %s icons that the watch font does not have "
                "(first: %s). HA Menu uses other icons. Save the menu on the HA Menu page",
                len(icon_issues),
                icon_issues[0]["path"],
            )
        self.menu = menu
        self.rev = menu_rev(menu)
        self.saved_at = data.get("saved_at")
        self.saved_by = data.get("saved_by")

    async def async_save(
        self,
        menu: dict[str, Any],
        base_rev: str | None,
        user_id: str | None,
        slow: frozenset[str] = frozenset(),
        replace_failed: bool = False,
    ) -> str:
        """Save a menu that validate() accepted. Return the new rev.

        `slow`: the template texts that failed the time check of this save (7.5).
        `replace_failed`: the save may replace a stored menu that failed on load.

        The caller (ha_menu/menu/save, step 2) validates first. Raises
        ConflictError when base_rev is not the current rev, FailedMenuError when
        the save would drop a failed menu, StoreClosedError after the unload.
        """
        async with self._save_lock:
            if self.closed:
                raise StoreClosedError
            if base_rev != self.rev:
                raise ConflictError(self.rev)
            if self.load_errors and not replace_failed:
                raise FailedMenuError
            menu = copy.deepcopy(menu)
            rev = menu_rev(menu)
            saved_at = int(clock.wall())
            await self.store.async_save(
                {"menu": menu, "rev": rev, "saved_at": saved_at, "saved_by": user_id, "slow_templates": sorted(slow)}
            )
            self.menu = menu
            self.slow = frozenset(slow)
            self.rev = rev
            self.saved_at = saved_at
            self.saved_by = user_id
            self.load_errors = []
            self.failed_menu = None
            self.load_warnings = []
            return rev


class SecretsStore:
    """The PIN hashes and the lockouts (private file, DESIGN.md 6.5).

    Data: {"pins": {<item id>: {"salt", "hash", "algo", "iter"}},
           "locks": {<item id>: {"fails": n, "locked_until": unix s or null}},
           "arev_key": <32 random bytes, hex>}

    arev_key is the key of the arev hash (DESIGN.md 6.8). The first load
    makes it and saves it. It never leaves HA.
    """

    def __init__(self, hass: HomeAssistant) -> None:
        self.store = make_store(hass, STORE_SECRETS, private=True)
        self.data: dict[str, Any] = {"pins": {}, "locks": {}}
        self.arev_key: bytes = b""
        # True after the unload: a call that was in flight writes nothing.
        self.closed = False

    async def async_load(self) -> None:
        data = await self.store.async_load()
        key = ""
        if isinstance(data, dict):
            self.data = {"pins": dict(data.get("pins") or {}), "locks": dict(data.get("locks") or {})}
            key = data.get("arev_key") if isinstance(data.get("arev_key"), str) else ""
        try:
            raw = bytes.fromhex(key)
        except ValueError:
            raw = b""
        if len(raw) < 32:
            raw = secrets.token_bytes(32)
            self.data["arev_key"] = raw.hex()
            self.arev_key = raw
            await self.async_save()
            return
        self.data["arev_key"] = key
        self.arev_key = raw

    async def async_save(self) -> None:
        """Save at once: a restart must keep the lockout. Nothing after the unload."""
        if self.closed:
            return
        await self.store.async_save(self.data)


class WatchesStore:
    """The Watches records (DESIGN.md 12), saved with a delay of 60 s."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.store = make_store(hass, STORE_WATCHES)

    async def async_load(self) -> dict[str, Any]:
        data = await self.store.async_load()
        if isinstance(data, dict) and isinstance(data.get("watches"), dict):
            return data["watches"]
        return {}
