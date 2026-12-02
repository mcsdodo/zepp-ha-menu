// Settings of HA Menu, stored in settingsStorage on the phone.
// The Settings App writes them and the Side Service reads them.
// Each value is a plain string: the Settings App calls setItem itself,
// so the format does not depend on the settingsKey prop of the UI.

export const SETTINGS_KEYS = {
  haUrl: 'haUrl',
  haUrl2: 'haUrl2',
  token: 'token',
  menuPath: 'menuPath',
  // The Test button (shared/settings-test.js): the Settings App writes a new
  // id to testRequest; the Side Service writes testResult (JSON { id, ok, text }).
  testRequest: 'testRequest',
  testResult: 'testResult'
}

// Defaults: SPEC.md, table "Settings (phone)".
export const SETTINGS_DEFAULTS = {
  haUrl: 'https://homeassistant.example.com',
  haUrl2: '',
  token: '',
  menuPath: '/local/garmin/menu.json'
}

function asText(value) {
  if (value === undefined || value === null) return null
  return String(value).trim()
}

// getItem: (key) => string | null | undefined
// An empty HA address or menu address falls back to the default.
// The second HA address and the token can be empty.
export function readSettings(getItem) {
  const out = {}
  for (const name of ['haUrl', 'haUrl2', 'token', 'menuPath']) {
    const value = asText(getItem(SETTINGS_KEYS[name]))
    if (value === null || (value === '' && SETTINGS_DEFAULTS[name] !== '')) {
      out[name] = SETTINGS_DEFAULTS[name]
    } else {
      out[name] = value
    }
  }
  return out
}

// The token in the Settings App (screens.json "settings": "eyJhbGciOi...
// (skrytý)"). The TextInput of the Settings App has no password prop
// (zeppos-docs textinput.mdx), so the page never puts the token into the
// field value: the value is '' and the placeholder shows the first
// TOKEN_SHOWN characters and "... (skrytý)".
export const TOKEN_SHOWN = 10
export const TOKEN_HIDDEN = '... (skrytý)'

// The placeholder of the token field: the hidden token, or emptyText when
// no token is set.
export function tokenPlaceholder(token, emptyText) {
  const t = asText(token)
  if (!t) return emptyText
  return t.slice(0, TOKEN_SHOWN) + TOKEN_HIDDEN
}

// The new token from the text of the token field, or null for no change.
// An empty text does not clear the token: the field starts empty, so an
// empty text means "not edited". A text that ends with TOKEN_HIDDEN is the
// placeholder copied into the field, not a token.
export function tokenFromInput(value) {
  const t = asText(value)
  if (!t) return null
  if (t.slice(-TOKEN_HIDDEN.length) === TOKEN_HIDDEN) return null
  return t
}
