// shared/card-action.js: the action screen of a card tile (DESIGN.md 8.7).
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  createCardAction,
  findItem,
  CARD_TAPS,
  CARD_TAPS_CONFIRM,
  CARD_DONE_MS,
  CARD_ERROR_MS,
  RETRY_MS,
  CARD_PHASES
} from '../app/shared/card-action.js'
import { CONFIRM_MS, CONFIRM_GAP_MS, EXIT_MS } from '../app/shared/row-actions.js'
import { CALL_TIMEOUT_MS } from '../app/shared/messages.js'
import { fakeTimers, deferred, flush } from './fake_clock.mjs'
import { tEn, tSk } from './po.mjs'
import * as fx from './fixtures/answers.mjs'

function setup(opts = {}) {
  const timers = fakeTimers()
  const exits = []
  const sent = []
  let n = 0
  const buzz = []
  const a = createCardAction(
    Object.assign(
      {
        timers,
        t: tEn,
        confirm: '',
        newRequestId: () => 'card-' + ++n,
        send: (params) => {
          const d = deferred()
          sent.push({ params, d })
          return d.promise
        },
        buzz: (k) => buzz.push(k),
        onChange: () => {},
        onExit: (why) => exits.push(why)
      },
      opts
    )
  )
  return { timers, a, exits, sent, buzz }
}

test('the card needs one tap more than the app: 2 taps, 3 with a confirm', () => {
  assert.equal(CARD_TAPS, 2)
  assert.equal(CARD_TAPS_CONFIRM, 3)
})

test('no confirm: the tile tap and 1 tap on the screen send, with no confirmed', () => {
  const s = setup()
  s.a.start()
  assert.equal(s.a.view().text, 'Tap 1x more')
  s.a.tap()
  assert.equal(s.sent.length, 0, 'a tap under 0.6 s after the tile tap is ignored')
  s.timers.advance(CONFIRM_GAP_MS)
  s.a.tap()
  assert.deepEqual(s.sent[0].params, { request_id: 'card-1' })
  assert.equal(s.a.view().phase, CARD_PHASES.sending)
})

test('confirm: 2 taps left, the third sends confirmed: true (Slovak text)', () => {
  const s = setup({ confirm: 'Unlock?', t: tSk })
  s.a.start()
  assert.equal(s.a.view().text, 'Ťukni ešte 2x')
  assert.equal(s.a.view().confirm, 'Unlock?')
  s.timers.advance(CONFIRM_GAP_MS)
  s.a.tap()
  s.timers.advance(CONFIRM_GAP_MS)
  s.a.tap()
  assert.deepEqual(s.sent[0].params, { request_id: 'card-1', confirmed: true })
})

test('the end of the 3 s exits with no call', () => {
  const s = setup()
  s.a.start()
  s.timers.advance(CONFIRM_MS)
  assert.deepEqual(s.exits, ['cancel'])
})

test('the answer: done for 1.5 s with a buzz, then exit; pending shows "sent"', async () => {
  const s = setup()
  s.a.start()
  s.timers.advance(CONFIRM_GAP_MS)
  s.a.tap()
  s.sent[0].d.resolve({ ok: true, pending: true, item: { on: false } })
  await flush()
  assert.equal(s.a.view().phase, 'done')
  assert.equal(s.a.view().text, 'sent')
  assert.deepEqual(s.buzz, ['ok'])
  s.timers.advance(CARD_DONE_MS)
  assert.deepEqual(s.exits, ['done'])
})

test('an item with exit: after a good result, exit home after EXIT_MS', async () => {
  const s = setup({ exit: true })
  s.a.start()
  s.timers.advance(CONFIRM_GAP_MS)
  s.a.tap()
  s.sent[0].d.resolve({ ok: true, item: {} })
  await flush()
  s.timers.advance(EXIT_MS)
  assert.deepEqual(s.exits, ['home'])
})

test('428 on the card: the confirm state, one more tap, confirmed: true', async () => {
  const s = setup()
  s.a.start()
  s.timers.advance(CONFIRM_GAP_MS)
  s.a.tap()
  s.sent[0].d.reject({ code: 'CONFIRM', confirm: 'Unlock?' })
  await flush()
  const v = s.a.view()
  assert.equal(v.phase, 'confirm')
  assert.equal(v.left, 1)
  assert.equal(v.confirm, 'Unlock?')
  s.timers.advance(CONFIRM_GAP_MS)
  s.a.tap()
  assert.equal(s.sent[1].params.confirmed, true)
})

test('428 with no text: the confirm text of the record, else "<name>?"', async () => {
  for (const [confirm, want] of [['', 'Front door?'], ['Unlock?', 'Unlock?']]) {
    const s = setup({ confirm: confirm, name: 'Front door' })
    s.a.start()
    for (let i = 0; i < (confirm ? 2 : 1); i++) {
      s.timers.advance(CONFIRM_GAP_MS)
      s.a.tap()
    }
    s.sent[0].d.reject({ code: 'CONFIRM' })
    await flush()
    const v = s.a.view()
    assert.equal(v.phase, 'confirm')
    assert.equal(v.left, 1)
    assert.equal(v.confirm, want)
  }
})

test('an error shows for 3 s, then exit; ACTION_FAILED has no Retry', async () => {
  const s = setup()
  s.a.start()
  s.timers.advance(CONFIRM_GAP_MS)
  s.a.tap()
  s.sent[0].d.reject({ code: 'ACTION_FAILED' })
  await flush()
  assert.equal(s.a.view().text, 'Action failed')
  assert.equal(s.a.view().retry, false)
  assert.equal(s.a.retry(), false)
  s.timers.advance(CARD_ERROR_MS)
  assert.deepEqual(s.exits, ['error'])
})

test('no answer in 8 s: "No answer" with Retry for 5 s; Retry sends the same request_id', async () => {
  const s = setup()
  s.a.start()
  s.timers.advance(CONFIRM_GAP_MS)
  s.a.tap()
  s.timers.advance(CALL_TIMEOUT_MS)
  const v = s.a.view()
  assert.equal(v.text, 'No answer')
  assert.equal(v.retry, true)
  s.timers.advance(RETRY_MS - 1)
  assert.deepEqual(s.exits, [])
  assert.equal(s.a.retry(), true)
  assert.equal(s.sent[1].params.request_id, 'card-1')
  // a late answer of the first call changes nothing
  s.sent[0].d.resolve({ ok: true, item: {} })
  await flush()
  assert.equal(s.a.view().phase, 'sending')
  s.sent[1].d.resolve({ ok: true, item: {} })
  await flush()
  assert.equal(s.a.view().phase, 'done')
})

test('Retry also for NETWORK, BUSY and the zml codes', async () => {
  for (const err of [{ code: 'NETWORK' }, { code: 'BUSY' }, { code: 2 }]) {
    const s = setup()
    s.a.start()
    s.timers.advance(CONFIRM_GAP_MS)
    s.a.tap()
    s.sent[0].d.reject(err)
    await flush()
    assert.equal(s.a.view().retry, true, String(err.code))
    s.timers.advance(RETRY_MS)
    assert.deepEqual(s.exits, ['error'])
  }
})

test('taps while sending do nothing; after destroy no exit', async () => {
  const s = setup()
  s.a.start()
  s.timers.advance(CONFIRM_GAP_MS)
  s.a.tap()
  s.timers.advance(CONFIRM_GAP_MS)
  s.a.tap()
  assert.equal(s.sent.length, 1)
  s.a.destroy()
  s.sent[0].d.resolve({ ok: true })
  await flush()
  s.timers.advance(10000)
  assert.deepEqual(s.exits, [])
})

test('a send that throws at once is an error, not a crash', async () => {
  const s = setup({
    send: () => {
      throw new Error('x')
    }
  })
  s.a.start()
  s.timers.advance(CONFIRM_GAP_MS)
  s.a.tap()
  await flush()
  assert.equal(s.a.view().phase, 'error')
  assert.equal(s.a.view().text, 'Error')
})

test('findItem finds an item by id, also in a group', () => {
  assert.equal(findItem(fx.menu(), 'a1z9ii').name, 'Ceiling')
  assert.equal(findItem(fx.menu(), 'nope00'), null)
})
