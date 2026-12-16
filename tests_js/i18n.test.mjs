// The panel texts (DESIGN.md 11.1): each key that the code uses is in
// i18n/en.json and i18n/sk.json, both files have the same keys, and the panel
// files have no typographic characters (the repository rule).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TYPES, COLORS, MARKS, BUTTONS } from '../custom_components/ha_menu/frontend/model.js'

const FRONT = join(dirname(fileURLToPath(import.meta.url)), '..', 'custom_components', 'ha_menu', 'frontend')
const en = JSON.parse(readFileSync(join(FRONT, 'i18n', 'en.json'), 'utf8'))
const sk = JSON.parse(readFileSync(join(FRONT, 'i18n', 'sk.json'), 'utf8'))

function jsFiles(dir) {
  const out = []
  for (const n of readdirSync(dir)) {
    const p = join(dir, n)
    if (statSync(p).isDirectory()) out.push(...jsFiles(p))
    else if (n.endsWith('.js')) out.push(p)
  }
  return out
}

// Keys made at run time from a prefix and a value.
const DYNAMIC = [
  ...TYPES.map((x) => 'type.' + x),
  ...COLORS.map((x) => 'color.' + x),
  ...MARKS.map((x) => 'mark.' + x),
  ...BUTTONS.map((x) => 'cover.' + x),
  ...['music', 'find_phone', 'countdown', 'alarm', 'calendar', 'todo'].map((x) => 'app.' + x),
  ...['menu', 'card', 'watches', 'settings'].map((x) => 'tab.' + x),
  ...['hold_s', 'toggle_wait_s', 'template_limit_s'].flatMap((x) => ['opt.' + x, 'opt.' + x + '.help']),
  ...['user', 'watch', 'app', 'menu', 'last', 'error'].map((x) => 'watches.col.' + x),
  'mode.hvac_mode', 'mode.preset_mode', 'mode.fan_mode',
  'state.default.group', 'state.default.level',
  ...['on', 'off', 'unavailable', 'unknown', 'locked', 'unlocked', 'locking', 'unlocking', 'open', 'closed', 'opening', 'closing', 'jammed'].map((x) => 'w.state.' + x),
  'age.now', 'age.min', 'age.hour', 'age.day',
]

test('every key of the code is in en.json and sk.json', () => {
  const used = new Set(DYNAMIC)
  for (const f of jsFiles(FRONT)) {
    const src = readFileSync(f, 'utf8')
    for (const m of src.matchAll(/\bt\('([a-zA-Z0-9_.-]+)'[,)]/g)) used.add(m[1])
  }
  const missingEn = [...used].filter((k) => !(k in en))
  const missingSk = [...used].filter((k) => !(k in sk))
  assert.deepEqual(missingEn, [])
  assert.deepEqual(missingSk, [])
})

test('en.json and sk.json have the same keys and the same variables', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(sk).sort())
  for (const k of Object.keys(en)) {
    const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    assert.deepEqual(vars(sk[k]), vars(en[k]), k)
  }
})

test('the watch texts are the texts of DESIGN.md 8.9', () => {
  assert.equal(en['w.tap'], 'tap')
  assert.equal(sk['w.tap'], 'ťukni')
  assert.equal(sk['w.groupCountOn'], '{on} z {all} zapnuté')
  assert.equal(sk['w.more'], 'Ďalšie')
  assert.equal(en['w.templateError'], 'template error')
})

test('the panel has no GarminHomeAssistant import (DESIGN.md 10)', () => {
  const files = jsFiles(FRONT).concat([join(FRONT, 'i18n', 'en.json'), join(FRONT, 'i18n', 'sk.json')])
  for (const f of files) assert.doesNotMatch(readFileSync(f, 'utf8'), /garmin/i, f)
})

test('no typographic characters in the panel files', () => {
  const bad = /[–—‘’“”…→  •]/
  const files = jsFiles(FRONT).concat([join(FRONT, 'i18n', 'en.json'), join(FRONT, 'i18n', 'sk.json')])
  for (const f of files) {
    const src = readFileSync(f, 'utf8')
    const m = src.match(bad)
    assert.equal(m, null, f + ': ' + (m && JSON.stringify(m[0])))
  }
})
