"""Constants of HA Menu (DESIGN.md sections 2, 4, 6.7, 14, 15.1)."""

from __future__ import annotations

import re
from typing import Final

DOMAIN: Final = "ha_menu"
NAME: Final = "HA Menu"

# Versions (DESIGN.md 14.1). The integration version is the manifest version.
INTEGRATION_VERSION: Final = "1.0.0"
API: Final = 1
API_MIN: Final = 1

# hass.data[DOMAIN] keys (DESIGN.md 4.1).
DATA_REGISTERED: Final = "registered"  # the views and commands are registered for this HA run
DATA_ENTRY: Final = "entry"  # the runtime data of the loaded entry, or None

# Options (DESIGN.md 9.2, 15.1).
CONF_ALLOWED_USERS: Final = "allowed_users"
CONF_HOLD_S: Final = "hold_s"
CONF_TOGGLE_WAIT_S: Final = "toggle_wait_s"
CONF_TEMPLATE_LIMIT_S: Final = "template_limit_s"
CONF_WATCH_USER_ID: Final = "watch_user_id"  # entry.data, DESIGN.md 9.3 (step 2)

DEFAULT_OPTIONS: Final = {
    CONF_ALLOWED_USERS: [],
    CONF_HOLD_S: 10,
    CONF_TOGGLE_WAIT_S: 2,
    CONF_TEMPLATE_LIMIT_S: 1,
}
OPTION_RANGES: Final = {
    CONF_HOLD_S: (3, 60),
    CONF_TOGGLE_WAIT_S: (0, 5),
    CONF_TEMPLATE_LIMIT_S: (0.2, 3),
}

# Store keys (DESIGN.md 6.1).
STORE_VERSION: Final = 1
STORE_MINOR_VERSION: Final = 2
STORE_MENU: Final = "ha_menu.menu"
STORE_SECRETS: Final = "ha_menu.secrets"
STORE_WATCHES: Final = "ha_menu.watches"

EMPTY_MENU: Final = {
    "version": 1,
    "title": "Home",
    "chips": [],
    "card": {"tiles": [], "title": ""},
    "items": [],
}

# Dispatcher signals: the hooks for ha_menu/subscribe (DESIGN.md 5.2, step 2).
SIGNAL_SAVED: Final = "ha_menu_saved"  # args: rev
SIGNAL_WATCH: Final = "ha_menu_watch"  # args: key "<user id>:<watch key>"

# Event of each call (DESIGN.md 4.6, E8).
EVENT_ACTION: Final = "ha_menu_action"

# Item types (DESIGN.md 6.3).
TYPES: Final = ("action", "toggle", "info", "group", "cover", "level", "select", "app")
CALL_TYPES: Final = ("action", "toggle", "cover", "level", "select")
COLORS: Final = ("ok", "bad", "on", "muted")
MARKS: Final = ("lock", "lock-open", "pause", "")
COVER_BUTTONS: Final = ("open", "stop", "close")

# Limits (DESIGN.md 6.7 and the ha_menu/info result of 5.2).
LIMITS: Final = {
    "items_per_list": 40,
    "warn_rows": 30,
    "list_levels": 3,
    "items_total": 200,
    "chips": 3,
    "tiles": 3,
    "name": 32,
    "title": 24,
    "template": 2000,
    "states_keys": 12,
    "menu_bytes": 262144,
    "state_text": 64,
    "select_options": 20,
    "chip_text": 12,
    "card_title": 200,
    "group_title": 32,
    "confirm_text": 40,
    "tap_bytes": 2048,
}
STATES_TEXT_MAX: Final = 32  # states[key].text
TAP_DEPTH_MAX: Final = 3

# The format checks end with \Z, not $: $ also matches before a final newline.
RE_ID: Final = re.compile(r"^[a-z0-9]{6}\Z")
RE_ENTITY: Final = re.compile(r"^[a-z0-9_]+\.[a-z0-9_]+\Z")
RE_ACTION: Final = re.compile(r"^[a-z0-9_]+\.[a-z0-9_]+\Z")
RE_REQUEST_ID: Final = re.compile(r"^[A-Za-z0-9_-]{8,48}\Z")
RE_PIN: Final = re.compile(r"^[0-9]{4,8}\Z")
RE_PIN_FIELD: Final = re.compile(r"^[a-z0-9_]{1,32}\Z")
RE_REV: Final = re.compile(r"^[0-9a-f]{12}\Z")  # the menu rev (DESIGN.md 6.8)

# Request headers (DESIGN.md 4.1) and their format checks.
HEADER_API: Final = "X-HA-Menu-Api"
HEADER_APP: Final = "X-HA-Menu-App"
HEADER_DEVICE: Final = "X-HA-Menu-Device"
HEADER_WATCH: Final = "X-HA-Menu-Watch"
RE_HEADER_INT: Final = re.compile(r"^[0-9]{1,10}\Z")
RE_HEADER_WATCH: Final = re.compile(r"^[0-9a-f]{8}\Z")
RE_HEADER_APP: Final = re.compile(r"^[0-9A-Za-z.+-]{1,24}\Z")

# Call times (DESIGN.md 4.2, 4.6).
BUDGET_MIN_MS: Final = 1000
BUDGET_MAX_MS: Final = 6500
BUDGET_DEFAULT_MS: Final = 6000
DEADLINE_MARGIN_S: Final = 0.25
TOGGLE_WAIT_MARGIN_S: Final = 0.05  # the toggle wait ends this long before the deadline
GUARD_EXTRA_S: Final = 30.0
REPLAY_LIFE_S: Final = 120.0
BUSY_MIN_MS: Final = 500
ACTION_DETAIL_MAX: Final = 80

# Render cache (DESIGN.md 7.5).
CACHE_LIFE_S: Final = 2.0

# PIN (DESIGN.md 6.5).
PIN_ITERATIONS: Final = 100000
PIN_MAX_FAILS: Final = 5
PIN_LOCK_S: Final = 300

# History (DESIGN.md 4.7).
HISTORY_STEPS: Final = 24
HISTORY_STEP_S: Final = 900
HISTORY_LIMIT_S: Final = 3.0
HISTORY_CACHE_S: Final = 60.0
HISTORY_DOMAINS: Final = ("sensor", "input_number", "number")

# Watches records (DESIGN.md 12).
WATCHES_MAX: Final = 20
# Records of one user that is not in the allowed users (DESIGN.md 12).
WATCHES_MAX_NOT_ALLOWED: Final = 3
WATCHES_MAX_AGE_S: Final = 90 * 24 * 3600
WATCHES_SAVE_DELAY_S: Final = 60
WATCH_EVENT_MIN_S: Final = 10.0
WATCH_UNKNOWN: Final = "unknown"
# The watch model of each deviceSource: the 13 round 480 x 480 watches of
# app.json (DESIGN.md 8.11 and 12). tests/test_watches.py checks that the
# codes are the same as in app.json.
MODELS: Final[dict[int, str]] = {
    10551552: "T-Rex 3 Pro 48mm", 10551553: "T-Rex 3 Pro 48mm", 10551555: "T-Rex 3 Pro 48mm",
    8716544: "T-Rex 3", 8716545: "T-Rex 3", 8716547: "T-Rex 3",
    10879232: "T-Rex Ultra 2", 10879233: "T-Rex Ultra 2", 10879235: "T-Rex Ultra 2",
    8126720: "Cheetah Pro", 8126721: "Cheetah Pro",
    8126727: "Cheetah Pro Kelvin Kiptum",
    9978112: "Cheetah 2 Ultra", 9978113: "Cheetah 2 Ultra",
    8519936: "Balance", 8519937: "Balance", 8519939: "Balance",
    9568512: "Balance 2", 9568513: "Balance 2", 9568515: "Balance 2",
    10486016: "Balance 2 XT", 10486017: "Balance 2 XT", 10486019: "Balance 2 XT",
    11141376: "Balance 3", 11141377: "Balance 3", 11141379: "Balance 3",
    11145472: "Balance 3 Ti", 11145473: "Balance 3 Ti", 11145475: "Balance 3 Ti",
    11075840: "Balance Ultra", 11075841: "Balance Ultra", 11092224: "Balance Ultra", 11092225: "Balance Ultra",
    10813697: "Active Max", 10813699: "Active Max",
}
