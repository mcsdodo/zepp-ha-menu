"""The Watches records (DESIGN.md 12) and the request headers (DESIGN.md 4.1).

Not recorded: the IP address, the HA address, the token, the uuid of the
watch, item names, PIN digits. The user name is read from hass.auth when
the list is read (step 2), not stored.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_send

from . import clock
from .const import (
    HEADER_API,
    HEADER_APP,
    HEADER_DEVICE,
    HEADER_WATCH,
    RE_HEADER_APP,
    RE_HEADER_INT,
    RE_HEADER_WATCH,
    RE_REV,
    SIGNAL_WATCH,
    T_REX_3_PRO_48,
    WATCH_EVENT_MIN_S,
    WATCH_UNKNOWN,
    WATCHES_MAX,
    WATCHES_MAX_AGE_S,
    WATCHES_MAX_NOT_ALLOWED,
    WATCHES_SAVE_DELAY_S,
)
from .store import WatchesStore


@dataclass
class Headers:
    """The HA Menu request headers after the format check.

    A value that fails the check counts as missing: api None (served as API 1),
    device_source None, app "", watch "unknown".
    """

    api: int | None
    app: str
    device_source: int | None
    watch: str

    @property
    def api_or_default(self) -> int:
        """The app API: a missing header counts as API 1."""
        return self.api if self.api is not None else 1


def parse_headers(headers: Any) -> Headers:
    """Read and check the 4 headers of DESIGN.md 4.1."""
    api = headers.get(HEADER_API, "")
    device = headers.get(HEADER_DEVICE, "")
    watch = headers.get(HEADER_WATCH, "")
    app = headers.get(HEADER_APP, "")
    return Headers(
        api=int(api) if RE_HEADER_INT.match(api or "") else None,
        app=app if RE_HEADER_APP.match(app or "") else "",
        device_source=int(device) if RE_HEADER_INT.match(device or "") else None,
        watch=watch if RE_HEADER_WATCH.match(watch or "") else WATCH_UNKNOWN,
    )


def model_name(device_source: int | None) -> str:
    """The watch model of a deviceSource."""
    if device_source in T_REX_3_PRO_48:
        return "T-Rex 3 Pro 48mm"
    if device_source is None:
        return "Zepp OS watch"
    return f"Zepp OS watch {device_source}"


class Watches:
    """The records in memory, saved to ha_menu.watches with a 60 s delay."""

    def __init__(self, hass: HomeAssistant, store: WatchesStore) -> None:
        self.hass = hass
        self.store = store
        self.records: dict[str, dict[str, Any]] = {}
        self._last_event: dict[str, float] = {}
        # True after the unload: a request that was in flight records nothing.
        self.closed = False

    async def async_load(self) -> None:
        self.records = await self.store.async_load()
        self._prune()

    def _data(self) -> dict[str, Any]:
        return {"watches": self.records}

    def _save(self) -> None:
        if self.closed:
            return
        self.store.store.async_delay_save(self._data, WATCHES_SAVE_DELAY_S)

    def _drop(self, key: str) -> None:
        self.records.pop(key, None)
        self._last_event.pop(key, None)

    def _prune_user(self, user_id: str, keep: str) -> None:
        """A user that is not allowed keeps its newest records only.

        Such a user can send many watch keys to `info`. Without this limit
        its records push the records of the real watches out of the 20.
        """
        own = sorted(
            (k for k, r in self.records.items() if r.get("user_id") == user_id and k != keep),
            key=lambda k: self.records[k].get("last_seen", 0),
        )
        for key in own[: max(len(own) + 1 - WATCHES_MAX_NOT_ALLOWED, 0)]:
            self._drop(key)

    def _prune(self) -> None:
        now = clock.wall()
        for key in [k for k, r in self.records.items() if now - r.get("last_seen", 0) > WATCHES_MAX_AGE_S]:
            self._drop(key)
        while len(self.records) > WATCHES_MAX:
            self._drop(min(self.records, key=lambda k: self.records[k].get("last_seen", 0)))

    @callback
    def async_record(
        self,
        user_id: str,
        headers: Headers,
        *,
        view: str,
        rev_seen: str | None = None,
        error: str | None = None,
        allowed: bool = True,
    ) -> str:
        """Update the record of one request. Return its key.

        allowed False: the user is not in the allowed users. It keeps at most
        WATCHES_MAX_NOT_ALLOWED records; its oldest one goes first.
        """
        key = f"{user_id}:{headers.watch}"
        if self.closed:
            return key
        now = int(clock.wall())
        record = self.records.get(key)
        if record is None:
            record = {
                "user_id": user_id,
                "first_seen": now,
                "rev_seen": None,
                "last_call": None,
                "last_error": None,
                "counts": {"calls": 0, "errors": 0},
            }
            self.records[key] = record
            if not allowed:
                self._prune_user(user_id, key)
        record["device_source"] = headers.device_source
        record["model"] = model_name(headers.device_source)
        record["app"] = headers.app
        record["api"] = headers.api
        record["last_seen"] = now
        # Only a rev: the rev param of states is any text the phone sends.
        if rev_seen is not None and RE_REV.match(rev_seen):
            record["rev_seen"] = rev_seen
        if view == "call":
            record["last_call"] = now
            record["counts"]["calls"] += 1
        if error is not None:
            record["last_error"] = {"code": error, "at": now}
            record["counts"]["errors"] += 1
        self._prune()
        self._save()
        last = self._last_event.get(key)
        mono = clock.monotonic()
        if key in self.records and (last is None or mono - last >= WATCH_EVENT_MIN_S):
            self._last_event[key] = mono
            async_dispatcher_send(self.hass, SIGNAL_WATCH, key)
        return key

    async def async_close(self) -> None:
        """Unload: stop the records, then write them now (a reload keeps them)."""
        self.closed = True
        await self.store.store.async_save(self._data())

    @callback
    def async_forget(self, key: str) -> bool:
        """Remove one record (ha_menu/watches/forget, step 2)."""
        self._last_event.pop(key, None)
        if self.records.pop(key, None) is None:
            return False
        self._save()
        return True
