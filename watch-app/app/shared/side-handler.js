// The request handler of the Side Service, without zml and without globals.
// app-side/index.js gives it the settings reader and the fetch function.

import { ERROR_CODES, haError } from './errors.js'
import { METHODS } from './messages.js'
import { readSettings } from './settings.js'
import { createHaClient } from './ha-client.js'
import { toWatchMenu } from './menu.js'

// getItem: (key) => string, from settingsStorage.
// fetch: the Zepp Side Service fetch shape (see ha-client.js).
export function createRequestHandler({ getItem, fetch }) {
  function client() {
    return createHaClient({ fetch: fetch, settings: readSettings(getItem) })
  }

  // Returns a Promise with the answer data. Rejects with a plain error object
  // or with a thrown value (the caller converts it with toPlainError).
  async function handle(req) {
    const method = req && req.method
    if (method === METHODS.MENU) {
      const menu = await client().getMenu()
      return toWatchMenu(menu)
    }
    throw haError(ERROR_CODES.UNKNOWN_METHOD, { message: 'unknown method ' + String(method) })
  }

  return { handle: handle }
}
