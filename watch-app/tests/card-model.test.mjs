import { test } from 'node:test'
import assert from 'node:assert/strict'

import { cardOf, OLD_MS } from '../app/shared/card-model.js'
import { LOGO_GLYPH } from '../app/shared/assets.js'
import { MDI_GLYPHS } from '../app/shared/mdi-glyphs.js'

test('the logo glyph is the home-assistant icon of the font', () => {
  assert.equal(LOGO_GLYPH, MDI_GLYPHS['home-assistant'])
})

const items = [
  { path: '0', type: 'template', name: 'Garáž', icon: 'garage', state: 'zatvorená', color: 'ok' },
  { path: '1', type: 'template', name: 'Auto', icon: 'car', state: 'odomknuté', color: 'bad' },
  {
    path: '3', type: 'group', name: 'Svetlá', icon: 'lightbulb',
    items: [
      { path: '3/0', type: 'toggle', name: 'a', state: 'on', on: true },
      { path: '3/1', type: 'toggle', name: 'b', state: 'off' }
    ]
  },
  { path: '2', type: 'tap', name: 'TV', icon: 'television' },
  { path: '4', type: 'tap', name: 'PC' }
]
const at = 1000000
const cache = { at, menu: { items } }
const pick = (t) => [t.path, t.sub, t.tone, t.bad, t.group]

test('fresh states: 3 item tiles and the tile Ďalšie, colors, short group text', () => {
  const c = cardOf(cache, at + 2 * 60000)
  assert.equal(c.age, 'pred 2 min')
  assert.equal(c.old, false)
  assert.deepEqual(c.tiles.map(pick), [
    ['0', 'zatvorená', 'ok', false, false],
    ['1', 'odomknuté', 'bad', true, false],
    ['3', '1 z 2', 'on', false, true],
    ['', 'HA Menu', 'muted', false, false]
  ])
})

test('old states lose the colors, from 10 min on', () => {
  assert.equal(cardOf(cache, at + OLD_MS - 1).old, false)
  const c = cardOf(cache, at + OLD_MS)
  assert.equal(c.old, true)
  assert.equal(c.age, 'pred 10 min')
  assert.ok(c.tiles.every((t) => t.tone === 'muted' && !t.bad))
  assert.equal(c.tiles[1].sub, 'odomknuté')
})

test('states with no time count as old; no cache gives null', () => {
  const c = cardOf({ at: null, menu: { items } }, at)
  assert.equal(c.old, true)
  assert.equal(c.age, '')
  assert.equal(cardOf(null, at), null)
  assert.equal(cardOf({ at, menu: { items: [] } }, at), null)
})

test('each tile has its action kind: call, open, none, and home for Ďalšie', () => {
  const its = [
    { path: '0', type: 'template', name: 'Garáž', action: true },
    { path: '1', type: 'template', name: 'Stav' },
    { path: '2', type: 'tap', name: 'Dvere', action: true, confirm: 'Otvoriť?' },
    { path: '3', type: 'group', name: 'Svetlá', items: [] }
  ]
  const c = cardOf({ at, menu: { items: its } }, at)
  assert.deepEqual(c.tiles.map((t) => t.act), ['call', 'none', 'call', 'home'])
})

test('the 4th tile is always Ďalšie with the logo, also for a short menu', () => {
  const c = cardOf({ at, menu: { items: [items[0]] } }, at)
  assert.equal(c.tiles.length, 2)
  const more = c.tiles[1]
  assert.equal(more.name, 'Ďalšie')
  assert.equal(more.sub, 'HA Menu')
  assert.equal(more.glyph, LOGO_GLYPH)
  assert.equal(more.act, 'home')
  assert.equal(cardOf(cache, at).tiles.length, 4)
})

test('the tap hint of a tap item does not show', () => {
  const c = cardOf({ at, menu: { items: [items[3]] } }, at)
  assert.equal(c.tiles[0].sub, '')
})
