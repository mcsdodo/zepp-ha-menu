// The connection state and the head of a list screen (shared/link.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  initialLink,
  classify,
  afterError,
  afterGood,
  afterMenuNoStates,
  afterBle,
  showAge,
  stripVisible,
  headOf,
  AGE_SHOW_MS,
  BLINK_MS,
  BLINK_STEP_MS,
  BLE_ERROR
} from '../app/shared/link.js'
import { ageText, itemsWord, testOkText, stripText, TEXTS } from '../app/shared/texts.js'

const NOW = 1_000_000_000
const UI = { hasMenu: true, loading: false, slow: false, blinkAt: null, pageError: '' }

test('classify: zml codes and Bluetooth give the phone strip', () => {
  for (const code of [1, 2, 3]) assert.equal(classify({ code }, true).strip, 'phone')
  assert.equal(classify(BLE_ERROR, true).strip, 'phone')
})

test('classify: a zml request timeout is the phone only with no Bluetooth', () => {
  assert.deepEqual(classify({ code: 4 }, false), { strip: 'phone', note: null })
  const c = classify({ code: 4 }, true)
  assert.equal(c.strip, null)
  assert.equal(c.note.code, 'TIMEOUT')
})

test('classify: the Side Service codes', () => {
  assert.equal(classify({ code: 'NETWORK' }, true).strip, 'ha')
  assert.equal(classify({ code: 'TIMEOUT' }, true).strip, 'ha')
  assert.equal(classify({ code: 'AUTH', status: 401 }, true).strip, 'token')
  assert.equal(classify({ code: 'NO_ADDRESS' }, true).strip, 'noaddr')
  const http = classify({ code: 'HTTP', status: 500, message: 'HTTP' }, true)
  assert.equal(http.strip, null)
  assert.deepEqual(http.note, { code: 'HTTP', message: 'HTTP', status: 500 })
  assert.equal(classify({ code: 'BAD_MENU' }, true).note.code, 'BAD_MENU')
})

test('classify: with no known code, connectStatus() decides', () => {
  for (const err of [undefined, null, 'error happened', {}, { code: 99 }, { message: 'x' }]) {
    assert.equal(classify(err, false).strip, 'phone', String(err))
    const c = classify(err, true)
    assert.equal(c.strip, null)
    assert.equal(c.note.code, 'INTERNAL')
  }
})

test('afterError: a strip clears the note, a note clears the strip', () => {
  let l = initialLink(null)
  l = afterError(l, { code: 'HTTP', status: 500 }, true)
  assert.equal(l.strip, null)
  assert.equal(l.note.status, 500)
  l = afterError(l, { code: 'NETWORK' }, true)
  assert.equal(l.strip, 'ha')
  assert.equal(l.note, null)
  l = afterError(l, { code: 'HTTP', status: 404 }, true)
  assert.equal(l.strip, null, 'HA answered, so the strip goes')
})

test('initialLink from a cache, and afterGood', () => {
  const l = initialLink({ menu: {}, at: NOW - 5000 })
  assert.deepEqual(l, { at: NOW - 5000, fromCache: true, menuLoaded: false, strip: null, note: null })
  assert.deepEqual(initialLink(null), { at: null, fromCache: false, menuLoaded: false, strip: null, note: null })
  const g = afterGood(Object.assign({}, l, { strip: 'ha' }), NOW, true)
  assert.deepEqual(g, { at: NOW, fromCache: false, menuLoaded: true, strip: null, note: null })
  assert.equal(afterGood(initialLink(null), NOW, false).menuLoaded, false, 'STATES does not load the menu')
})

test('afterMenuNoStates keeps the age of the old states and can set a strip', () => {
  const l = initialLink({ menu: {}, at: NOW - 600000 })
  const m = afterMenuNoStates(l, { code: 'AUTH', status: 401 }, true)
  assert.equal(m.menuLoaded, true)
  assert.equal(m.at, NOW - 600000)
  assert.equal(m.fromCache, true)
  assert.equal(m.strip, 'token', 'the menu GET needs no token, the template does')
})

test('afterBle: lost sets the phone strip, back clears only the phone strip', () => {
  const l = afterBle(initialLink(null), false)
  assert.equal(l.strip, 'phone')
  assert.equal(afterBle(l, true).strip, null)
  const ha = Object.assign(initialLink(null), { strip: 'ha' })
  assert.equal(afterBle(ha, true).strip, 'ha')
})

test('showAge: always for cached states, else from 1 min', () => {
  assert.equal(showAge(initialLink(null), NOW), false, 'no states, no age')
  assert.equal(showAge({ at: NOW - 1000, fromCache: true }, NOW), true, 'never a cached state without its age')
  assert.equal(showAge({ at: NOW - 1000, fromCache: false }, NOW), false, 'the age goes away after a refresh')
  assert.equal(showAge({ at: NOW - AGE_SHOW_MS, fromCache: false }, NOW), true)
  assert.equal(showAge({ at: NOW + 50000, fromCache: true }, NOW), true, 'a clock that moved back')
})

test('ageText', () => {
  assert.equal(ageText(0), 'pred chvíľou')
  assert.equal(ageText(-5000), 'pred chvíľou')
  assert.equal(ageText(59999), 'pred chvíľou')
  assert.equal(ageText(60000), 'pred 1 min')
  assert.equal(ageText(12 * 60000 + 30000), 'pred 12 min')
  assert.equal(ageText(60 * 60000), 'pred 1 h')
  assert.equal(ageText(25 * 3600000), 'pred 1 d')
})

test('itemsWord and the Test text', () => {
  assert.equal(itemsWord(1), 'položka')
  assert.equal(itemsWord(3), 'položky')
  assert.equal(itemsWord(5), 'položiek')
  assert.equal(itemsWord(0), 'položiek')
  assert.equal(testOkText(5), 'OK, 5 položiek')
})

test('strip texts', () => {
  assert.equal(stripText('phone'), 'Telefón nedostupný')
  assert.equal(stripText('ha'), 'HA nedostupný')
  assert.equal(stripText('token'), 'Zlý token')
  assert.equal(stripText('noaddr'), TEXTS.noAddress)
  assert.equal(stripText(null), '')
})

test('head: first start, the spinner, then the reason', () => {
  const l = initialLink(null)
  let h = headOf(l, Object.assign({}, UI, { hasMenu: false, loading: true }), NOW)
  assert.equal(h.spinner, true)
  assert.equal(h.strip, '')
  h = headOf(l, Object.assign({}, UI, { hasMenu: false, loading: true, slow: true }), NOW)
  assert.equal(h.spinner, false)
  assert.equal(h.strip, 'Bez odpovede')
  h = headOf(afterBle(l, false), Object.assign({}, UI, { hasMenu: false }), NOW)
  assert.equal(h.strip, 'Telefón nedostupný')
  assert.equal(h.spinner, false)
  h = headOf(afterError(l, { code: 'HTTP', status: 404 }, true), Object.assign({}, UI, { hasMenu: false }), NOW)
  assert.equal(h.strip, 'Chyba: HTTP 404', 'an error shows at once, not after 10 s')
  h = headOf(afterError(l, { code: 'HTTP', status: 404 }, true), Object.assign({}, UI, { hasMenu: false, loading: true }), NOW)
  assert.equal(h.spinner, true, 'a new try shows the spinner with the old reason')
})

test('head: cached screen with the age, loading, then fresh', () => {
  const l = initialLink({ at: NOW - 12 * 60000 })
  let h = headOf(l, UI, NOW)
  assert.equal(h.note, 'pred 12 min')
  assert.equal(h.noteRed, false)
  assert.equal(h.dim, false)
  h = headOf(l, Object.assign({}, UI, { loading: true }), NOW)
  assert.equal(h.note, 'pred 12 min - Načítavam...')
  h = headOf(l, Object.assign({}, UI, { loading: true, slow: true }), NOW)
  assert.equal(h.note, 'pred 12 min - Bez odpovede')
  assert.equal(h.noteRed, true)
  h = headOf(afterGood(l, NOW, true), UI, NOW + 1000)
  assert.equal(h.note, '')
})

test('head: a strip dims the rows and keeps the age', () => {
  const l = afterError(initialLink({ at: NOW - 12 * 60000 }), { code: 'NETWORK' }, true)
  const h = headOf(l, UI, NOW)
  assert.equal(h.strip, 'HA nedostupný')
  assert.equal(h.dim, true)
  assert.equal(h.note, 'pred 12 min')
})

test('head: a read error that is not a strip shows in red with the age', () => {
  const l = afterError(initialLink({ at: NOW - 2 * 60000 }), { code: 'HTTP', status: 500 }, true)
  const h = headOf(l, UI, NOW)
  assert.equal(h.note, 'pred 2 min - Chyba: HTTP 500')
  assert.equal(h.noteRed, true)
  assert.equal(h.dim, false)
})

test('head: a page error comes first', () => {
  const h = headOf(initialLink(null), Object.assign({}, UI, { pageError: 'Chyba: x' }), NOW)
  assert.equal(h.note, 'Chyba: x')
  assert.equal(h.noteRed, true)
})

test('blink: the strip goes off and on, then stays on', () => {
  const at = NOW
  assert.equal(stripVisible(at, at), false)
  assert.equal(stripVisible(at, at + BLINK_STEP_MS), true)
  assert.equal(stripVisible(at, at + 2 * BLINK_STEP_MS), false)
  assert.equal(stripVisible(at, at + BLINK_MS), true)
  assert.equal(stripVisible(null, at), true)
  const l = afterBle(initialLink({ at: NOW - 1 }), false)
  const h = headOf(l, Object.assign({}, UI, { blinkAt: at }), at + 10)
  assert.equal(h.stripOn, false)
  assert.equal(h.animating, true)
  assert.equal(headOf(l, Object.assign({}, UI, { blinkAt: at }), at + BLINK_MS).animating, false)
})

test('afterCall keeps the time of the other states, or sets one', async () => {
  const { afterCall } = await import('../app/shared/link.js')
  const l = initialLink({ at: NOW - 600000 })
  assert.equal(afterCall(l, NOW), l, 'a CALL result does not make the cached states look new')
  assert.equal(showAge(afterCall(l, NOW), NOW), true)
  const none = initialLink(null)
  assert.equal(afterCall(none, NOW).at, NOW, 'a state never shows without a time')
  assert.equal(showAge(afterCall(none, NOW), NOW + AGE_SHOW_MS), true)
})

test('afterCallError: a bad token, no address, no route or no Bluetooth is a strip, a slow call is not', async () => {
  const { afterCallError, callErrorStrip } = await import('../app/shared/link.js')
  const l = initialLink({ at: NOW })
  assert.equal(afterCallError(l, { code: 'AUTH', status: 401 }).strip, 'token')
  assert.equal(afterCallError(l, { code: 'NO_ADDRESS' }).strip, 'noaddr')
  // SPEC.md: "Phone has no route to HA: a red strip HA nedostupný".
  assert.equal(afterCallError(l, { code: 'NETWORK' }).strip, 'ha')
  // zml shake timeout, Bluetooth closed, app closed: "Telefón nedostupný".
  for (const code of [1, 2, 3]) assert.equal(afterCallError(l, { code }).strip, 'phone', String(code))
  for (const code of ['AUTH', 'NO_ADDRESS', 'NETWORK', 1, 2, 3]) assert.ok(callErrorStrip({ code }), String(code))
  // A TIMEOUT stays a row error: a slow script must not block all rows.
  for (const code of ['TIMEOUT', 'HTTP', 'BAD_ITEM', 4, undefined]) {
    assert.equal(afterCallError(l, { code }), l, String(code))
    assert.equal(callErrorStrip({ code }), null, String(code))
  }
  assert.equal(callErrorStrip(null), null)
})

test('STALE_MENU: no strip; the next read is MENU (menuLoaded false)', async () => {
  const { afterCallError, isStale } = await import('../app/shared/link.js')
  const loaded = afterGood(initialLink({ at: NOW }), NOW, true)
  assert.equal(loaded.menuLoaded, true)
  const stale = { code: 'STALE_MENU', message: 'x' }
  assert.equal(isStale(stale), true)
  assert.equal(isStale({ code: 'HTTP' }), false)
  assert.equal(isStale(null), false)
  const c = afterCallError(loaded, stale)
  assert.equal(c.menuLoaded, false)
  assert.equal(c.strip, null)
  const r = afterError(Object.assign({}, loaded, { note: { code: 'HTTP', status: 500 } }), stale, true)
  assert.equal(r.menuLoaded, false)
  assert.equal(r.strip, null)
  assert.equal(r.note, null)
  assert.equal(r.at, NOW, 'the states keep their age')
})
