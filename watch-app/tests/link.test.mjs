// shared/link.js: strips, notes, the age, the background read rules of
// DESIGN.md 8.4 and the head of a list screen.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  initialLink,
  classify,
  afterError,
  afterBackgroundError,
  afterGood,
  afterBle,
  afterCall,
  afterCallError,
  callErrorStrip,
  isStale,
  showAge,
  headOf,
  stripVisible,
  BLE_ERROR,
  BG_FAILS_SHOWN
} from '../app/shared/link.js'
import { tEn, tSk } from './po.mjs'

const T0 = 1000000

test('classify: zml codes, Bluetooth and the Side Service codes', () => {
  assert.deepEqual(classify({ code: 2 }, true), { strip: 'phone', note: null })
  assert.deepEqual(classify(BLE_ERROR, true), { strip: 'phone', note: null })
  assert.equal(classify({ code: 4 }, true).note.code, 'TIMEOUT')
  assert.deepEqual(classify({ code: 4 }, false), { strip: 'phone', note: null })
  const strips = {
    NETWORK: 'ha',
    TIMEOUT: 'ha',
    AUTH: 'token',
    BAD_TOKEN: 'token',
    NOT_SET_UP: 'setup',
    BAD_ADDRESS: 'address',
    NOT_ALLOWED: 'allowed',
    NO_INTEGRATION: 'integration',
    UPDATE_APP: 'app',
    UPDATE_INTEGRATION: 'update'
  }
  for (const [code, strip] of Object.entries(strips)) assert.equal(classify({ code }, true).strip, strip, code)
  assert.deepEqual(classify({ code: 'HTTP', status: 500, message: 'x' }, true), { strip: null, note: { code: 'HTTP', message: 'x', status: 500 } })
  assert.deepEqual(classify(new Error('boom'), false), { strip: 'phone', note: null })
  assert.equal(classify(new Error('boom'), true).note.code, 'INTERNAL')
})

test('afterError: a strip clears the note; STALE_MENU clears menuLoaded', () => {
  let l = afterError(initialLink(null), { code: 'HTTP', status: 500 }, true)
  assert.equal(l.note.status, 500)
  l = afterError(l, { code: 'AUTH' }, true)
  assert.equal(l.strip, 'token')
  assert.equal(l.note, null)
  l = afterError(Object.assign(l, { menuLoaded: true }), { code: 'STALE_MENU' }, true)
  assert.equal(l.menuLoaded, false)
  assert.equal(l.strip, null)
  assert.equal(isStale({ code: 'STALE_MENU' }), true)
})

test('background read: the error shows only after 2 failures in a row; a good answer ends the count', () => {
  assert.equal(BG_FAILS_SHOWN, 2)
  let l = afterGood(initialLink(null), T0, true)
  l = afterBackgroundError(l, { code: 'NETWORK' }, true, false)
  assert.equal(l.strip, null)
  assert.equal(l.bgFails, 1)
  l = afterGood(l, T0 + 1, false)
  assert.equal(l.bgFails, 0)
  l = afterBackgroundError(l, { code: 'NETWORK' }, true, false)
  l = afterBackgroundError(l, { code: 'HTTP', status: 500 }, true, false)
  assert.equal(l.note.status, 500)
  assert.equal(l.bgFails, 2)
})

test('background read: an error that stops the refresh, and STALE_MENU, show at once', () => {
  const l = afterGood(Object.assign(initialLink(null), { menuLoaded: true }), T0, true)
  assert.equal(afterBackgroundError(l, { code: 'AUTH' }, true, true).strip, 'token')
  assert.equal(afterBackgroundError(l, { code: 'STALE_MENU' }, true, false).menuLoaded, false)
})

test('initialLink from a cache, afterGood, afterCall', () => {
  const l = initialLink({ at: 5 })
  assert.equal(l.at, 5)
  assert.equal(l.fromCache, true)
  const g = afterGood(l, T0, true)
  assert.deepEqual([g.at, g.fromCache, g.menuLoaded], [T0, false, true])
  assert.equal(afterCall(g, T0 + 5).at, T0)
  assert.equal(afterCall(initialLink(null), T0).at, T0)
})

test('afterBle: lost sets the phone strip, back clears only the phone strip', () => {
  let l = afterBle(initialLink(null), false)
  assert.equal(l.strip, 'phone')
  l = afterBle(l, true)
  assert.equal(l.strip, null)
  assert.equal(afterBle(Object.assign(initialLink(null), { strip: 'token' }), true).strip, 'token')
})

test('callErrorStrip: the setup errors, no route and no Bluetooth are strips; a slow call is a row error', () => {
  for (const code of ['AUTH', 'BAD_TOKEN', 'NOT_SET_UP', 'BAD_ADDRESS', 'NOT_ALLOWED', 'NO_INTEGRATION', 'UPDATE_APP', 'UPDATE_INTEGRATION', 'NETWORK', 1, 2, 3]) {
    assert.ok(callErrorStrip({ code }), String(code))
  }
  for (const code of ['TIMEOUT', 'BUSY', 'ACTION_FAILED', 'CONFIRM', 'PIN_WRONG', 4]) assert.equal(callErrorStrip({ code }), null, String(code))
  assert.equal(afterCallError(initialLink(null), { code: 'NOT_ALLOWED' }).strip, 'allowed')
  assert.equal(afterCallError(Object.assign(initialLink(null), { menuLoaded: true }), { code: 'STALE_MENU' }).menuLoaded, false)
})

test('showAge: always for cached states, else from 1 min', () => {
  assert.equal(showAge(initialLink({ at: T0 }), T0), true)
  const g = afterGood(initialLink(null), T0, true)
  assert.equal(showAge(g, T0 + 59000), false)
  assert.equal(showAge(g, T0 + 60000), true)
})

const UI = { hasMenu: true, loading: false, slow: false, blinkAt: null, pageError: '', demo: false }

test('head: first start, the spinner, then the reason', () => {
  const h = headOf(initialLink(null), Object.assign({}, UI, { hasMenu: false, loading: true }), T0, tEn)
  assert.equal(h.spinner, true)
  assert.equal(h.strip, '')
  const slow = headOf(initialLink(null), Object.assign({}, UI, { hasMenu: false, loading: true, slow: true }), T0, tSk)
  assert.equal(slow.strip, 'Bez odpovede')
})

test('head: NOT_SET_UP with no menu is the "Not set up" screen; with a menu it is a strip', () => {
  const l = afterError(initialLink(null), { code: 'NOT_SET_UP' }, true)
  const h = headOf(l, Object.assign({}, UI, { hasMenu: false }), T0, tEn)
  assert.equal(h.setup, true)
  assert.equal(h.strip, '')
  const c = headOf(l, UI, T0, tEn)
  assert.equal(c.setup, false)
  assert.equal(c.strip, 'Not set up')
  assert.equal(c.dim, true)
})

test('head: the cached screen with the age, loading, then a note in red', () => {
  const l = initialLink({ at: T0 })
  assert.equal(headOf(l, Object.assign({}, UI, { loading: true }), T0 + 12 * 60000, tSk).note, 'pred 12 min - Načítavam...')
  const e = afterError(l, { code: 'HTTP', status: 500 }, true)
  const h = headOf(e, UI, T0 + 12 * 60000, tEn)
  assert.equal(h.note, '12 min ago - Error: HTTP 500')
  assert.equal(h.noteRed, true)
})

test('head: the demo line', () => {
  assert.equal(headOf(initialLink(null), Object.assign({}, UI, { demo: true }), T0, tEn).demo, 'Demo: nothing is sent')
  assert.equal(headOf(initialLink(null), Object.assign({}, UI, { demo: true }), T0, tSk).demo, 'Demo: nič sa neposiela')
  assert.equal(headOf(initialLink(null), UI, T0, tEn).demo, '')
})

test('head: a page error comes first; the strip blinks', () => {
  const h = headOf(initialLink({ at: T0 }), Object.assign({}, UI, { pageError: 'Error: x' }), T0, tEn)
  assert.equal(h.note.indexOf('Error: x'), 0)
  assert.equal(stripVisible(T0, T0 + 10), false)
  assert.equal(stripVisible(T0, T0 + 160), true)
  assert.equal(stripVisible(T0, T0 + 5000), true)
})
