import { getText } from '@zos/i18n'
import { getDeviceInfo } from '@zos/device'
import { home } from '@zos/router'
import { setPageBrightTime, pauseDropWristScreenOff } from '@zos/display'
import { Vibrator, VIBRATOR_SCENE_SHORT_MIDDLE, VIBRATOR_SCENE_DURATION } from '@zos/sensor'
import { log as Logger } from '@zos/utils'

import { readCache, CACHE_IO } from './cache-store.js'
import { makeT } from '../../shared/i18n.js'
import { makeCtx, makeRequestId } from '../../shared/ctx.js'
import { bootSession, phoneOf, createKeepAwake, KEEP_AWAKE_MS } from '../../shared/session.js'

// The @zos parts that every page of the app needs: the session state in
// the app globalData (shared/session.js), the texts, the ctx of the
// requests, the request ids, the buzz and the screen-on option
// (ha-integration/DESIGN.md 8.2, 8.5, 8.8, 8.9).

export const logger = Logger.getLogger('ha-menu')

// The watch texts: getText of @zos/i18n reads page/i18n/<language>.po.
export const t = makeT(getText)

export const CACHE = CACHE_IO

export const TIMERS = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id),
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (id) => clearInterval(id),
  now: () => Date.now()
}

// The session state. The first page of the app session (also a page that
// the card opened) boots it from the cache.
export function session() {
  const app = getApp()
  const st = app && app._options && app._options.globalData ? app._options.globalData : {}
  if (!st.booted) bootSession(st, readCache())
  return st
}

let ctxValue = null

// params.ctx of each request: deviceSource, watch key, app version.
export function ctx() {
  if (!ctxValue) {
    let info = null
    try {
      info = getDeviceInfo()
    } catch (e) {
      info = null
    }
    ctxValue = makeCtx(info)
  }
  return ctxValue
}

export function newRequestId() {
  return makeRequestId(ctx().wid, Date.now())
}

// The request of a BasePage page: (method, params, timeoutMs) -> Promise.
export function requester(page) {
  return (method, params, timeout) => page.request({ method: method, params: params }, { timeout: timeout })
}

let vibrator = null

// The haptics option (DESIGN.md 8.8): a buzz only for a result, only when
// the option is on. 'ok': short; 'error': longer.
export function buzzer(st) {
  return (kind) => {
    if (!phoneOf(st.menu).haptics) return
    try {
      if (!vibrator) vibrator = new Vibrator()
      vibrator.stop()
      vibrator.start({ mode: kind === 'ok' ? VIBRATOR_SCENE_SHORT_MIDDLE : VIBRATOR_SCENE_DURATION })
    } catch (e) {
      logger.log('buzz: ' + (e && e.message))
    }
  }
}

// The screen-on option (DESIGN.md 8.8): the page calls poke(true) at build,
// and poke() after each key or tap (at most once each 60 s). A redraw with
// no key and no tap calls sync(): it applies only when the option became true.
export function keepAwake(st) {
  return createKeepAwake({
    on: () => phoneOf(st.menu).screenOn,
    now: () => Date.now(),
    apply: () => {
      setPageBrightTime({ brightTime: KEEP_AWAKE_MS })
      pauseDropWristScreenOff({ duration: KEEP_AWAKE_MS })
    }
  })
}

// Exit after the action (DESIGN.md 8.5, "Exit"): the watch face.
export function goWatchFace() {
  try {
    home()
  } catch (e) {
    logger.log('home: ' + (e && e.message))
  }
}

export function messageOf(e) {
  return e && e.message ? String(e.message) : String(e)
}

// The options of shared/item-screen.js createItemCall for an item screen.
// page: the BasePage page (for request). extra: the hooks of the page.
export function itemDeps(page, id, connected, extra) {
  const st = session()
  return Object.assign(
    {
      st: st,
      id: id,
      timers: TIMERS,
      cache: CACHE,
      ctx: ctx(),
      t: t,
      newRequestId: newRequestId,
      request: requester(page),
      connected: connected,
      buzz: buzzer(st),
      onExit: () => goWatchFace()
    },
    extra || {}
  )
}
