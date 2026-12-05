// The app session state that all pages share (SPEC.md, "Architecture";
// ha-integration/DESIGN.md 8.4, 8.7). The router destroys a page on push
// and builds it again on back, so the state lives in the app globalData.
// Each page boots it from the cache if it is the first page of the app
// session (also a page that the card opened). No @zos imports here.
//
// st (the globalData object):
//   booted: true after the first boot
//   menu:   the MENU answer with the later records merged in by id
//   link:   the connection state (link.js)
//   clock:  the time of the last CALL answer of each id (refresh.js
//           createCallClock): a CALL answer wins over an older STATES answer
//
// cache: { write(menu, at), clear() } (the page gives the localStorage).

import { initialLink, afterCall, afterCallError } from './link.js'
import { applyRecord, findItem } from './list-model.js'
import { switchOf } from './cache.js'
import { createCallClock } from './refresh.js'

// cached: the loadCache() result, or null.
export function bootSession(st, cached) {
  if (!st.booted) {
    st.booted = true
    st.menu = cached ? cached.menu : null
    st.link = initialLink(cached)
    st.clock = createCallClock()
  }
  return st
}

// The demo switch or Reset cache dropped the menu (cache.js switchOf): the
// session starts again with no menu. The next read sends MENU.
export function clearSession(st, cache) {
  st.menu = null
  st.link = initialLink(null)
  if (st.clock) st.clock.clear()
  if (cache) cache.clear()
}

export function writeSession(st, cache) {
  if (st.menu && cache) cache.write(st.menu, st.link ? st.link.at : null)
}

// The params of CALL (DESIGN.md 8.2): the id, the arev of the item in the
// menu, the ctx, and params (request_id, on, confirmed, pin, value, option,
// button). The watch sends no service name.
export function callParams(st, id, params, ctx) {
  const out = Object.assign({}, params || {})
  out.id = id
  const it = findItem(st.menu, id)
  if (it && typeof it.arev === 'string') out.arev = it.arev
  out.ctx = ctx
  return out
}

// A good CALL answer: the record of the item replaces its old record, and
// the clock keeps the time. The other items keep their age (link.js
// afterCall). Writes the cache.
export function afterCallAnswer(st, id, item, now, cache) {
  if (!st.menu || !item || typeof item !== 'object') return false
  st.menu = applyRecord(st.menu, id, item)
  if (st.clock) st.clock.mark(id, now)
  st.link = afterCall(st.link, now)
  writeSession(st, cache)
  return true
}

// A CALL error. The demo flag of the error can clear the session (8.7,
// "Demo switch"). Else the link takes the strip of the error, or
// menuLoaded false for STALE_MENU (link.js afterCallError).
// Returns true when the session was cleared.
export function afterCallFailure(st, err, cache) {
  if (switchOf(st.menu, 'error', err).clear) {
    clearSession(st, cache)
    return true
  }
  st.link = afterCallError(st.link, err)
  return false
}

// The phone options of the menu (DESIGN.md 8.1 phone block).
export function phoneOf(menu) {
  const p = menu && menu.phone && typeof menu.phone === 'object' ? menu.phone : {}
  return { demo: p.demo === true, haptics: p.haptics === true, screenOn: p.screen_on === true }
}

// The hold after "No answer" (DESIGN.md 8.5, "Hold"): opts.hold_ms of the
// menu, or undefined for the default of row-actions.js.
export function holdOf(menu) {
  const h = menu && menu.opts && menu.opts.hold_ms
  return typeof h === 'number' && h >= 0 ? h : undefined
}

// The screen-on option (DESIGN.md 8.8): apply() at the page build and again
// after a key or a tap, at most once each KEEP_AWAKE_EVERY_MS.
export const KEEP_AWAKE_MS = 300000
export const KEEP_AWAKE_EVERY_MS = 60000

// on(): the option now. apply(): setPageBrightTime and
// pauseDropWristScreenOff. now(): the clock.
export function createKeepAwake({ on, apply, now }) {
  let last = null
  return {
    // force: the page build (always apply when on).
    poke(force) {
      if (!on()) return false
      const t = now()
      if (!force && last !== null && t - last < KEEP_AWAKE_EVERY_MS && t >= last) return false
      last = t
      try {
        apply()
      } catch (e) {
        // the screen option must not stop the page
      }
      return true
    }
  }
}

// The router params of a page: a JSON string or an object. {} if there are none.
export function paramsOf(params) {
  if (!params) return {}
  if (typeof params === 'object') return params
  try {
    const p = JSON.parse(params)
    return p && typeof p === 'object' ? p : {}
  } catch (e) {
    return {}
  }
}

export function str(v) {
  return typeof v === 'string' ? v : ''
}
