// The request handler of the Side Service, without zml and without globals.
// app-side/index.js gives it the settings reader and the fetch function.

import { ERROR_CODES, haError, toPlainError } from './errors.js'
import {
  METHODS,
  CALL_SEND_LIMIT_MS,
  CALL_TIMEOUT_MS,
  CALL_ANSWER_MARGIN_MS,
  TOGGLE_POLL_MS,
  TOGGLE_SETTLE_MS
} from './messages.js'
import { readSettings } from './settings.js'
import { createHaClient } from './ha-client.js'
import { toWatchMenu, findItem } from './menu.js'
import { serviceOf } from './actions.js'
import { buildStateTemplate, decorateStates } from './states.js'
import { runSettingsTest } from './settings-test.js'

// getItem: (key) => string, from settingsStorage.
// fetch: the Zepp Side Service fetch shape (see ha-client.js).
// timers, now: optional, for the tests (ha-client.js).
export function createRequestHandler({ getItem, fetch, timers, now }) {
  const clock = now || (() => Date.now())
  const sleepTimers = timers || { setTimeout: (fn, ms) => setTimeout(fn, ms) }
  const sleep = (ms) => new Promise((resolve) => sleepTimers.setTimeout(resolve, ms))
  // The last menu that the Side Service got. STATES uses it to build the
  // template. The Side Service can restart between two requests, so STATES
  // gets the menu again if there is no copy.
  let lastMenu = null
  // The HA address that answered last. A service call goes only to it.
  let goodBase = null

  function client() {
    const opts = { fetch: fetch, settings: readSettings(getItem), preferBase: goodBase, now: clock }
    if (timers) opts.timers = timers
    return createHaClient(opts)
  }

  // Keeps the address that answered, also when a later step fails.
  async function withClient(fn) {
    const ha = client()
    try {
      return await fn(ha)
    } finally {
      if (ha.lastBase()) goodBase = ha.lastBase()
    }
  }

  async function loadMenu(ha) {
    lastMenu = await ha.getMenu()
    return lastMenu
  }

  // One POST /api/template for all states. Returns { path: record }.
  async function loadStates(ha, menu) {
    const { template } = buildStateTemplate(menu)
    if (!template) return {}
    const result = await ha.renderStates(template)
    return decorateStates(menu, result)
  }

  // The params of a request, or {}.
  function paramsOf(req) {
    return req && req.params && typeof req.params === 'object' ? req.params : {}
  }

  // The watch must show the same menu.json as menu, the copy that the Side
  // Service uses for this request (messages.js: rev). A missing rev (a watch
  // cache from before the revision) is refused too.
  function checkRev(menu, params) {
    if (typeof params.rev !== 'string' || params.rev !== menu.rev) {
      throw haError(ERROR_CODES.STALE_MENU, { message: 'the watch menu is not the menu of the Side Service' })
    }
  }

  // CALL: the item at path in the menu of the Side Service, its service from
  // menu.json (actions.js), then the state of the item read again.
  // The watch sends the path and the menu revision, never a service name.
  async function call(ha, req, start) {
    const params = paramsOf(req)
    const path = typeof params.path === 'string' ? params.path : ''
    const menu = lastMenu || (await loadMenu(ha))
    checkRev(menu, params)
    const node = findItem(menu, path)
    const target = serviceOf(node)
    if (!target) {
      throw haError(ERROR_CODES.BAD_ITEM, { message: 'no action at path "' + path + '"' })
    }
    // If the menu GET (after a restart of the Side Service) took long, the
    // service is not sent: the watch would show "Bez odpovede" and the door
    // would open later (messages.js, CALL_SEND_LIMIT_MS).
    if (clock() - start > CALL_SEND_LIMIT_MS) {
      throw haError(ERROR_CODES.TIMEOUT, { message: 'too late to send the service' })
    }
    await ha.callService(target.domain, target.service, target.data)
    // The call is done. A failed read does not make it an error: an error
    // would make the operator tap again (and open the door again). For the
    // same reason the read ends in time for the answer to reach the watch
    // before its CALL timer ends; with no time left, there is no read.
    // A toggle with params.on (the state that the watch shows) is read again
    // until its state is not params.on (messages.js TOGGLE_POLL_MS).
    let item = null
    const until = start + CALL_TIMEOUT_MS - CALL_ANSWER_MARGIN_MS
    const was = node.type === 'toggle' && typeof params.on === 'boolean' ? params.on : null
    const settleEnd = Math.min(until, clock() + TOGGLE_SETTLE_MS)
    try {
      const { template } = buildStateTemplate(menu, [path])
      while (template && until > clock()) {
        const states = decorateStates(menu, await ha.renderStates(template, until))
        item = Object.prototype.hasOwnProperty.call(states, path) ? states[path] : null
        if (was === null || !item || item.on !== was) break
        if (clock() + TOGGLE_POLL_MS >= settleEnd) break
        await sleep(TOGGLE_POLL_MS)
      }
    } catch (err) {
      // a later read failed: keep the item of the last good read
    }
    return { ok: true, item: item }
  }

  // Returns a Promise with the answer data. Rejects with a plain error object
  // or with a thrown value (the caller converts it with toPlainError).
  async function handle(req) {
    const method = req && req.method
    const start = clock()
    if (method === METHODS.CALL) {
      return withClient((ha) => call(ha, req, start))
    }
    if (method === METHODS.MENU) {
      return withClient((ha) => menuAnswer(ha))
    }
    if (method === METHODS.STATES) {
      return withClient(async (ha) => {
        const menu = lastMenu || (await loadMenu(ha))
        // States of another menu.json would show on the wrong rows.
        checkRev(menu, paramsOf(req))
        return { states: await loadStates(ha, menu) }
      })
    }
    throw haError(ERROR_CODES.UNKNOWN_METHOD, { message: 'unknown method ' + String(method) })
  }

  // MENU: the menu, and its states in one template request.
  async function menuAnswer(ha) {
    const menu = await loadMenu(ha)
    // The menu is useful without states: a failed template does not hide
    // the rows. The watch shows the error and the rows with no state.
    try {
      const states = await loadStates(ha, menu)
      return toWatchMenu(menu, states)
    } catch (err) {
      const answer = toWatchMenu(menu, null)
      answer.error = toPlainError(err)
      return answer
    }
  }

  // The Test button of the Settings App (settings-test.js). It reads the
  // menu again, also for the next STATES.
  function test() {
    return withClient((ha) =>
      runSettingsTest({
        getMenu: () => loadMenu(ha),
        renderStates: (template) => ha.renderStates(template)
      })
    )
  }

  return { handle: handle, test: test }
}
