import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { rowIcon } from '../app/shared/icons.js'
import { parseMenu } from '../app/shared/menu.js'
import { FIXTURE_MENU } from './mock_ha.mjs'

test('fixture rows get the icons of the mockups (screens.json "home" and "group")', () => {
  const menu = parseMenu(readFileSync(FIXTURE_MENU, 'utf8'))
  assert.deepEqual(
    menu.items.map((n) => rowIcon(n.raw, n.items)),
    ['garage', 'car', 'door', 'tv', 'bulb']
  )
  assert.deepEqual(
    menu.items[4].items.map((n) => rowIcon(n.raw, n.items)),
    ['bulb', 'bulb', 'bulb', 'bulb', 'bulb']
  )
})

test('rules by domain and by word', () => {
  assert.equal(rowIcon({ type: 'toggle', entity: 'switch.kettle' }), 'bulb')
  assert.equal(rowIcon({ type: 'tap', tap_action: { service: 'media_player.turn_off' } }), 'tv')
  assert.equal(rowIcon({ type: 'tap', tap_action: { service: 'script.living_tv' } }), 'tv')
  assert.equal(rowIcon({ type: 'tap', tap_action: { service: 'script.tvx' } }), 'dot', '"tv" must be a whole word')
  assert.equal(rowIcon({ type: 'tap', tap_action: { service: 'script.open_back_door' } }), 'door')
  assert.equal(rowIcon({ type: 'template', entity: 'cover.x', tap_action: { service: 'cover.stop_cover' } }), 'garage')
  assert.equal(rowIcon({ type: 'template', entity: 'sensor.temp' }), 'dot')
  assert.equal(rowIcon(null), 'dot')
  assert.equal(rowIcon({ type: 'group' }, []), 'dot')
})
