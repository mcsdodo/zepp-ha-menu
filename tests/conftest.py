"""Fixtures of the HA Menu tests (DESIGN.md 15.2).

- The custom integration is enabled for each test.
- `states`: demo-like states of the example menu of DESIGN.md 6.10.
- `services`: test services of the domains that the example menu calls.
  Each one records its call and changes the state as HA would.
- `phone_user`, `phone_token`: a normal (not admin) user with a token.
- `entry`: the loaded entry, the phone user allowed, the example menu saved.
"""

from __future__ import annotations

import asyncio
import copy
import json
from pathlib import Path
from typing import Any

import pytest

from homeassistant.auth.models import Credentials
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.setup import async_setup_component
from pytest_homeassistant.common import MockConfigEntry, MockUser

from custom_components.ha_menu.const import DEFAULT_OPTIONS, DOMAIN
from custom_components.ha_menu.runtime import HaMenuRuntime, get_runtime

FIXTURES = Path(__file__).parent / "fixtures"


def load_fixture(name: str) -> Any:
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations: None) -> None:
    """Load ha_menu from custom_components/ of this folder."""


@pytest.fixture
def example_menu() -> dict[str, Any]:
    """The full example of DESIGN.md 6.10."""
    return load_fixture("menu_example.json")


DEMO_STATES: dict[str, tuple[str, dict[str, Any]]] = {
    "cover.garage_door": ("closed", {"friendly_name": "Garage door"}),
    "cover.kitchen_window": ("closed", {"friendly_name": "Kitchen window", "current_position": 0}),
    "lock.front_door": ("locked", {"friendly_name": "Front door"}),
    "light.kitchen_lights": ("on", {"brightness": 255, "friendly_name": "Kitchen lights"}),
    "light.bed_light": ("off", {"friendly_name": "Bed light"}),
    "light.ceiling_lights": ("on", {"brightness": 180}),
    "light.living_room_rgbww_lights": ("on", {"brightness": 255}),
    "light.office_rgbw_lights": ("on", {"brightness": 255}),
    "light.entrance_color_white_lights": ("on", {"brightness": 255}),
    "switch.decorative_lights": ("on", {"friendly_name": "Decorative lights"}),
    "sensor.outside_temperature": ("15.6", {"unit_of_measurement": "°C", "friendly_name": "Outside temperature"}),
    "select.speed": ("ridiculous_speed", {"options": ["light_speed", "ridiculous_speed", "ludicrous_speed"]}),
    "climate.hvac": (
        "cool",
        {"min_temp": 7, "max_temp": 35, "target_temp_step": 1, "temperature": 21, "friendly_name": "Hvac"},
    ),
    # The demo alarm has the code 1234, so HA checks the code format (DESIGN.md 6.5).
    "alarm_control_panel.security": ("disarmed", {"friendly_name": "Security", "code_format": "number"}),
}


@pytest.fixture
async def states(hass: HomeAssistant) -> None:
    for entity_id, (state, attrs) in DEMO_STATES.items():
        hass.states.async_set(entity_id, state, attrs)


class ServiceLog:
    """The calls of the test services, and a gate to make a service slow."""

    def __init__(self) -> None:
        self.calls: list[ServiceCall] = []
        self.gate: asyncio.Event | None = None
        self.fail: Exception | None = None
        # entity_id -> new state, set by the next turn_on/turn_off; None: no change.
        self.no_change: set[str] = set()

    def last(self) -> ServiceCall:
        return self.calls[-1]


@pytest.fixture
async def services(hass: HomeAssistant) -> ServiceLog:
    """Register test services for the domains of the example menu."""
    log = ServiceLog()

    def new_state(domain: str, service: str, data: dict[str, Any], old: str) -> str | None:
        table = {
            ("light", "turn_on"): "on",
            ("light", "turn_off"): "off",
            ("switch", "turn_on"): "on",
            ("switch", "turn_off"): "off",
            ("lock", "lock"): "locked",
            ("lock", "unlock"): "unlocked",
            ("cover", "open_cover"): "open",
            ("cover", "close_cover"): "closed",
            ("cover", "stop_cover"): None,
            ("select", "select_option"): data.get("option"),
            ("climate", "set_temperature"): None,
            ("cover", "set_cover_position"): None,
        }
        return table.get((domain, service))

    async def handler(call: ServiceCall) -> None:
        log.calls.append(call)
        if log.gate is not None:
            await log.gate.wait()
        if log.fail is not None:
            raise log.fail
        ids = call.data.get("entity_id") or []
        if isinstance(ids, str):
            ids = [ids]
        for entity_id in ids:
            if entity_id in log.no_change:
                continue
            old = hass.states.get(entity_id)
            if old is None:
                continue
            attrs = dict(old.attributes)
            if call.domain == "light" and call.service == "turn_on" and "brightness_pct" in call.data:
                attrs["brightness"] = round(call.data["brightness_pct"] * 255 / 100)
            if call.domain == "climate" and "temperature" in call.data:
                attrs["temperature"] = call.data["temperature"]
            state = new_state(call.domain, call.service, dict(call.data), old.state)
            hass.states.async_set(entity_id, state if state is not None else old.state, attrs, context=call.context)

    for domain, names in {
        "light": ("turn_on", "turn_off"),
        "switch": ("turn_on", "turn_off"),
        "lock": ("lock", "unlock"),
        "cover": ("open_cover", "close_cover", "stop_cover", "set_cover_position"),
        "select": ("select_option",),
        "climate": ("set_temperature",),
        "script": ("goodnight",),
        "test": ("slow", "echo"),
    }.items():
        for name in names:
            hass.services.async_register(domain, name, handler)
    yield log
    if log.gate is not None:
        log.gate.set()


@pytest.fixture
async def phone_user(hass: HomeAssistant, local_auth: Any) -> MockUser:
    """A normal HA user named Watch (group system-users)."""
    group = await hass.auth.async_get_group("system-users")
    return MockUser(name="Watch", groups=[group]).add_to_hass(hass)


@pytest.fixture
async def phone_token(hass: HomeAssistant, phone_user: MockUser) -> str:
    credential = Credentials(
        id="mock-watch-credential",
        auth_provider_type="homeassistant",
        auth_provider_id=None,
        data={"username": "watch"},
        is_new=False,
    )
    phone_user.credentials.append(credential)
    refresh = await hass.auth.async_create_refresh_token(phone_user, "https://example.com/app", credential=credential)
    return hass.auth.async_create_access_token(refresh)


@pytest.fixture
def entry_options(phone_user: MockUser) -> dict[str, Any]:
    return {**DEFAULT_OPTIONS, "allowed_users": [phone_user.id]}


@pytest.fixture
async def entry(
    hass: HomeAssistant,
    states: None,
    services: ServiceLog,
    entry_options: dict[str, Any],
    example_menu: dict[str, Any],
) -> MockConfigEntry:
    """The loaded entry with the example menu saved."""
    assert await async_setup_component(hass, "input_boolean", {"input_boolean": {"guest_mode": {}}})
    config_entry = MockConfigEntry(domain=DOMAIN, title="HA Menu", data={}, options=entry_options)
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    await hass.async_block_till_done()
    runtime = get_runtime(hass)
    assert runtime is not None
    runtime.calls.budget_min_ms = 50
    result = await runtime.async_save_menu(copy.deepcopy(example_menu), runtime.menu_store.rev, None)
    assert result["ok"], result
    return config_entry


@pytest.fixture
def runtime(hass: HomeAssistant, entry: MockConfigEntry) -> HaMenuRuntime:
    rt = get_runtime(hass)
    assert rt is not None
    return rt


@pytest.fixture
async def phone(hass_client: Any, phone_token: str, entry: MockConfigEntry) -> Any:
    """An HTTP client with the phone token."""
    return await hass_client(phone_token)


async def save_menu(runtime: HaMenuRuntime, menu: dict[str, Any]) -> dict[str, Any]:
    result = await runtime.async_save_menu(copy.deepcopy(menu), runtime.menu_store.rev, None)
    assert result["ok"], result
    return result
