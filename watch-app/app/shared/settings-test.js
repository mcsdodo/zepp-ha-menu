// The Test button of the Settings App (SPEC.md, "Settings (phone)";
// screens.json "settings"): get the menu, run the state template once, and
// show "OK, N položiek" or the error.
//
// The Settings App cannot talk to the watch or run the test itself in a
// known way, so it goes through settingsStorage
// (platform.md, "The Settings App and settingsStorage"):
//   1. The Settings App writes a new id to SETTINGS_KEYS.testRequest.
//   2. The Side Service sees the change (onSettingsChange), runs the test
//      and writes SETTINGS_KEYS.testResult: JSON { id, ok, text }.
//   3. The Settings App builds again on each storage change and shows text.
// The result never holds the token or a settings value.

import { SETTINGS_KEYS } from './settings.js'
import { toPlainError } from './errors.js'
import { errorText, testOkText, TEXTS } from './texts.js'
import { buildStateTemplate } from './states.js'

// Runs the test with a client of ha-client.js. Returns { ok, count } or
// { ok: false, error } (a plain error object). N counts the items of the top
// level, as screens.json "settings" shows ("OK, 5 položiek" for menu.json).
export async function runSettingsTest(ha) {
  try {
    const menu = await ha.getMenu()
    const { template } = buildStateTemplate(menu)
    if (template) await ha.renderStates(template)
    return { ok: true, count: menu.items.length }
  } catch (err) {
    return { ok: false, error: toPlainError(err) }
  }
}

// The text for the Settings App.
export function testText(result) {
  if (!result) return ''
  if (result.ok) return testOkText(result.count)
  const text = errorText(result.error)
  return result.error && result.error.code === 'INTERNAL' ? text + ': ' + result.error.message : text
}

export function parseTestResult(raw) {
  if (typeof raw !== 'string' || raw === '') return null
  try {
    const r = JSON.parse(raw)
    return r && typeof r === 'object' && typeof r.id === 'string' ? r : null
  } catch (e) {
    return null
  }
}

// What the Settings App shows under the button: { text, state } with state
// 'none' (never tested), 'running', 'ok' or 'error'.
export function testView(getItem) {
  const id = getItem(SETTINGS_KEYS.testRequest)
  if (typeof id !== 'string' || id === '') return { text: '', state: 'none' }
  const r = parseTestResult(getItem(SETTINGS_KEYS.testResult))
  if (!r || r.id !== id) return { text: TEXTS.testRunning, state: 'running' }
  return { text: r.text, state: r.ok ? 'ok' : 'error' }
}

// A new request id for the button. A new value on each press, so that the
// storage change fires also when the operator presses Test twice.
export function newTestId(now, rand) {
  return String(now) + '-' + String(Math.floor(rand * 1e6))
}

// The Side Service part. Call check() on each settings change and at start.
// It does not use the arguments of the change (zml gives launchArgs at
// start, which the docs do not describe). It compares the request id with
// the id of the result, so its own write of testResult does not run the
// test again, and a test runs once per id.
//   getItem, setItem: settingsStorage. run(): Promise of runSettingsTest().
export function createTestRunner({ getItem, setItem, run }) {
  let running = null

  async function check() {
    const id = getItem(SETTINGS_KEYS.testRequest)
    if (typeof id !== 'string' || id === '' || id === running) return false
    const done = parseTestResult(getItem(SETTINGS_KEYS.testResult))
    if (done && done.id === id) return false
    running = id
    let result
    try {
      result = await run()
    } catch (err) {
      result = { ok: false, error: toPlainError(err) }
    }
    running = null
    // A newer press while the test ran: that id runs on the next change.
    setItem(SETTINGS_KEYS.testResult, JSON.stringify({ id: id, ok: !!result.ok, text: testText(result) }))
    if (getItem(SETTINGS_KEYS.testRequest) !== id) return check()
    return true
  }

  return { check: check }
}
