import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { createHaClient } from '../app/shared/ha-client.js'
import { createRequestHandler } from '../app/shared/side-handler.js'
import { readSettings } from '../app/shared/settings.js'
import { toPlainError } from '../app/shared/errors.js'
import { startMockHa, FIXTURE_MENU } from './mock_ha.mjs'
import { makeZeppFetch } from './zepp_fetch.mjs'

let mock
const zeppFetch = makeZeppFetch()
// A port with no server: 127.0.0.1:9 (discard) refuses the connection.
const DEAD = 'http://127.0.0.1:9'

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

test('getMenu: one GET of the menu address with the Bearer token', async () => {
  const menu = await createHaClient({ fetch: zeppFetch, settings: settings() }).getMenu()
  assert.equal(menu.items.length, 5)
  assert.equal(mock.calls.length, 1)
  assert.equal(mock.calls[0].method, 'GET')
  assert.equal(mock.calls[0].path, '/local/garmin/menu.json')
  assert.equal(mock.calls[0].authorization, 'Bearer ' + mock.token)
  assert.equal(mock.calls[0].body, null)
})

test('no token: no Authorization header', async () => {
  await createHaClient({ fetch: zeppFetch, settings: settings({ token: '' }) }).getMenu()
  assert.equal(mock.calls[0].authorization, null)
})

test('a body that is already an object is accepted', async () => {
  const objFetch = async (opts) => {
    const r = await zeppFetch(opts)
    return { ...r, body: JSON.parse(r.body) }
  }
  const menu = await createHaClient({ fetch: objFetch, settings: settings() }).getMenu()
  assert.equal(menu.title, 'Home')
})

test('a result without status is accepted', async () => {
  const noStatus = async (opts) => ({ body: (await zeppFetch(opts)).body })
  const menu = await createHaClient({ fetch: noStatus, settings: settings() }).getMenu()
  assert.equal(menu.items.length, 5)
})

test('HTTP 401 gives AUTH, other HTTP errors give HTTP with the status', async () => {
  mock.override('/local/garmin/menu.json', { status: 401, body: '401: Unauthorized', type: 'text/plain' })
  await assert.rejects(createHaClient({ fetch: zeppFetch, settings: settings() }).getMenu(), { code: 'AUTH', status: 401 })
  mock.override('/local/garmin/menu.json', { status: 404, body: '404: Not Found', type: 'text/plain' })
  await assert.rejects(createHaClient({ fetch: zeppFetch, settings: settings() }).getMenu(), { code: 'HTTP', status: 404 })
  mock.override('/local/garmin/menu.json', { status: 500, body: 'x', type: 'text/plain' })
  await assert.rejects(createHaClient({ fetch: zeppFetch, settings: settings() }).getMenu(), { code: 'HTTP', status: 500 })
})

test('an HTTP error does not try the second address', async () => {
  mock.override('/local/garmin/menu.json', { status: 500, body: 'x' })
  await assert.rejects(
    createHaClient({ fetch: zeppFetch, settings: settings({ haUrl2: mock.url + '/second' }) }).getMenu(),
    { code: 'HTTP' }
  )
  assert.equal(mock.calls.length, 1)
})

test('bad JSON gives BAD_BODY, a wrong shape gives BAD_MENU', async () => {
  mock.override('/local/garmin/menu.json', { status: 200, body: '<html>' })
  await assert.rejects(createHaClient({ fetch: zeppFetch, settings: settings() }).getMenu(), { code: 'BAD_BODY' })
  mock.override('/local/garmin/menu.json', { status: 200, body: '{"title":"x"}' })
  await assert.rejects(createHaClient({ fetch: zeppFetch, settings: settings() }).getMenu(), { code: 'BAD_MENU' })
})

test('no route to the first address: the client tries the second', async () => {
  const menu = await createHaClient({ fetch: zeppFetch, settings: settings({ haUrl: DEAD, haUrl2: mock.url }) }).getMenu()
  assert.equal(menu.items.length, 5)
  assert.equal(mock.calls.length, 1)
})

test('no route to any address gives NETWORK', async () => {
  await assert.rejects(createHaClient({ fetch: zeppFetch, settings: settings({ haUrl: DEAD }) }).getMenu(), { code: 'NETWORK' })
  const rejecting = () => Promise.reject({ code: 1, message: 'boom', data: null })
  await assert.rejects(createHaClient({ fetch: rejecting, settings: settings() }).getMenu(), { code: 'NETWORK', message: 'boom' })
})

test('no valid HA address gives NO_ADDRESS and no fetch', async () => {
  let n = 0
  const counting = async () => {
    n += 1
    return { status: 200, body: '{}' }
  }
  await assert.rejects(createHaClient({ fetch: counting, settings: settings({ haUrl: 'homeassistant.example.com' }) }).getMenu(), {
    code: 'NO_ADDRESS'
  })
  assert.equal(n, 0)
})

test('an absolute menu address is used as it is', async () => {
  const menu = await createHaClient({
    fetch: zeppFetch,
    settings: settings({ haUrl: DEAD, menuPath: mock.url + '/local/garmin/menu.json' })
  }).getMenu()
  assert.equal(menu.items.length, 5)
})

test('side handler: MENU answers names, types and paths', async () => {
  const store = { haUrl: mock.url, token: mock.token }
  const handler = createRequestHandler({ getItem: (k) => store[k], fetch: zeppFetch })
  const answer = await handler.handle({ jsonrpc: 'hmrpcv1', method: 'MENU' })
  assert.equal(answer.title, 'Home')
  assert.deepEqual(
    answer.items.map((i) => i.path + ' ' + i.type + ' ' + i.name),
    ['0 template Garáž', '1 template Auto', '2 tap Front door', '3 tap TV', '4 group Kids room']
  )
  assert.equal(answer.items[4].items.length, 5)
  // The answer must survive JSON, because zml sends it as JSON.
  assert.deepEqual(JSON.parse(JSON.stringify(answer)), answer)
})

test('side handler: the settings are read again on each request', async () => {
  const store = { haUrl: DEAD, token: mock.token }
  const handler = createRequestHandler({ getItem: (k) => store[k], fetch: zeppFetch })
  await assert.rejects(handler.handle({ method: 'MENU' }), { code: 'NETWORK' })
  store.haUrl = mock.url
  const answer = await handler.handle({ method: 'MENU' })
  assert.equal(answer.items.length, 5)
})

test('side handler: unknown method and errors become plain objects', async () => {
  const handler = createRequestHandler({ getItem: () => null, fetch: zeppFetch })
  const err = await handler.handle({ method: 'NOPE' }).catch((e) => e)
  assert.deepEqual(toPlainError(err), { code: 'UNKNOWN_METHOD', message: 'unknown method NOPE' })
  assert.deepEqual(toPlainError(new TypeError('x is undefined')), { code: 'INTERNAL', message: 'x is undefined' })
  assert.deepEqual(toPlainError({ code: 'HTTP', status: 500, message: 'HTTP', extra: 1 }), { code: 'HTTP', message: 'HTTP', status: 500 })
  const plain = toPlainError(err)
  assert.deepEqual(JSON.parse(JSON.stringify(plain)), plain)
})

test('the fixture is the menu that the mock serves', () => {
  assert.ok(readFileSync(FIXTURE_MENU, 'utf8').includes('"title": "Home"'))
})
