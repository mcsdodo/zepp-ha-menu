// The Side Service timeouts (shared/ha-client.js, side-handler.js) with a
// fake clock and fetch functions that hang. No network, no live HA.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { createHaClient } from '../app/shared/ha-client.js'
import { createRequestHandler } from '../app/shared/side-handler.js'
import {
  READ_FETCH_MS,
  READ_BUDGET_MS,
  REASON_MS,
  SERVICE_FETCH_MS,
  CALL_SEND_LIMIT_MS,
  CALL_TIMEOUT_MS
} from '../app/shared/messages.js'
import { fakeTimers, settle } from './fake_clock.mjs'
import { FIXTURE_MENU } from './mock_ha.mjs'

const MENU_TEXT = readFileSync(FIXTURE_MENU, 'utf8')
const A = 'http://first.example'
const B = 'http://second.example'
const settings = { haUrl: A, haUrl2: B, token: 't', menuPath: '/local/garmin/menu.json' }
const hang = () => new Promise(() => {})

// A fetch: hosts in 'dead' hang, other hosts answer after 'delay' ms (fake time).
function fakeFetch(timers, { dead = [], delay = {}, calls = [] } = {}) {
  return (opts) => {
    calls.push({ url: opts.url, method: opts.method, timeout: opts.timeout, at: timers.now() })
    const host = opts.url.slice(0, opts.url.indexOf('/', 8))
    if (dead.includes(host)) return hang()
    const body = opts.url.endsWith('/api/template') ? '{}' : opts.url.includes('/api/services/') ? '[]' : MENU_TEXT
    return new Promise((resolve) => timers.setTimeout(() => resolve({ status: 200, body }), delay[host] || 10))
  }
}

function handler(timers, fetch, extra = {}) {
  const s = Object.assign({}, settings, extra)
  return createRequestHandler({ getItem: (k) => s[k], fetch, timers, now: timers.now })
}

test('the times fit together (messages.js)', () => {
  assert.ok(2 * READ_FETCH_MS <= READ_BUDGET_MS, 'both addresses get a full try')
  assert.ok(READ_BUDGET_MS < REASON_MS)
  assert.ok(CALL_SEND_LIMIT_MS < CALL_TIMEOUT_MS)
  assert.ok(SERVICE_FETCH_MS < CALL_TIMEOUT_MS)
})

test('MENU with both addresses dead answers before 10 s, after both were tried', async () => {
  const timers = fakeTimers()
  const calls = []
  const h = handler(timers, fakeFetch(timers, { dead: [A, B], calls }))
  const r = await settle(h.handle({ method: 'MENU' }), timers)
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'TIMEOUT')
  assert.ok(r.at <= READ_BUDGET_MS && r.at < REASON_MS, 'settled at ' + r.at)
  assert.deepEqual(calls.map((c) => c.url), [A + '/local/garmin/menu.json', B + '/local/garmin/menu.json'])
  assert.equal(calls[0].timeout, READ_FETCH_MS, 'the fetch also gets the timeout field')
})

test('MENU with the first address dead uses the second, and stays under the budget', async () => {
  const timers = fakeTimers()
  const calls = []
  const h = handler(timers, fakeFetch(timers, { dead: [A], calls }))
  const r = await settle(h.handle({ method: 'MENU' }), timers)
  assert.equal(r.ok, true)
  assert.equal(r.value.items.length, 5)
  assert.ok(r.at < REASON_MS)
  // The template goes to the address that answered, not to the dead one.
  assert.deepEqual(calls.map((c) => c.url), [A + '/local/garmin/menu.json', B + '/local/garmin/menu.json', B + '/api/template'])
})

test('the next request tries the good address first', async () => {
  const timers = fakeTimers()
  const calls = []
  const h = handler(timers, fakeFetch(timers, { dead: [A], calls }))
  await settle(h.handle({ method: 'MENU' }), timers)
  calls.length = 0
  const r = await settle(h.handle({ method: 'STATES' }), timers)
  assert.equal(r.ok, true)
  assert.ok(r.at < 1000, 'no wait for the dead address: ' + r.at)
  assert.deepEqual(calls.map((c) => c.url), [B + '/api/template'])
})

test('a slow second address: the template gets only the rest of the budget', async () => {
  const timers = fakeTimers()
  const calls = []
  const fetch = (opts) => {
    calls.push(opts.url)
    if (opts.url.startsWith(A)) return hang()
    if (opts.url.endsWith('/api/template')) return hang()
    return new Promise((resolve) => timers.setTimeout(() => resolve({ status: 200, body: MENU_TEXT }), 3900))
  }
  const h = handler(timers, fetch)
  const r = await settle(h.handle({ method: 'MENU' }), timers)
  assert.equal(r.ok, true, 'the menu comes, with the template error')
  assert.equal(r.value.error.code, 'TIMEOUT')
  assert.ok(r.at <= READ_BUDGET_MS, 'settled at ' + r.at)
})

test('a service POST with no answer gives TIMEOUT, on one address only', async () => {
  const timers = fakeTimers()
  const calls = []
  const fetch = (opts) => {
    calls.push(opts.url)
    if (opts.url.includes('/api/services/')) return hang()
    return fakeFetch(timers)(opts)
  }
  const h = handler(timers, fetch)
  await settle(h.handle({ method: 'MENU' }), timers)
  calls.length = 0
  const r = await settle(h.handle({ method: 'CALL', params: { path: '3' } }), timers)
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'TIMEOUT', 'not NETWORK: HA can still run the service')
  assert.equal(r.at, SERVICE_FETCH_MS)
  assert.equal(calls.filter((u) => u.includes('/api/services/')).length, 1)
})

test('CALL after a Side Service restart: no service POST when the menu GET took too long', async () => {
  const timers = fakeTimers()
  const calls = []
  // First address dead: the menu GET waits READ_FETCH_MS, then the second
  // address answers after 1.5 s: more than CALL_SEND_LIMIT_MS in all.
  const h = handler(timers, fakeFetch(timers, { dead: [A], delay: { [B]: 1500 }, calls }))
  const r = await settle(h.handle({ method: 'CALL', params: { path: '3' } }), timers)
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'TIMEOUT')
  assert.equal(calls.filter((c) => c.url.includes('/api/services/')).length, 0, 'the TV is not switched late')
})

test('CALL after a restart with a fast menu GET sends the service', async () => {
  const timers = fakeTimers()
  const calls = []
  const h = handler(timers, fakeFetch(timers, { calls }))
  const r = await settle(h.handle({ method: 'CALL', params: { path: '3' } }), timers)
  assert.equal(r.ok, true)
  assert.equal(calls.filter((c) => c.url.includes('/api/services/script/tv_mode')).length, 1)
})

test('the client with no fake timers still works (global setTimeout)', async () => {
  const ha = createHaClient({
    fetch: async () => ({ status: 200, body: MENU_TEXT }),
    settings
  })
  const menu = await ha.getMenu()
  assert.equal(menu.items.length, 5)
})
