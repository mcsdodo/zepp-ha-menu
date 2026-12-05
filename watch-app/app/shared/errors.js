// Error objects that go from the Side Service to the watch (DESIGN.md 8.6).
// They are plain objects, because an Error instance becomes {} in JSON.
// No @zos imports here.

export const ERROR_CODES = {
  // Settings, found by the Side Service with no request to HA (DESIGN.md 8.2)
  NOT_SET_UP: 'NOT_SET_UP', // no address or no token
  BAD_ADDRESS: 'BAD_ADDRESS', // an address that is not http(s)://host[:port]
  BAD_TOKEN: 'BAD_TOKEN', // the token fails the character check
  // The way to HA
  NETWORK: 'NETWORK', // fetch failed: no route, DNS, TLS
  TIMEOUT: 'TIMEOUT', // no answer in time (a fetch of the Side Service, or the CALL timer of the watch)
  // Answers of HA and of HA Menu
  AUTH: 'AUTH', // HTTP 401
  NOT_ALLOWED: 'NOT_ALLOWED', // HTTP 403: the phone user is not in the allowed users
  NO_INTEGRATION: 'NO_INTEGRATION', // HTTP 404 on /api/ha_menu/*
  UPDATE_APP: 'UPDATE_APP', // HTTP 426, or api_min above APP_API
  UPDATE_INTEGRATION: 'UPDATE_INTEGRATION', // api below APP_API_MIN
  STALE_MENU: 'STALE_MENU', // HTTP 409: the watch reads MENU again
  BAD_ITEM: 'BAD_ITEM', // 400 no_action, 410, 422 template_error or no_service
  BAD_REQUEST: 'BAD_REQUEST', // 400 bad_request
  BAD_VALUE: 'BAD_VALUE', // 422 bad_value
  CONFIRM: 'CONFIRM', // 428: the item needs a confirm now
  BUSY: 'BUSY', // 429: a call of the item still runs
  PIN_WRONG: 'PIN_WRONG', // 406
  PIN_LOCKED: 'PIN_LOCKED', // 423
  PIN_NOT_SET: 'PIN_NOT_SET', // 412
  ACTION_FAILED: 'ACTION_FAILED', // 502
  NO_HISTORY: 'NO_HISTORY', // HISTORY: 410, 422, 503
  HTTP: 'HTTP', // another status that is not 2xx
  BAD_BODY: 'BAD_BODY', // a 2xx body that is not valid JSON
  BAD_MENU: 'BAD_MENU', // a MENU answer that has not the expected shape
  UNKNOWN_METHOD: 'UNKNOWN_METHOD', // the watch sent a method that the Side Service does not know
  INTERNAL: 'INTERNAL' // a bug in the Side Service
}

// The extra fields of an error that go to the watch (DESIGN.md 4.6, 8.2).
// detail: the HA text of a 502, max 80 characters, for the logs only.
export const EXTRA_FIELDS = ['confirm', 'tries_left', 'retry_after_s', 'retry_after_ms', 'api', 'api_min', 'detail']

export function haError(code, extra) {
  return Object.assign({ code: code, message: code }, extra || {})
}

// Converts any thrown value to a plain error object. Keeps status, demo and
// the extra fields of EXTRA_FIELDS.
export function toPlainError(err) {
  if (err && typeof err === 'object' && typeof err.code === 'string' && ERROR_CODES[err.code]) {
    const out = { code: err.code, message: String(err.message || err.code) }
    if (typeof err.status === 'number') out.status = err.status
    if (typeof err.demo === 'boolean') out.demo = err.demo
    for (const f of EXTRA_FIELDS) {
      if (err[f] !== undefined && err[f] !== null) out[f] = err[f]
    }
    return out
  }
  const message = err && err.message ? String(err.message) : String(err)
  return { code: ERROR_CODES.INTERNAL, message: message }
}
