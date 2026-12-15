// shared/row-actions.js: the confirm, the call, the results, the hold, and
// the rules of DESIGN.md 8.5 (428, 429, pending, unchanged, exit, PIN,
// request_id, retry). Fake clock, no @zos.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  createRowActions,
  displayRow,
  countdownOf,
  spinAngles,
  canRetry,
  CONFIRM_MS,
  CONFIRM_GAP_MS,
  NO_ANSWER_HOLD_MS,
  DONE_MS,
  EXIT_MS,
  DRAG_PX,
  DRAG_TAP_GUARD_MS,
  BLOCKED_ANSWER
} from '../app/shared/row-actions.js'
import { CALL_TIMEOUT_MS } from '../app/shared/messages.js'
import { rowFor } from '../app/shared/list-model.js'
import { fakeTimers, deferred, flush } from './fake_clock.mjs'
import { tEn, tSk } from './po.mjs'
import * as fx from './fixtures/answers.mjs'

function item(id) {
  const walk = (items) => {
    for (const it of items) {
      if (it.id === id) return it
      if (it.items) {
        const hit = walk(it.items)
        if (hit) return hit
      }
    }
    return null
  }
  return walk(fx.menu().items)
}

const row = (id, extra = {}) => Object.assign(rowFor(item(id), tEn), extra)
const DOOR = 'm2x1bb' // toggle, on, confirm "Unlock?", exit
const NIGHT = 'q8w2cc' // action, confirm "Goodnight?"
const CEIL = 'a1z9ii' // toggle, on, no confirm
const ALARM = 'a9l1gg' // action with a PIN

function setup(extra = {}) {
  const timers = fakeTimers()
  const log = []
  const sent = []
  const results = []
  let n = 0
  const actions = createRowActions(
    Object.assign(
      {
        timers,
        newRequestId: () => 'req-' + ++n,
        send: (id, params) => {
          const d = deferred()
          sent.push({ id, params, d })
          return d.promise
        },
        onChange: (id) => log.push('change ' + id),
        onResult: (id, it) => results.push({ id, it }),
        onNoAnswer: (id) => log.push('noanswer ' + id),
        onPending: (id) => log.push('pending ' + id),
        onExit: (id) => log.push('exit ' + id),
        buzz: (k) => log.push('buzz ' + k)
      },
      extra
    )
  )
  return { timers, log, sent, results, actions }
}

test('a row with no confirm sends at once with a new request_id and the on it shows', async () => {
  const s = setup()
  assert.equal(s.actions.tap(row(CEIL), 'touch'), 'sent')
  assert.equal(s.sent.length, 1)
  assert.equal(s.sent[0].id, CEIL)
  assert.deepEqual(s.sent[0].params, { request_id: 'req-1', on: true })
  assert.deepEqual(s.actions.view(CEIL), { phase: 'sending', wantOn: false, requestId: 'req-1' })
  assert.ok(!s.log.includes('buzz tap'), 'no buzz for a tap')
})

test('a confirm row: the first tap arms, the second (0.6 s later) sends confirmed: true', () => {
  const s = setup()
  assert.equal(s.actions.tap(row(NIGHT), 'touch'), 'armed')
  assert.equal(s.sent.length, 0)
  assert.equal(s.actions.view(NIGHT).phase, 'confirm')
  assert.equal(s.actions.view(NIGHT).text, 'Goodnight?')
  s.timers.advance(CONFIRM_GAP_MS - 1)
  assert.equal(s.actions.tap(row(NIGHT), 'touch'), 'early')
  s.timers.advance(1)
  assert.equal(s.actions.tap(row(NIGHT), 'touch'), 'sent')
  assert.deepEqual(s.sent[0].params, { request_id: 'req-1', confirmed: true })
})

test('the confirm ends after 3 s, on a tap of another row, and on a scroll', () => {
  const s = setup()
  s.actions.tap(row(NIGHT), 'key')
  s.timers.advance(CONFIRM_MS)
  assert.equal(s.actions.view(NIGHT), null)
  s.actions.tap(row(NIGHT), 'key')
  s.timers.advance(700)
  s.actions.tap(row(CEIL), 'key')
  assert.equal(s.actions.view(NIGHT), null)
  s.timers.advance(5000)
  s.actions.tap(row(NIGHT), 'key')
  s.actions.onScroll(DRAG_PX + 1)
  assert.equal(s.actions.view(NIGHT), null)
})

test('done for DONE_MS with a buzz ok; the item goes to onResult', async () => {
  const s = setup()
  s.actions.tap(row(CEIL), 'touch')
  s.sent[0].d.resolve({ ok: true, item: { raw: 'off', on: false, state: '', color: 'muted', mark: '', icon: 'lightbulb' } })
  await flush()
  assert.equal(s.actions.view(CEIL).phase, 'done')
  assert.equal(s.results[0].id, CEIL)
  assert.ok(s.log.includes('buzz ok'))
  s.timers.advance(DONE_MS)
  assert.equal(s.actions.view(CEIL), null)
})

test('a toggle that comes back with the old on: unchanged (buzz error)', async () => {
  const s = setup()
  s.actions.tap(row(CEIL), 'touch')
  s.sent[0].d.resolve({ ok: true, item: { on: true } })
  await flush()
  assert.equal(s.actions.view(CEIL).phase, 'unchanged')
  assert.ok(s.log.includes('buzz error'))
})

test('a pending answer: "sent" for DONE_MS, never "unchanged", then onPending', async () => {
  const s = setup()
  s.actions.tap(row(CEIL), 'touch')
  s.sent[0].d.resolve({ ok: true, pending: true, item: { on: true } })
  await flush()
  assert.equal(s.actions.view(CEIL).phase, 'sent')
  assert.equal(displayRow(row(CEIL), s.actions.view(CEIL), tEn).sub, 'sent')
  assert.ok(!s.log.includes('pending ' + CEIL))
  s.timers.advance(DONE_MS)
  assert.ok(s.log.includes('pending ' + CEIL))
  assert.equal(s.actions.view(CEIL), null)
})

test('an item with exit: done for EXIT_MS, then onExit; not after a pending answer', async () => {
  const s = setup()
  const door = row(DOOR)
  s.actions.tap(door, 'touch')
  s.timers.advance(700)
  s.actions.tap(door, 'touch')
  s.sent[0].d.resolve({ ok: true, item: { on: false } })
  await flush()
  s.timers.advance(EXIT_MS)
  assert.ok(s.log.includes('exit ' + DOOR))
  const p = setup()
  p.actions.tap(row(DOOR, { confirm: '' }), 'touch')
  p.sent[0].d.resolve({ ok: true, pending: true, item: null })
  await flush()
  p.timers.advance(DONE_MS + EXIT_MS)
  assert.ok(!p.log.includes('exit ' + DOOR))
})

test('428 CONFIRM: the row goes into the confirm state with the text; one more tap sends confirmed', async () => {
  const s = setup()
  s.actions.tap(row(CEIL), 'touch')
  s.sent[0].d.reject({ code: 'CONFIRM', confirm: 'Really?', status: 428 })
  await flush()
  const v = s.actions.view(CEIL)
  assert.equal(v.phase, 'confirm')
  assert.equal(v.text, 'Really?')
  assert.equal(displayRow(row(CEIL), v, tEn).sub, 'Really?')
  s.timers.advance(CONFIRM_GAP_MS)
  assert.equal(s.actions.tap(row(CEIL), 'touch'), 'sent')
  assert.equal(s.sent[1].params.confirmed, true)
  assert.notEqual(s.sent[1].params.request_id, s.sent[0].params.request_id, 'a new tap: a new id')
})

test('428 with no body: the confirm text of the row, else "<name>?"', async () => {
  const s = setup()
  s.actions.tap(row(CEIL), 'touch')
  s.sent[0].d.reject({ code: 'CONFIRM', status: 428 })
  await flush()
  assert.equal(s.actions.view(CEIL).text, 'Ceiling?')
})

test('a confirm sends the on of the first tap, also when a read changed the row in between', async () => {
  const s = setup()
  // The row shows off. A background read sets on: true between the taps;
  // the confirm row hides the pill (DESIGN.md 4.6, "Toggle service"; 8.4).
  assert.equal(s.actions.tap(row(DOOR, { on: false }), 'touch'), 'armed')
  s.timers.advance(CONFIRM_GAP_MS)
  assert.equal(s.actions.tap(row(DOOR, { on: true }), 'touch'), 'sent')
  assert.equal(s.sent[0].params.on, false)
  assert.equal(s.sent[0].params.confirmed, true)
  assert.equal(s.actions.view(DOOR).wantOn, true, 'the pill moves to on')
  // Retry sends the same call: the same request_id and the same on.
  s.sent[0].d.reject({ code: 'NETWORK' })
  await flush()
  assert.equal(s.actions.retry(DOOR), true)
  assert.equal(s.sent[1].params.request_id, s.sent[0].params.request_id)
  assert.equal(s.sent[1].params.on, false)
  // HA turned it on: done, not unchanged.
  s.sent[1].d.resolve({ ok: true, item: { on: true } })
  await flush()
  assert.equal(s.actions.view(DOOR).phase, 'done')
})

test('428: the confirmed tap sends the on of the first call, also when a read changed the row', async () => {
  const s = setup()
  assert.equal(s.actions.tap(row(CEIL, { on: false }), 'touch'), 'sent')
  assert.equal(s.sent[0].params.on, false)
  s.sent[0].d.reject({ code: 'CONFIRM', status: 428 })
  await flush()
  assert.equal(s.actions.view(CEIL).phase, 'confirm')
  s.timers.advance(CONFIRM_GAP_MS)
  assert.equal(s.actions.tap(row(CEIL, { on: true }), 'touch'), 'sent')
  assert.equal(s.sent[1].params.on, false)
  assert.equal(s.sent[1].params.confirmed, true)
})

test('429 BUSY: "still running", no hold, retry possible', async () => {
  const s = setup()
  s.actions.tap(row(CEIL), 'touch')
  s.sent[0].d.reject({ code: 'BUSY', retry_after_ms: 1000 })
  await flush()
  const v = s.actions.view(CEIL)
  assert.equal(v.phase, 'error')
  assert.equal(v.retry, true)
  assert.equal(displayRow(row(CEIL), v, tEn).sub, 'still running')
  assert.equal(displayRow(row(CEIL), v, tSk).sub, 'ešte beží')
  assert.equal(s.actions.tap(row(CEIL), 'touch'), 'sent', 'no hold: a tap sends again')
})

test('no answer in CALL_TIMEOUT_MS: "No answer", onNoAnswer, the hold from opts', async () => {
  const s = setup({ holdMs: () => 4000 })
  s.actions.tap(row(CEIL), 'touch')
  s.timers.advance(CALL_TIMEOUT_MS)
  assert.equal(s.actions.view(CEIL).phase, 'error')
  assert.equal(displayRow(row(CEIL), s.actions.view(CEIL), tEn).sub, 'No answer')
  assert.ok(s.log.includes('noanswer ' + CEIL))
  assert.equal(s.actions.tap(row(CEIL), 'touch'), 'waiting')
  s.actions.clearResults()
  assert.equal(s.actions.view(CEIL).phase, 'error', 'a refresh does not clear the hold')
  s.timers.advance(4000)
  assert.equal(s.actions.tap(row(CEIL), 'touch'), 'sent')
  // a late answer of the first call changes nothing
  s.sent[0].d.resolve({ ok: true, item: { on: false } })
  await flush()
  assert.equal(s.actions.view(CEIL).phase, 'sending')
})

test('the default hold is NO_ANSWER_HOLD_MS', () => {
  const s = setup({ holdMs: undefined })
  s.actions.tap(row(CEIL), 'touch')
  s.timers.advance(CALL_TIMEOUT_MS + NO_ANSWER_HOLD_MS - 1)
  assert.equal(s.actions.tap(row(CEIL), 'touch'), 'waiting')
  s.timers.advance(1)
  assert.equal(s.actions.tap(row(CEIL), 'touch'), 'sent')
})

test('retry sends the same request_id; a new tap makes a new one', async () => {
  const s = setup()
  s.actions.tap(row(CEIL), 'touch')
  s.sent[0].d.reject({ code: 'NETWORK' })
  await flush()
  assert.equal(s.actions.view(CEIL).requestId, 'req-1')
  assert.equal(s.actions.retry(CEIL), true)
  assert.equal(s.sent[1].params.request_id, 'req-1')
  s.sent[1].d.reject({ code: 'ACTION_FAILED' })
  await flush()
  assert.equal(s.actions.retry(CEIL), false, 'no retry for ACTION_FAILED')
  s.actions.tap(row(CEIL), 'touch')
  assert.equal(s.sent[2].params.request_id, 'req-2')
})

test('canRetry: TIMEOUT, NETWORK, BUSY and the zml codes', () => {
  for (const code of ['TIMEOUT', 'NETWORK', 'BUSY', 1, 2, 3, 4]) assert.equal(canRetry({ code }), true, String(code))
  for (const code of ['ACTION_FAILED', 'PIN_WRONG', 'AUTH', 'HTTP']) assert.equal(canRetry({ code }), false, code)
})

test('a PIN row: the tap (after the confirm) returns pin, no call', () => {
  const s = setup()
  const r = row(ALARM)
  assert.equal(r.pin, true)
  assert.equal(s.actions.tap(r, 'touch'), 'pin')
  assert.equal(s.sent.length, 0)
  const c = setup()
  const rc = row(ALARM, { confirm: 'Disarm?' })
  assert.equal(c.actions.tap(rc, 'touch'), 'armed')
  c.timers.advance(CONFIRM_GAP_MS)
  assert.equal(c.actions.tap(rc, 'touch'), 'pin')
  assert.equal(c.sent.length, 0)
})

test('a locked PIN row opens nothing', () => {
  const s = setup()
  const r = rowFor(Object.assign(item(ALARM), { pin_locked: 120 }), tEn)
  assert.equal(r.sub, 'locked')
  assert.equal(s.actions.tap(r, 'touch'), 'locked')
})

test('group, cover, level, select, info with history and app rows return their action', () => {
  const s = setup()
  assert.equal(s.actions.tap(row('g5h7hh'), 'touch'), 'open')
  assert.equal(s.actions.tap(row('k3f9aa'), 'touch'), 'screen')
  assert.equal(s.actions.tap(row('b8c2ee'), 'touch'), 'screen')
  assert.equal(s.actions.tap(row('x7y8ff'), 'touch'), 'screen')
  assert.equal(s.actions.tap(row('s4t1dd'), 'touch'), 'screen')
  assert.equal(s.actions.tap(row('m5u5mm'), 'touch'), 'app')
  assert.equal(s.sent.length, 0)
})

test('blocked (a strip): no call, the confirm ends; a group still opens', () => {
  const s = setup()
  s.actions.tap(row(NIGHT), 'touch')
  assert.equal(s.actions.tap(row(CEIL), 'touch', true), 'blocked')
  assert.equal(s.actions.view(NIGHT), null)
  assert.equal(s.actions.tap(row('g5h7hh'), 'touch', true), 'open')
  assert.equal(s.sent.length, 0)
})

test('BLOCKED_ANSWER: the row goes back to its state', async () => {
  const s = setup()
  s.actions.tap(row(CEIL), 'touch')
  s.sent[0].d.resolve(BLOCKED_ANSWER)
  await flush()
  assert.equal(s.actions.view(CEIL), null)
})

test('a sending row ignores a tap; a touch just after a drag is ignored', () => {
  const s = setup()
  s.actions.tap(row(CEIL), 'touch')
  assert.equal(s.actions.tap(row(CEIL), 'touch'), 'busy')
  s.actions.onScroll(0)
  s.actions.onScroll(DRAG_PX + 5)
  assert.equal(s.actions.tap(row(NIGHT), 'touch'), 'ignored')
  s.timers.advance(DRAG_TAP_GUARD_MS)
  assert.equal(s.actions.tap(row(NIGHT), 'touch'), 'armed')
})

test('clearResults clears error and unchanged rows, not a done row', async () => {
  const s = setup()
  s.actions.tap(row(CEIL), 'touch')
  s.sent[0].d.reject({ code: 'ACTION_FAILED' })
  await flush()
  assert.equal(displayRow(row(CEIL), s.actions.view(CEIL), tEn).sub, 'Action failed')
  s.actions.clearResults()
  assert.equal(s.actions.view(CEIL), null)
})

test('after destroy: no callback, except the item of a call that was sending', async () => {
  const s = setup()
  s.actions.tap(row(CEIL), 'touch')
  s.actions.destroy()
  s.log.length = 0
  s.sent[0].d.resolve({ ok: true, item: { on: false } })
  await flush()
  assert.deepEqual(s.log, [])
  assert.equal(s.results.length, 1)
})

test('a send that throws at once is an error, not a crash', async () => {
  const s = setup({
    send: () => {
      throw new Error('x')
    }
  })
  s.actions.tap(row(CEIL), 'touch')
  await flush()
  assert.equal(s.actions.view(CEIL).phase, 'error')
})

test('displayRow: the confirm, sending, done and error looks', () => {
  const r = row(CEIL)
  assert.equal(displayRow(r, null, tEn).style, 'normal')
  const c = displayRow(r, { phase: 'confirm', left: 2000, total: 3000, text: 'Go?' }, tSk)
  assert.equal(c.name, 'Ťukni znova')
  assert.equal(c.sub, 'Go?')
  const sending = displayRow(r, { phase: 'sending', wantOn: false }, tEn)
  assert.equal(sending.right, 'toggle-off', 'the pill moves at once')
  assert.equal(displayRow(row(NIGHT), { phase: 'sending', wantOn: null }, tEn).spin, true)
  assert.equal(displayRow(row(NIGHT), { phase: 'done' }, tSk).sub, 'hotovo')
  assert.equal(displayRow(row(NIGHT), { phase: 'error', error: { code: 'HTTP', status: 500 } }, tEn).sub, 'Error: HTTP 500')
  assert.equal(displayRow(row(NIGHT), { phase: 'error', error: { code: 4 } }, tEn).sub, 'No answer')
})

test('countdownOf and spinAngles', () => {
  assert.deepEqual(countdownOf(3000, 3000), { seconds: 3, start: -90, end: 270 })
  assert.deepEqual(countdownOf(0, 3000), { seconds: 1, start: -90, end: -90 })
  assert.deepEqual(spinAngles(500, 270), { start: 180, end: 450 })
})

test('a locked PIN cover row opens nothing (DESIGN.md 8.5)', () => {
  const s = setup()
  const r = rowFor(Object.assign(item('k3f9aa'), { pin: true, pin_locked: 60 }), tEn)
  assert.equal(r.action, 'screen')
  assert.equal(s.actions.tap(r, 'touch'), 'locked')
})

test('the hold stays on the next page (opts.holds of the app session); no call params are kept', async () => {
  const holds = {}
  const s = setup({ holdMs: () => 10000, holds })
  s.actions.tap(row(CEIL), 'touch')
  s.timers.advance(CALL_TIMEOUT_MS)
  assert.deepEqual(Object.keys(holds), [CEIL])
  assert.deepEqual(Object.keys(holds[CEIL]).sort(), ['at', 'error', 'on', 'until'])
  s.timers.advance(3000)
  s.actions.destroy()
  // the next page (a group opened and closed): a new controller of the rows
  const a2 = createRowActions({ timers: s.timers, holds, holdMs: () => 10000, newRequestId: () => 'x', send: () => new Promise(() => {}), onChange: () => {}, onResult: () => {} })
  assert.equal(a2.view(CEIL).phase, 'error')
  assert.equal(displayRow(row(CEIL), a2.view(CEIL), tEn).sub, 'No answer')
  assert.equal(a2.tap(row(CEIL), 'touch'), 'waiting')
  assert.equal(a2.retry(CEIL), false, 'a hold of an earlier page has no call to send again')
  a2.clearResults()
  assert.equal(a2.tap(row(CEIL), 'touch'), 'waiting')
  s.timers.advance(10000 - 3000)
  assert.equal(holds[CEIL], undefined)
  assert.equal(a2.tap(row(CEIL), 'touch'), 'sent')
})

test('a hold of the app session that ended, or from a clock that moved back, is dropped', () => {
  const timers = fakeTimers(50000)
  const holds = { a: { at: 10000, until: 20000, error: { code: 'TIMEOUT' } }, b: { at: 90000, until: 99000, error: { code: 'TIMEOUT' } } }
  const a = createRowActions({ timers, holds, newRequestId: () => 'x', send: () => new Promise(() => {}), onChange: () => {}, onResult: () => {} })
  assert.deepEqual(Object.keys(holds), [])
  assert.equal(a.view('a'), null)
  assert.equal(a.view('b'), null)
})
