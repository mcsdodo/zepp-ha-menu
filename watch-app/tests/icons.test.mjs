import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { rowIcon, ROW_ICONS, DEFAULT_ICON, glyphOf, iconFromHa } from '../app/shared/icons.js'
import { MDI_GLYPHS } from '../app/shared/mdi-glyphs.js'
const G = MDI_GLYPHS
import { parseMenu } from '../app/shared/menu.js'
import { FIXTURE_MENU } from './mock_ha.mjs'

test('fixture rows get the MDI icons of the mockups (screens.json "home" and "group")', () => {
  const menu = parseMenu(readFileSync(FIXTURE_MENU, 'utf8'))
  assert.deepEqual(
    menu.items.map((n) => rowIcon(n.raw, n.items)),
    ['garage', 'car', 'door', 'television', 'lightbulb']
  )
  assert.deepEqual(
    menu.items[4].items.map((n) => rowIcon(n.raw, n.items)),
    ['lightbulb', 'lightbulb', 'lightbulb', 'lightbulb', 'lightbulb']
  )
})

test('rules by domain and by word', () => {
  assert.equal(rowIcon({ type: 'toggle', entity: 'switch.kettle' }), 'lightbulb')
  assert.equal(rowIcon({ type: 'tap', tap_action: { service: 'media_player.turn_off' } }), 'television')
  assert.equal(rowIcon({ type: 'tap', tap_action: { service: 'script.living_tv' } }), 'television')
  assert.equal(rowIcon({ type: 'tap', tap_action: { service: 'script.tvx' } }), 'circle-small', '"tv" must be a whole word')
  assert.equal(rowIcon({ type: 'tap', tap_action: { service: 'script.open_back_door' } }), 'door')
  assert.equal(rowIcon({ type: 'template', entity: 'cover.x', tap_action: { service: 'cover.stop_cover' } }), 'garage')
  assert.equal(rowIcon({ type: 'template', entity: 'sensor.temp' }), 'circle-small')
  assert.equal(rowIcon(null), 'circle-small')
  assert.equal(rowIcon({ type: 'group' }, []), 'circle-small')
})

test('the word "pc" gives desktop-tower (the PC row of menu.json)', () => {
  const pc = {
    entity: 'button.pc_sleep',
    type: 'template',
    tap_action: { service: 'button.press', data: { entity_id: 'button.pc_sleep' } }
  }
  assert.equal(rowIcon(pc), 'desktop-tower')
  assert.equal(rowIcon({ type: 'tap', tap_action: { service: 'script.pcx' } }), 'circle-small', '"pc" must be a whole word')
})

test('each icon of the rules has a glyph in the font', () => {
  for (const name of ROW_ICONS) assert.equal(typeof MDI_GLYPHS[name], 'number', name)
  assert.ok(ROW_ICONS.includes(DEFAULT_ICON))
})

test('iconFromHa: only an mdi: icon of the font', () => {
  assert.equal(iconFromHa('mdi:garage-open'), 'garage-open')
  assert.equal(iconFromHa('mdi:desktop-tower'), 'desktop-tower')
  assert.equal(iconFromHa('mdi:no-such-icon'), null)
  assert.equal(iconFromHa('hass:garage'), null)
  assert.equal(iconFromHa('garage'), null)
  assert.equal(iconFromHa(null), null)
  assert.equal(iconFromHa(undefined), null)
  assert.equal(iconFromHa('mdi:constructor'), null, 'no prototype keys')
  assert.equal(glyphOf('garage'), G.garage)
  assert.equal(glyphOf('toString'), null)
})
