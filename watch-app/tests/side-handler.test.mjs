// shared/side-handler.js: each method of DESIGN.md 8.2, the settings checks,
// the demo, the phone block, the glyph map, Reset cache and the support text.
// The fetch is an in-memory fake: no network, no live HA.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createRequestHandler } from '../app/shared/side-handler.js'
import { MDI_GLYPHS } from '../app/shared/mdi-glyphs.js'
import { DEMO_CALL_MS, DEMO_PIN } from '../app/shared/demo.js'
import { callBudgetMs, CALL_SEND_LIMIT_MS } from '../app/shared/messages.js'
import { fakeTimers, settle } from './fake_clock.mjs'
import * as fx from './fixtures/answers.mjs'

const A = 'https://first.example'
const B = 'https://second.example:8123'
const CTX = { src: 10551552, wid: '9f03a1c2', app: '1.0.0', build: 2 }

// A storage of settings, with the calls of setItem.
function storage(init = {}) {
  const data = Object.assign({ haUrl: A, token: fx.TEST_TOKEN }, init)
  const writes = []
  return {
    data,
    writes,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      writes.push([k, v])
      data[k] = v
    }
  }
}

// routes: { 'GET /api/ha_menu/menu': (req) => ({ status, body }) | body }.
// dead: hosts whose fetch rejects. Each fetch goes into calls.
function fakeFetch(routes = {}, { dead = [], calls = [] } = {}) {
  const defaults = {
    'GET /api/ha_menu/info': () => fx.info(),
    'GET /api/ha_menu/menu': () => fx.menu(),
    'GET /api/ha_menu/states': () => fx.states(),
    'GET /api/ha_menu/history': () => fx.history(),
    'POST /api/ha_menu/call': () => fx.callOk()
  }
  const all = Object.assign(defaults, routes)
  return async (opts) => {
    const u = new URL(opts.url)
    const host = u.protocol + '//' + u.host
    calls.push({ url: opts.url, host, method: opts.method, headers: opts.headers, body: opts.body ? JSON.parse(opts.body) : null })
    if (dead.includes(host)) throw new Error('connect refused')
    const route = all[opts.method + ' ' + u.pathname]
    if (!route) return { status: 404, body: '404: Not Found' }
    const r = route(opts)
    if (r && typeof r.status === 'number' && 'body' in r) return { status: r.status, body: JSON.stringify(r.body) }
    return { status: 200, body: JSON.stringify(r) }
  }
}

function make(st, fetch, extra = {}) {
  return createRequestHandler({ getItem: st.getItem, setItem: st.setItem, fetch, ...extra })
}

test('MENU: the integration answer plus glyph and the phone block', async () => {
  const st = storage({ haptics: '1' })
  const calls = []
  const h = make(st, fakeFetch({}, { calls }))
  const ans = await h.handle({ method: 'MENU', params: { ctx: CTX } })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, A + '/api/ha_menu/menu')
  assert.equal(calls[0].headers['X-HA-Menu-Watch'], '9f03a1c2')
  assert.deepEqual(ans.phone, { demo: false, haptics: true, screen_on: false, reset: '' })
  assert.equal(ans.rev, '3f9c0a1b77e2')
  assert.equal(ans.items[0].glyph, MDI_GLYPHS.garage)
  assert.equal(ans.chips[1].glyph, MDI_GLYPHS['shield-home'])
  const group = ans.items.find((i) => i.id === 'g5h7hh')
  assert.equal(group.items[1].glyph, MDI_GLYPHS['window-shutter'])
  // the fields of 7.7 stay as they are
  const want = fx.menu()
  assert.deepEqual(ans.card, want.card, 'card goes whole, card.select too (DESIGN.md 7.7)')
  assert.deepEqual(ans.opts, want.opts)
})

test('MENU: api below APP_API_MIN gives UPDATE_INTEGRATION, api_min above APP_API gives UPDATE_APP', async () => {
  const old = make(storage(), fakeFetch({ 'GET /api/ha_menu/menu': () => ({ ...fx.menu(), api: 0 }) }))
  await assert.rejects(old.handle({ method: 'MENU' }), { code: 'UPDATE_INTEGRATION', demo: false })
  const newer = make(storage(), fakeFetch({ 'GET /api/ha_menu/menu': () => ({ ...fx.menu(), api: 3, api_min: 2 }) }))
  await assert.rejects(newer.handle({ method: 'MENU' }), { code: 'UPDATE_APP', api_min: 2 })
})

test('STATES: { rev, chips, card, records, phone } with glyph, and rev in the query', async () => {
  const calls = []
  const h = make(storage(), fakeFetch({}, { calls }))
  const ans = await h.handle({ method: 'STATES', params: { rev: '3f9c0a1b77e2', ctx: CTX } })
  assert.equal(calls[0].url, A + '/api/ha_menu/states?rev=3f9c0a1b77e2')
  assert.deepEqual(Object.keys(ans).sort(), ['card', 'chips', 'phone', 'records', 'rev'])
  assert.equal(ans.records.k3f9aa.glyph, MDI_GLYPHS.garage)
  assert.equal(ans.chips[0].glyph, MDI_GLYPHS['lightbulb-group'])
})

test('STATES 409 gives STALE_MENU', async () => {
  const h = make(storage(), fakeFetch({ 'GET /api/ha_menu/states': () => ({ status: 409, body: { code: 'stale_menu', rev: 'x' } }) }))
  await assert.rejects(h.handle({ method: 'STATES', params: { rev: 'old' } }), { code: 'STALE_MENU', status: 409 })
})

test('CALL: the fields of the watch and budget_ms go to POST /call; the answer gets glyph', async () => {
  const timers = fakeTimers()
  const calls = []
  const h = make(storage(), fakeFetch({}, { calls }), { timers, now: timers.now })
  const params = { id: 'm2x1bb', arev: 'a1b2c3d4', request_id: '9f03a1c2-lq3x9k2-4fz81a', on: true, confirmed: true, pin: '1234', ctx: CTX, extra: 'x' }
  const ans = await h.handle({ method: 'CALL', params })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, 'POST')
  assert.equal(calls[0].url, A + '/api/ha_menu/call')
  assert.deepEqual(calls[0].body, {
    id: 'm2x1bb',
    arev: 'a1b2c3d4',
    request_id: '9f03a1c2-lq3x9k2-4fz81a',
    on: true,
    confirmed: true,
    pin: '1234',
    budget_ms: 6500
  })
  assert.equal(ans.ok, true)
  assert.equal(ans.item.glyph, MDI_GLYPHS.door)
  assert.equal('pending' in ans, false)
})

test('CALL: value, option and button go to HA; a pending answer stays pending', async () => {
  const calls = []
  const h = make(storage(), fakeFetch({ 'POST /api/ha_menu/call': () => ({ ok: true, pending: true, item: fx.callOk().item }) }, { calls }))
  const ans = await h.handle({ method: 'CALL', params: { id: 'k3f9aa', arev: '0c1d2e3f', request_id: 'r'.repeat(10), button: 'stop', value: 60, option: 'x' } })
  assert.equal(ans.pending, true)
  assert.equal(calls[0].body.button, 'stop')
  assert.equal(calls[0].body.value, 60)
  assert.equal(calls[0].body.option, 'x')
})

test('callBudgetMs: the rest of the 8 s minus the margin, clamped to 1000 to 6500', () => {
  assert.equal(callBudgetMs(0, 0), 6500)
  assert.equal(callBudgetMs(0, 500), 6000)
  assert.equal(callBudgetMs(0, 6000), 1000)
  assert.equal(callBudgetMs(0, 20000), 1000)
})

test('CALL after CALL_SEND_LIMIT_MS: TIMEOUT, nothing sent', async () => {
  let t = 0
  const calls = []
  const h = make(storage(), fakeFetch({}, { calls }), {
    now: () => {
      t += CALL_SEND_LIMIT_MS + 1
      return t
    }
  })
  await assert.rejects(h.handle({ method: 'CALL', params: { id: 'm2x1bb' } }), { code: 'TIMEOUT' })
  assert.equal(calls.length, 0)
})

test('CALL goes to the address that answered last, and only there', async () => {
  const calls = []
  const h = make(storage({ haUrl2: B }), fakeFetch({}, { dead: [A], calls }))
  await h.handle({ method: 'MENU' })
  assert.deepEqual(calls.map((c) => c.host), [A, B])
  calls.length = 0
  await h.handle({ method: 'CALL', params: { id: 'm2x1bb' } })
  assert.deepEqual(calls.map((c) => c.host), [B])
})

test('CALL with no good address and 2 addresses: GET /info picks the address, the POST goes there only', async () => {
  const calls = []
  const h = make(storage({ haUrl2: B }), fakeFetch({}, { dead: [A], calls }))
  // A new Side Service (a card tap): no read came before the CALL.
  await h.handle({ method: 'CALL', params: { id: 'm2x1bb', request_id: 'r'.repeat(10) } })
  assert.deepEqual(calls.map((c) => c.method + ' ' + c.url), [
    'GET ' + A + '/api/ha_menu/info',
    'GET ' + B + '/api/ha_menu/info',
    'POST ' + B + '/api/ha_menu/call'
  ])
  // The next CALL knows the address: no GET /info.
  calls.length = 0
  await h.handle({ method: 'CALL', params: { id: 'm2x1bb', request_id: 's'.repeat(10) } })
  assert.deepEqual(calls.map((c) => c.method + ' ' + c.host), ['POST ' + B])
})

test('CALL with no good address: no address answers GET /info gives NETWORK and no POST', async () => {
  const calls = []
  const h = make(storage({ haUrl2: B }), fakeFetch({}, { dead: [A, B], calls }))
  await assert.rejects(h.handle({ method: 'CALL', params: { id: 'm2x1bb' } }), { code: 'NETWORK' })
  assert.ok(calls.every((c) => c.method === 'GET'), JSON.stringify(calls.map((c) => c.method)))
})

test('CALL with no good address: an HTTP answer of address 1 to GET /info picks address 1', async () => {
  const calls = []
  const h = make(storage({ haUrl2: B }), fakeFetch({ 'GET /api/ha_menu/info': () => ({ status: 401, body: { code: 'auth' } }) }, { calls }))
  await h.handle({ method: 'CALL', params: { id: 'm2x1bb' } })
  assert.deepEqual(calls.map((c) => c.method + ' ' + c.host), ['GET ' + A, 'POST ' + A])
})

test('CALL after a new address in the settings: the old goodBase does not count, GET /info picks again', async () => {
  const C = 'https://third.example'
  const st = storage({ haUrl2: B })
  const calls = []
  const h = make(st, fakeFetch({}, { dead: [A], calls }))
  await h.handle({ method: 'MENU' })
  // goodBase is B. The operator replaces address 2 with C.
  st.data.haUrl2 = C
  calls.length = 0
  await h.handle({ method: 'CALL', params: { id: 'm2x1bb' } })
  assert.deepEqual(calls.map((c) => c.method + ' ' + c.host), ['GET ' + A, 'GET ' + C, 'POST ' + C])
})

// The phone part still runs from home: A answered last. Then the phone
// leaves home, and A is dead.
async function leftHome(dead, calls, extra = {}) {
  const h = make(storage(Object.assign({ haUrl2: B }, extra)), fakeFetch({}, { dead, calls }))
  await h.handle({ method: 'MENU' })
  dead.push(A)
  calls.length = 0
  return h
}

test('after a failed CALL, the next CALL picks the address again', async () => {
  const dead = []
  const calls = []
  const h = await leftHome(dead, calls)
  const call = { method: 'CALL', params: { id: 'm2x1bb', request_id: 'r'.repeat(10) } }
  await assert.rejects(h.handle(call), { code: 'NETWORK' })
  assert.deepEqual(calls.map((c) => c.method + ' ' + c.host), ['POST ' + A], 'one call, one address: B gets nothing')
  calls.length = 0
  // The Retry of the card: the same request_id, so HA can not run it twice.
  assert.equal((await h.handle(call)).ok, true)
  assert.deepEqual(calls.map((c) => c.method + ' ' + c.host), ['GET ' + A, 'GET ' + B, 'POST ' + B])
  assert.equal(calls[2].body.request_id, 'r'.repeat(10))
})

test('after a failed read on both addresses, the next CALL picks the address again too', async () => {
  const dead = []
  const calls = []
  const h = await leftHome(dead, calls)
  dead.push(B)
  await assert.rejects(h.handle({ method: 'STATES', params: { rev: 'x' } }), { code: 'NETWORK' })
  dead.pop()
  calls.length = 0
  await h.handle({ method: 'CALL', params: { id: 'm2x1bb' } })
  assert.deepEqual(calls.map((c) => c.method + ' ' + c.host), ['GET ' + A, 'GET ' + B, 'POST ' + B])
})

test('an HTTP error keeps the address: HA answered', async () => {
  const calls = []
  const busy = { 'POST /api/ha_menu/call': () => ({ status: 429, body: { code: 'busy', retry_after_ms: 500 } }) }
  const h = make(storage({ haUrl2: B }), fakeFetch(busy, { calls }))
  await h.handle({ method: 'MENU' })
  calls.length = 0
  for (let i = 0; i < 2; i++) await assert.rejects(h.handle({ method: 'CALL', params: { id: 'm2x1bb' } }), { code: 'BUSY' })
  assert.deepEqual(calls.map((c) => c.method + ' ' + c.host), ['POST ' + A, 'POST ' + A])
})

test('CALL with one address: no GET /info', async () => {
  const calls = []
  const h = make(storage(), fakeFetch({}, { calls }))
  await h.handle({ method: 'CALL', params: { id: 'm2x1bb' } })
  assert.deepEqual(calls.map((c) => c.method), ['POST'])
})

test('CALL errors keep their extra fields and get demo', async () => {
  const h = make(storage(), fakeFetch({ 'POST /api/ha_menu/call': () => ({ status: 428, body: { code: 'confirm_required', confirm: 'Unlock?' } }) }))
  await assert.rejects(h.handle({ method: 'CALL', params: { id: 'm2x1bb' } }), (e) => {
    assert.deepEqual(e, { code: 'CONFIRM', message: 'confirm_required', status: 428, demo: false, confirm: 'Unlock?' })
    return true
  })
})

test('HISTORY: the answer of the integration as it is', async () => {
  const calls = []
  const h = make(storage(), fakeFetch({}, { calls }))
  assert.deepEqual(await h.handle({ method: 'HISTORY', params: { id: 's4t1dd' } }), fx.history())
  assert.equal(calls[0].url, A + '/api/ha_menu/history?id=s4t1dd')
  const h2 = make(storage(), fakeFetch({ 'GET /api/ha_menu/history': () => ({ status: 503, body: { code: 'history_slow' } }) }))
  await assert.rejects(h2.handle({ method: 'HISTORY', params: { id: 's4t1dd' } }), { code: 'NO_HISTORY' })
})

test('the settings checks send nothing: NOT_SET_UP, BAD_ADDRESS, BAD_TOKEN', async () => {
  const calls = []
  const f = fakeFetch({}, { calls })
  for (const [init, code] of [
    [{ haUrl: '' }, 'NOT_SET_UP'],
    [{ token: '' }, 'NOT_SET_UP'],
    [{ haUrl: 'homeassistant.local' }, 'BAD_ADDRESS'],
    [{ token: 'abc.def' }, 'BAD_TOKEN']
  ]) {
    for (const method of ['MENU', 'STATES', 'CALL', 'HISTORY']) {
      await assert.rejects(make(storage(init), f).handle({ method, params: {} }), { code, demo: false })
    }
  }
  assert.equal(calls.length, 0)
})

test('one valid address is enough: the other one gets no request', async () => {
  for (const [init, host] of [
    [{ haUrl2: 'https://second.example/lovelace/0' }, A],
    [{ haUrl: 'first.example', haUrl2: B }, B]
  ]) {
    const calls = []
    const h = make(storage(init), fakeFetch({}, { calls }))
    // a CALL with no known address, then a read: no GET /info to pick, 1 address only
    await h.handle({ method: 'CALL', params: { id: 'm2x1bb' } })
    await h.handle({ method: 'MENU' })
    assert.deepEqual(calls.map((c) => c.method + ' ' + c.host), ['POST ' + host, 'GET ' + host])
  }
  // The valid address is dead: no request goes to the other one.
  const calls = []
  const h = make(storage({ haUrl2: 'https://second.example/lovelace/0' }), fakeFetch({}, { dead: [A], calls }))
  await assert.rejects(h.handle({ method: 'MENU' }), { code: 'NETWORK' })
  assert.deepEqual(calls.map((c) => c.host), [A])
})

test('a settings change applies at the next request', async () => {
  const st = storage({ haUrl: '' })
  const h = make(st, fakeFetch())
  await assert.rejects(h.handle({ method: 'MENU' }), { code: 'NOT_SET_UP' })
  st.data.haUrl = A
  assert.equal((await h.handle({ method: 'MENU' })).rev, '3f9c0a1b77e2')
})

test('an unknown method: UNKNOWN_METHOD with demo', async () => {
  await assert.rejects(make(storage(), fakeFetch()).handle({ method: 'NOPE' }), { code: 'UNKNOWN_METHOD', demo: false })
})

test('DEMO writes the setting demo and answers { ok: true }', async () => {
  const st = storage({ testRequest: 'old' })
  const h = make(st, fakeFetch())
  assert.deepEqual(await h.handle({ method: 'DEMO', params: { on: true } }), { ok: true })
  assert.equal(st.data.demo, '1')
  assert.equal(st.data.testRequest, '', 'the old Test result goes away')
  await h.handle({ method: 'DEMO', params: { on: false } })
  assert.equal(st.data.demo, '0')
})

test('demo on: MENU, STATES, CALL and HISTORY come from the demo, no request leaves the phone', async () => {
  const timers = fakeTimers()
  const calls = []
  // Not set up: the demo still works (it starts from "Try the demo").
  const st = storage({ haUrl: '', token: '', demo: '1' })
  const h = make(st, fakeFetch({}, { calls }), { timers, now: timers.now })
  const menu = await h.handle({ method: 'MENU', params: { ctx: CTX } })
  assert.equal(menu.phone.demo, true)
  assert.ok(menu.items.length >= 8)
  assert.ok(menu.items.every((i) => typeof i.glyph === 'number'))
  const states = await h.handle({ method: 'STATES', params: { rev: menu.rev } })
  assert.equal(states.phone.demo, true)
  const door = menu.items.find((i) => i.type === 'toggle')
  const r = await settle(
    h.handle({ method: 'CALL', params: { id: door.id, arev: door.arev, request_id: 'req-0001', on: door.on, confirmed: true } }),
    timers,
    { step: 50 }
  )
  assert.equal(r.ok, true)
  assert.ok(r.at >= DEMO_CALL_MS, 'the demo answers after 600 ms')
  assert.equal(r.value.item.on, !door.on)
  const info = menu.items.find((i) => i.type === 'info' && i.history)
  const hist = await h.handle({ method: 'HISTORY', params: { id: info.id } })
  assert.equal(hist.bars.length, 24)
  assert.equal(calls.length, 0)
})

test('demo errors carry demo: true; a demo PIN item needs the PIN', async () => {
  const timers = fakeTimers()
  const h = make(storage({ demo: '1' }), fakeFetch(), { timers, now: timers.now })
  const menu = await h.handle({ method: 'MENU' })
  const alarm = menu.items.find((i) => i.pin === true)
  const wrong = await settle(h.handle({ method: 'CALL', params: { id: alarm.id, arev: alarm.arev, request_id: 'req-0002', pin: '0000' } }), timers)
  assert.equal(wrong.ok, false)
  assert.equal(wrong.error.code, 'PIN_WRONG')
  assert.equal(wrong.error.demo, true)
  assert.equal(wrong.error.tries_left, 4)
  const good = await settle(h.handle({ method: 'CALL', params: { id: alarm.id, arev: alarm.arev, request_id: 'req-0003', pin: DEMO_PIN } }), timers)
  assert.equal(good.value.item.raw, 'disarmed')
})

test('an error of a real request has demo: false; after the demo is turned off the next request goes to HA', async () => {
  const st = storage({ demo: '1' })
  const calls = []
  const h = make(st, fakeFetch({}, { calls }))
  await h.handle({ method: 'MENU' })
  assert.equal(calls.length, 0)
  st.data.demo = '0'
  const m = await h.handle({ method: 'MENU' })
  assert.equal(m.phone.demo, false)
  assert.equal(calls.length, 1)
})

test('Reset cache: the id goes to phone.reset, and a new id clears goodBase', async () => {
  const st = storage({ haUrl2: B, resetCache: 'r1' })
  const calls = []
  const dead = [A]
  const h = make(st, fakeFetch({}, { dead, calls }))
  const m = await h.handle({ method: 'MENU' })
  assert.equal(m.phone.reset, 'r1')
  dead.length = 0
  calls.length = 0
  await h.handle({ method: 'STATES', params: { rev: 'x' } })
  assert.deepEqual(calls.map((c) => c.host), [B], 'goodBase is B')
  st.data.resetCache = 'r2'
  calls.length = 0
  const s = await h.handle({ method: 'STATES', params: { rev: 'x' } })
  assert.equal(s.phone.reset, 'r2')
  assert.deepEqual(calls.map((c) => c.host), [A], 'the memory is cleared: the first address again')
})

test('a failed request writes the support text; no token, no address in it', async () => {
  const st = storage()
  const h = make(st, fakeFetch({ 'GET /api/ha_menu/menu': () => ({ status: 403, body: { code: 'not_allowed' } }) }))
  await assert.rejects(h.handle({ method: 'MENU', params: { ctx: CTX } }), { code: 'NOT_ALLOWED' })
  const text = st.data.supportText
  assert.match(text, /^HA Menu app 1\.0\.0 \(API 1\), watch 10551552\n/)
  assert.match(text, /Last error: NOT_ALLOWED \(HTTP 403\)/)
  assert.ok(!text.includes(fx.TEST_TOKEN.slice(0, 8)))
  assert.ok(!text.includes('first.example'))
  // the same text again: no second write
  const n = st.writes.length
  await assert.rejects(h.handle({ method: 'MENU', params: { ctx: CTX } }))
  assert.equal(st.writes.length, n)
})

test('Test: info on each address, menu on the first allowed one; the support text gets the result', async () => {
  const st = storage({ haUrl2: B })
  const calls = []
  const h = make(st, fakeFetch({}, { dead: [B], calls }))
  await h.handle({ method: 'MENU', params: { ctx: CTX } })
  calls.length = 0
  const r = await h.test()
  assert.deepEqual(r.lines, [
    { n: 1, ok: true, version: '1.0.0', user: 'Watch' },
    { n: 2, ok: false, code: 'NETWORK' }
  ])
  assert.deepEqual(r.last, { ok: true, count: 9 })
  assert.deepEqual(calls.map((c) => c.method + ' ' + c.url), [
    'GET ' + A + '/api/ha_menu/info',
    'GET ' + B + '/api/ha_menu/info',
    'GET ' + A + '/api/ha_menu/menu'
  ])
  assert.equal(calls[0].headers['X-HA-Menu-Device'], '10551552', 'the headers of the last ctx')
  assert.match(st.data.supportText, /Integration 1\.0\.0 \(API 1, min 1\)/)
  assert.match(st.data.supportText, /Test: address 1 OK, address 2 NETWORK/)
})

test('Test in demo mode: the answer comes from the demo menu, no request leaves the phone', async () => {
  const st = storage({ haUrl2: B, demo: '1', supportText: 'old support text' })
  const calls = []
  const h = make(st, fakeFetch({}, { calls }))
  const before = st.data.supportText
  const r = await h.test()
  assert.equal(calls.length, 0, 'no fetch with the token in demo mode')
  assert.deepEqual(r.lines, [])
  assert.equal(r.last.ok, true)
  const menu = await h.handle({ method: 'MENU', params: {} })
  assert.equal(r.last.count, menu.items.length)
  assert.equal(calls.length, 0)
  assert.equal(st.data.supportText, before, 'the support text does not change')
})

test('a method name of Object.prototype is UNKNOWN_METHOD and sends nothing', async () => {
  for (const method of ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf']) {
    const calls = []
    const h = make(storage(), fakeFetch({}, { calls }))
    await assert.rejects(h.handle({ method, params: { ctx: CTX } }), { code: 'UNKNOWN_METHOD', demo: false })
    assert.equal(calls.length, 0, method)
  }
})
