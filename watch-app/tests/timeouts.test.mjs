// The Side Service timeouts (shared/ha-client.js, side-handler.js) with a
// fake clock and fetch functions that hang. No network, no live HA.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createHaClient, SERVICE_FETCH_EXTRA_MS } from '../app/shared/ha-client.js'
import { createRequestHandler } from '../app/shared/side-handler.js'
import { createCardAction } from '../app/shared/card-action.js'
import {
  READ_FETCH_MS,
  READ_BUDGET_MS,
  REASON_MS,
  SERVICE_FETCH_MS,
  CALL_SEND_LIMIT_MS,
  CALL_PROBE_FETCH_MS,
  CALL_TIMEOUT_MS,
  ZML_SHAKE_MS,
  CALL_TRANSFER_MS,
  CALL_ANSWER_MARGIN_MS,
  CALL_BUDGET_MAX_MS,
  REFRESH_MS
} from '../app/shared/messages.js'
import { fakeTimers, settle } from './fake_clock.mjs'
import * as fx from './fixtures/answers.mjs'

const A = 'http://first.example'
const B = 'http://second.example'
const store = { haUrl: A, haUrl2: B, token: fx.TEST_TOKEN }
const hang = () => new Promise(() => {})

// A fetch: hosts in 'dead' hang, other hosts answer after 'delay' ms (fake time).
function fakeFetch(timers, { dead = [], delay = {}, calls = [] } = {}) {
  return (opts) => {
    calls.push({ url: opts.url, method: opts.method, timeout: opts.timeout, at: timers.now() })
    const host = opts.url.slice(0, opts.url.indexOf('/', 8))
    if (dead.includes(host)) return hang()
    const body = JSON.stringify(opts.method === 'POST' ? fx.callOk() : fx.menu())
    return new Promise((resolve) => timers.setTimeout(() => resolve({ status: 200, body }), delay[host] || 10))
  }
}

function handler(timers, fetch, extra = {}) {
  const s = Object.assign({}, store, extra)
  return createRequestHandler({ getItem: (k) => s[k], setItem: () => {}, fetch, timers, now: timers.now })
}

test('the times fit together (messages.js)', () => {
  assert.ok(2 * READ_FETCH_MS <= READ_BUDGET_MS, 'both addresses get a full try')
  assert.ok(READ_BUDGET_MS < REASON_MS)
  assert.ok(CALL_SEND_LIMIT_MS < CALL_TIMEOUT_MS)
  assert.ok(SERVICE_FETCH_MS < CALL_TIMEOUT_MS)
  // A request can reach the phone ZML_SHAKE_MS + CALL_TRANSFER_MS after the
  // tap. The POST must still start before the watch shows "No answer".
  assert.ok(ZML_SHAKE_MS + CALL_TRANSFER_MS + CALL_SEND_LIMIT_MS <= CALL_TIMEOUT_MS)
  assert.ok(CALL_ANSWER_MARGIN_MS > 0 && CALL_ANSWER_MARGIN_MS < CALL_TIMEOUT_MS)
  // HA answers by the budget, before the fetch timer of the POST ends.
  assert.ok(CALL_BUDGET_MAX_MS < SERVICE_FETCH_MS)
  assert.equal(CALL_TIMEOUT_MS - CALL_ANSWER_MARGIN_MS, CALL_BUDGET_MAX_MS)
  assert.equal(REFRESH_MS, 8000)
})

test('MENU with both addresses dead answers before 10 s, after both were tried', async () => {
  const timers = fakeTimers()
  const calls = []
  const h = handler(timers, fakeFetch(timers, { dead: [A, B], calls }))
  const r = await settle(h.handle({ method: 'MENU' }), timers)
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'TIMEOUT')
  assert.deepEqual(calls.map((c) => c.url.slice(0, c.url.indexOf('/', 8))), [A, B])
  assert.ok(r.at <= READ_BUDGET_MS && r.at < REASON_MS)
  assert.equal(calls[0].timeout, READ_FETCH_MS)
})

test('MENU with the first address dead uses the second; the next request tries it first', async () => {
  const timers = fakeTimers()
  const calls = []
  const h = handler(timers, fakeFetch(timers, { dead: [A], calls }))
  const r = await settle(h.handle({ method: 'MENU' }), timers)
  assert.equal(r.ok, true)
  assert.ok(r.at <= READ_FETCH_MS + 100)
  calls.length = 0
  await settle(h.handle({ method: 'STATES', params: { rev: 'x' } }), timers)
  assert.equal(calls[0].url.slice(0, B.length), B)
})

test('a slow second address gets only the rest of the budget', async () => {
  const timers = fakeTimers()
  const calls = []
  const ha = createHaClient({ fetch: fakeFetch(timers, { dead: [A, B], calls }), settings: store, timers, now: timers.now, budgetMs: 6000 })
  const r = await settle(ha.menu(), timers)
  assert.equal(r.ok, false)
  assert.equal(calls[1].timeout, 2000)
  assert.ok(r.at <= 6000)
})

test('POST /call with no answer gives TIMEOUT after SERVICE_FETCH_MS, on one address only', async () => {
  const timers = fakeTimers()
  const calls = []
  const dead = []
  const h = handler(timers, fakeFetch(timers, { dead, calls }))
  // A read makes A the good address; then A stops to answer.
  await settle(h.handle({ method: 'MENU' }), timers)
  dead.push(A)
  calls.length = 0
  const r = await settle(h.handle({ method: 'CALL', params: { id: 'm2x1bb' } }), timers)
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'TIMEOUT')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].timeout, SERVICE_FETCH_MS + SERVICE_FETCH_EXTRA_MS)
  assert.ok(r.at >= SERVICE_FETCH_MS && r.at < SERVICE_FETCH_MS + 200)
})

test('after a CALL with no answer, the next CALL picks the address again, in time', async () => {
  const timers = fakeTimers()
  const calls = []
  const dead = []
  const h = handler(timers, fakeFetch(timers, { dead, calls }))
  await settle(h.handle({ method: 'MENU' }), timers)
  dead.push(A)
  calls.length = 0
  const first = await settle(h.handle({ method: 'CALL', params: { id: 'm2x1bb' } }), timers)
  assert.equal(first.error.code, 'TIMEOUT')
  assert.equal(calls.length, 1)
  calls.length = 0
  const t0 = timers.now()
  const next = await settle(h.handle({ method: 'CALL', params: { id: 'm2x1bb' } }), timers)
  assert.equal(next.ok, true, JSON.stringify(next.error))
  assert.deepEqual(calls.map((c) => c.method + ' ' + c.url.slice(0, c.url.indexOf('/', 8))), ['GET ' + A, 'GET ' + B, 'POST ' + B])
  assert.ok(calls[2].at - t0 <= CALL_SEND_LIMIT_MS, 'POST at ' + (calls[2].at - t0))
})

test('after a failed read, a CALL still reaches a known address that is too slow for GET /info', async () => {
  const timers = fakeTimers()
  const calls = []
  const dead = [A]
  const h = handler(timers, fakeFetch(timers, { dead, delay: { [B]: CALL_PROBE_FETCH_MS + 500 }, calls }))
  await settle(h.handle({ method: 'MENU' }), timers)
  dead.push(B)
  assert.equal((await settle(h.handle({ method: 'STATES', params: { rev: 'x' } }), timers)).ok, false)
  dead.pop()
  calls.length = 0
  const t0 = timers.now()
  const r = await settle(h.handle({ method: 'CALL', params: { id: 'm2x1bb' } }), timers)
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const posts = calls.filter((c) => c.method === 'POST')
  assert.deepEqual(posts.map((c) => c.url.slice(0, B.length)), [B])
  assert.ok(posts[0].at - t0 <= CALL_SEND_LIMIT_MS, 'POST at ' + (posts[0].at - t0))
})

test('the card: HA got the POST but the answer is lost. Retry goes to the other address with the same request_id', async () => {
  const timers = fakeTimers()
  const posts = []
  const dead = []
  const net = fakeFetch(timers, { dead })
  const h = handler(timers, (o) => {
    if (o.method === 'POST') posts.push([o.url.slice(0, o.url.indexOf('/', 8)), JSON.parse(o.body).request_id])
    return net(o)
  })
  await settle(h.handle({ method: 'MENU' }), timers)
  dead.push(A)
  const wait = (ms) => settle(new Promise((resolve) => timers.setTimeout(resolve, ms)), timers)
  let n = 0
  const card = createCardAction({
    timers,
    confirm: '',
    name: 'Lamp',
    send: (p) => h.handle({ method: 'CALL', params: Object.assign({ id: 'm2x1bb' }, p) }),
    newRequestId: () => 'id' + ++n,
    t: (k) => k,
    onChange: () => {},
    onExit: () => {}
  })
  card.start()
  await wait(1000)
  card.tap()
  await wait(CALL_TIMEOUT_MS - 500)
  assert.equal(card.view().retry, true)
  assert.equal(card.retry(), true)
  await wait(1500)
  assert.equal(card.view().phase, 'done')
  assert.deepEqual(posts, [[A, 'id1'], [B, 'id1']])
})

test('a late failure of a CALL does not count against the address that a read found meanwhile', async () => {
  const timers = fakeTimers()
  const calls = []
  const dead = []
  const h = handler(timers, fakeFetch(timers, { dead, calls }))
  await settle(h.handle({ method: 'MENU' }), timers)
  dead.push(A)
  // The CALL waits 7 s for A. The read gives up on A after 4 s and finds B.
  const slow = h.handle({ method: 'CALL', params: { id: 'm2x1bb' } })
  const read = h.handle({ method: 'STATES', params: { rev: 'x' } })
  read.catch(() => {})
  const r = await settle(slow, timers)
  assert.equal(r.error.code, 'TIMEOUT')
  calls.length = 0
  await settle(h.handle({ method: 'CALL', params: { id: 'm2x1bb' } }), timers)
  assert.deepEqual(calls.map((c) => c.method + ' ' + c.url.slice(0, c.url.indexOf('/', 8))), ['POST ' + B])
})

test('a POST /call whose fetch rejects at its own timeout gives TIMEOUT, not NETWORK', async () => {
  const timers = fakeTimers()
  const fetch = (opts) => new Promise((resolve, reject) => timers.setTimeout(() => reject(new Error('timeout')), opts.timeout))
  const h = handler(timers, fetch, { haUrl2: '' })
  const r = await settle(h.handle({ method: 'CALL', params: { id: 'm2x1bb' } }), timers)
  assert.equal(r.error.code, 'TIMEOUT')
})

test('a CALL with no good address: GET /info on a hanging address 1 ends in time, the POST starts before CALL_SEND_LIMIT_MS', async () => {
  const timers = fakeTimers()
  const calls = []
  const h = handler(timers, fakeFetch(timers, { dead: [A], calls }))
  const t0 = timers.now()
  const r = await settle(h.handle({ method: 'CALL', params: { id: 'm2x1bb' } }), timers)
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.deepEqual(calls.map((c) => c.method + ' ' + c.url.slice(0, c.url.indexOf('/', 8))), ['GET ' + A, 'GET ' + B, 'POST ' + B])
  assert.equal(calls[0].timeout, CALL_PROBE_FETCH_MS)
  assert.ok(calls[2].at - t0 <= CALL_SEND_LIMIT_MS, 'POST at ' + (calls[2].at - t0))
})

test('a CALL with no good address and both addresses hanging: NETWORK before CALL_SEND_LIMIT_MS, no POST', async () => {
  const timers = fakeTimers()
  const calls = []
  const h = handler(timers, fakeFetch(timers, { dead: [A, B], calls }))
  const r = await settle(h.handle({ method: 'CALL', params: { id: 'm2x1bb' } }), timers)
  assert.equal(r.error.code, 'NETWORK')
  assert.ok(calls.every((c) => c.method === 'GET'))
  assert.ok(r.at <= CALL_SEND_LIMIT_MS, 'answer at ' + r.at)
})

test('the client with no fake timers still works (global setTimeout)', async () => {
  const fetch = async () => ({ status: 200, body: JSON.stringify(fx.menu()) })
  const m = await createHaClient({ fetch, settings: store }).menu()
  assert.equal(m.rev, '3f9c0a1b77e2')
})
