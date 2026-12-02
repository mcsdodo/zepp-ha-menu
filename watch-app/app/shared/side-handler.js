// The request handler of the Side Service, without zml and without globals.
// app-side/index.js gives it the settings reader and the fetch function.

import { ERROR_CODES, haError, toPlainError } from './errors.js'
import { METHODS } from './messages.js'
import { readSettings } from './settings.js'
import { createHaClient } from './ha-client.js'
import { toWatchMenu, findItem } from './menu.js'
import { serviceOf } from './actions.js'
import { buildStateTemplate, decorateStates } from './states.js'

// getItem: (key) => string, from settingsStorage.
// fetch: the Zepp Side Service fetch shape (see ha-client.js).
export function createRequestHandler({ getItem, fetch }) {
  // The last menu that the Side Service got. STATES uses it to build the
  // template. The Side Service can restart between two requests, so STATES
  // gets the menu again if there is no copy.
  let lastMenu = null
  // The HA address that answered last. A service call goes only to it.
  let goodBase = null

  function client() {
    return createHaClient({ fetch: fetch, settings: readSettings(getItem), preferBase: goodBase })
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

  // CALL: the item at path in the menu of the Side Service, its service from
  // menu.json (actions.js), then the state of the item read again.
  // Only req.params.path is read: the watch never sends a service name.
  async function call(ha, req) {
    const params = req && req.params && typeof req.params === 'object' ? req.params : {}
    const path = typeof params.path === 'string' ? params.path : ''
    const menu = lastMenu || (await loadMenu(ha))
    const node = findItem(menu, path)
    const target = serviceOf(node)
    if (!target) {
      throw haError(ERROR_CODES.BAD_ITEM, { message: 'no action at path "' + path + '"' })
    }
    await ha.callService(target.domain, target.service, target.data)
    // The call is done. A failed read does not make it an error: an error
    // would make the operator tap again (and open the door again).
    let item = null
    try {
      const { template } = buildStateTemplate(menu, [path])
      if (template) {
        const states = decorateStates(menu, await ha.renderStates(template))
        item = Object.prototype.hasOwnProperty.call(states, path) ? states[path] : null
      }
    } catch (err) {
      item = null
    }
    return { ok: true, item: item }
  }

  // Returns a Promise with the answer data. Rejects with a plain error object
  // or with a thrown value (the caller converts it with toPlainError).
  async function handle(req) {
    const method = req && req.method
    if (method === METHODS.CALL) {
      return withClient((ha) => call(ha, req))
    }
    if (method === METHODS.MENU) {
      return withClient((ha) => menuAnswer(ha))
    }
    if (method === METHODS.STATES) {
      return withClient(async (ha) => {
        const menu = lastMenu || (await loadMenu(ha))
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

  return { handle: handle }
}
