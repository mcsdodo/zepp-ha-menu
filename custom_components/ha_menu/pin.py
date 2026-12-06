"""PIN per item (DESIGN.md 6.5, M8): hash, check, lockout.

The PIN is never in the menu, the export, the diagnostics or a log. The
PBKDF2 hash runs in an executor. The fail count and the lock end are in
the private store ha_menu.secrets, saved at once, so a restart keeps them.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import secrets as pysecrets
from dataclasses import dataclass
from typing import Any

from homeassistant.core import HomeAssistant

from . import clock
from .const import PIN_ITERATIONS, PIN_LOCK_S, PIN_MAX_FAILS, RE_PIN
from .store import SecretsStore

ALGO = "pbkdf2_sha256"


def _hash(pin: str, salt_hex: str, iterations: int) -> str:
    return hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), bytes.fromhex(salt_hex), iterations).hex()


def _make(pin: str) -> dict[str, Any]:
    salt = pysecrets.token_hex(16)
    return {"salt": salt, "hash": _hash(pin, salt, PIN_ITERATIONS), "algo": ALGO, "iter": PIN_ITERATIONS}


def _verify(pin: str, record: dict[str, Any]) -> bool:
    digest = _hash(pin, record["salt"], int(record.get("iter", PIN_ITERATIONS)))
    return hmac.compare_digest(digest, record["hash"])


@dataclass
class PinResult:
    """The result of a PIN check or of a wrong code.

    status: "ok", "wrong" (tries_left), "locked" (retry_after_s), "not_set".
    """

    status: str
    tries_left: int = 0
    retry_after_s: int = 0


class PinManager:
    """The PIN store of the items with `pin`."""

    def __init__(self, hass: HomeAssistant, store: SecretsStore) -> None:
        self.hass = hass
        self.store = store
        # One check at a time per item: the hash yields to the executor, so 2
        # checks at once (cover open and stop) could both pass the lock check.
        self._mutex: dict[str, asyncio.Lock] = {}

    @property
    def _pins(self) -> dict[str, Any]:
        return self.store.data["pins"]

    @property
    def _locks(self) -> dict[str, Any]:
        return self.store.data["locks"]

    def is_set(self, item_id: str) -> bool:
        """True when a PIN is set for the item (mode check)."""
        return item_id in self._pins

    def locked_left(self, item_id: str) -> int:
        """Seconds until the lock of the item ends, 0 when not locked."""
        until = (self._locks.get(item_id) or {}).get("locked_until")
        if not until:
            return 0
        left = int(until - clock.wall() + 0.999)
        return max(left, 0)

    def tries_left(self, item_id: str) -> int:
        """Wrong PINs left before the lock."""
        fails = (self._locks.get(item_id) or {}).get("fails", 0)
        return max(PIN_MAX_FAILS - fails, 0)

    def status(self) -> dict[str, dict[str, Any]]:
        """For ha_menu/pin/status (step 2): {id: {set, locked_until}}."""
        ids = set(self._pins) | set(self._locks)
        out: dict[str, dict[str, Any]] = {}
        for item_id in sorted(ids):
            left = self.locked_left(item_id)
            until = (self._locks.get(item_id) or {}).get("locked_until") if left else None
            out[item_id] = {"set": self.is_set(item_id), "locked_until": int(until) if until else None}
        return out

    async def async_set(self, item_id: str, pin: str | None) -> None:
        """Set or remove (pin None) the PIN of an item. Clears its lockout."""
        if pin is None:
            self._pins.pop(item_id, None)
        else:
            if not isinstance(pin, str) or not RE_PIN.match(pin):
                raise ValueError("A PIN is 4 to 8 digits")
            self._pins[item_id] = await self.hass.async_add_executor_job(_make, pin)
        self._locks.pop(item_id, None)
        await self.store.async_save()

    async def async_unlock(self, item_id: str) -> None:
        """Clear the lockout of an item (ha_menu/pin/unlock)."""
        self._locks.pop(item_id, None)
        await self.store.async_save()

    async def async_forget(self, pin_ids: set[str], check_ids: set[str] | None = None) -> None:
        """Remove the PIN data of items that do not need it now.

        pin_ids: the items with `pin` (any mode): they keep the lockout.
        check_ids: the items with `pin.mode: check` (default pin_ids): they keep
        the PIN hash. An item with no `pin` or with mode `code` loses its hash,
        so a later `check` starts with `pin_not_set`, not with an old PIN.
        """
        hash_ids = pin_ids if check_ids is None else check_ids
        changed = False
        for table, keep in ((self._pins, hash_ids), (self._locks, pin_ids)):
            for item_id in [i for i in table if i not in keep]:
                table.pop(item_id)
                changed = True
        for item_id in [i for i in self._mutex if i not in pin_ids]:
            self._mutex.pop(item_id)
        if changed:
            await self.store.async_save()

    async def async_check(self, item_id: str, pin: Any) -> PinResult:
        """Mode check (DESIGN.md 4.6 step 10)."""
        if item_id not in self._pins:
            return PinResult("not_set")
        mutex = self._mutex.setdefault(item_id, asyncio.Lock())
        async with mutex:
            # Read again after the wait: the check before may have changed it.
            record = self._pins.get(item_id)
            if record is None:
                return PinResult("not_set")
            left = self.locked_left(item_id)
            if left:
                return PinResult("locked", retry_after_s=left)
            if not isinstance(pin, str) or not RE_PIN.match(pin):
                # No PIN, or not 4 to 8 digits: not a try, nothing is counted.
                return PinResult("wrong", tries_left=self.tries_left(item_id))
            good = await self.hass.async_add_executor_job(_verify, pin, record)
            if good:
                await self.async_good(item_id)
                return PinResult("ok")
            return await self.async_wrong(item_id)

    def check_code_mode(self, item_id: str, pin: Any) -> PinResult:
        """Mode code before the call: locked, or no digits."""
        left = self.locked_left(item_id)
        if left:
            return PinResult("locked", retry_after_s=left)
        if not isinstance(pin, str) or not RE_PIN.match(pin):
            return PinResult("wrong", tries_left=self.tries_left(item_id))
        return PinResult("ok")

    async def async_good(self, item_id: str) -> None:
        """A good PIN sets the count to 0."""
        if item_id in self._locks:
            self._locks.pop(item_id)
            await self.store.async_save()

    async def async_wrong(self, item_id: str) -> PinResult:
        """Count a wrong PIN. The fifth one in a row locks the item for 300 s."""
        lock = self._locks.setdefault(item_id, {"fails": 0, "locked_until": None})
        if lock.get("locked_until") and not self.locked_left(item_id):
            lock["fails"] = 0
            lock["locked_until"] = None
        lock["fails"] = int(lock.get("fails", 0)) + 1
        if lock["fails"] >= PIN_MAX_FAILS:
            lock["fails"] = 0
            lock["locked_until"] = clock.wall() + PIN_LOCK_S
            await self.store.async_save()
            return PinResult("locked", retry_after_s=PIN_LOCK_S)
        await self.store.async_save()
        return PinResult("wrong", tries_left=PIN_MAX_FAILS - lock["fails"])
