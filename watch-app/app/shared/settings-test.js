// The Test button of the Settings App (SPEC.md, "Settings (phone)";
// DESIGN.md 8.3, "Test"). No @zos imports here.
//
// For each address that is set, in order: GET /api/ha_menu/info. Then, on
// the first address that answered with allowed: true (and API versions that
// fit): GET /api/ha_menu/menu. The result has one line for each address
// and a last line:
//   Address 1: OK, HA Menu 1.0.0, user Watch
//   Address 2: HA unreachable
//   OK, 9 items
//
// The Settings App cannot talk to the watch or run the test itself in a
// known way, so it goes through settingsStorage
// (platform.md, "The Settings App and settingsStorage"):
//   1. The Settings App writes a new id to SETTINGS_KEYS.testRequest.
//   2. The Side Service sees the change (onSettingsChange), runs the test
//      and writes SETTINGS_KEYS.testResult: JSON { id, ok, result }.
//   3. The Settings App builds again on each storage change and makes the
//      text in the language of the phone (testLines).
// The result is data, not text: the Side Service has no texts. It never
// holds the token or an address.

import { SETTINGS_KEYS, settingsError, tokenLooksValid } from './settings.js'
import { ERROR_CODES, toPlainError } from './errors.js'
import { APP_API, APP_API_MIN } from './messages.js'
import { isValidAddress, normalizeBaseUrl } from './url.js'
import { errorText } from './texts.js'

// The result of one Test:
//   lines: [{ n, ok, code?, status?, version?, user? }]  one for each set address
//   last:  { ok: true, count } | { ok: false, code, status?, user? }
//   info:  the info answer of the address of the last line, or null
//
// settings: readSettings(). client(base): a client of ha-client.js with
// info(base) and menu(base).
export async function runSettingsTest(settings, client) {
  const lines = []
  let info = null
  const fail = (code, extra) => ({ lines: lines, last: Object.assign({ ok: false, code: code }, extra || {}), info: info })
  const addresses = [settings.haUrl, settings.haUrl2]
  if (settingsError(settings) === ERROR_CODES.NOT_SET_UP) return fail(ERROR_CODES.NOT_SET_UP)
  const tokenOk = tokenLooksValid(settings.token)
  let good = null
  for (let i = 0; i < addresses.length; i++) {
    const a = addresses[i]
    if (!a) continue
    const n = i + 1
    if (!isValidAddress(a)) {
      lines.push({ n: n, ok: false, code: ERROR_CODES.BAD_ADDRESS })
      continue
    }
    if (!tokenOk) {
      lines.push({ n: n, ok: false, code: ERROR_CODES.BAD_TOKEN })
      continue
    }
    const base = normalizeBaseUrl(a)
    try {
      const ans = await client(base).info(base)
      const user = typeof ans.user === 'string' ? ans.user : ''
      const version = typeof ans.integration === 'string' ? ans.integration : ''
      if (!info) info = ans
      if (ans.allowed !== true) {
        lines.push({ n: n, ok: false, code: ERROR_CODES.NOT_ALLOWED, user: user })
      } else if (typeof ans.api === 'number' && ans.api < APP_API_MIN) {
        lines.push({ n: n, ok: false, code: ERROR_CODES.UPDATE_INTEGRATION })
      } else if (typeof ans.api_min === 'number' && ans.api_min > APP_API) {
        lines.push({ n: n, ok: false, code: ERROR_CODES.UPDATE_APP })
      } else {
        lines.push({ n: n, ok: true, version: version, user: user })
        if (good === null) {
          good = base
          info = ans
        }
      }
    } catch (err) {
      const e = toPlainError(err)
      const line = { n: n, ok: false, code: e.code }
      if (typeof e.status === 'number') line.status = e.status
      lines.push(line)
    }
  }
  if (good === null) {
    const first = lines[0]
    if (!first) return fail(ERROR_CODES.NOT_SET_UP)
    const extra = {}
    if (typeof first.status === 'number') extra.status = first.status
    if (first.user !== undefined) extra.user = first.user
    return fail(first.code, extra)
  }
  try {
    const menu = await client(good).menu(good)
    if (typeof menu.api === 'number' && menu.api < APP_API_MIN) return fail(ERROR_CODES.UPDATE_INTEGRATION)
    if (typeof menu.api_min === 'number' && menu.api_min > APP_API) return fail(ERROR_CODES.UPDATE_APP)
    const count = Array.isArray(menu.items) ? menu.items.length : 0
    return { lines: lines, last: { ok: true, count: count }, info: info }
  } catch (err) {
    const e = toPlainError(err)
    return fail(e.code, typeof e.status === 'number' ? { status: e.status } : null)
  }
}

// The support text summary of a result: [{ n, code }], code 'OK' for a good line.
export function testSummary(result) {
  if (!result || !Array.isArray(result.lines)) return []
  return result.lines.map((l) => ({ n: l.n, code: l.ok ? 'OK' : l.code }))
}

// The key of "OK, N items" for n: the Slovak plural forms (1; 2 to 4;
// 0 and 5 or more). The English texts of the 3 keys fit the same split.
export function testOkKey(n) {
  if (n === 1) return 'testOkOne'
  if (n >= 2 && n <= 4) return 'testOkFew'
  return 'testOkMany'
}

// The text of a failed line or last line. t: the text function (i18n.js).
function failText(item, t) {
  if (item.code === ERROR_CODES.NOT_ALLOWED && typeof item.user === 'string' && item.user !== '') {
    return t('testUserNotAllowed', { user: item.user })
  }
  if (item.code === ERROR_CODES.UPDATE_INTEGRATION) return t('testUpdateIntegration')
  if (item.code === ERROR_CODES.UPDATE_APP) return t('testUpdateApp')
  return errorText(item, t)
}

// The keys of the fixes. An update error has no fix: its text says what to do.
const FIX_KEYS = {
  BAD_ADDRESS: 'fixAddress',
  BAD_TOKEN: 'fixToken',
  AUTH: 'fixToken',
  NETWORK: 'fixNetwork',
  TIMEOUT: 'fixNetwork',
  NO_INTEGRATION: 'fixIntegration',
  NOT_ALLOWED: 'fixNotAllowed'
}

function fixText(code, t) {
  return Object.prototype.hasOwnProperty.call(FIX_KEYS, code) ? t(FIX_KEYS[code]) : ''
}

// The lines of a result for the Settings App: [{ text, tone, fix }], tone
// 'ok', 'error' or 'demo', fix '' for none. When no address is good, the
// last line would repeat the error of an address, so it is left out.
export function testLines(result, t) {
  if (!result || typeof result !== 'object') return []
  const out = []
  if (result.demo === true) out.push({ text: t('statusDemo'), tone: 'demo', fix: '' })
  const lines = Array.isArray(result.lines) ? result.lines : []
  for (const l of lines) {
    const text = l.ok ? t('testAddressOk', { version: l.version || '?', user: l.user || '?' }) : failText(l, t)
    out.push({ text: t('testAddressLine', { n: l.n, text: text }), tone: l.ok ? 'ok' : 'error', fix: l.ok ? '' : fixText(l.code, t) })
  }
  const last = result.last
  if (last && last.ok) out.push({ text: t(testOkKey(last.count), { n: last.count }), tone: 'ok', fix: '' })
  else if (last && (lines.length === 0 || lines.some((l) => l.ok))) {
    out.push({ text: failText(last, t), tone: 'error', fix: fixText(last.code, t) })
  }
  return out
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

// What the Settings App shows under the button: { lines (testLines), state } with state
// 'none' (never tested), 'running', 'ok' or 'error'.
export function testView(getItem, t) {
  const id = getItem(SETTINGS_KEYS.testRequest)
  if (typeof id !== 'string' || id === '') return { lines: [], state: 'none' }
  const r = parseTestResult(getItem(SETTINGS_KEYS.testResult))
  if (!r || r.id !== id) return { lines: [{ text: t('testRunning'), tone: 'running', fix: '' }], state: 'running' }
  return { lines: testLines(r.result, t), state: r.ok ? 'ok' : 'error' }
}

// The status line at the top of the Settings App: { text, tone }, tone
// 'demo', 'none', 'running', 'ok' or 'error'. settings: readSettings().
export function statusView(getItem, settings, t) {
  if (settings.demo) return { text: t('statusDemo'), tone: 'demo' }
  const setup = settingsError(settings)
  if (setup !== null) return { text: errorText({ code: setup }, t), tone: setup === ERROR_CODES.NOT_SET_UP ? 'none' : 'error' }
  const state = testView(getItem, t).state
  if (state === 'none') return { text: t('statusNotTested'), tone: 'none' }
  if (state === 'running') return { text: t('testRunning'), tone: 'running' }
  const result = parseTestResult(getItem(SETTINGS_KEYS.testResult)).result
  const last = (result && result.last) || {}
  if (last.ok) return { text: t('statusTestOk', { text: t(testOkKey(last.count), { n: last.count }) }), tone: 'ok' }
  return { text: failText(last, t), tone: 'error' }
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
    if (typeof id !== 'string' || id === '') return false
    // One test at a time. A newer press while a test runs waits: the end of
    // that test checks the id again.
    if (running !== null) return false
    const done = parseTestResult(getItem(SETTINGS_KEYS.testResult))
    if (done && done.id === id) return false
    running = id
    let result
    try {
      result = await run()
    } catch (err) {
      const e = toPlainError(err)
      result = { lines: [], last: { ok: false, code: e.code }, info: null }
    }
    running = null
    const ok = !!(result && result.last && result.last.ok)
    const stored = { lines: result.lines, last: result.last }
    if (result.demo === true) stored.demo = true
    setItem(SETTINGS_KEYS.testResult, JSON.stringify({ id: id, ok: ok, result: stored }))
    // A newer press while the test ran: that id runs on the next change.
    if (getItem(SETTINGS_KEYS.testRequest) !== id) return check()
    return true
  }

  return { check: check }
}
