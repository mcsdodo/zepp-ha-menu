// The actions of the rows of one screen (SPEC.md, "Menu file", screens.json
// "confirm", "done", "error" and "group"). Pure logic with injected timers:
// the page gives the globals, the tests give a fake clock.
//
// A tap (touch) or SELECT (key) on a row:
//   - always buzzes ('tap'), except a touch that comes just after a drag of
//     the list (see DRAG_TAP_GUARD_MS)
//   - cancels the confirm of another row
//   - group row: returns 'open' (the page opens the group screen)
//   - row with a confirm text: the first tap arms the confirm for CONFIRM_MS.
//     A second tap on the same row counts only CONFIRM_GAP_MS or more after
//     the first; an earlier tap is ignored and the confirm stays. The end of
//     CONFIRM_MS, a tap on another row, a scroll or a key move of the focus
//     ring (cancelConfirm) cancels with no call.
//   - else: sends CALL. The row shows 'sending' (a toggle moves its pill at
//     once). The answer gives 'done' for DONE_MS with a short buzz, then the
//     state. An error, or no answer in CALL_TIMEOUT_MS, gives 'error' with a
//     long buzz. A toggle that comes back with its old state gives
//     'unchanged' with a long buzz. 'error' and 'unchanged' stay until the
//     next refresh (clearResults) or the next tap on the row.
//   - no answer (CALL_TIMEOUT_MS, the zml timeout code 4, or a TIMEOUT of
//     the Side Service): HA can still do the call. The row sends nothing
//     until a new state comes, and onNoAnswer asks the page to read the
//     states at once (SPEC.md "States and errors", decided 2026-12-02: a
//     second call can cancel the first on a toggle). A tap on it buzzes and
//     returns 'waiting'. Only a read that started after the timeout ends the
//     wait (clearResults(startedAt)); "Bez odpovede" then stays until the
//     next refresh or tap, as other errors do. (Found in the simulator
//     2026-12-02: the read answered in 0.2 s, and the text showed only for
//     a moment.)
// Rows work in parallel: each row has its own call. A row that is sending
// ignores a new tap (no second call).
//
// A CALL error that raised a red strip (link.js callErrorStrip) is not a row
// error (SPEC.md: "it is not a row error"). The page then resolves send()
// with BLOCKED_ANSWER: the row goes back to its state with a long buzz, and
// the strip tells the reason.
//
// After destroy() no callback runs: answers and timers of a destroyed page
// are ignored (research.md: AmazHA 0.12.5, blank or doubled home screen).
// The one exception: a good answer of a call that was still sending at
// destroy() gives its item to onResult, so the new state is not lost when
// the operator goes back at once (research.md: AmazHA 0.12.5, "Running a
// scene or script and going straight back"). onResult must not touch the
// widgets of the page.

import { CALL_TIMEOUT_MS } from './messages.js'
import { TEXTS, errorText } from './texts.js'

export const CONFIRM_MS = 3000
export const CONFIRM_GAP_MS = 600
export const DONE_MS = 2000
// A scroll of more than this many px cancels a confirm, and counts as a drag.
// Smaller moves (a finger that moves a little during a tap, a bounce) do not.
export const DRAG_PX = 12
// Not verified: if the release of a drag also fires the click of the row
// under the finger. So a touch tap is ignored if the list moved by a drag
// this short time before.
export const DRAG_TAP_GUARD_MS = 300

// The answer of send() for a CALL error that raised a strip.
export const BLOCKED_ANSWER = { ok: false, blocked: true }

// zml MessageError code 4 (REQUEST_TIME_OUT), research-messaging.md.
const ZML_REQUEST_TIME_OUT = 4

// True for an error after which HA can still do the call.
export function isNoAnswer(err) {
  const code = err && typeof err === 'object' ? err.code : undefined
  return code === 'TIMEOUT' || code === ZML_REQUEST_TIME_OUT
}

export const PHASES = { confirm: 'confirm', sending: 'sending', done: 'done', error: 'error', unchanged: 'unchanged' }

// opts:
//   timers:   { setTimeout, clearTimeout, now }
//   send(path)            -> Promise of the CALL answer { ok, item }, or of
//                            BLOCKED_ANSWER (a strip took the error)
//   buzz(kind)            kind: 'tap' | 'ok' | 'error'
//   onChange(path)        the row of path must be drawn again
//   onResult(path, item)  a new state record of the item (from the answer)
//   onNoAnswer(path)      optional: a call got no answer; read the states
//   mark()                optional: a counter that only goes up. The reader
//                         of the page uses the same one for startedAt
//                         (clearResults). Default timers.now: a clock that
//                         moves back (a time sync) would keep a row waiting.
export function createRowActions(opts) {
  const timers = opts.timers
  const mark = opts.mark || (() => timers.now())
  let dead = false
  let seq = 0
  let confirm = null // { path, at, timer, scrollY }
  const calls = new Map() // path -> { phase, id, timer, error, toggle, wasOn, wantOn }
  // The ids of the calls that were still sending at destroy().
  const orphans = new Set()
  const scroll = { y: 0, anchorY: 0, lastFrameAt: -Infinity, lastDragAt: -Infinity }

  function changed(path) {
    if (!dead) opts.onChange(path)
  }

  function buzz(kind) {
    if (dead) return
    try {
      opts.buzz(kind)
    } catch (e) {
      // a buzz error must not stop the call
    }
  }

  function clearEntry(path) {
    const e = calls.get(path)
    if (!e) return false
    if (e.timer !== null) timers.clearTimeout(e.timer)
    calls.delete(path)
    return true
  }

  function cancelConfirm() {
    if (!confirm) return false
    const path = confirm.path
    timers.clearTimeout(confirm.timer)
    confirm = null
    changed(path)
    return true
  }

  function arm(row, now) {
    clearEntry(row.path)
    const path = row.path
    confirm = {
      path: path,
      at: now,
      scrollY: scroll.y,
      timer: timers.setTimeout(() => {
        if (dead || !confirm || confirm.path !== path) return
        confirm = null
        changed(path)
      }, CONFIRM_MS)
    }
    changed(path)
  }

  // The current entry of path, if it is still the call id.
  function current(path, id) {
    if (dead) return null
    const e = calls.get(path)
    return e && e.id === id && e.phase === PHASES.sending ? e : null
  }

  function fail(path, id, err) {
    const e = current(path, id)
    if (!e) return
    if (e.timer !== null) timers.clearTimeout(e.timer)
    e.timer = null
    e.phase = PHASES.error
    e.error = err && typeof err === 'object' ? err : { code: 'INTERNAL' }
    e.waitState = isNoAnswer(e.error)
    e.failedAt = mark()
    buzz('error')
    changed(path)
    if (e.waitState && opts.onNoAnswer) {
      try {
        opts.onNoAnswer(path)
      } catch (x) {
        // the row still waits; the next refresh ends it
      }
    }
  }

  function itemOf(ans) {
    return ans && ans.item && typeof ans.item === 'object' ? ans.item : null
  }

  function result(path, it) {
    try {
      opts.onResult(path, it)
    } catch (err) {
      // The call is done. The row must not stay in 'sending'.
    }
  }

  function answer(path, id, ans) {
    if (dead) {
      if (!orphans.has(id)) return
      orphans.delete(id)
      if (ans && ans.ok === true && itemOf(ans)) result(path, itemOf(ans))
      return
    }
    const e = current(path, id)
    if (!e) return
    if (ans && ans.blocked === true) {
      // The strip shows the reason: no error phase on the row.
      clearEntry(path)
      buzz('error')
      changed(path)
      return
    }
    if (!ans || ans.ok !== true) {
      fail(path, id, ans && ans.error ? ans.error : { code: 'INTERNAL' })
      return
    }
    timers.clearTimeout(e.timer)
    e.timer = null
    const it = itemOf(ans)
    if (it) result(path, it)
    if (dead) return
    const newOn = it && typeof it.on === 'boolean' ? it.on : null
    if (e.toggle && e.wasOn !== null && newOn !== null && newOn === e.wasOn) {
      e.phase = PHASES.unchanged
      buzz('error')
    } else {
      e.phase = PHASES.done
      buzz('ok')
      e.timer = timers.setTimeout(() => {
        const cur = calls.get(path)
        if (dead || cur !== e) return
        calls.delete(path)
        changed(path)
      }, DONE_MS)
    }
    changed(path)
  }

  function fire(row) {
    const path = row.path
    clearEntry(path)
    seq += 1
    const id = seq
    const wasOn = row.toggle && typeof row.on === 'boolean' ? row.on : null
    const e = {
      phase: PHASES.sending,
      id: id,
      timer: null,
      error: null,
      toggle: !!row.toggle,
      wasOn: wasOn,
      wantOn: wasOn === null ? null : !wasOn
    }
    e.timer = timers.setTimeout(() => fail(path, id, { code: 'TIMEOUT' }), CALL_TIMEOUT_MS)
    calls.set(path, e)
    changed(path)
    let p
    try {
      p = opts.send(path)
    } catch (err) {
      p = Promise.reject(err)
    }
    Promise.resolve(p).then(
      (ans) => answer(path, id, ans),
      (err) => {
        orphans.delete(id)
        fail(path, id, err)
      }
    )
  }

  // row: a row of list-model.js. source: 'touch' | 'key'.
  // blocked: a red strip shows (link.js): every call fails, so the tap sends
  // nothing. It buzzes, cancels a confirm and returns 'blocked'; the page
  // blinks the strip. A group row still opens: that sends nothing.
  // Returns what happened: 'ignored' (a touch after a drag), 'open',
  // 'blocked', 'none' (the row has no action), 'busy' (the row is sending),
  // 'armed', 'early' (second tap before CONFIRM_GAP_MS), 'waiting' (no answer
// came; the row waits for a new state), 'sent'.
  function tap(row, source, blocked) {
    if (dead || !row) return 'ignored'
    const now = timers.now()
    // The 3 s end counts by the clock too, not only by the timer: a late
    // timer must not let a tap after 3 s open the door.
    if (confirm && now - confirm.at >= CONFIRM_MS) cancelConfirm()
    if (source === 'touch' && now - scroll.lastDragAt < DRAG_TAP_GUARD_MS) return 'ignored'
    buzz('tap')
    if (confirm && (blocked || confirm.path !== row.path)) cancelConfirm()
    if (row.action === 'open') return 'open'
    if (blocked) return 'blocked'
    if (row.action !== 'call') return 'none'
    const e = calls.get(row.path)
    if (e && e.phase === PHASES.sending) return 'busy'
    if (e && e.waitState) return 'waiting'
    if (row.confirm) {
      if (!confirm) {
        arm(row, now)
        return 'armed'
      }
      if (now - confirm.at < CONFIRM_GAP_MS) return 'early'
      timers.clearTimeout(confirm.timer)
      confirm = null
    }
    fire(row)
    return 'sent'
  }

  // The scroll offset of the list (VIEW_CONTAINER scroll_frame_func yoffset).
  // A new gesture starts when no frame came for DRAG_TAP_GUARD_MS.
  function onScroll(y) {
    if (dead || typeof y !== 'number') return
    const now = timers.now()
    if (now - scroll.lastFrameAt > DRAG_TAP_GUARD_MS) scroll.anchorY = scroll.y
    scroll.lastFrameAt = now
    scroll.y = y
    if (Math.abs(y - scroll.anchorY) > DRAG_PX) scroll.lastDragAt = now
    if (confirm && Math.abs(y - confirm.scrollY) > DRAG_PX) cancelConfirm()
  }

  // The page set the scroll offset itself (the focus ring): not a drag.
  function setScroll(y) {
    if (typeof y !== 'number') return
    scroll.y = y
    scroll.anchorY = y
  }

  // A refresh came: 'error' and 'unchanged' rows show their state again.
  // startedAt: the mark() at which the read started. A row that
  // waits for a state (no answer) only stops the wait, and only if the read
  // started after the timeout: an older read can hold the state from before
  // the call. Its text stays until the next refresh or tap.
  function clearResults(startedAt) {
    for (const [path, e] of Array.from(calls.entries())) {
      if (e.phase !== PHASES.error && e.phase !== PHASES.unchanged) continue
      if (e.waitState) {
        if (typeof startedAt === 'number' && startedAt >= e.failedAt) e.waitState = false
        continue
      }
      clearEntry(path)
      changed(path)
    }
  }

  // True while a row waits for a new state (no answer).
  function waiting() {
    for (const e of calls.values()) if (e.waitState) return true
    return false
  }

  // The state of the row of path for the screen, or null.
  //   { phase: 'confirm', left, total }
  //   { phase: 'sending', wantOn }   wantOn: the new toggle state, or null
  //   { phase: 'done' } | { phase: 'unchanged' }
  //   { phase: 'error', error }
  function view(path) {
    if (confirm && confirm.path === path) {
      const left = Math.max(0, CONFIRM_MS - (timers.now() - confirm.at))
      return { phase: PHASES.confirm, left: left, total: CONFIRM_MS }
    }
    const e = calls.get(path)
    if (!e) return null
    if (e.phase === PHASES.sending) return { phase: e.phase, wantOn: e.wantOn }
    if (e.phase === PHASES.error) return { phase: e.phase, error: e.error }
    return { phase: e.phase }
  }

  // True while a row shows a moving part (a countdown ring or a spinner).
  function animating() {
    if (confirm) return true
    for (const e of calls.values()) if (e.phase === PHASES.sending) return true
    return false
  }

  function destroy() {
    dead = true
    if (confirm) timers.clearTimeout(confirm.timer)
    confirm = null
    for (const e of calls.values()) {
      if (e.timer !== null) timers.clearTimeout(e.timer)
      if (e.phase === PHASES.sending) orphans.add(e.id)
    }
    calls.clear()
  }

  return {
    tap: tap,
    cancelConfirm: cancelConfirm,
    onScroll: onScroll,
    setScroll: setScroll,
    clearResults: clearResults,
    waiting: waiting,
    view: view,
    animating: animating,
    destroy: destroy
  }
}

// The row to draw: the row of list-model.js with the state of its action.
// It does not change path, kind or rightSlot, so the screen shape stays and
// the page updates the row in place (the focus ring stays).
// Extra fields: style ('normal' | 'confirm' | 'done' | 'error'),
// ring ({ left, total } for the countdown), spin (true for the spinner).
export function displayRow(row, state) {
  const out = Object.assign({}, row, { style: 'normal', ring: null, spin: false })
  if (!state) return out
  const pill = (on) => (on === null ? 'none' : on ? 'toggle-on' : 'toggle-off')
  switch (state.phase) {
    case PHASES.confirm:
      return Object.assign(out, {
        style: 'confirm',
        name: TEXTS.tapAgain,
        nameTone: 'ink',
        sub: row.confirm,
        tone: 'ink',
        lead: '',
        right: 'none',
        iconTone: 'confirm',
        ring: { left: state.left, total: state.total }
      })
    case PHASES.sending:
      if (row.toggle && state.wantOn !== null) {
        // The pill moves at once (screens.json "group").
        return Object.assign(out, {
          sub: TEXTS.sending,
          tone: 'muted',
          lead: '',
          right: pill(state.wantOn),
          iconTone: state.wantOn ? 'on' : 'plain'
        })
      }
      return Object.assign(out, { sub: TEXTS.sending, tone: 'muted', lead: '', right: 'none', iconTone: 'plain', spin: true })
    case PHASES.done:
      return Object.assign(out, {
        style: 'done',
        sub: TEXTS.done,
        tone: 'ok',
        lead: '',
        right: row.toggle ? row.right : 'check',
        iconTone: 'ok'
      })
    case PHASES.unchanged:
      // The pill shows the state that HA returned (the old one).
      return Object.assign(out, { style: 'error', sub: TEXTS.unchanged, tone: 'bad', lead: '', iconTone: 'bad' })
    case PHASES.error:
      return Object.assign(out, {
        style: 'error',
        sub: errorText(state.error),
        tone: 'bad',
        lead: '',
        right: row.toggle ? row.right : 'x',
        iconTone: 'bad'
      })
    default:
      return out
  }
}

// The countdown ring of a confirm row: the seconds left (3, 2, 1) and the
// end angle of the arc. ARC angles: 0 is 3 o'clock (ARC doc); the arc starts
// at 12 o'clock (-90) and gets shorter as the time goes.
export function countdownOf(left, total) {
  const t = total > 0 ? total : 1
  const l = Math.max(0, Math.min(t, left))
  return { seconds: Math.max(1, Math.ceil(l / 1000)), start: -90, end: -90 + Math.round((360 * l) / t) }
}

// The spinner of a sending row: an arc of 270 degrees that turns once a
// second. span: the arc length in degrees (the first start screen uses 110,
// as spec_page.py draws it).
export const SPIN_TURN_MS = 1000
export function spinAngles(now, span) {
  const a = Math.round(((now % SPIN_TURN_MS) / SPIN_TURN_MS) * 360)
  return { start: a, end: a + (typeof span === 'number' ? span : 270) }
}
