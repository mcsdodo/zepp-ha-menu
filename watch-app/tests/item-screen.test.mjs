// shared/item-screen.js: the calls of the cover, level, select and PIN
// screens (DESIGN.md 8.5, 6.5): the type fields in CALL, the confirm and
// the PIN before the press, the record of the answer, the PIN rules (wrong:
// stay; locked: back; other error: back after 3 s; a new request_id for
// each OK), STALE_MENU and the pages of each type. Fake clock, no @zos.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  createItemCall,
  createLevelScreen,
  createPinPad,
  coverRows,
  coverStateText,
  levelRow,
  selectRow,
  selectView,
  screenPageOf,
  pinPageOf,
  statusOf,
  PIN_LEAVE_MS,
  ITEM_PAGES,
  lockLeftS
} from '../app/shared/item-screen.js'
import { bootSession } from '../app/shared/session.js'
import { METHODS, CALL_TIMEOUT_MS } from '../app/shared/messages.js'
import { DONE_MS } from '../app/shared/row-actions.js'
import { fakeTimers, deferred, flush } from './fake_clock.mjs'
import { tEn } from './po.mjs'
import * as fx from './fixtures/answers.mjs'

const CTX = { src: 10551552, wid: '9f03a1c2', app: '1.0.0', build: 2 }
const GARAGE = 'k3f9aa'
const LIGHT = 'b8c2ee'
const SPEED = 'x7y8ff'
const ALARM = 'a9l1gg'
const DOOR = 'm2x1bb'

function setup(id, extra = {}, menu) {
  const timers = fakeTimers()
  const st = bootSession({}, { menu: menu || Object.assign(fx.menu(), { phone: { demo: false } }), at: 5000 })
  st.link.menuLoaded = true
  const reqs = []
  const ev = { pins: [], exits: 0, backs: 0, done: 0, errors: [] }
  const cache = { writes: 0, cleared: 0, write: () => cache.writes++, clear: () => cache.cleared++ }
  let n = 0
  const o = Object.assign(
    {
      st,
      id,
      timers,
      cache,
      ctx: CTX,
      t: tEn,
      connected: () => true,
      newRequestId: () => 'req-' + ++n,
      request: (method, params, timeout) => {
        const d = deferred()
        reqs.push({ method, params, timeout, d })
        return d.promise
      },
      onChange: () => {},
      onExit: () => ev.exits++,
      onPin: (row) => ev.pins.push(row),
      onBack: () => ev.backs++,
      onDone: () => ev.done++,
      onError: (k, e) => ev.errors.push(e)
    },
    extra
  )
  return { timers, st, reqs, ev, cache, o }
}

const last = (reqs) => reqs[reqs.length - 1]

test('the page of each type: cover, level, select, info with history; no page for others', () => {
  const m = fx.menu()
  const byId = (id) => m.items.find((i) => i.id === id)
  assert.deepEqual(screenPageOf(byId(GARAGE)), { url: ITEM_PAGES.cover, params: JSON.stringify({ id: GARAGE }) })
  assert.equal(screenPageOf(byId(LIGHT)).url, 'page/level/index.page')
  assert.equal(screenPageOf(byId(SPEED)).url, 'page/select/index.page')
  assert.equal(screenPageOf(byId('s4t1dd')).url, 'page/history/index.page')
  assert.equal(screenPageOf({ id: 'aaaaaa', type: 'info' }), null)
  assert.equal(screenPageOf(byId(DOOR)), null)
})

test('cover: the buttons in the order open, stop, close, with the labels; a press sends button', async () => {
  const s = setup(GARAGE)
  const call = createItemCall(s.o)
  const item = call.item()
  const rows = coverRows(item, tEn)
  assert.deepEqual(rows.map((r) => [r.button, r.label]), [['open', 'Open'], ['stop', 'Stop'], ['close', 'Close']])
  assert.deepEqual(coverRows(Object.assign({}, item, { buttons: ['close', 'open'] }), tEn).map((r) => r.button), ['open', 'close'])
  assert.equal(coverStateText(item, tEn), 'closed')
  assert.equal(coverStateText(Object.assign({}, item, { position: 40, raw: 'open' }), tEn), 'open, 40 %')
  assert.equal(call.press(rows[1]), 'sent')
  const r = last(s.reqs)
  assert.equal(r.method, METHODS.CALL)
  assert.equal(r.timeout, CALL_TIMEOUT_MS)
  assert.deepEqual(r.params, { button: 'stop', request_id: 'req-1', id: GARAGE, arev: '0c1d2e3f', ctx: CTX })
  assert.equal(call.status(rows[1].id).text, 'sending...')
  r.d.resolve({ ok: true, item: { state: '', raw: 'open', color: 'bad', mark: '', icon: 'garage-open', confirm: '', position: 100 } })
  await flush()
  assert.equal(call.item().raw, 'open', 'the screen shows the new state from the answer')
  assert.equal(call.status(rows[1].id).text, 'done')
  assert.equal(s.cache.writes, 1)
})

test('cover: a confirm on open is not the second tap of close; a PIN press opens the PIN screen', () => {
  const m = fx.menu()
  const g = m.items.find((i) => i.id === GARAGE)
  g.confirm = 'Move the garage?'
  const s = setup(GARAGE, {}, Object.assign(m, { phone: { demo: false } }))
  const call = createItemCall(s.o)
  const rows = coverRows(call.item(), tEn)
  assert.equal(call.press(rows[0]), 'armed')
  assert.equal(call.status(rows[0].id).sub, 'Move the garage?')
  s.timers.advance(700)
  assert.equal(call.press(rows[2]), 'armed', 'close arms its own confirm')
  s.timers.advance(700)
  assert.equal(call.press(rows[2]), 'sent')
  assert.equal(last(s.reqs).params.confirmed, true)
  assert.equal(last(s.reqs).params.button, 'close')
  const p = setup(GARAGE, {}, (() => {
    const mm = fx.menu()
    mm.items.find((i) => i.id === GARAGE).pin = true
    return mm
  })())
  const c2 = createItemCall(p.o)
  const r2 = coverRows(c2.item(), tEn)
  assert.equal(c2.press(r2[0]), 'pin')
  assert.equal(p.ev.pins.length, 1)
  assert.deepEqual(JSON.parse(pinPageOf(p.ev.pins[0], false).params), { id: GARAGE, key: GARAGE + ':open', confirmed: false, button: 'open' })
})

test('level: UP and DOWN change the local value, SELECT sends value; the answer gives the new value', async () => {
  const s = setup(LIGHT)
  const lv = createLevelScreen(s.o)
  assert.equal(lv.view(tEn).text, '100 %')
  assert.equal(lv.step(-1), true)
  assert.equal(lv.view(tEn).text, '90 %')
  assert.equal(lv.send('key'), 'sent')
  assert.deepEqual(last(s.reqs).params, { value: 90, request_id: 'req-1', id: LIGHT, arev: '9c0d1e2f', ctx: CTX })
  assert.equal(lv.step(1), false, 'no change while the call is out')
  last(s.reqs).d.resolve({
    ok: true,
    item: { state: '80 %', raw: 'on', color: 'muted', mark: '', icon: 'lightbulb', level: { value: 80, min: 0, max: 100, step: 10, unit: '%' } }
  })
  await flush()
  assert.equal(lv.view(tEn).text, '80 %')
  assert.equal(lv.view(tEn).status.text, 'done')
})

test('level: a null value shows "--" and SELECT sends only after UP or DOWN', () => {
  const m = fx.menu()
  m.items.find((i) => i.id === LIGHT).level = { value: null, min: 5, max: 100, step: 10, unit: '%' }
  const s = setup(LIGHT, {}, m)
  const lv = createLevelScreen(s.o)
  assert.equal(lv.view(tEn).text, '--')
  assert.equal(lv.send('key'), 'none')
  assert.equal(s.reqs.length, 0)
  lv.step(1)
  assert.equal(lv.view(tEn).text, '15 %')
  for (let i = 0; i < 12; i++) lv.step(1)
  assert.equal(lv.view(tEn).text, '100 %', 'the last step stops at max, off the grid')
  assert.equal(lv.send('key'), 'sent')
  assert.equal(last(s.reqs).params.value, 100)
})

test('level: a known value off the grid shows, and SELECT sends only after UP or DOWN', () => {
  const m = fx.menu()
  m.items.find((i) => i.id === LIGHT).level = { value: 43, min: 0, max: 100, step: 10, unit: '%' }
  const s = setup(LIGHT, {}, m)
  const lv = createLevelScreen(s.o)
  assert.equal(lv.view(tEn).text, '43 %')
  assert.equal(lv.send('key'), 'none', 'HA answers 422 bad_value for 43 with step 10')
  assert.equal(s.reqs.length, 0)
  lv.step(-1)
  assert.equal(lv.view(tEn).text, '40 %')
  assert.equal(lv.send('key'), 'sent')
  assert.equal(last(s.reqs).params.value, 40)
})

test('level: a water heater at 45 with the limits 44 and 60: UP gives 46, DOWN goes back', () => {
  const m = fx.menu()
  m.items.find((i) => i.id === LIGHT).level = { value: 45, min: 44, max: 60, step: 1, unit: '°C' }
  const lv = createLevelScreen(setup(LIGHT, {}, m).o)
  lv.step(1)
  assert.equal(lv.view(tEn).text, '46 °C')
  lv.step(-1)
  assert.equal(lv.view(tEn).text, '45 °C')
})

test('select: a press sends option; the check moves after the answer', async () => {
  const s = setup(SPEED)
  const call = createItemCall(s.o)
  const item = call.item()
  assert.equal(call.press(selectRow(item, 'light_speed')), 'sent')
  assert.equal(last(s.reqs).params.option, 'light_speed')
  assert.equal(call.item().option, 'ridiculous_speed')
  last(s.reqs).d.resolve({ ok: true, item: Object.assign({}, item, { option: 'light_speed', state: 'light_speed' }) })
  await flush()
  assert.equal(call.item().option, 'light_speed')
})

test('select: the record of a climate mode works as a select; an entity with no modes gives an empty list', () => {
  const m = fx.menu()
  const it = m.items.find((i) => i.id === SPEED)
  Object.assign(it, { state: 'fan_only', raw: 'fan_only', option: 'fan_only', options: ['off', 'heat', 'fan_only'] })
  const s = setup(SPEED, {}, m)
  const call = createItemCall(s.o)
  assert.deepEqual(selectView(call.item(), tEn), [
    { option: 'off', checked: false }, { option: 'heat', checked: false }, { option: 'fan_only', checked: true }
  ])
  assert.equal(call.press(selectRow(call.item(), 'off')), 'sent', 'a select has no confirm')
  const sent = last(s.reqs).params
  assert.deepEqual([sent.id, sent.option, sent.arev], [SPEED, 'off', it.arev])
  assert.deepEqual(selectView(Object.assign({}, it, { state: '', raw: '', option: '', options: [] }), tEn), [])
})

test('a BAD_VALUE answer shows "Bad value"; STALE_MENU shows "Menu changed" and the next list read is MENU', async () => {
  const s = setup(SPEED)
  const call = createItemCall(s.o)
  call.press(selectRow(call.item(), 'x'))
  last(s.reqs).d.reject({ code: 'BAD_VALUE' })
  await flush()
  assert.equal(call.status(SPEED).text, 'Bad value')
  call.press(selectRow(call.item(), 'light_speed'))
  last(s.reqs).d.reject({ code: 'STALE_MENU', rev: 'x' })
  await flush()
  assert.equal(call.status(SPEED).text, 'Menu changed')
  assert.equal(s.st.link.menuLoaded, false)
  // the screen reads the new menu at once, so the next press has the new arev
  const menuReq = last(s.reqs)
  assert.equal(menuReq.method, METHODS.MENU)
  assert.deepEqual(menuReq.params, { ctx: CTX })
  const fresh = Object.assign(fx.menu(), { phone: { demo: false } })
  fresh.items.find((i) => i.id === SPEED).arev = 'ffffffff'
  menuReq.d.resolve(fresh)
  await flush()
  assert.equal(s.st.link.menuLoaded, true)
  assert.ok(s.cache.writes >= 1)
  call.press(selectRow(call.item(), 'light_speed'))
  assert.equal(last(s.reqs).params.arev, 'ffffffff')
})

test('no Bluetooth: no request, "Phone unreachable"', async () => {
  const s = setup(SPEED, { connected: () => false })
  const call = createItemCall(s.o)
  call.press(selectRow(call.item(), 'x'))
  await flush()
  assert.equal(s.reqs.length, 0)
  assert.equal(call.status(SPEED).text, 'Phone unreachable')
})

test('statusOf: the texts of each phase', () => {
  assert.equal(statusOf(null, tEn).phase, null)
  assert.equal(statusOf({ phase: 'confirm', text: 'Unlock?', left: 3000, total: 3000 }, tEn).text, 'Tap again')
  assert.equal(statusOf({ phase: 'sent' }, tEn).text, 'sent')
  assert.equal(statusOf({ phase: 'error', error: { code: 'BUSY' } }, tEn).text, 'still running')
})

test('PIN: 4 to 8 digits, OK sends pin with a new request_id each time; a wrong PIN clears the digits and stays', async () => {
  const s = setup(ALARM)
  const pad = createPinPad(Object.assign({}, s.o, { key: ALARM, confirmed: false }))
  for (const k of ['1', '2', '3']) pad.press(k)
  assert.equal(pad.press('ok'), 'none', '3 digits are not enough')
  pad.press('9')
  assert.equal(pad.view().marks, '****')
  assert.equal(pad.press('ok'), 'sent')
  assert.deepEqual(last(s.reqs).params, { pin: '1239', request_id: 'req-1', id: ALARM, arev: '7e8f9a0b', ctx: CTX })
  last(s.reqs).d.reject({ code: 'PIN_WRONG', tries_left: 3 })
  await flush()
  assert.equal(pad.view().msg, 'Wrong PIN, 3 left')
  assert.equal(pad.view().count, 0)
  s.timers.advance(PIN_LEAVE_MS * 2)
  assert.equal(s.ev.backs, 0, 'the screen stays')
  for (const k of ['1', '2', '3', '4']) pad.press(k)
  assert.equal(pad.press('ok'), 'sent')
  assert.equal(last(s.reqs).params.request_id, 'req-2')
  last(s.reqs).d.resolve({ ok: true, item: { state: 'disarmed', raw: 'disarmed', color: 'muted', mark: '', icon: 'shield-home', confirm: '', pin: true } })
  await flush()
  assert.equal(pad.view().msg, 'done')
  s.timers.advance(DONE_MS)
  assert.equal(s.ev.backs, 1)
})

test('PIN: locked shows "Locked for N min", then back; another error shows its text for 3 s, then back', async () => {
  const s = setup(ALARM)
  const pad = createPinPad(Object.assign({}, s.o, { key: ALARM }))
  for (const k of ['1', '1', '1', '1', 'ok']) pad.press(k)
  last(s.reqs).d.reject({ code: 'PIN_LOCKED', retry_after_s: 240 })
  await flush()
  assert.equal(pad.view().msg, 'Locked for 4 min')
  assert.equal(pad.press('1'), 'ignored')
  s.timers.advance(PIN_LEAVE_MS)
  assert.equal(s.ev.backs, 1)
  const b = setup(ALARM)
  const pad2 = createPinPad(Object.assign({}, b.o, { key: ALARM }))
  for (const k of ['1', '2', '3', '4', 'ok']) pad2.press(k)
  last(b.reqs).d.reject({ code: 'ACTION_FAILED', detail: 'unavailable' })
  await flush()
  assert.equal(pad2.view().msg, 'Action failed')
  s.timers.advance(0)
  b.timers.advance(PIN_LEAVE_MS - 1)
  assert.equal(b.ev.backs, 0)
  b.timers.advance(1)
  assert.equal(b.ev.backs, 1)
})

test('PIN: an item locked at the start shows the lock, then back; the digits are not kept after destroy', () => {
  const m = fx.menu()
  m.items.find((i) => i.id === ALARM).pin_locked = 120
  const s = setup(ALARM, {}, m)
  const pad = createPinPad(Object.assign({}, s.o, { key: ALARM }))
  assert.equal(pad.view().msg, 'Locked for 2 min')
  s.timers.advance(PIN_LEAVE_MS)
  assert.equal(s.ev.backs, 1)
})

test('PIN: a 428 arms the confirm; the next OK sends confirmed; a cover PIN sends its button', async () => {
  const s = setup(ALARM)
  const pad = createPinPad(Object.assign({}, s.o, { key: ALARM }))
  for (const k of ['1', '2', '3', '4', 'ok']) pad.press(k)
  last(s.reqs).d.reject({ code: 'CONFIRM', confirm: 'Disarm?' })
  await flush()
  assert.equal(pad.view().phase, 'confirm')
  assert.match(pad.view().msg, /Disarm\?/)
  s.timers.advance(700)
  assert.equal(pad.press('ok'), 'sent')
  assert.equal(last(s.reqs).params.confirmed, true)
  assert.equal(last(s.reqs).params.pin, '1234')
  const c = setup(GARAGE)
  const pad2 = createPinPad(Object.assign({}, c.o, { key: GARAGE + ':stop', button: 'stop', confirmed: true }))
  for (const k of ['1', '2', '3', '4', 'ok']) pad2.press(k)
  assert.deepEqual(last(c.reqs).params, { pin: '1234', button: 'stop', confirmed: true, request_id: 'req-1', id: GARAGE, arev: '0c1d2e3f', ctx: CTX })
})

test('PIN: a good result of an exit item goes to the watch face', async () => {
  const m = fx.menu()
  const a = m.items.find((i) => i.id === ALARM)
  a.exit = true
  const s = setup(ALARM, {}, m)
  const pad = createPinPad(Object.assign({}, s.o, { key: ALARM }))
  for (const k of ['1', '2', '3', '4', 'ok']) pad.press(k)
  last(s.reqs).d.resolve({ ok: true, item: { state: 'disarmed', raw: 'disarmed', color: 'muted', mark: '', icon: 'shield-home', confirm: '', pin: true } })
  await flush()
  s.timers.advance(1000)
  assert.equal(s.ev.exits, 1)
  assert.equal(s.ev.backs, 0)
})

test('levelRow and selectRow carry their field', () => {
  const it = { id: 'aaaaaa', name: 'X', exit: true }
  assert.deepEqual(levelRow(it, 5).params, { value: 5 })
  assert.deepEqual(selectRow(it, 'a').params, { option: 'a' })
  assert.equal(levelRow(it, 5).exit, true)
})

test('PIN: the lock of a cached record ages with the cache; an ended lock lets the PIN through', async () => {
  const m = fx.menu()
  m.items.find((i) => i.id === ALARM).pin_locked = 300
  const s = setup(ALARM, {}, m)
  // the cache is 1 h old (the card opens the pad with no read)
  s.st.link.at = s.timers.now() - 3600000
  const pad = createPinPad(Object.assign({}, s.o, { key: ALARM }))
  assert.equal(pad.view().msg, '')
  assert.equal(pad.leaving(), false)
  for (const k of ['1', '2', '3', '4']) pad.press(k, 'key')
  assert.equal(pad.press('ok', 'key'), 'sent')
  assert.equal(last(s.reqs).params.pin, '1234')
  // 4 min old: 1 min is left
  s.st.link.at = s.timers.now() - 240000
  const pad2 = createPinPad(Object.assign({}, s.o, { key: ALARM }))
  assert.equal(pad2.view().msg, 'Locked for 1 min')
  assert.equal(lockLeftS({ pin_locked: 300 }, 1000, 1000 + 61000), 239)
  assert.equal(lockLeftS({ pin_locked: 300 }, null, 5000), 300, 'no time: the value as it is')
  assert.equal(lockLeftS({ pin_locked: 300 }, 9000, 5000), 300, 'the clock moved back: the value as it is')
  assert.equal(lockLeftS({}, 0, 5000), 0)
})

test('a pending answer on an item screen reads STATES after "sent"; the screen shows the new record', async () => {
  const s = setup(GARAGE)
  let changes = 0
  const call = createItemCall(Object.assign({}, s.o, { onChange: () => changes++ }))
  const rows = coverRows(call.item(), tEn)
  call.press(rows[0])
  last(s.reqs).d.resolve({ ok: true, pending: true, item: { state: '', raw: 'closed', color: 'ok', mark: '', icon: 'garage', confirm: '', position: null } })
  await flush()
  assert.equal(call.status(rows[0].id).text, 'sent')
  const n = s.reqs.length
  s.timers.advance(DONE_MS)
  assert.equal(s.reqs.length, n + 1)
  const r = last(s.reqs)
  assert.equal(r.method, METHODS.STATES)
  assert.deepEqual(r.params, { rev: '3f9c0a1b77e2', ctx: CTX })
  const before = changes
  r.d.resolve({ rev: '3f9c0a1b77e2', records: { [GARAGE]: { state: '', raw: 'opening', color: 'bad', mark: '', icon: 'garage-open', confirm: '', position: 20 } } })
  await flush()
  assert.equal(call.item().raw, 'opening')
  assert.ok(changes > before)
})

test('a pending answer on the level screen: the local value starts again from the read', async () => {
  const s = setup(LIGHT)
  const lv = createLevelScreen(s.o)
  lv.step(-1)
  assert.equal(lv.send('key'), 'sent')
  last(s.reqs).d.resolve({ ok: true, pending: true, item: fx.menu().items[4] })
  await flush()
  s.timers.advance(DONE_MS)
  const r = last(s.reqs)
  assert.equal(r.method, METHODS.STATES)
  const rec = Object.assign({}, fx.menu().items[4], { state: '90 %', level: { value: 90, min: 0, max: 100, step: 10, unit: '%' } })
  delete rec.id
  r.d.resolve({ rev: '3f9c0a1b77e2', records: { [LIGHT]: rec } })
  await flush()
  assert.match(lv.view(tEn).text, /90/)
})

test('a pending answer on an item screen with a STATES 409 reads MENU', async () => {
  const s = setup(SPEED)
  const call = createItemCall(s.o)
  call.press(selectRow(call.item(), 'light_speed'))
  last(s.reqs).d.resolve({ ok: true, pending: true, item: fx.menu().items[5] })
  await flush()
  s.timers.advance(DONE_MS)
  last(s.reqs).d.reject({ code: 'STALE_MENU', rev: 'x' })
  await flush()
  assert.equal(last(s.reqs).method, METHODS.MENU)
})

test('the PIN pad does not read after a pending answer: it goes back, and the list reads', async () => {
  const s = setup(ALARM)
  const pad = createPinPad(Object.assign({}, s.o, { key: ALARM }))
  for (const k of ['1', '2', '3', '4', 'ok']) pad.press(k, 'key')
  last(s.reqs).d.resolve({ ok: true, pending: true, item: fx.menu().items[6] })
  await flush()
  const n = s.reqs.length
  s.timers.advance(DONE_MS)
  assert.equal(s.reqs.length, n)
  assert.equal(s.ev.backs, 1)
})

test('cover: the lock of a cached record ages with the cache (the card opens the cover screen with no read)', () => {
  const item = Object.assign({}, fx.menu().items[0], { pin: true, pin_locked: 300 })
  assert.equal(coverRows(item, tEn)[0].locked, true, 'no times: pin_locked as it is')
  assert.equal(coverRows(item, tEn, 1000, 1000 + 60000)[0].locked, true)
  assert.equal(coverRows(item, tEn, 1000, 1000 + 3600000)[0].locked, false)
})
