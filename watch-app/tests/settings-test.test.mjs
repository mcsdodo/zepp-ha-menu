// The Test button of the Settings App (shared/settings-test.js), against
// tests/mock_ha.mjs only.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import { createRequestHandler } from '../app/shared/side-handler.js'
import { createTestRunner, testView, testText, newTestId, parseTestResult } from '../app/shared/settings-test.js'
import { SETTINGS_KEYS } from '../app/shared/settings.js'
import { startMockHa } from './mock_ha.mjs'
import { makeZeppFetch } from './zepp_fetch.mjs'

let mock
const zeppFetch = makeZeppFetch()
const DEAD = 'http://127.0.0.1:9'

before(async () => {
  mock = await startMockHa({ template: () => '{}' })
})
after(async () => {
  await mock.close()
})
beforeEach(() => {
  mock.calls.length = 0
  mock.clearOverrides()
})

// settingsStorage with a change hook, as the Side Service sees it.
function storage(initial) {
  const data = Object.assign({}, initial)
  const listeners = []
  return {
    data,
    getItem: (k) => (k in data ? data[k] : undefined),
    setItem: (k, v) => {
      data[k] = v
      for (const fn of listeners) fn({ key: k, newValue: v })
    },
    onChange: (fn) => listeners.push(fn)
  }
}

function setup(extra = {}) {
  const st = storage(Object.assign({ haUrl: mock.url, token: mock.token }, extra))
  const handler = createRequestHandler({ getItem: st.getItem, fetch: zeppFetch })
  let runs = 0
  const runner = createTestRunner({
    getItem: st.getItem,
    setItem: st.setItem,
    run: () => {
      runs += 1
      return handler.test()
    }
  })
  st.onChange(() => runner.check())
  return { st, runner, runs: () => runs }
}

async function press(st, id) {
  st.setItem(SETTINGS_KEYS.testRequest, id)
  for (let i = 0; i < 50 && !(parseTestResult(st.getItem(SETTINGS_KEYS.testResult)) || {}).id; i++) {
    await new Promise((r) => setTimeout(r, 10))
  }
  await new Promise((r) => setTimeout(r, 20))
}

test('Test: OK, 5 položiek, with one menu GET and one template POST', async () => {
  const { st, runs } = setup()
  assert.deepEqual(testView(st.getItem), { text: '', state: 'none' })
  await press(st, 'a1')
  const r = parseTestResult(st.getItem(SETTINGS_KEYS.testResult))
  assert.deepEqual(r, { id: 'a1', ok: true, text: 'OK, 5 položiek' })
  assert.deepEqual(testView(st.getItem), { text: 'OK, 5 položiek', state: 'ok' })
  assert.deepEqual(
    mock.calls.map((c) => c.method + ' ' + c.path),
    ['GET /local/garmin/menu.json', 'POST /api/template']
  )
  assert.equal(runs(), 1, 'its own write of the result does not run the test again')
})

test('Test: a bad token gives Zlý token, and the result has no token', async () => {
  const { st } = setup({ token: 'wrong-token-value' })
  await press(st, 'b1')
  const raw = st.getItem(SETTINGS_KEYS.testResult)
  assert.deepEqual(parseTestResult(raw), { id: 'b1', ok: false, text: 'Zlý token' })
  assert.ok(!raw.includes('wrong-token-value'))
  assert.equal(testView(st.getItem).state, 'error')
})

test('Test: no route gives HA nedostupný', async () => {
  const { st } = setup({ haUrl: DEAD })
  await press(st, 'c1')
  assert.equal(parseTestResult(st.getItem(SETTINGS_KEYS.testResult)).text, 'HA nedostupný')
})

test('Test: HTTP 404 of the menu', async () => {
  mock.override('/local/garmin/menu.json', { status: 404, body: 'nf' })
  const { st } = setup()
  await press(st, 'd1')
  assert.equal(parseTestResult(st.getItem(SETTINGS_KEYS.testResult)).text, 'Chyba: HTTP 404')
})

test('Test: each press runs once, a new press runs again', async () => {
  const { st, runner, runs } = setup()
  await press(st, 'e1')
  assert.equal(await runner.check(), false, 'the same id does not run again (a Side Service start)')
  await press(st, 'e2')
  assert.equal(runs(), 2)
  assert.equal(parseTestResult(st.getItem(SETTINGS_KEYS.testResult)).id, 'e2')
})

test('Test: other settings changes do nothing', async () => {
  const { st, runs } = setup()
  st.setItem('token', 'x')
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(runs(), 0)
})

test('testView: running while the result is for an older id', () => {
  const data = { [SETTINGS_KEYS.testRequest]: 'n2', [SETTINGS_KEYS.testResult]: JSON.stringify({ id: 'n1', ok: true, text: 'OK' }) }
  assert.deepEqual(testView((k) => data[k]), { text: 'Testujem...', state: 'running' })
})

test('testText and newTestId', () => {
  assert.equal(testText({ ok: true, count: 1 }), 'OK, 1 položka')
  assert.equal(testText({ ok: false, error: { code: 'INTERNAL', message: 'boom' } }), 'Chyba: boom')
  assert.notEqual(newTestId(1, 0.1), newTestId(1, 0.2))
  assert.equal(parseTestResult('{bad'), null)
})
