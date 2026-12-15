"""The word of HA for an entity state that the watch does not know (DESIGN.md 7.1)."""

from __future__ import annotations

from homeassistant.core import HomeAssistant, State, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.translation import async_get_cached_translations

from .domains import domain_of

# The states that the watch translates by itself, in the watch language:
# STATE_KEYS of watch-app/app/shared/texts.js. A test compares the 2 lists.
WATCH_STATES = frozenset({
    "on", "off", "unavailable", "unknown", "locked", "unlocked", "locking",
    "unlocking", "open", "closed", "opening", "closing", "jammed",
})

# The domains where "on" and "off" say nothing to a person ("on" of a door).
ON_OFF_DOMAINS = ("binary_sensor", "update")


@callback
def state_word(hass: HomeAssistant, state: State) -> str:
    """Return the word of HA in the language of the HA system, or "".

    "" means: the watch shows its own word, or the raw state. Reads only the
    translation cache of HA: no file and no wait, so it is safe in a render.
    The order is the order of async_translate_state of HA. That function joins
    the texts of all integrations on each call, this one reads 2 of them.
    """
    raw = state.state
    domain = domain_of(state.entity_id)
    on_off = raw in ("on", "off") and domain in ON_OFF_DOMAINS
    if raw in WATCH_STATES and not on_off:
        return ""
    language = hass.config.language
    common = async_get_cached_translations(hass, language, "entity_component", domain)
    plain = common.get(f"component.{domain}.entity_component._.state.{raw}", "")
    word = ""
    entry = er.async_get(hass).async_get(state.entity_id)
    if entry is not None and entry.translation_key:
        own = async_get_cached_translations(hass, language, "entity", entry.platform)
        word = own.get(f"component.{entry.platform}.entity.{domain}.{entry.translation_key}.state.{raw}", "")
    if not word and (device_class := state.attributes.get("device_class")):
        word = common.get(f"component.{domain}.entity_component.{device_class}.state.{raw}", "")
    word = word or plain
    # The plain "On" of a binary sensor says no more than the word of the watch.
    if word == raw or (domain == "binary_sensor" and on_off and word == plain):
        return ""
    return word
