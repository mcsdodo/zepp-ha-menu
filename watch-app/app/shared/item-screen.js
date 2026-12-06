// The calls of the item screens: cover, level, select and the PIN pad
// (SPEC.md, "Item screens"; ha-integration/DESIGN.md 8.5). Pure logic with
// injected timers and requests. The pages in page/cover, page/level,
// page/select and page/pin draw. No @zos imports here.
//
// Each press of a screen is a "row" of row-actions.js, so the confirm (3 s,
// the second tap 0.6 s or more after the first), the PIN, the hold after
// "No answer", 428, 429, pending, exit and the request_id work as on a
// list row. A row carries the field of its type in params (button, value,
// option, pin). The key of a row (row.id) is the item id, or
// <item id>:<button> for a cover button, so a confirm armed on "open" is
// not the second tap of "close".

import { METHODS, CALL_TIMEOUT_MS } from './messages.js'
import { createRowActions, PHASES } from './row-actions.js'
import { findItem } from './list-model.js'
import { callParams, afterCallAnswer, afterCallFailure, holdOf, reloadMenu, reloadStates } from './session.js'
import { BLE_ERROR, isStale } from './link.js'
import { errorText, stateText } from './texts.js'
import {
  COVER_BUTTONS,
  coverButtons,
  initLevel,
  stepLevel,
  canSendLevel,
  levelText,
  levelFraction,
  selectRows,
  initPin,
  pressPin,
  clearPin,
  pinDots,
  pinErrorAction
} from './item-screens.js'

// The item page of each type that has a screen (DESIGN.md 8.11).
export const ITEM_PAGES = {
  cover: 'page/cover/index.page',
  level: 'page/level/index.page',
  select: 'page/select/index.page',
  info: 'page/history/index.page'
}
export const PIN_PAGE = 'page/pin/index.page'
export const SETUP_PAGE = 'page/setup/index.page'
export const ACTION_PAGE = 'page/action/index.page'
// A PIN, locked or wrong, and another error on the PIN screen show this
// long, then the screen goes back.
export const PIN_LEAVE_MS = 3000

function str(v) {
  return typeof v === 'string' ? v : ''
}

// { url, params } of the screen of an item (cover, level, select, info with
// history), or null.
export function screenPageOf(item) {
  if (!item || typeof item.id !== 'string') return null
  if (item.type === 'info' && item.history !== true) return null
  const url = ITEM_PAGES[item.type]
  return url ? { url: url, params: JSON.stringify({ id: item.id }) } : null
}

// { url, params } of the PIN screen for a row that returned 'pin'.
// confirmed: the confirm taps came first.
export function pinPageOf(row, confirmed) {
  const p = { id: row.item || row.id, key: row.id, confirmed: !!confirmed }
  if (row.params && typeof row.params.button === 'string') p.button = row.params.button
  return { url: PIN_PAGE, params: JSON.stringify(p) }
}

function lockedOf(item) {
  return !!item && typeof item.pin_locked === 'number' && item.pin_locked > 0
}

// The seconds of a PIN lock that are left now. pin_locked is the number of
// seconds when HA rendered the record, and the cache does not age it. The
// record is at least as old as the last read (st.link.at), so the time left
// is pin_locked minus that age. With no time, or a clock that moved back,
// the value stays as it is. A lock that this misses is safe: HA answers 423.
export function lockLeftS(item, at, now) {
  if (!lockedOf(item)) return 0
  if (typeof at !== 'number' || typeof now !== 'number' || now < at) return item.pin_locked
  return Math.max(0, Math.ceil(item.pin_locked - (now - at) / 1000))
}

// The rows of the cover buttons: [{ id, item, button, label, ... }].
// at, now: the time of the states (st.link.at) and the clock, so that the
// lock of a cached record ages (lockLeftS; the card opens the cover screen
// with no read). Without them, pin_locked counts as it is.
export function coverRows(item, t, at, now) {
  return coverButtons(item, t).map((b) => ({
    id: item.id + ':' + b.button,
    item: item.id,
    button: b.button,
    label: b.label,
    name: str(item.name),
    action: 'call',
    confirm: str(item.confirm),
    pin: item.pin === true,
    locked: lockLeftS(item, at, now) > 0,
    exit: item.exit === true,
    toggle: false,
    on: null,
    params: { button: b.button }
  }))
}

function plainRow(item, params) {
  return {
    id: item.id,
    item: item.id,
    name: str(item.name),
    action: 'call',
    confirm: '',
    pin: false,
    locked: false,
    exit: item.exit === true,
    toggle: false,
    on: null,
    params: params
  }
}

export function levelRow(item, value) {
  return plainRow(item, { value: value })
}

export function selectRow(item, option) {
  return plainRow(item, { option: option })
}

// The text of the state of an item screen from row-actions view():
// { phase, text, tone, ring }. phase null: no text.
export function statusOf(view, t) {
  if (!view) return { phase: null, text: '', sub: '', tone: 'muted', ring: null }
  switch (view.phase) {
    case PHASES.confirm:
      return { phase: view.phase, text: t('tapAgain'), sub: view.text || '', tone: 'on', ring: { left: view.left, total: view.total } }
    case PHASES.sending:
      return { phase: view.phase, text: t('sending'), sub: '', tone: 'muted', ring: null }
    case PHASES.done:
      return { phase: view.phase, text: t('done'), sub: '', tone: 'ok', ring: null }
    case PHASES.sent:
      return { phase: view.phase, text: t('sent'), sub: '', tone: 'ok', ring: null }
    case PHASES.unchanged:
      return { phase: view.phase, text: t('unchanged'), sub: '', tone: 'bad', ring: null }
    case PHASES.error:
      return { phase: view.phase, text: errorText(view.error, t), sub: '', tone: 'bad', ring: null }
    default:
      return { phase: null, text: '', sub: '', tone: 'muted', ring: null }
  }
}

// The calls of one item screen.
// opts:
//   st, cache, ctx, t, timers, newRequestId, buzz: as list-controller.js
//   id:        the item id
//   request(method, params, timeoutMs) -> Promise
//   connected() -> false when Bluetooth to the phone is lost
//   onChange() draw again
//   onExit()   a good result of an item with exit: go to the watch face
//   onPin(row) a press needs the PIN: open the PIN screen (pinPageOf)
//   onResult(item), onDone(key), onError(key, err): optional hooks
//   pendingRead: false for a screen that goes back after the result (the
//              PIN pad: the list reads at its start). Else a pending answer
//              reads the states after "sent" (DESIGN.md 8.5, "Results"), and
//              the new item goes to onResult.
export function createItemCall(opts) {
  const st = opts.st
  const timers = opts.timers
  let dead = false

  function hook(name, a, b) {
    if (dead || typeof opts[name] !== 'function') return
    opts[name](a, b)
  }

  function send(params) {
    let up = true
    try {
      up = opts.connected() !== false
    } catch (e) {
      up = true
    }
    if (!up) return Promise.reject(BLE_ERROR)
    return Promise.resolve(opts.request(METHODS.CALL, callParams(st, opts.id, params, opts.ctx), CALL_TIMEOUT_MS)).then(
      (ans) => ans,
      (err) => {
        afterCallFailure(st, err, opts.cache)
        // The arev of the item is old: read the new menu now. The row shows
        // "Menu changed"; the next press sends the new arev.
        if (isStale(err)) reloadMenu(st, opts.request, opts.ctx, opts.cache, timers.now).then(() => hook('onChange'))
        throw err
      }
    )
  }

  const actions = createRowActions({
    timers: timers,
    newRequestId: opts.newRequestId,
    holdMs: () => holdOf(st.menu),
    holds: st.holds,
    buzz: (kind) => {
      if (opts.buzz) opts.buzz(kind)
    },
    send: (key, params) => send(params),
    onChange: () => hook('onChange'),
    onResult: (key, item) => {
      afterCallAnswer(st, opts.id, item, timers.now(), opts.cache)
      hook('onResult', findItem(st.menu, opts.id))
    },
    onExit: () => hook('onExit'),
    onPending: () => {
      if (dead || opts.pendingRead === false) return
      reloadStates(st, opts.request, opts.ctx, opts.cache, timers.now).then((ok) => {
        if (!ok || dead) return
        hook('onResult', findItem(st.menu, opts.id))
        hook('onChange')
      })
    },
    onDone: (key) => hook('onDone', key),
    onError: (key, err) => hook('onError', key, err)
  })

  return {
    // The item now (with its last record), or null.
    item: () => findItem(st.menu, opts.id),
    // A press (a tap or SELECT) of a row. Returns the answer of
    // row-actions.js tap(); 'pin' opens the PIN screen.
    press(row, source) {
      if (dead || !row) return 'ignored'
      const r = actions.tap(row, source || 'key', false)
      if (r === 'pin') hook('onPin', row)
      return r
    },
    status: (key) => statusOf(actions.view(key), opts.t),
    view: (key) => actions.view(key),
    busy: (key) => {
      const v = actions.view(key)
      return !!v && v.phase === PHASES.sending
    },
    cancelConfirm: () => actions.cancelConfirm(),
    clearResults: () => actions.clearResults(),
    animating: () => actions.animating(),
    destroy() {
      dead = true
      actions.destroy()
    }
  }
}

// ---- Cover screen (M3) ----

// The big state text: the text of state or raw, and the position when known.
export function coverStateText(item, t) {
  if (!item) return ''
  const s = str(item.state) || stateText(str(item.raw), t)
  if (typeof item.position === 'number') return s ? s + ', ' + item.position + ' %' : item.position + ' %'
  return s
}

export { COVER_BUTTONS }

// ---- Level screen (M4) ----

// The level screen: the local value, UP and DOWN, SELECT sends.
// opts: as createItemCall. The value starts from the record and starts
// again from the record of each answer.
export function createLevelScreen(opts) {
  let state = null
  const call = createItemCall(
    Object.assign({}, opts, {
      onResult: (item) => {
        state = initLevel(item && item.level)
        if (opts.onResult) opts.onResult(item)
      }
    })
  )
  state = initLevel(call.item() && call.item().level)
  return {
    call: call,
    // dir: +1 (UP, +) or -1 (DOWN, -).
    step(dir) {
      if (!state || call.busy(opts.id)) return false
      state = stepLevel(state, dir)
      call.cancelConfirm()
      if (opts.onChange) opts.onChange()
      return true
    },
    // SELECT or OK: sends only a known value or a changed value.
    send(source) {
      const item = call.item()
      if (!state || !item || !canSendLevel(state)) return 'none'
      return call.press(levelRow(item, state.value), source)
    },
    view(t) {
      return {
        ok: !!state,
        text: levelText(state, t),
        fraction: levelFraction(state),
        min: state ? String(state.min) : '',
        max: state ? String(state.max) : '',
        status: call.status(opts.id)
      }
    }
  }
}

// ---- Select list (M5) ----

export function selectView(item, t) {
  return selectRows(item).map((r) => ({ option: r.option, checked: r.checked }))
}

// ---- PIN pad (M8) ----

// The PIN screen. opts: as createItemCall, plus
//   key:       the row key of the press that opened it (the item id, or
//              <item id>:<button> for a cover)
//   button:    the cover button, or ''
//   confirmed: the confirm taps came first
//   onBack()   back to the list (after a lock or another error)
// A wrong PIN clears the digits and the screen stays. A lock shows its text,
// then back. Another error shows its text for PIN_LEAVE_MS, then back. A
// good result shows "done", then back (with exit: the watch face).
export function createPinPad(opts) {
  const t = opts.t
  const timers = opts.timers
  let pin = initPin()
  let msg = ''
  let msgTone = 'bad'
  let leaveTimer = null
  let dead = false

  function changed() {
    if (!dead && opts.onChange) opts.onChange()
  }

  function leave() {
    if (leaveTimer !== null) return
    leaveTimer = timers.setTimeout(() => {
      leaveTimer = null
      if (!dead && opts.onBack) opts.onBack()
    }, PIN_LEAVE_MS)
  }

  const call = createItemCall(
    Object.assign({}, opts, {
      onChange: () => changed(),
      onPin: null,
      pendingRead: false,
      onDone: () => {
        if (!dead && opts.onBack) opts.onBack()
      },
      onError: (key, err) => {
        const what = err && err.code === 'UNCHANGED' ? 'leave' : pinErrorAction(err)
        msg = err && err.code === 'UNCHANGED' ? t('unchanged') : errorText(err, t)
        msgTone = 'bad'
        if (what === 'stay') {
          pin = clearPin(pin)
          call.clearResults()
        } else {
          leave()
        }
        changed()
      }
    })
  )

  function row() {
    const item = call.item()
    const params = { pin: pin.digits }
    if (opts.button) params.button = opts.button
    if (opts.confirmed) params.confirmed = true
    return {
      id: opts.key || opts.id,
      item: opts.id,
      name: item ? str(item.name) : '',
      action: 'call',
      confirm: '',
      pin: false,
      locked: false,
      exit: !!(item && item.exit === true),
      toggle: !!(item && item.type === 'toggle' && typeof item.on === 'boolean'),
      on: item && typeof item.on === 'boolean' ? item.on : null,
      params: params
    }
  }

  const key = () => opts.key || opts.id

  // The item is locked when the screen opens: its text, then back. The
  // lock of a cached record ages with the cache (the card opens the pad
  // with no read).
  const left = lockLeftS(call.item(), opts.st.link ? opts.st.link.at : null, timers.now())
  if (left > 0) {
    msg = errorText({ code: 'PIN_LOCKED', retry_after_s: left }, t)
    leave()
  }

  return {
    call: call,
    // key: '0' to '9', 'del' or 'ok'. Returns the answer of the press, or
    // 'digit' for a digit or delete.
    press(k, source) {
      if (dead || leaveTimer !== null) return 'ignored'
      const v = call.view(key())
      if (v && v.phase === PHASES.sending) return 'busy'
      if (v && (v.phase === PHASES.done || v.phase === PHASES.sent)) return 'ignored'
      const r = pressPin(pin, k)
      pin = r.state
      if (k !== 'ok') {
        msg = ''
        changed()
        return 'digit'
      }
      if (r.submit === null) return 'none'
      msg = ''
      // A new request_id for each OK (DESIGN.md 6.5).
      const ans = call.press(row(), source)
      changed()
      return ans
    },
    view() {
      const status = call.status(key())
      let text = msg
      let tone = msgTone
      if (!text && status.phase) {
        text = status.phase === PHASES.confirm ? status.text + ': ' + status.sub : status.text
        tone = status.tone
      }
      return { marks: pinDots(pin), count: pin.digits.length, msg: text, tone: tone, phase: status.phase }
    },
    leaving: () => leaveTimer !== null,
    destroy() {
      dead = true
      if (leaveTimer !== null) timers.clearTimeout(leaveTimer)
      leaveTimer = null
      pin = initPin()
      call.destroy()
    }
  }
}
