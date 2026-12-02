// The Side Service timeouts (shared/ha-client.js, side-handler.js) with a
// fake clock and fetch functions that hang. No network, no live HA.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { createHaClient } from '../app/shared/ha-client.js'
import { createRequestHandler } from '../app/shared/side-handler.js'
import { parseMenu } from '../app/shared/menu.js'
import {
  READ_FETCH_MS,
  READ_BUDGET_MS,
  REASON_MS,
  SERVICE_FETCH_MS,
  CALL_SEND_LIMIT_MS,
  CALL_TIMEOUT_MS,
  ZML_SHAKE_MS,
  CALL_TRANSFER_MS,
  CALL_ANSWER_MARGIN_MS
} from '../app/shared/messages.js'
import { fakeTimers, settle } from './fake_clock.mjs'
import { FIXTURE_MENU } from './mock_ha.mjs'

const MENU_TEXT = readFileSync(FIXTURE_MENU, 'utf8')
const REV = parseMenu(MENU_TEXT).rev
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
  // A request can reach the phone ZML_SHAKE_MS + CALL_TRANSFER_MS after the
  // tap. The service POST must still start before the watch shows "Bez
  // odpovede" (the comment in messages.js).
  assert.ok(ZML_SHAKE_MS + CALL_TRANSFER_MS + CALL_SEND_LIMIT_MS <= CALL_TIMEOUT_MS)
  assert.ok(CALL_SEND_LIMIT_MS >= 1000, 'room for a menu GET on the LAN after a restart')
  assert.ok(CALL_ANSWER_MARGIN_MS > 0 && CALL_ANSWER_MARGIN_MS < CALL_TIMEOUT_MS)
})

// A fetch for one CALL: the service POST answers after serviceMs, the
// template read after readMs (or never), the menu after menuMs.
function callFetch(timers, { serviceMs = 10, readMs = 10, menuMs = 10, calls = [] } = {}) {
  return (opts) => {
    calls.push({ url: opts.url, at: timers.now() })
    const isService = opts.url.includes('/api/services/')
    const isRead = opts.url.endsWith('/api/template')
    const ms = isService ? serviceMs : isRead ? readMs : menuMs
    if (ms === null) return hang()
    const body = isRead ? '{"0": "\ud83d\udd12 zatvoren\u00e1"}' : isService ? '[]' : MENU_TEXT
    return new Promise((resolve) => timers.setTimeout(() => resolve({ status: 200, body }), ms))
  }
}

test('CALL: the state read after the POST ends in time for the watch; a hanging read gives ok with no item', async () => {
  const timers = fakeTimers()
  const calls = []
  const h = handler(timers, callFetch(timers, { serviceMs: 5000, readMs: null, calls }))
  await settle(h.handle({ method: 'MENU' }), timers)
  calls.length = 0
  const r = await settle(h.handle({ method: 'CALL', params: { path: '0', rev: REV } }), timers)
  assert.equal(r.ok, true)
  assert.deepEqual(r.value, { ok: true, item: null })
  assert.ok(r.at <= CALL_TIMEOUT_MS - CALL_ANSWER_MARGIN_MS, 'answered at ' + r.at)
  assert.ok(r.at < CALL_TIMEOUT_MS)
  assert.equal(calls.filter((c) => c.url.endsWith('/api/template')).length, 1, 'one read, on one address')
})

test('CALL: a POST that ends after the read time: no read, ok with no item', async () => {
  const timers = fakeTimers()
  const calls = []
  const h = handler(timers, callFetch(timers, { serviceMs: CALL_TIMEOUT_MS - CALL_ANSWER_MARGIN_MS, calls }))
  await settle(h.handle({ method: 'MENU' }), timers)
  calls.length = 0
  const r = await settle(h.handle({ method: 'CALL', params: { path: '0', rev: REV } }), timers, { step: 10 })
  assert.deepEqual(r.value, { ok: true, item: null })
  assert.equal(calls.filter((c) => c.url.endsWith('/api/template')).length, 0, 'no read with no time left')
})

test('CALL: a fast POST still gets its state read', async () => {
  const timers = fakeTimers()
  const h = handler(timers, callFetch(timers, { serviceMs: 300, readMs: 200 }))
  await settle(h.handle({ method: 'MENU' }), timers)
  const r = await settle(h.handle({ method: 'CALL', params: { path: '0', rev: REV } }), timers, { step: 10 })
  assert.deepEqual(r.value, { ok: true, item: { state: 'zatvorená', color: 'ok', lead: 'lock' } })
})

test('CALL after a restart: a menu GET longer than CALL_SEND_LIMIT_MS sends no service', async () => {
  const timers = fakeTimers()
  const calls = []
  const h = handler(timers, callFetch(timers, { menuMs: CALL_SEND_LIMIT_MS + 500, calls }))
  const r = await settle(h.handle({ method: 'CALL', params: { path: '3', rev: REV } }), timers)
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'TIMEOUT')
  assert.equal(calls.filter((c) => c.url.includes('/api/services/')).length, 0)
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
  const r = await settle(h.handle({ method: 'STATES', params: { rev: REV } }), timers)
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
  const r = await settle(h.handle({ method: 'CALL', params: { path: '3', rev: REV } }), timers)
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
  const r = await settle(h.handle({ method: 'CALL', params: { path: '3', rev: REV } }), timers)
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'TIMEOUT')
  assert.equal(calls.filter((c) => c.url.includes('/api/services/')).length, 0, 'the TV is not switched late')
})

test('CALL after a restart with a fast menu GET sends the service', async () => {
  const timers = fakeTimers()
  const calls = []
  const h = handler(timers, fakeFetch(timers, { calls }))
  const r = await settle(h.handle({ method: 'CALL', params: { path: '3', rev: REV } }), timers)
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

// Found in the simulator 2026-12-02: the Side Service fetch honors its
// timeout field and rejects at that time. A slow service POST then came
// back as NETWORK ("HA nedostupný"), and the row did not wait for a new
// state. HA can still run a service after a timeout, so it must be TIMEOUT.
test('a service POST whose fetch rejects at its own timeout gives TIMEOUT, not NETWORK', async () => {
  const timers = fakeTimers()
  const calls = []
  const fetch = (opts) => {
    calls.push({ url: opts.url, timeout: opts.timeout })
    if (!opts.url.includes('/api/services/')) return fakeFetch(timers)(opts)
    return new Promise((resolve, reject) =>
      timers.setTimeout(() => reject(new Error('timeout')), opts.timeout - 1)
    )
  }
  const client = createHaClient({ fetch, settings, timers, now: timers.now })
  let err = null
  // step 1: the rejection reaches the client before the next timer fires.
  await settle(client.callService('script', 'tv_mode', { mode: 'Off' }).catch((e) => (err = e)), timers, { step: 1 })
  assert.equal(err && err.code, 'TIMEOUT')
  const post = calls.find((c) => c.url.includes('/api/services/'))
  assert.ok(post.timeout > SERVICE_FETCH_MS, 'the fetch timeout is longer than the client timer')
})
