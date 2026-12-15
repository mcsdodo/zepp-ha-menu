// shared/list-controller.js: the reads of a list screen, the timed refresh
// and its stop rules, the background read rules, a CALL answer that wins
// over an older STATES answer, the demo switch, Reset cache, NOT_SET_UP with
// and without a cache, and the CALL params (DESIGN.md 8.4 to 8.7, 8.10).
// Fake clock and fake requests, no @zos.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createListController } from '../app/shared/list-controller.js'
import { bootSession } from '../app/shared/session.js'
import { METHODS, REFRESH_MS, CALL_TIMEOUT_MS, READ_TIMEOUT_MS } from '../app/shared/messages.js'
import { DONE_MS } from '../app/shared/row-actions.js'
import { fakeTimers, deferred, flush } from './fake_clock.mjs'
import { tEn } from './po.mjs'
import * as fx from './fixtures/answers.mjs'

const CTX = { src: 10551552, wid: '9f03a1c2', app: '1.0.0', build: 2 }

function withPhone(m, phone) {
  return Object.assign(m, { phone: Object.assign({ demo: false, haptics: false, screen_on: false, reset: '' }, phone || {}) })
}

function setup({ cached = null, groupId = '', connected = true, timers = fakeTimers(), st = bootSession({}, cached) } = {}) {
  const reqs = []
  const cache = { writes: [], cleared: 0, write: (m, at) => cache.writes.push({ m, at }), clear: () => cache.cleared++ }
  const link = { up: connected }
  let n = 0
  const exits = []
  const c = createListController({
    st,
    groupId,
    timers,
    cache,
    ctx: CTX,
    t: tEn,
    connected: () => link.up,
    newRequestId: () => 'req-' + ++n,
    request: (method, params, timeout) => {
      const d = deferred()
      reqs.push({ method, params, timeout, d })
      return d.promise
    },
    onChange: () => {},
    onExit: () => exits.push(1)
  })
  return { timers, st, reqs, cache, c, link, exits }
}

const last = (reqs) => reqs[reqs.length - 1]

async function answer(s, data) {
  last(s.reqs).d.resolve(data)
  await flush()
}

async function fail(s, err) {
  last(s.reqs).d.reject(err)
  await flush()
}

test('first start: MENU with ctx, then the timed refresh sends STATES 8 s after the answer', async () => {
  const s = setup()
  s.c.start()
  assert.equal(s.reqs.length, 1)
  assert.equal(s.reqs[0].method, METHODS.MENU)
  assert.deepEqual(s.reqs[0].params, { ctx: CTX })
  assert.equal(s.reqs[0].timeout, READ_TIMEOUT_MS)
  assert.equal(s.c.head().spinner, true)
  await answer(s, withPhone(fx.menu()))
  assert.equal(s.st.menu.rev, '3f9c0a1b77e2')
  assert.equal(s.cache.writes.length, 1)
  s.timers.advance(REFRESH_MS - 1)
  assert.equal(s.reqs.length, 1)
  s.timers.advance(1)
  assert.equal(s.reqs.length, 2)
  assert.equal(s.reqs[1].method, METHODS.STATES)
  assert.deepEqual(s.reqs[1].params, { ctx: CTX, rev: '3f9c0a1b77e2' })
  // a background read shows no "Loading..."
  assert.equal(s.c.background(), true)
  assert.doesNotMatch(s.c.head().note, /Loading/)
})

test('the next timed read comes 8 s after the answer, not on a fixed interval', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  s.timers.advance(REFRESH_MS)
  assert.equal(s.reqs.length, 2)
  s.timers.advance(5000) // the STATES answer is slow
  await answer(s, withPhone(fx.states()))
  s.timers.advance(REFRESH_MS - 1)
  assert.equal(s.reqs.length, 2)
  s.timers.advance(1)
  assert.equal(s.reqs.length, 3)
})

test('a background error shows a strip only after 2 failures in a row; a good answer ends the count', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  s.timers.advance(REFRESH_MS)
  await fail(s, { code: 'NETWORK' })
  assert.equal(s.st.link.strip, null)
  assert.equal(s.c.head().strip, '')
  s.timers.advance(REFRESH_MS)
  await fail(s, { code: 'NETWORK' })
  assert.equal(s.st.link.strip, 'ha')
  assert.equal(s.c.head().strip, 'HA unreachable')
  s.timers.advance(REFRESH_MS)
  await answer(s, withPhone(fx.states()))
  assert.equal(s.st.link.strip, null)
  assert.equal(s.st.link.bgFails, 0)
})

test('a background read does not clear a row error and does not cancel a confirm', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  const rows = s.c.screen().rows
  const night = rows.find((r) => r.id === 'q8w2cc') // action with a confirm
  s.timers.advance(REFRESH_MS - 1000)
  assert.equal(s.c.tap(night, 'touch'), 'armed')
  s.timers.advance(1000)
  assert.equal(last(s.reqs).method, METHODS.STATES)
  await answer(s, withPhone(fx.states()))
  assert.equal(s.c.actions.view('q8w2cc').phase, 'confirm')
  // a row error stays after a background read
  const door = s.c.screen().rows.find((r) => r.id === 'm2x1bb')
  assert.equal(s.c.tap(door, 'touch'), 'armed')
  s.timers.advance(700)
  assert.equal(s.c.tap(door, 'touch'), 'sent')
  const call = s.reqs.find((r) => r.method === METHODS.CALL)
  call.d.reject({ code: 'ACTION_FAILED' })
  await flush()
  assert.equal(s.c.actions.view('m2x1bb').phase, 'error')
  s.timers.advance(REFRESH_MS)
  const bg = last(s.reqs)
  assert.equal(bg.method, METHODS.STATES)
  bg.d.resolve(withPhone(fx.states()))
  await flush()
  assert.equal(s.c.actions.view('m2x1bb').phase, 'error')
})

// A lock that moves after its answer (DESIGN.md 8.4). doorNow: the new record.
async function lockTapThenTimedRead(resolveCall, doorNow, waitMs = 0) {
  const unlocked = { state: '', raw: 'unlocked', color: 'bad', mark: 'lock-open', icon: 'door', confirm: '', on: false }
  const menu = fx.menu()
  Object.assign(menu.items[1], unlocked)
  delete menu.items[1].exit
  const s = setup()
  s.c.start()
  await answer(s, withPhone(menu))
  const door = () => s.c.screen().rows.find((r) => r.id === 'm2x1bb')
  assert.equal(s.c.tap(door(), 'touch'), 'sent')
  assert.equal(last(s.reqs).params.on, false, 'tap 1 locks')
  await resolveCall(s, unlocked)
  const states = fx.states()
  states.records.m2x1bb = unlocked
  while (waitMs > 0) {
    if (last(s.reqs).method === METHODS.STATES) await answer(s, withPhone(states))
    s.timers.advance(REFRESH_MS)
    waitMs -= REFRESH_MS
  }
  if (last(s.reqs).method !== METHODS.STATES) s.timers.advance(REFRESH_MS)
  assert.equal(last(s.reqs).method, METHODS.STATES)
  states.records.m2x1bb = doorNow || unlocked
  await answer(s, withPhone(states))
  return { s, door }
}
const LOCKED = { state: '', raw: 'locked', color: 'ok', mark: 'lock', icon: 'door', confirm: '', on: true }

test('"unchanged" goes away when a timed read has the other on', async () => {
  const old = (s, rec) => answer(s, { ok: true, item: rec })
  const same = await lockTapThenTimedRead(old, null)
  assert.equal(same.s.c.actions.view('m2x1bb').phase, 'unchanged', 'the same on keeps the text')
  const moved = await lockTapThenTimedRead(old, LOCKED)
  assert.equal(moved.door().on, true)
  assert.equal(moved.s.c.actions.view('m2x1bb'), null, 'the row shows "locked"')
})

test('a row error of a toggle goes away when a timed read has the other on', async () => {
  const failed = await lockTapThenTimedRead((s) => fail(s, { code: 'ACTION_FAILED' }), LOCKED)
  assert.equal(failed.s.c.actions.view('m2x1bb'), null)
})

test('"No answer" stays in its hold, and goes away at the next read after it', async () => {
  const held = await lockTapThenTimedRead((s) => fail(s, { code: 'TIMEOUT' }), LOCKED)
  assert.equal(held.s.c.tap(held.door(), 'touch'), 'waiting')
  const later = await lockTapThenTimedRead((s) => fail(s, { code: 'TIMEOUT' }), LOCKED, 2 * REFRESH_MS)
  assert.equal(later.s.c.actions.view('m2x1bb'), null)
})

test('"No answer" of an earlier page (a group, the PIN pad) goes away in the same way', async () => {
  for (const now of [null, LOCKED]) {
    const { s } = await lockTapThenTimedRead((x) => fail(x, { code: 'TIMEOUT' }), null)
    s.c.destroy()
    const next = setup({ st: s.st, timers: s.timers })
    next.c.start()
    const states = fx.states()
    const rec = now || Object.assign({}, LOCKED, { raw: 'unlocked', on: false })
    states.records.m2x1bb = rec
    await answer(next, withPhone(states))
    assert.equal(next.c.actions.view('m2x1bb').phase, 'error', 'the hold keeps the text')
    s.timers.advance(REFRESH_MS)
    await answer(next, withPhone(states))
    s.timers.advance(REFRESH_MS)
    await answer(next, withPhone(states))
    const v = next.c.actions.view('m2x1bb')
    if (now) assert.equal(v, null, 'the row shows "locked"')
    else assert.equal(v.phase, 'error', 'the same on keeps the text')
  }
})

test('a foreground read (SELECT held) clears the row errors and starts the refresh again', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  s.timers.advance(REFRESH_MS)
  await fail(s, { code: 'AUTH' })
  // AUTH stops the refresh and shows at once
  assert.equal(s.st.link.strip, 'token')
  assert.equal(s.c.refreshing(), false)
  const n = s.reqs.length
  s.timers.advance(REFRESH_MS * 3)
  assert.equal(s.reqs.length, n)
  s.c.refreshNow()
  assert.equal(s.reqs.length, n + 1)
  assert.equal(s.c.background(), false)
  assert.match(s.c.head().note, /Loading/)
  await answer(s, withPhone(fx.states()))
  assert.equal(s.st.link.strip, null)
  assert.equal(s.c.refreshing(), true)
  s.timers.advance(REFRESH_MS)
  assert.equal(s.reqs.length, n + 2)
})

for (const code of ['AUTH', 'NOT_ALLOWED', 'NO_INTEGRATION', 'UPDATE_APP', 'UPDATE_INTEGRATION', 'NOT_SET_UP', 'BAD_ADDRESS', 'BAD_TOKEN']) {
  test(`the timed refresh stops after ${code}`, async () => {
    const s = setup()
    s.c.start()
    await answer(s, withPhone(fx.menu()))
    s.timers.advance(REFRESH_MS)
    await fail(s, { code })
    const n = s.reqs.length
    s.timers.advance(REFRESH_MS * 4)
    assert.equal(s.reqs.length, n)
    assert.ok(s.st.link.strip, 'a stop error shows at once')
  })
}

test('a lost Bluetooth stops the refresh; Bluetooth back reads and starts it again', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  s.link.up = false
  s.c.setConnected(false)
  assert.equal(s.st.link.strip, 'phone')
  const n = s.reqs.length
  s.timers.advance(REFRESH_MS * 3)
  assert.equal(s.reqs.length, n)
  s.link.up = true
  s.c.setConnected(true)
  assert.equal(s.reqs.length, n + 1)
  assert.equal(s.c.background(), false)
  await answer(s, withPhone(fx.states()))
  assert.equal(s.st.link.strip, null)
  s.timers.advance(REFRESH_MS)
  assert.equal(s.reqs.length, n + 2)
})

test('STATES 409 reads MENU at once, with no text', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  s.timers.advance(REFRESH_MS)
  await fail(s, { code: 'STALE_MENU', rev: 'aaaaaaaaaaaa' })
  assert.equal(last(s.reqs).method, METHODS.MENU)
  assert.equal(s.st.link.strip, null)
  assert.equal(s.st.link.note, null)
})

test('a CALL answer wins over an older STATES answer', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  s.timers.advance(REFRESH_MS)
  const statesReq = last(s.reqs)
  // a CALL answer of the garage (the cover screen) while the STATES read waits
  s.timers.advance(100)
  s.st.clock.mark('k3f9aa', s.timers.now())
  const old = { state: '', raw: 'open', color: 'bad', mark: '', icon: 'garage-open', confirm: '', position: null }
  const fresh = Object.assign(withPhone(fx.states()), { records: { k3f9aa: old } })
  statesReq.d.resolve(fresh)
  await flush()
  const garage = s.st.menu.items.find((i) => i.id === 'k3f9aa')
  assert.equal(garage.raw, 'closed', 'the STATES record is older than the CALL answer')
})

test('a CALL sends id, arev, request_id, on, confirmed and ctx; the answer record goes into the menu and the cache', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  const door = s.c.screen().rows.find((r) => r.id === 'm2x1bb')
  assert.equal(s.c.tap(door, 'touch'), 'armed')
  s.timers.advance(700)
  assert.equal(s.c.tap(door, 'touch'), 'sent')
  const call = last(s.reqs)
  assert.equal(call.method, METHODS.CALL)
  assert.equal(call.timeout, CALL_TIMEOUT_MS)
  assert.deepEqual(call.params, { request_id: 'req-1', on: true, confirmed: true, id: 'm2x1bb', arev: 'a1b2c3d4', ctx: CTX })
  const writes = s.cache.writes.length
  call.d.resolve({ ok: true, item: { state: '', raw: 'unlocked', color: 'bad', mark: 'lock-open', icon: 'door', on: false, confirm: '' } })
  await flush()
  const it = s.st.menu.items.find((i) => i.id === 'm2x1bb')
  assert.equal(it.raw, 'unlocked')
  assert.equal(it.arev, 'a1b2c3d4', 'the static fields stay')
  assert.equal(s.cache.writes.length, writes + 1)
  // exit: "done" for 1 s, then onExit
  s.timers.advance(1000)
  assert.equal(s.exits.length, 1)
})

test('a pending answer shows "sent", then reads the states at once', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  const night = s.c.screen().rows.find((r) => r.id === 'q8w2cc')
  s.c.tap(night, 'touch')
  s.timers.advance(700)
  s.c.tap(night, 'touch')
  const n = s.reqs.length
  last(s.reqs).d.resolve({ ok: true, pending: true, item: fx.menu().items[2] })
  await flush()
  assert.equal(s.c.actions.view('q8w2cc').phase, 'sent')
  s.timers.advance(DONE_MS)
  assert.equal(s.reqs.length, n + 1)
  assert.equal(last(s.reqs).method, METHODS.STATES)
})

test('a CALL STALE_MENU shows "Menu changed" in the row and reads MENU', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  const garage = s.c.screen().rows.find((r) => r.id === 'k3f9aa')
  assert.equal(s.c.tap(garage, 'touch'), 'screen')
  const night = s.c.screen().rows.find((r) => r.id === 'q8w2cc')
  s.c.tap(night, 'touch')
  s.timers.advance(700)
  s.c.tap(night, 'touch')
  await fail(s, { code: 'STALE_MENU', rev: 'x' })
  assert.equal(last(s.reqs).method, METHODS.MENU)
  assert.equal(s.c.actions.view('q8w2cc').phase, 'error')
})

test('a CALL strip error is not a row error: the strip blinks and the row goes back', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  const night = s.c.screen().rows.find((r) => r.id === 'q8w2cc')
  s.c.tap(night, 'touch')
  s.timers.advance(700)
  s.c.tap(night, 'touch')
  await fail(s, { code: 'NETWORK' })
  assert.equal(s.st.link.strip, 'ha')
  assert.equal(s.c.actions.view('q8w2cc'), null)
  assert.equal(last(s.reqs).method, METHODS.STATES, 'a read starts so that a good answer ends the strip')
  // a tap with a strip sends nothing
  await fail(s, { code: 'NETWORK' })
  assert.equal(s.c.tap(night, 'touch'), 'blocked')
})

test('NOT_SET_UP with no cache gives the setup screen; with a cache the strip "Not set up"', async () => {
  const a = setup()
  a.c.start()
  await fail(a, { code: 'NOT_SET_UP', demo: false })
  assert.equal(a.c.head().setup, true)
  const b = setup({ cached: { menu: withPhone(fx.menu()), at: 5000, build: 2, reset: '' } })
  b.c.start()
  await fail(b, { code: 'NOT_SET_UP', demo: false })
  assert.equal(b.c.head().setup, false)
  assert.equal(b.c.head().strip, 'Not set up')
})

test('demo switch: an answer with another demo flag clears the menu and the cache first', async () => {
  // The cache holds a demo menu; the demo is off now: NOT_SET_UP gives the setup screen.
  const s = setup({ cached: { menu: withPhone(fx.menu(), { demo: true }), at: 5000, build: 2, reset: '' } })
  assert.equal(s.c.head().demo, 'Demo: nothing is sent')
  s.c.start()
  await fail(s, { code: 'NOT_SET_UP', demo: false })
  assert.equal(s.st.menu, null)
  assert.equal(s.cache.cleared, 1)
  assert.equal(s.c.head().setup, true)
})

test('demo switch: a STATES answer after a switch is dropped and MENU comes', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  s.c.refreshNow()
  await answer(s, withPhone(fx.states(), { demo: true }))
  assert.equal(s.st.menu, null)
  assert.equal(last(s.reqs).method, METHODS.MENU)
  await answer(s, withPhone(fx.menu(), { demo: true }))
  assert.equal(s.st.menu.phone.demo, true)
})

test('Reset cache: a new phone.reset id clears the cache, then MENU', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  s.c.refreshNow()
  await answer(s, withPhone(fx.states(), { reset: 'r1' }))
  assert.equal(s.cache.cleared, 1)
  assert.equal(last(s.reqs).method, METHODS.MENU)
  await answer(s, withPhone(fx.menu(), { reset: 'r1' }))
  s.c.refreshNow()
  await answer(s, withPhone(fx.states(), { reset: 'r1' }))
  assert.equal(s.cache.cleared, 1, 'the same id does not clear again')
})

test('a cached menu reads MENU first (the menu in HA can have changed), then STATES', async () => {
  const s = setup({ cached: { menu: withPhone(fx.menu()), at: 5000, build: 2, reset: '' } })
  s.c.start()
  assert.equal(s.reqs[0].method, METHODS.MENU)
  assert.match(s.c.head().note, /Loading/)
})

test('no Bluetooth at the start: no request, the phone strip', () => {
  const s = setup({ connected: false, cached: { menu: withPhone(fx.menu()), at: 5000, build: 2, reset: '' } })
  s.c.start()
  assert.equal(s.reqs.length, 0)
  assert.equal(s.c.head().strip, 'Phone unreachable')
})

test('the group screen has the rows of its group and no chips; the home screen has the chips', async () => {
  const s = setup({ groupId: 'g5h7hh', cached: { menu: withPhone(fx.menu()), at: 5000, build: 2, reset: '' } })
  assert.equal(s.c.screen().title, 'Kitchen')
  assert.deepEqual(s.c.screen().rows.map((r) => r.id), ['a1z9ii'])
  assert.deepEqual(s.c.chips(), [])
  const h = setup({ cached: { menu: withPhone(fx.menu()), at: 5000, build: 2, reset: '' } })
  assert.equal(h.c.chips().length, 2)
})

test('the hold after no answer comes from opts.hold_ms of the menu', async () => {
  const s = setup()
  s.c.start()
  const m = withPhone(fx.menu())
  m.opts.hold_ms = 3000
  await answer(s, m)
  const night = s.c.screen().rows.find((r) => r.id === 'q8w2cc')
  s.c.tap(night, 'touch')
  s.timers.advance(700)
  s.c.tap(night, 'touch')
  s.timers.advance(CALL_TIMEOUT_MS)
  assert.equal(s.c.tap(night, 'touch'), 'waiting')
  s.timers.advance(3000)
  assert.equal(s.c.tap(night, 'touch'), 'armed')
})

test('a CALL answer wins over an older MENU answer; the static fields come from the new menu', async () => {
  // A cached menu: the start sends MENU. A tap of the ceiling toggle answers
  // before that MENU (DESIGN.md 8.4, "A CALL answer wins").
  const s = setup({ cached: { menu: withPhone(fx.menu()), at: 1 }, groupId: 'g5h7hh' })
  s.c.start()
  const menuReq = s.reqs[0]
  assert.equal(menuReq.method, METHODS.MENU)
  s.timers.advance(100)
  const ceil = s.c.screen().rows.find((r) => r.id === 'a1z9ii')
  assert.equal(s.c.tap(ceil, 'touch'), 'sent')
  const call = last(s.reqs)
  call.d.resolve({ ok: true, item: { state: '', raw: 'off', color: 'muted', mark: '', icon: 'lightbulb', on: false, confirm: '' } })
  await flush()
  const fresh = withPhone(fx.menu())
  fresh.items[7].items[0].arev = 'ffffffff'
  menuReq.d.resolve(fresh)
  await flush()
  const it = s.st.menu.items[7].items[0]
  assert.equal(it.on, false, 'the MENU record is older than the CALL answer')
  assert.equal(it.arev, 'ffffffff', 'the arev comes from the new menu')
  assert.equal(s.st.menu.items[0].raw, 'closed')
})

test('the phone strip of a read error with connectStatus() true: the next clock check reads again', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  s.timers.advance(REFRESH_MS)
  await fail(s, { code: 2, message: 'ble' })
  assert.equal(s.st.link.strip, 'phone')
  assert.equal(s.c.refreshing(), false)
  const n = s.reqs.length
  // the clock of the page (CLOCK_MS): connectStatus() says true
  s.c.setConnected(true)
  assert.equal(s.reqs.length, n + 1)
  assert.equal(last(s.reqs).method, METHODS.STATES)
  // the strip stays while the read waits, and no "Loading..." shows
  assert.equal(s.c.head().strip, 'Phone unreachable')
  assert.doesNotMatch(s.c.head().note, /Loading/)
  // the phone still does not answer: the strip stays, the next check reads again
  await fail(s, { code: 1, message: 'shake' })
  assert.equal(s.st.link.strip, 'phone')
  s.c.setConnected(true)
  assert.equal(s.reqs.length, n + 2)
  await answer(s, withPhone(fx.states()))
  assert.equal(s.st.link.strip, null)
  s.timers.advance(REFRESH_MS)
  assert.equal(s.reqs.length, n + 3, 'the timed refresh runs again')
})

test('the phone strip of a CALL error with connectStatus() true: the next clock check reads again', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  const night = s.c.screen().rows.find((r) => r.id === 'q8w2cc')
  s.c.tap(night, 'touch')
  s.timers.advance(700)
  s.c.tap(night, 'touch')
  await fail(s, { code: 3, message: 'app closed' })
  assert.equal(s.st.link.strip, 'phone')
  const n = s.reqs.length
  s.c.setConnected(true)
  assert.equal(s.reqs.length, n + 1)
  await answer(s, withPhone(fx.states()))
  assert.equal(s.st.link.strip, null)
})

test('a STATES answer after a CALL error cleared the menu: MENU at once', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  s.timers.advance(REFRESH_MS)
  const statesReq = last(s.reqs)
  const ceilRow = s.c.screen().rows.find((r) => r.id === 'q8w2cc')
  s.c.tap(ceilRow, 'touch')
  s.timers.advance(700)
  s.c.tap(ceilRow, 'touch')
  // the CALL error carries demo: true (the demo was turned on)
  await fail(s, { code: 'BAD_ITEM', demo: true })
  assert.equal(s.st.menu, null)
  const n = s.reqs.length
  statesReq.d.resolve(withPhone(fx.states()))
  await flush()
  assert.equal(s.st.menu, null)
  assert.equal(s.reqs.length, n + 1)
  assert.equal(last(s.reqs).method, METHODS.MENU)
})

test('a STATES answer after a CALL STALE_MENU: MENU at once', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  s.timers.advance(REFRESH_MS)
  const statesReq = last(s.reqs)
  const night = s.c.screen().rows.find((r) => r.id === 'q8w2cc')
  s.c.tap(night, 'touch')
  s.timers.advance(700)
  s.c.tap(night, 'touch')
  await fail(s, { code: 'STALE_MENU', rev: 'x' })
  assert.equal(s.st.link.menuLoaded, false)
  const n = s.reqs.length
  statesReq.d.resolve(withPhone(fx.states()))
  await flush()
  assert.equal(s.reqs.length, n + 1)
  assert.equal(last(s.reqs).method, METHODS.MENU)
})

test('a strip of a foreground read stays after one background failure of another kind', async () => {
  const s = setup()
  s.c.start()
  await answer(s, withPhone(fx.menu()))
  s.c.refreshNow()
  await fail(s, { code: 'NETWORK' })
  assert.equal(s.st.link.strip, 'ha')
  s.timers.advance(REFRESH_MS)
  assert.equal(s.c.background(), true)
  await fail(s, { code: 'HTTP', status: 500 })
  assert.equal(s.st.link.strip, 'ha', 'only a good answer ends the strip (DESIGN.md 8.4)')
})
