// Settings of HA Menu, stored in settingsStorage on the phone
// (SPEC.md, "Settings (phone)"; DESIGN.md 8.3).
// The Settings App writes them and the Side Service reads them at each
// request. Each value is a plain string: the Settings App calls setItem
// itself, so the format does not depend on the settingsKey prop of the UI.
// No @zos imports here.

import { ERROR_CODES } from './errors.js'
import { isValidAddress, baseUrls } from './url.js'

export const SETTINGS_KEYS = {
  haUrl: 'haUrl',
  haUrl2: 'haUrl2',
  token: 'token',
  // Options: '1' on, '0' (or no value) off.
  demo: 'demo',
  haptics: 'haptics',
  screenOn: 'screenOn',
  // Reset cache: the Settings App writes a new id. The Side Service sends it
  // to the watch in phone.reset; the watch clears its cache for a new id.
  resetCache: 'resetCache',
  // The Test button (settings-test.js): the Settings App writes a new id to
  // testRequest; the Side Service writes testResult (JSON, settings-test.js).
  testRequest: 'testRequest',
  testResult: 'testResult',
  // Written by the Side Service (support.js). The user copies it by hand.
  supportText: 'supportText'
}

// All addresses and the token start empty (DESIGN.md 8.3, E2).
export const SETTINGS_DEFAULTS = {
  haUrl: '',
  haUrl2: '',
  token: '',
  demo: '0',
  haptics: '0',
  screenOn: '0'
}

// The placeholder of the first address.
export const ADDRESS_PLACEHOLDER = 'https://homeassistant.local:8123'

function asText(value) {
  if (value === undefined || value === null) return ''
  return String(value).trim()
}

function asFlag(value) {
  const t = asText(value)
  return t === '1' || t === 'true'
}

// getItem: (key) => string | null | undefined. Returns
// { haUrl, haUrl2, token, demo, haptics, screenOn, reset }
// (strings, 3 booleans, and the reset id or '').
export function readSettings(getItem) {
  const get = (name) => {
    try {
      return getItem(SETTINGS_KEYS[name])
    } catch (e) {
      return null
    }
  }
  return {
    haUrl: asText(get('haUrl')),
    haUrl2: asText(get('haUrl2')),
    token: asText(get('token')),
    demo: asFlag(get('demo')),
    haptics: asFlag(get('haptics')),
    screenOn: asFlag(get('screenOn')),
    reset: asText(get('resetCache'))
  }
}

// The character check of the token: a JWT, 3 parts (DESIGN.md 8.3).
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/

export function tokenLooksValid(token) {
  return TOKEN_PATTERN.test(asText(token))
}

// The setup error of the settings, or null (DESIGN.md 8.2). These send
// nothing to HA. One valid address is enough: url.js baseUrls leaves out an
// address that is not valid, and the Settings App shows a red line for it.
export function settingsError(settings) {
  if (!settings.haUrl && !settings.haUrl2) return ERROR_CODES.NOT_SET_UP
  if (!settings.token) return ERROR_CODES.NOT_SET_UP
  if (baseUrls(settings).length === 0) return ERROR_CODES.BAD_ADDRESS
  if (!tokenLooksValid(settings.token)) return ERROR_CODES.BAD_TOKEN
  return null
}

// The phone block of a MENU and STATES answer (DESIGN.md 8.1).
export function phoneBlock(settings) {
  return {
    demo: !!settings.demo,
    haptics: !!settings.haptics,
    screen_on: !!settings.screenOn,
    reset: settings.reset || ''
  }
}

// True for an address that is set and not valid: the app does not use it.
export function addressNotUsed(value) {
  return asText(value) !== '' && !isValidAddress(value)
}

// The writes of the Settings App when the first address changes to value:
// [[key, value], ...]. A new non-empty address turns the demo off
// (DESIGN.md 8.3, critique I2).
export function addressWrites(key, oldValue, value) {
  const v = asText(value)
  const out = [[SETTINGS_KEYS[key], v]]
  if (v !== '' && v !== asText(oldValue)) out.push([SETTINGS_KEYS.demo, '0'])
  return out
}

// The token in the Settings App. The TextInput of the Settings App has no
// password prop (zeppos-docs textinput.mdx), so the page never puts the
// token into the field value: the value is '' and the placeholder shows the
// first TOKEN_SHOWN characters and the text of the key tokenHidden.
export const TOKEN_SHOWN = 10

// The placeholder of the token field: the hidden token, or emptyText when
// no token is set. hiddenText: "... (hidden)" in the language of the phone.
export function tokenPlaceholder(token, emptyText, hiddenText) {
  const t = asText(token)
  if (!t) return emptyText
  return t.slice(0, TOKEN_SHOWN) + hiddenText
}

// The new token from the text of the token field, or null for no change.
// An empty text does not clear the token: the field starts empty, so an
// empty text means "not edited". A text that ends with "... (word)" is the
// placeholder copied into the field, not a token.
export function tokenFromInput(value) {
  const t = asText(value)
  if (!t) return null
  if (/\.\.\. \([^()]*\)$/.test(t)) return null
  return t
}

// A new id for a button (Test, Reset cache). A new value on each press, so
// that the storage change fires also when the button is pressed twice.
export function newButtonId(now, rand) {
  return String(now) + '-' + String(Math.floor(rand * 1e6))
}
