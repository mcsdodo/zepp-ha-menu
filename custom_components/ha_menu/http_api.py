"""The 5 phone views of DESIGN.md 4.

The views are registered once per HA run. Each request reads the runtime
of the loaded entry. The order of the checks: not installed (404), not
ready (503), then for each view except info: allowed users (403) and the
API check (426). POST /call parses its body first (step 1, 400).
"""

from __future__ import annotations

import json
import logging
from typing import Any

from aiohttp import web

from homeassistant.core import HomeAssistant
from homeassistant.components.http.const import KEY_HASS_USER
from homeassistant.helpers.http import KEY_HASS, HomeAssistantView

from . import clock
from .actions import Answer, error, parse_call
from .const import API, API_MIN, CONF_ALLOWED_USERS, CONF_HOLD_S, INTEGRATION_VERSION
from .history import has_history
from .render import card_select, card_tiles, menu_items, phone_item
from .runtime import HaMenuRuntime, get_runtime
from .watches import Headers, parse_headers

_LOGGER = logging.getLogger(__name__)


def is_allowed(runtime: HaMenuRuntime, user_id: str) -> bool:
    """The phone user is in the allowed users (an empty list: nobody)."""
    return user_id in (runtime.options.get(CONF_ALLOWED_USERS) or [])


class _HaMenuView(HomeAssistantView):
    """Common checks of the phone views."""

    requires_auth = True
    view: str = ""
    allowed_check = True

    def answer(
        self,
        runtime: HaMenuRuntime | None,
        request: web.Request,
        headers: Headers | None,
        answer: Answer,
        rev_seen: str | None = None,
    ) -> web.Response:
        """Send the answer; update the Watches record and the counts."""
        status, body = answer
        code = body.get("code") if status >= 400 else None
        if runtime is not None and runtime.ready and headers is not None:
            user = request[KEY_HASS_USER]
            runtime.watches.async_record(
                user.id, headers, view=self.view, rev_seen=rev_seen, error=code, allowed=is_allowed(runtime, user.id)
            )
        if runtime is not None:
            if code:
                key = code
            elif body.get("replay"):
                key = "replay"
            elif body.get("pending"):
                key = "pending"
            else:
                key = "ok"
            runtime.call_counts[f"{self.view}:{key}"] += 1
        return self.json(body, status)

    def precheck(self, request: web.Request) -> tuple[HaMenuRuntime | None, Headers, Answer | None]:
        """404 not_installed, 503 not_ready, 403 not_allowed, 426 app_too_old."""
        headers = parse_headers(request.headers)
        runtime = get_runtime(request.app[KEY_HASS])
        if runtime is None:
            return None, headers, error(404, "not_installed", "HA Menu is not installed")
        if not runtime.ready:
            return runtime, headers, error(503, "not_ready", "HA Menu is starting")
        if self.allowed_check:
            refused = self.allowed_and_api(runtime, request, headers)
            if refused is not None:
                return runtime, headers, refused
        return runtime, headers, None

    @staticmethod
    def allowed_and_api(runtime: HaMenuRuntime, request: web.Request, headers: Headers) -> Answer | None:
        user = request[KEY_HASS_USER]
        if not is_allowed(runtime, user.id):
            return error(403, "not_allowed", "The user is not in the allowed users of HA Menu")
        if headers.api_or_default < API_MIN:
            return error(426, "app_too_old", "Update the HA Menu app", api=API, api_min=API_MIN)
        return None


class InfoView(_HaMenuView):
    """GET /api/ha_menu/info (DESIGN.md 4.4). No allowed-user and no API check."""

    url = "/api/ha_menu/info"
    name = "api:ha_menu:info"
    view = "info"
    allowed_check = False

    async def get(self, request: web.Request) -> web.Response:
        runtime, headers, refused = self.precheck(request)
        if refused is not None:
            return self.answer(runtime, request, headers, refused)
        assert runtime is not None
        user = request[KEY_HASS_USER]
        body = {
            "integration": INTEGRATION_VERSION,
            "api": API,
            "api_min": API_MIN,
            "rev": runtime.menu_store.rev,
            "allowed": is_allowed(runtime, user.id),
            "user": user.name or "",
        }
        return self.answer(runtime, request, headers, (200, body))


class MenuView(_HaMenuView):
    """GET /api/ha_menu/menu (DESIGN.md 4.5, 7.7)."""

    url = "/api/ha_menu/menu"
    name = "api:ha_menu:menu"
    view = "menu"

    async def get(self, request: web.Request) -> web.Response:
        runtime, headers, refused = self.precheck(request)
        if refused is not None:
            return self.answer(runtime, request, headers, refused)
        assert runtime is not None
        menu = runtime.menu_store.menu
        snap = runtime.snapshot()
        body = {
            "api": API,
            "api_min": API_MIN,
            "integration": INTEGRATION_VERSION,
            "rev": snap.rev,
            "title": menu.get("title", ""),
            "opts": {"hold_ms": int(float(runtime.options[CONF_HOLD_S]) * 1000)},
            "chips": snap.chips,
            "card": {
                "tiles": card_tiles(menu, snap.records),
                "title": snap.card_title,
                "select": card_select(menu, snap.records),
            },
            "items": menu_items(menu.get("items") or [], snap.records, runtime.secrets.arev_key),
        }
        return self.answer(runtime, request, headers, (200, body), rev_seen=snap.rev)


class StatesView(_HaMenuView):
    """GET /api/ha_menu/states?rev=<rev> (DESIGN.md 4.5)."""

    url = "/api/ha_menu/states"
    name = "api:ha_menu:states"
    view = "states"

    async def get(self, request: web.Request) -> web.Response:
        runtime, headers, refused = self.precheck(request)
        if refused is not None:
            return self.answer(runtime, request, headers, refused)
        assert runtime is not None
        rev = request.query.get("rev", "")
        current = runtime.menu_store.rev
        if rev != current:
            return self.answer(
                runtime, request, headers, error(409, "stale_menu", "The menu changed", rev=current), rev_seen=rev or None
            )
        snap = runtime.snapshot()
        body = {
            "rev": snap.rev,
            "chips": snap.chips,
            "card": {"title": snap.card_title},
            "records": snap.records,
        }
        return self.answer(runtime, request, headers, (200, body), rev_seen=rev)


class CallView(_HaMenuView):
    """POST /api/ha_menu/call (DESIGN.md 4.6)."""

    url = "/api/ha_menu/call"
    name = "api:ha_menu:call"
    view = "call"
    allowed_check = False  # after step 1

    async def post(self, request: web.Request) -> web.Response:
        received = clock.monotonic()
        runtime, headers, refused = self.precheck(request)
        if refused is not None:
            return self.answer(runtime, request, headers, refused)
        assert runtime is not None
        user = request[KEY_HASS_USER]
        # Step 1.
        try:
            data: Any = await request.json()
        except (ValueError, json.JSONDecodeError):
            data = None
        req = parse_call(data, user.id, user.name or "", received, runtime.calls.budget_min_ms)
        if isinstance(req, tuple):
            return self.answer(runtime, request, headers, req)
        # Steps 2 and 3.
        refused = self.allowed_and_api(runtime, request, headers)
        if refused is not None:
            return self.answer(runtime, request, headers, refused)
        answer = await runtime.calls.async_call(req)
        return self.answer(runtime, request, headers, answer)


class HistoryView(_HaMenuView):
    """GET /api/ha_menu/history?id=<id> (DESIGN.md 4.7)."""

    url = "/api/ha_menu/history"
    name = "api:ha_menu:history"
    view = "history"

    async def get(self, request: web.Request) -> web.Response:
        runtime, headers, refused = self.precheck(request)
        if refused is not None:
            return self.answer(runtime, request, headers, refused)
        assert runtime is not None
        item = phone_item(runtime.menu_store.menu, request.query.get("id", ""))
        if item is None:
            return self.answer(runtime, request, headers, error(410, "unknown_item", "No such item"))
        if not has_history(runtime.hass, item):
            return self.answer(runtime, request, headers, error(422, "no_history", "The item has no history"))
        try:
            body = await runtime.history.async_get(item)
        except TimeoutError:
            return self.answer(runtime, request, headers, error(503, "history_slow", "The history read took too long"))
        return self.answer(runtime, request, headers, (200, body))


VIEWS = (InfoView, MenuView, StatesView, CallView, HistoryView)


def async_register_views(hass: HomeAssistant) -> None:
    """Register the 5 views. Call it once per HA run (DESIGN.md 4.1)."""
    for view in VIEWS:
        hass.http.register_view(view())
