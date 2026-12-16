"""The websocket commands of the panel (DESIGN.md 5)."""

from __future__ import annotations

import copy
import json
from typing import Any
from unittest.mock import patch

import pytest

from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import EntityCategory
from homeassistant.core import Event, HomeAssistant
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.template import Template
from pytest_homeassistant.common import MockConfigEntry

from custom_components.ha_menu.const import EVENT_ACTION, INTEGRATION_VERSION, LIMITS
from custom_components.ha_menu.domains import TOGGLE_DOMAINS
from custom_components.ha_menu.runtime import HaMenuRuntime
from custom_components.ha_menu.schema import walk
from custom_components.ha_menu.watches import Headers
from custom_components.ha_menu.websocket_api import COMMANDS

from .conftest import ServiceLog


@pytest.fixture
async def ws(hass: HomeAssistant, hass_ws_client: Any, entry: MockConfigEntry) -> Any:
    """A websocket client of an admin."""
    return await hass_ws_client(hass)


async def call(ws: Any, type_: str, **params: Any) -> dict[str, Any]:
    await ws.send_json_auto_id({"type": type_, **params})
    return await ws.receive_json()


async def result(ws: Any, type_: str, **params: Any) -> Any:
    msg = await call(ws, type_, **params)
    assert msg["success"], msg
    return msg["result"]


# Valid params of each command, so the schema check passes.
PARAMS: dict[str, dict[str, Any]] = {
    "ha_menu/menu/validate": {"menu": {}},
    "ha_menu/menu/save": {"menu": {}, "base_rev": "x"},
    "ha_menu/preview": {"menu": {}},
    "ha_menu/test_call": {"item": {}},
    "ha_menu/import": {"data": {}},
    "ha_menu/area/suggest": {"area_id": "x"},
    "ha_menu/entity/suggest": {"entity_ids": ["light.x"]},
    "ha_menu/check_template": {"template": "x"},
    "ha_menu/pin/set": {"item_id": "x", "pin": None},
    "ha_menu/pin/unlock": {"item_id": "x"},
    "ha_menu/users/set_allowed": {"user_ids": []},
    "ha_menu/watches/forget": {"key": "x"},
}
TYPES = [c._ws_command for c in COMMANDS]  # noqa: SLF001


def test_all_commands_of_5_2() -> None:
    assert sorted(TYPES) == sorted(
        [
            "ha_menu/info", "ha_menu/menu/get", "ha_menu/menu/validate", "ha_menu/menu/save", "ha_menu/subscribe",
            "ha_menu/preview", "ha_menu/test_call", "ha_menu/import", "ha_menu/export", "ha_menu/area/suggest",
            "ha_menu/entity/suggest", "ha_menu/check_template", "ha_menu/pin/set", "ha_menu/pin/status", "ha_menu/pin/unlock",
            "ha_menu/users/list", "ha_menu/users/set_allowed", "ha_menu/token/create", "ha_menu/options/get",
            "ha_menu/options/set", "ha_menu/watches/list", "ha_menu/watches/forget", "ha_menu/diagnostics",
        ]
    )


async def test_admin_only(hass: HomeAssistant, hass_ws_client: Any, entry: MockConfigEntry, phone_token: str) -> None:
    client = await hass_ws_client(hass, phone_token)
    for type_ in TYPES:
        msg = await call(client, type_, **PARAMS.get(type_, {}))
        assert not msg["success"], type_
        assert msg["error"]["code"] == "unauthorized", type_


async def test_not_installed_after_unload(hass: HomeAssistant, ws: Any, entry: MockConfigEntry) -> None:
    assert await hass.config_entries.async_unload(entry.entry_id)
    for type_ in TYPES:
        msg = await call(ws, type_, **PARAMS.get(type_, {}))
        assert msg["error"] == {"code": "not_found", "message": "not_installed"}, type_


async def test_info(ws: Any, runtime: HaMenuRuntime, entry: MockConfigEntry) -> None:
    info = await result(ws, "ha_menu/info")
    assert set(info) == {
        "integration", "api", "api_min", "rev", "saved_at", "entry_id", "toggle_domains", "level_domains",
        "select_domains", "cover_domains", "system_apps", "limits",
    }
    assert info["integration"] == INTEGRATION_VERSION and info["api"] == 1 and info["api_min"] == 1
    assert info["rev"] == runtime.menu_store.rev and info["entry_id"] == entry.entry_id
    assert isinstance(info["saved_at"], int)
    assert info["toggle_domains"]["lock"] == {"on_states": ["locked"], "turn_on": "lock.lock", "turn_off": "lock.unlock"}
    assert set(info["toggle_domains"]) == set(TOGGLE_DOMAINS)
    assert info["level_domains"]["light"] == {"min": 0, "max": 100, "step": 10, "unit": "%", "service": "light.turn_on"}
    assert info["level_domains"]["climate"] == {
        "min": None, "max": None, "step": 0.5, "unit": None, "service": "climate.set_temperature",
    }
    assert info["level_domains"]["humidifier"]["step"] == 5 and info["level_domains"]["water_heater"]["step"] == 1
    assert info["select_domains"]["input_select"] == {"service": "input_select.select_option"}
    assert info["cover_domains"]["cover"]["stop"] == "cover.stop_cover"
    assert info["system_apps"] == ["music", "find_phone", "countdown", "alarm", "calendar", "todo"]
    assert info["limits"] == LIMITS


async def test_menu_get_validate_save(
    hass: HomeAssistant, ws: Any, runtime: HaMenuRuntime, example_menu: dict[str, Any], hass_admin_user: Any
) -> None:
    got = await result(ws, "ha_menu/menu/get")
    assert got["menu"] == example_menu and got["rev"] == runtime.menu_store.rev
    assert got["saved_by"] is None and got["load_errors"] == []

    bad = copy.deepcopy(example_menu)
    bad["items"][0]["name"] = "x" * 33
    res = await result(ws, "ha_menu/menu/validate", menu=bad)
    assert res["ok"] is False
    assert res["errors"][0]["path"] == "items[0].name" and res["errors"][0]["code"] == "too_long"
    res = await result(ws, "ha_menu/menu/validate", menu=example_menu)
    assert res["ok"] is True and res["errors"] == []
    assert any(w["code"] == "pin_not_set" for w in res["warnings"]) is False  # mode code needs no PIN

    # A validation failure is a result, not an error.
    res = await result(ws, "ha_menu/menu/save", menu=bad, base_rev=got["rev"])
    assert res["ok"] is False and res["errors"]

    new = copy.deepcopy(example_menu)
    new["title"] = "Flat"
    res = await result(ws, "ha_menu/menu/save", menu=new, base_rev=got["rev"])
    assert res["ok"] is True and res["rev"] == runtime.menu_store.rev != got["rev"]
    assert runtime.menu_store.saved_by == hass_admin_user.id
    got2 = await result(ws, "ha_menu/menu/get")
    assert got2["saved_by"] == hass_admin_user.name and got2["menu"]["title"] == "Flat"

    # An old base_rev: conflict.
    msg = await call(ws, "ha_menu/menu/save", menu=example_menu, base_rev=got["rev"])
    assert msg["error"]["code"] == "conflict"


async def test_validate_has_the_template_time_check(ws: Any, example_menu: dict[str, Any]) -> None:
    with patch.object(Template, "async_render_will_timeout", return_value=True):
        res = await result(ws, "ha_menu/menu/validate", menu=example_menu)
    assert res["ok"] is True
    assert {w["code"] for w in res["warnings"]} == {"slow_template"}


async def test_subscribe(hass: HomeAssistant, ws: Any, runtime: HaMenuRuntime, example_menu: dict[str, Any]) -> None:
    await ws.send_json_auto_id({"type": "ha_menu/subscribe"})
    msg = await ws.receive_json()
    assert msg["success"]
    sub_id = msg["id"]
    new = dict(example_menu, title="New")
    await ws.send_json_auto_id({"type": "ha_menu/menu/save", "menu": new, "base_rev": runtime.menu_store.rev})
    first = await ws.receive_json()
    second = await ws.receive_json()
    event = first if first["type"] == "event" else second
    assert event["id"] == sub_id
    assert event["event"] == {"event": "saved", "rev": runtime.menu_store.rev}
    runtime.watches.async_record("u1", Headers(api=1, app="1.0.0", device_source=10551552, watch="9f03a1c2"), view="menu")
    event = await ws.receive_json()
    assert event["event"] == {"event": "watch", "key": "u1:9f03a1c2"}


async def test_preview(hass: HomeAssistant, ws: Any, runtime: HaMenuRuntime, example_menu: dict[str, Any]) -> None:
    cache_before = runtime.snapshot()
    stats_before = copy.deepcopy(runtime.renderer.stats)
    draft = copy.deepcopy(example_menu)
    draft["items"][0]["name"] = "Draft garage"
    res = await result(ws, "ha_menu/preview", menu=draft)
    assert res["ok"] is True
    assert set(res) == {"ok", "records", "chips", "card", "errors", "timings_ms"}
    ids = [i["id"] for i, *_ in walk(draft["items"])]
    assert set(res["records"]) == set(ids) == set(res["timings_ms"])
    assert res["records"]["h0d3nn"]["hidden"] is True  # the hidden item renders too
    assert "hidden" not in res["records"]["k3f9aa"]
    assert res["card"] == {"tiles": ["k3f9aa", "m2x1bb", "q8w2cc"], "title": "Alarm disarmed"}
    assert [c["id"] for c in res["chips"]] == ["c1a2b3", "c4d5e6"]
    assert res["errors"] == {}
    # Its own renderer: the shared cache and the stats do not change.
    assert runtime.renderer.stats.keys() == stats_before.keys()
    assert runtime.snapshot() is cache_before

    draft["items"][1]["state"] = "{{ states('x') | bad_filter }}"
    res = await result(ws, "ha_menu/preview", menu=draft)
    assert res["ok"] is False and res["errors"][0]["code"] == "template_syntax"
    draft["items"][1]["state"] = "{{ 1 / 0 }}"
    res = await result(ws, "ha_menu/preview", menu=draft)
    assert res["ok"] is True and "m2x1bb" in res["errors"]
    assert res["records"]["m2x1bb"]["error"] == "template"


async def test_test_call(
    hass: HomeAssistant, ws: Any, runtime: HaMenuRuntime, services: ServiceLog, hass_admin_user: Any
) -> None:
    events: list[Event] = []
    hass.bus.async_listen(EVENT_ACTION, events.append)
    item = {"id": "zzzzz1", "type": "action", "name": "Echo", "tap": {"action": "test.echo", "data": {"who": "{{ user_name }}"}},
            "confirm": {}}
    res = await result(ws, "ha_menu/test_call", item=item)
    assert res["ok"] is True and res["pending"] is False and isinstance(res["duration_ms"], int)
    assert res["item"]["state"] == "" and res["item"]["confirm"] == "Echo?"
    call_ = services.last()
    assert call_.data == {"who": hass_admin_user.name}
    assert call_.context.user_id == hass_admin_user.id
    await hass.async_block_till_done()
    assert events[-1].data["test"] is True and events[-1].data["result"] == "ok"
    assert "zzzzz1" not in runtime.renderer.stats  # a draft does not touch the stats

    # A toggle of a draft item.
    toggle = {"id": "zzzzz2", "type": "toggle", "name": "Desk", "entity": "switch.decorative_lights"}
    res = await result(ws, "ha_menu/test_call", item=toggle)
    assert res["ok"] is True and res["item"]["on"] is False and res["pending"] is False
    # A slow lock: "pending", as the phone gets it (DESIGN.md 4.6 step 14).
    runtime.hass.config_entries.async_update_entry(runtime.entry, options={**runtime.entry.options, "toggle_wait_s": 0})
    services.no_change.add("lock.front_door")
    lock = {"id": "zzzzz8", "type": "toggle", "name": "Door", "entity": "lock.front_door"}
    res = await result(ws, "ha_menu/test_call", item=lock)
    assert res["ok"] is True and res["pending"] is True and res["item"]["raw"] == "locked"
    await hass.async_block_till_done()
    assert events[-1].data["result"] == "pending"
    # No action type.
    res = await result(ws, "ha_menu/test_call", item={"id": "zzzzz3", "type": "info", "name": "x"})
    assert res == {"ok": False, "code": "no_action", "detail": "The type info has no action"}
    # A bad value.
    res = await result(ws, "ha_menu/test_call", item={"id": "zzzzz4", "type": "select", "name": "s", "entity": "select.speed"}, option="nope")
    assert res["ok"] is False and res["code"] == "bad_value"
    # An invalid draft.
    res = await result(ws, "ha_menu/test_call", item={"id": "zzzzz5", "type": "action", "name": "x"})
    assert res["ok"] is False and res["code"] == "invalid"
    # A template error: the admin gets the text of the error.
    bad = {"id": "zzzzz6", "type": "action", "name": "x", "tap": {"action": "test.echo", "data": {"x": "{{ 1 / 0 }}"}}}
    res = await result(ws, "ha_menu/test_call", item=bad)
    assert res["ok"] is False and res["code"] == "template_error" and "division by zero" in res["detail"]
    res = await result(ws, "ha_menu/test_call", item={"id": "zzzzz7", "type": "action", "name": "x", "tap": {"action": "nothing.here"}})
    assert res == {"ok": False, "code": "no_service", "detail": "The action nothing.here does not exist"}
    # A failed action.
    services.fail = ValueError("boom")
    res = await result(ws, "ha_menu/test_call", item=item)
    assert res == {"ok": False, "code": "action_failed", "detail": "boom"}


async def test_import_and_export(ws: Any, runtime: HaMenuRuntime, example_menu: dict[str, Any]) -> None:
    exported = await result(ws, "ha_menu/export")
    assert exported == {
        "file_name": "ha-menu.json",
        "data": {"format": "ha_menu", "version": 1, "integration": INTEGRATION_VERSION, "menu": example_menu},
    }
    res = await result(ws, "ha_menu/import", data=exported["data"])
    assert set(res) == {"menu", "format", "notes", "diff", "warnings"}
    assert res["format"] == "ha_menu" and res["menu"] == example_menu and res["notes"] == [] and res["warnings"] == []
    assert res["diff"] == {"added": [], "changed": [], "removed": []}

    # No Garmin import: "auto" refuses a GarminHomeAssistant menu.json, and
    # the format "garmin" is not a value of the command.
    garmin = {"title": "Home", "items": [{"name": "TV", "type": "tap", "tap_action": {"service": "script.tv"}}]}
    msg = await call(ws, "ha_menu/import", data=garmin, format="auto")
    assert msg["error"]["code"] == "invalid"
    msg = await call(ws, "ha_menu/import", data=garmin, format="garmin")
    assert msg["error"]["code"] == "invalid_format"
    assert runtime.menu_store.menu == example_menu  # the import does not save

    msg = await call(ws, "ha_menu/import", data={"x": 1})
    assert msg["error"]["code"] == "invalid"
    bad = copy.deepcopy(exported["data"])
    bad["menu"]["items"][0]["type"] = "nope"
    msg = await call(ws, "ha_menu/import", data=bad, format="ha_menu")
    assert msg["error"]["code"] == "invalid"
    assert json.loads(msg["error"]["message"])[0]["path"] == "items[0].type"
    # chips of another type: invalid with the list, not unknown_error (6.9).
    for fmt in ("ha_menu", "auto"):
        data = {"format": "ha_menu", "menu": {"version": 1, "items": [], "chips": 1}}
        msg = await call(ws, "ha_menu/import", data=data, format=fmt)
        assert msg["error"]["code"] == "invalid", msg
        assert "chips" in [issue["path"] for issue in json.loads(msg["error"]["message"])]


async def test_area_suggest(hass: HomeAssistant, ws: Any, runtime: HaMenuRuntime) -> None:
    area = ar.async_get(hass).async_create("Living room", icon="mdi:sofa")
    ent_reg = er.async_get(hass)
    dev_reg = dr.async_get(hass)
    config_entry = MockConfigEntry(domain="test")
    config_entry.add_to_hass(hass)
    device = dev_reg.async_get_or_create(config_entry_id=config_entry.entry_id, identifiers={("test", "tv")})
    dev_reg.async_update_device(device.id, area_id=area.id)

    def add(entity_id: str, name: str, **kw: Any) -> None:
        domain, obj = entity_id.split(".")
        entry = ent_reg.async_get_or_create(domain, "test", obj, suggested_object_id=obj, **kw)
        assert entry.entity_id == entity_id
        if "device_id" not in kw:
            ent_reg.async_update_entity(entity_id, area_id=area.id)
        hass.states.async_set(entity_id, "on", {"friendly_name": name})

    add("sensor.temp", "Temperature")
    add("light.lamp", "Lamp")
    add("lock.door", "Door")
    add("media_player.tv", "TV", device_id=device.id)
    add("scene.movie", "Movie")
    add("input_button.bell", "Bell")
    add("update.firmware", "Firmware")
    add("switch.child_lock", "Child lock", entity_category=EntityCategory.CONFIG)
    add("cover.blind", "Blind")

    res = await result(ws, "ha_menu/area/suggest", area_id=area.id)
    group = res["group"]
    assert res["skipped"] == 1  # update has no row type
    assert group["type"] == "group" and group["name"] == "Living room" and group["icon"] == "mdi:sofa"
    rows = [(i["entity"], i["type"]) for i in group["items"]]
    assert rows == [
        ("light.lamp", "toggle"),
        ("lock.door", "toggle"),
        ("cover.blind", "cover"),
        ("media_player.tv", "level"),
        ("sensor.temp", "info"),
        ("scene.movie", "action"),
        ("input_button.bell", "action"),
        ("switch.child_lock", "toggle"),
    ]
    by_entity = {i["entity"]: i for i in group["items"]}
    assert by_entity["lock.door"]["confirm"] == {"when": "{{ is_state('lock.door', 'locked') }}"}
    assert by_entity["scene.movie"]["tap"] == {"action": "scene.turn_on", "target": {"entity_id": "scene.movie"}}
    assert by_entity["switch.child_lock"]["hidden"] is True
    assert by_entity["media_player.tv"]["name"] == "TV"
    # The group is a valid menu item.
    menu = copy.deepcopy(runtime.menu_store.menu)
    menu["items"].append(group)
    res = await result(ws, "ha_menu/menu/validate", menu=menu)
    assert res["ok"], res

    for i in range(35):
        add(f"sensor.s{i:02d}", f"Sensor {i:02d}")
    res = await result(ws, "ha_menu/area/suggest", area_id=area.id)
    assert len(res["group"]["items"]) == 30
    assert res["skipped"] == 1 + (44 - 1 - 30)
    msg = await call(ws, "ha_menu/area/suggest", area_id="nope")
    assert msg["error"]["code"] == "not_found"


async def test_entity_suggest(hass: HomeAssistant, ws: Any, runtime: HaMenuRuntime) -> None:
    """The items of picked entities: the rules of the area, in the order of the user."""
    ent_reg = er.async_get(hass)
    ent_reg.async_get_or_create(
        "number", "test", "cal", suggested_object_id="calibration", entity_category=EntityCategory.CONFIG
    )
    for entity_id, name in {
        "input_button.bell": "Bell",  # a helper and a template entity can have no registry entry
        "lock.gate": "Gate",
        "vacuum.robot": "Robot",
        "number.calibration": "Calibration",
        "scene.movie": "A very long name of a scene that does not fit",
    }.items():
        hass.states.async_set(entity_id, "unknown", {"friendly_name": name})
    ids = ["vacuum.robot", "lock.gate", "input_button.bell", "scene.movie", "number.calibration", "light.not_there"]
    res = await result(ws, "ha_menu/entity/suggest", entity_ids=[*ids, "lock.gate"])
    items = res["items"]
    assert [i["entity"] for i in items] == ids  # the order of the user, and a double counts once
    assert [i["type"] for i in items] == ["info", "toggle", "action", "action", "level", "toggle"]
    by_entity = {i["entity"]: i for i in items}
    assert by_entity["lock.gate"]["confirm"] == {"when": "{{ is_state('lock.gate', 'locked') }}"}
    assert by_entity["input_button.bell"]["tap"] == {
        "action": "input_button.press", "target": {"entity_id": "input_button.bell"},
    }
    assert by_entity["scene.movie"]["name"] == "A very long name of a scene that"
    assert "hidden" not in by_entity["number.calibration"]  # the user picked it
    assert by_entity["light.not_there"]["name"] == "not_there"
    used = {i["id"] for i, *_ in walk(runtime.menu_store.menu["items"])}
    new = [i["id"] for i in items]
    assert len(set(new)) == len(new) and not used & set(new)
    menu = copy.deepcopy(runtime.menu_store.menu)
    menu["items"] += items
    res = await result(ws, "ha_menu/menu/validate", menu=menu)
    assert res["ok"], res
    for bad in ([], ["Not an id"], [f"light.l{i}" for i in range(LIMITS["items_per_list"] + 1)]):
        msg = await call(ws, "ha_menu/entity/suggest", entity_ids=bad)
        assert msg["error"]["code"] == "invalid_format"


async def test_check_template(hass: HomeAssistant, ws: Any) -> None:
    res = await result(ws, "ha_menu/check_template", template="{{ states('lock.front_door') }}")
    assert res == {"result": "locked", "error": None, "slow": False}
    res = await result(ws, "ha_menu/check_template", template="plain")
    assert res == {"result": "plain", "error": None, "slow": False}
    res = await result(ws, "ha_menu/check_template", template="{{ 1 | bad_filter }}")
    assert res["result"] is None and res["error"] and res["slow"] is False
    res = await result(ws, "ha_menu/check_template", template="{{ 1 / 0 }}")
    assert res["result"] is None and "division" in res["error"]
    with patch.object(Template, "async_render_will_timeout", return_value=True) as slow:
        res = await result(ws, "ha_menu/check_template", template="{{ 1 }}")
    assert res == {"result": None, "error": None, "slow": True}
    assert slow.call_args.args == (1.0,)  # the option template_limit_s


async def test_pin_commands(hass: HomeAssistant, ws: Any, runtime: HaMenuRuntime, example_menu: dict[str, Any]) -> None:
    menu = copy.deepcopy(example_menu)
    menu["items"][2]["pin"] = {"mode": "check"}  # Goodnight
    await result(ws, "ha_menu/menu/save", menu=menu, base_rev=runtime.menu_store.rev)
    status = await result(ws, "ha_menu/pin/status")
    assert status == {"items": {"a9l1gg": {"set": False, "locked_until": None}, "q8w2cc": {"set": False, "locked_until": None}}}

    assert await result(ws, "ha_menu/pin/set", item_id="q8w2cc", pin="1234") == {"ok": True}
    assert runtime.pins.is_set("q8w2cc")
    msg = await call(ws, "ha_menu/pin/set", item_id="q8w2cc", pin="12")
    assert msg["error"]["code"] == "invalid"
    msg = await call(ws, "ha_menu/pin/set", item_id="a9l1gg", pin="1234")  # mode code
    assert msg["error"]["code"] == "invalid"
    msg = await call(ws, "ha_menu/pin/set", item_id="nope00", pin="1234")
    assert msg["error"]["code"] == "not_found"

    for _ in range(5):
        await runtime.pins.async_wrong("q8w2cc")
    status = await result(ws, "ha_menu/pin/status")
    assert status["items"]["q8w2cc"]["set"] is True and isinstance(status["items"]["q8w2cc"]["locked_until"], int)
    assert await result(ws, "ha_menu/pin/unlock", item_id="q8w2cc") == {"ok": True}
    status = await result(ws, "ha_menu/pin/status")
    assert status["items"]["q8w2cc"]["locked_until"] is None

    assert await result(ws, "ha_menu/pin/set", item_id="q8w2cc", pin=None) == {"ok": True}
    assert not runtime.pins.is_set("q8w2cc")


async def test_users(
    hass: HomeAssistant, ws: Any, runtime: HaMenuRuntime, entry: MockConfigEntry, phone_user: Any, hass_admin_user: Any
) -> None:
    res = await result(ws, "ha_menu/users/list")
    users = {u["id"]: u for u in res["users"]}
    assert users[phone_user.id] == {
        "id": phone_user.id, "name": "Watch", "is_admin": False, "is_active": True, "allowed": True, "watch_user": False,
    }
    assert users[hass_admin_user.id]["is_admin"] is True and users[hass_admin_user.id]["allowed"] is False
    assert all(not u.system_generated for u in await hass.auth.async_get_users() if u.id in users)

    res = await result(ws, "ha_menu/users/set_allowed", user_ids=[hass_admin_user.id, phone_user.id])
    assert res == {"ok": True, "allowed_users": [hass_admin_user.id, phone_user.id]}
    assert entry.options["allowed_users"] == [hass_admin_user.id, phone_user.id]
    msg = await call(ws, "ha_menu/users/set_allowed", user_ids=["nobody"])
    assert msg["error"]["code"] == "invalid"
    assert entry.state is ConfigEntryState.LOADED


async def test_options_do_not_reload(hass: HomeAssistant, ws: Any, runtime: HaMenuRuntime, entry: MockConfigEntry) -> None:
    opts = await result(ws, "ha_menu/options/get")
    assert opts == {"hold_s": 10, "toggle_wait_s": 2, "template_limit_s": 1, "allowed_users": entry.options["allowed_users"]}
    with patch("custom_components.ha_menu.async_setup_entry") as setup:
        res = await result(ws, "ha_menu/options/set", hold_s=20, template_limit_s=0.5)
        await hass.async_block_till_done()
    setup.assert_not_called()
    assert res["ok"] is True
    assert res["options"]["hold_s"] == 20 and res["options"]["template_limit_s"] == 0.5
    assert entry.options["hold_s"] == 20 and entry.runtime_data is runtime
    assert runtime.options["toggle_wait_s"] == 2
    for bad in ({"hold_s": 2}, {"toggle_wait_s": 6}, {"template_limit_s": 0.1}, {"hold_s": True}):
        msg = await call(ws, "ha_menu/options/set", **bad)
        assert not msg["success"]
    assert entry.options["hold_s"] == 20


async def test_watches(hass: HomeAssistant, ws: Any, runtime: HaMenuRuntime, phone: Any, phone_user: Any) -> None:
    headers = {"X-HA-Menu-Api": "1", "X-HA-Menu-App": "1.0.0", "X-HA-Menu-Device": "10551552", "X-HA-Menu-Watch": "9f03a1c2"}
    assert (await phone.get("/api/ha_menu/menu", headers=headers)).status == 200
    res = await result(ws, "ha_menu/watches/list")
    [watch] = res["watches"]
    key = f"{phone_user.id}:9f03a1c2"
    assert watch["key"] == key and watch["user_name"] == "Watch" and watch["model"] == "T-Rex 3 Pro 48mm"
    assert watch["rev_seen"] == runtime.menu_store.rev and watch["rev_current"] is True
    assert watch["app"] == "1.0.0" and watch["api"] == 1
    assert await result(ws, "ha_menu/watches/forget", key=key) == {"ok": True}
    assert (await result(ws, "ha_menu/watches/list"))["watches"] == []
    msg = await call(ws, "ha_menu/watches/forget", key=key)
    assert msg["error"]["code"] == "not_found"


async def test_diagnostics_command(ws: Any, runtime: HaMenuRuntime) -> None:
    res = await result(ws, "ha_menu/diagnostics")
    assert set(res) == {"versions", "options", "menu", "render", "pin", "calls", "watches"}


async def test_save_with_code_not_checked(hass: HomeAssistant, ws: Any, runtime: HaMenuRuntime, example_menu: dict[str, Any]) -> None:
    """A lock toggle with PIN mode code on a lock with no code_format: saved, with the warning (6.5)."""
    menu = copy.deepcopy(example_menu)
    menu["items"][1]["pin"] = {"mode": "code", "field": "code"}
    res = await result(ws, "ha_menu/menu/save", menu=menu, base_rev=runtime.menu_store.rev)
    assert res["ok"] is True
    assert [(w["path"], w["code"]) for w in res["warnings"]] == [("items[1].pin.mode", "code_not_checked")]
    res = await result(ws, "ha_menu/menu/validate", menu=menu)
    assert [w["code"] for w in res["warnings"]] == ["code_not_checked"]


# ---------------------------------------------------------------- a stored menu that fails on load (5.2, 6.1)


@pytest.fixture
async def failed(hass: HomeAssistant, runtime: HaMenuRuntime, hass_storage: dict[str, Any]) -> dict[str, Any]:
    """The example menu with a bad template in its first item, after a restart. Returns the stored menu."""
    menu = copy.deepcopy(runtime.menu_store.menu)
    menu["items"][0]["state"] = "{{ 1 | no_such_filter }}"
    hass_storage["ha_menu.menu"]["data"]["menu"] = menu
    await hass.config_entries.async_reload(runtime.entry.entry_id)
    await hass.async_block_till_done()
    return copy.deepcopy(menu)


async def test_failed_menu_goes_to_the_page_not_to_the_phone(
    hass: HomeAssistant, failed: dict[str, Any], ws: Any, phone: Any
) -> None:
    got = await result(ws, "ha_menu/menu/get")
    assert got["menu"]["items"] == [] and got["stored_menu"] == failed
    assert [(e["path"], e["code"]) for e in got["load_errors"]] == [("items[0].state", "template_syntax")]
    # The export gives the stored menu, not the empty one. The import compares with it.
    data = (await result(ws, "ha_menu/export"))["data"]
    assert data["menu"] == failed
    data["menu"]["items"] = data["menu"]["items"][1:]
    data["menu"]["card"] = {"tiles": [], "title": ""}
    imported = await result(ws, "ha_menu/import", data=data)
    assert imported["diff"]["added"] == [] and imported["diff"]["removed"] == [failed["items"][0]["id"]]
    # The phone gets no broken menu, and it cannot call its items.
    answer = await (await phone.get("/api/ha_menu/menu")).json()
    assert answer["items"] == [] and answer["card"]["tiles"] == []


async def test_failed_menu_save_needs_replace_failed(
    hass: HomeAssistant, failed: dict[str, Any], ws: Any, hass_storage: dict[str, Any]
) -> None:
    got = await result(ws, "ha_menu/menu/get")
    msg = await call(ws, "ha_menu/menu/save", menu=got["menu"], base_rev=got["rev"])
    assert msg["success"] is False and msg["error"]["code"] == "conflict"
    assert hass_storage["ha_menu.menu"]["data"]["menu"] == failed
    # A repair that still has errors changes nothing.
    res = await result(ws, "ha_menu/menu/save", menu=failed, base_rev=got["rev"], replace_failed=True)
    assert res["ok"] is False and res["errors"][0]["path"] == "items[0].state"
    assert hass_storage["ha_menu.menu"]["data"]["menu"] == failed
    del failed["items"][0]["state"]
    res = await result(ws, "ha_menu/menu/save", menu=failed, base_rev=got["rev"], replace_failed=True)
    assert res["ok"] is True
    got = await result(ws, "ha_menu/menu/get")
    assert got["menu"] == failed and got["stored_menu"] is None and got["load_errors"] == []
