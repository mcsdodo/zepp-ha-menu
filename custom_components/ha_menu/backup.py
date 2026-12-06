"""The export and the import of the own file format (DESIGN.md 6.9).

The import never saves. It gives {menu, format, notes, diff, warnings}: the
panel shows the diff, the notes and the warnings, then saves with
ha_menu/menu/save. ha_menu/import adds the slow_template warnings of the
template time check (7.5).
The import accepts only the own format ("format": "ha_menu").
"""

from __future__ import annotations

import copy
import secrets
import string
from typing import Any

from homeassistant.core import HomeAssistant

from .const import RE_ID
from .schema import Issue, canonical, drop_removed_fields, fix_icons, validate, walk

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


# ---------------------------------------------------------------- own format


def _own_menu(data: dict[str, Any], taken: set[str], notes: list[Note]) -> dict[str, Any]:
    """The menu of an own export file. Duplicate ids: the second one gets a new id."""
    menu = data.get("menu")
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
    for path in drop_removed_fields(menu):
        notes.append({"path": path, "text": "The emoji rule is removed: the field emoji_marks is dropped"})
    for issue in fix_icons(menu):
        notes.append({"path": issue["path"], "text": issue["message"]})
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
    """ha_menu/import: {menu, format, notes, diff, warnings}. Raises ImportFailed.

    `warnings` are the warnings of validate(). The command adds the
    slow_template warnings (DESIGN.md 6.9, 7.5).

    `fmt` is "auto" or "ha_menu". Both accept only the own format.
    """
    if not isinstance(data, dict) or data.get("format") != "ha_menu":
        raise ImportFailed("The file is not an HA Menu export file")
    notes: list[Note] = []
    menu = _own_menu(data, menu_ids(saved), notes)
    errors, warnings = validate(menu, hass)
    if errors:
        raise ImportFailed("The menu of the file is not valid", errors)
    return {"menu": menu, "format": "ha_menu", "notes": notes, "diff": menu_diff(saved, menu), "warnings": warnings}


def export_file(menu: dict[str, Any], version: str) -> dict[str, Any]:
    """ha_menu/export (DESIGN.md 6.9). The PIN is not in the menu."""
    return {
        "file_name": "ha-menu.json",
        "data": {"format": "ha_menu", "version": 1, "integration": version, "menu": copy.deepcopy(menu)},
    }
