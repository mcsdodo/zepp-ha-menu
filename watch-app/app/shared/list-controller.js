// The logic of a list screen (the home screen and a group screen): reads,
// the timed refresh, the row actions and the session state (SPEC.md,
// "States and errors", "Timed refresh"; DESIGN.md 8.4 to
// 8.7, 8.10). Pure logic with injected timers and requests: the page
// (page/common/list-page.js) gives the @zos parts and draws. No @zos
// imports here.
//
// Reads:
//   - A foreground read (the page start, SELECT held, Bluetooth back, a
//     pending or "no answer" call, a strip error of a call) shows
//     "Loading..." and the slow note, clears the row results, and cancels a
//     confirm when its error raises a strip.
//   - A background read (the timed refresh, REFRESH_MS after the answer of
//     the last read) shows nothing while it waits, does not clear the row
//     results (except on a toggle whose on is another one now), does not
//     cancel a confirm, and shows its error only after 2 failures in a row
//     (link.js afterBackgroundError).
//   - The first read of the app session is MENU, later reads are STATES. A
//     STATES 409 (STALE_MENU) reads MENU at once.
//   - A CALL answer wins: a STATES or MENU answer drops the record of each
//     id whose CALL answer came after the read started (session clock); for
//     MENU the record of the current menu stays (session.js menuWithNewer).
//   - A STATES answer after the menu was cleared, or after a CALL
//     STALE_MENU, reads MENU at once.
//   - The demo flag and the Reset cache id of each answer and error can
//     clear the menu and the cache (cache.js switchOf).
// The timed refresh stops after the errors of refresh.js STOP_CODES and when
// Bluetooth is lost. A phone strip of an error while connectStatus() says
// true counts as a lost Bluetooth: the next setConnected(true) reads again. It starts again after SELECT held, a new page, a good
// foreground read, or Bluetooth back.
//
// opts:
//   st:        the session state (session.js)
//   groupId:   '' for the home screen, else the id of the group
//   request(method, params, timeoutMs) -> Promise of the answer
//   connected() -> false when Bluetooth to the phone is lost
//   timers:    { setTimeout, clearTimeout, now }
//   cache:     { write(menu, at), clear() }
//   ctx:       params.ctx of each request (ctx.js makeCtx)
//   t:         the text function (i18n.js)
//   newRequestId() -> a new request id
//   buzz(kind) optional: the haptics option ('ok' | 'error')
//   onChange() draw the screen again
//   onExit()   a good result of an item with exit: go to the watch face

import { METHODS, REASON_MS, READ_TIMEOUT_MS, CALL_TIMEOUT_MS } from './messages.js'
import { ERROR_CODES } from './errors.js'
import { createReader } from './reader.js'
import { createRefresh, stopsRefresh } from './refresh.js'
import { createRowActions, BLOCKED_ANSWER } from './row-actions.js'
import { buildScreen, applyStates, chipsOf, findItem } from './list-model.js'
import { switchOf, demoOf } from './cache.js'
import {
  afterGood,
  afterError,
  afterBackgroundError,
  afterBle,
  callErrorStrip,
  isStale,
  headOf,
  BLE_ERROR
} from './link.js'
import {
  clearSession,
  writeSession,
  callParams,
  afterCallAnswer,
  afterCallFailure,
  holdOf,
  menuWithNewer
} from './session.js'

export function createListController(opts) {
  const st = opts.st
  const timers = opts.timers
  const t = opts.t
  const groupId = opts.groupId || ''
  let dead = false
  let blinkAt = null
  // The read that waits: { background, start }.
  let readInfo = null
  let connected = true
  // The phone strip came from an error (zml code 1, 2 or 3) while
  // connectStatus() said true. connected is then false, so that the next
  // setConnected(true) (the clock of the page, onBleChanged) reads again.
  let phoneErr = false

  function changed() {
    if (!dead) opts.onChange()
  }

  function isConnected() {
    try {
      return opts.connected() !== false
    } catch (e) {
      return true
    }
  }

  function clearAll() {
    clearSession(st, opts.cache)
  }

  const actions = createRowActions({
    timers: timers,
    newRequestId: opts.newRequestId,
    holdMs: () => holdOf(st.menu),
    holds: st.holds,
    buzz: (kind) => {
      if (opts.buzz) opts.buzz(kind)
    },
    send: (id, params) => send(id, params),
    onChange: () => changed(),
    // No answer: HA can still do the call. Read the states at once; the row
    // sends nothing during the hold (row-actions.js).
    onNoAnswer: () => read(false),
    // A pending answer: "sent", then the states at once (DESIGN.md 8.5).
    onPending: () => read(false),
    onResult: (id, item) => {
      afterCallAnswer(st, id, item, timers.now(), opts.cache)
    },
    onExit: () => {
      if (opts.onExit) opts.onExit()
    }
  })

  const refresh = createRefresh({
    timers: timers,
    onTick: () => read(true)
  })

  const reader = createReader({
    timers: timers,
    reasonMs: REASON_MS,
    request: (kind) => {
      const params = { ctx: opts.ctx }
      if (kind === METHODS.STATES) params.rev = st.menu ? st.menu.rev : undefined
      return opts.request(kind, params, READ_TIMEOUT_MS)
    },
    onSlow: () => onSlow(),
    onAnswer: (kind, data) => onRead(kind, data),
    onError: (kind, err) => onReadError(kind, err)
  })

  // Bluetooth is lost: the phone strip, the read is dropped, the refresh stops.
  function lost() {
    connected = false
    phoneErr = false
    reader.abandon()
    readInfo = null
    st.link = afterBle(st.link, false)
    refresh.stop()
    actions.cancelConfirm()
  }

  // CALL with the id, the arev of the item and the ctx, never a service
  // name (SPEC.md, "The watch sends no service names").
  function send(id, params) {
    if (!isConnected()) {
      lost()
      blinkAt = timers.now()
      changed()
      return Promise.resolve(BLOCKED_ANSWER)
    }
    return Promise.resolve(opts.request(METHODS.CALL, callParams(st, id, params, opts.ctx), CALL_TIMEOUT_MS)).then(
      (ans) => ans,
      (err) => {
        if (dead) throw err
        if (afterCallFailure(st, err, opts.cache)) {
          // The demo switch cleared the menu: read the new menu.
          changed()
          read(false)
          return BLOCKED_ANSWER
        }
        if (callErrorStrip(err)) {
          // Every call fails (a bad token, no route to HA, no Bluetooth):
          // the strip, not a row error.
          if (stopsRefresh(err)) refresh.stop()
          if (st.link.strip === 'phone') phoneFailed()
          actions.cancelConfirm()
          blinkAt = timers.now()
          changed()
          if (!stopsRefresh(err)) read(false)
          return BLOCKED_ANSWER
        }
        // The arev of the item is old: read MENU again (afterCallError set
        // menuLoaded false).
        if (isStale(err)) read(false)
        throw err
      }
    )
  }

  // Starts a read. background: a timed read. Returns true if a read started.
  // A foreground read while a background read waits makes that read a
  // foreground read.
  function read(background) {
    if (dead) return false
    if (!isConnected()) {
      lost()
      changed()
      return false
    }
    if (reader.busy()) {
      if (!background && readInfo) readInfo.background = false
      changed()
      return false
    }
    const kind = st.menu && st.link.menuLoaded ? METHODS.STATES : METHODS.MENU
    readInfo = { background: !!background, start: timers.now() }
    if (!reader.start(kind)) {
      readInfo = null
      return false
    }
    changed()
    return true
  }

  function onRead(kind, data) {
    if (dead) return
    const info = readInfo || { background: false, start: timers.now() }
    readInfo = null
    const now = timers.now()
    const sw = switchOf(st.menu, kind, data)
    if (sw.clear) clearAll()
    if (kind === METHODS.MENU) {
      if (!data || typeof data !== 'object' || !Array.isArray(data.items)) {
        readFailed(info, { code: ERROR_CODES.BAD_MENU, message: 'no items' })
        return
      }
      // A CALL answer that came after this MENU request started wins.
      st.menu = menuWithNewer(st, data, info.start)
      st.link = afterGood(st.link, now, true)
    } else {
      if (sw.next === 'menu') {
        // The demo switch or Reset cache: this STATES answer is dropped and
        // MENU comes now.
        changed()
        read(info.background)
        return
      }
      if (!data || typeof data !== 'object' || !data.records || typeof data.records !== 'object') {
        readFailed(info, { code: ERROR_CODES.BAD_BODY, message: 'no records' })
        return
      }
      if (!st.menu) {
        // The menu was cleared while this STATES waited (the demo flag of a
        // CALL error): the answer has nothing to apply to. MENU now.
        changed()
        read(info.background)
        return
      }
      st.menu = applyStates(st.menu, data, st.clock ? st.clock.newerThan(info.start) : [])
      st.link = afterGood(st.link, now, false)
    }
    // A good foreground read ends the error and "unchanged" rows. A row in
    // its hold stays (row-actions.js). A background read keeps them, except
    // on a toggle that has another on now.
    if (!info.background) {
      actions.clearResults()
      refresh.start()
    } else {
      actions.clearMoved((id) => (findItem(st.menu, id) || {}).on)
      refresh.answered(null)
    }
    writeSession(st, opts.cache)
    changed()
    // A CALL STALE_MENU while this STATES waited: MENU now, not after
    // REFRESH_MS, so that the next tap has the new arev.
    if (!st.link.menuLoaded) read(info.background)
  }

  function onReadError(kind, err) {
    if (dead) return
    const info = readInfo || { background: false, start: timers.now() }
    readInfo = null
    readFailed(info, err)
  }

  function readFailed(info, err) {
    if (switchOf(st.menu, 'error', err).clear) clearAll()
    const now = isConnected()
    const stops = stopsRefresh(err)
    if (info.background && st.menu && st.link.strip !== 'phone') {
      st.link = afterBackgroundError(st.link, err, now, stops)
    } else {
      // A foreground read, or the background read again after a phone
      // strip (setConnected): the error replaces the strip at once.
      st.link = afterError(st.link, err, now)
      if (st.link.strip) actions.cancelConfirm()
    }
    if (st.link.strip === 'phone') {
      refresh.stop()
      phoneFailed()
    } else {
      refresh.answered(err)
    }
    changed()
    // STATES of an old menu (STALE_MENU): MENU now (afterError cleared
    // menuLoaded). A MENU never gives STALE_MENU, so this cannot loop.
    if (isStale(err)) read(info.background)
  }

  // REASON_MS with no answer. With no Bluetooth: the phone strip, and the
  // read is dropped (zml would wait until its own timeout).
  function onSlow() {
    if (dead) return
    if (!isConnected()) lost()
    changed()
  }

  // The phone strip of an error. If connectStatus() says true, the phone did
  // not answer (code 1: no shake; 3: the Zepp App is closed): the next
  // setConnected(true) reads again (DESIGN.md 8.4, "Bluetooth back").
  function phoneFailed() {
    if (!isConnected()) return
    connected = false
    phoneErr = true
  }

  function setConnected(c) {
    if (dead || c === connected) return
    if (!c) {
      lost()
      changed()
      return
    }
    connected = true
    if (phoneErr) {
      // Bluetooth was not lost: the strip stays until the answer, and the
      // read is a background read (no "Loading..." each CLOCK_MS).
      phoneErr = false
      refresh.start()
      read(true)
      changed()
      return
    }
    st.link = afterBle(st.link, true)
    refresh.start()
    read(false)
    changed()
  }

  return {
    // The page start: a foreground read.
    start() {
      connected = isConnected()
      if (!connected) {
        lost()
        changed()
        return
      }
      read(false)
    },
    // SELECT held: read now, and start the timed refresh again.
    refreshNow() {
      if (dead) return
      refresh.start()
      read(false)
    },
    setConnected: setConnected,
    // row: a row of list-model.js. Returns the answer of row-actions.js
    // tap(). 'blocked' makes the strip blink.
    tap(row, source) {
      if (dead) return 'ignored'
      const blocked = !!st.menu && !!st.link.strip
      const r = actions.tap(row, source, blocked)
      if (r === 'blocked') {
        blinkAt = timers.now()
        changed()
      }
      return r
    },
    screen() {
      return buildScreen(st.menu, groupId, t)
    },
    // The home chips (only the home screen has them).
    chips() {
      return groupId ? [] : chipsOf(st.menu)
    },
    // What the head of the screen shows (link.js headOf). pageError: the
    // text of an error in the page code, or ''.
    head(pageError) {
      const fg = reader.busy() && !(readInfo && readInfo.background)
      return headOf(
        st.link,
        {
          hasMenu: !!st.menu,
          loading: fg,
          slow: fg && reader.slow(),
          blinkAt: blinkAt,
          pageError: pageError || '',
          demo: demoOf(st.menu)
        },
        timers.now(),
        t
      )
    },
    actions: actions,
    refreshing: () => !refresh.stopped(),
    reading: () => reader.busy(),
    background: () => !!(readInfo && readInfo.background),
    destroy() {
      dead = true
      actions.destroy()
      reader.destroy()
      refresh.destroy()
    }
  }
}

export { BLE_ERROR }
