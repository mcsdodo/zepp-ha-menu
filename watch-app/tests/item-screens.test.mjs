// shared/item-screens.js: level, PIN pad, cover, select, history, app.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  initLevel,
  stepLevel,
  canSendLevel,
  levelOnGrid,
  levelText,
  levelFraction,
  initPin,
  pressPin,
  movePin,
  clearPin,
  pinDots,
  pinErrorAction,
  PIN_KEYS,
  coverButtons,
  selectRows,
  historyView,
  appConstantOf
} from '../app/shared/item-screens.js'
import { tEn, tSk } from './po.mjs'
import * as fx from './fixtures/answers.mjs'

test('level: UP and DOWN by step between min and max', () => {
  let s = initLevel({ value: 60, min: 0, max: 100, step: 10, unit: '%' })
  assert.equal(levelText(s, tEn), '60 %')
  s = stepLevel(s, 1)
  assert.equal(s.value, 70)
  for (let i = 0; i < 10; i++) s = stepLevel(s, 1)
  assert.equal(s.value, 100)
  for (let i = 0; i < 20; i++) s = stepLevel(s, -1)
  assert.equal(s.value, 0)
  assert.equal(levelFraction(s), 0)
})

test('level: an off-grid max is reachable, and DOWN from it goes back to the grid', () => {
  let s = initLevel({ value: 95, min: 5, max: 100, step: 10, unit: '%' })
  s = stepLevel(s, 1)
  assert.equal(s.value, 100)
  s = stepLevel(s, 1)
  assert.equal(s.value, 100)
  s = stepLevel(s, -1)
  assert.equal(s.value, 95)
})

test('level: a known value sends with no change only when HA accepts it (on the grid or max)', () => {
  // HA gives brightness 110 of 255 as 43 % (DESIGN.md 6.6); step 10.
  let s = initLevel({ value: 43, min: 0, max: 100, step: 10, unit: '%' })
  assert.equal(levelText(s, tEn), '43 %')
  assert.equal(levelOnGrid(s), false)
  assert.equal(canSendLevel(s), false, 'HA answers 422 for 43')
  s = stepLevel(s, 1)
  assert.equal(s.value, 50)
  assert.equal(canSendLevel(s), true)
  assert.equal(canSendLevel(initLevel({ value: 40, min: 0, max: 100, step: 10 })), true, 'on the grid')
  assert.equal(canSendLevel(initLevel({ value: 100, min: 5, max: 100, step: 10 })), true, 'max, off the grid')
  assert.equal(canSendLevel(initLevel({ value: 21.5, min: 7, max: 35, step: 0.5 })), true, 'a step of 0.5')
  assert.equal(canSendLevel(initLevel({ value: 0.3, min: 0, max: 1, step: 0.1 })), true, 'a float step within 1e-6')
})

test('level: a null value shows "--", starts at min, and sends only after UP or DOWN', () => {
  let s = initLevel({ value: null, min: 7, max: 35, step: 0.5, unit: '°C' })
  assert.equal(levelText(s, tSk), '--')
  assert.equal(canSendLevel(s), false)
  assert.equal(levelFraction(s), 0)
  s = stepLevel(s, -1)
  assert.equal(s.value, 7)
  assert.equal(canSendLevel(s), true)
  s = stepLevel(s, 1)
  assert.equal(s.value, 7.5)
  assert.equal(levelText(s, tEn), '7.5 °C')
})

test('level: a step of 0.1 has no float noise; a bad level gives null', () => {
  let s = initLevel({ value: 0.2, min: 0, max: 1, step: 0.1, unit: '' })
  s = stepLevel(s, 1)
  assert.equal(s.value, 0.3)
  assert.equal(levelText(s, tEn), '0.3')
  assert.equal(initLevel({ value: 1, min: 5, max: 5, step: 1 }), null)
  assert.equal(initLevel(null), null)
  assert.equal(initLevel(fx.menu().items[4].level).value, 100)
})

test('PIN pad: 12 keys, 4 to 8 digits, delete, OK', () => {
  assert.deepEqual(PIN_KEYS, ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'])
  let s = initPin()
  for (const k of ['1', '2', '3']) s = pressPin(s, k).state
  assert.equal(pressPin(s, 'ok').submit, null, '3 digits are not enough')
  s = pressPin(s, '4').state
  assert.equal(pinDots(s), '****')
  assert.equal(pressPin(s, 'ok').submit, '1234')
  s = pressPin(s, 'del').state
  assert.equal(s.digits, '123')
  for (let i = 0; i < 10; i++) s = pressPin(s, '9').state
  assert.equal(s.digits.length, 8)
  assert.equal(clearPin(s).digits, '')
})

test('PIN pad: UP and DOWN move the ring round the keys', () => {
  let s = initPin()
  s = movePin(s, 1)
  assert.equal(s.focus, 0)
  s = movePin(s, -1)
  assert.equal(s.focus, 11)
  assert.equal(movePin(initPin(), -1).focus, 11)
})

test('PIN errors: wrong stays, locked goes back, confirm asks, others leave', () => {
  assert.equal(pinErrorAction({ code: 'PIN_WRONG', tries_left: 2 }), 'stay')
  assert.equal(pinErrorAction({ code: 'PIN_LOCKED' }), 'back')
  assert.equal(pinErrorAction({ code: 'CONFIRM' }), 'confirm')
  assert.equal(pinErrorAction({ code: 'ACTION_FAILED' }), 'leave')
})

test('cover buttons in the order open, stop, close; select rows with the check', () => {
  assert.deepEqual(coverButtons({ buttons: ['close', 'open'] }, tSk), [
    { button: 'open', label: 'Otvoriť' },
    { button: 'close', label: 'Zatvoriť' }
  ])
  assert.equal(coverButtons({}, tEn).length, 3)
  assert.deepEqual(selectRows(fx.menu().items[5]).map((r) => r.checked), [false, true, false])
})

test('history: 24 bars from min to max, null bars empty', () => {
  const v = historyView(fx.history(), tEn)
  assert.equal(v.now, '21.5 °C')
  assert.equal(v.bars[2], null)
  assert.equal(v.bars[0], 0)
  assert.equal(v.span, 'last 6 h')
  assert.equal(v.min, 'min 20.1 °C')
  assert.equal(v.max, 'max 21.5 °C')
  assert.deepEqual(historyView({ bars: [null, null] }, tEn).bars, [null, null])
})

test('app targets', () => {
  assert.equal(appConstantOf({ app: { target: 'music' } }), 'SYSTEM_APP_MUSIC')
  assert.equal(appConstantOf({ app: { target: 'find_phone' } }), 'SYSTEM_APP_FINE_PHONE')
  assert.equal(appConstantOf({ app: { target: 'nope' } }), null)
})
