"""The runtime data of the loaded entry, in hass.data[DOMAIN]["entry"].

Each view and each websocket command reads it at each request (DESIGN.md
4.1), never from the view object. None: the integration is not loaded.
"""

from __future__ import annotations

from collections import Counter
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_send

from .actions import CallManager
from .const import DATA_ENTRY, DEFAULT_OPTIONS, DOMAIN, SIGNAL_SAVED
from .history import HistoryCache
from .pin import PinManager
from .render import Renderer, Snapshot
from .schema import async_validate, slow_texts, walk
from .store import MenuStore, SecretsStore, WatchesStore
from .watches import Watches


class HaMenuRuntime:
    """Stores, renderer, calls and records of one loaded entry."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.hass = hass
        self.entry = entry
        self.ready = False
        self.menu_store = MenuStore(hass)
        self.secrets = SecretsStore(hass)
        self.pins = PinManager(hass, self.secrets)
        self.watches = Watches(hass, WatchesStore(hass))
        self.renderer = Renderer(hass, self.pins.locked_left, lambda: self.menu_store.slow)
        # The slow templates of the last import (DESIGN.md 7.5): the preview
        # of a draft does not render them. Memory only.
        self.import_slow: frozenset[str] = frozenset()
        self.calls = CallManager(hass, self)
        self.history = HistoryCache(hass)
        # Answer codes since the start of HA, for the diagnostics (step 2).
        self.call_counts: Counter[str] = Counter()

    @property
    def options(self) -> dict[str, Any]:
        """The options, read at each request (a write does not reload)."""
        return {**DEFAULT_OPTIONS, **self.entry.options}

    async def async_load(self) -> None:
        await self.menu_store.async_load()
        await self.secrets.async_load()
        await self.watches.async_load()
        self.ready = True

    async def async_unload(self) -> None:
        """Close the stores and write the Watches records now.

        A call or a save that is in flight keeps this runtime. After the unload
        it must not write: a removal (DESIGN.md 9.4) removed the files, and
        after a reload the files belong to the new runtime. The flags are set
        before the first await.
        """
        self.menu_store.closed = True
        self.secrets.closed = True
        await self.watches.async_close()

    def snapshot(self) -> Snapshot:
        """The phone records of the saved menu, from the 2 s cache."""
        return self.renderer.phone_snapshot(self.menu_store.menu, self.menu_store.rev)

    def pin_ids(self, mode: str | None = None) -> set[str]:
        """The ids of the items with `pin` (with mode: only that mode)."""
        out: set[str] = set()
        for item, *_ in walk(self.menu_store.menu.get("items", [])):
            pin = item.get("pin")
            if isinstance(item.get("id"), str) and isinstance(pin, dict) and (mode is None or pin.get("mode") == mode):
                out.add(item["id"])
        return out

    def preview_slow(self) -> frozenset[str]:
        """The templates that the preview does not render: the last save and import (7.5)."""
        return self.menu_store.slow | self.import_slow

    async def async_validate(self, menu: Any) -> tuple[list[dict[str, str]], list[dict[str, str]]]:
        """Validation with the template time check (ha_menu/menu/validate, step 2)."""
        return await async_validate(
            self.hass, menu, float(self.options["template_limit_s"]), self.pins.is_set
        )

    async def async_save_menu(
        self, menu: Any, base_rev: str | None, user_id: str | None, replace_failed: bool = False
    ) -> dict[str, Any]:
        """Validate and save (ha_menu/menu/save, step 2).

        Returns {ok: true, rev, warnings} or {ok: false, errors, warnings}.
        Raises store.ConflictError when base_rev is not the current rev, and
        store.FailedMenuError when the stored menu failed on load and the
        caller does not say replace_failed. Then no PIN data goes away.
        """
        errors, warnings = await self.async_validate(menu)
        if errors:
            return {"ok": False, "errors": errors, "warnings": warnings}
        rev = await self.menu_store.async_save(menu, base_rev, user_id, slow_texts(menu, warnings), replace_failed)
        self.async_saved()
        # The PIN data that the menu does not need now goes away: the hash of
        # an item with no `pin.mode: check`, the lockout of an item with no `pin`.
        await self.pins.async_forget(self.pin_ids(), self.pin_ids("check"))
        return {"ok": True, "rev": rev, "warnings": warnings}

    @callback
    def async_saved(self) -> None:
        """After a save: new templates, no cache, the event `saved`."""
        self.renderer.clear()
        self.history.clear()
        async_dispatcher_send(self.hass, SIGNAL_SAVED, self.menu_store.rev)


def get_runtime(hass: HomeAssistant) -> HaMenuRuntime | None:
    """The runtime of the loaded entry, or None."""
    return (hass.data.get(DOMAIN) or {}).get(DATA_ENTRY)
