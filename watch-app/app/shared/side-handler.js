// The request handler of the Side Service, without zml and without globals.
// app-side/index.js gives it the settings reader and the fetch function.

import { ERROR_CODES, haError, toPlainError } from './errors.js'
import { METHODS } from './messages.js'
import { readSettings } from './settings.js'
import { createHaClient } from './ha-client.js'
import { toWatchMenu } from './menu.js'
import { buildStateTemplate, decorateStates } from './states.js'

// getItem: (key) => string, from settingsStorage.
// fetch: the Zepp Side Service fetch shape (see ha-client.js).
export function createRequestHandler({ getItem, fetch }) {
  // The last menu that the Side Service got. STATES uses it to build the
  // template. The Side Service can restart between two requests, so STATES
  // gets the menu again if there is no copy.
  let lastMenu = null

  function client() {
    return createHaClient({ fetch: fetch, settings: readSettings(getItem) })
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

  // Returns a Promise with the answer data. Rejects with a plain error object
  // or with a thrown value (the caller converts it with toPlainError).
  async function handle(req) {
    const method = req && req.method
    if (method === METHODS.MENU) {
      const ha = client()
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
    if (method === METHODS.STATES) {
      const ha = client()
      const menu = lastMenu || (await loadMenu(ha))
      return { states: await loadStates(ha, menu) }
    }
    throw haError(ERROR_CODES.UNKNOWN_METHOD, { message: 'unknown method ' + String(method) })
  }

  return { handle: handle }
}
