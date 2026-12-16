"""The menu schema (DESIGN.md 6): probatio for the JSON types, then a second pass.

validate() gives (errors, warnings). Each entry is
{"path": "items[2].items[0].name", "code": "too_long", "message": "..."}.
The functions never change the menu: rev and arev hash the menu as saved.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
import hashlib
import hmac
import json
import re
from typing import Any

import probatio as vol

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import TemplateError
from homeassistant.helpers.template import Template, is_template_string

from . import icons
from .const import (
    COLORS,
    COVER_BUTTONS,
    HISTORY_DOMAINS,
    LIMITS,
    MARKS,
    RE_ACTION,
    RE_ENTITY,
    RE_ID,
    RE_PIN_FIELD,
    STATES_TEXT_MAX,
    TAP_DEPTH_MAX,
    TYPES,
)
from .domains import (
    SELECT_DOMAINS,
    SYSTEM_APPS,
    TYPE_DOMAINS,
    domain_of,
    select_options,
)

Issue = dict[str, str]

# ---------------------------------------------------------------- rev, arev

ACTION_FIELDS = ("type", "entity", "mode", "tap", "buttons", "level", "app")


def canonical(obj: Any) -> bytes:
    """Canonical JSON of DESIGN.md 6.8."""
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def menu_rev(menu: dict[str, Any]) -> str:
    """The menu rev: 12 hex characters."""
    return hashlib.sha256(canonical(menu)).hexdigest()[:12]


def item_arev(item: dict[str, Any], key: bytes) -> str:
    """The action rev of one item: 8 hex characters over its action fields.

    A keyed hash (HMAC-SHA256) with the random key of the installation
    (SecretsStore.arev_key, DESIGN.md 6.8). Without the key, a phone cannot
    test guesses of a secret in tap.data against the arev of the MENU answer.
    """
    if not key:
        raise ValueError("arev needs the key of the installation")
    fields: dict[str, Any] = {k: item[k] for k in ACTION_FIELDS if k in item}
    pin = item.get("pin")
    if isinstance(pin, dict):
        fields["pin"] = {k: pin[k] for k in ("mode", "field") if k in pin}
    return hmac.new(key, canonical(fields), hashlib.sha256).hexdigest()[:8]


# ---------------------------------------------------------------- walking


def walk(
    items: list[Any], path: str = "items", level: int = 1, parents: tuple[dict[str, Any], ...] = ()
) -> Iterator[tuple[dict[str, Any], str, int, tuple[dict[str, Any], ...]]]:
    """Yield (item, path, list level, parent groups) for each item, parents first."""
    for i, item in enumerate(items if isinstance(items, list) else []):
        if not isinstance(item, dict):
            continue
        p = f"{path}[{i}]"
        yield item, p, level, parents
        if item.get("type") == "group" and isinstance(item.get("items"), list):
            yield from walk(item["items"], f"{p}.items", level + 1, (*parents, item))


# Fields that HA Menu no longer has. Old data can still hold them: the store
# migration and the import drop them (DESIGN.md 6.1, 6.9). A load never fails for them.
REMOVED_FIELDS = ("emoji_marks",)


def drop_removed_fields(menu: Any) -> list[str]:
    """Remove REMOVED_FIELDS from each item of the menu, in place. Return their paths."""
    dropped: list[str] = []
    if not isinstance(menu, dict):
        return dropped
    for item, path, _level, _parents in walk(menu.get("items")):
        for key in REMOVED_FIELDS:
            if key in item:
                del item[key]
                dropped.append(f"{path}.{key}")
    return dropped


def fix_icons(menu: Any) -> list[Issue]:
    """Change the static icons that the font does not have, in place (DESIGN.md 6.1, 6.9).

    A removed name of icons.REMOVED_ICONS gets its new name (code
    `icon_replaced`). Another name that is not in the font gets "" (automatic,
    7.4; code `icon_unknown`). A template, "" and a value that is not a string
    do not change. Returns one warning for each change. The load and the import
    use it, so an old icon name never makes the whole menu fail. A save still
    refuses a static icon that is not in the font (`bad_icon`).
    """
    issues: list[Issue] = []
    if not isinstance(menu, dict):
        return issues
    objs: list[tuple[dict[str, Any], str]] = []
    chips = menu.get("chips")
    for i, chip in enumerate(chips if isinstance(chips, list) else []):
        if isinstance(chip, dict):
            objs.append((chip, f"chips[{i}]"))
    objs.extend((item, path) for item, path, _level, _parents in walk(menu.get("items")))
    for obj, path in objs:
        value = obj.get("icon")
        if not isinstance(value, str) or value == "" or is_template_string(value):
            continue
        if icons.font_name(value) is not None:
            continue
        name = value.strip()
        new = icons.REMOVED_ICONS.get(name[4:]) if name.startswith("mdi:") else None
        if new is not None:
            obj["icon"] = f"mdi:{new}"
            issues.append(
                {
                    "path": f"{path}.icon",
                    "code": "icon_replaced",
                    "message": f"The watch font has no icon {name} now. HA Menu uses mdi:{new}",
                }
            )
        else:
            obj["icon"] = ""
            issues.append(
                {
                    "path": f"{path}.icon",
                    "code": "icon_unknown",
                    "message": f"The watch font has no icon {name[:60]}. The watch shows the default icon",
                }
            )
    return issues


# The emoji check (DESIGN.md 6.4): the watch font has no emoji. A simple check
# of the emoji and pictograph blocks, plus the variation selector U+FE0F.
_EMOJI = re.compile(
    "["
    "\U0001F000-\U0001FAFF"  # mahjong ... symbols and pictographs extended-A
    "\u2300-\u23FF"  # miscellaneous technical (watch, hourglass, pause)
    "\u2600-\u27BF"  # miscellaneous symbols, dingbats
    "\u2B00-\u2BFF"  # arrows and stars
    "\uFE0F"  # variation selector 16 (emoji style)
    "]"
)


def has_emoji(text: Any) -> bool:
    """True when the text holds an emoji or a pictograph."""
    return isinstance(text, str) and _EMOJI.search(text) is not None


def is_hidden(item: dict[str, Any], parents: tuple[dict[str, Any], ...]) -> bool:
    """True when the item or a parent group is hidden."""
    return item.get("hidden") is True or any(p.get("hidden") is True for p in parents)


def find_item(menu: dict[str, Any], item_id: str) -> tuple[dict[str, Any], tuple[dict[str, Any], ...]] | None:
    """Return (item, parents) of an id, at any level, or None."""
    for item, _path, _level, parents in walk(menu.get("items", [])):
        if item.get("id") == item_id:
            return item, parents
    return None


def template_fields(menu: dict[str, Any]) -> Iterator[tuple[str, str]]:
    """Yield (path, text) of each field that may hold a template (DESIGN.md 6.2, 6.4)."""
    for i, chip in enumerate(menu.get("chips") or []):
        if isinstance(chip, dict):
            for key in ("icon", "text", "color"):
                if isinstance(chip.get(key), str):
                    yield f"chips[{i}].{key}", chip[key]
    card = menu.get("card")
    if isinstance(card, dict) and isinstance(card.get("title"), str):
        yield "card.title", card["title"]
    for item, path, _level, _parents in walk(menu.get("items", [])):
        for key in ("icon", "visible", "state", "color"):
            if isinstance(item.get(key), str):
                yield f"{path}.{key}", item[key]
        confirm = item.get("confirm")
        if isinstance(confirm, dict) and isinstance(confirm.get("when"), str):
            yield f"{path}.confirm.when", confirm["when"]
        tap = item.get("tap")
        if isinstance(tap, dict):
            for key in ("target", "data"):
                if key in tap:
                    yield from _tap_strings(tap[key], f"{path}.tap.{key}")


def _tap_strings(value: Any, path: str, depth: int = 0) -> Iterator[tuple[str, str]]:
    if isinstance(value, str):
        yield path, value
    elif isinstance(value, dict) and depth <= TAP_DEPTH_MAX:
        for k, v in value.items():
            yield from _tap_strings(v, f"{path}.{k}", depth + 1)
    elif isinstance(value, list) and depth <= TAP_DEPTH_MAX:
        for i, v in enumerate(value):
            yield from _tap_strings(v, f"{path}[{i}]", depth + 1)


def _depth(value: Any) -> int:
    """Nesting depth of lists and objects; a scalar is 0."""
    if isinstance(value, dict):
        return 1 + max((_depth(v) for v in value.values()), default=0)
    if isinstance(value, list):
        return 1 + max((_depth(v) for v in value), default=0)
    return 0


# ---------------------------------------------------------------- probatio schemas

_NUMBER = vol.Any(int, float)

TOP_SCHEMA = vol.Schema(
    {
        vol.Required("version"): int,
        vol.Optional("title"): str,
        vol.Optional("chips"): list,
        vol.Optional("card"): {vol.Optional("tiles"): [str], vol.Optional("title"): str, vol.Optional("select"): str},
        vol.Required("items"): list,
    },
    extra=vol.ALLOW_EXTRA,
)

CHIP_SCHEMA = vol.Schema(
    {
        vol.Required("id"): str,
        vol.Optional("icon"): str,
        vol.Required("text"): str,
        vol.Optional("color"): str,
    },
    extra=vol.ALLOW_EXTRA,
)

ITEM_SCHEMA = vol.Schema(
    {
        vol.Required("id"): str,
        vol.Required("type"): str,
        vol.Required("name"): str,
        vol.Optional("icon"): str,
        vol.Optional("hidden"): bool,
        vol.Optional("visible"): str,
        vol.Optional("entity"): str,
        vol.Optional("state"): str,
        vol.Optional("states"): {
            str: {vol.Optional("text"): str, vol.Optional("color"): str, vol.Optional("mark"): str}
        },
        vol.Optional("color"): str,
        vol.Optional("confirm"): {vol.Optional("text"): str, vol.Optional("when"): str},
        vol.Optional("pin"): {vol.Required("mode"): str, vol.Optional("field"): str},
        vol.Optional("exit"): bool,
        vol.Optional("tap"): {
            vol.Required("action"): str,
            vol.Optional("target"): dict,
            vol.Optional("data"): dict,
        },
        vol.Optional("history"): bool,
        vol.Optional("items"): list,
        vol.Optional("title"): str,
        vol.Optional("buttons"): [str],
        vol.Optional("mode"): str,
        vol.Optional("level"): {
            vol.Optional("min"): _NUMBER,
            vol.Optional("max"): _NUMBER,
            vol.Optional("step"): _NUMBER,
            vol.Optional("unit"): str,
        },
        vol.Optional("app"): {vol.Required("target"): str},
    },
    extra=vol.ALLOW_EXTRA,
)

# The types that may have each field (DESIGN.md 6.4). Not listed: all types.
FIELD_TYPES: dict[str, tuple[str, ...]] = {
    "entity": ("toggle", "cover", "level", "select", "action", "info"),
    "state": ("action", "toggle", "info", "group", "cover", "level", "select"),
    "states": ("action", "toggle", "info", "cover", "select"),
    "color": ("action", "toggle", "info", "group", "cover", "level", "select"),
    "confirm": ("action", "toggle", "cover"),
    "pin": ("action", "toggle", "cover"),
    "exit": ("action", "toggle", "cover", "level", "select"),
    "tap": ("action",),
    "history": ("info",),
    "items": ("group",),
    "title": ("group",),
    "buttons": ("cover",),
    "mode": ("select",),
    "level": ("level",),
    "app": ("app",),
}
ALL_TYPE_FIELDS = ("id", "type", "name", "icon", "hidden", "visible")
KNOWN_FIELDS = set(ALL_TYPE_FIELDS) | set(FIELD_TYPES)
ENTITY_REQUIRED = ("toggle", "cover", "level", "select")
TARGET_KEYS = ("entity_id", "device_id", "area_id", "floor_id", "label_id")

# The warning code_not_checked of 6.5, by the domain of the entity or the action.
CODE_NOT_CHECKED = {
    "lock": (
        "This lock has no code format, so HA may not check the code: any digits can unlock it, "
        'and the 5-try lockout does not start. Use the mode "HA Menu checks the PIN".'
    ),
    "alarm_control_panel": (
        "This alarm panel has no code format, so HA may not check the code: any digits can disarm it, "
        'and the 5-try lockout does not start. Use the mode "HA Menu checks the PIN".'
    ),
}
CODE_DOMAINS = tuple(CODE_NOT_CHECKED)


def _path(base: str, parts: list[Any]) -> str:
    out = base
    for part in parts:
        if isinstance(part, int):
            out += f"[{part}]"
        else:
            out = f"{out}.{part}" if out else str(part)
    return out


def _schema_errors(schema: vol.Schema, value: Any, base: str, errors: list[Issue]) -> set[str]:
    """Run a probatio schema. Add its errors; return the top keys that failed."""
    bad: set[str] = set()
    try:
        schema(value)
    except vol.MultipleInvalid as err:
        for sub in err.errors:
            parts = [p if isinstance(p, int) else str(p) for p in sub.path]
            code = "required" if isinstance(sub, vol.RequiredFieldInvalid) else "bad_type"
            errors.append(_issue(_path(base, parts), code, str(sub.msg)))
            if parts:
                bad.add(str(parts[0]))
    except vol.Invalid as err:
        errors.append(_issue(base, "bad_type", str(err.msg)))
        bad.add("*")
    return bad


def _issue(path: str, code: str, message: str) -> Issue:
    return {"path": path, "code": code, "message": message}


# ---------------------------------------------------------------- the second pass


class _Checker:
    def __init__(
        self,
        hass: HomeAssistant | None,
        pin_is_set: Callable[[str], bool] | None,
    ) -> None:
        self.hass = hass
        self.pin_is_set = pin_is_set
        self.errors: list[Issue] = []
        self.warnings: list[Issue] = []
        self.ids: dict[str, str] = {}

    def err(self, path: str, code: str, message: str) -> None:
        self.errors.append(_issue(path, code, message))

    def warn(self, path: str, code: str, message: str) -> None:
        self.warnings.append(_issue(path, code, message))

    def check_id(self, value: Any, path: str) -> None:
        if not isinstance(value, str):
            return
        if not RE_ID.match(value):
            self.err(path, "bad_id", "An id is 6 characters a to z and 0 to 9")
            return
        if value in self.ids:
            self.err(path, "duplicate_id", f"The id {value} is also at {self.ids[value]}")
            return
        self.ids[value] = path

    def check_template(self, text: Any, path: str) -> None:
        if not isinstance(text, str):
            return
        if len(text) > LIMITS["template"]:
            self.err(path, "too_long", f"A template is longer than {LIMITS['template']} characters")
            return
        if self.hass is not None and is_template_string(text):
            try:
                Template(text, self.hass).ensure_valid()
            except TemplateError as exc:
                self.err(path, "template_syntax", str(exc)[:200])

    def check_emoji(self, text: Any, path: str) -> None:
        if has_emoji(text):
            self.warn(path, "emoji", "The watch cannot draw emoji")

    def check_static_icon(self, value: Any, path: str) -> None:
        if not isinstance(value, str) or value == "" or is_template_string(value):
            return
        if icons.font_name(value) is None:
            self.err(path, "bad_icon", "The icon is not mdi:<name> of the watch font")

    def check_static_color(self, value: Any, path: str) -> None:
        if not isinstance(value, str) or value == "" or is_template_string(value):
            return
        if value not in COLORS:
            self.err(path, "bad_value", "A color is ok, bad, on or muted")

    # -- top level

    def run(self, menu: Any) -> None:
        if not isinstance(menu, dict):
            self.err("", "bad_type", "The menu is not an object")
            return
        if len(canonical(menu)) > LIMITS["menu_bytes"]:
            self.err("", "too_large", f"The menu is larger than {LIMITS['menu_bytes']} bytes")
        bad = _schema_errors(TOP_SCHEMA, menu, "", self.errors)
        if "*" in bad:
            return
        for key in menu:
            if key not in ("version", "title", "chips", "card", "items"):
                self.err(key, "not_allowed_here", f"Unknown field {key}")
        if "version" not in bad and menu.get("version") != 1:
            self.err("version", "bad_value", "The version is 1")
        if "title" not in bad and len(menu.get("title", "")) > LIMITS["title"]:
            self.err("title", "too_long", f"The title is longer than {LIMITS['title']} characters")
        if "items" not in bad:
            self.check_items(menu["items"])
        if "chips" not in bad:
            self.check_chips(menu.get("chips") or [])
        if "card" not in bad:
            self.check_card(menu)

    def check_chips(self, chips: list[Any]) -> None:
        if len(chips) > LIMITS["chips"]:
            self.err("chips", "too_many", f"More than {LIMITS['chips']} chips")
        for i, chip in enumerate(chips):
            path = f"chips[{i}]"
            if not isinstance(chip, dict):
                self.err(path, "bad_type", "A chip is an object")
                continue
            bad = _schema_errors(CHIP_SCHEMA, chip, path, self.errors)
            for key in chip:
                if key not in ("id", "icon", "text", "color"):
                    self.err(f"{path}.{key}", "not_allowed_here", f"Unknown field {key}")
            if "id" not in bad:
                self.check_id(chip.get("id"), f"{path}.id")
            if "text" not in bad and isinstance(chip.get("text"), str) and chip["text"].strip() == "":
                self.err(f"{path}.text", "required", "A chip needs a text")
            if "text" not in bad:
                self.check_emoji(chip.get("text"), f"{path}.text")
            for key in ("icon", "text", "color"):
                if key not in bad:
                    self.check_template(chip.get(key), f"{path}.{key}")
            if "icon" not in bad:
                self.check_static_icon(chip.get("icon"), f"{path}.icon")
            if "color" not in bad:
                self.check_static_color(chip.get("color"), f"{path}.color")

    def check_card(self, menu: dict[str, Any]) -> None:
        card = menu.get("card") or {}
        for key in card:
            if key not in ("tiles", "title", "select"):
                self.err(f"card.{key}", "not_allowed_here", f"Unknown field {key}")
        title = card.get("title", "")
        if isinstance(title, str):
            if len(title) > LIMITS["card_title"]:
                self.err("card.title", "too_long", f"The card title is longer than {LIMITS['card_title']} characters")
            else:
                self.check_template(title, "card.title")
            self.check_emoji(title, "card.title")
        select = card.get("select", "")
        if isinstance(select, str) and select:
            # The item of the SELECT key on the card (DESIGN.md 6.2, 8.7):
            # the rules of a tile, but it does not have to be a tile.
            found = find_item(menu, select) if isinstance(menu.get("items"), list) else None
            if found is None:
                self.err("card.select", "bad_tile", f"No item with the id {select}")
            elif is_hidden(*found):
                self.err("card.select", "bad_tile", f"The item {select} is hidden")
        tiles = card.get("tiles") or []
        if not isinstance(tiles, list):
            return
        if len(tiles) > LIMITS["tiles"]:
            self.err("card.tiles", "too_many", f"More than {LIMITS['tiles']} tiles")
        seen: set[str] = set()
        for i, tile in enumerate(tiles):
            if not isinstance(tile, str):
                continue
            found = find_item(menu, tile) if isinstance(menu.get("items"), list) else None
            if found is None:
                self.err(f"card.tiles[{i}]", "bad_tile", f"No item with the id {tile}")
            elif is_hidden(*found):
                self.err(f"card.tiles[{i}]", "bad_tile", f"The item {tile} is hidden")
            elif tile in seen:
                self.err(f"card.tiles[{i}]", "bad_tile", f"The item {tile} is a tile 2 times")
            seen.add(tile)

    # -- items

    def check_items(self, items: list[Any], base: str = "items", level: int = 1) -> int:
        """Check one list and its groups. Return the count of items."""
        count = 0
        if len(items) > LIMITS["items_per_list"]:
            self.err(base, "too_many", f"More than {LIMITS['items_per_list']} items in one list")
        elif len(items) >= LIMITS["warn_rows"]:
            self.warn(base, "many_rows", f"{len(items)} rows in one list")
        for i, item in enumerate(items):
            path = f"{base}[{i}]"
            if not isinstance(item, dict):
                self.err(path, "bad_type", "An item is an object")
                continue
            count += 1
            self.check_item(item, path)
            if item.get("type") == "group" and isinstance(item.get("items"), list):
                if level >= LIMITS["list_levels"]:
                    self.err(path, "too_deep", f"More than {LIMITS['list_levels']} list levels")
                else:
                    count += self.check_items(item["items"], f"{path}.items", level + 1)
        if base == "items" and count > LIMITS["items_total"]:
            self.err("items", "too_many", f"More than {LIMITS['items_total']} items in the menu")
        return count

    def check_item(self, item: dict[str, Any], path: str) -> None:  # noqa: C901
        bad = _schema_errors(ITEM_SCHEMA, item, path, self.errors)
        itype = item.get("type")
        if "id" not in bad:
            self.check_id(item.get("id"), f"{path}.id")
        if "type" not in bad and itype not in TYPES:
            self.err(f"{path}.type", "bad_value", "The type is not one of the 8 types")
            return
        if "type" in bad:
            return
        for key in item:
            if key not in KNOWN_FIELDS:
                self.err(f"{path}.{key}", "not_allowed_here", f"Unknown field {key}")
            elif key in FIELD_TYPES and itype not in FIELD_TYPES[key]:
                self.err(f"{path}.{key}", "not_allowed_here", f"The type {itype} has no field {key}")
                bad.add(key)
        name = item.get("name")
        if "name" not in bad and isinstance(name, str):
            if name.strip() == "":
                self.err(f"{path}.name", "required", "The name is empty")
            elif len(name) > LIMITS["name"]:
                self.err(f"{path}.name", "too_long", f"The name is longer than {LIMITS['name']} characters")
            self.check_emoji(name, f"{path}.name")
        if "state" not in bad:
            self.check_emoji(item.get("state"), f"{path}.state")
        for key in ("icon", "visible", "state", "color"):
            if key not in bad:
                self.check_template(item.get(key), f"{path}.{key}")
        if "icon" not in bad:
            self.check_static_icon(item.get("icon"), f"{path}.icon")
        if "color" not in bad:
            self.check_static_color(item.get("color"), f"{path}.color")

        entity = item.get("entity")
        if "entity" not in bad:
            self.check_entity(item, itype, entity, path)
        if "states" not in bad and isinstance(item.get("states"), dict):
            self.check_states(item["states"], f"{path}.states")
        if "confirm" not in bad and isinstance(item.get("confirm"), dict):
            confirm = item["confirm"]
            for key in confirm:
                if key not in ("text", "when"):
                    self.err(f"{path}.confirm.{key}", "not_allowed_here", f"Unknown field {key}")
            if len(confirm.get("text", "")) > LIMITS["confirm_text"]:
                self.err(f"{path}.confirm.text", "too_long", f"The confirm text is longer than {LIMITS['confirm_text']} characters")
            self.check_template(confirm.get("when"), f"{path}.confirm.when")
            self.check_emoji(confirm.get("text"), f"{path}.confirm.text")
        if "pin" not in bad and isinstance(item.get("pin"), dict):
            self.check_pin(item, itype, f"{path}.pin")
        if itype == "action" and "tap" not in bad:
            self.check_tap(item.get("tap"), f"{path}.tap")
        if itype == "info" and item.get("history") is True and "history" not in bad:
            if domain_of(entity) not in HISTORY_DOMAINS:
                self.err(f"{path}.history", "bad_domain", "History needs a sensor, input_number or number entity")
        if itype == "group":
            if "items" not in item:
                self.err(f"{path}.items", "required", "A group needs items")
            title = item.get("title")
            if "title" not in bad and isinstance(title, str) and len(title) > LIMITS["group_title"]:
                self.err(f"{path}.title", "too_long", f"The title is longer than {LIMITS['group_title']} characters")
        if itype == "cover" and "buttons" not in bad and "buttons" in item:
            buttons = item["buttons"]
            if not buttons or any(b not in COVER_BUTTONS for b in buttons) or len(set(buttons)) != len(buttons) or [
                b for b in COVER_BUTTONS if b in buttons
            ] != buttons:
                self.err(f"{path}.buttons", "bad_value", "Buttons are a non-empty subset of open, stop, close, in this order")
        if itype == "level" and "level" not in bad and isinstance(item.get("level"), dict):
            self.check_level(item["level"], f"{path}.level")
        if itype == "app" and "app" not in bad:
            app = item.get("app")
            if not isinstance(app, dict):
                self.err(f"{path}.app", "required", "An app item needs app.target")
            else:
                for key in app:
                    if key != "target":
                        self.err(f"{path}.app.{key}", "not_allowed_here", f"Unknown field {key}")
                if app.get("target") not in SYSTEM_APPS:
                    self.err(f"{path}.app.target", "bad_value", "The app is not one of the system apps")
        if itype == "select" and "mode" not in bad and "mode" in item:
            if item["mode"] not in SELECT_DOMAINS.get(domain_of(entity), {}).get("modes", {}):
                self.err(f"{path}.mode", "bad_value", "The entity domain has no such mode")
        if itype == "select" and self.hass is not None and isinstance(entity, str):
            if len(select_options(item, self.hass.states.get(entity))) > LIMITS["select_options"]:
                self.warn(f"{path}.entity", "many_options", f"Only the first {LIMITS['select_options']} options go to the watch")

    def check_entity(self, item: dict[str, Any], itype: str, entity: Any, path: str) -> None:
        if entity is None or entity == "":
            if itype in ENTITY_REQUIRED:
                self.err(f"{path}.entity", "required", f"A {itype} item needs an entity")
            return
        if not isinstance(entity, str) or not RE_ENTITY.match(entity):
            self.err(f"{path}.entity", "bad_entity", "Not an entity id")
            return
        domains = TYPE_DOMAINS.get(itype)
        if domains is not None and domain_of(entity) not in domains:
            self.err(f"{path}.entity", "bad_domain", f"A {itype} item cannot use the domain {domain_of(entity)}")
            return
        if self.hass is not None and self.hass.states.get(entity) is None:
            self.warn(f"{path}.entity", "entity_missing", f"{entity} does not exist now")

    def check_states(self, states: dict[str, Any], path: str) -> None:
        if len(states) > LIMITS["states_keys"]:
            self.err(path, "too_many", f"More than {LIMITS['states_keys']} states")
        for key, value in states.items():
            vpath = f"{path}.{key}"
            if not isinstance(value, dict):
                continue
            for k in value:
                if k not in ("text", "color", "mark"):
                    self.err(f"{vpath}.{k}", "not_allowed_here", f"Unknown field {k}")
            if len(value.get("text", "")) > STATES_TEXT_MAX:
                self.err(f"{vpath}.text", "too_long", f"The text is longer than {STATES_TEXT_MAX} characters")
            self.check_emoji(value.get("text"), f"{vpath}.text")
            if "color" in value and value["color"] not in COLORS:
                self.err(f"{vpath}.color", "bad_value", "A color is ok, bad, on or muted")
            if "mark" in value and value["mark"] not in MARKS:
                self.err(f"{vpath}.mark", "bad_value", "A mark is lock, lock-open, pause or empty")

    def check_pin(self, item: dict[str, Any], itype: str, path: str) -> None:
        pin = item["pin"]
        for key in pin:
            if key not in ("mode", "field"):
                self.err(f"{path}.{key}", "not_allowed_here", f"Unknown field {key}")
        mode = pin.get("mode")
        if mode not in ("check", "code"):
            self.err(f"{path}.mode", "bad_value", "The PIN mode is check or code")
            return
        if mode == "code":
            if not (itype == "action" or (itype == "toggle" and domain_of(item.get("entity")) == "lock")):
                self.err(f"{path}.mode", "not_allowed_here", "Mode code is only for an action item or a lock toggle")
            field = pin.get("field", "code")
            if not isinstance(field, str) or not RE_PIN_FIELD.match(field):
                self.err(f"{path}.field", "bad_value", "The field is a name of a to z, 0 to 9 and _")
        elif "field" in pin:
            self.err(f"{path}.field", "not_allowed_here", "Only mode code has a field")
        if mode == "check" and self.pin_is_set is not None and isinstance(item.get("id"), str):
            if not self.pin_is_set(item["id"]):
                self.warn(path, "pin_not_set", "Set the PIN of this item")
        if mode == "code":
            self.check_code_format(item, itype, f"{path}.mode")

    def check_code_format(self, item: dict[str, Any], itype: str, path: str) -> None:
        """The warning code_not_checked of 6.5: HA may not check the code of this entity.

        A lock toggle, or an action on one lock or alarm panel. The entity must
        exist and have no code_format. A template target or more entities: no check.
        """
        if self.hass is None:
            return
        entity: Any = None
        domain = ""
        if itype == "toggle":
            entity = item.get("entity")
            domain = domain_of(entity)
        elif itype == "action":
            tap = item.get("tap")
            action = tap.get("action") if isinstance(tap, dict) else None
            target = tap.get("target") if isinstance(tap, dict) else None
            if not isinstance(action, str) or not isinstance(target, dict):
                return
            domain = action.split(".", 1)[0]
            entity = target.get("entity_id")
            if isinstance(entity, list) and len(entity) == 1:
                entity = entity[0]
        if domain not in CODE_DOMAINS or not isinstance(entity, str) or not RE_ENTITY.match(entity):
            return
        state = self.hass.states.get(entity)
        if state is None or state.attributes.get("code_format") is not None:
            return
        self.warn(path, "code_not_checked", CODE_NOT_CHECKED[domain])

    def check_tap(self, tap: Any, path: str) -> None:
        if not isinstance(tap, dict):
            self.err(path, "required", "An action item needs tap")
            return
        for key in tap:
            if key not in ("action", "target", "data"):
                self.err(f"{path}.{key}", "not_allowed_here", f"Unknown field {key}")
        action = tap.get("action")
        if isinstance(action, str) and not RE_ACTION.match(action):
            self.err(f"{path}.action", "bad_action", "The action is <domain>.<service>")
        target = tap.get("target")
        if isinstance(target, dict):
            for key in target:
                if key not in TARGET_KEYS:
                    self.err(f"{path}.target.{key}", "not_allowed_here", f"A target has no key {key}")
        size = len(canonical({"target": tap.get("target", {}), "data": tap.get("data", {})}))
        if size > LIMITS["tap_bytes"]:
            self.err(path, "too_large", f"target and data are larger than {LIMITS['tap_bytes']} bytes")
        for key in ("target", "data"):
            value = tap.get(key)
            if isinstance(value, dict):
                for k, v in value.items():
                    if _depth(v) > TAP_DEPTH_MAX:
                        self.err(f"{path}.{key}.{k}", "too_deep", f"More than {TAP_DEPTH_MAX} levels")
                for spath, text in _tap_strings(value, f"{path}.{key}"):
                    self.check_template(text, spath)

    def check_level(self, level: dict[str, Any], path: str) -> None:
        for key in level:
            if key not in ("min", "max", "step", "unit"):
                self.err(f"{path}.{key}", "not_allowed_here", f"Unknown field {key}")
        for key in ("min", "max", "step"):
            if isinstance(level.get(key), bool):
                self.err(f"{path}.{key}", "bad_type", "A number is needed")
                return
        lo, hi, step = level.get("min"), level.get("max"), level.get("step")
        if lo is not None and hi is not None and not lo < hi:
            self.err(path, "bad_value", "min must be less than max")
        if step is not None and not step > 0:
            self.err(f"{path}.step", "bad_value", "step must be more than 0")


def validate(
    menu: Any,
    hass: HomeAssistant | None = None,
    pin_is_set: Callable[[str], bool] | None = None,
) -> tuple[list[Issue], list[Issue]]:
    """Validate a menu. Return (errors, warnings).

    With hass: template syntax, entity_missing and many_options too.
    With pin_is_set: the warning pin_not_set.
    """
    checker = _Checker(hass, pin_is_set)
    checker.run(menu)
    return checker.errors, checker.warnings


# The errors of a menu that the page cannot draw: a wrong JSON type, or an item
# that has no usable id or type (DESIGN.md 6.1). The page has no control for the
# `version` of the menu, so a menu of another version goes the way of the file too.
SHAPE_CODES = ("bad_type", "bad_id", "duplicate_id")


def can_repair(errors: list[Issue]) -> bool:
    """True when the page can open a menu with these errors as a draft."""
    return not any(
        e["code"] in SHAPE_CODES
        or (e["code"] == "required" and (e["path"].endswith((".id", ".type")) or e["path"] == "items"))
        or (e["code"] == "bad_value" and e["path"] == "version")
        for e in errors
    )


async def async_template_time_check(
    hass: HomeAssistant, menu: dict[str, Any], limit_s: float
) -> list[Issue]:
    """The template time check on save (DESIGN.md 7.5): slow_template warnings.

    tap.target and tap.data get the variables of the call (7.2), with an empty
    user: the render is the same, and no "undefined" warning goes to the log.
    """
    warnings: list[Issue] = []
    ids = {path: item.get("id", "") for item, path, *_ in walk(menu.get("items", []))}
    for path, text in template_fields(menu):
        if not is_template_string(text):
            continue
        variables = None
        if ".tap." in path:
            variables = {"item_id": ids.get(path.split(".tap.", 1)[0], ""), "user_id": "", "user_name": ""}
        try:
            slow = await Template(text, hass).async_render_will_timeout(limit_s, variables)
        except TemplateError:
            continue
        if slow:
            warnings.append(_issue(path, "slow_template", f"The template takes more than {limit_s} s"))
    return warnings


def slow_texts(menu: Any, warnings: list[Issue]) -> frozenset[str]:
    """The template texts at the paths of the slow_template warnings (DESIGN.md 7.5)."""
    paths = {w["path"] for w in warnings if w.get("code") == "slow_template"}
    if not paths or not isinstance(menu, dict):
        return frozenset()
    return frozenset(text for path, text in template_fields(menu) if path in paths)


async def async_validate(
    hass: HomeAssistant,
    menu: Any,
    limit_s: float,
    pin_is_set: Callable[[str], bool] | None = None,
) -> tuple[list[Issue], list[Issue]]:
    """validate() plus the template time check, when the menu has no errors."""
    errors, warnings = validate(menu, hass, pin_is_set)
    if not errors:
        warnings += await async_template_time_check(hass, menu, limit_s)
    return errors, warnings
