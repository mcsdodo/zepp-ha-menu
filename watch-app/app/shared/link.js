// The connection state of the app session, and what the head of a list
// screen shows: the red strip, the note line (age, loading, errors), the
// dimmed rows (SPEC.md, "States and errors"; ha-integration/DESIGN.md 8.4,
// 8.6). Pure logic, no @zos imports. The page keeps the state in the app
// globalData, so the home screen and the group screen show the same.
//
// Link state:
//   at:         time of the states (cache.js), or null
//   fromCache:  true while the states come from localStorage and no full good
//               answer came in this app session
//   menuLoaded: a MENU answer came in this app session (a cached menu is not
//               enough: the menu in HA can have changed)
//   strip:      null | 'phone' | 'ha' | 'token' | 'setup' | 'address' |
//               'allowed' | 'integration' | 'app' | 'update' (texts.js
//               stripText). Every call fails, so the rows are dimmed and a
//               tap sends nothing.
//   note:       a plain error of a read that is not a strip error (for
//               example HTTP 500), shown in red in the note line
//   bgFails:    background reads that failed in a row (DESIGN.md 8.4)

import { ERROR_CODES } from './errors.js'
import { errorText, ageText, stripText, ZML_CODES } from './texts.js'

// The age shows when the states come from the cache, or are this old.
export const AGE_SHOW_MS = 60000
// A tap on a dimmed row: the strip blinks (off, on, off, on, ...) this long.
export const BLINK_MS = 900
export const BLINK_STEP_MS = 150

const ZML_SHAKE_TIME_OUT = ZML_CODES.SHAKE_TIME_OUT
const ZML_BLE_CLOSE = ZML_CODES.BLE_CLOSE
const ZML_APP_CLOSE = ZML_CODES.APP_CLOSE
const ZML_REQUEST_TIME_OUT = ZML_CODES.REQUEST_TIME_OUT

// The strip of each error code that is not a row error (DESIGN.md 8.6):
// every later call fails too.
const CODE_STRIPS = {
  NETWORK: 'ha',
  AUTH: 'token',
  BAD_TOKEN: 'token',
  NOT_SET_UP: 'setup',
  BAD_ADDRESS: 'address',
  NOT_ALLOWED: 'allowed',
  NO_INTEGRATION: 'integration',
  UPDATE_APP: 'app',
  UPDATE_INTEGRATION: 'update'
}

// The error that the page uses when connectStatus() says false.
export const BLE_ERROR = { code: ZML_BLE_CLOSE, message: 'ble disconnect' }

export function initialLink(cache) {
  return {
    at: cache && typeof cache.at === 'number' ? cache.at : null,
    fromCache: !!cache,
    menuLoaded: false,
    strip: null,
    note: null,
    bgFails: 0
  }
}

// The strip of a read error, or the error for the note line.
// connected: connectStatus() at the time of the error. It is the fallback
// when the error has no code that is known (it is not verified that the zml
// code reaches the page .catch).
export function classify(err, connected) {
  const code = err && typeof err === 'object' ? err.code : undefined
  if (code === ZML_SHAKE_TIME_OUT || code === ZML_BLE_CLOSE || code === ZML_APP_CLOSE) {
    return { strip: 'phone', note: null }
  }
  if (code === ZML_REQUEST_TIME_OUT) {
    return connected ? { strip: null, note: { code: ERROR_CODES.TIMEOUT, message: 'no answer' } } : { strip: 'phone', note: null }
  }
  // A read with no answer in time: "HA unreachable" (DESIGN.md 8.6).
  if (code === ERROR_CODES.TIMEOUT) return { strip: 'ha', note: null }
  if (typeof code === 'string' && CODE_STRIPS[code]) return { strip: CODE_STRIPS[code], note: null }
  if (typeof code === 'string' && ERROR_CODES[code]) {
    const note = { code: code, message: String((err && err.message) || code) }
    if (typeof err.status === 'number') note.status = err.status
    return { strip: null, note: note }
  }
  if (!connected) return { strip: 'phone', note: null }
  const message = err && err.message ? String(err.message) : String(err)
  return { strip: null, note: { code: ERROR_CODES.INTERNAL, message: message } }
}

// True for STALE_MENU (HTTP 409 of STATES or CALL): the page reads MENU again.
export function isStale(err) {
  return !!err && typeof err === 'object' && err.code === ERROR_CODES.STALE_MENU
}

// A read failed (MENU, STATES), or connectStatus() is false.
// STALE_MENU: HA is reachable, but the menu of the watch is old. No strip,
// no note: the page reads MENU (menuLoaded false) at once.
export function afterError(link, err, connected) {
  if (isStale(err)) return Object.assign({}, link, { menuLoaded: false, strip: null, note: null })
  const c = classify(err, connected)
  return Object.assign({}, link, { strip: c.strip, note: c.note, bgFails: 0 })
}

// A background read (the timed refresh) failed (DESIGN.md 8.4). Its error
// shows only after BG_FAILS_SHOWN failures in a row; before that the link
// stays as it is (no strip, the note of the last foreground read stays).
// Two exceptions show at once: STALE_MENU (the page reads MENU), and an
// error that stops the refresh (refresh.js stopsRefresh): no later
// background read would come to show it.
export const BG_FAILS_SHOWN = 2
export function afterBackgroundError(link, err, connected, stops) {
  const fails = (link.bgFails || 0) + 1
  if (isStale(err) || stops || fails >= BG_FAILS_SHOWN) {
    return Object.assign(afterError(link, err, connected), { bgFails: fails })
  }
  return Object.assign({}, link, { bgFails: fails })
}

// A full good answer: a MENU with its states, or a STATES answer.
export function afterGood(link, now, isMenu) {
  return Object.assign({}, link, {
    at: now,
    fromCache: false,
    menuLoaded: link.menuLoaded || !!isMenu,
    strip: null,
    note: null,
    bgFails: 0
  })
}

// A CALL result changed one item. The other items are as old as before, so
// at stays. With no time yet (the states never came), the time of this
// result, so that the new state does not show without an age later.
export function afterCall(link, now) {
  if (typeof link.at === 'number') return link
  return Object.assign({}, link, { at: now })
}

// The strip of a CALL error, or null for an error of the row.
// Every later call fails too, so these are not row errors (DESIGN.md 8.6,
// "CALL: strip or row"): the codes of CODE_STRIPS (NETWORK: the fetch
// failed, no route, DNS, TLS), and zml codes 1, 2, 3 (shake, Bluetooth, app
// closed) 'phone'.
// A TIMEOUT stays a row error: a slow script must not block all rows, and
// HA can still run the call.
export function callErrorStrip(err) {
  const code = err && typeof err === 'object' ? err.code : undefined
  if (typeof code === 'string' && CODE_STRIPS[code]) return CODE_STRIPS[code]
  if (code === ZML_SHAKE_TIME_OUT || code === ZML_BLE_CLOSE || code === ZML_APP_CLOSE) return 'phone'
  return null
}

// A CALL error: the strip (callErrorStrip), or menuLoaded false for
// STALE_MENU (the page reads MENU again). Else the link stays.
export function afterCallError(link, err) {
  const strip = callErrorStrip(err)
  if (strip) return Object.assign({}, link, { strip: strip, note: null })
  if (isStale(err)) return Object.assign({}, link, { menuLoaded: false })
  return link
}

// The Bluetooth state changed. Lost: the phone strip. Back: the phone strip
// goes away (the page reads again; that answer sets the next state).
export function afterBle(link, connected) {
  if (!connected) return Object.assign({}, link, { strip: 'phone', note: null })
  if (link.strip === 'phone') return Object.assign({}, link, { strip: null })
  return link
}

export function showAge(link, now) {
  if (!link || typeof link.at !== 'number') return false
  return link.fromCache || now - link.at >= AGE_SHOW_MS
}

export function blinking(blinkAt, now) {
  return typeof blinkAt === 'number' && now - blinkAt >= 0 && now - blinkAt < BLINK_MS
}

// The strip is hidden in the even steps of a blink.
export function stripVisible(blinkAt, now) {
  if (!blinking(blinkAt, now)) return true
  return Math.floor((now - blinkAt) / BLINK_STEP_MS) % 2 === 1
}

// What the head of a list screen shows.
// ui: { hasMenu, loading, slow, blinkAt, pageError, demo }
//   loading: a foreground MENU or STATES request waits (a background read
//   shows nothing); slow: it waits longer than REASON_MS; pageError: a text
//   of an error in the page code, or ''; demo: phone.demo of the menu.
// t: the text function (i18n.js).
// Returns:
//   strip, stripOn: the strip text ('' for no strip), and if it shows now
//   note, noteRed:  the note line under the title (or under the strip)
//   dim:            the rows are dimmed and a tap sends nothing
//   spinner:        the first start screen (no menu): spinner and "Loading..."
//   setup:          no menu and NOT_SET_UP: the page shows the "Not set up"
//                   screen (page/setup) instead of the list
//   demo:           the demo line "Demo: nothing is sent", or ''
//   animating:      the screen changes with the time (blink)
export function headOf(link, ui, now, t) {
  const l = link || initialLink(null)
  const out = {
    strip: '',
    stripOn: true,
    note: '',
    noteRed: false,
    dim: false,
    spinner: false,
    setup: false,
    demo: ui.demo ? t('demo') : '',
    animating: false
  }
  const parts = []
  if (ui.pageError) {
    parts.push(ui.pageError)
    out.noteRed = true
  }
  if (!ui.hasMenu) {
    // First start: the reason after REASON_MS, or at once for an error.
    if (l.strip === 'setup') {
      out.setup = true
      out.note = parts.join(' - ')
      return out
    }
    let reason = ''
    if (l.strip) reason = stripText(l.strip, t)
    else if (l.note) reason = errorText(l.note, t)
    else if (ui.loading && ui.slow) reason = t('noAnswer')
    out.strip = reason
    out.spinner = !reason || (ui.loading && !ui.slow)
  } else {
    out.strip = stripText(l.strip, t)
    out.dim = !!l.strip
    if (showAge(l, now)) parts.push(ageText(now - l.at, t))
    if (ui.loading) {
      if (ui.slow) {
        parts.push(t('noAnswer'))
        out.noteRed = true
      } else {
        parts.push(t('loading'))
      }
    } else if (l.note) {
      parts.push(errorText(l.note, t))
      out.noteRed = true
    }
  }
  if (out.strip) {
    out.stripOn = stripVisible(ui.blinkAt, now)
    out.animating = blinking(ui.blinkAt, now)
  }
  out.note = parts.join(' - ')
  return out
}
