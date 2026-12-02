import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { buildScreen, applyStates, screenShape, rowFor, ROW_KINDS } from '../app/shared/list-model.js'
import { parseMenu, toWatchMenu } from '../app/shared/menu.js'
import { decorateStates, parseStateResult } from '../app/shared/states.js'
import { FIXTURE_MENU } from './mock_ha.mjs'
import { MDI_GLYPHS as G } from '../app/shared/mdi-glyphs.js'

const menu = parseMenu(readFileSync(FIXTURE_MENU, 'utf8'))
// The sample states of spec/screens.json: garage closed, car locked,
// 2 of 5 lights on (fairy lights, left wall).
const states = decorateStates(
  menu,
  parseStateResult(
    '{"0": "\\ud83d\\udd12 zatvoren\\u00e1", "1": "\\ud83d\\udd12 zamknut\\u00e9", "4/0": "on", "4/1": "off", "4/2": "on", "4/3": "off", "4/4": "off"}'
  )
)
const watchMenu = toWatchMenu(menu, states)

const pick = (r) => [r.icon, r.name, r.sub, r.tone, r.lead, r.right]

test('home screen: the rows of screens.json "home"', () => {
  const screen = buildScreen(watchMenu, '')
  assert.equal(screen.title, 'Home')
  assert.deepEqual(screen.rows.map(pick), [
    ['garage', 'Garáž', 'zatvorená', 'ok', 'lock', 'none'],
    ['car', 'Auto', 'zamknuté', 'ok', 'lock', 'none'],
    ['door', 'Front door', 'ťukni 2x', 'muted', '', 'none'],
    ['television', 'TV', 'ťukni', 'muted', '', 'none'],
    ['lightbulb', 'Kids room', '2 z 5 zapnuté', 'on', '', 'chev']
  ])
  assert.deepEqual(screen.rows.map((r) => r.kind), ['item', 'item', 'item', 'item', 'group'])
  assert.deepEqual(screen.rows.map((r) => r.iconTone), ['ok', 'ok', 'plain', 'plain', 'on'])
  assert.deepEqual(screen.rows.map((r) => r.glyph), [G.garage, G.car, G.door, G.television, G.lightbulb])
})

test('group screen: the rows of screens.json "group"', () => {
  const screen = buildScreen(watchMenu, '4')
  assert.equal(screen.title, 'Kids room')
  assert.deepEqual(screen.rows.map(pick), [
    ['lightbulb', 'fairy lights', 'zapnuté', 'on', '', 'toggle-on'],
    ['lightbulb', 'left door', 'vypnuté', 'muted', '', 'toggle-off'],
    ['lightbulb', 'left wall', 'zapnuté', 'on', '', 'toggle-on'],
    ['lightbulb', 'right door', 'vypnuté', 'muted', '', 'toggle-off'],
    ['lightbulb', 'right wall', 'vypnuté', 'muted', '', 'toggle-off']
  ])
  assert.equal(screen.rows[4].path, '4/4')
  assert.equal(buildScreen(watchMenu, '3'), null, 'a non-group path has no screen')
  assert.equal(buildScreen(watchMenu, '9'), null)
  assert.equal(buildScreen(null, ''), null)
})

test('no states yet: empty state lines, no group count, no toggle pill', () => {
  const noStates = toWatchMenu(menu, null)
  const screen = buildScreen(noStates, '')
  assert.deepEqual(screen.rows.map((r) => [r.sub, r.tone]), [
    ['', 'muted'],
    ['', 'muted'],
    ['ťukni 2x', 'muted'],
    ['ťukni', 'muted'],
    ['', 'muted']
  ])
  const group = buildScreen(noStates, '4')
  assert.deepEqual(group.rows.map((r) => [r.sub, r.right, r.rightSlot]), Array(5).fill(['', 'none', true]))
  // A group with only some states known counts the known "on" states.
  const some = applyStates(noStates, { '4/0': { state: 'on', on: true } })
  assert.equal(buildScreen(some, '').rows[4].sub, '1 z 5 zapnuté')
})

test('open lock is red, pause is grey; other toggle states', () => {
  assert.deepEqual(pick(rowFor({ path: '0', name: 'G', type: 'template', icon: 'garage', state: 'otvorená', color: 'bad', lead: 'lock-open' })),
    ['garage', 'G', 'otvorená', 'bad', 'lock-open', 'none'])
  assert.equal(rowFor({ type: 'template', icon: 'garage', state: 'opening', color: 'muted', lead: 'pause' }).iconTone, 'plain')
  assert.equal(rowFor({ type: 'template', color: 'pink' }).tone, 'muted', 'unknown color falls back to grey')
  assert.deepEqual(pick(rowFor({ name: 'x', type: 'toggle', icon: 'bulb', state: 'unavailable', on: false })),
    ['bulb', 'x', 'nedostupné', 'muted', '', 'toggle-off'])
  assert.deepEqual(pick(rowFor({ name: 'x', type: 'toggle', icon: 'bulb', state: 'unknown', on: false })),
    ['bulb', 'x', 'unknown', 'muted', '', 'toggle-off'])
})

test('an unsupported item is a grey row with "nepodporované"', () => {
  const screen = buildScreen({ title: 't', items: [{ path: '0', name: 'x', type: 'numeric', icon: 'dot' }] }, '')
  const r = screen.rows[0]
  assert.equal(r.kind, ROW_KINDS.unsupported)
  assert.equal(r.sub, 'nepodporované')
  assert.equal(r.nameTone, 'muted')
  assert.equal(r.right, 'none')
})

test('a group with no toggles has no state line', () => {
  const r = rowFor({ path: '0', name: 'g', type: 'group', icon: 'dot', items: [{ path: '0/0', type: 'tap' }] })
  assert.deepEqual([r.sub, r.tone, r.right], ['', 'muted', 'chev'])
})

test('applyStates: a STATES answer updates the rows and the group count, the input stays', () => {
  const before = toWatchMenu(menu, states)
  const after = applyStates(before, { '4/1': { state: 'on', on: true }, 0: { state: 'otvorená', color: 'bad', lead: 'lock-open' } })
  assert.equal(buildScreen(after, '').rows[4].sub, '3 z 5 zapnuté')
  assert.equal(buildScreen(after, '').rows[0].lead, 'lock-open')
  assert.equal(buildScreen(before, '').rows[4].sub, '2 z 5 zapnuté', 'the input is not changed')
  assert.equal(applyStates(null, {}), null)
})

test('screenShape: the states do not change the shape (rows update in place)', () => {
  assert.equal(screenShape(buildScreen(toWatchMenu(menu, null), '4')), screenShape(buildScreen(watchMenu, '4')))
  assert.deepEqual(buildScreen(watchMenu, '').rows.map((r) => r.rightSlot), [false, false, false, false, true])
})

test('screenShape: same paths and kinds give the same shape', () => {
  const a = buildScreen(toWatchMenu(menu, null), '')
  const b = buildScreen(watchMenu, '')
  assert.equal(screenShape(a), screenShape(b))
  assert.notEqual(screenShape(a), screenShape(buildScreen(watchMenu, '4')))
  assert.equal(screenShape(null), '')
})

test('carryStates keeps old states only for the same path, type and name', async () => {
  const { carryStates } = await import('../app/shared/list-model.js')
  const old = {
    title: 'Home',
    items: [
      { path: '0', name: 'Garáž', type: 'template', state: 'zatvorená', color: 'ok', lead: 'lock' },
      { path: '1', name: 'Auto', type: 'template', state: 'zamknuté', color: 'ok', lead: 'lock' },
      { path: '4', name: 'Svetlá', type: 'group', items: [{ path: '4/0', name: 'A', type: 'toggle', state: 'on', on: true }] }
    ]
  }
  const fresh = {
    title: 'Home',
    items: [
      { path: '0', name: 'Garáž', type: 'template' },
      { path: '1', name: 'Brána', type: 'template' },
      { path: '4', name: 'Svetlá', type: 'group', items: [{ path: '4/0', name: 'A', type: 'toggle' }] }
    ]
  }
  const out = carryStates(fresh, old)
  assert.equal(out.items[0].state, 'zatvorená')
  assert.equal(out.items[0].lead, 'lock')
  assert.equal(out.items[1].state, undefined, 'another name: no old state')
  assert.equal(out.items[2].items[0].on, true)
  assert.equal(fresh.items[0].state, undefined, 'the input is not changed')
  assert.deepEqual(carryStates(fresh, null).items[0], { path: '0', name: 'Garáž', type: 'template' })
})
