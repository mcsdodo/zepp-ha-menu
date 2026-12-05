// shared/cache.js: cache version 2 (DESIGN.md 8.7, "Cache v2"), the demo
// switch and Reset cache.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  encodeCache,
  decodeCache,
  loadCache,
  saveCache,
  clearCache,
  switchOf,
  demoOf,
  CACHE_KEY,
  CACHE_VERSION
} from '../app/shared/cache.js'
import { APP_BUILD } from '../app/shared/ctx.js'
import * as fx from './fixtures/answers.mjs'

const menu = (phone = {}) => Object.assign(fx.menu(), { phone: Object.assign({ demo: false, haptics: false, screen_on: false, reset: '' }, phone) })

function storage() {
  const data = {}
  return { data, getItem: (k) => data[k], setItem: (k, v) => (data[k] = v), removeItem: (k) => delete data[k] }
}

test('v2: { v: 2, at, build, reset, menu } round trip', () => {
  assert.equal(CACHE_VERSION, 2)
  const raw = encodeCache(menu({ reset: 'r1' }), 123)
  const c = JSON.parse(raw)
  assert.deepEqual(Object.keys(c).sort(), ['at', 'build', 'menu', 'reset', 'v'])
  assert.equal(c.build, APP_BUILD)
  assert.equal(c.reset, 'r1')
  const d = decodeCache(raw)
  assert.equal(d.at, 123)
  assert.equal(d.build, APP_BUILD)
  assert.equal(d.reset, 'r1')
  assert.deepEqual(d.menu, menu({ reset: 'r1' }))
})

test('an old cache (v1, items with path) and a broken cache are no cache', () => {
  assert.equal(decodeCache(JSON.stringify({ v: 1, at: 1, menu: { items: [{ path: '0', type: 'tap' }] } })), null)
  assert.equal(decodeCache(JSON.stringify({ v: 2, at: 1, menu: { items: [{ path: '0', type: 'tap' }] } })), null, 'validItems needs a string id')
  assert.equal(decodeCache(JSON.stringify({ v: 2, at: 1, menu: { items: [{ id: 'a', type: 1 }] } })), null)
  assert.equal(decodeCache('{'), null)
  assert.equal(decodeCache(''), null)
  assert.equal(decodeCache(null), null)
  const d = decodeCache(JSON.stringify({ v: 2, at: 'x', menu: { items: [{ id: 'a', type: 'action' }] } }))
  assert.equal(d.at, null)
  assert.equal(d.build, null)
})

test('loadCache, saveCache, clearCache; a storage error is no cache', () => {
  const st = storage()
  assert.equal(saveCache(st, menu(), 5, 7), true)
  assert.equal(loadCache(st).build, 7)
  assert.ok(st.data[CACHE_KEY])
  assert.equal(clearCache(st), true)
  assert.equal(loadCache(st), null)
  const bad = { getItem: () => { throw new Error('x') }, setItem: () => { throw new Error('x') } }
  assert.equal(loadCache(bad), null)
  assert.equal(saveCache(bad, menu(), 1), false)
  assert.equal(saveCache(st, null, 1), false)
})

test('the demo switch: a MENU answer with another demo flag clears the cache and is drawn', () => {
  assert.deepEqual(switchOf(menu(), 'MENU', menu({ demo: true })), { clear: true, next: 'draw' })
  assert.deepEqual(switchOf(menu(), 'MENU', menu()), { clear: false, next: 'draw' })
  assert.deepEqual(switchOf(null, 'MENU', menu({ demo: true })), { clear: false, next: 'draw' })
})

test('the demo switch: a STATES answer after a switch is dropped and MENU follows', () => {
  assert.deepEqual(switchOf(menu({ demo: true }), 'STATES', { records: {}, phone: { demo: false, reset: '' } }), { clear: true, next: 'menu' })
  assert.deepEqual(switchOf(menu(), 'STATES', { records: {}, phone: { demo: false, reset: '' } }), { clear: false, next: 'apply' })
})

test('the demo switch: an error with another demo flag clears the cache (NOT_SET_UP after the demo)', () => {
  assert.deepEqual(switchOf(menu({ demo: true }), 'error', { code: 'NOT_SET_UP', demo: false }), { clear: true, next: 'error' })
  assert.deepEqual(switchOf(menu(), 'error', { code: 'NETWORK', demo: false }), { clear: false, next: 'error' })
  assert.deepEqual(switchOf(menu(), 'error', { code: 2 }), { clear: false, next: 'error' }, 'a zml error has no demo flag')
})

test('Reset cache: a new phone.reset id clears the cache', () => {
  assert.deepEqual(switchOf(menu({ reset: 'r1' }), 'STATES', { records: {}, phone: { demo: false, reset: 'r2' } }), { clear: true, next: 'menu' })
  assert.deepEqual(switchOf(menu({ reset: '' }), 'MENU', menu({ reset: 'r1' })), { clear: true, next: 'draw' })
  assert.deepEqual(switchOf(menu({ reset: 'r1' }), 'STATES', { records: {}, phone: { demo: false, reset: 'r1' } }), { clear: false, next: 'apply' })
  assert.equal(demoOf(menu({ demo: true })), true)
  assert.equal(demoOf(null), false)
})
