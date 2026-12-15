// The actions of the rows of one screen (SPEC.md, "Menu file", "States and
// errors"; DESIGN.md 8.5, 8.6, 8.8). Pure logic with
// injected timers: the page gives the globals, the tests give a fake clock.
// No @zos imports here.
//
// A tap (touch) or SELECT (key) on a row:
//   - cancels the confirm of another row
//   - group row: returns 'open' (the page opens the group screen); cover,
//     level, select and info with history: 'screen'; app: 'app'
//   - a row whose PIN is locked: 'locked', nothing opens (also a cover row:
//     its screen does not open)
//   - row with a confirm text: the first tap arms the confirm for CONFIRM_MS.
//     A second tap on the same row counts only CONFIRM_GAP_MS or more after
//     the first; an earlier tap is ignored and the confirm stays. The end of
//     CONFIRM_MS, a tap on another row, a scroll or a key move of the focus
//     ring (cancelConfirm) cancels with no call.
//   - row with a PIN: after the confirm (if any) returns 'pin'. The page
//     opens the PIN screen, which sends the call, with confirmed: true when
//     row.confirm is not empty (the confirm taps came first).
//   - else: sends CALL with a new request_id, and confirmed: true after the
//     confirm taps. The row shows 'sending' (a toggle moves its pill at
//     once). The answer gives 'done' for DONE_MS (with exit: 'done' for
//     EXIT_MS, then onExit), a pending answer gives 'sent' for DONE_MS, then
//     onPending (the page reads STATES at once). A toggle that comes back
//     with its old on gives 'unchanged' (never for a pending answer).
//   - CONFIRM (HTTP 428): the row goes into the confirm state with the text
//     of the error, as if the first tap armed it. One more tap sends with
//     confirmed: true.
//   - BUSY (HTTP 429): the row shows "still running", with no hold.
//   - no answer (CALL_TIMEOUT_MS, zml code 4, or TIMEOUT of the Side
//     Service): HA can still do the call, and a second call can cancel the
//     first on a toggle. So for the hold (opts.holdMs(), the hold_ms of the
//     menu, default NO_ANSWER_HOLD_MS) the row sends nothing: a tap returns
//     'waiting', and a refresh does not clear it. onNoAnswer asks the page to
//     read the states at once. With opts.holds (an object in the app
//     session), the hold also stays on the next page: a new page shows the
//     row as "No answer" until the hold ends.
//   - other errors: 'error' with the text of errors.js, until the next
//     refresh (clearResults) or the next tap on the row.
// buzz(kind) (optional, the haptics option): 'ok' for done, 'error' for an
// error or 'unchanged'. Never for a tap.
// retry(id) sends the call of a row in error again with the same request_id
// (TIMEOUT, NETWORK, BUSY, zml codes 1 to 4): HA does not run a call twice.
//
// A CALL error that raised a red strip (link.js callErrorStrip) is not a row
// error. The page then resolves send() with BLOCKED_ANSWER: the row goes back
// to its state, and the strip tells the reason.
//
// After destroy() no callback runs, except one: a good answer of a call that
// was still sending at destroy() gives its item to onResult, so the new state
// is not lost when the operator goes back at once.

import { CALL_TIMEOUT_MS } from './messages.js'
import { errorText, ZML_CODES } from './texts.js'

export const CONFIRM_MS = 3000
export const CONFIRM_GAP_MS = 600
export const DONE_MS = 2000
// After a good result of an item with exit, "done" shows this long, then
// the watch goes to the watch face (DESIGN.md 8.5, "Exit").
export const EXIT_MS = 1000
// The default hold after "No answer" (opts.hold_ms of the menu wins).
export const NO_ANSWER_HOLD_MS = 10000
// A scroll of more than this many px cancels a confirm, and counts as a drag.
export const DRAG_PX = 12
// Not verified: if the release of a drag also fires the click of the row
// under the finger. So a touch tap is ignored if the list moved by a drag
// this short time before.
export const DRAG_TAP_GUARD_MS = 300

// The answer of send() for a CALL error that raised a strip.
export const BLOCKED_ANSWER = { ok: false, blocked: true }

// True for an error after which HA can still do the call.
export function isNoAnswer(err) {
  const code = err && typeof err === 'object' ? err.code : undefined
  return code === 'TIMEOUT' || code === ZML_CODES.REQUEST_TIME_OUT
}

// True for an error after which a retry with the same request_id makes sense.
export function canRetry(err) {
  const code = err && typeof err === 'object' ? err.code : undefined
  return (
    code === 'TIMEOUT' ||
    code === 'NETWORK' ||
    code === 'BUSY' ||
    code === ZML_CODES.SHAKE_TIME_OUT ||
    code === ZML_CODES.BLE_CLOSE ||
    code === ZML_CODES.APP_CLOSE ||
    code === ZML_CODES.REQUEST_TIME_OUT
  )
}

export const PHASES = {
  confirm: 'confirm',
  sending: 'sending',
  done: 'done',
  sent: 'sent',
  error: 'error',
  unchanged: 'unchanged'
}

// opts:
//   timers:    { setTimeout, clearTimeout, now }
//   send(id, params) -> Promise of the CALL answer { ok, item, pending? } or
//              of BLOCKED_ANSWER. params: { request_id, on?, confirmed? };
//              the page adds arev and ctx.
//   newRequestId() -> a new request id (ctx.js makeRequestId)
//   holdMs()   optional: the hold after "no answer" (opts.hold_ms of the menu)
//   holds      optional: { <row id>: { at, until, error, on } }, the holds of the
//              app session (session.js st.holds). Only the times, the
//              error and the on that a toggle sent (for clearMoved), never
//              the other params of the call (no PIN digits).
//   buzz(kind) optional: 'ok' | 'error' (the haptics option)
//   onChange(id)        the row of id must be drawn again
//   onResult(id, item)  a new record of the item (from the answer)
//   onNoAnswer(id)      optional: a call got no answer; read the states
//   onPending(id)       optional: after 'sent': read the states now
//   onExit(id)          optional: a good result of an exit item: go to the
//                       watch face
//   onDone(id)          optional: the 'done' or 'sent' text of a row with
//                       no exit ended (an item screen goes back)
//   onError(id, error)  optional: a call ended with an error (not CONFIRM)
//                       or with 'unchanged' ({ code: 'UNCHANGED' })
// A row can carry params: { field: value } that go into the CALL as they
// are (value, option, button, pin, confirmed of an item screen).
export function createRowActions(opts) {
  const timers = opts.timers
  let dead = false
  let seq = 0
  let confirm = null // { id, at, timer, scrollY, text, on }
  const calls = new Map() // id -> entry
  // The ids of the calls that were still sending at destroy().
  const orphans = new Set()
  const scroll = { y: 0, anchorY: 0, lastFrameAt: -Infinity, lastDragAt: -Infinity }
  const holds = opts.holds && typeof opts.holds === 'object' ? opts.holds : null

  function changed(id) {
    if (!dead) opts.onChange(id)
  }

  function hook(name, id, arg) {
    if (dead || typeof opts[name] !== 'function') return
    try {
      opts[name](id, arg)
    } catch (e) {
      // a hook error must not stop the row
    }
  }

  function buzz(kind) {
    if (dead || !opts.buzz) return
    try {
      opts.buzz(kind)
    } catch (e) {
      // a buzz error must not stop the call
    }
  }

  function holdMs() {
    const v = typeof opts.holdMs === 'function' ? opts.holdMs() : null
    return typeof v === 'number' && v >= 0 ? v : NO_ANSWER_HOLD_MS
  }

  function clearEntry(id) {
    const e = calls.get(id)
    if (!e) return false
    if (e.timer !== null) timers.clearTimeout(e.timer)
    calls.delete(id)
    return true
  }

  function cancelConfirm() {
    if (!confirm) return false
    const id = confirm.id
    timers.clearTimeout(confirm.timer)
    confirm = null
    changed(id)
    return true
  }

  // The on that a toggle row shows, or null.
  function onOf(row) {
    return row.toggle && typeof row.on === 'boolean' ? row.on : null
  }

  // Arms the confirm of a row. text: the confirm text to show. on: the on
  // that the row showed at the first tap. The confirmed tap sends this on,
  // also when a background read changed the row in between: the confirm row
  // hides the pill (DESIGN.md 4.6, "Toggle service"; 8.4).
  function arm(row, now, text, on) {
    clearEntry(row.id)
    if (confirm) cancelConfirm()
    const id = row.id
    confirm = {
      id: id,
      at: now,
      scrollY: scroll.y,
      text: text,
      on: on === undefined ? onOf(row) : on,
      timer: timers.setTimeout(() => {
        if (dead || !confirm || confirm.id !== id) return
        confirm = null
        changed(id)
      }, CONFIRM_MS)
    }
    changed(id)
  }

  // The current entry of id, if it is still the call seq.
  function current(id, s) {
    if (dead) return null
    const e = calls.get(id)
    return e && e.seq === s && e.phase === PHASES.sending ? e : null
  }

  function fail(id, s, err) {
    const e = current(id, s)
    if (!e) return
    if (e.timer !== null) timers.clearTimeout(e.timer)
    e.timer = null
    const error = err && typeof err === 'object' ? err : { code: 'INTERNAL' }
    if (error.code === 'CONFIRM') {
      // HA asks for a confirm that the row did not show (DESIGN.md 8.5).
      calls.delete(id)
      const text = typeof error.confirm === 'string' && error.confirm ? error.confirm : e.row.confirm || e.row.name + '?'
      arm(e.row, timers.now(), text, e.wasOn)
      return
    }
    e.phase = PHASES.error
    e.error = error
    e.waitState = isNoAnswer(error)
    if (e.waitState) holdRow(e, id, holdMs(), null)
    buzz('error')
    changed(id)
    if (e.waitState) hook('onNoAnswer', id)
    hook('onError', id, error)
  }

  // The hold of the row e for ms. A timer, not the clock: the clock can move
  // back. h: the hold record of the app session that this restores, or null
  // for a new hold.
  function holdRow(e, id, ms, h) {
    let rec = h
    if (holds && !rec) {
      const now = timers.now()
      rec = { at: now, until: now + ms, error: e.error, on: e.wasOn }
      holds[id] = rec
    }
    e.timer = timers.setTimeout(() => {
      if (holds && holds[id] === rec) delete holds[id]
      if (dead || calls.get(id) !== e) return
      e.timer = null
      e.waitState = false
    }, ms)
  }

  // The holds of an earlier page (opts.holds): the row shows "No answer"
  // and sends nothing until the hold ends. A hold record from a clock that
  // moved back is dropped (HA answers BUSY while the call runs).
  function restoreHolds() {
    if (!holds) return
    const now = timers.now()
    for (const id of Object.keys(holds)) {
      const h = holds[id]
      const left = h && typeof h.until === 'number' && typeof h.at === 'number' && now >= h.at ? Math.min(h.until - now, holdMs()) : 0
      if (!(left > 0)) {
        delete holds[id]
        continue
      }
      seq += 1
      const e = {
        phase: PHASES.error,
        seq: seq,
        timer: null,
        error: h.error && typeof h.error === 'object' ? h.error : { code: 'TIMEOUT' },
        row: null,
        toggle: false,
        wasOn: typeof h.on === 'boolean' ? h.on : null, // for clearMoved
        wantOn: null,
        confirmed: false,
        requestId: '',
        waitState: true
      }
      calls.set(id, e)
      holdRow(e, id, left, h)
    }
  }

  function itemOf(ans) {
    return ans && ans.item && typeof ans.item === 'object' ? ans.item : null
  }

  function result(id, it) {
    try {
      opts.onResult(id, it)
    } catch (err) {
      // The call is done. The row must not stay in 'sending'.
    }
  }

  function later(e, id, ms, fn) {
    e.timer = timers.setTimeout(() => {
      if (dead || calls.get(id) !== e) return
      e.timer = null
      fn()
    }, ms)
  }

  function answer(id, s, ans) {
    if (dead) {
      if (!orphans.has(s)) return
      orphans.delete(s)
      if (ans && ans.ok === true && itemOf(ans)) result(id, itemOf(ans))
      return
    }
    const e = current(id, s)
    if (!e) return
    if (ans && ans.blocked === true) {
      // The strip shows the reason: no error phase on the row.
      clearEntry(id)
      buzz('error')
      changed(id)
      return
    }
    if (!ans || ans.ok !== true) {
      fail(id, s, ans && ans.error ? ans.error : { code: 'INTERNAL' })
      return
    }
    timers.clearTimeout(e.timer)
    e.timer = null
    const it = itemOf(ans)
    if (it) result(id, it)
    if (dead) return
    const end = () => {
      calls.delete(id)
      changed(id)
    }
    if (ans.pending === true) {
      e.phase = PHASES.sent
      buzz('ok')
      later(e, id, DONE_MS, () => {
        end()
        hook('onPending', id)
        hook('onDone', id)
      })
    } else if (e.toggle && e.wasOn !== null && it && typeof it.on === 'boolean' && it.on === e.wasOn) {
      e.phase = PHASES.unchanged
      buzz('error')
      changed(id)
      hook('onError', id, { code: 'UNCHANGED' })
      return
    } else {
      e.phase = PHASES.done
      buzz('ok')
      if (e.row.exit) {
        later(e, id, EXIT_MS, () => {
          end()
          hook('onExit', id)
        })
      } else {
        later(e, id, DONE_MS, () => {
          end()
          hook('onDone', id)
        })
      }
    }
    changed(id)
  }

  // Sends the call of row. requestId: a new id, or the id of a retry. on:
  // the on to send (the on of the confirm, or of the call that a retry sends
  // again); undefined: the on that the row shows now.
  function fire(row, confirmed, requestId, on) {
    const id = row.id
    clearEntry(id)
    seq += 1
    const s = seq
    const wasOn = !row.toggle ? null : on === undefined ? onOf(row) : on
    const e = {
      phase: PHASES.sending,
      seq: s,
      timer: null,
      error: null,
      row: row,
      toggle: !!row.toggle,
      wasOn: wasOn,
      wantOn: wasOn === null ? null : !wasOn,
      confirmed: !!confirmed,
      requestId: requestId || opts.newRequestId()
    }
    e.timer = timers.setTimeout(() => fail(id, s, { code: 'TIMEOUT' }), CALL_TIMEOUT_MS)
    calls.set(id, e)
    changed(id)
    // A toggle sends the on that it shows (DESIGN.md 4.6, "Toggle service").
    const params = {}
    if (row.params && typeof row.params === 'object') Object.assign(params, row.params)
    params.request_id = e.requestId
    if (wasOn !== null) params.on = wasOn
    if (confirmed) params.confirmed = true
    let p
    try {
      p = opts.send(id, params)
    } catch (err) {
      p = Promise.reject(err)
    }
    Promise.resolve(p).then(
      (ans) => answer(id, s, ans),
      (err) => {
        orphans.delete(s)
        fail(id, s, err)
      }
    )
  }

  // row: a row of list-model.js. source: 'touch' | 'key'.
  // blocked: a red strip shows (link.js): every call fails, so the tap sends
  // nothing; it cancels a confirm and returns 'blocked'. A group row and an
  // item screen still open: that sends nothing.
  // Returns: 'ignored' (a touch after a drag), 'open', 'screen', 'app',
  // 'locked', 'blocked', 'none', 'busy' (the row is sending), 'armed',
  // 'early' (second tap before CONFIRM_GAP_MS), 'waiting' (the hold after no
  // answer), 'pin' (open the PIN screen), 'sent'.
  function tap(row, source, blocked) {
    if (dead || !row) return 'ignored'
    const now = timers.now()
    // The 3 s end counts by the clock too, not only by the timer: a late
    // timer must not let a tap after 3 s open the door.
    if (confirm && now - confirm.at >= CONFIRM_MS) cancelConfirm()
    if (source === 'touch' && now - scroll.lastDragAt < DRAG_TAP_GUARD_MS) return 'ignored'
    if (confirm && (blocked || confirm.id !== row.id)) cancelConfirm()
    // A locked PIN opens nothing, also the screen of a cover (DESIGN.md 8.5).
    if (row.locked) return 'locked'
    if (row.action === 'open' || row.action === 'screen' || row.action === 'app') return row.action
    if (blocked) return 'blocked'
    if (row.action !== 'call') return 'none'
    const e = calls.get(row.id)
    if (e && e.phase === PHASES.sending) return 'busy'
    if (e && e.waitState) return 'waiting'
    let confirmed = false
    let on
    if (confirm && confirm.id === row.id) {
      if (now - confirm.at < CONFIRM_GAP_MS) return 'early'
      timers.clearTimeout(confirm.timer)
      on = confirm.on
      confirm = null
      confirmed = true
    } else if (row.confirm) {
      arm(row, now, row.confirm)
      return 'armed'
    }
    if (row.pin) {
      if (confirmed) changed(row.id)
      return 'pin'
    }
    fire(row, confirmed, undefined, on)
    return 'sent'
  }

  // Sends the call of a row in error again, with the same request_id.
  // Returns false when the row has no such error.
  function retry(id) {
    if (dead) return false
    const e = calls.get(id)
    // A hold of an earlier page has no row: nothing to send again.
    if (!e || !e.row || e.phase !== PHASES.error || !canRetry(e.error)) return false
    fire(e.row, e.confirmed, e.requestId, e.wasOn)
    return true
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

  // A foreground refresh came: 'error' and 'unchanged' rows show their state
  // again. A row in its hold stays, with its text. A background read does
  // not call this (DESIGN.md 8.4).
  function clearResults() {
    for (const [id, e] of Array.from(calls.entries())) {
      if (e.phase !== PHASES.error && e.phase !== PHASES.unchanged) continue
      if (e.waitState) continue
      clearEntry(id)
      changed(id)
    }
  }

  // A background read came: an 'error' or 'unchanged' text of a toggle goes
  // away when its record has another on than the call sent. Else the text
  // hides the new state, and the next tap undoes the action: a lock that
  // locked late opens (DESIGN.md 8.4). A row in its hold stays.
  // onNow(id): the on of the record now.
  function clearMoved(onNow) {
    for (const [id, e] of Array.from(calls.entries())) {
      if (e.phase !== PHASES.error && e.phase !== PHASES.unchanged) continue
      if (e.waitState || e.wasOn === null) continue
      const on = onNow(id)
      if (typeof on !== 'boolean' || on === e.wasOn) continue
      clearEntry(id)
      changed(id)
    }
  }

  // The state of the row of id for the screen, or null.
  //   { phase: 'confirm', left, total, text }
  //   { phase: 'sending', wantOn }   wantOn: the new toggle state, or null
  //   { phase: 'done' } | { phase: 'sent' } | { phase: 'unchanged' }
  //   { phase: 'error', error, retry }
  //   requestId: the request id of the call (also for a retry)
  function view(id) {
    if (confirm && confirm.id === id) {
      const left = Math.max(0, CONFIRM_MS - (timers.now() - confirm.at))
      return { phase: PHASES.confirm, left: left, total: CONFIRM_MS, text: confirm.text }
    }
    const e = calls.get(id)
    if (!e) return null
    if (e.phase === PHASES.sending) return { phase: e.phase, wantOn: e.wantOn, requestId: e.requestId }
    if (e.phase === PHASES.error) return { phase: e.phase, error: e.error, retry: canRetry(e.error), requestId: e.requestId }
    return { phase: e.phase, requestId: e.requestId }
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
      if (e.phase === PHASES.sending) orphans.add(e.seq)
    }
    calls.clear()
  }

  restoreHolds()

  return {
    tap: tap,
    retry: retry,
    cancelConfirm: cancelConfirm,
    onScroll: onScroll,
    setScroll: setScroll,
    clearResults: clearResults,
    clearMoved: clearMoved,
    view: view,
    animating: animating,
    destroy: destroy
  }
}

// The row to draw: the row of list-model.js with the state of its action.
// It does not change id, kind or rightSlot, so the screen shape stays and
// the page updates the row in place (the focus ring stays).
// Extra fields: style ('normal' | 'confirm' | 'done' | 'error'),
// ring ({ left, total } for the countdown), spin (true for the spinner).
export function displayRow(row, state, t) {
  const out = Object.assign({}, row, { style: 'normal', ring: null, spin: false })
  if (!state) return out
  const pill = (on) => (on === null ? 'none' : on ? 'toggle-on' : 'toggle-off')
  switch (state.phase) {
    case PHASES.confirm:
      return Object.assign(out, {
        style: 'confirm',
        name: t('tapAgain'),
        nameTone: 'ink',
        sub: state.text || row.confirm,
        tone: 'ink',
        lead: '',
        right: 'none',
        iconTone: 'confirm',
        ring: { left: state.left, total: state.total }
      })
    case PHASES.sending:
      if (row.toggle && state.wantOn !== null) {
        // The pill moves at once.
        return Object.assign(out, {
          sub: t('sending'),
          tone: 'muted',
          lead: '',
          right: pill(state.wantOn),
          iconTone: state.wantOn ? 'on' : 'plain'
        })
      }
      return Object.assign(out, { sub: t('sending'), tone: 'muted', lead: '', right: 'none', iconTone: 'plain', spin: true })
    case PHASES.done:
    case PHASES.sent:
      return Object.assign(out, {
        style: 'done',
        sub: t(state.phase === PHASES.sent ? 'sent' : 'done'),
        tone: 'ok',
        lead: '',
        right: row.toggle ? row.right : 'check',
        iconTone: 'ok'
      })
    case PHASES.unchanged:
      // The pill shows the state that HA returned (the old one).
      return Object.assign(out, { style: 'error', sub: t('unchanged'), tone: 'bad', lead: '', iconTone: 'bad' })
    case PHASES.error:
      return Object.assign(out, {
        style: 'error',
        sub: errorText(state.error, t),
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
  const tt = total > 0 ? total : 1
  const l = Math.max(0, Math.min(tt, left))
  return { seconds: Math.max(1, Math.ceil(l / 1000)), start: -90, end: -90 + Math.round((360 * l) / tt) }
}

// The spinner of a sending row: an arc of 270 degrees that turns once a
// second. span: the arc length in degrees.
export const SPIN_TURN_MS = 1000
export function spinAngles(now, span) {
  const a = Math.round(((now % SPIN_TURN_MS) / SPIN_TURN_MS) * 360)
  return { start: a, end: a + (typeof span === 'number' ? span : 270) }
}
