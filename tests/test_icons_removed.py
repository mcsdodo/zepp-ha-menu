"""Icons that the watch font has no more (DESIGN.md 6.1, 6.9, 7.4).

The 4 brand glyphs left the font. A stored menu or an export file can still
name them. The load and the import use a new name, and an other unknown name
becomes the default icon. The menu never becomes empty for an icon.
"""

from __future__ import annotations

import copy
from typing import Any

import pytest

from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry

from custom_components.ha_menu import icons
from custom_components.ha_menu.backup import import_file
from custom_components.ha_menu.const import DOMAIN, STORE_MENU
from custom_components.ha_menu.runtime import get_runtime
from custom_components.ha_menu.schema import fix_icons, menu_rev, validate

HEADERS = {
    "X-HA-Menu-Api": "1",
    "X-HA-Menu-App": "1.0.0",
    "X-HA-Menu-Device": "10551552",
    "X-HA-Menu-Watch": "9f03a1c2",
}


def old_menu() -> dict[str, Any]:
    """A menu saved before the brand glyphs left the font."""
    return {
        "version": 1,
        "title": "Home",
        "chips": [{"id": "chip01", "icon": "mdi:zigbee", "text": "{{ 1 }}", "color": "ok"}],
        "card": {"tiles": ["app001"], "title": ""},
        "items": [
            {"id": "app001", "type": "app", "name": "HA", "icon": "mdi:home-assistant", "app": {"target": "music"}},
            {"id": "inf001", "type": "info", "name": "Radio", "icon": "mdi:z-wave", "state": "ok"},
            {
                "id": "grp001",
                "type": "group",
                "name": "Media",
                "items": [
                    {"id": "inf002", "type": "info", "name": "Sound", "icon": "mdi:dolby", "state": "x"},
                    {"id": "inf003", "type": "info", "name": "Odd", "icon": "mdi:no-such-glyph", "state": "y"},
                ],
            },
        ],
    }


def test_removed_names_map_to_font_names() -> None:
    names = icons.load_names_sync()
    assert set(icons.REMOVED_ICONS) == {"home-assistant", "z-wave", "zigbee", "dolby"}
    for old, new in icons.REMOVED_ICONS.items():
        assert old not in names, old
        assert new in names, new


def test_fix_icons() -> None:
    menu = old_menu()
    issues = fix_icons(menu)
    assert [(i["path"], i["code"]) for i in issues] == [
        ("chips[0].icon", "icon_replaced"),
        ("items[0].icon", "icon_replaced"),
        ("items[1].icon", "icon_replaced"),
        ("items[2].items[0].icon", "icon_replaced"),
        ("items[2].items[1].icon", "icon_unknown"),
    ]
    assert menu["chips"][0]["icon"] == "mdi:home-automation"
    assert menu["items"][0]["icon"] == "mdi:home-automation"
    assert menu["items"][1]["icon"] == "mdi:home-automation"
    assert menu["items"][2]["items"][0]["icon"] == "mdi:speaker"
    assert menu["items"][2]["items"][1]["icon"] == ""
    assert validate(menu)[0] == []
    # A second run changes nothing. A template and "" never change.
    assert fix_icons(menu) == []
    menu["items"][1]["icon"] = "{{ 'mdi:zigbee' }}"
    assert fix_icons(menu) == []


def test_save_still_refuses_unknown_icon() -> None:
    errors, _warnings = validate(old_menu())
    assert ("items[0].icon", "bad_icon") in [(e["path"], e["code"]) for e in errors]


@pytest.mark.parametrize("minor", [1, 2])
async def test_stored_menu_with_removed_icon_loads(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    hass_client: Any,
    phone_token: str,
    states: None,
    entry_options: dict[str, Any],
    minor: int,
) -> None:
    menu = old_menu()
    hass_storage[STORE_MENU] = {
        "version": 1,
        "minor_version": minor,
        "key": STORE_MENU,
        "data": {"menu": copy.deepcopy(menu), "rev": menu_rev(menu), "saved_at": 1, "saved_by": None},
    }
    entry = MockConfigEntry(domain=DOMAIN, title="HA Menu", data={}, options=entry_options)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    runtime = get_runtime(hass)
    assert runtime is not None
    store = runtime.menu_store
    assert store.load_errors == []
    assert [w["code"] for w in store.load_warnings] == ["icon_replaced"] * 4 + ["icon_unknown"]
    assert store.menu["items"][0]["icon"] == "mdi:home-automation"
    assert store.rev == menu_rev(store.menu) != menu_rev(menu)
    # The file does not change until a save.
    assert hass_storage[STORE_MENU]["data"]["menu"]["items"][0]["icon"] == "mdi:home-assistant"

    # The watch gets the whole menu, with the new icons.
    phone = await hass_client(phone_token)
    resp = await phone.get("/api/ha_menu/menu", headers=HEADERS)
    assert resp.status == 200
    body = await resp.json()
    by_id = {i["id"]: i for i in body["items"]}
    assert by_id["app001"]["icon"] == "home-automation"
    assert by_id["inf001"]["icon"] == "home-automation"
    group = {i["id"]: i for i in by_id["grp001"]["items"]}
    assert group["inf002"]["icon"] == "speaker"
    assert group["inf003"]["icon"] == "gauge"  # the default icon of the type info
    assert body["chips"][0]["icon"] == "home-automation"

    # A save of the menu as loaded keeps the new names and ends the warnings.
    result = await runtime.async_save_menu(copy.deepcopy(store.menu), store.rev, None)
    assert result["ok"], result
    assert store.load_warnings == []
    assert hass_storage[STORE_MENU]["data"]["menu"]["items"][0]["icon"] == "mdi:home-automation"


async def test_menu_get_has_load_warnings(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    hass_ws_client: Any,
    states: None,
    entry_options: dict[str, Any],
) -> None:
    menu = old_menu()
    hass_storage[STORE_MENU] = {
        "version": 1,
        "minor_version": 2,
        "key": STORE_MENU,
        "data": {"menu": menu, "rev": menu_rev(menu), "saved_at": 1, "saved_by": None},
    }
    entry = MockConfigEntry(domain=DOMAIN, title="HA Menu", data={}, options=entry_options)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    ws = await hass_ws_client(hass)
    await ws.send_json({"id": 1, "type": "ha_menu/menu/get"})
    msg = await ws.receive_json()
    assert msg["success"], msg
    assert msg["result"]["load_errors"] == []
    assert msg["result"]["load_warnings"][0] == {
        "path": "chips[0].icon",
        "code": "icon_replaced",
        "message": "The watch font has no icon mdi:zigbee now. HA Menu uses mdi:home-automation",
    }


def test_import_maps_removed_icons() -> None:
    data = {"format": "ha_menu", "version": 1, "integration": "1.0.0", "menu": old_menu()}
    result = import_file(None, data, "auto", None)
    assert result["menu"]["items"][0]["icon"] == "mdi:home-automation"
    assert result["menu"]["items"][2]["items"][1]["icon"] == ""
    paths = [n["path"] for n in result["notes"]]
    assert "items[0].icon" in paths and "items[2].items[1].icon" in paths
