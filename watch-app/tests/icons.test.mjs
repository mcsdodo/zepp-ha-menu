import { test } from 'node:test'
import assert from 'node:assert/strict'

import { glyphOf, withGlyph, itemWithGlyphs, recordsWithGlyphs, chipsWithGlyphs } from '../app/shared/icons.js'
import { MDI_GLYPHS } from '../app/shared/mdi-glyphs.js'
import * as fx from './fixtures/answers.mjs'

test('glyphOf: the code point of a font name, else null', () => {
  assert.equal(glyphOf('garage'), MDI_GLYPHS.garage)
  assert.equal(glyphOf('no-such-icon'), null)
  assert.equal(glyphOf('constructor'), null, 'no prototype keys')
  assert.equal(glyphOf(null), null)
})

test('withGlyph adds glyph, and removes an old glyph for a name not in the font', () => {
  assert.deepEqual(withGlyph({ icon: 'door' }), { icon: 'door', glyph: MDI_GLYPHS.door })
  assert.deepEqual(withGlyph({ icon: 'nope', glyph: 5 }), { icon: 'nope' })
  const r = { icon: 'door' }
  withGlyph(r)
  assert.deepEqual(r, { icon: 'door' }, 'the input is not changed')
})

test('itemWithGlyphs goes into the children; a visible: false record gets a glyph too', () => {
  const m = fx.menu()
  const items = m.items.map(itemWithGlyphs)
  const group = items.find((i) => i.type === 'group')
  assert.equal(group.glyph, MDI_GLYPHS['home-lightbulb'])
  assert.equal(group.items[1].glyph, MDI_GLYPHS['window-shutter'])
  assert.equal(group.items[1].visible, false)
})

test('records and chips with glyph', () => {
  const s = fx.states()
  assert.equal(recordsWithGlyphs(s.records).k3f9aa.glyph, MDI_GLYPHS.garage)
  assert.equal(chipsWithGlyphs(s.chips)[0].glyph, MDI_GLYPHS['lightbulb-group'])
  assert.deepEqual(chipsWithGlyphs(undefined), [])
  assert.deepEqual(recordsWithGlyphs(null), {})
})

test('each icon of the DESIGN.md examples and of the demo is in the font', async () => {
  const { createDemo } = await import('../app/shared/demo.js')
  const names = new Set()
  const walk = (items) => items.forEach((i) => { names.add(i.icon); if (i.items) walk(i.items) })
  walk(fx.menu().items)
  walk(createDemo().menu().items)
  fx.menu().chips.forEach((c) => names.add(c.icon))
  createDemo().menu().chips.forEach((c) => names.add(c.icon))
  names.add('garage-open')
  for (const n of names) assert.equal(typeof MDI_GLYPHS[n], 'number', n)
})
