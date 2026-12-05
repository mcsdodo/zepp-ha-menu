"""The clocks of HA Menu. Tests patch these functions.

HA Menu uses no timers for expiry: each table compares its times with
monotonic() when it is read (the 2 s cache, the replay table, the in-flight
guard, the history cache). wall() gives Unix seconds for stored times (the
PIN lockout, the Watches records).
"""

from __future__ import annotations

import time


def monotonic() -> float:
    """Return a monotonic time in seconds."""
    return time.monotonic()


def wall() -> float:
    """Return the Unix time in seconds."""
    return time.time()
