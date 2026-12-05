// shared/ha-client.js against the local mock of the integration
// (mock_ha.mjs). No live HA.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import { createHaClient, errorOfAnswer, headersFor, KINDS } from '../app/shared/ha-client.js'
import { readSettings } from '../app/shared/settings.js'
import { startMockHa } from './mock_ha.mjs'
import { makeZeppFetch } from './zepp_fetch.mjs'
import * as fx from './fixtures/answers.mjs'

let mock
const zeppFetch = makeZeppFetch()
// A port with no server: 127.0.0.1:9 (discard) refuses the connection.
const DEAD = 'http://127.0.0.1:9'
const CTX = { src: 10551552, wid: '9f03a1c2', app: '1.0.0', build: 2 }

before(async () => {
  mock = await startMockHa()
})
after(async () => {
  await mock.close()
})
beforeEach(() => {
  mock.calls.length = 0
  mock.clearOverrides()
})

function settings(extra = {}) {
  return readSettings((k) => ({ haUrl: mock.url, token: mock.token, ...extra })[k])
}

function client(extra = {}, opts = {}) {
  return createHaClient({ fetch: zeppFetch, settings: settings(extra), ctx: CTX, ...opts })
}

test('menu: one GET of /api/ha_menu/menu with the token and the 4 headers of HA Menu', async () => {
  const m = await client().menu()
  assert.deepEqual(m, fx.menu())
  assert.equal(mock.calls.length, 1)
  const c = mock.calls[0]
  assert.equal(c.method, 'GET')
  assert.equal(c.path, '/api/ha_menu/menu')
  assert.equal(c.authorization, 'Bearer ' + mock.token)
  assert.equal(c.headers['x-ha-menu-api'], '1')
  assert.equal(c.headers['x-ha-menu-app'], '1.0.0')
  assert.equal(c.headers['x-ha-menu-device'], '10551552')
  assert.equal(c.headers['x-ha-menu-watch'], '9f03a1c2')
  assert.equal(c.headers['content-type'], undefined)
  assert.equal(c.body, null)
})

test('headersFor: a value that fails the format check is not sent', () => {
  const h = headersFor('t', { src: '10x', wid: 'XYZ', app: 'a b' }, true)
  assert.equal(h['X-HA-Menu-Api'], '1')
  assert.equal(h['X-HA-Menu-Device'], undefined)
  assert.equal(h['X-HA-Menu-Watch'], undefined)
  assert.equal(h['X-HA-Menu-App'], undefined)
  assert.equal(h['Content-Type'], 'application/json')
  assert.equal(headersFor('', null, false).Authorization, undefined)
})

test('states, history and info: the paths and the query', async () => {
  assert.deepEqual(await client().states('3f9c0a1b77e2'), fx.states())
  assert.equal(mock.calls[0].path, '/api/ha_menu/states')
  assert.deepEqual(mock.calls[0].query, { rev: '3f9c0a1b77e2' })
  assert.deepEqual(await client().history('s4t1dd'), fx.history())
  assert.deepEqual(mock.calls[1].query, { id: 's4t1dd' })
  assert.deepEqual(await client().info(mock.url), fx.info())
  assert.equal(mock.calls[2].path, '/api/ha_menu/info')
})

test('call: POST /api/ha_menu/call with a JSON body', async () => {
  const body = fx.callRequest()
  const ans = await client().call(body)
  assert.deepEqual(ans, fx.callOk())
  const c = mock.calls[0]
  assert.equal(c.method, 'POST')
  assert.equal(c.headers['content-type'], 'application/json')
  assert.deepEqual(JSON.parse(c.body), body)
})

test('a body that is already an object, and a result without status, are accepted', async () => {
  const objFetch = async (opts) => {
    const r = await zeppFetch(opts)
    return { body: JSON.parse(r.body) }
  }
  const m = await createHaClient({ fetch: objFetch, settings: settings() }).menu()
  assert.equal(m.title, 'Home')
})

test('a 2xx body that is not JSON gives BAD_BODY', async () => {
  mock.override('/api/ha_menu/menu', { status: 200, body: 'not json', type: 'text/plain' })
  await assert.rejects(client().menu(), { code: 'BAD_BODY' })
})

test('401 gives AUTH by status, also with a text body', async () => {
  await assert.rejects(client({ token: 'a.b.c' }).menu(), { code: 'AUTH', status: 401 })
})

test('404 gives NO_INTEGRATION by status, with or without a body', async () => {
  mock.override('/api/ha_menu/menu', { status: 404, body: '404: Not Found', type: 'text/plain' })
  await assert.rejects(client().menu(), { code: 'NO_INTEGRATION', status: 404 })
  mock.override('/api/ha_menu/menu', { status: 404, body: { code: 'not_installed', message: 'x' } })
  await assert.rejects(client().menu(), { code: 'NO_INTEGRATION' })
})

test('the code of the body wins, and the extra fields go with the error', async () => {
  mock.override('/api/ha_menu/call', { status: 428, body: { message: 'x', code: 'confirm_required', confirm: 'Unlock?' } })
  await assert.rejects(client().call(fx.callRequest()), { code: 'CONFIRM', status: 428, confirm: 'Unlock?' })
  mock.override('/api/ha_menu/call', { status: 406, body: { code: 'pin_wrong', tries_left: 3 } })
  await assert.rejects(client().call(fx.callRequest()), { code: 'PIN_WRONG', tries_left: 3 })
  mock.override('/api/ha_menu/call', { status: 429, body: { code: 'busy', retry_after_ms: 1500 } })
  await assert.rejects(client().call(fx.callRequest()), { code: 'BUSY', retry_after_ms: 1500 })
  mock.override('/api/ha_menu/menu', { status: 426, body: { code: 'app_too_old', api: 1, api_min: 2 } })
  await assert.rejects(client().menu(), { code: 'UPDATE_APP', api: 1, api_min: 2 })
})

// DESIGN.md 4.6, the answers table: each status and code of /call.
test('errorOfAnswer: each code of the /call answers table', () => {
  const cases = [
    [400, 'bad_request', 'BAD_REQUEST'],
    [400, 'no_action', 'BAD_ITEM'],
    [403, 'not_allowed', 'NOT_ALLOWED'],
    [409, 'stale_item', 'STALE_MENU'],
    [410, 'unknown_item', 'BAD_ITEM'],
    [406, 'pin_wrong', 'PIN_WRONG'],
    [412, 'pin_not_set', 'PIN_NOT_SET'],
    [422, 'bad_value', 'BAD_VALUE'],
    [422, 'template_error', 'BAD_ITEM'],
    [422, 'no_service', 'BAD_ITEM'],
    [423, 'pin_locked', 'PIN_LOCKED'],
    [426, 'app_too_old', 'UPDATE_APP'],
    [428, 'confirm_required', 'CONFIRM'],
    [429, 'busy', 'BUSY'],
    [502, 'action_failed', 'ACTION_FAILED'],
    [503, 'not_ready', 'HTTP']
  ]
  for (const [status, code, want] of cases) {
    const e = errorOfAnswer(KINDS.call, status, JSON.stringify({ message: 'm', code }))
    assert.equal(e.code, want, status + ' ' + code)
    assert.equal(e.status, status)
  }
  const e = errorOfAnswer(KINDS.call, 502, { code: 'action_failed', detail: 'x'.repeat(200) })
  assert.equal(e.detail.length, 80)
  assert.equal(errorOfAnswer(KINDS.call, 423, { code: 'pin_locked', retry_after_s: 120 }).retry_after_s, 120)
})

// DESIGN.md 4.6, "Mapping": the fallback for each status with no body.
test('errorOfAnswer: the no-body table of each kind', () => {
  const table = [
    // status, CALL, MENU/STATES, HISTORY
    [400, 'BAD_REQUEST', 'BAD_REQUEST', 'BAD_REQUEST'],
    [401, 'AUTH', 'AUTH', 'AUTH'],
    [403, 'NOT_ALLOWED', 'NOT_ALLOWED', 'NOT_ALLOWED'],
    [404, 'NO_INTEGRATION', 'NO_INTEGRATION', 'NO_INTEGRATION'],
    [406, 'PIN_WRONG', 'HTTP', 'HTTP'],
    [409, 'STALE_MENU', 'STALE_MENU', 'HTTP'],
    [410, 'BAD_ITEM', 'HTTP', 'NO_HISTORY'],
    [412, 'PIN_NOT_SET', 'HTTP', 'HTTP'],
    [422, 'BAD_VALUE', 'HTTP', 'NO_HISTORY'],
    [423, 'PIN_LOCKED', 'HTTP', 'HTTP'],
    [426, 'UPDATE_APP', 'UPDATE_APP', 'UPDATE_APP'],
    [428, 'CONFIRM', 'HTTP', 'HTTP'],
    [429, 'BUSY', 'HTTP', 'HTTP'],
    [500, 'HTTP', 'HTTP', 'HTTP'],
    [502, 'ACTION_FAILED', 'HTTP', 'HTTP'],
    [503, 'HTTP', 'HTTP', 'NO_HISTORY']
  ]
  for (const [status, call, read, history] of table) {
    for (const body of [undefined, '', 'Bad Gateway']) {
      assert.equal(errorOfAnswer(KINDS.call, status, body).code, call, 'call ' + status)
      assert.equal(errorOfAnswer(KINDS.read, status, body).code, read, 'read ' + status)
      assert.equal(errorOfAnswer(KINDS.history, status, body).code, history, 'history ' + status)
    }
  }
  const pw = errorOfAnswer(KINDS.call, 406, undefined)
  assert.equal(pw.tries_left, undefined, 'no tries_left with no body')
})

test('errorOfAnswer, history: 410, 422 and 503 give NO_HISTORY also with a body', () => {
  assert.equal(errorOfAnswer(KINDS.history, 410, { code: 'unknown_item' }).code, 'NO_HISTORY')
  assert.equal(errorOfAnswer(KINDS.history, 422, { code: 'no_history' }).code, 'NO_HISTORY')
  assert.equal(errorOfAnswer(KINDS.history, 503, { code: 'history_slow' }).code, 'NO_HISTORY')
  assert.equal(errorOfAnswer(KINDS.history, 503, { code: 'not_ready' }).code, 'NO_HISTORY')
  assert.equal(errorOfAnswer(KINDS.history, 403, { code: 'not_allowed' }).code, 'NOT_ALLOWED')
})

test('an HTTP error does not try the second address', async () => {
  mock.override('/api/ha_menu/menu', { status: 500, body: 'x' })
  await assert.rejects(client({ haUrl2: 'http://localhost:' + mock.port }).menu(), { code: 'HTTP', status: 500 })
  assert.equal(mock.calls.length, 1)
})

test('a dead first address: the read goes to the second, and the client keeps it', async () => {
  const ha = client({ haUrl: DEAD, haUrl2: mock.url })
  assert.equal((await ha.menu()).title, 'Home')
  assert.equal(ha.lastBase(), mock.url)
  mock.calls.length = 0
  await ha.states('3f9c0a1b77e2')
  assert.equal(mock.calls.length, 1)
})

test('both addresses dead: NETWORK', async () => {
  await assert.rejects(client({ haUrl: DEAD, haUrl2: 'http://127.0.0.1:7' }).menu(), { code: 'NETWORK' })
})

test('call goes to one address only: a dead first address is not followed by the second', async () => {
  await assert.rejects(client({ haUrl: DEAD, haUrl2: mock.url }).call(fx.callRequest()), { code: 'NETWORK' })
  assert.equal(mock.calls.length, 0)
})

test('call goes to the address that answered last (preferBase)', async () => {
  await client({ haUrl: DEAD, haUrl2: mock.url }, { preferBase: mock.url }).call(fx.callRequest())
  assert.equal(mock.calls.length, 1)
})

test('info(base) asks only that address', async () => {
  await assert.rejects(client({ haUrl2: mock.url }).info(DEAD), { code: 'NETWORK' })
  assert.equal(mock.calls.length, 0)
})

test('no address: NOT_SET_UP', async () => {
  await assert.rejects(client({ haUrl: '' }).menu(), { code: 'NOT_SET_UP' })
})
