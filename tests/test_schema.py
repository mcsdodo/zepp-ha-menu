"""The menu schema: the rules and limits of DESIGN.md 6.4 and 6.7, rev and arev (6.8)."""

from __future__ import annotations

import copy
import hashlib
import hmac
from typing import Any

import pytest

from homeassistant.core import HomeAssistant

from custom_components.ha_menu.schema import (
    async_template_time_check,
    canonical,
    item_arev,
    menu_rev,
    validate,
)


def base(*items: dict[str, Any], **top: Any) -> dict[str, Any]:
    menu = {"version": 1, "title": "Home", "chips": [], "card": {"tiles": [], "title": ""}, "items": list(items)}
    menu.update(top)
    return menu


def codes(menu: Any, **kw: Any) -> set[tuple[str, str]]:
    errors, _warnings = validate(menu, **kw)
    return {(e["path"], e["code"]) for e in errors}


def warn_codes(menu: Any, **kw: Any) -> set[tuple[str, str]]:
    _errors, warnings = validate(menu, **kw)
    return {(w["path"], w["code"]) for w in warnings}


def act(i: str = "aaaaa1", **extra: Any) -> dict[str, Any]:
    item = {"id": i, "type": "action", "name": "Go", "tap": {"action": "script.go"}}
    item.update(extra)
    return item


def test_example_menu_is_valid(example_menu: dict[str, Any]) -> None:
    errors, warnings = validate(example_menu)
    assert errors == []
    assert warnings == []


def test_empty_menu_is_valid() -> None:
    assert validate(base()) == ([], [])


def test_issue_shape() -> None:
    errors, _ = validate(base(act(name="x" * 33)))
    assert errors == [{"path": "items[0].name", "code": "too_long", "message": "The name is longer than 32 characters"}]


@pytest.mark.parametrize(
    ("menu", "expected"),
    [
        ("x", ("", "bad_type")),
        ({"version": 1}, ("items", "required")),
        (base(version=2), ("version", "bad_value")),
        (base(title="x" * 25), ("title", "too_long")),
        (base(extra=1), ("extra", "not_allowed_here")),
        (base(act(id="AB")), ("items[0].id", "bad_id")),
        (base(act(), act()), ("items[1].id", "duplicate_id")),
        (base(act(type="thing")), ("items[0].type", "bad_value")),
        (base(act(name="")), ("items[0].name", "required")),
        (base(act(name=5)), ("items[0].name", "bad_type")),
        (base({"id": "aaaaa1", "type": "action", "tap": {"action": "a.b"}}), ("items[0].name", "required")),
        (base(act(icon="mdi:not-in-the-font")), ("items[0].icon", "bad_icon")),
        (base(act(icon="garage")), ("items[0].icon", "bad_icon")),
        (base(act(hidden="yes")), ("items[0].hidden", "bad_type")),
        (base(act(entity="Light.Kitchen")), ("items[0].entity", "bad_entity")),
        (base({"id": "aaaaa1", "type": "toggle", "name": "T"}), ("items[0].entity", "required")),
        (base({"id": "aaaaa1", "type": "toggle", "name": "T", "entity": "sensor.x"}), ("items[0].entity", "bad_domain")),
        (base({"id": "aaaaa1", "type": "toggle", "name": "T", "entity": "climate.x"}), ("items[0].entity", "bad_domain")),
        (base({"id": "aaaaa1", "type": "cover", "name": "C", "entity": "light.x"}), ("items[0].entity", "bad_domain")),
        (base({"id": "aaaaa1", "type": "level", "name": "L", "entity": "switch.x"}), ("items[0].entity", "bad_domain")),
        (base({"id": "aaaaa1", "type": "select", "name": "S", "entity": "light.x"}), ("items[0].entity", "bad_domain")),
        (base({"id": "aaaaa1", "type": "select", "name": "S", "entity": "climate.x", "mode": "swing"}), ("items[0].mode", "bad_value")),
        (base({"id": "aaaaa1", "type": "select", "name": "S", "entity": "fan.x", "mode": "fan_mode"}), ("items[0].mode", "bad_value")),
        (base({"id": "aaaaa1", "type": "select", "name": "S", "entity": "select.x", "mode": "option"}), ("items[0].mode", "bad_value")),
        (base({"id": "aaaaa1", "type": "select", "name": "S", "entity": "climate.x", "mode": 1}), ("items[0].mode", "bad_type")),
        (base(act(mode="preset_mode")), ("items[0].mode", "not_allowed_here")),
        (base(act(states={str(i): {} for i in range(13)})), ("items[0].states", "too_many")),
        (base(act(states={"on": {"text": "x" * 33}})), ("items[0].states.on.text", "too_long")),
        (base(act(states={"on": {"color": "blue"}})), ("items[0].states.on.color", "bad_value")),
        (base(act(states={"on": {"mark": "star"}})), ("items[0].states.on.mark", "bad_value")),
        (base(act(states={"on": {"size": 1}})), ("items[0].states.on.size", "not_allowed_here")),
        (base(act(color="blue")), ("items[0].color", "bad_value")),
        (base(act(confirm={"text": "x" * 41})), ("items[0].confirm.text", "too_long")),
        (base(act(pin={"mode": "face"})), ("items[0].pin.mode", "bad_value")),
        (base(act(pin={})), ("items[0].pin.mode", "required")),
        (base(act(pin={"mode": "check", "field": "code"})), ("items[0].pin.field", "not_allowed_here")),
        (base(act(pin={"mode": "code", "field": "Bad Field"})), ("items[0].pin.field", "bad_value")),
        (
            base({"id": "aaaaa1", "type": "cover", "name": "C", "entity": "cover.x", "pin": {"mode": "code"}}),
            ("items[0].pin.mode", "not_allowed_here"),
        ),
        (
            base({"id": "aaaaa1", "type": "toggle", "name": "T", "entity": "light.x", "pin": {"mode": "code"}}),
            ("items[0].pin.mode", "not_allowed_here"),
        ),
        (base(act(tap={"action": "Script go"})), ("items[0].tap.action", "bad_action")),
        (base({"id": "aaaaa1", "type": "action", "name": "Go"}), ("items[0].tap", "required")),
        (base(act(tap={"action": "a.b", "target": {"room": "x"}})), ("items[0].tap.target.room", "not_allowed_here")),
        (base(act(tap={"action": "a.b", "data": {"x": "y" * 2100}})), ("items[0].tap", "too_large")),
        (base(act(tap={"action": "a.b", "data": {"x": [[[[1]]]]}})), ("items[0].tap.data.x", "too_deep")),
        (base(act(history=True)), ("items[0].history", "not_allowed_here")),
        (base({"id": "aaaaa1", "type": "info", "name": "I", "entity": "light.x", "history": True}), ("items[0].history", "bad_domain")),
        (base({"id": "aaaaa1", "type": "group", "name": "G"}), ("items[0].items", "required")),
        (base({"id": "aaaaa1", "type": "group", "name": "G", "items": [], "title": "x" * 33}), ("items[0].title", "too_long")),
        (base({"id": "aaaaa1", "type": "group", "name": "G", "items": [], "exit": True}), ("items[0].exit", "not_allowed_here")),
        (base({"id": "aaaaa1", "type": "cover", "name": "C", "entity": "cover.x", "buttons": []}), ("items[0].buttons", "bad_value")),
        (
            base({"id": "aaaaa1", "type": "cover", "name": "C", "entity": "cover.x", "buttons": ["close", "open"]}),
            ("items[0].buttons", "bad_value"),
        ),
        (base({"id": "aaaaa1", "type": "cover", "name": "C", "entity": "cover.x", "buttons": ["up"]}), ("items[0].buttons", "bad_value")),
        (base({"id": "aaaaa1", "type": "level", "name": "L", "entity": "light.x", "level": {"min": 5, "max": 5}}), ("items[0].level", "bad_value")),
        (base({"id": "aaaaa1", "type": "level", "name": "L", "entity": "light.x", "level": {"step": 0}}), ("items[0].level.step", "bad_value")),
        (base({"id": "aaaaa1", "type": "level", "name": "L", "entity": "light.x", "level": {"min": "a"}}), ("items[0].level.min", "bad_type")),
        (base({"id": "aaaaa1", "type": "app", "name": "A"}), ("items[0].app", "required")),
        (base({"id": "aaaaa1", "type": "app", "name": "A", "app": {"target": "camera"}}), ("items[0].app.target", "bad_value")),
        (base({"id": "aaaaa1", "type": "app", "name": "A", "app": {"target": "music"}, "tap": {"action": "a.b"}}), ("items[0].tap", "not_allowed_here")),
        (base(act(foo=1)), ("items[0].foo", "not_allowed_here")),
        (base(act(state="{{ x }}" + "x" * 2000)), ("items[0].state", "too_long")),
        (base(chips=[{"id": "c1", "text": "x"}]), ("chips[0].id", "bad_id")),
        (base(chips=[{"id": "cccccc"}]), ("chips[0].text", "required")),
        (base(chips=[{"id": "cccccc", "text": " "}]), ("chips[0].text", "required")),
        (base(chips=[{"id": "cccccc", "text": "a", "icon": "mdi:nothing-here"}]), ("chips[0].icon", "bad_icon")),
        (base(chips=[{"id": "cccccc", "text": "a", "color": "pink"}]), ("chips[0].color", "bad_value")),
        (base(chips=[{"id": f"ccccc{i}", "text": "a"} for i in range(4)]), ("chips", "too_many")),
        (base(act(), chips=[{"id": "aaaaa1", "text": "a"}]), ("chips[0].id", "duplicate_id")),
        (base(card={"tiles": ["zzzzzz"], "title": ""}), ("card.tiles[0]", "bad_tile")),
        (base(act(hidden=True), card={"tiles": ["aaaaa1"], "title": ""}), ("card.tiles[0]", "bad_tile")),
        (base(act(), card={"tiles": ["aaaaa1", "aaaaa1"], "title": ""}), ("card.tiles[1]", "bad_tile")),
        (
            base(*[act(f"aaaaa{i}") for i in range(4)], card={"tiles": [f"aaaaa{i}" for i in range(4)], "title": ""}),
            ("card.tiles", "too_many"),
        ),
        (base(card={"tiles": [], "title": "x" * 201}), ("card.title", "too_long")),
        (base(card={"tiles": [], "title": "", "select": "zzzzzz"}), ("card.select", "bad_tile")),
        (base(act(hidden=True), card={"tiles": [], "title": "", "select": "aaaaa1"}), ("card.select", "bad_tile")),
        (base(card={"tiles": [], "title": "", "select": 5}), ("card.select", "bad_type")),
    ],
)
def test_rule(menu: Any, expected: tuple[str, str]) -> None:
    assert expected in codes(menu)


def test_tile_child_allowed_hidden_group_child_refused() -> None:
    child = act("bbbbb1")
    group = {"id": "ggggg1", "type": "group", "name": "G", "items": [child]}
    assert codes(base(group, card={"tiles": ["bbbbb1"], "title": ""})) == set()
    group["hidden"] = True
    assert ("card.tiles[0]", "bad_tile") in codes(base(group, card={"tiles": ["bbbbb1"], "title": ""}))


def test_tile_visible_false_allowed() -> None:
    assert codes(base(act(visible="{{ false }}"), card={"tiles": ["aaaaa1"], "title": ""})) == set()


def test_pin_code_allowed_on_action_and_lock_toggle() -> None:
    lock = {"id": "aaaaa2", "type": "toggle", "name": "L", "entity": "lock.x", "pin": {"mode": "code"}}
    assert codes(base(act(pin={"mode": "code", "field": "code"}), lock)) == set()


def test_rows_limits() -> None:
    items = [act(f"a{i:05d}") for i in range(30)]
    assert ("items", "many_rows") in warn_codes(base(*items))
    assert ("items", "many_rows") not in warn_codes(base(*items[:29]))
    items = [act(f"a{i:05d}") for i in range(41)]
    assert ("items", "too_many") in codes(base(*items))


def test_items_total_limit() -> None:
    groups = []
    n = 0
    for g in range(6):
        children = []
        for _ in range(35):
            children.append(act(f"c{n:05d}"))
            n += 1
        groups.append({"id": f"g{g:05d}", "type": "group", "name": "G", "items": children})
    assert ("items", "too_many") in codes(base(*groups))


def test_depth() -> None:
    inner = {"id": "ggggg3", "type": "group", "name": "G3", "items": []}
    middle = {"id": "ggggg2", "type": "group", "name": "G2", "items": [act("aaaaa2")]}
    top = {"id": "ggggg1", "type": "group", "name": "G1", "items": [middle]}
    assert codes(base(top)) == set()
    middle["items"].append(inner)
    assert ("items[0].items[0].items[1]", "too_deep") in codes(base(top))


def test_too_large() -> None:
    big = [act(f"a{i:05d}", state="{{ 'x' }}" + "y" * 1900) for i in range(40)]
    groups = [{"id": f"g{g:05d}", "type": "group", "name": "G", "items": [dict(b, id=f"{g}{b['id'][1:]}") for b in big[:39]]} for g in range(4)]
    assert ("", "too_large") in codes(base(*groups))


def test_field_on_other_type_is_not_allowed_here() -> None:
    assert ("items[0].buttons", "not_allowed_here") in codes(base(act(buttons=["open"])))
    info = {"id": "aaaaa1", "type": "info", "name": "I", "confirm": {}}
    assert ("items[0].confirm", "not_allowed_here") in codes(base(info))


async def test_template_syntax_and_entity_missing(hass: HomeAssistant) -> None:
    menu = base(act(state="{{ states('x') ", entity="sensor.nothing"))
    assert ("items[0].state", "template_syntax") in codes(menu, hass=hass)
    assert ("items[0].entity", "entity_missing") in warn_codes(menu, hass=hass)
    menu = base(act(tap={"action": "a.b", "data": {"v": ["{% if %}"]}}))
    assert ("items[0].tap.data.v[0]", "template_syntax") in codes(menu, hass=hass)
    # Without hass, there is no syntax check.
    assert codes(base(act(state="{{ states('x') "))) == set()


async def test_many_options_warning(hass: HomeAssistant) -> None:
    hass.states.async_set("select.big", "o1", {"options": [f"o{i}" for i in range(21)]})
    menu = base({"id": "aaaaa1", "type": "select", "name": "S", "entity": "select.big"})
    assert ("items[0].entity", "many_options") in warn_codes(menu, hass=hass)


def test_pin_not_set_warning() -> None:
    menu = base(act(pin={"mode": "check"}))
    assert ("items[0].pin", "pin_not_set") in warn_codes(menu, pin_is_set=lambda _id: False)
    assert warn_codes(menu, pin_is_set=lambda _id: True) == set()


async def test_slow_template(hass: HomeAssistant) -> None:
    slow = "{% for i in range(90000) %}{% for j in range(90) %}{% endfor %}{% endfor %}x"
    menu = base(act(state=slow, color="{{ 'ok' }}"))
    warnings = await async_template_time_check(hass, menu, 0.01)
    assert [(w["path"], w["code"]) for w in warnings] == [("items[0].state", "slow_template")]


async def test_time_check_gives_the_call_variables(hass: HomeAssistant, caplog: Any) -> None:
    """tap.target and tap.data render with item_id, user_id and user_name (7.2): no warning in the log."""
    tap = {"action": "test.echo", "target": {"entity_id": "{{ item_id }}"}, "data": {"who": "{{ user_name }}", "u": "{{ user_id }}"}}
    menu = base(act(tap=tap))
    caplog.clear()
    warnings = await async_template_time_check(hass, menu, 1.0)
    assert warnings == []
    assert "is undefined" not in caplog.text


def test_validate_does_not_change_the_menu(example_menu: dict[str, Any]) -> None:
    before = copy.deepcopy(example_menu)
    validate(example_menu)
    assert example_menu == before


def test_rev_and_arev(example_menu: dict[str, Any]) -> None:
    rev = menu_rev(example_menu)
    assert len(rev) == 12 and all(c in "0123456789abcdef" for c in rev)
    assert canonical({"b": 1, "a": "č"}) == '{"a":"č","b":1}'.encode()
    changed = copy.deepcopy(example_menu)
    changed["items"][0]["name"] = "Garage 2"
    assert menu_rev(changed) != rev
    key = bytes(range(32))
    door = example_menu["items"][1]
    arev = item_arev(door, key)
    assert len(arev) == 8 and all(c in "0123456789abcdef" for c in arev)
    # A name, a template, a confirm or a color does not change arev.
    same = dict(door, name="Door", icon="mdi:lock", confirm={"text": "Sure?"}, states={})
    assert item_arev(same, key) == arev
    # The action fields change it.
    assert item_arev(dict(door, entity="lock.back_door"), key) != arev
    assert item_arev(dict(door, pin={"mode": "check"}), key) != arev
    # A climate mode is a part of the action: an old arev must not set another mode.
    ac = {"id": "aaaaa1", "type": "select", "name": "AC", "entity": "climate.x"}
    modes = [ac, dict(ac, mode="preset_mode"), dict(ac, mode="fan_mode")]
    assert len({item_arev(i, key) for i in modes}) == 3
    # Fixed: an item with no mode keeps the arev of an older version.
    assert item_arev(ac, key) == "c07baebc"
    alarm = example_menu["items"][6]
    assert item_arev(dict(alarm, pin={"mode": "code", "field": "code", "x": 1}), key) == item_arev(alarm, key)
    assert item_arev(dict(alarm, tap={"action": "alarm_control_panel.alarm_arm_away"}), key) != item_arev(alarm, key)


def test_arev_is_keyed(example_menu: dict[str, Any]) -> None:
    """arev is HMAC-SHA256 with the key of the installation (DESIGN.md 6.8)."""
    alarm = example_menu["items"][6]
    key = bytes(range(32))
    fields = {k: alarm[k] for k in ("type", "entity", "tap", "buttons", "level", "app") if k in alarm}
    if isinstance(alarm.get("pin"), dict):
        fields["pin"] = {k: alarm["pin"][k] for k in ("mode", "field") if k in alarm["pin"]}
    assert item_arev(alarm, key) == hmac.new(key, canonical(fields), hashlib.sha256).hexdigest()[:8]
    # Not the plain hash: without the key, a guess of tap.data cannot be tested.
    assert item_arev(alarm, key) != hashlib.sha256(canonical(fields)).hexdigest()[:8]
    assert item_arev(alarm, bytes(32)) != item_arev(alarm, key)
    with pytest.raises(ValueError):
        item_arev(alarm, b"")


@pytest.mark.parametrize(
    ("name", "good"),
    [
        ("RE_ID", "abc123"),
        ("RE_ENTITY", "light.x"),
        ("RE_ACTION", "light.turn_on"),
        ("RE_REQUEST_ID", "abcd1234"),
        ("RE_PIN", "1234"),
        ("RE_PIN_FIELD", "code"),
        ("RE_HEADER_INT", "1"),
        ("RE_HEADER_WATCH", "9f03a1c2"),
        ("RE_HEADER_APP", "1.0.0"),
        ("RE_REV", "0123456789ab"),
        ("RE_AREV", "0123abcd"),
    ],
)
def test_format_check_refuses_a_final_newline(name: str, good: str) -> None:
    """`$` also matches before a final newline: the checks must not."""
    from custom_components.ha_menu import actions, const

    pattern = getattr(const, name, None) or getattr(actions, name)
    assert pattern.match(good)
    assert not pattern.match(good + "\n")


async def test_select_mode_of_a_wrong_type(hass: HomeAssistant) -> None:
    """An error of the check, not an exception: the options are read for `many_options` too."""
    hass.states.async_set("climate.x", "heat", {"hvac_modes": ["heat"]})
    for mode in (["preset_mode"], {"a": 1}, 1):
        errors, _ = validate(base({"id": "aaaaa1", "type": "select", "name": "S", "entity": "climate.x", "mode": mode}), hass)
        assert [(e["path"], e["code"]) for e in errors] == [("items[0].mode", "bad_type")]


def test_select_mode_valid() -> None:
    for entity, mode in (("climate.x", "hvac_mode"), ("climate.x", "fan_mode"), ("fan.x", "preset_mode"), ("humidifier.x", "mode")):
        assert codes(base({"id": "aaaaa1", "type": "select", "name": "S", "entity": entity, "mode": mode})) == set()


def test_card_select_valid() -> None:
    # An empty select, an item that is not a tile, and a child of a group.
    assert codes(base(act(), card={"tiles": [], "title": "", "select": ""})) == set()
    assert codes(base(act(), card={"tiles": [], "title": "", "select": "aaaaa1"})) == set()
    group = {"id": "ggggg1", "type": "group", "name": "G", "items": [act("bbbbb1")]}
    assert codes(base(group, card={"tiles": [], "title": "", "select": "bbbbb1"})) == set()


# ---------------------------------------------------------------- code_not_checked (6.5)


def _lock_toggle(mode: str = "code", entity: str = "lock.x") -> dict[str, Any]:
    pin = {"mode": mode, "field": "code"} if mode == "code" else {"mode": mode}
    return {"id": "lock01", "type": "toggle", "name": "Door", "entity": entity, "pin": pin}


async def test_code_not_checked_on_a_lock_toggle(hass: HomeAssistant) -> None:
    hass.states.async_set("lock.x", "locked", {})
    _errors, warnings = validate(base(_lock_toggle()), hass)
    assert [(w["path"], w["code"]) for w in warnings] == [("items[0].pin.mode", "code_not_checked")]
    assert warnings[0]["message"] == (
        "This lock has no code format, so HA may not check the code: any digits can unlock it, "
        'and the 5-try lockout does not start. Use the mode "HA Menu checks the PIN".'
    )
    # A lock with a code format: HA checks the format of the code.
    hass.states.async_set("lock.x", "locked", {"code_format": "^\\d{4}$"})
    assert validate(base(_lock_toggle()), hass)[1] == []
    # Mode check: HA Menu checks the PIN.
    hass.states.async_set("lock.x", "locked", {})
    assert validate(base(_lock_toggle("check")), hass)[1] == []
    # A missing entity: only entity_missing.
    _errors, warnings = validate(base(_lock_toggle(entity="lock.gone")), hass)
    assert [w["code"] for w in warnings] == ["entity_missing"]
    # No hass: no check.
    assert validate(base(_lock_toggle()))[1] == []


async def test_code_not_checked_on_an_action(hass: HomeAssistant) -> None:
    hass.states.async_set("alarm_control_panel.a", "armed_away", {})
    tap = {"action": "alarm_control_panel.alarm_disarm", "target": {"entity_id": "alarm_control_panel.a"}}
    item = act(tap=tap, pin={"mode": "code", "field": "code"})
    _errors, warnings = validate(base(item), hass)
    assert [(w["path"], w["code"]) for w in warnings] == [("items[0].pin.mode", "code_not_checked")]
    assert warnings[0]["message"] == (
        "This alarm panel has no code format, so HA may not check the code: any digits can disarm it, "
        'and the 5-try lockout does not start. Use the mode "HA Menu checks the PIN".'
    )
    # One entity in a list counts too.
    one = act(tap=dict(tap, target={"entity_id": ["alarm_control_panel.a"]}), pin={"mode": "code"})
    assert [w["code"] for w in validate(base(one), hass)[1]] == ["code_not_checked"]
    # A lock action uses the lock text.
    hass.states.async_set("lock.x", "locked", {})
    lock = act(tap={"action": "lock.unlock", "target": {"entity_id": "lock.x"}}, pin={"mode": "code"})
    assert "any digits can unlock it" in validate(base(lock), hass)[1][0]["message"]
    # No check: a code format, a template target, more than one entity, another action.
    hass.states.async_set("alarm_control_panel.b", "armed_away", {"code_format": "number"})
    hass.states.async_set("alarm_control_panel.c", "armed_away", {})
    for target in (
        {"entity_id": "alarm_control_panel.b"},
        {"entity_id": "{{ 'alarm_control_panel.a' }}"},
        {"entity_id": ["alarm_control_panel.a", "alarm_control_panel.c"]},
        {"area_id": "hall"},
    ):
        item = act(tap=dict(tap, target=target), pin={"mode": "code"})
        assert validate(base(item), hass)[1] == [], target
    script = act(tap={"action": "script.disarm", "target": {"entity_id": "alarm_control_panel.a"}}, pin={"mode": "code"})
    assert validate(base(script), hass)[1] == []
