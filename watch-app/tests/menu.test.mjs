import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { parseMenu, findItem, toWatchMenu, walkMenu, countItems, childPath } from '../app/shared/menu.js'
import { FIXTURE_MENU } from './mock_ha.mjs'
import { MDI_GLYPHS as G } from '../app/shared/mdi-glyphs.js'

const fixtureText = readFileSync(FIXTURE_MENU, 'utf8')

test('fixture: title, 5 top-level items, paths and types', () => {
  const menu = parseMenu(fixtureText)
  assert.equal(menu.title, 'Home')
  assert.deepEqual(
    menu.items.map((i) => [i.path, i.name, i.type]),
    [
      ['0', 'Garáž', 'template'],
      ['1', 'Auto', 'template'],
      ['2', 'Front door', 'tap'],
      ['3', 'TV', 'tap'],
      ['4', 'Kids room', 'group']
    ]
  )
  assert.ok(menu.items.every((i) => i.supported))
})

test('fixture: group children have paths 4/0 to 4/4', () => {
  const menu = parseMenu(fixtureText)
  const group = menu.items[4]
  assert.equal(group.title, 'Kids room')
  assert.deepEqual(
    group.items.map((i) => i.path),
    ['4/0', '4/1', '4/2', '4/3', '4/4']
  )
  assert.equal(group.items[2].name, 'left wall')
  assert.equal(group.items[2].raw.entity, 'light.kids_room_wall_left')
  assert.deepEqual(countItems(menu), { top: 5, all: 10 })
})

test('parse accepts an object as well as text', () => {
  assert.deepEqual(parseMenu(JSON.parse(fixtureText)), parseMenu(fixtureText))
})

test('raw keeps the original fields for later milestones', () => {
  const menu = parseMenu(fixtureText)
  assert.equal(menu.items[2].raw.tap_action.service, 'script.open_front_door')
  assert.equal(menu.items[2].raw.tap_action.confirm, 'Open the front door?')
})

test('findItem by path', () => {
  const menu = parseMenu(fixtureText)
  assert.equal(findItem(menu, '3').name, 'TV')
  assert.equal(findItem(menu, '4/2').name, 'left wall')
  assert.equal(findItem(menu, '4/9'), null)
  assert.equal(findItem(menu, '9'), null)
  assert.equal(findItem(menu, '3/0'), null)
  assert.equal(findItem(menu, ''), null)
  assert.equal(findItem(menu, 'x'), null)
  assert.equal(findItem(menu, '1/'), null)
  assert.equal(findItem(menu, undefined), null)
})

test('nested groups get deeper paths', () => {
  const menu = parseMenu({
    title: 't',
    items: [{ name: 'g', type: 'group', items: [{ name: 'h', type: 'group', items: [{ name: 'x', type: 'toggle' }] }] }]
  })
  assert.equal(findItem(menu, '0/0/0').name, 'x')
  const seen = []
  walkMenu(menu, (n) => seen.push(n.path))
  assert.deepEqual(seen, ['0', '0/0', '0/0/0'])
  assert.equal(menu.items[0].title, 'g', 'group without title uses its name')
})

test('unknown type is kept and marked unsupported', () => {
  const menu = parseMenu({ title: 't', items: [{ name: 'n', type: 'numeric' }, null, { name: 5 }] })
  assert.equal(menu.items[0].supported, false)
  assert.equal(menu.items[0].type, 'numeric')
  assert.equal(menu.items[1].name, '')
  assert.equal(menu.items[2].name, '')
  assert.equal(menu.items[2].supported, false)
})

test('bad menu files give plain error objects', () => {
  assert.throws(() => parseMenu('{not json'), { code: 'BAD_BODY' })
  assert.throws(() => parseMenu('[]'), { code: 'BAD_MENU' })
  assert.throws(() => parseMenu('null'), { code: 'BAD_MENU' })
  assert.throws(() => parseMenu({ title: 'x' }), { code: 'BAD_MENU' })
  assert.throws(() => parseMenu({ items: [{ type: 'group', items: 'x' }] }), { code: 'BAD_MENU' })
})

test('toWatchMenu sends path, name, type, icon, action, confirm text (and group title and items), no service names', () => {
  const watch = toWatchMenu(parseMenu(fixtureText))
  assert.deepEqual(watch.items[0], { path: '0', name: 'Garáž', type: 'template', icon: 'garage', glyph: G.garage, action: true })
  assert.deepEqual(watch.items[2], {
    path: '2', name: 'Front door', type: 'tap', icon: 'door', glyph: G.door, action: true, confirm: 'Open the front door?'
  })
  assert.deepEqual(watch.items[3], { path: '3', name: 'TV', type: 'tap', icon: 'television', glyph: G.television, action: true })
  assert.deepEqual(Object.keys(watch.items[4]).sort(), ['glyph', 'icon', 'items', 'name', 'path', 'title', 'type'])
  assert.deepEqual(watch.items[4].items[0], { path: '4/0', name: 'fairy lights', type: 'toggle', icon: 'lightbulb', glyph: G.lightbulb, action: true })
  const text = JSON.stringify(watch)
  assert.ok(!text.includes('service'), 'no service names go to the watch')
  assert.ok(!text.includes('entity'), 'no entity ids go to the watch')
  assert.ok(!text.includes('light.'), 'no entity ids go to the watch')
  assert.ok(!text.includes('dahua') && !text.includes('door_id'), 'no service data goes to the watch')
})

test('toWatchMenu: no action flag for an item with no valid action; confirm true when it is not a text', () => {
  const menu = parseMenu({
    items: [
      { name: 'a', type: 'template', content: 'x' },
      { name: 'b', type: 'tap', tap_action: { service: 'bad service' } },
      { name: 'c', type: 'toggle', entity: 'Light.X' },
      { name: 'd', type: 'tap', tap_action: { service: 'script.x', confirm: true } }
    ]
  })
  const items = toWatchMenu(menu).items
  assert.equal(items[0].action, undefined)
  assert.equal(items[1].action, undefined)
  assert.equal(items[2].action, undefined)
  assert.equal(items[3].action, true)
  assert.equal(items[3].confirm, true)
})

test('toWatchMenu merges the states by path', () => {
  const states = {
    0: { state: 'zatvorená', color: 'ok', lead: 'lock' },
    '4/2': { state: 'on', on: true }
  }
  const watch = toWatchMenu(parseMenu(fixtureText), states)
  assert.deepEqual(watch.items[0], { path: '0', name: 'Garáž', type: 'template', icon: 'garage', glyph: G.garage, action: true, state: 'zatvorená', color: 'ok', lead: 'lock' })
  assert.equal(watch.items[4].items[2].on, true)
  // A state record with the icon of HA replaces the icon of the rules.
  const withIcon = toWatchMenu(parseMenu(fixtureText), { 0: { state: 'x', icon: 'garage-open', glyph: G['garage-open'] } })
  assert.equal(withIcon.items[0].icon, 'garage-open')
  assert.equal(withIcon.items[0].glyph, G['garage-open'])
  assert.equal(watch.items[4].items[1].state, undefined)
})

test('childPath', () => {
  assert.equal(childPath('', 0), '0')
  assert.equal(childPath('4', 2), '4/2')
})

test('review F1/S1: menuRev changes when menu.json changes, and not when it is the same', async () => {
  const { menuRev } = await import('../app/shared/menu.js')
  const a = parseMenu(fixtureText)
  assert.equal(a.rev, parseMenu(JSON.parse(fixtureText)).rev, 'text or object: the same revision')
  assert.equal(toWatchMenu(a).rev, a.rev, 'the MENU answer carries it')
  const data = JSON.parse(fixtureText)
  // Two items change places: the paths now point to other items.
  const moved = Object.assign({}, data, { items: [data.items[2]].concat(data.items.slice(0, 2), data.items.slice(3)) })
  assert.notEqual(parseMenu(moved).rev, a.rev)
  // Only the service data changes.
  const data2 = JSON.parse(fixtureText)
  data2.items[3].tap_action.data.mode = 'On'
  assert.notEqual(parseMenu(data2).rev, a.rev)
  assert.match(menuRev({ x: 'ž' }), /^[0-9a-f]{8}-\d+$/)
  // FNV-1a 32 of '{"a":1}' (checked with a second implementation).
  assert.equal(menuRev({ a: 1 }), '8b9e4511-7')
})
