"""The emoji rule is removed (DESIGN.md 6.1, 6.4, 6.9, 7.2 step 4).

Old data can still hold `emoji_marks`: a stored menu of minor version 1 and an
own export file. The store migration and the import drop the field, and a load
never fails for it. A text with an emoji gets the save warning `emoji`.
"""

from __future__ import annotations

import copy
from typing import Any

import pytest

from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry

from custom_components.ha_menu.backup import export_file, import_file
from custom_components.ha_menu.const import DOMAIN, STORE_MENU, STORE_SECRETS
from custom_components.ha_menu.runtime import get_runtime
from custom_components.ha_menu.schema import has_emoji, menu_rev, validate, walk

LOCK = "\U0001f512"
OPEN = "\U0001f513"
PAUSE = "⏸"
VS16 = "️"


def old_menu() -> dict[str, Any]:
    """A menu of minor version 1: 3 items with emoji_marks, one in a group."""
    return {
        "version": 1,
        "title": "Home",
        "chips": [],
        "card": {"tiles": ["aaaaa1"], "title": ""},
        "items": [
            {
                "id": "aaaaa1",
                "type": "action",
                "name": "Door",
                "entity": "lock.front_door",
                "state": f"{{% if is_state('lock.front_door', 'locked') %}}{LOCK} locked{{% else %}}{OPEN} open{{% endif %}}",
                "emoji_marks": True,
                "tap": {"action": "lock.lock", "target": {"entity_id": "lock.front_door"}},
            },
            {"id": "aaaaa2", "type": "info", "name": "Pump", "state": f"{PAUSE}{VS16} paused", "emoji_marks": True},
            {
                "id": "aaaaa3",
                "type": "group",
                "name": "More",
                "items": [{"id": "aaaaa4", "type": "info", "name": "Note", "state": "plain", "emoji_marks": False}],
            },
        ],
    }


def has_field(menu: dict[str, Any]) -> bool:
    return any("emoji_marks" in item for item, *_ in walk(menu["items"]))


async def setup(hass: HomeAssistant, entry_options: dict[str, Any]) -> Any:
    entry = MockConfigEntry(domain=DOMAIN, title="HA Menu", data={}, options=entry_options)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    runtime = get_runtime(hass)
    assert runtime is not None
    return runtime


@pytest.mark.parametrize("minor", [1, 2])
async def test_old_stored_menu_loads_migrates_and_renders(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    states: None,
    entry_options: dict[str, Any],
    minor: int,
) -> None:
    """Minor 1: the migration drops the field. Minor 2: the guard in async_load does."""
    menu = old_menu()
    hass_storage[STORE_MENU] = {
        "version": 1,
        "minor_version": minor,
        "key": STORE_MENU,
        "data": {"menu": copy.deepcopy(menu), "rev": menu_rev(menu), "saved_at": 1, "saved_by": None},
    }
    runtime = await setup(hass, entry_options)
    store = runtime.menu_store
    assert store.load_errors == []
    assert not has_field(store.menu)
    assert store.menu["items"][0]["state"] == menu["items"][0]["state"]  # the rest stays
    assert store.rev == menu_rev(store.menu) != menu_rev(menu)
    if minor == 1:
        stored = hass_storage[STORE_MENU]
        assert stored["minor_version"] == 2
        assert not has_field(stored["data"]["menu"])
        assert stored["data"]["rev"] == store.rev

    def record(item_id: str) -> dict[str, Any]:
        item = next(i for i, *_ in walk(store.menu["items"]) if i["id"] == item_id)
        return runtime.renderer.render_fresh(item, store.rev)

    # The state is plain text: the emoji stays, it gives no mark and no color.
    rec = record("aaaaa1")
    assert rec["state"] == f"{LOCK} locked"
    assert (rec["color"], rec["mark"]) == ("ok", "lock")  # the lock domain default (7.2)
    hass.states.async_set("lock.front_door", "unlocked")
    rec = record("aaaaa1")
    assert (rec["state"], rec["color"], rec["mark"]) == (f"{OPEN} open", "bad", "lock-open")
    rec = record("aaaaa2")
    assert (rec["state"], rec["color"], rec["mark"]) == (f"{PAUSE}{VS16} paused", "muted", "")
    for item, *_ in walk(store.menu["items"]):
        assert "error" not in record(item["id"]), item["id"]

    # A new save of the migrated menu is accepted, with emoji warnings only.
    out = await runtime.async_save_menu(copy.deepcopy(store.menu), store.rev, None)
    assert out["ok"], out
    assert {(w["path"], w["code"]) for w in out["warnings"] if w["code"] == "emoji"} == {
        ("items[0].state", "emoji"),
        ("items[1].state", "emoji"),
    }


async def test_other_stores_do_not_change(
    hass: HomeAssistant, hass_storage: dict[str, Any], entry_options: dict[str, Any]
) -> None:
    secrets = {"pins": {"aaaaa1": {"salt": "s", "hash": "h", "algo": "pbkdf2_sha256", "iter": 1}}, "locks": {}}
    hass_storage[STORE_SECRETS] = {"version": 1, "minor_version": 1, "key": STORE_SECRETS, "data": copy.deepcopy(secrets)}
    runtime = await setup(hass, entry_options)
    # The migration keeps the PIN data. The first load adds only the arev key (6.8).
    assert {k: v for k, v in runtime.secrets.data.items() if k != "arev_key"} == secrets


async def test_import_drops_emoji_marks_with_a_note(hass: HomeAssistant) -> None:
    menu = old_menu()
    data = export_file(menu, "1.0.0")["data"]
    result = import_file(hass, data, "auto", None)
    assert not has_field(result["menu"])
    assert result["notes"] == [
        {"path": path, "text": "The emoji rule is removed: the field emoji_marks is dropped"}
        for path in ("items[0].emoji_marks", "items[1].emoji_marks", "items[2].items[0].emoji_marks")
    ]
    # The same menu with no field: the diff has no change.
    clean = copy.deepcopy(result["menu"])
    again = import_file(hass, copy.deepcopy(data), "auto", clean)
    assert again["diff"] == {"added": [], "changed": [], "removed": []}


def emoji_warnings(menu: dict[str, Any]) -> set[str]:
    errors, warnings = validate(menu)
    assert errors == []
    return {w["path"] for w in warnings if w["code"] == "emoji"}


def test_emoji_warning_fields() -> None:
    menu = {
        "version": 1,
        "title": "Home",
        "chips": [{"id": "ccccc1", "text": f"{LOCK} 2"}],
        "card": {"tiles": [], "title": "Hi \U0001f600"},
        "items": [
            {
                "id": "aaaaa1",
                "type": "action",
                "name": "Go \U0001f680",
                "state": "{{ '☀ sun' }}",
                "states": {"on": {"text": f"{PAUSE} stop"}, "*": {"text": "other"}},
                "confirm": {"text": f"Sure{VS16}?"},
                "tap": {"action": "script.go"},
            },
        ],
    }
    assert emoji_warnings(menu) == {
        "chips[0].text",
        "card.title",
        "items[0].name",
        "items[0].state",
        "items[0].states.on.text",
        "items[0].confirm.text",
    }
    _errors, warnings = validate(menu)
    first = next(w for w in warnings if w["code"] == "emoji")
    assert first["message"] == "The watch cannot draw emoji"


def test_no_emoji_warning_for_plain_text() -> None:
    menu = {
        "version": 1,
        "title": "Home",
        "chips": [{"id": "ccccc1", "text": "21 °C"}],
        "card": {"tiles": [], "title": "Žltá ďaleko"},
        "items": [
            {
                "id": "aaaaa1",
                "type": "info",
                "name": "Vlhkosť",
                "state": "{{ states('sensor.humidity') }} % - ok",
                "states": {"*": {"text": "čaká (1/2)"}},
            },
        ],
    }
    assert emoji_warnings(menu) == set()


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        (LOCK, True),
        (PAUSE, True),  # bare U+23F8, with no U+FE0F
        ("❤" + VS16, True),
        (VS16, True),
        ("\U0001faf6", True),
        ("21.5 °C", False),
        ("50 %", False),
        ("šťavnaté ÁČĎ", False),
        ("a -> b", False),
        ("", False),
        (None, False),
    ],
)
def test_has_emoji(text: Any, expected: bool) -> None:
    assert has_emoji(text) is expected
