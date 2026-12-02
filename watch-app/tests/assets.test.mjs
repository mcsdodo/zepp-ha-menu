import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

import { rowIconSrc, leadSrc, rightSrc, BACK_SRC, ICON_TONES, LEADS, RIGHTS } from '../app/shared/assets.js'
import { ROW_ICONS } from '../app/shared/icons.js'
import { EMOJI_LEADS } from '../app/shared/emoji.js'

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app', 'assets', 'default.r')

test('each image path of the app exists in assets/default.r (tools/make_icons.py)', () => {
  const srcs = [BACK_SRC]
  for (const icon of ROW_ICONS) for (const tone of ICON_TONES) srcs.push(rowIconSrc(icon, tone))
  for (const lead of LEADS) srcs.push(leadSrc(lead))
  for (const right of RIGHTS) srcs.push(rightSrc(right))
  for (const src of srcs) assert.ok(existsSync(path.join(ASSETS, src)), src)
})

test('image paths', () => {
  assert.equal(rowIconSrc('garage', 'ok'), 'icons/garage-ok.png')
  assert.equal(rowIconSrc('garage', 'plain'), 'icons/garage.png')
  assert.equal(rowIconSrc('garage', 'muted'), 'icons/garage.png', 'muted has no meaning: neutral icon')
  assert.equal(leadSrc(''), '')
  assert.equal(leadSrc('lock-open'), 'icons/lead-lock-open.png')
  assert.equal(rightSrc('none'), '')
  assert.equal(rightSrc('chev'), 'icons/chev.png')
})

test('each lead of emoji.js has an image', () => {
  for (const cp of Object.keys(EMOJI_LEADS)) assert.ok(LEADS.includes(EMOJI_LEADS[cp].lead))
})

test('the images are PNG files', () => {
  const sig = readFileSync(path.join(ASSETS, rowIconSrc('bulb', 'on'))).subarray(0, 8)
  assert.deepEqual([...sig], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
})
