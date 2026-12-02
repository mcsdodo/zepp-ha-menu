// Error objects that go from the Side Service to the watch.
// They are plain objects, because an Error instance becomes {} in JSON.

export const ERROR_CODES = {
  NO_ADDRESS: 'NO_ADDRESS', // no valid HA address in the settings
  NETWORK: 'NETWORK', // fetch failed: no route, DNS, TLS
  TIMEOUT: 'TIMEOUT', // no answer in time (a fetch of the Side Service, or the CALL timer of the watch)
  AUTH: 'AUTH', // HTTP 401
  HTTP: 'HTTP', // other HTTP status that is not 2xx
  BAD_BODY: 'BAD_BODY', // the body is not valid JSON
  BAD_MENU: 'BAD_MENU', // menu.json has not the expected shape
  UNKNOWN_METHOD: 'UNKNOWN_METHOD', // the watch sent a method that the Side Service does not know
  BAD_ITEM: 'BAD_ITEM', // CALL: no item at the path, or the item has no valid action
  // STATES, CALL: the watch sent no menu revision, or a revision that is not
  // the one of the menu copy of the Side Service. The watch reads MENU again.
  STALE_MENU: 'STALE_MENU',
  INTERNAL: 'INTERNAL' // a bug in the Side Service
}

export function haError(code, extra) {
  return Object.assign({ code: code, message: code }, extra || {})
}

// Converts any thrown value to a plain error object.
export function toPlainError(err) {
  if (err && typeof err === 'object' && typeof err.code === 'string' && ERROR_CODES[err.code]) {
    const out = { code: err.code, message: String(err.message || err.code) }
    if (typeof err.status === 'number') out.status = err.status
    return out
  }
  const message = err && err.message ? String(err.message) : String(err)
  return { code: ERROR_CODES.INTERNAL, message: message }
}
