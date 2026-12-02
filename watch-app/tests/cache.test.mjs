// The localStorage cache (shared/cache.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { encodeCache, decodeCache, loadCache, saveCache, CACHE_KEY, CACHE_VERSION } from '../app/shared/cache.js'

const MENU = {
  title: 'Home',
  items: [
    { path: '0', name: 'Garáž', type: 'template', icon: 'garage', state: 'zatvorená', color: 'ok', lead: 'lock', action: true },
    { path: '4', name: 'Svetlá', type: 'group', icon: 'bulb', items: [{ path: '4/0', name: 'A', type: 'toggle', state: 'on', on: true }] }
  ]
}

function memStorage() {
  const data = new Map()
  return {
    data,
    getItem: (k, d) => (data.has(k) ? data.get(k) : d),
    setItem: (k, v) => data.set(k, v)
  }
}

test('round trip keeps the menu, the states and the time', () => {
  const back = decodeCache(encodeCache(MENU, 123456))
  assert.deepEqual(back, { menu: MENU, at: 123456 })
  assert.equal(typeof encodeCache(MENU, 1), 'string')
})

test('a menu with no states yet keeps at null', () => {
  assert.deepEqual(decodeCache(encodeCache(MENU, null)), { menu: MENU, at: null })
})

test('a missing, broken or old cache is no cache', () => {
  assert.equal(decodeCache(undefined), null)
  assert.equal(decodeCache(null), null)
  assert.equal(decodeCache(''), null)
  assert.equal(decodeCache('{not json'), null)
  assert.equal(decodeCache('"text"'), null)
  assert.equal(decodeCache(JSON.stringify({ v: CACHE_VERSION + 1, at: 1, menu: MENU })), null)
  assert.equal(decodeCache(JSON.stringify({ v: CACHE_VERSION, at: 1 })), null)
  assert.equal(decodeCache(JSON.stringify({ v: CACHE_VERSION, at: 1, menu: { items: 'x' } })), null)
  assert.equal(decodeCache(JSON.stringify({ v: CACHE_VERSION, at: 1, menu: { items: [{ name: 'no path' }] } })), null)
  const badChild = { items: [{ path: '4', type: 'group', items: [{ path: 3, type: 'toggle' }] }] }
  assert.equal(decodeCache(JSON.stringify({ v: CACHE_VERSION, at: 1, menu: badChild })), null)
})

test('a time that is not a number gives at null', () => {
  assert.equal(decodeCache(JSON.stringify({ v: CACHE_VERSION, at: 'x', menu: MENU })).at, null)
})

test('an object that the storage gives back parsed is accepted', () => {
  assert.deepEqual(decodeCache({ v: CACHE_VERSION, at: 5, menu: MENU }), { menu: MENU, at: 5 })
})

test('save and load through the storage, one key', () => {
  const s = memStorage()
  assert.equal(loadCache(s), null)
  assert.equal(saveCache(s, MENU, 99), true)
  assert.deepEqual([...s.data.keys()], [CACHE_KEY])
  assert.deepEqual(loadCache(s), { menu: MENU, at: 99 })
  assert.equal(saveCache(s, null, 1), false, 'no menu: nothing saved')
})

test('a storage error does not throw', () => {
  const bad = {
    getItem() {
      throw new Error('io')
    },
    setItem() {
      throw new Error('io')
    }
  }
  assert.equal(loadCache(bad), null)
  assert.equal(saveCache(bad, MENU, 1), false)
})
