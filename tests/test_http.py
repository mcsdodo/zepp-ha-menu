"""The phone views of DESIGN.md 4: shapes, auth, allowed users, API check, Watches records."""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry

from custom_components.ha_menu.const import INTEGRATION_VERSION
from custom_components.ha_menu.runtime import HaMenuRuntime

from .conftest import load_fixture

HEADERS = {
    "X-HA-Menu-Api": "1",
    "X-HA-Menu-App": "1.0.0",
    "X-HA-Menu-Device": "10551552",
    "X-HA-Menu-Watch": "9f03a1c2",
}


def same_shape(got: Any, expected: Any, path: str = "") -> None:
    """The keys and the JSON types of got equal those of expected."""
    if isinstance(expected, dict):
        assert isinstance(got, dict), path
        assert set(got) == set(expected), f"{path}: {set(got) ^ set(expected)}"
        for key in expected:
            same_shape(got[key], expected[key], f"{path}.{key}")
    elif isinstance(expected, list):
        assert isinstance(got, list), path
        if expected and got:
            same_shape(got[0], expected[0], f"{path}[0]")
    elif expected is None:
        pass
    elif isinstance(expected, bool):
        assert isinstance(got, bool), path
    elif isinstance(expected, (int, float)):
        assert isinstance(got, (int, float)) and not isinstance(got, bool), path
    else:
        assert isinstance(got, type(expected)), path


async def test_info_shape(phone: Any, runtime: HaMenuRuntime) -> None:
    resp = await phone.get("/api/ha_menu/info", headers=HEADERS)
    assert resp.status == 200
    body = await resp.json()
    assert body == {
        "integration": INTEGRATION_VERSION, "api": 1, "api_min": 1, "rev": runtime.menu_store.rev, "allowed": True, "user": "Watch",
    }


async def test_menu_shape_equals_design(phone: Any, runtime: HaMenuRuntime) -> None:
    resp = await phone.get("/api/ha_menu/menu", headers=HEADERS)
    assert resp.status == 200
    body = await resp.json()
    expected = load_fixture("menu_answer_example.json")
    top = {k: v for k, v in expected.items() if k != "items"}
    same_shape({k: v for k, v in body.items() if k != "items"}, top)
    assert body["rev"] == runtime.menu_store.rev
    assert body["opts"] == {"hold_ms": 10000}
    assert body["card"] == expected["card"]
    assert body["chips"] == expected["chips"]
    by_id = {}

    def collect(items: list[dict[str, Any]]) -> None:
        for item in items:
            by_id[item["id"]] = item
            collect(item.get("items", []))

    collect(body["items"])
    assert "h0d3nn" not in by_id
    for item in expected["items"]:
        got = by_id[item["id"]]
        exp = {k: v for k, v in item.items() if k not in ("arev", "items")}
        assert {k: v for k, v in got.items() if k not in ("arev", "items")} == exp, item["id"]
        assert ("arev" in got) == ("arev" in item)
    assert [i["id"] for i in by_id["g5h7hh"]["items"]] == ["a1z9ii", "a2z9jj", "a3z9kk", "a4z9ll"]


async def test_states_shape_and_stale(phone: Any, runtime: HaMenuRuntime) -> None:
    rev = runtime.menu_store.rev
    resp = await phone.get(f"/api/ha_menu/states?rev={rev}", headers=HEADERS)
    assert resp.status == 200
    body = await resp.json()
    assert set(body) == {"rev", "chips", "card", "records"}
    assert body["card"] == {"title": "Alarm disarmed"}
    assert body["records"]["k3f9aa"] == {
        "state": "", "raw": "closed", "color": "ok", "mark": "", "icon": "garage", "confirm": "", "position": None,
    }
    # One record for each item that the watch gets (all levels), a group too.
    assert "g5h7hh" in body["records"] and "a1z9ii" in body["records"] and "h0d3nn" not in body["records"]
    for query in ("", "?rev=000000000000"):
        resp = await phone.get(f"/api/ha_menu/states{query}", headers=HEADERS)
        assert resp.status == 409
        assert await resp.json() == {"message": "The menu changed", "code": "stale_menu", "rev": rev}


async def test_401_without_token(hass_client_no_auth: Any, entry: MockConfigEntry) -> None:
    client = await hass_client_no_auth()
    for path in ("info", "menu", "states", "history"):
        assert (await client.get(f"/api/ha_menu/{path}")).status == 401
    assert (await client.post("/api/ha_menu/call", json={})).status == 401
    bad = await client.get("/api/ha_menu/info", headers={"Authorization": "Bearer nope"})
    assert bad.status == 401


async def test_not_allowed(hass: HomeAssistant, phone: Any, entry: MockConfigEntry, runtime: HaMenuRuntime) -> None:
    hass.config_entries.async_update_entry(entry, options={**entry.options, "allowed_users": []})
    resp = await phone.get("/api/ha_menu/info")
    assert resp.status == 200
    assert (await resp.json())["allowed"] is False
    for path in ("menu", f"states?rev={runtime.menu_store.rev}", "history?id=s4t1dd"):
        resp = await phone.get(f"/api/ha_menu/{path}")
        assert resp.status == 403
        assert (await resp.json())["code"] == "not_allowed"
    body = {"id": "m2x1bb", "arev": "a1b2c3d4", "request_id": "abcdefgh1"}
    resp = await phone.post("/api/ha_menu/call", json=body)
    assert resp.status == 403


async def test_admin_not_in_list_is_not_allowed(hass_client: Any, entry: MockConfigEntry) -> None:
    client = await hass_client()
    resp = await client.get("/api/ha_menu/menu")
    assert resp.status == 403


async def test_api_check_426(phone: Any, runtime: HaMenuRuntime) -> None:
    with_api_0 = {**HEADERS, "X-HA-Menu-Api": "0"}
    resp = await phone.get("/api/ha_menu/menu", headers=with_api_0)
    assert resp.status == 426
    assert await resp.json() == {"message": "Update the HA Menu app", "code": "app_too_old", "api": 1, "api_min": 1}
    # info has no API check.
    assert (await phone.get("/api/ha_menu/info", headers=with_api_0)).status == 200
    # A bad header value counts as missing: API 1.
    assert (await phone.get("/api/ha_menu/menu", headers={**HEADERS, "X-HA-Menu-Api": "-1"})).status == 200


async def test_not_ready_503(phone: Any, runtime: HaMenuRuntime) -> None:
    runtime.ready = False
    for path in ("info", "menu", "states", "history?id=s4t1dd"):
        resp = await phone.get(f"/api/ha_menu/{path}")
        assert resp.status == 503
        assert (await resp.json())["code"] == "not_ready"
    resp = await phone.post("/api/ha_menu/call", json={})
    assert resp.status == 503
    runtime.ready = True


async def test_headers_recorded(phone: Any, runtime: HaMenuRuntime, phone_user: Any) -> None:
    await phone.get("/api/ha_menu/menu", headers=HEADERS)
    key = f"{phone_user.id}:9f03a1c2"
    record = runtime.watches.records[key]
    assert record["device_source"] == 10551552
    assert record["model"] == "T-Rex 3 Pro 48mm"
    assert record["app"] == "1.0.0"
    assert record["api"] == 1
    assert record["rev_seen"] == runtime.menu_store.rev
    assert record["counts"] == {"calls": 0, "errors": 0}
    await phone.get("/api/ha_menu/states?rev=0123456789ab", headers=HEADERS)
    record = runtime.watches.records[key]
    assert record["rev_seen"] == "0123456789ab"
    # A rev param that is not a rev is not stored.
    await phone.get("/api/ha_menu/states?rev=old", headers=HEADERS)
    record = runtime.watches.records[key]
    assert record["rev_seen"] == "0123456789ab"
    assert record["last_error"]["code"] == "stale_menu"
    assert record["counts"]["errors"] == 2


async def test_bad_header_values_stored_as_unknown(phone: Any, runtime: HaMenuRuntime, phone_user: Any) -> None:
    bad = {
        "X-HA-Menu-Api": "1.5",
        "X-HA-Menu-App": "1.0.0 beta!",
        "X-HA-Menu-Device": "abc",
        "X-HA-Menu-Watch": "9F03A1C2",
    }
    resp = await phone.get("/api/ha_menu/menu", headers=bad)
    assert resp.status == 200
    record = runtime.watches.records[f"{phone_user.id}:unknown"]
    assert record["device_source"] is None and record["api"] is None and record["app"] == ""
    assert record["model"] == "Zepp OS watch"
    # No headers at all: the same.
    await phone.get("/api/ha_menu/info")
    assert set(runtime.watches.records) == {f"{phone_user.id}:unknown"}


async def test_unknown_device_model(phone: Any, runtime: HaMenuRuntime, phone_user: Any) -> None:
    await phone.get("/api/ha_menu/info", headers={**HEADERS, "X-HA-Menu-Device": "123"})
    assert runtime.watches.records[f"{phone_user.id}:9f03a1c2"]["model"] == "Zepp OS watch 123"


async def test_menu_answer_has_no_template_text(phone: Any) -> None:
    text = await (await phone.get("/api/ha_menu/menu")).text()
    assert "{{" not in text and "{%" not in text


async def test_very_large_numbers_break_no_answer(hass: HomeAssistant, phone: Any, runtime: HaMenuRuntime) -> None:
    """A whole number above 2**53 stays a float: the JSON writer takes no int above 64 bits (7.2 Errors)."""
    from .conftest import save_menu

    menu = dict(runtime.menu_store.menu)
    menu["items"] = [
        *menu["items"],
        {"id": "big001", "type": "level", "name": "Big", "entity": "number.big"},
        {"id": "big002", "type": "level", "name": "Over", "entity": "input_number.n", "level": {"max": 1e30}},
        {"id": "big003", "type": "cover", "name": "Pos", "entity": "cover.big"},
        {"id": "big004", "type": "cover", "name": "Nan", "entity": "cover.nan"},
    ]
    hass.states.async_set("number.big", "1e25", {"min": 0, "max": 1e30, "step": 1})
    hass.states.async_set("input_number.n", "60", {"min": 0, "max": 100, "step": 10})
    hass.states.async_set("cover.big", "open", {"current_position": 1e30})
    hass.states.async_set("cover.nan", "open", {"current_position": float("nan")})
    await save_menu(runtime, menu)
    resp = await phone.get("/api/ha_menu/menu", headers=HEADERS)
    assert resp.status == 200
    recs = {r["id"]: r for r in (await resp.json())["items"]}
    assert recs["big001"]["level"]["value"] == 1e25 and recs["big001"]["level"]["max"] == 1e30
    assert recs["big002"]["level"]["max"] == 1e30 and recs["big002"]["level"]["value"] == 60
    assert recs["big003"]["position"] is None and recs["big004"]["position"] is None
    assert "error" not in recs["big003"] and "error" not in recs["big004"]
    resp = await phone.get(f"/api/ha_menu/states?rev={runtime.menu_store.rev}", headers=HEADERS)
    assert resp.status == 200


async def test_not_allowed_user_cannot_push_out_the_watches(
    hass_client: Any, phone: Any, phone_user: Any, runtime: HaMenuRuntime
) -> None:
    """A user that is not allowed keeps 3 records: many watch keys on info do not remove the phone record."""
    assert (await phone.get("/api/ha_menu/menu", headers=HEADERS)).status == 200
    other = await hass_client()  # the admin: not in the allowed users
    for i in range(25):
        resp = await other.get("/api/ha_menu/info", headers={**HEADERS, "X-HA-Menu-Watch": f"{i:08x}"})
        assert (await resp.json())["allowed"] is False
    records = runtime.watches.records
    assert f"{phone_user.id}:9f03a1c2" in records
    others = sorted(k.split(":")[1] for k, r in records.items() if r["user_id"] != phone_user.id)
    assert others == [f"{i:08x}" for i in (22, 23, 24)]
    assert len(runtime.watches._last_event) <= len(records)


async def test_menu_arev_uses_the_installation_key(phone: Any, runtime: HaMenuRuntime) -> None:
    """The arev of the MENU answer is the keyed hash of 6.8, not a plain SHA-256."""
    import hashlib

    from custom_components.ha_menu.schema import canonical, find_item, item_arev

    resp = await phone.get("/api/ha_menu/menu", headers=HEADERS)
    body = await resp.json()
    with_arev = [i for i in body["items"] if "arev" in i]
    assert with_arev
    for got in with_arev:
        found = find_item(runtime.menu_store.menu, got["id"])
        assert found is not None
        item = found[0]
        assert got["arev"] == item_arev(item, runtime.secrets.arev_key)
        fields = {k: item[k] for k in ("type", "entity", "tap", "buttons", "level", "app") if k in item}
        assert got["arev"] != hashlib.sha256(canonical(fields)).hexdigest()[:8]
