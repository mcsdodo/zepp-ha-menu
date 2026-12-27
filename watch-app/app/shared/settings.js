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
  // '1' while the Settings App asks "Remove the token?".
  tokenRemove: 'tokenRemove',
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
// (DESIGN.md 8.3, critique I2). A changed address removes the old Test result.
export function addressWrites(key, oldValue, value) {
  const v = asText(value)
  const changed = v !== asText(oldValue)
  const out = changed ? [CLEAR_TEST] : []
  out.push([SETTINGS_KEYS[key], v])
  if (v !== '' && changed) out.push([SETTINGS_KEYS.demo, '0'])
  return out
}

// The write that removes the result of the last Test. It goes before the
// new value, so the page never shows an old result for new values.
export const CLEAR_TEST = [SETTINGS_KEYS.testRequest, '']

// The writes of a text in the token field. No change: no writes.
export function tokenWrites(oldToken, value) {
  const token = tokenFromInput(value)
  if (token === null || token === asText(oldToken)) return []
  return [CLEAR_TEST, [SETTINGS_KEYS.tokenRemove, ''], [SETTINGS_KEYS.token, token]]
}

// The writes of "Yes, remove".
export function removeTokenWrites() {
  return [CLEAR_TEST, [SETTINGS_KEYS.tokenRemove, ''], [SETTINGS_KEYS.token, '']]
}

// The writes of the demo toggle.
export function demoWrites(on) {
  return [CLEAR_TEST, [SETTINGS_KEYS.demo, on ? '1' : '0']]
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

// The time of a button id as "14:32", or '' when there is no press in the
// last 24 h before now (ms).
export function buttonTime(id, now) {
  const m = /^(\d+)-\d+$/.exec(asText(id))
  if (!m) return ''
  const ms = Number(m[1])
  if (ms > now || now - ms >= 24 * 3600 * 1000) return ''
  const d = new Date(ms)
  const two = (n) => (n < 10 ? '0' : '') + n
  return two(d.getHours()) + ':' + two(d.getMinutes())
}
