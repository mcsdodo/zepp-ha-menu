// shared/list-model.js: the rows of the 8 types (DESIGN.md 8.5), records,
// visible, the group count, chips, and the record replace rule of 8.1.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  rowFor,
  buildScreen,
  applyStates,
  applyRecord,
  chipsOf,
  groupCount,
  findItem,
  findParent,
  itemPageOf,
  screenShape,
  STATIC_FIELDS,
  withRecord
} from '../app/shared/list-model.js'
import { DEFAULT_GLYPH } from '../app/shared/assets.js'
import { MDI_GLYPHS } from '../app/shared/mdi-glyphs.js'
import { itemWithGlyphs, chipsWithGlyphs } from '../app/shared/icons.js'
import { tEn, tSk } from './po.mjs'
import * as fx from './fixtures/answers.mjs'

// The MENU answer as the Side Service gives it (with glyph).
function menu() {
  const m = fx.menu()
  m.items = m.items.map(itemWithGlyphs)
  m.chips = chipsWithGlyphs(m.chips)
  m.phone = { demo: false, haptics: false, screen_on: false, reset: '' }
  return m
}

test('the home screen of the DESIGN.md 7.7 example (English)', () => {
  const s = buildScreen(menu(), '', tEn)
  assert.equal(s.title, 'Home')
  const rows = Object.fromEntries(s.rows.map((r) => [r.id, r]))
  assert.deepEqual(
    s.rows.map((r) => [r.id, r.kind, r.sub, r.tone, r.right, r.action]),
    [
      ['k3f9aa', 'item', 'closed', 'ok', 'chev', 'screen'],
      ['m2x1bb', 'item', 'locked', 'ok', 'toggle-on', 'call'],
      ['q8w2cc', 'item', 'tap 2x', 'muted', 'none', 'call'],
      ['s4t1dd', 'item', '15.6 °C', 'muted', 'chev', 'screen'],
      ['b8c2ee', 'item', '100 %', 'muted', 'chev', 'screen'],
      ['x7y8ff', 'item', 'ridiculous_speed', 'muted', 'chev', 'screen'],
      ['a9l1gg', 'item', 'disarmed', 'muted', 'none', 'call'],
      ['g5h7hh', 'group', '1 of 1 on', 'on', 'chev', 'open'],
      ['m5u5mm', 'item', '', 'muted', 'chev', 'app']
    ]
  )
  assert.equal(rows.m2x1bb.lead, 'lock')
  assert.equal(rows.m2x1bb.confirm, 'Unlock?')
  assert.equal(rows.m2x1bb.exit, true)
  assert.equal(rows.m2x1bb.on, true)
  assert.equal(rows.a9l1gg.pin, true)
  assert.equal(rows.k3f9aa.glyph, MDI_GLYPHS.garage)
  assert.equal(rows.k3f9aa.iconTone, 'ok')
  assert.equal(rows.m5u5mm.rightSlot, true)
})

test('Slovak texts: the raw states and the group count', () => {
  const s = buildScreen(menu(), '', tSk)
  const rows = Object.fromEntries(s.rows.map((r) => [r.id, r]))
  assert.equal(rows.k3f9aa.sub, 'zatvorené')
  assert.equal(rows.m2x1bb.sub, 'zamknuté')
  assert.equal(rows.q8w2cc.sub, 'ťukni 2x')
  assert.equal(rows.g5h7hh.sub, '1 z 1 zapnuté')
})

test('the group screen: a row with visible: false is not drawn', () => {
  const s = buildScreen(menu(), 'g5h7hh', tEn)
  assert.equal(s.title, 'Kitchen')
  assert.deepEqual(s.rows.map((r) => r.id), ['a1z9ii'])
  assert.equal(buildScreen(menu(), 'nope00', tEn), null)
  assert.equal(buildScreen(menu(), 'k3f9aa', tEn), null, 'not a group')
})

test('a new record without visible shows a row that was hidden', () => {
  const m = applyStates(menu(), { records: { a4z9ll: { state: '', raw: '', color: 'muted', mark: '', icon: 'window-shutter' } } })
  assert.deepEqual(buildScreen(m, 'g5h7hh', tEn).rows.map((r) => r.id), ['a1z9ii', 'a4z9ll'])
  const back = applyStates(m, { records: { a4z9ll: { visible: false, icon: 'window-shutter' } } })
  assert.deepEqual(buildScreen(back, 'g5h7hh', tEn).rows.map((r) => r.id), ['a1z9ii'])
})

test('a record replaces the old record whole and keeps the static fields', () => {
  const m = applyStates(menu(), {
    records: { m2x1bb: { state: '', raw: 'unlocked', color: 'bad', mark: 'lock-open', icon: 'door', on: false, confirm: '' } }
  })
  const door = findItem(m, 'm2x1bb')
  assert.equal(door.exit, true)
  assert.equal(door.arev, 'a1b2c3d4')
  assert.equal(door.name, 'Front door')
  assert.equal(door.on, false)
  assert.equal(door.glyph, undefined, 'the old glyph is gone: the record had none')
  for (const f of STATIC_FIELDS) if (f in fx.menu().items[1]) assert.ok(f in door, f)
  // a field that is not in the new record is gone
  const locked = applyRecord(menu(), 'a9l1gg', { state: '', raw: 'disarmed', color: 'muted', mark: '', icon: 'shield-home', pin: true, pin_locked: 60 })
  assert.equal(findItem(locked, 'a9l1gg').pin_locked, 60)
  const free = applyRecord(locked, 'a9l1gg', { state: '', raw: 'disarmed', color: 'muted', mark: '', icon: 'shield-home', pin: true })
  assert.equal('pin_locked' in findItem(free, 'a9l1gg'), false)
})

test('applyStates: chips, card title and phone; skip; the input is not changed', () => {
  const m0 = menu()
  const s = fx.states()
  s.phone = { demo: false, haptics: true, screen_on: false, reset: '' }
  s.records.m2x1bb = { state: '', raw: 'unlocked', color: 'bad', mark: '', icon: 'door', on: false }
  const m = applyStates(m0, s, ['m2x1bb'])
  assert.equal(m.chips[0].text, '1 on')
  assert.deepEqual(m.card, { tiles: ['k3f9aa', 'm2x1bb', 'q8w2cc'], title: 'Alarm disarmed', select: 'k3f9aa' }, 'STATES keeps card.select of MENU')
  assert.equal(m.phone.haptics, true)
  assert.equal(findItem(m, 'm2x1bb').on, true, 'skipped: a newer CALL answer wins')
  assert.equal(findItem(m0, 'k3f9aa').position, null)
  assert.equal(m0.chips[0].text, '5 on')
})

test('the group count: the toggle children with no visible: false, and its update after a CALL answer of a child', () => {
  const m = menu()
  assert.deepEqual(groupCount(findItem(m, 'g5h7hh')), { on: 1, all: 1 })
  const off = applyRecord(m, 'a1z9ii', { state: '', raw: 'off', color: 'muted', mark: '', icon: 'lightbulb', on: false, confirm: '' })
  const r = rowFor(findItem(off, 'g5h7hh'), tEn)
  assert.equal(r.sub, '0 of 1 on')
  assert.equal(r.tone, 'muted', 'count: true takes the tone from the count')
  const hidden = applyRecord(m, 'a1z9ii', { visible: false, icon: 'lightbulb' })
  assert.equal(rowFor(findItem(hidden, 'g5h7hh'), tEn).sub, '', 'no toggle child: no state line')
})

test('a group without count uses the record color; a group state wins', () => {
  const g = Object.assign(findItem(menu(), 'g5h7hh'), { count: undefined, color: 'bad', state: 'All off' })
  const r = rowFor(g, tEn)
  assert.equal(r.sub, 'All off')
  assert.equal(r.tone, 'bad')
})

test('template error, unknown type, a toggle with no on, no glyph', () => {
  const err = rowFor({ id: 'e1e1e1', type: 'info', name: 'X', state: '', raw: '', color: 'bad', mark: 'lock', icon: 'gauge', error: 'template' }, tEn)
  assert.equal(err.sub, 'template error')
  assert.equal(err.tone, 'muted')
  assert.equal(err.lead, '')
  const unk = rowFor({ id: 'u1u1u1', type: 'camera', name: 'Cam' }, tSk)
  assert.equal(unk.kind, 'unsupported')
  assert.equal(unk.sub, 'nepodporované')
  assert.equal(unk.action, 'none')
  const t = rowFor({ id: 't1t1t1', type: 'toggle', name: 'T', raw: 'unavailable', state: '', color: 'muted', mark: '', icon: 'nope' }, tEn)
  assert.equal(t.right, 'none')
  assert.equal(t.on, null)
  assert.equal(t.sub, 'unavailable')
  assert.equal(t.glyph, DEFAULT_GLYPH)
  const raw = rowFor({ id: 't2t2t2', type: 'info', name: 'I', raw: 'heat_cool', state: '' }, tEn)
  assert.equal(raw.sub, 'heat_cool', 'an unknown raw state shows as it is')
})

test('an action row with a state shows the state, also with a confirm', () => {
  const r = rowFor({ id: 'a0a0a0', type: 'action', name: 'PC', state: 'running', confirm: 'Sleep?', color: 'ok', mark: '', icon: 'play' }, tEn)
  assert.equal(r.sub, 'running')
  assert.equal(r.confirm, 'Sleep?')
})

test('chipsOf: up to 3, text cut to 12, no empty chip', () => {
  const m = menu()
  m.chips = [
    { id: 'c1', icon: 'x', text: 'a very long chip text', color: 'on' },
    { id: 'c2', icon: 'x', text: '', color: 'muted', error: 'template' },
    { id: 'c3', icon: 'x', text: 'ok', color: 'weird' },
    { id: 'c4', icon: 'x', text: 'fourth', color: 'ok' }
  ]
  const c = chipsOf(m)
  assert.deepEqual(c.map((x) => x.text), ['a very long ', 'ok'])
  assert.equal(c[1].tone, 'muted')
  assert.deepEqual(chipsOf(null), [])
})

test('findParent, itemPageOf: the card opens the app on an item', () => {
  const m = menu()
  assert.equal(findParent(m, 'a1z9ii').id, 'g5h7hh')
  assert.equal(findParent(m, 'k3f9aa'), null)
  assert.deepEqual(itemPageOf(m, 'k3f9aa'), { url: 'page/home/index.page', params: '{"focus":"k3f9aa"}' })
  assert.deepEqual(itemPageOf(m, 'a1z9ii'), { url: 'page/group/index.page', params: '{"id":"g5h7hh","focus":"a1z9ii"}' })
})

test('screenShape: ids, kinds and right slots', () => {
  const s = buildScreen(menu(), 'g5h7hh', tEn)
  assert.equal(screenShape(s), 'a1z9ii:item:r')
  assert.equal(screenShape(null), '')
})

test('withRecord: the new record replaces the old record whole; the static fields stay', () => {
  const old = Object.assign({}, fx.menu().items[1], { visible: false, error: 'template' })
  const out = withRecord(old, { state: '', raw: 'unlocked', color: 'bad', mark: 'lock-open', icon: 'door', on: false, confirm: '' })
  assert.equal(out.visible, undefined)
  assert.equal(out.error, undefined)
  assert.equal(out.raw, 'unlocked')
  assert.equal(out.arev, 'a1b2c3d4')
  assert.equal(out.exit, true)
})
