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
