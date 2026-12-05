// shared/demo.js: the sample home of DESIGN.md 8.10, in the shape of 7.7.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createDemo, DEMO_PIN, DEMO_REV } from '../app/shared/demo.js'
import * as fx from './fixtures/answers.mjs'

function all(items, out = []) {
  for (const it of items) {
    out.push(it)
    if (it.items) all(it.items, out)
  }
  return out
}

test('the demo has each of the 8 types, a group, 2 chips, a card title and a PIN item', () => {
  const m = createDemo().menu()
  const items = all(m.items)
  const types = new Set(items.map((i) => i.type))
  for (const t of ['action', 'toggle', 'info', 'group', 'cover', 'level', 'select', 'app']) assert.ok(types.has(t), t)
  assert.equal(m.chips.length, 2)
  assert.ok(m.card.title)
  assert.equal(m.card.tiles.length, 3)
  assert.ok(items.some((i) => i.pin === true))
  for (const i of items) assert.match(i.id, /^[a-z0-9]{6}$/)
  for (const c of m.chips) assert.match(c.id, /^[a-z0-9]{6}$/)
  assert.equal(new Set(items.map((i) => i.id)).size, items.length, 'unique ids')
})

test('the demo answers have the keys and types of the DESIGN.md examples', () => {
  const m = createDemo().menu()
  const ex = fx.menu()
  for (const k of Object.keys(ex)) assert.equal(typeof m[k], typeof ex[k], k)
  for (const it of all(m.items)) {
    if (it.visible === false) {
      assert.deepEqual(Object.keys(it).sort().filter((k) => !['id', 'type', 'name', 'arev'].includes(k)), ['icon', 'visible'])
      continue
    }
    for (const f of ['state', 'raw', 'color', 'mark', 'icon']) assert.equal(typeof it[f], 'string', it.id + ' ' + f)
    assert.ok(['ok', 'bad', 'on', 'muted'].includes(it.color))
  }
  const s = createDemo().states(DEMO_REV)
  assert.deepEqual(Object.keys(s).sort(), Object.keys(fx.states()).sort())
  assert.equal(Object.keys(s.records).length, all(m.items).length)
})

test('STATES with another rev: STALE_MENU', () => {
  assert.throws(() => createDemo().states('x'), { code: 'STALE_MENU' })
})

test('CALL: the checks of 4.6 (item, arev, type, value, confirm), and a replay', () => {
  const d = createDemo()
  const m = d.menu()
  const by = (type) => all(m.items).find((i) => i.type === type)
  assert.throws(() => d.call({ id: 'nope00', arev: 'x', request_id: 'r1' }), { code: 'BAD_ITEM' })
  assert.throws(() => d.call({ id: by('toggle').id, arev: 'x', request_id: 'r2' }), { code: 'STALE_MENU' })
  assert.throws(() => d.call({ id: by('group').id, arev: undefined, request_id: 'r3' }), { code: 'BAD_ITEM' })
  const lvl = by('level')
  assert.throws(() => d.call({ id: lvl.id, arev: lvl.arev, value: 55, request_id: 'r4' }), { code: 'BAD_VALUE' })
  assert.equal(d.call({ id: lvl.id, arev: lvl.arev, value: 100, request_id: 'r5' }).item.level.value, 100)
  const door = by('toggle')
  assert.throws(() => d.call({ id: door.id, arev: door.arev, on: true, request_id: 'r6' }), { code: 'CONFIRM', confirm: 'Unlock?' })
  const ok = d.call({ id: door.id, arev: door.arev, on: true, confirmed: true, request_id: 'r7' })
  assert.equal(ok.item.on, false)
  const again = d.call({ id: door.id, arev: door.arev, on: true, confirmed: true, request_id: 'r7' })
  assert.equal(again.replay, true)
  assert.equal(d.call({ id: door.id, arev: door.arev, request_id: 'r8' }).item.on, true, 'a new id runs again')
  const sel = by('select')
  assert.equal(d.call({ id: sel.id, arev: sel.arev, option: 'high', request_id: 'r9' }).item.option, 'high')
  const cov = by('cover')
  assert.equal(d.call({ id: cov.id, arev: cov.arev, button: 'open', request_id: 'ra' }).item.raw, 'open')
})

test('the PIN item: wrong PIN counts down, 5 wrong lock it, the right PIN runs', () => {
  let now = 1000000
  const d = createDemo({ now: () => now })
  const alarm = all(d.menu().items).find((i) => i.pin === true)
  for (let i = 4; i >= 1; i--) {
    assert.throws(() => d.call({ id: alarm.id, arev: alarm.arev, pin: '9999', request_id: 'w' + i }), { code: 'PIN_WRONG', tries_left: i })
  }
  assert.throws(() => d.call({ id: alarm.id, arev: alarm.arev, pin: '9999', request_id: 'w0' }), { code: 'PIN_LOCKED', retry_after_s: 300 })
  assert.throws(() => d.call({ id: alarm.id, arev: alarm.arev, pin: DEMO_PIN, request_id: 'w9' }), { code: 'PIN_LOCKED' })
  assert.equal(d.states(DEMO_REV).records[alarm.id].pin_locked, 300)
  now += 301000
  assert.equal(d.call({ id: alarm.id, arev: alarm.arev, pin: DEMO_PIN, request_id: 'ok1' }).item.raw, 'disarmed')
})

test('a hidden row of the demo shows again after the state changes (visible)', () => {
  const d = createDemo()
  const win = all(d.menu().items).find((i) => i.name === 'Close the window')
  assert.notEqual(win.visible, false)
  d.call({ id: win.id, arev: win.arev, request_id: 'x1' })
  assert.equal(d.states(DEMO_REV).records[win.id].visible, false)
})

test('HISTORY: 24 bars of the info item, NO_HISTORY for another item', () => {
  const d = createDemo()
  const info = all(d.menu().items).find((i) => i.type === 'info')
  const h = d.history(info.id)
  assert.equal(h.bars.length, 24)
  assert.equal(h.step_s, 900)
  assert.equal(h.to - h.from, 6 * 3600)
  assert.throws(() => d.history('dgar01'), { code: 'NO_HISTORY' })
})
