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
//   holds:  the hold after "No answer" of each row id (row-actions.js
//           opts.holds), so that it stays on the next page
//
// cache: { write(menu, at), clear() } (the page gives the localStorage).

import { initialLink, afterCall, afterCallError, afterGood } from './link.js'
import { METHODS, READ_TIMEOUT_MS } from './messages.js'
import { applyRecord, applyStates, findItem } from './list-model.js'
import { switchOf } from './cache.js'
import { createCallClock } from './refresh.js'

// cached: the loadCache() result, or null.
export function bootSession(st, cached) {
  if (!st.booted) {
    st.booted = true
    st.menu = cached ? cached.menu : null
    st.link = initialLink(cached)
    st.clock = createCallClock()
    st.holds = {}
  }
  return st
}

// The demo switch or Reset cache dropped the menu (cache.js switchOf): the
// session starts again with no menu. The next read sends MENU.
export function clearSession(st, cache) {
  st.menu = null
  st.link = initialLink(null)
  if (st.clock) st.clock.clear()
  // In place: the controllers of the open page keep this object.
  if (st.holds) for (const k of Object.keys(st.holds)) delete st.holds[k]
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

// A new MENU answer with the records of the ids whose CALL answer came after
// the MENU request started (DESIGN.md 8.4, "A CALL answer wins"): for these
// ids the record of the current menu stays, the static fields (arev) come
// from the new menu. start: the time the MENU request started. Call it after
// a clear of the session (clearSession): then nothing stays.
export function menuWithNewer(st, data, start) {
  const out = Object.assign({}, data)
  const ids = st.clock && st.menu ? st.clock.newerThan(start) : []
  if (!ids.length) return out
  const records = {}
  for (const id of ids) {
    const old = findItem(st.menu, id)
    const now = findItem(out, id)
    if (old && now && old.type === now.type) records[id] = old
  }
  return applyStates(out, { records: records })
}

// One MENU read after a STALE_MENU answer on a page that has no reader (an
// item screen, the action screen of the card), so that the next call has
// the new arev (SPEC.md, "Menu revision"). The answer goes into the session
// and the cache. request(method, params, timeoutMs) -> Promise. Resolves
// true when the new menu came; an error resolves false.
export function reloadMenu(st, request, ctx, cache, now) {
  const start = now()
  let p
  try {
    p = Promise.resolve(request(METHODS.MENU, { ctx: ctx }, READ_TIMEOUT_MS))
  } catch (e) {
    p = Promise.reject(e)
  }
  return p.then(
    (data) => {
      if (!data || typeof data !== 'object' || !Array.isArray(data.items)) return false
      if (switchOf(st.menu, 'MENU', data).clear) clearSession(st, cache)
      st.menu = menuWithNewer(st, data, start)
      st.link = afterGood(st.link, now(), true)
      writeSession(st, cache)
      return true
    },
    () => false
  )
}

// One STATES read on a page that has no reader (an item screen), after a
// pending CALL answer (DESIGN.md 8.5, "Results"): the page reads the states
// at once. With no menu of this app session, a STATES 409 or a demo switch,
// it reads MENU (reloadMenu). Resolves true when new states came.
export function reloadStates(st, request, ctx, cache, now) {
  if (!st.menu || !st.link || !st.link.menuLoaded) return reloadMenu(st, request, ctx, cache, now)
  const start = now()
  let p
  try {
    p = Promise.resolve(request(METHODS.STATES, { rev: st.menu.rev, ctx: ctx }, READ_TIMEOUT_MS))
  } catch (e) {
    p = Promise.reject(e)
  }
  return p.then(
    (data) => {
      if (!data || typeof data !== 'object' || !data.records || typeof data.records !== 'object') return false
      const sw = switchOf(st.menu, 'STATES', data)
      if (sw.clear) clearSession(st, cache)
      if (sw.next === 'menu' || !st.menu) return reloadMenu(st, request, ctx, cache, now)
      st.menu = applyStates(st.menu, data, st.clock ? st.clock.newerThan(start) : [])
      st.link = afterGood(st.link, now(), false)
      writeSession(st, cache)
      return true
    },
    (err) => {
      if (err && typeof err === 'object' && err.code === 'STALE_MENU') return reloadMenu(st, request, ctx, cache, now)
      return false
    }
  )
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
  // The option at the last poke or sync.
  let wasOn = false

  function run(t) {
    last = t
    try {
      apply()
    } catch (e) {
      // the screen option must not stop the page
    }
  }

  return {
    // A key or a tap. force: the page build (always apply when on).
    poke(force) {
      wasOn = on()
      if (!wasOn) return false
      const t = now()
      if (!force && last !== null && t - last < KEEP_AWAKE_EVERY_MS && t >= last) return false
      run(t)
      return true
    },
    // A redraw with no key and no tap (a new answer, a clock tick): applies
    // only when the option became true since the last poke or sync (the
    // option is known after the first answer). It never applies again while
    // the option stays true, so the screen can turn off 5 min after the last
    // key or tap.
    sync() {
      const o = on()
      const edge = o && !wasOn
      wasOn = o
      if (!edge) return false
      run(now())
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
