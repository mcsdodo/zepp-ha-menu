// node --test for frontend/model.js (DESIGN.md 11.9, 15.3).
// Run: node --test tests_js/*.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as M from '../custom_components/ha_menu/frontend/model.js'

// A part of the example menu of DESIGN.md 6.10.
function example() {
  return {
    version: 1,
    title: 'Home',
    chips: [{ id: 'c1a2b3', icon: 'mdi:lightbulb-group', text: '{{ 1 }} on', color: '' }],
    card: { tiles: ['k3f9aa', 'm2x1bb', 'q8w2cc'], title: '' },
    items: [
      { id: 'k3f9aa', type: 'cover', name: 'Garage', entity: 'cover.garage_door', buttons: ['open', 'stop', 'close'] },
      { id: 'm2x1bb', type: 'toggle', name: 'Front door', entity: 'lock.front_door', confirm: { text: 'Unlock?' }, pin: { mode: 'code', field: 'code' }, exit: true },
      { id: 'q8w2cc', type: 'action', name: 'Goodnight', tap: { action: 'script.goodnight', data: { mode: 'away' } }, confirm: {} },
      {
        id: 'g5h7hh', type: 'group', name: 'Kitchen', title: 'Kitchen', items: [
          { id: 'a1z9ii', type: 'toggle', name: 'Ceiling', entity: 'light.kitchen_lights' },
          { id: 'a2z9jj', type: 'group', name: 'Sub', items: [] },
        ],
      },
      { id: 'h0d3nn', type: 'toggle', name: 'Guest mode', entity: 'input_boolean.guest_mode', hidden: true },
    ],
  }
}

function seq(...vals) {
  let i = 0
  return () => vals[i++ % vals.length]
}

test('newId: 6 characters a-z0-9, not used in items or chips', () => {
  const m = example()
  for (let i = 0; i < 50; i++) assert.match(M.newId(m), M.ID_RE)
  // rand 0 gives 'aaaaaa'; a menu that has it gets the next one.
  const used = new Set(['aaaaaa'])
  const id = M.newId(used, seq(0, 0, 0, 0, 0, 0, 0.99, 0.99, 0.99, 0.99, 0.99, 0.99))
  assert.equal(id, '999999')
  assert.ok(M.allIds(m).has('c1a2b3'))
  assert.ok(M.allIds(m).has('a1z9ii'))
})

test('newItem: each type gets the fields it needs', () => {
  const m = example()
  assert.deepEqual(M.newItem('action', m, 'X').tap, { action: '' })
  assert.deepEqual(M.newItem('group', m).items, [])
  assert.deepEqual(M.newItem('app', m).app, { target: 'music' })
  assert.deepEqual(M.newItem('cover', m).buttons, ['open', 'stop', 'close'])
  assert.equal(M.newItem('info', m).tap, undefined)
})

test('find and walk: all levels, depth and parent', () => {
  const m = example()
  const f = M.find(m, 'a1z9ii')
  assert.equal(f.parent.id, 'g5h7hh')
  assert.equal(f.depth, 2)
  assert.equal(f.index, 0)
  assert.equal(M.find(m, 'nope'), null)
  assert.equal(M.countItems(m), 7)
})

test('addItem: home list, group, index; input not changed', () => {
  const m = example()
  const it = M.newItem('info', m, 'New')
  const a = M.addItem(m, it)
  assert.equal(a.items.at(-1).name, 'New')
  assert.equal(m.items.length, 5)
  const b = M.addItem(m, it, 'g5h7hh', 0)
  assert.equal(b.items[3].items[0].name, 'New')
  assert.throws(() => M.addItem(m, it, 'k3f9aa'))
})

test('removeItem: removes children and their tile ids', () => {
  let m = example()
  m.card.tiles = ['a1z9ii', 'k3f9aa']
  m = M.removeItem(m, 'g5h7hh')
  assert.equal(M.find(m, 'a1z9ii'), null)
  assert.deepEqual(m.card.tiles, ['k3f9aa'])
})

test('setHidden: a hidden item and the children of a hidden group leave card.tiles', () => {
  let m = example()
  m.card.tiles = ['a1z9ii', 'm2x1bb']
  m = M.setHidden(m, 'g5h7hh', true)
  assert.equal(M.find(m, 'g5h7hh').item.hidden, true)
  assert.deepEqual(m.card.tiles, ['m2x1bb'])
  assert.equal(M.isHiddenPath(m, 'a1z9ii'), true)
  m = M.setHidden(m, 'g5h7hh', false)
  assert.equal('hidden' in M.find(m, 'g5h7hh').item, false)
})

test('moveItem: into a group, out of a group, order', () => {
  const m = example()
  let r = M.moveItem(m, 'q8w2cc', 'g5h7hh', 1)
  assert.equal(r.error, null)
  assert.deepEqual(r.menu.items[2].items.map((i) => i.id), ['a1z9ii', 'q8w2cc', 'a2z9jj'])
  r = M.moveItem(r.menu, 'a1z9ii', null, 0)
  assert.equal(r.menu.items[0].id, 'a1z9ii')
  assert.equal(M.moveBy(m, 'k3f9aa', 1).items[1].id, 'k3f9aa')
  assert.equal(M.moveBy(m, 'k3f9aa', -1), m)
})

test('moveItem: a tile that moves into a hidden group leaves card.tiles', () => {
  const m = example()
  m.items[3].hidden = true // Kitchen
  const before = JSON.stringify(m)
  const r = M.moveItem(m, 'k3f9aa', 'g5h7hh', 0)
  assert.equal(r.error, null)
  assert.deepEqual(r.menu.card.tiles, ['m2x1bb', 'q8w2cc'])
  assert.equal(JSON.stringify(m), before)
  // A move into a group that is not hidden keeps the tile.
  const m2 = example()
  assert.deepEqual(M.moveItem(m2, 'k3f9aa', 'g5h7hh', 0).menu.card.tiles, ['k3f9aa', 'm2x1bb', 'q8w2cc'])
})

test('moveItem: refuses a move into itself and more than 3 list levels', () => {
  const m = example()
  assert.equal(M.moveItem(m, 'g5h7hh', 'a2z9jj', 0).error, 'into_itself')
  // a group with a group child has 2 levels; in a group of level 2 it gives 4.
  const m2 = M.addItem(m, { id: 'zz0001', type: 'group', name: 'G', items: [] })
  assert.equal(M.moveItem(m2, 'g5h7hh', 'zz0001', 0).error, 'too_deep')
  assert.equal(M.moveItem(m2, 'a1z9ii', 'a2z9jj', 0).error, null)
  assert.equal(M.moveItem(m2, 'zz0001', 'a2z9jj', 0).error, 'too_deep')
  const targets = M.moveTargets(m2, 'g5h7hh').map((t) => t.id)
  assert.deepEqual(targets, [])
  assert.deepEqual(M.moveTargets(m2, 'k3f9aa').map((t) => t.id), ['g5h7hh', 'a2z9jj', 'zz0001'])
})

test('changeType: keeps allowed fields, drops the rest, adds defaults', () => {
  const m = example()
  const door = M.find(m, 'm2x1bb').item
  const r = M.changeType(door, 'info')
  assert.deepEqual(r.dropped.sort(), ['confirm', 'exit', 'pin'])
  assert.equal(r.item.entity, 'lock.front_door')
  assert.equal(r.item.type, 'info')
  const a = M.changeType(door, 'action')
  assert.deepEqual(a.item.tap, { action: '' })
  assert.deepEqual(a.item.pin, { mode: 'code', field: 'code' })
  // mode code is not allowed on a cover: it becomes check
  assert.deepEqual(M.changeType(door, 'cover').item.pin, { mode: 'check' })
  const g = M.changeType(M.find(m, 'g5h7hh').item, 'app')
  assert.deepEqual(g.item.app, { target: 'music' })
  assert.ok(g.dropped.includes('items'))
  assert.deepEqual(Object.keys(a.item).slice(0, 3), ['id', 'type', 'name'])
})

test('updateItem: patch object and function; undefined removes', () => {
  const m = example()
  let r = M.updateItem(m, 'k3f9aa', { name: 'Garáž', buttons: undefined })
  assert.equal(M.find(r, 'k3f9aa').item.name, 'Garáž')
  assert.equal('buttons' in M.find(r, 'k3f9aa').item, false)
  r = M.updateItem(m, 'k3f9aa', (it) => M.changeType(it, 'toggle').item)
  assert.equal(M.find(r, 'k3f9aa').item.type, 'toggle')
  assert.equal(M.find(m, 'k3f9aa').item.type, 'cover')
})

test('pinCodeAllowed: action, or toggle of domain lock', () => {
  assert.equal(M.pinCodeAllowed({ type: 'action' }), true)
  assert.equal(M.pinCodeAllowed({ type: 'toggle', entity: 'lock.x' }), true)
  assert.equal(M.pinCodeAllowed({ type: 'toggle', entity: 'light.x' }), false)
  assert.equal(M.pinCodeAllowed({ type: 'cover', entity: 'lock.x' }), false)
})

test('tile slots: set, move, clear, no holes', () => {
  let m = example()
  assert.deepEqual(M.tileSlots(m), ['k3f9aa', 'm2x1bb', 'q8w2cc'])
  m = M.setTile(m, 0, 'q8w2cc')
  assert.deepEqual(m.card.tiles, ['q8w2cc', 'm2x1bb'])
  m = M.setTile(m, 1, null)
  assert.deepEqual(m.card.tiles, ['q8w2cc'])
  m = M.setTile(m, 2, 'a1z9ii')
  assert.deepEqual(m.card.tiles, ['q8w2cc', 'a1z9ii'])
  assert.equal(M.tileOf(m, 'a1z9ii'), 1)
  assert.equal(M.tileOf(m, 'k3f9aa'), -1)
})

test('tileChoices: all levels, no hidden, with the group path', () => {
  const m = example()
  const c = M.tileChoices(m)
  assert.ok(!c.find((x) => x.id === 'h0d3nn'))
  assert.deepEqual(c.find((x) => x.id === 'a1z9ii').path, ['Kitchen'])
  m.items[3].hidden = true
  assert.ok(!M.tileChoices(m).find((x) => x.id === 'a1z9ii'))
})

test('cardTiles: card.tiles, else the first 3 top-level items', () => {
  const m = example()
  assert.deepEqual(M.cardTiles(m), ['k3f9aa', 'm2x1bb', 'q8w2cc'])
  m.card.tiles = []
  assert.deepEqual(M.cardTiles(m), ['k3f9aa', 'm2x1bb', 'q8w2cc'])
  // The default skips a hidden item, as the watch does (the phone never
  // gets it). An item with a visible template stays.
  m.items[0].hidden = true
  m.items[1].visible = "{{ false }}"
  assert.deepEqual(M.cardTiles(m), ['m2x1bb', 'q8w2cc', 'g5h7hh'])
})

test('draftDiff and sameMenu', () => {
  const a = example()
  assert.equal(M.sameMenu(a, example()), true)
  // key order does not count
  const b = example()
  b.items[0] = { name: 'Garage', id: 'k3f9aa', buttons: ['open', 'stop', 'close'], entity: 'cover.garage_door', type: 'cover' }
  assert.equal(M.sameMenu(a, b), true)
  let c = M.updateItem(a, 'a1z9ii', { name: 'X' })
  c = M.removeItem(c, 'h0d3nn')
  c = M.addItem(c, { id: 'new001', type: 'info', name: 'N' })
  const d = M.draftDiff(a, c)
  assert.deepEqual(d, { added: ['new001'], changed: ['a1z9ii'], removed: ['h0d3nn'] })
  assert.equal(M.sameMenu(a, c), false)
})

test('itemIdOfPath: backend error paths to item ids', () => {
  const m = example()
  assert.equal(M.itemIdOfPath(m, 'items[3].items[0].name'), 'a1z9ii')
  assert.equal(M.itemIdOfPath(m, 'items[1].confirm.text'), 'm2x1bb')
  assert.equal(M.itemIdOfPath(m, 'chips[0].text'), null)
  assert.equal(M.itemIdOfPath(m, 'card.tiles[0]'), null)
  assert.equal(M.itemIdOfPath(m, 'items[9]'), null)
})

test('longLists: lists at the warning limit', () => {
  const m = example()
  assert.deepEqual(M.longLists(m, 5), [null])
  assert.deepEqual(M.longLists(m, 2), [null, 'g5h7hh'])
  assert.deepEqual(M.longLists(m, 30), [])
})

test('action field: tap to selector value and back (DESIGN.md 11.2)', () => {
  const tap = { action: 'light.turn_on', target: { entity_id: 'light.kitchen_lights' }, data: { brightness_pct: 50 } }
  assert.deepEqual(M.actionValueFromTap(tap), [tap])
  assert.deepEqual(M.actionValueFromTap({ action: '' }), [])
  // the spike shape: metadata is dropped
  assert.deepEqual(M.tapFromActionValue([{ action: 'light.turn_on', metadata: {} }]), { tap: { action: 'light.turn_on' } })
  assert.deepEqual(M.tapFromActionValue([Object.assign({ metadata: {}, enabled: true }, tap)]), { tap })
  assert.deepEqual(M.tapFromActionValue([]), { tap: { action: '' } })
  assert.deepEqual(M.tapFromActionValue([{ delay: 5 }]), { error: 'one_action' })
  assert.deepEqual(M.tapFromActionValue([tap, tap]), { error: 'one_action' })
})

test('truthy: the truth rule of DESIGN.md 7.2 step 2', () => {
  for (const v of ['False', ' 0 ', 'no', 'OFF', 'None', '', null]) assert.equal(M.truthy(v), false, String(v))
  for (const v of ['True', 'locked', 'unknown', '1', 'yes']) assert.equal(M.truthy(v), true, v)
  assert.equal(M.isTemplate('a {{ b }}'), true)
  assert.equal(M.isTemplate('{% if x %}'), true)
  assert.equal(M.isTemplate('mdi:door'), false)
})

test('chipsThatFit: the cut at the first chip that does not fit', () => {
  assert.equal(M.chipsThatFit(['5 on', 'disarmed']), 2)
  assert.equal(M.chipsThatFit(['5 on', 'disarmed', '21.5 °C']), 3)
  // 3 long texts of 12 characters: 2 fit, the third does not
  assert.equal(M.chipsThatFit(['abcdefghijkl', 'abcdefghijkl', 'abcdefghijkl']), 2)
  // an empty text takes no room
  assert.equal(M.chipsThatFit(['', 'abcdefghijkl', 'abcdefghijkl']), 3)
  // the watch shows 12 characters at most
  assert.equal(M.chipWidth('abcdefghijklmnop'), M.chipWidth('abcdefghijkl'))
})

test('normalize: fills the top-level fields', () => {
  const m = M.normalize({ items: [{ id: 'aaaaaa', type: 'info', name: 'x' }] })
  assert.deepEqual(m.card, { tiles: [], title: '' })
  assert.deepEqual(m.chips, [])
  assert.equal(m.title, 'Home')
  assert.deepEqual(M.normalize(null), M.emptyMenu())
})

test('isExportFile: only an object with "format": "ha_menu" (DESIGN.md 6.9)', () => {
  assert.equal(M.isExportFile({ format: 'ha_menu', version: 1, menu: M.emptyMenu() }), true)
  assert.equal(M.isExportFile({ title: 'Home', items: [{ name: 'TV', type: 'tap' }] }), false) // a menu.json of another app
  assert.equal(M.isExportFile({ version: 1, items: [] }), false) // a menu with no export wrapper
  assert.equal(M.isExportFile([{ format: 'ha_menu' }]), false)
  assert.equal(M.isExportFile(null), false)
  assert.equal(M.isExportFile('ha_menu'), false)
})

test('setSelect: an item id, or empty for "Open the app" (DESIGN.md 11.5)', () => {
  let m = example()
  delete m.card.select
  m = M.setSelect(m, 'a1z9ii')
  assert.equal(m.card.select, 'a1z9ii')
  assert.equal(M.selectOf(m), 'a1z9ii')
  const back = M.setSelect(m, '')
  assert.equal('select' in back.card, false, 'empty select leaves no field')
  assert.equal(M.selectOf(back), '')
  const ex = example()
  delete ex.card.select
  assert.equal(M.sameMenu(back, ex), true)
})

test('removeItem and setHidden: the select item leaves card.select', () => {
  let m = M.setSelect(example(), 'a1z9ii')
  m = M.removeItem(m, 'g5h7hh')
  assert.equal(M.selectOf(m), '')
  m = M.setSelect(example(), 'm2x1bb')
  m = M.setHidden(m, 'm2x1bb', true)
  assert.equal(M.selectOf(m), '')
  m = M.setSelect(example(), 'm2x1bb')
  m = M.updateItem(m, 'm2x1bb', { name: 'Y' })
  assert.equal(M.selectOf(m), 'm2x1bb')
})

// ---- the import dialog (DESIGN.md 11.8) ----

const INFO = {
  toggle_domains: { lock: { on_states: ['locked'], turn_on: 'lock.lock', turn_off: 'lock.unlock' } },
  level_domains: { light: { min: 0, max: 100, step: 10, unit: '%', service: 'light.turn_on' } },
  select_domains: {
    select: { service: 'select.select_option' },
    climate: {
      service: 'climate.set_hvac_mode',
      modes: {
        hvac_mode: { service: 'climate.set_hvac_mode', options: 'hvac_modes', value: null },
        preset_mode: { service: 'climate.set_preset_mode', options: 'preset_modes', value: 'preset_mode' },
      },
    },
    fan: { service: 'fan.set_preset_mode', modes: { preset_mode: { service: 'fan.set_preset_mode', options: 'preset_modes', value: 'preset_mode' } } },
  },
  cover_domains: { cover: { open: 'cover.open_cover', stop: 'cover.stop_cover', close: 'cover.close_cover' } },
}
const EN = JSON.parse(readFileSync(new URL('../custom_components/ha_menu/frontend/i18n/en.json', import.meta.url), 'utf8'))
const fmt = (d) => (d.key ? EN[d.key].replace(/\{(\w+)\}/g, (m, k) => (d.vars && d.vars[k] !== undefined ? String(d.vars[k]) : m)) : d.text)

test('importTap: what a tap does, for each of the 8 types', () => {
  const tap = (item) => fmt(M.importTap(item, INFO))
  assert.equal(tap({ type: 'action', tap: { action: 'lock.unlock', target: { entity_id: 'all' } } }), 'lock.unlock on all')
  assert.equal(tap({ type: 'action', tap: { action: 'light.turn_on', target: { entity_id: ['light.a', 'light.b'] } } }), 'light.turn_on on light.a, light.b')
  assert.equal(tap({ type: 'action', tap: { action: 'light.turn_off', target: { area_id: 'kitchen' } } }), 'light.turn_off on kitchen')
  assert.equal(tap({ type: 'action', tap: { action: 'script.goodnight' } }), 'script.goodnight')
  assert.equal(tap({ type: 'toggle', entity: 'lock.front_door' }), 'Turns lock.front_door on or off: lock.lock, lock.unlock.')
  assert.equal(tap({ type: 'cover', entity: 'cover.garage', buttons: ['open', 'close'] }), 'cover.open_cover, cover.close_cover on cover.garage')
  assert.equal(tap({ type: 'cover', entity: 'cover.garage' }), 'cover.open_cover, cover.stop_cover, cover.close_cover on cover.garage')
  assert.equal(tap({ type: 'level', entity: 'light.lamp' }), 'light.turn_on on light.lamp')
  assert.equal(tap({ type: 'select', entity: 'select.fan' }), 'select.select_option on select.fan')
  assert.equal(tap({ type: 'select', entity: 'climate.ac' }), 'climate.set_hvac_mode on climate.ac')
  assert.equal(tap({ type: 'select', entity: 'climate.ac', mode: 'preset_mode' }), 'climate.set_preset_mode on climate.ac')
  const app = M.importTap({ type: 'app', app: { target: 'music' } }, INFO)
  assert.deepEqual(app, { key: 'import.tapApp', vars: { app: 'music' } })
  assert.equal(tap({ type: 'info', entity: 'sensor.x' }), 'no action')
  assert.equal(tap({ type: 'group', items: [] }), 'no action')
})

test('importMarks: the safety changes of a changed item, and the safety of an added item', () => {
  const keys = (saved, item) => M.importMarks(saved, item).map((m) => m.key + (m.warn ? '!' : ''))
  const saved = { id: 'a', type: 'action', name: 'Door', tap: { action: 'lock.unlock', target: { entity_id: 'lock.x' } }, pin: { mode: 'check' }, confirm: { text: 'Open?' } }
  assert.deepEqual(keys(saved, M.clone(saved)), [])
  assert.deepEqual(keys(saved, Object.assign(M.clone(saved), { pin: undefined })), ['import.markPinRemoved!'])
  assert.deepEqual(keys(saved, Object.assign(M.clone(saved), { pin: { mode: 'code', field: 'code' } })), ['import.markPinMode'])
  assert.deepEqual(keys(saved, Object.assign(M.clone(saved), { confirm: undefined })), ['import.markConfirmRemoved!'])
  assert.deepEqual(keys(saved, Object.assign(M.clone(saved), { confirm: { text: 'Go?' } })), ['import.markConfirmChanged'])
  assert.deepEqual(keys(saved, Object.assign(M.clone(saved), { tap: { action: 'lock.open', target: { entity_id: 'lock.x' } } })), ['import.markAction!'])
  assert.deepEqual(keys(saved, Object.assign(M.clone(saved), { name: 'Kitchen light' })), [])
  const toggle = { id: 'b', type: 'toggle', name: 'L', entity: 'lock.a' }
  assert.deepEqual(keys(toggle, Object.assign(M.clone(toggle), { entity: 'lock.b' })), ['import.markEntity!'])
  const ac = { id: 'c', type: 'select', name: 'AC', entity: 'climate.ac' }
  assert.deepEqual(keys(ac, Object.assign(M.clone(ac), { mode: 'preset_mode' })), ['import.markAction!'])
  // Added items: PIN, Confirm, or "no PIN, no confirm" for an action item.
  assert.deepEqual(keys(null, saved), ['import.markPin', 'import.markConfirm'])
  assert.deepEqual(keys(null, { type: 'action', tap: { action: 'script.x' } }), ['import.markNoSafety!'])
  assert.deepEqual(keys(null, toggle), [])
})

test('canRemoveField: a field that is not allowed, but not the mode of a PIN', () => {
  assert.equal(M.canRemoveField({ code: 'not_allowed_here', path: 'items[0].new' }), true)
  assert.equal(M.canRemoveField({ code: 'not_allowed_here', path: 'items[0].pin.field' }), true)
  assert.equal(M.canRemoveField({ code: 'not_allowed_here', path: 'items[0].pin.mode' }), false)
  assert.equal(M.canRemoveField({ code: 'bad_value', path: 'items[0].type' }), false)
})

test('removeField: removes the field at a validation path', () => {
  const m = {
    version: 1, extra: 1, chips: [{ id: 'cccccc', text: 'x', foo: 1 }], card: { tiles: [] },
    items: [
      { id: 'aaaaaa', type: 'action', name: 'A', tap: { action: 'a.b', new: 1 }, states: { 'a.b': { text: 'x', bad: 1 } } },
      { id: 'bbbbbb', type: 'group', name: 'G', items: [{ id: 'dddddd', type: 'info', name: 'I', later: true }] },
    ],
  }
  const before = JSON.stringify(m)
  assert.equal('extra' in M.removeField(m, 'extra'), false)
  assert.deepEqual(M.removeField(m, 'chips[0].foo').chips[0], { id: 'cccccc', text: 'x' })
  assert.deepEqual(M.removeField(m, 'items[0].tap.new').items[0].tap, { action: 'a.b' })
  // A key of the states map can have a point.
  assert.deepEqual(M.removeField(m, 'items[0].states.a.b.bad').items[0].states, { 'a.b': { text: 'x' } })
  assert.deepEqual(M.removeField(m, 'items[1].items[0].later').items[1].items[0], { id: 'dddddd', type: 'info', name: 'I' })
  // A path that is not there changes nothing. An item is never removed.
  assert.deepEqual(M.removeField(m, 'items[5].name'), m)
  assert.deepEqual(M.removeField(m, 'items[0]'), m)
  assert.equal(JSON.stringify(m), before)
})

test('addItems: new ids only where the draft uses them, in order, in the open list', () => {
  const m = example()
  const items = [
    { id: 'zz0001', type: 'toggle', name: 'A', entity: 'light.a' },
    { id: 'a1z9ii', type: 'toggle', name: 'B', entity: 'light.b' }, // used in a group of the draft
    { id: 'c1a2b3', type: 'info', name: 'C' }, // used by a chip
  ]
  const r = M.addItems(m, items, 'g5h7hh')
  const added = M.find(r.menu, 'g5h7hh').item.items.slice(2)
  assert.deepEqual(added.map((i) => i.name), ['A', 'B', 'C'])
  assert.deepEqual(added.map((i) => i.id), r.ids)
  assert.equal(r.ids[0], 'zz0001')
  assert.equal(new Set(r.ids).size, 3)
  for (const id of r.ids) assert.ok(M.ID_RE.test(id) && !M.allIds(m).has(id), id)
  assert.equal(M.find(m, 'g5h7hh').item.items.length, 2) // the input stays as it is
  assert.equal(items[1].id, 'a1z9ii')
})

test('roomIn: the free rows of a list', () => {
  const m = example()
  assert.equal(M.roomIn(m, null, 40), 35)
  assert.equal(M.roomIn(m, 'g5h7hh', 3), 1)
  assert.equal(M.roomIn(m, null, 2), 0)
})

test('copyItem: the copy is under the original, with new ids and no card tile', () => {
  const m = example()
  const group = M.find(m, 'g5h7hh')
  const r = M.copyItem(m, 'g5h7hh')
  const f = M.find(r.menu, r.id)
  assert.equal(f.index, group.index + 1)
  assert.deepEqual(r.menu.card, m.card)
  const ids = M.subtreeIds(f.item)
  assert.equal(ids.length, M.subtreeIds(group.item).length)
  for (const id of ids) assert.ok(M.ID_RE.test(id) && !M.allIds(m).has(id), id)
  const bare = (it) => ({ ...it, id: 0, items: it.items && it.items.map(bare) })
  assert.deepEqual(bare(f.item), bare(group.item))
  assert.deepEqual(m, example()) // the input stays as it is
  assert.equal(M.copyItem(m, 'nope00'), null)
})

test('selectList: the options and the current option of each mode', () => {
  const st = { state: 'heat', attributes: { hvac_modes: ['off', 'heat'], preset_modes: ['none', 'eco'], preset_mode: 'eco' } }
  const ac = { type: 'select', entity: 'climate.ac' }
  assert.deepEqual(M.selectList(INFO, ac, st), { modes: ['hvac_mode', 'preset_mode'], mode: 'hvac_mode', service: 'climate.set_hvac_mode', options: ['off', 'heat'], value: 'heat' })
  const preset = M.selectList(INFO, { ...ac, mode: 'preset_mode' }, st)
  assert.deepEqual([preset.options, preset.value], [['none', 'eco'], 'eco'])
  // No support: no attribute, or null.
  assert.deepEqual(M.selectList(INFO, { ...ac, mode: 'preset_mode' }, { state: 'heat', attributes: {} }).options, [])
  assert.deepEqual(M.selectList(INFO, { type: 'select', entity: 'fan.x' }, { state: 'on', attributes: { preset_modes: null } }).options, [])
  const sel = M.selectList(INFO, { type: 'select', entity: 'select.x' }, { state: 'a', attributes: { options: ['a', 'b'] } })
  assert.deepEqual(sel, { modes: [], mode: '', service: 'select.select_option', options: ['a', 'b'], value: 'a' })
  // An older integration sends no `modes`, and the entity can be missing.
  assert.deepEqual(M.selectList({}, ac, undefined), { modes: [], mode: '', service: '', options: [], value: '' })
})

test('a type change and a new entity drop the mode that does not fit', () => {
  const ac = { id: 'aaaaa1', type: 'select', name: 'AC', entity: 'climate.ac', mode: 'preset_mode' }
  assert.equal('mode' in M.changeType(ac, 'level').item, false)
  assert.equal(M.modeFor(INFO, ac, 'climate.other'), 'preset_mode')
  assert.equal(M.modeFor(INFO, ac, 'fan.x'), 'preset_mode')
  assert.equal(M.modeFor(INFO, ac, 'select.x'), undefined)
  assert.equal(M.modeFor(INFO, ac, ''), undefined)
})
