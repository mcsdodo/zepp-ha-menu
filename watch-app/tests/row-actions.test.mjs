import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  createRowActions,
  displayRow,
  countdownOf,
  spinAngles,
  CONFIRM_MS,
  CONFIRM_GAP_MS,
  DONE_MS,
  DRAG_PX,
  DRAG_TAP_GUARD_MS,
  BLOCKED_ANSWER
} from '../app/shared/row-actions.js'
import { CALL_TIMEOUT_MS } from '../app/shared/messages.js'
import { rowFor, buildScreen, screenShape } from '../app/shared/list-model.js'

// Fake clock: advance(ms) fires the timeouts that are due, in time order.
function fakeTimers() {
  const t = { time: 10000, list: new Map(), next: 1 }
  return {
    t,
    setTimeout(fn, ms) {
      const id = t.next++
      t.list.set(id, { at: t.time + ms, fn })
      return id
    },
    clearTimeout(id) {
      t.list.delete(id)
    },
    now: () => t.time,
    advance(ms) {
      const end = t.time + ms
      for (;;) {
        let best = null
        for (const [id, x] of t.list) if (x.at <= end && (!best || x.at < best[1].at)) best = [id, x]
        if (!best) break
        t.list.delete(best[0])
        t.time = best[1].at
        best[1].fn()
      }
      t.time = end
    },
    pending: () => t.list.size
  }
}

// A promise that the test resolves or rejects by hand.
function deferred() {
  let resolve, reject
  const promise = new Promise((a, b) => {
    resolve = a
    reject = b
  })
  return { promise, resolve, reject }
}

const flush = () => new Promise((r) => setImmediate(r))

function setup() {
  const timers = fakeTimers()
  const log = []
  const sent = []
  const results = []
  const actions = createRowActions({
    timers,
    send: (path) => {
      const d = deferred()
      sent.push({ path, d })
      return d.promise
    },
    buzz: (kind) => log.push('buzz ' + kind),
    onChange: (path) => log.push('change ' + path),
    onResult: (path, item) => results.push([path, item])
  })
  return { timers, log, sent, results, actions }
}

const TV = rowFor({ path: '3', name: 'TV', type: 'tap', icon: 'tv', action: true })
const DOOR = rowFor({ path: '2', name: 'Front door', type: 'tap', icon: 'door', action: true, confirm: 'Open the front door?' })
const GROUP = rowFor({ path: '4', name: 'g', type: 'group', icon: 'bulb', items: [] })
const LIGHT_OFF = rowFor({ path: '4/0', name: 'fairy lights', type: 'toggle', icon: 'bulb', action: true, state: 'off', on: false })
const LIGHT_NEW = rowFor({ path: '4/1', name: 'x', type: 'toggle', icon: 'bulb', action: true })
const NO_ACTION = rowFor({ path: '5', name: 'n', type: 'template', icon: 'dot', state: 'x' })

test('row fields: action, confirm text, toggle, on', () => {
  assert.equal(TV.action, 'call')
  assert.equal(TV.confirm, '')
  assert.equal(DOOR.confirm, 'Open the front door?')
  assert.equal(GROUP.action, 'open')
  assert.equal(NO_ACTION.action, 'none')
  assert.equal(LIGHT_OFF.toggle, true)
  assert.equal(LIGHT_OFF.on, false)
  assert.equal(LIGHT_NEW.on, null, 'no state yet')
  const confirmTrue = rowFor({ path: '7', name: 'Brána', type: 'tap', icon: 'dot', action: true, confirm: true })
  assert.equal(confirmTrue.confirm, 'Brána?')
  assert.equal(rowFor({ path: '8', name: 'u', type: 'weird', action: true }).action, 'none')
})

test('tap on a plain row: buzz, sending, then done for 2 s with a short buzz, then the state', async () => {
  const { timers, log, sent, actions } = setup()
  assert.equal(actions.tap(TV, 'touch'), 'sent')
  assert.deepEqual(sent.map((s) => s.path), ['3'])
  assert.deepEqual(log, ['buzz tap', 'change 3'])
  assert.deepEqual(actions.view('3'), { phase: 'sending', wantOn: null })
  assert.equal(actions.animating(), true)
  const shown = displayRow(TV, actions.view('3'))
  assert.equal(shown.sub, 'posielam...')
  assert.equal(shown.spin, true)

  sent[0].d.resolve({ ok: true, item: null })
  await flush()
  assert.deepEqual(actions.view('3'), { phase: 'done' })
  assert.deepEqual(log.slice(2), ['buzz ok', 'change 3'])
  const done = displayRow(TV, actions.view('3'))
  assert.equal(done.sub, 'hotovo')
  assert.equal(done.right, 'check')
  assert.equal(done.style, 'done')
  assert.equal(actions.animating(), false)

  timers.advance(DONE_MS - 1)
  assert.deepEqual(actions.view('3'), { phase: 'done' })
  timers.advance(1)
  assert.equal(actions.view('3'), null)
  assert.equal(log.at(-1), 'change 3')
})

test('the answer item goes to onResult', async () => {
  const { sent, results, actions } = setup()
  actions.tap(TV, 'key')
  sent[0].d.resolve({ ok: true, item: { state: 'zatvorená', color: 'ok' } })
  await flush()
  assert.deepEqual(results, [['3', { state: 'zatvorená', color: 'ok' }]])
})

test('error answer: "Chyba: HTTP 500", long buzz; stays until clearResults or the next tap', async () => {
  const { timers, log, sent, actions } = setup()
  actions.tap(TV, 'touch')
  sent[0].d.reject({ code: 'HTTP', status: 500 })
  await flush()
  assert.equal(actions.view('3').phase, 'error')
  assert.deepEqual(log.slice(-2), ['buzz error', 'change 3'])
  const shown = displayRow(TV, actions.view('3'))
  assert.equal(shown.sub, 'Chyba: HTTP 500')
  assert.equal(shown.right, 'x')
  assert.equal(shown.tone, 'bad')
  timers.advance(60000)
  assert.equal(actions.view('3').phase, 'error', 'no timer clears an error')
  actions.clearResults()
  assert.equal(actions.view('3'), null)
  assert.equal(log.at(-1), 'change 3')
})

test('a tap on an error row sends again', async () => {
  const { sent, actions } = setup()
  actions.tap(TV, 'touch')
  sent[0].d.reject({ code: 'NETWORK' })
  await flush()
  assert.equal(actions.tap(TV, 'touch'), 'sent')
  assert.equal(sent.length, 2)
  assert.equal(actions.view('3').phase, 'sending')
})

test('no answer in 8 s: "Bez odpovede", long buzz; a late answer is ignored', async () => {
  const { timers, log, sent, results, actions } = setup()
  actions.tap(TV, 'touch')
  timers.advance(CALL_TIMEOUT_MS - 1)
  assert.equal(actions.view('3').phase, 'sending')
  timers.advance(1)
  assert.equal(actions.view('3').phase, 'error')
  assert.equal(displayRow(TV, actions.view('3')).sub, 'Bez odpovede')
  assert.equal(log.at(-2), 'buzz error')
  const before = log.length
  sent[0].d.resolve({ ok: true, item: { state: 'x' } })
  await flush()
  assert.equal(log.length, before, 'no buzz, no change')
  assert.deepEqual(results, [])
  assert.equal(actions.view('3').phase, 'error')
})

test('the zml timeout (code 4) also gives "Bez odpovede"', async () => {
  const { sent, actions } = setup()
  actions.tap(TV, 'touch')
  sent[0].d.reject({ code: 4, message: 'timeout' })
  await flush()
  assert.equal(displayRow(TV, actions.view('3')).sub, 'Bez odpovede')
})

test('a row that is sending ignores a new tap (no second call), but buzzes', () => {
  const { log, sent, actions } = setup()
  actions.tap(TV, 'touch')
  assert.equal(actions.tap(TV, 'touch'), 'busy')
  assert.equal(sent.length, 1)
  assert.equal(log.filter((l) => l === 'buzz tap').length, 2)
})

test('rows work in parallel', async () => {
  const { sent, actions } = setup()
  actions.tap(TV, 'touch')
  actions.tap(LIGHT_OFF, 'touch')
  assert.deepEqual(sent.map((s) => s.path), ['3', '4/0'])
  sent[1].d.resolve({ ok: true, item: { state: 'on', on: true } })
  await flush()
  assert.equal(actions.view('4/0').phase, 'done')
  assert.equal(actions.view('3').phase, 'sending')
})

test('confirm: the first tap arms, no call; the row shows "Ťukni znova", the confirm text and the countdown', () => {
  const { timers, log, sent, actions } = setup()
  assert.equal(actions.tap(DOOR, 'touch'), 'armed')
  assert.equal(sent.length, 0)
  assert.deepEqual(log, ['buzz tap', 'change 2'])
  assert.deepEqual(actions.view('2'), { phase: 'confirm', left: CONFIRM_MS, total: CONFIRM_MS })
  const shown = displayRow(DOOR, actions.view('2'))
  assert.equal(shown.style, 'confirm')
  assert.equal(shown.name, 'Ťukni znova')
  assert.equal(shown.sub, 'Open the front door?')
  assert.equal(shown.iconTone, 'confirm')
  assert.deepEqual(shown.ring, { left: CONFIRM_MS, total: CONFIRM_MS })
  assert.equal(actions.animating(), true)
  timers.advance(1200)
  assert.equal(actions.view('2').left, CONFIRM_MS - 1200)
})

test('confirm: a second tap at 0.6 s or more (and in the 3 s) sends', () => {
  const { timers, sent, actions } = setup()
  actions.tap(DOOR, 'touch')
  timers.advance(CONFIRM_GAP_MS)
  assert.equal(actions.tap(DOOR, 'touch'), 'sent')
  assert.deepEqual(sent.map((s) => s.path), ['2'])
  assert.equal(actions.view('2').phase, 'sending')
})

test('confirm: a second tap before 0.6 s is ignored and the confirm stays; a later tap sends', () => {
  const { timers, sent, actions } = setup()
  actions.tap(DOOR, 'touch')
  timers.advance(CONFIRM_GAP_MS - 1)
  assert.equal(actions.tap(DOOR, 'touch'), 'early')
  assert.equal(sent.length, 0)
  assert.equal(actions.view('2').phase, 'confirm')
  timers.advance(1)
  assert.equal(actions.tap(DOOR, 'key'), 'sent', 'SELECT counts as a tap')
  assert.equal(sent.length, 1)
})

test('confirm: a fast double tap cannot send', () => {
  const { timers, sent, actions } = setup()
  actions.tap(DOOR, 'touch')
  timers.advance(150)
  actions.tap(DOOR, 'touch')
  timers.advance(150)
  actions.tap(DOOR, 'touch')
  assert.equal(sent.length, 0)
})

test('confirm: the end of the 3 s cancels with no call; the next tap arms again', () => {
  const { timers, log, sent, actions } = setup()
  actions.tap(DOOR, 'touch')
  timers.advance(CONFIRM_MS - 1)
  assert.equal(actions.view('2').phase, 'confirm')
  timers.advance(1)
  assert.equal(actions.view('2'), null)
  assert.equal(log.at(-1), 'change 2')
  assert.equal(actions.animating(), false)
  assert.equal(actions.tap(DOOR, 'touch'), 'armed')
  assert.equal(sent.length, 0)
})

test('confirm: a tap at 3 s or later arms again, also when the expire timer is late', () => {
  const { timers, sent, actions } = setup()
  actions.tap(DOOR, 'touch')
  // Move the clock without firing the timers (a late timer).
  timers.t.time += CONFIRM_MS
  assert.equal(actions.tap(DOOR, 'touch'), 'armed')
  assert.equal(sent.length, 0)
  timers.t.time += CONFIRM_MS - 1
  assert.equal(actions.tap(DOOR, 'touch'), 'sent', 'the new confirm is in its window')
  assert.equal(sent.length, 1)
})

test('an onResult error does not leave the row in sending', async () => {
  const timers = fakeTimers()
  let d
  const actions = createRowActions({
    timers,
    send: () => {
      d = deferred()
      return d.promise
    },
    buzz: () => {},
    onChange: () => {},
    onResult: () => {
      throw new Error('store')
    }
  })
  actions.tap(TV, 'touch')
  d.resolve({ ok: true, item: { state: 'x' } })
  await flush()
  assert.equal(actions.view('3').phase, 'done')
  timers.advance(DONE_MS)
  assert.equal(actions.view('3'), null)
  assert.equal(actions.tap(TV, 'touch'), 'sent')
})

test('confirm: a tap on another row cancels with no call, and that row acts', () => {
  const { timers, sent, actions } = setup()
  actions.tap(DOOR, 'touch')
  timers.advance(1000)
  assert.equal(actions.tap(TV, 'touch'), 'sent')
  assert.equal(actions.view('2'), null)
  assert.deepEqual(sent.map((s) => s.path), ['3'])
  timers.advance(500)
  assert.equal(actions.tap(DOOR, 'touch'), 'armed', 'the door must arm again')
  assert.deepEqual(sent.map((s) => s.path), ['3'])
})

test('confirm: a tap on a group row or a row with no action also cancels', () => {
  const { actions } = setup()
  actions.tap(DOOR, 'touch')
  assert.equal(actions.tap(GROUP, 'touch'), 'open')
  assert.equal(actions.view('2'), null)
  actions.tap(DOOR, 'touch')
  assert.equal(actions.tap(NO_ACTION, 'touch'), 'none')
  assert.equal(actions.view('2'), null)
})

test('confirm: a key move of the ring cancels (cancelConfirm)', () => {
  const { timers, sent, actions } = setup()
  actions.tap(DOOR, 'key')
  timers.advance(1000)
  assert.equal(actions.cancelConfirm(), true)
  assert.equal(actions.view('2'), null)
  assert.equal(actions.tap(DOOR, 'key'), 'armed')
  assert.equal(sent.length, 0)
  assert.equal(actions.cancelConfirm(), true)
  assert.equal(actions.cancelConfirm(), false)
})

test('confirm: a scroll of more than DRAG_PX cancels; a small move does not', () => {
  const { timers, sent, actions } = setup()
  actions.onScroll(-100)
  timers.advance(1000)
  actions.tap(DOOR, 'touch')
  actions.onScroll(-100 - DRAG_PX)
  assert.equal(actions.view('2').phase, 'confirm', 'a small move (finger, bounce) keeps it')
  actions.onScroll(-100 - DRAG_PX - 1)
  assert.equal(actions.view('2'), null)
  assert.equal(sent.length, 0)
})

test('a touch tap just after a drag is ignored (no buzz, no call); a key press is not', () => {
  const { timers, log, sent, actions } = setup()
  actions.onScroll(0)
  timers.advance(1000)
  actions.onScroll(-40)
  timers.advance(DRAG_TAP_GUARD_MS - 1)
  assert.equal(actions.tap(TV, 'touch'), 'ignored')
  assert.equal(sent.length, 0)
  assert.ok(!log.includes('buzz tap'))
  assert.equal(actions.tap(TV, 'key'), 'sent')
})

test('a touch tap after the drag guard time acts; small moves do not count as a drag', () => {
  const { timers, sent, actions } = setup()
  actions.onScroll(-40)
  timers.advance(DRAG_TAP_GUARD_MS)
  assert.equal(actions.tap(TV, 'touch'), 'sent')
  timers.advance(5000)
  actions.onScroll(-45) // a 5 px jitter during the tap
  const LIGHT = LIGHT_OFF
  assert.equal(actions.tap(LIGHT, 'touch'), 'sent')
  assert.equal(sent.length, 2)
})

test('setScroll (the ring scrolls the list) is not a drag and keeps a confirm', () => {
  const { timers, actions } = setup()
  actions.setScroll(-200)
  actions.onScroll(-200)
  assert.equal(actions.tap(TV, 'touch'), 'sent')
  timers.advance(1000)
  actions.tap(DOOR, 'touch')
  actions.onScroll(-200)
  assert.equal(actions.view('2').phase, 'confirm')
})

test('toggle: the pill moves at once, then follows the state of HA', async () => {
  const { sent, actions } = setup()
  actions.tap(LIGHT_OFF, 'touch')
  assert.deepEqual(actions.view('4/0'), { phase: 'sending', wantOn: true })
  const sending = displayRow(LIGHT_OFF, actions.view('4/0'))
  assert.equal(sending.right, 'toggle-on')
  assert.equal(sending.sub, 'posielam...')
  assert.equal(sending.spin, false)
  sent[0].d.resolve({ ok: true, item: { state: 'on', on: true } })
  await flush()
  assert.equal(actions.view('4/0').phase, 'done')
  // The page draws from the new state (onResult) with the done overlay.
  const newRow = rowFor({ path: '4/0', name: 'fairy lights', type: 'toggle', icon: 'bulb', action: true, state: 'on', on: true })
  const done = displayRow(newRow, actions.view('4/0'))
  assert.equal(done.right, 'toggle-on')
  assert.equal(done.sub, 'hotovo')
})

test('toggle: HA returns the old state: the pill goes back, "nezmenené", long buzz', async () => {
  const { log, sent, actions } = setup()
  actions.tap(LIGHT_OFF, 'touch')
  sent[0].d.resolve({ ok: true, item: { state: 'off', on: false } })
  await flush()
  assert.deepEqual(actions.view('4/0'), { phase: 'unchanged' })
  assert.equal(log.at(-2), 'buzz error')
  const shown = displayRow(LIGHT_OFF, actions.view('4/0'))
  assert.equal(shown.right, 'toggle-off')
  assert.equal(shown.sub, 'nezmenené')
  actions.clearResults()
  assert.equal(actions.view('4/0'), null)
})

test('toggle: an error puts the pill back', async () => {
  const { sent, actions } = setup()
  actions.tap(LIGHT_OFF, 'touch')
  sent[0].d.reject({ code: 'HTTP', status: 502 })
  await flush()
  const shown = displayRow(LIGHT_OFF, actions.view('4/0'))
  assert.equal(shown.right, 'toggle-off')
  assert.equal(shown.sub, 'Chyba: HTTP 502')
})

test('toggle with no known state: a spinner, no pill', () => {
  const { actions } = setup()
  actions.tap(LIGHT_NEW, 'touch')
  const shown = displayRow(LIGHT_NEW, actions.view('4/1'))
  assert.equal(shown.spin, true)
  assert.equal(shown.right, 'none')
})

test('the screen shape does not change with an action state (the ring stays)', () => {
  const menu = {
    title: 'Home',
    items: [
      { path: '2', name: 'Front door', type: 'tap', icon: 'door', action: true, confirm: 'x' },
      { path: '3', name: 'TV', type: 'tap', icon: 'tv', action: true }
    ]
  }
  const screen = buildScreen(menu, '')
  const states = [
    { phase: 'confirm', left: 3000, total: 3000 },
    { phase: 'sending', wantOn: null },
    { phase: 'done' },
    { phase: 'error', error: { code: 'HTTP', status: 500 } },
    { phase: 'unchanged' }
  ]
  for (const st of states) {
    const shown = { title: screen.title, rows: screen.rows.map((r) => displayRow(r, st)) }
    assert.equal(screenShape(shown), screenShape(screen), st.phase)
  }
})

test('destroy: no callback after it; answers and timers are ignored', async () => {
  const { timers, log, sent, results, actions } = setup()
  actions.tap(TV, 'touch')
  actions.tap(DOOR, 'touch')
  actions.tap(LIGHT_OFF, 'touch')
  sent[1].d.resolve({ ok: true, item: { state: 'on', on: true } })
  await flush()
  const before = log.length
  const resultsBefore = results.length
  actions.destroy()
  assert.equal(timers.pending(), 0, 'all timers cleared')
  // A good answer with no item, after destroy: nothing.
  sent[0].d.resolve({ ok: true, item: null })
  await flush()
  timers.advance(60000)
  assert.equal(log.length, before)
  assert.equal(results.length, resultsBefore)
  assert.equal(actions.tap(TV, 'touch'), 'ignored')
  assert.equal(sent.length, 2)
  actions.onScroll(-500)
  actions.clearResults()
  assert.equal(actions.view('3'), null)
  assert.equal(log.length, before)
})

test('a buzz error does not stop the call; a send that throws gives an error row', async () => {
  const timers = fakeTimers()
  const actions = createRowActions({
    timers,
    send: () => {
      throw new Error('no messaging')
    },
    buzz: () => {
      throw new Error('no motor')
    },
    onChange: () => {},
    onResult: () => {}
  })
  assert.equal(actions.tap(TV, 'touch'), 'sent')
  await flush()
  assert.equal(actions.view('3').phase, 'error')
  assert.equal(displayRow(TV, actions.view('3')).sub, 'Chyba')
})

test('an answer with no ok is an error', async () => {
  const { sent, actions } = setup()
  actions.tap(TV, 'touch')
  sent[0].d.resolve({ something: 1 })
  await flush()
  assert.equal(actions.view('3').phase, 'error')
})

test('countdownOf and spinAngles', () => {
  assert.deepEqual(countdownOf(3000, 3000), { seconds: 3, start: -90, end: 270 })
  assert.deepEqual(countdownOf(1500, 3000), { seconds: 2, start: -90, end: 90 })
  assert.equal(countdownOf(2001, 3000).seconds, 3)
  assert.equal(countdownOf(2000, 3000).seconds, 2)
  assert.equal(countdownOf(1, 3000).seconds, 1)
  assert.deepEqual(countdownOf(0, 3000), { seconds: 1, start: -90, end: -90 })
  assert.deepEqual(countdownOf(-5, 3000).end, -90)
  assert.deepEqual(spinAngles(0), { start: 0, end: 270 })
  assert.deepEqual(spinAngles(250), { start: 90, end: 360 })
  assert.deepEqual(spinAngles(1250), { start: 90, end: 360 })
})

test('no row action: buzz only', () => {
  const { log, sent, actions } = setup()
  assert.equal(actions.tap(NO_ACTION, 'touch'), 'none')
  assert.deepEqual(log, ['buzz tap'])
  assert.equal(sent.length, 0)
})

test('blocked (a strip): a tap buzzes, sends nothing, cancels a confirm; a group still opens', () => {
  const { log, sent, actions, timers } = setup()
  assert.equal(actions.tap(DOOR, 'touch'), 'armed')
  timers.advance(1000)
  assert.equal(actions.tap(DOOR, 'key', true), 'blocked')
  assert.equal(actions.view('2'), null, 'the confirm is gone')
  assert.equal(actions.tap(TV, 'touch', true), 'blocked')
  assert.equal(actions.tap(NO_ACTION, 'touch', true), 'blocked')
  assert.equal(sent.length, 0)
  assert.equal(log.filter((l) => l === 'buzz tap').length, 4)
  assert.equal(actions.tap(GROUP, 'touch', true), 'open')
})

test('spinAngles with a span', () => {
  assert.deepEqual(spinAngles(0, 110), { start: 0, end: 110 })
})

test('destroy, then the answer of a call that was sending: onResult once, no buzz, no redraw', async () => {
  const { log, sent, results, actions } = setup()
  actions.tap(LIGHT_OFF, 'touch')
  actions.tap(TV, 'touch')
  const before = log.length
  actions.destroy()
  sent[0].d.resolve({ ok: true, item: { state: 'on', on: true } })
  sent[1].d.reject({ code: 'HTTP', status: 500 })
  await flush()
  assert.deepEqual(results, [['4/0', { state: 'on', on: true }]], 'the new state of the light is kept')
  assert.equal(log.length, before, 'no buzz and no onChange after destroy')
})

test('destroy: a call that had already timed out does not give its late item', async () => {
  const { timers, sent, results, actions } = setup()
  actions.tap(LIGHT_OFF, 'touch')
  timers.advance(CALL_TIMEOUT_MS)
  assert.equal(actions.view('4/0').phase, 'error')
  actions.destroy()
  sent[0].d.resolve({ ok: true, item: { state: 'on', on: true } })
  await flush()
  assert.deepEqual(results, [])
})

test('BLOCKED_ANSWER (a strip took the CALL error): no error row, the state shows, a long buzz', async () => {
  const { timers, log, sent, actions } = setup()
  actions.tap(TV, 'touch')
  sent[0].d.resolve(BLOCKED_ANSWER)
  await flush()
  assert.equal(actions.view('3'), null, 'no error phase: the row shows its state')
  assert.equal(displayRow(TV, actions.view('3')).style, 'normal')
  assert.deepEqual(log, ['buzz tap', 'change 3', 'buzz error', 'change 3'])
  assert.equal(timers.pending(), 0, 'the CALL timer is cleared')
  assert.equal(actions.animating(), false)
  // The next tap sends again (when the strip is gone).
  assert.equal(actions.tap(TV, 'touch'), 'sent')
})

// SPEC.md "States and errors", decided 2026-12-02: after "Bez odpovede" HA
// can still do the call, so the row sends nothing until a new state comes.
function setupNoAnswer() {
  const s = setup()
  s.waits = []
  s.actions = createRowActions({
    timers: s.timers,
    send: (path) => {
      const d = deferred()
      s.sent.push({ path, d })
      return d.promise
    },
    buzz: (kind) => s.log.push('buzz ' + kind),
    onChange: (path) => s.log.push('change ' + path),
    onResult: (path, item) => s.results.push([path, item]),
    onNoAnswer: (path) => s.waits.push(path)
  })
  return s
}

test('no answer in 8 s: the row sends nothing until clearResults, and asks for a read', async () => {
  const { timers, log, sent, waits, actions } = setupNoAnswer()
  actions.tap(TV, 'touch')
  timers.advance(CALL_TIMEOUT_MS)
  assert.equal(displayRow(TV, actions.view('3')).sub, 'Bez odpovede')
  assert.deepEqual(waits, ['3'], 'the page reads the states at once')
  assert.equal(actions.tap(TV, 'touch'), 'waiting')
  assert.equal(actions.tap(TV, 'key'), 'waiting')
  assert.equal(sent.length, 1, 'no second call')
  assert.equal(log.filter((l) => l === 'buzz tap').length, 3, 'every tap buzzes')
  actions.clearResults(timers.now())
  assert.equal(actions.tap(TV, 'touch'), 'sent')
  assert.equal(sent.length, 2)
})

test('no answer: a read that started before the timeout does not end the wait', async () => {
  const { timers, sent, actions } = setupNoAnswer()
  actions.tap(TV, 'touch')
  const readStart = timers.now() + 1000
  timers.advance(CALL_TIMEOUT_MS)
  assert.equal(actions.waiting(), true)
  actions.clearResults(readStart)
  assert.equal(actions.waiting(), true, 'its states can be from before the call')
  actions.clearResults()
  assert.equal(actions.waiting(), true, 'a refresh with no start time does not end it')
  assert.equal(actions.tap(TV, 'touch'), 'waiting')
  assert.equal(sent.length, 1)
})

// Found in the simulator 2026-12-02: the read after the timeout answered in
// 0.2 s and cleared the row, so "Bez odpovede" showed only for a moment.
test('no answer: the new state ends the wait, but "Bez odpovede" stays until the next refresh', async () => {
  const { timers, sent, actions } = setupNoAnswer()
  actions.tap(TV, 'touch')
  timers.advance(CALL_TIMEOUT_MS)
  const readStart = timers.now()
  timers.advance(200)
  actions.clearResults(readStart)
  assert.equal(actions.waiting(), false)
  assert.equal(displayRow(TV, actions.view('3')).sub, 'Bez odpovede', 'the text stays')
  timers.advance(5000)
  actions.clearResults(timers.now())
  assert.equal(actions.view('3'), null, 'the next refresh shows the state')
  assert.equal(actions.tap(TV, 'touch'), 'sent')
  assert.equal(sent.length, 2)
})

test('no answer: after the new state, a tap on the "Bez odpovede" row sends again', async () => {
  const { timers, sent, actions } = setupNoAnswer()
  actions.tap(TV, 'touch')
  timers.advance(CALL_TIMEOUT_MS)
  actions.clearResults(timers.now())
  assert.equal(displayRow(TV, actions.view('3')).sub, 'Bez odpovede')
  assert.equal(actions.tap(TV, 'touch'), 'sent')
  assert.equal(sent.length, 2)
})

test('the zml timeout (code 4) and the Side Service TIMEOUT also wait for a new state', async () => {
  for (const err of [{ code: 4, message: 'timeout' }, { code: 'TIMEOUT', message: 'fetch' }]) {
    const { sent, waits, actions } = setupNoAnswer()
    actions.tap(TV, 'touch')
    sent[0].d.reject(err)
    await flush()
    assert.deepEqual(waits, ['3'])
    assert.equal(actions.tap(TV, 'touch'), 'waiting')
    assert.equal(sent.length, 1)
  }
})

test('a confirm row that waits for a state does not arm', () => {
  const { timers, sent, actions } = setupNoAnswer()
  actions.tap(DOOR, 'touch')
  timers.advance(CONFIRM_GAP_MS)
  assert.equal(actions.tap(DOOR, 'touch'), 'sent')
  timers.advance(CALL_TIMEOUT_MS)
  assert.equal(actions.tap(DOOR, 'touch'), 'waiting')
  assert.equal(actions.view('2').phase, 'error', 'no confirm phase')
  timers.advance(CONFIRM_GAP_MS)
  assert.equal(actions.tap(DOOR, 'touch'), 'waiting')
  assert.equal(sent.length, 1)
})

test('an HTTP error row still sends again at once (HA answered, so no call is pending)', async () => {
  const { sent, waits, actions } = setupNoAnswer()
  actions.tap(TV, 'touch')
  sent[0].d.reject({ code: 'HTTP', status: 500 })
  await flush()
  assert.deepEqual(waits, [])
  assert.equal(actions.tap(TV, 'touch'), 'sent')
})

// The page gives row-actions and the reader one counter (mark), not the
// clock: a clock that moves back (a time sync) must not keep a row waiting.
test('no answer: with mark(), a later read ends the wait also when the clock moved back', async () => {
  const s = setup()
  let tick = 0
  const mark = () => ++tick
  const sent = []
  const actions = createRowActions({
    timers: s.timers,
    mark: mark,
    send: (path) => {
      const d = deferred()
      sent.push({ path, d })
      return d.promise
    },
    buzz: () => {},
    onChange: () => {},
    onResult: () => {},
    onNoAnswer: () => {}
  })
  const before = mark()
  actions.tap(TV, 'touch')
  s.timers.advance(CALL_TIMEOUT_MS)
  actions.clearResults(before)
  assert.equal(actions.waiting(), true, 'a read marked before the timeout')
  actions.clearResults(mark())
  assert.equal(actions.waiting(), false, 'a read marked after the timeout')
})
