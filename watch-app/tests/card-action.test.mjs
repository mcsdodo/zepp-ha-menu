import { test } from 'node:test'
import assert from 'node:assert/strict'

import { fakeTimers, flush } from './fake_clock.mjs'
import {
  createCardAction,
  CARD_TAPS,
  CARD_TAPS_CONFIRM,
  CARD_DONE_MS,
  CARD_ERROR_MS,
  findItem,
  tapMoreText
} from '../app/shared/card-action.js'
import { CONFIRM_MS, CONFIRM_GAP_MS } from '../app/shared/row-actions.js'
import { CALL_TIMEOUT_MS } from '../app/shared/messages.js'

// A send that the test answers by hand.
function manualSend() {
  const calls = []
  const send = () =>
    new Promise((resolve, reject) => {
      calls.push({ resolve, reject })
    })
  return { send, calls }
}

function make(confirm, send) {
  const timers = fakeTimers()
  const exits = []
  let changes = 0
  const a = createCardAction({
    timers,
    confirm,
    send,
    onChange: () => {
      changes += 1
    },
    onExit: (why) => exits.push(why)
  })
  return { a, timers, exits, changes: () => changes }
}

test('the card needs one tap more than the app: 2 taps, 3 with a confirm', () => {
  assert.equal(CARD_TAPS, 2)
  assert.equal(CARD_TAPS_CONFIRM, 3)
  assert.equal(tapMoreText(2), 'Ťukni ešte 2x')
  assert.equal(tapMoreText(1), 'Ťukni ešte 1x')
})

// The tile tap was tap 1: one more tap, 0.6 s or more later, sends.
function startPlain(a, timers) {
  a.start()
  timers.advance(CONFIRM_GAP_MS)
  a.tap()
}

test('no confirm: 2 taps, the tile tap and 1 on the screen', () => {
  const m = manualSend()
  const { a, timers, exits } = make('', m.send)
  a.start()
  assert.equal(a.view().phase, 'confirm')
  assert.equal(a.view().left, 1)
  assert.equal(a.view().text, 'Ťukni ešte 1x')
  assert.equal(m.calls.length, 0)
  timers.advance(CONFIRM_GAP_MS - 1)
  a.tap()
  assert.equal(m.calls.length, 0)
  timers.advance(1)
  a.tap()
  assert.equal(a.view().phase, 'sending')
  assert.equal(m.calls.length, 1)
  assert.deepEqual(exits, [])
})

test('no confirm: the end of the 3 s exits with no call', () => {
  const m = manualSend()
  const { a, timers, exits } = make('', m.send)
  a.start()
  timers.advance(CONFIRM_MS)
  assert.deepEqual(exits, ['cancel'])
  assert.equal(m.calls.length, 0)
})

test('the answer: done for 1.5 s, then exit', async () => {
  const m = manualSend()
  const { a, timers, exits } = make('', m.send)
  startPlain(a, timers)
  assert.equal(a.view().phase, 'sending')
  assert.equal(m.calls.length, 1)
  m.calls[0].resolve({ ok: true, item: { state: 'zamknuté', color: 'ok' } })
  await flush()
  assert.equal(a.view().phase, 'done')
  assert.deepEqual(a.view().item, { state: 'zamknuté', color: 'ok' })
  timers.advance(CARD_DONE_MS - 1)
  assert.deepEqual(exits, [])
  timers.advance(1)
  assert.deepEqual(exits, ['done'])
})

test('confirm: opens with 2 taps left, the third tap sends', async () => {
  const m = manualSend()
  const { a, timers } = make('Open the front door?', m.send)
  a.start()
  assert.equal(a.view().phase, 'confirm')
  assert.equal(a.view().left, 2)
  assert.equal(a.view().text, 'Ťukni ešte 2x')
  timers.advance(CONFIRM_GAP_MS)
  a.tap()
  assert.equal(a.view().left, 1)
  assert.equal(a.view().text, 'Ťukni ešte 1x')
  assert.equal(m.calls.length, 0)
  timers.advance(CONFIRM_GAP_MS)
  a.tap()
  assert.equal(a.view().phase, 'sending')
  assert.equal(m.calls.length, 1)
})

test('confirm: a tap less than 0.6 s after the one before is ignored', () => {
  const m = manualSend()
  const { a, timers } = make('Sleep the PC?', m.send)
  a.start()
  // the tile tap was at start: a fast second tap does not count
  timers.advance(CONFIRM_GAP_MS - 1)
  a.tap()
  assert.equal(a.view().left, 2)
  timers.advance(1)
  a.tap()
  assert.equal(a.view().left, 1)
  // a fast third tap does not count either
  timers.advance(100)
  a.tap()
  assert.equal(a.view().left, 1)
  assert.equal(a.view().phase, 'confirm')
  assert.equal(m.calls.length, 0)
})

test('confirm: the end of the 3 s exits with no call', () => {
  const m = manualSend()
  const { a, timers, exits } = make('Sleep the PC?', m.send)
  a.start()
  timers.advance(CONFIRM_MS - 1)
  assert.deepEqual(exits, [])
  timers.advance(1)
  assert.deepEqual(exits, ['cancel'])
  assert.equal(m.calls.length, 0)
})

test('confirm: each tap that counts starts the 3 s again', () => {
  const m = manualSend()
  const { a, timers, exits } = make('Sleep the PC?', m.send)
  a.start()
  timers.advance(2000)
  a.tap()
  timers.advance(CONFIRM_MS - 1)
  assert.deepEqual(exits, [])
  assert.equal(a.view().ringLeft, 1)
  timers.advance(1)
  assert.deepEqual(exits, ['cancel'])
})

test('an error shows for 3 s, then exit', async () => {
  const m = manualSend()
  const { a, timers, exits } = make('', m.send)
  startPlain(a, timers)
  m.calls[0].reject({ code: 'NETWORK', message: 'x' })
  await flush()
  assert.equal(a.view().phase, 'error')
  assert.equal(a.view().error, 'HA nedostupný')
  timers.advance(CARD_ERROR_MS - 1)
  assert.deepEqual(exits, [])
  timers.advance(1)
  assert.deepEqual(exits, ['error'])
})

test('an answer with ok false is an error', async () => {
  const m = manualSend()
  const { a, timers } = make('', m.send)
  startPlain(a, timers)
  m.calls[0].resolve({ ok: false })
  await flush()
  assert.equal(a.view().phase, 'error')
})

test('no answer in 8 s: "Bez odpovede", a late answer changes nothing', async () => {
  const m = manualSend()
  const { a, timers, exits } = make('', m.send)
  startPlain(a, timers)
  timers.advance(CALL_TIMEOUT_MS)
  assert.equal(a.view().phase, 'error')
  assert.equal(a.view().error, 'Bez odpovede')
  m.calls[0].resolve({ ok: true, item: null })
  await flush()
  assert.equal(a.view().phase, 'error')
  timers.advance(CARD_ERROR_MS)
  assert.deepEqual(exits, ['error'])
})

test('taps while sending or on the result do nothing', async () => {
  const m = manualSend()
  const { a, timers } = make('', m.send)
  startPlain(a, timers)
  timers.advance(1000)
  a.tap()
  assert.equal(m.calls.length, 1)
  m.calls[0].resolve({ ok: true, item: null })
  await flush()
  timers.advance(700)
  a.tap()
  assert.equal(a.view().phase, 'done')
  assert.equal(m.calls.length, 1)
})

test('after destroy: no exit, no change, no timer', async () => {
  const m = manualSend()
  const { a, timers, exits, changes } = make('', m.send)
  startPlain(a, timers)
  const before = changes()
  a.destroy()
  m.calls[0].resolve({ ok: true, item: null })
  await flush()
  timers.advance(CALL_TIMEOUT_MS + CARD_ERROR_MS)
  assert.deepEqual(exits, [])
  assert.equal(changes(), before)
  assert.equal(timers.pending(), 0)
})

test('a send that throws at once is an error, not a crash', async () => {
  const { a, timers } = make('', () => {
    throw new Error('boom')
  })
  startPlain(a, timers)
  await flush()
  assert.equal(a.view().phase, 'error')
})

test('findItem finds an item by path, also in a group', () => {
  const menu = {
    items: [
      { path: '0', name: 'a' },
      { path: '1', name: 'g', items: [{ path: '1/0', name: 'b' }] }
    ]
  }
  assert.equal(findItem(menu, '0').name, 'a')
  assert.equal(findItem(menu, '1/0').name, 'b')
  assert.equal(findItem(menu, '9'), null)
  assert.equal(findItem(null, '0'), null)
})
