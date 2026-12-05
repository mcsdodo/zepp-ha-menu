// The Test button (shared/settings-test.js): the result data, the text
// lines in both languages, and the runner over settingsStorage.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  runSettingsTest,
  testLines,
  testView,
  testOkKey,
  createTestRunner,
  parseTestResult
} from '../app/shared/settings-test.js'
import { SETTINGS_KEYS } from '../app/shared/settings.js'
import { makeTestT } from './po.mjs'
import * as fx from './fixtures/answers.mjs'

const tEn = makeTestT('setting', 'en-US')
const tSk = makeTestT('setting', 'sk-SK')
const A = 'https://a.example'
const B = 'https://b.example'

function settings(extra = {}) {
  return { haUrl: A, haUrl2: '', token: fx.TEST_TOKEN, demo: false, haptics: false, screenOn: false, reset: '', ...extra }
}

// answers: { base: { info: () => ..., menu: () => ... } }; a function that
// throws gives that error.
function clients(answers, log = []) {
  return (base) => ({
    info: async (b) => {
      log.push('info ' + b)
      return answers[b].info()
    },
    menu: async (b) => {
      log.push('menu ' + b)
      return answers[b].menu()
    }
  })
}

test('the example of DESIGN.md 8.3: address 1 OK, address 2 unreachable, OK, 9 items', async () => {
  const log = []
  const r = await runSettingsTest(
    settings({ haUrl2: B }),
    clients(
      {
        [A]: { info: fx.info, menu: fx.menu },
        [B]: {
          info: () => {
            throw { code: 'NETWORK' }
          }
        }
      },
      log
    )
  )
  assert.deepEqual(log, ['info ' + A, 'info ' + B, 'menu ' + A])
  assert.deepEqual(testLines(r, tEn), ['Address 1: OK, HA Menu 1.0.0, user Watch', 'Address 2: HA unreachable', 'OK, 9 items'])
  assert.deepEqual(testLines(r, tSk), [
    'Adresa 1: OK, HA Menu 1.0.0, používateľ Watch',
    'Adresa 2: HA nedostupný',
    'OK, 9 položiek'
  ])
})

test('the menu is read on the first allowed address', async () => {
  const log = []
  const r = await runSettingsTest(
    settings({ haUrl2: B }),
    clients({ [A]: { info: () => ({ ...fx.info(), allowed: false }) }, [B]: { info: fx.info, menu: fx.menu } }, log)
  )
  assert.deepEqual(log, ['info ' + A, 'info ' + B, 'menu ' + B])
  assert.deepEqual(testLines(r, tEn), [
    'Address 1: User Watch is not allowed in HA Menu',
    'Address 2: OK, HA Menu 1.0.0, user Watch',
    'OK, 9 items'
  ])
})

test('allowed: false on all: the last line names the user', async () => {
  const r = await runSettingsTest(settings(), clients({ [A]: { info: () => ({ ...fx.info(), allowed: false }) } }))
  assert.equal(r.last.ok, false)
  assert.deepEqual(testLines(r, tEn), ['Address 1: User Watch is not allowed in HA Menu', 'User Watch is not allowed in HA Menu'])
})

test('api versions: an old integration and an old app', async () => {
  const old = await runSettingsTest(settings(), clients({ [A]: { info: () => ({ ...fx.info(), api: 0 }) } }))
  assert.deepEqual(testLines(old, tEn), ['Address 1: Update the HA Menu integration', 'Update the HA Menu integration'])
  const newer = await runSettingsTest(settings(), clients({ [A]: { info: () => ({ ...fx.info(), api: 3, api_min: 2 }) } }))
  assert.deepEqual(testLines(newer, tEn), ['Address 1: Update the HA Menu app', 'Update the HA Menu app'])
})

test('settings errors: not set up, a bad address line, a bad token line', async () => {
  const none = await runSettingsTest(settings({ haUrl: '' }), clients({}))
  assert.deepEqual(testLines(none, tEn), ['Not set up'])
  const bad = await runSettingsTest(settings({ haUrl: 'ha.example', haUrl2: B }), clients({ [B]: { info: fx.info, menu: fx.menu } }))
  assert.deepEqual(testLines(bad, tEn), ['Address 1: Wrong address', 'Address 2: OK, HA Menu 1.0.0, user Watch', 'OK, 9 items'])
  const tok = await runSettingsTest(settings({ token: 'abc' }), clients({}))
  assert.deepEqual(testLines(tok, tEn), ['Address 1: Check the token', 'Check the token'])
})

test('an HTTP error of the menu is the last line', async () => {
  const r = await runSettingsTest(
    settings(),
    clients({
      [A]: {
        info: fx.info,
        menu: () => {
          throw { code: 'HTTP', status: 500 }
        }
      }
    })
  )
  assert.deepEqual(testLines(r, tEn), ['Address 1: OK, HA Menu 1.0.0, user Watch', 'Error: HTTP 500'])
})

test('the Slovak plural of "OK, N items"', () => {
  assert.equal(testOkKey(1), 'testOkOne')
  assert.equal(testOkKey(3), 'testOkFew')
  assert.equal(testOkKey(0), 'testOkMany')
  assert.equal(testOkKey(5), 'testOkMany')
  const line = (n) => testLines({ lines: [], last: { ok: true, count: n } }, tSk)[0]
  assert.equal(line(1), 'OK, 1 položka')
  assert.equal(line(2), 'OK, 2 položky')
  assert.equal(line(5), 'OK, 5 položiek')
  assert.equal(testLines({ lines: [], last: { ok: true, count: 1 } }, tEn)[0], 'OK, 1 item')
})

function store(init = {}) {
  const data = { ...init }
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => (data[k] = v) }
}

test('the runner: one test per id, the result as data, the view in the language of the phone', async () => {
  const st = store({ [SETTINGS_KEYS.testRequest]: 'id1' })
  let runs = 0
  const runner = createTestRunner({
    getItem: st.getItem,
    setItem: st.setItem,
    run: async () => {
      runs += 1
      return { lines: [{ n: 1, ok: true, version: '1.0.0', user: 'Watch' }], last: { ok: true, count: 2 }, info: fx.info() }
    }
  })
  assert.deepEqual(testView(st.getItem, tEn), { lines: ['Testing...'], state: 'running' })
  assert.equal(await runner.check(), true)
  assert.equal(await runner.check(), false, 'the same id does not run again')
  assert.equal(runs, 1)
  const stored = parseTestResult(st.data[SETTINGS_KEYS.testResult])
  assert.equal(stored.id, 'id1')
  assert.equal(stored.ok, true)
  assert.ok(!('info' in stored.result), 'the info answer is not stored')
  assert.deepEqual(testView(st.getItem, tSk), { lines: ['Adresa 1: OK, HA Menu 1.0.0, používateľ Watch', 'OK, 2 položky'], state: 'ok' })
})

test('the runner writes a thrown error as a failed result', async () => {
  const st = store({ [SETTINGS_KEYS.testRequest]: 'id2' })
  const runner = createTestRunner({
    getItem: st.getItem,
    setItem: st.setItem,
    run: async () => {
      throw new Error('boom')
    }
  })
  await runner.check()
  assert.deepEqual(testView(st.getItem, tEn), { lines: ['Error'], state: 'error' })
})

test('no test yet: no lines', () => {
  assert.deepEqual(testView(() => null, tEn), { lines: [], state: 'none' })
})

test('the runner: a second press while a test runs runs the second test once, after the first', async () => {
  const data = { [SETTINGS_KEYS.testRequest]: 'A' }
  const runs = []
  const waits = []
  const runner = createTestRunner({
    getItem: (k) => (k in data ? data[k] : null),
    // A write is a settings change: the Side Service calls check() again.
    setItem: (k, v) => {
      data[k] = v
      runner.check()
    },
    run: () => {
      runs.push(data[SETTINGS_KEYS.testRequest])
      return new Promise((res) => waits.push(() => res({ lines: [], last: { ok: true, count: 1 } })))
    }
  })
  runner.check()
  data[SETTINGS_KEYS.testRequest] = 'B'
  runner.check()
  await new Promise((r) => setImmediate(r))
  assert.deepEqual(runs, ['A'], 'B waits while A runs')
  waits.shift()()
  await new Promise((r) => setImmediate(r))
  await new Promise((r) => setImmediate(r))
  assert.deepEqual(runs, ['A', 'B'])
  waits.shift()()
  await new Promise((r) => setImmediate(r))
  await new Promise((r) => setImmediate(r))
  assert.deepEqual(runs, ['A', 'B'])
  assert.equal(parseTestResult(data[SETTINGS_KEYS.testResult]).id, 'B')
})
