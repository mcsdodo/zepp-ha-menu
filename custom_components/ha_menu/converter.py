"""Import (DESIGN.md 6.9) and the GarminHomeAssistant converter (DESIGN.md 10).

The import never saves. It gives {menu, format, notes, diff}: the panel
shows the diff and the notes, then saves with ha_menu/menu/save.

The converter runs once. The house icon rules of the old app (icons.js)
run here only: the runtime has no house rules (DESIGN.md 7.4, 10.1).
"""

from __future__ import annotations

import copy
import re
import secrets
import string
from typing import Any

from homeassistant.core import HomeAssistant

from . import icons
from .const import EMPTY_MENU, LIMITS, RE_ACTION, RE_ENTITY, RE_ID
from .domains import TOGGLE_DOMAINS, domain_of
from .emoji import has_emoji
from .schema import TARGET_KEYS, Issue, canonical, validate, walk

ID_CHARS = string.ascii_lowercase + string.digits

Note = dict[str, str]


class ImportFailed(Exception):
    """The file cannot be imported. `errors` has the validation entries."""

    def __init__(self, message: str, errors: list[Issue] | None = None) -> None:
        super().__init__(message)
        self.errors = errors or []


def new_id(taken: set[str]) -> str:
    """A new item or chip id (DESIGN.md 2) that is not in `taken`. Adds it."""
    while True:
        value = "".join(secrets.choice(ID_CHARS) for _ in range(6))
        if value not in taken:
            taken.add(value)
            return value


def _chips(menu: dict[str, Any]) -> list[Any]:
    """The chips list, or [] for a value of another type (validate() reports it)."""
    chips = menu.get("chips")
    return chips if isinstance(chips, list) else []


def menu_ids(menu: dict[str, Any] | None) -> set[str]:
    """All item and chip ids of a menu."""
    if not isinstance(menu, dict):
        return set()
    ids = {item["id"] for item, *_ in walk(menu.get("items") or []) if isinstance(item.get("id"), str)}
    for chip in _chips(menu):
        if isinstance(chip, dict) and isinstance(chip.get("id"), str):
            ids.add(chip["id"])
    return ids


# ---------------------------------------------------------------- format detection

_GARMIN_TYPES = ("template", "tap")


def _garmin_signal(items: Any, depth: int = 0) -> bool:
    """True when an item (at any level) has tap_action, content or a Garmin type."""
    if not isinstance(items, list) or depth > 10:
        return False
    for item in items:
        if not isinstance(item, dict):
            continue
        if "tap_action" in item or "content" in item or item.get("type") in _GARMIN_TYPES:
            return True
        if _garmin_signal(item.get("items"), depth + 1):
            return True
    return False


def _entity_ids(value: Any) -> bool:
    """True for an entity id or a list of entity ids (a string with one dot)."""
    values = value if isinstance(value, list) else [value]
    return bool(values) and all(isinstance(v, str) and v.count(".") == 1 and "{" not in v for v in values)


def detect_format(data: Any) -> str | None:
    """The format of an import file: "ha_menu", "garmin" or None (DESIGN.md 6.9)."""
    if not isinstance(data, dict):
        return None
    if data.get("format") == "ha_menu":
        return "ha_menu"
    if "format" in data or not isinstance(data.get("items"), list):
        return None
    schema = data.get("$schema")
    if isinstance(schema, str) and "garminhomeassistant" in schema.lower():
        return "garmin"
    if _garmin_signal(data["items"]):
        return "garmin"
    return None


# ---------------------------------------------------------------- the icon rules of icons.js


def _object_of(entity_or_service: str) -> str:
    return entity_or_service.split(".", 1)[1] if "." in entity_or_service else ""


def _has_word(object_id: str, word: str) -> bool:
    """A word of an object id: "tv_mode", "living_tv", "tv"."""
    return word in re.split(r"[^a-z0-9]+", object_id)


def house_icon(entity: str, service: str) -> str | None:
    """The rules of the old ha-app/app/shared/icons.js rowIcon, for one row.

    The same order as icons.js. None: no rule matches (the old 'circle-small').
    """
    entity = entity.lower()
    service = service.lower()
    domains = (domain_of(entity), domain_of(service))
    objects = (_object_of(entity), _object_of(service))

    def word(w: str) -> bool:
        return any(_has_word(o, w) for o in objects)

    if "cover" in domains:
        return "garage"
    if domain_of(entity) == "lock":
        return "car"
    if domain_of(entity) == "camera" or domain_of(service) == "dahua" or word("door"):
        return "door"
    if "media_player" in domains or word("tv"):
        return "television"
    if word("pc"):
        return "desktop-tower"
    if "light" in domains or "switch" in domains:
        return "lightbulb"
    return None


# ---------------------------------------------------------------- Garmin converter


class GarminConverter:
    """Converts one GarminHomeAssistant menu.json (DESIGN.md 10.1)."""

    def __init__(self, hass: HomeAssistant | None, taken_ids: set[str]) -> None:
        self.hass = hass
        self.taken = set(taken_ids)
        self.notes: list[Note] = []
        self.total = 0
        # Per converted item id: "attr" (the entity icon attribute), "rule"
        # (a house rule), or None. The group icon rule reads it.
        self.icon_source: dict[str, str | None] = {}

    def note(self, path: str, text: str) -> None:
        self.notes.append({"path": path, "text": text})

    def _attr_icon(self, entity: str | None) -> bool:
        """The entity has an icon attribute that is an MDI name of the font."""
        if not entity or self.hass is None:
            return False
        state = self.hass.states.get(entity)
        return state is not None and icons.font_name(state.attributes.get("icon")) is not None

    def convert(self, data: dict[str, Any]) -> dict[str, Any]:
        menu = copy.deepcopy(EMPTY_MENU)
        if "$schema" in data:
            self.note("$schema", "$schema is dropped")
        title = data.get("title")
        if isinstance(title, str) and title.strip():
            title = title.strip()
            if len(title) > LIMITS["title"]:
                self.note("title", f"The title is cut to {LIMITS['title']} characters")
            menu["title"] = title[: LIMITS["title"]].rstrip()
        menu["items"] = self.convert_list(data.get("items") or [], "items", 1)
        menu["card"]["tiles"] = [i["id"] for i in menu["items"] if not i.get("hidden")][: LIMITS["tiles"]]
        return menu

    def convert_list(self, items: list[Any], path: str, level: int) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for i, raw in enumerate(items):
            ipath = f"{path}[{i}]"
            if len(out) >= LIMITS["items_per_list"]:
                self.note(ipath, f"Dropped: more than {LIMITS['items_per_list']} items in one list")
                continue
            if self.total >= LIMITS["items_total"]:
                self.note(ipath, f"Dropped: more than {LIMITS['items_total']} items in the menu")
                continue
            item = self.convert_item(raw, ipath, level)
            if item is not None:
                out.append(item)
        return out

    def convert_item(self, raw: Any, path: str, level: int) -> dict[str, Any] | None:  # noqa: C901
        if not isinstance(raw, dict):
            self.note(path, "Dropped: the item is not an object")
            return None
        gtype = raw.get("type")
        entity = raw.get("entity")
        if entity is not None and not (isinstance(entity, str) and RE_ENTITY.match(entity)):
            if entity != "":
                self.note(f"{path}.entity", "The entity is dropped: it is not an entity id")
            entity = None
        tap_action = raw.get("tap_action") if isinstance(raw.get("tap_action"), dict) else None
        action = None
        if tap_action is not None:
            value = tap_action.get("service") or tap_action.get("action")
            if isinstance(value, str) and RE_ACTION.match(value):
                action = value
        content = raw.get("content") if isinstance(raw.get("content"), str) else None

        tap: dict[str, Any] | None = None
        if gtype == "template":
            itype = "action" if action else "info"
            if not action and tap_action is not None:
                self.note(f"{path}.tap_action", "The tap action is not <domain>.<service>: the item is an info item")
        elif gtype == "tap":
            itype = "action" if action else "info"
            if not action:
                self.note(f"{path}.tap_action", "No valid tap action: the item is an info item")
        elif gtype == "toggle":
            if entity is None:
                self.note(path, "Dropped: a toggle with no entity")
                return None
            if domain_of(entity) in TOGGLE_DOMAINS:
                itype = "toggle"
            else:
                itype = "action"
                tap = {"action": f"{domain_of(entity)}.toggle", "data": {"entity_id": entity}}
                self.note(path, f"The domain {domain_of(entity)} has no turn on and turn off: the item calls {domain_of(entity)}.toggle")
        elif gtype == "group":
            if level >= LIMITS["list_levels"]:
                self.note(path, f"Dropped: more than {LIMITS['list_levels']} list levels")
                return None
            itype = "group"
        elif gtype == "info":
            itype = "info"
        else:
            self.note(path, f"Dropped: the type {gtype!r} is not known")
            return None

        self.total += 1
        item: dict[str, Any] = {"id": new_id(self.taken), "type": itype, "name": self._name(raw, entity, action, path)}
        if raw.get("enabled") is False:
            item["hidden"] = True
        if entity is not None:
            if itype == "group":
                self.note(f"{path}.entity", "A group has no entity: it is dropped")
                entity = None
            else:
                item["entity"] = entity

        # content
        if content is not None and content != "":
            if gtype in ("template", "info"):
                if len(content) > LIMITS["template"]:
                    self.note(f"{path}.content", f"The content is longer than {LIMITS['template']} characters: it is dropped")
                else:
                    item["state"] = content
                    if has_emoji(content):
                        item["emoji_marks"] = True
            else:
                self.note(f"{path}.content", "The content is dropped: the app ignores it on this type")

        # tap
        if itype == "action":
            if tap is None:
                tap = {"action": action}
                data = tap_action.get("data") if tap_action else None
                if isinstance(data, dict):
                    tap["data"] = copy.deepcopy(data)
                elif data is not None:
                    self.note(f"{path}.tap_action.data", "The data is not an object: it is dropped")
                target = tap_action.get("target") if tap_action else None
                if isinstance(target, dict):
                    kept = {k: copy.deepcopy(v) for k, v in target.items() if k in TARGET_KEYS}
                    for k in target:
                        if k not in TARGET_KEYS:
                            self.note(f"{path}.tap_action.target.{k}", f"The target key {k} is dropped")
                    if kept:
                        tap["target"] = kept
                # The old format puts the entity in data.entity_id. The action
                # editor of the panel reads the target, so the entity moves
                # there when the target has no entity_id. HA takes both.
                moved = tap.get("data", {}).get("entity_id")
                if _entity_ids(moved) and "entity_id" not in tap.get("target", {}):
                    tap.setdefault("target", {})["entity_id"] = tap["data"].pop("entity_id")
                    if not tap["data"]:
                        del tap["data"]
            item["tap"] = tap

        # confirm and pin of the tap action
        if tap_action is not None:
            confirm = tap_action.get("confirm")
            if confirm is not None and confirm is not False and confirm != "":
                if gtype == "toggle":
                    self.note(f"{path}.tap_action.confirm", "The confirm is dropped: the app ignores it on a toggle")
                elif itype != "action":
                    self.note(f"{path}.tap_action.confirm", "The confirm is dropped: the item has no action")
                elif confirm is True:
                    item["confirm"] = {}
                elif isinstance(confirm, str):
                    text = confirm.strip()
                    if len(text) > LIMITS["confirm_text"]:
                        self.note(f"{path}.tap_action.confirm", f"The confirm text is cut to {LIMITS['confirm_text']} characters")
                    item["confirm"] = {"text": text[: LIMITS["confirm_text"]].rstrip()}
                else:
                    self.note(f"{path}.tap_action.confirm", "The confirm is not a text or true: it is dropped")
            if "pin" in tap_action:
                self.note(f"{path}.tap_action.pin", "The PIN is dropped: the app ignores it now")

        # group
        if itype == "group":
            title = raw.get("title")
            if isinstance(title, str) and title.strip():
                title = title.strip()
                if len(title) > LIMITS["group_title"]:
                    self.note(f"{path}.title", f"The title is cut to {LIMITS['group_title']} characters")
                item["title"] = title[: LIMITS["group_title"]].rstrip()
            children = raw.get("items") if isinstance(raw.get("items"), list) else []
            item["items"] = self.convert_list(children, f"{path}.items", level + 1)

        self._icon(item, entity, action or "")
        return item

    def _name(self, raw: dict[str, Any], entity: str | None, action: str | None, path: str) -> str:
        name = raw.get("name")
        name = name.strip() if isinstance(name, str) else ""
        if not name:
            name = _object_of(entity) if entity else ""
            if not name:
                name = _object_of(action) if action else "Item"
            self.note(f"{path}.name", f"No name: the name is {name[: LIMITS['name']]}")
        if len(name) > LIMITS["name"]:
            self.note(f"{path}.name", f"The name is cut to {LIMITS['name']} characters")
            name = name[: LIMITS["name"]].rstrip()
        return name

    def _icon(self, item: dict[str, Any], entity: str | None, service: str) -> None:
        """The icon rule of the converter (DESIGN.md 10.1)."""
        if item["type"] == "group":
            # The icon of the first child that has one. A child icon from its
            # entity attribute gives "": the runtime group rule (7.4) then
            # takes the same icon.
            source: str | None = None
            icon = ""
            for child in item["items"]:
                child_source = self.icon_source.get(child["id"])
                if child_source == "attr":
                    source = "attr"
                    break
                if child_source == "rule":
                    source = "rule"
                    icon = child["icon"]
                    break
            item["icon"] = icon
            self.icon_source[item["id"]] = source
            return
        if self._attr_icon(entity):
            item["icon"] = ""
            self.icon_source[item["id"]] = "attr"
            return
        name = house_icon(entity or "", service)
        if name is not None and name in icons.names():
            item["icon"] = f"mdi:{name}"
            self.icon_source[item["id"]] = "rule"
        else:
            item["icon"] = ""
            self.icon_source[item["id"]] = None


# ---------------------------------------------------------------- own format


def _own_menu(data: dict[str, Any], taken: set[str], notes: list[Note]) -> dict[str, Any]:
    """The menu of an own export file. Duplicate ids: the second one gets a new id."""
    menu = data.get("menu") if data.get("format") == "ha_menu" else data
    if not isinstance(menu, dict):
        raise ImportFailed("The file has no menu")
    menu = copy.deepcopy(menu)
    seen: set[str] = set()
    all_ids = taken | menu_ids(menu)

    def fix(obj: dict[str, Any], path: str) -> None:
        value = obj.get("id")
        if not isinstance(value, str) or not RE_ID.match(value):
            return
        if value in seen:
            obj["id"] = new_id(all_ids)
            notes.append({"path": f"{path}.id", "text": f"The id {value} is a duplicate: the item gets the new id {obj['id']}"})
        else:
            seen.add(value)

    for i, chip in enumerate(_chips(menu)):
        if isinstance(chip, dict):
            fix(chip, f"chips[{i}]")
    for item, path, _level, _parents in walk(menu.get("items") or []):
        fix(item, path)
    return menu


# ---------------------------------------------------------------- diff and import


def _flat(menu: dict[str, Any] | None) -> dict[str, bytes]:
    """{id: canonical JSON of the item without its children}, in menu order."""
    out: dict[str, bytes] = {}
    if not isinstance(menu, dict):
        return out
    for item, *_ in walk(menu.get("items") or []):
        if isinstance(item.get("id"), str):
            out[item["id"]] = canonical({k: v for k, v in item.items() if k != "items"})
    return out


def menu_diff(saved: dict[str, Any] | None, new: dict[str, Any]) -> dict[str, list[str]]:
    """{added, changed, removed}: item ids of `new` against `saved`.

    A group counts as changed only when its own fields change, not its children.
    """
    old_items = _flat(saved)
    new_items = _flat(new)
    return {
        "added": [i for i in new_items if i not in old_items],
        "changed": [i for i in new_items if i in old_items and old_items[i] != new_items[i]],
        "removed": [i for i in old_items if i not in new_items],
    }


def import_file(
    hass: HomeAssistant | None, data: Any, fmt: str, saved: dict[str, Any] | None
) -> dict[str, Any]:
    """ha_menu/import: {menu, format, notes, diff}. Raises ImportFailed."""
    if fmt == "auto":
        detected = detect_format(data)
        if detected is None:
            raise ImportFailed("The file is not an HA Menu file and not a GarminHomeAssistant menu.json")
        fmt = detected
    if not isinstance(data, dict):
        raise ImportFailed("The file is not a JSON object")
    notes: list[Note] = []
    taken = menu_ids(saved)
    if fmt == "garmin":
        if not isinstance(data.get("items"), list):
            raise ImportFailed("A GarminHomeAssistant menu.json has items")
        converter = GarminConverter(hass, taken)
        menu = converter.convert(data)
        notes = converter.notes
    else:
        menu = _own_menu(data, taken, notes)
    errors, _warnings = validate(menu, hass)
    if errors:
        raise ImportFailed("The menu of the file is not valid", errors)
    return {"menu": menu, "format": fmt, "notes": notes, "diff": menu_diff(saved, menu)}


def export_file(menu: dict[str, Any], version: str) -> dict[str, Any]:
    """ha_menu/export (DESIGN.md 6.9). The PIN is not in the menu."""
    return {
        "file_name": "ha-menu.json",
        "data": {"format": "ha_menu", "version": 1, "integration": version, "menu": copy.deepcopy(menu)},
    }
