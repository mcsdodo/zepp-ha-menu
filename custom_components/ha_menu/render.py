"""Rendering (DESIGN.md 7): records, chips, card title, the 2 s cache, timing.

Each item renders alone: one bad template breaks only its own record.
"""

from __future__ import annotations

from collections.abc import Callable, Collection
from dataclasses import dataclass, field
import logging
import math
import time
from typing import Any

from homeassistant.core import HomeAssistant, State
from homeassistant.exceptions import TemplateError
from homeassistant.helpers.template import Template, is_template_string

from . import clock, icons
from .const import CACHE_LIFE_S, COLORS, LIMITS
from .domains import (
    UNAVAILABLE,
    cover_buttons,
    display_number,
    domain_of,
    is_on,
    level_spec,
    select_options,
    watch_level,
    select_value,
    whole,
)
from .schema import is_hidden, item_arev, walk
from .words import state_word

_LOGGER = logging.getLogger(__name__)

FALSE_RESULTS = ("false", "0", "no", "off", "none", "")

# The error text of a template that failed the time check (DESIGN.md 7.5).
SLOW_TEXT = "The template failed the time check of the save or the import: HA Menu does not render it"

# Default colors and marks of 2 domains (DESIGN.md 7.2, the table after step 10).
DOMAIN_DEFAULTS: dict[str, dict[str, tuple[str, str]]] = {
    "lock": {
        "locked": ("ok", "lock"),
        "unlocked": ("bad", "lock-open"),
        "open": ("bad", "lock-open"),
        "jammed": ("bad", "lock-open"),
    },
    "cover": {
        "closed": ("ok", ""),
        "open": ("bad", ""),
        "opening": ("on", ""),
        "closing": ("on", ""),
    },
}

CONFIRM_TYPES = ("action", "toggle", "cover")
# The types whose empty state line shows the raw state on the watch.
WORD_TYPES = ("toggle", "info", "cover")
PIN_TYPES = ("action", "toggle", "cover")
AREV_TYPES = ("action", "toggle", "cover", "level", "select")
EXIT_TYPES = AREV_TYPES


def truth(result: Any) -> bool:
    """The truth rule of DESIGN.md 7.2 step 2 (visible and confirm.when)."""
    return str(result).strip().lower() not in FALSE_RESULTS


def _cut(text: str, size: int) -> str:
    return text if len(text) <= size else text[:size]


def _num_text(value: Any) -> str:
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value)


@dataclass
class ItemStats:
    """Per item, for the diagnostics and the panel (step 2)."""

    max_ms: float = 0.0
    error_class: str | None = None


@dataclass
class Snapshot:
    """The rendered state of one menu: what the phone views need."""

    rev: str
    at: float
    records: dict[str, dict[str, Any]]
    chips: list[dict[str, Any]]
    card_title: str
    errors: dict[str, str] = field(default_factory=dict)
    timings_ms: dict[str, float] = field(default_factory=dict)


class _Ctx:
    """Collects the errors of one item."""

    def __init__(self) -> None:
        self.errors: list[str] = []
        self.error_class: str | None = None

    def add(self, exc: BaseException) -> None:
        self.errors.append(str(exc)[:300])
        self.error_class = "TemplateError" if isinstance(exc, TemplateError) else type(exc).__name__


class Renderer:
    """Renders records with compiled templates and the shared 2 s cache."""

    def __init__(
        self,
        hass: HomeAssistant,
        pin_locked_left: Callable[[str], int] | None = None,
        slow: Callable[[], Collection[str]] | None = None,
    ) -> None:
        self.hass = hass
        self.pin_locked_left = pin_locked_left or (lambda _id: 0)
        # The template texts that failed the time check (DESIGN.md 7.5).
        self.slow = slow or (lambda: ())
        self._templates: dict[str, Template] = {}
        self._cache: Snapshot | None = None
        self.stats: dict[str, ItemStats] = {}

    # ---------------------------------------------------------------- templates

    def clear(self) -> None:
        """After a save: drop the compiled templates and the cache (DESIGN.md 7.2, 7.5)."""
        self._templates.clear()
        self._cache = None

    def template(self, text: str) -> Template:
        """One Template object for each template text (compile once).

        A text that failed the time check is not rendered (DESIGN.md 7.5):
        TemplateError, as for a template that fails. So a state line gets its
        default, a confirm.when counts as true, and a call gets template_error.
        """
        if text in self.slow():
            raise TemplateError(SLOW_TEXT)
        tpl = self._templates.get(text)
        if tpl is None:
            tpl = self._templates[text] = Template(text, self.hass)
        return tpl

    def render_text(self, text: str, ctx: _Ctx) -> tuple[str, bool]:
        """Render a field with parse_result=False. Return (text, ok)."""
        if not is_template_string(text):
            return text, True
        try:
            return str(self.template(text).async_render(parse_result=False)), True
        except TemplateError as exc:
            ctx.add(exc)
        except Exception as exc:  # noqa: BLE001 - the last guard of DESIGN.md 7.2
            ctx.add(exc)
        return "", False

    def render_value(self, value: Any, variables: dict[str, Any]) -> Any:
        """Render one action value at call time (parse_result=True).

        A string that is not a template is sent as it is. Lists and objects
        are walked. Raises TemplateError.
        """
        if isinstance(value, str):
            if not is_template_string(value):
                return value
            return self.template(value).async_render(variables, parse_result=True)
        if isinstance(value, dict):
            return {k: self.render_value(v, variables) for k, v in value.items()}
        if isinstance(value, list):
            return [self.render_value(v, variables) for v in value]
        return value

    # ---------------------------------------------------------------- one item

    def _icon(self, item: dict[str, Any], state: State | None, ctx: _Ctx) -> tuple[str | None, str]:
        """Return (font name, source) by the order of DESIGN.md 7.4.

        source: "item", "entity", "domain", "type". The name is None for a
        group with no icon of its own and no entity: the caller uses the
        group rule.
        """
        icon = item.get("icon") or ""
        if icon:
            text, ok = self.render_text(icon, ctx)
            name = icons.font_name(text) if ok else None
            if name:
                return name, "item"
        entity = item.get("entity") or ""
        if state is not None:
            name = icons.font_name(state.attributes.get("icon"))
            if name:
                return name, "entity"
        if entity:
            name = icons.DOMAIN_ICONS.get(domain_of(entity))
            if name and name in icons.names():
                return name, "domain"
        if item.get("type") == "group":
            return None, "type"
        return icons.TYPE_ICONS.get(item.get("type", ""), "circle-small"), "type"

    def _default_state(self, item: dict[str, Any], state: State | None, level: dict[str, Any] | None) -> str:
        """The default state line of DESIGN.md 7.1."""
        itype = item.get("type")
        if state is None:
            return ""
        if itype == "info":
            try:
                number = float(state.state)
            except ValueError:
                return ""
            if not math.isfinite(number):
                return ""
            unit = state.attributes.get("unit_of_measurement")
            text = display_number(self.hass, state.entity_id, state)
            return f"{text} {unit}" if unit else text
        if itype == "level" and level is not None:
            if level["value"] is None or state.state in UNAVAILABLE:
                return ""
            text = _num_text(level["value"])
            return f"{text} {level['unit']}" if level["unit"] else text
        if itype == "select":
            return select_value(item, state)
        return ""

    def render_item(self, item: dict[str, Any]) -> tuple[dict[str, Any], _Ctx, str]:
        """Render the record of one item (DESIGN.md 7.2 steps 2 to 11).

        Returns (record, ctx, icon source). A group record gets its count
        color and its icon fallback later, in finish_group().
        """
        ctx = _Ctx()
        itype = item.get("type", "")
        entity = item.get("entity") or ""
        state = self.hass.states.get(entity) if entity else None
        if entity:
            raw = state.state if state is not None else "unavailable"
        else:
            raw = ""
        if itype == "select" and raw not in UNAVAILABLE:
            raw = select_value(item, state)

        # Step 2: visible.
        visible_text = item.get("visible") or ""
        if visible_text:
            result, ok = self.render_text(visible_text, ctx)
            visible = truth(result) if ok else True
        else:
            visible = True
        icon, source = self._icon(item, state, ctx)
        if not visible:
            return {"visible": False, "icon": icon or icons.GROUP_FALLBACK}, ctx, source

        # Step 3: state.
        level = level_spec(self.hass, item, state) if itype == "level" else None
        state_tpl = item.get("state") or ""
        if state_tpl:
            text, ok = self.render_text(state_tpl, ctx)
            if not ok:
                text = self._default_state(item, state, level)
            key = text if (ok and is_template_string(state_tpl)) else raw
        else:
            text = self._default_state(item, state, level)
            key = raw
        color = ""
        mark = ""

        # Step 4 (the emoji rule) is removed. The state text stays as it is.

        # Step 5: the states map.
        states = item.get("states")
        if isinstance(states, dict) and states:
            match = states.get(key)
            if match is None:
                match = states.get("*")
            if isinstance(match, dict):
                if "text" in match:
                    text = str(match["text"])
                if match.get("color") in COLORS:
                    color = match["color"]
                if "mark" in match:
                    mark = match["mark"]

        # Step 6: the color template.
        color_tpl = item.get("color") or ""
        if color_tpl:
            result, ok = self.render_text(color_tpl, ctx)
            if ok and result.strip() in COLORS:
                color = result.strip()

        # Step 7: the default color.
        count = False
        if not color:
            domain = domain_of(entity)
            if not states and not color_tpl and state is not None and domain in DOMAIN_DEFAULTS:
                hit = DOMAIN_DEFAULTS[domain].get(state.state)
                if hit:
                    color = hit[0]
                    mark = mark or hit[1]
            if not color and itype == "toggle" and is_on(entity, state):
                color = "on"
            if not color and itype == "group" and not state_tpl and not color_tpl:
                count = True  # the color comes from the children, finish_group()
            if not color:
                color = "muted"

        record: dict[str, Any] = {
            "state": _cut(text, LIMITS["state_text"]),
            "raw": raw,
            "color": color,
            "mark": mark,
            "icon": icon or icons.GROUP_FALLBACK,
        }

        # Step 9: confirm.
        if itype in CONFIRM_TYPES:
            record["confirm"] = ""
            confirm = item.get("confirm")
            if isinstance(confirm, dict):
                when = confirm.get("when") or ""
                needed = True
                if when:
                    result, ok = self.render_text(when, ctx)
                    needed = truth(result) if ok else True
                if needed:
                    record["confirm"] = confirm.get("text") or f"{item.get('name', '')}?"

        # Step 10: the type fields.
        if itype == "toggle":
            record["on"] = is_on(entity, state)
        if itype in PIN_TYPES and isinstance(item.get("pin"), dict):
            record["pin"] = True
            left = self.pin_locked_left(item.get("id", ""))
            if left:
                record["pin_locked"] = left
        if itype == "level" and level is not None:
            record["level"] = watch_level(item, level)
        if itype == "select":
            options = select_options(item, state)
            record["options"] = options[: LIMITS["select_options"]]
            record["option"] = select_value(item, state)
        if itype == "cover":
            position = state.attributes.get("current_position") if state is not None else None
            record["position"] = whole(position)
        if count:
            record["count"] = True
        if ctx.errors:
            record["error"] = "template"
        elif not record["state"] and itype in WORD_TYPES and state is not None:
            # Step 11: the word of HA. Last, so it is only a text: the key of
            # the states map, the color and the mark come from the raw state.
            record["state"] = _cut(state_word(self.hass, state), LIMITS["state_text"])
        return record, ctx, source

    # ---------------------------------------------------------------- all items

    def _render_list(
        self,
        items: list[Any],
        snap: Snapshot,
        sources: dict[str, str],
        include_hidden: bool,
        parent_hidden: bool,
    ) -> None:
        for item in items:
            if not isinstance(item, dict) or not isinstance(item.get("id"), str):
                continue
            hidden = parent_hidden or item.get("hidden") is True
            if hidden and not include_hidden:
                continue
            item_id = item["id"]
            start = time.perf_counter()
            try:
                record, ctx, source = self.render_item(item)
            except Exception as exc:  # noqa: BLE001 - one item must not break the menu
                _LOGGER.exception("HA Menu: the render of item %s failed", item_id)
                ctx = _Ctx()
                ctx.add(exc)
                record = {"state": "", "raw": "", "color": "muted", "mark": "", "icon": "circle-small", "error": "template"}
                source = "type"
            ms = (time.perf_counter() - start) * 1000
            if hidden:
                record["hidden"] = True
            snap.records[item_id] = record
            sources[item_id] = source
            if ctx.errors:
                snap.errors[item_id] = "; ".join(ctx.errors)
            if item.get("type") == "group" and isinstance(item.get("items"), list):
                # The children have their own timings; the group time is its own fields.
                self._render_list(item["items"], snap, sources, include_hidden, hidden)
                self.finish_group(item, snap.records, sources)
            snap.timings_ms[item_id] = round(ms, 3)
            stats = self.stats.setdefault(item_id, ItemStats())
            stats.max_ms = max(stats.max_ms, ms)
            if ctx.error_class:
                stats.error_class = ctx.error_class

    def finish_group(self, group: dict[str, Any], records: dict[str, dict[str, Any]], sources: dict[str, str]) -> None:
        """The group parts that need the child records (DESIGN.md 7.2 step 7, 7.4)."""
        record = records.get(group["id"])
        if record is None or record.get("visible") is False:
            children = []
        else:
            children = [c for c in group["items"] if isinstance(c, dict) and c.get("id") in records]
        if record is not None and sources.get(group["id"]) == "type":
            icon = icons.GROUP_FALLBACK
            for child in group["items"]:
                if not isinstance(child, dict):
                    continue
                cid = child.get("id")
                if cid in records and sources.get(cid) != "type" and not records[cid].get("hidden"):
                    icon = records[cid]["icon"]
                    break
            record["icon"] = icon
        if record is not None and record.get("count"):
            on = False
            for child in children:
                crec = records[child["id"]]
                if child.get("type") != "toggle" or crec.get("visible") is False or crec.get("hidden"):
                    continue
                if crec.get("on"):
                    on = True
                    break
            record["color"] = "on" if on else "muted"

    def render_chips(self, menu: dict[str, Any], errors: dict[str, str] | None = None) -> list[dict[str, Any]]:
        """The chips of DESIGN.md 7.7: {id, icon, text, color}."""
        out: list[dict[str, Any]] = []
        for chip in menu.get("chips") or []:
            if not isinstance(chip, dict):
                continue
            ctx = _Ctx()
            icon_text, icon_ok = self.render_text(chip.get("icon") or "", ctx)
            text, text_ok = self.render_text(chip.get("text") or "", ctx)
            color_text, color_ok = self.render_text(chip.get("color") or "", ctx)
            name = icons.font_name(icon_text) if icon_ok else None
            if ctx.errors:
                entry = {"id": chip.get("id"), "icon": name or "", "text": "", "color": "muted", "error": "template"}
                if errors is not None:
                    errors[str(chip.get("id"))] = "; ".join(ctx.errors)
            else:
                color = color_text.strip() if color_ok else ""
                entry = {
                    "id": chip.get("id"),
                    "icon": name or "",
                    "text": _cut(text.strip(), LIMITS["chip_text"]),
                    "color": color if color in COLORS else "muted",
                }
            out.append(entry)
        return out

    def render_card_title(self, menu: dict[str, Any], errors: dict[str, str] | None = None) -> str:
        """The card title: "" when it fails (the card shows "HA Menu")."""
        card = menu.get("card") or {}
        title = card.get("title") or ""
        ctx = _Ctx()
        text, ok = self.render_text(title, ctx)
        if not ok:
            if errors is not None:
                errors["card.title"] = "; ".join(ctx.errors)
            return ""
        return _cut(text, LIMITS["card_title"])

    def render_menu(self, menu: dict[str, Any], rev: str, include_hidden: bool = False) -> Snapshot:
        """Render all records, the chips and the card title, with no cache.

        include_hidden: for ha_menu/preview (step 2): hidden items and the
        children of hidden groups get records with "hidden": true.
        """
        snap = Snapshot(rev=rev, at=clock.monotonic(), records={}, chips=[], card_title="")
        sources: dict[str, str] = {}
        self._render_list(menu.get("items") or [], snap, sources, include_hidden, False)
        snap.chips = self.render_chips(menu, snap.errors)
        snap.card_title = self.render_card_title(menu, snap.errors)
        return snap

    def phone_snapshot(self, menu: dict[str, Any], rev: str) -> Snapshot:
        """The shared 2 s cache of DESIGN.md 7.5, keyed by rev."""
        cache = self._cache
        if cache is not None and cache.rev == rev and clock.monotonic() - cache.at < CACHE_LIFE_S:
            return cache
        self._cache = self.render_menu(menu, rev)
        return self._cache

    def render_fresh(self, item: dict[str, Any], rev: str) -> dict[str, Any]:
        """Render one item with no cache, and put the record into the cache (call)."""
        start = time.perf_counter()
        try:
            record, ctx, _source = self.render_item(item)
        except Exception:  # noqa: BLE001
            _LOGGER.exception("HA Menu: the render of item %s failed", item.get("id"))
            record = {"state": "", "raw": "", "color": "muted", "mark": "", "icon": "circle-small", "error": "template"}
            ctx = _Ctx()
        stats = self.stats.setdefault(item["id"], ItemStats())
        stats.max_ms = max(stats.max_ms, (time.perf_counter() - start) * 1000)
        if ctx.error_class:
            stats.error_class = ctx.error_class
        cache = self._cache
        if cache is not None and cache.rev == rev and item["id"] in cache.records:
            cache.records[item["id"]] = record
        return record


# ---------------------------------------------------------------- answers


def static_fields(item: dict[str, Any], arev_key: bytes) -> dict[str, Any]:
    """The static fields of an item in the MENU answer (DESIGN.md 7.7)."""
    itype = item.get("type")
    out: dict[str, Any] = {"id": item["id"], "type": itype, "name": item.get("name", "")}
    if itype in AREV_TYPES:
        out["arev"] = item_arev(item, arev_key)
    if itype in EXIT_TYPES and item.get("exit") is True:
        out["exit"] = True
    if itype == "group":
        out["title"] = item.get("title") or item.get("name", "")
    if itype == "cover":
        out["buttons"] = cover_buttons(item)
    if itype == "app" and isinstance(item.get("app"), dict):
        out["app"] = {"target": item["app"].get("target")}
    if itype == "info" and item.get("history") is True:
        out["history"] = True
    return out


def menu_items(items: list[Any], records: dict[str, dict[str, Any]], arev_key: bytes) -> list[dict[str, Any]]:
    """The item list of the MENU answer: static fields plus the record, no hidden item."""
    out: list[dict[str, Any]] = []
    for item in items:
        if not isinstance(item, dict) or item.get("hidden") is True:
            continue
        record = records.get(item.get("id"))
        if record is None:
            continue
        entry = static_fields(item, arev_key)
        entry.update(record)
        if item.get("type") == "group":
            entry["items"] = menu_items(item.get("items") or [], records, arev_key)
        out.append(entry)
    return out


def card_tiles(menu: dict[str, Any], records: dict[str, dict[str, Any]]) -> list[str]:
    """card.tiles: only ids that the answer has."""
    tiles = (menu.get("card") or {}).get("tiles") or []
    return [t for t in tiles if isinstance(t, str) and t in records]


def card_select(menu: dict[str, Any], records: dict[str, dict[str, Any]]) -> str:
    """card.select: the id when the answer has it, else "" (DESIGN.md 7.7)."""
    select = (menu.get("card") or {}).get("select") or ""
    return select if isinstance(select, str) and select in records else ""


def phone_item(menu: dict[str, Any], item_id: str) -> dict[str, Any] | None:
    """The item of an id, when the phone may see it (not hidden, no hidden parent)."""
    for item, _path, _level, parents in walk(menu.get("items") or []):
        if item.get("id") == item_id:
            return None if is_hidden(item, parents) else item
    return None


__all__ = [
    "Renderer",
    "Snapshot",
    "card_select",
    "card_tiles",
    "menu_items",
    "phone_item",
    "static_fields",
    "truth",
]
