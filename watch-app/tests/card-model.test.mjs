// shared/card-model.js: the card of DESIGN.md 8.7 from the cache.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

import { cardOf, tileItems, OLD_MS } from '../app/shared/card-model.js'
import { LOGO_GLYPH } from '../app/shared/assets.js'
import { MDI_GLYPHS } from '../app/shared/mdi-glyphs.js'
import { applyRecord } from '../app/shared/list-model.js'
import { itemWithGlyphs } from '../app/shared/icons.js'
import { APP_BUILD } from '../app/shared/ctx.js'
import { tEn, tSk } from './po.mjs'
import * as fx from './fixtures/answers.mjs'

function cache(menuPatch = {}, extra = {}) {
  const m = fx.menu()
  m.items = m.items.map(itemWithGlyphs)
  m.phone = { demo: false, haptics: false, screen_on: false, reset: '' }
  return Object.assign({ menu: Object.assign(m, menuPatch), at: 1000, build: APP_BUILD, reset: '' }, extra)
}

test('no cache, or an empty menu: no card', () => {
  assert.equal(cardOf(null, 0, tEn), null)
  assert.equal(cardOf(cache({ items: [] }), 0, tEn), null)
})

test('the tiles of card.tiles, the title of HA, the age, then "More"', () => {
  const c = cardOf(cache(), 1000 + 3 * 60000, tEn)
  assert.equal(c.title, 'Alarm disarmed')
  assert.equal(c.age, '3 min ago')
  assert.equal(c.old, false)
  assert.equal(c.restart, false)
  assert.equal(c.demo, false)
  assert.deepEqual(c.tiles.map((t) => [t.id, t.act, t.sub, t.tone]), [
    ['k3f9aa', 'screen', 'closed', 'ok'],
    ['m2x1bb', 'call', 'locked', 'ok'],
    ['q8w2cc', 'call', '', 'muted'],
    ['', 'home', 'HA Menu', 'muted']
  ])
  assert.equal(c.tiles[0].glyph, MDI_GLYPHS.garage)
  assert.equal(c.tiles[3].glyph, LOGO_GLYPH)
  assert.equal(c.tiles[3].name, 'More')
  assert.equal(cardOf(cache(), 1000, tSk).tiles[3].name, 'Ďalšie')
})

test('a tile id of a child is looked up in the group; a missing id is skipped', () => {
  const m = cache()
  m.menu.card.tiles = ['a1z9ii', 'gone00', 'g5h7hh']
  const c = cardOf(m, 1000, tSk)
  assert.deepEqual(c.tiles.map((t) => t.id), ['a1z9ii', 'g5h7hh', ''])
  assert.equal(c.tiles[1].act, 'group')
  assert.equal(c.tiles[1].sub, '1 z 1', 'the card group text')
  assert.deepEqual(c.tiles[1].page, { url: 'page/group/index.page', params: '{"id":"g5h7hh"}' })
})

test('empty card.tiles: the first 3 top-level items', () => {
  const m = cache()
  m.menu.card.tiles = []
  assert.deepEqual(tileItems(m.menu).map((i) => i.id), ['k3f9aa', 'm2x1bb', 'q8w2cc'])
})

test('a tile with visible: false is grey, and opens the app on the item', () => {
  const m = cache()
  m.menu.card.tiles = ['a4z9ll']
  const t = cardOf(m, 1000, tEn).tiles[0]
  assert.equal(t.grey, true)
  assert.equal(t.tone, 'muted')
  assert.equal(t.name, 'Close the window')
  assert.equal(t.glyph, MDI_GLYPHS['window-shutter'])
  assert.equal(t.act, 'open')
  assert.deepEqual(t.page, { url: 'page/group/index.page', params: '{"id":"g5h7hh","focus":"a4z9ll"}' })
})

test('the act of each type: PIN, app, info with and without history', () => {
  const m = cache()
  m.menu.card.tiles = ['a9l1gg', 'm5u5mm', 's4t1dd']
  assert.deepEqual(cardOf(m, 1000, tEn).tiles.map((t) => t.act), ['pin', 'app', 'screen', 'home'])
  const n = cache()
  n.menu.items[3].history = undefined
  n.menu.card.tiles = ['s4t1dd']
  const t = cardOf(n, 1000, tEn).tiles[0]
  assert.equal(t.act, 'open')
  assert.deepEqual(t.page, { url: 'page/home/index.page', params: '{"focus":"s4t1dd"}' })
})

test('old states (10 min or no time): grey; the title from HA or "HA Menu"', () => {
  const c = cardOf(cache({}, { at: null }), 1000, tEn)
  assert.equal(c.old, true)
  assert.equal(c.age, '')
  assert.ok(c.tiles.every((t) => t.tone === 'muted'))
  assert.equal(cardOf(cache(), 1000 + OLD_MS, tEn).old, true)
  const m = cache()
  m.menu.card.title = ''
  assert.equal(cardOf(m, 1000, tEn).title, 'HA Menu')
})

test('the build check: another build in the cache shows "Restart the watch"', () => {
  assert.equal(cardOf(cache({}, { build: APP_BUILD - 1 }), 1000, tEn).restart, true)
  assert.equal(cardOf(cache({}, { build: null }), 1000, tEn).restart, true)
  assert.equal(cardOf(cache({}, { build: 5 }), 1000, tEn, 5).restart, false)
})

test('the demo line: phone.demo of the cache', () => {
  const m = cache()
  m.menu.phone.demo = true
  assert.equal(cardOf(m, 1000, tEn).demo, true)
})

test('a CALL answer in the cache changes the tile', () => {
  const m = cache()
  m.menu = applyRecord(m.menu, 'm2x1bb', { state: '', raw: 'unlocked', color: 'bad', mark: 'lock-open', icon: 'door', on: false, confirm: '' })
  const t = cardOf(m, 1000, tEn).tiles[1]
  assert.equal(t.sub, 'unlocked')
  assert.equal(t.bad, true)
})

test('the card does not load the full MDI_GLYPHS table', () => {
  const here = path.dirname(fileURLToPath(import.meta.url))
  for (const f of ['card-model.js', 'list-model.js', 'assets.js', 'texts.js', 'ctx.js']) {
    const text = readFileSync(path.join(here, '..', 'app', 'shared', f), 'utf8')
    assert.ok(!/mdi-glyphs\.js'/.test(text), f)
  }
})

test('card.select: the tile of the SELECT key, at all levels; empty or missing: null (DESIGN.md 8.7)', () => {
  const m = cache()
  assert.equal(cardOf(m, 1000, tEn).select.id, 'k3f9aa')
  assert.equal(cardOf(m, 1000, tEn).select.act, 'screen')
  m.menu.card.select = 'm2x1bb'
  const c = cardOf(m, 1000, tEn)
  assert.equal(c.select.act, 'call')
  assert.equal(c.select.id, 'm2x1bb')
  m.menu.card.select = 'a1z9ii'
  assert.equal(cardOf(m, 1000, tEn).select.id, 'a1z9ii', 'a child of a group, not a tile')
  m.menu.card.select = 'gone00'
  assert.equal(cardOf(m, 1000, tEn).select, null)
  m.menu.card.select = ''
  assert.equal(cardOf(m, 1000, tEn).select, null)
  delete m.menu.card.select
  assert.equal(cardOf(m, 1000, tEn).select, null)
})
