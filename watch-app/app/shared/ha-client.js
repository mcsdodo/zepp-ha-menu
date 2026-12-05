// HTTP calls to the HA Menu integration (ha-integration/DESIGN.md 4).
// Used only by the Side Service. No @zos imports here.
//
// fetch has the Zepp Side Service shape:
//   fetch({ url, method, headers, body, timeout }) -> Promise<{ status?, body }>
// body can be a string or an object (the docs say it depends on the model).
// status can be missing: then the answer counts as 200. Node tests give a
// mock with the same shape.
//
// Endpoints: GET /api/ha_menu/info, /menu, /states?rev=, /history?id=, and
// POST /api/ha_menu/call. The client never sends a template.

import { ERROR_CODES, haError } from './errors.js'
import { baseUrls, joinUrl } from './url.js'
import { APP_API, READ_FETCH_MS, READ_BUDGET_MS, SERVICE_FETCH_MS } from './messages.js'

export const API_BASE = '/api/ha_menu/'

// The request headers of HA Menu (DESIGN.md 4.1). A value that fails the
// format check of the integration is not sent: HA would count it as missing.
export const HEADER_FORMATS = {
  app: /^[0-9A-Za-z.+-]{1,24}$/,
  src: /^[0-9]{1,10}$/,
  wid: /^[0-9a-f]{8}$/
}

export function headersFor(token, ctx, hasBody) {
  const headers = { Accept: 'application/json', 'X-HA-Menu-Api': String(APP_API) }
  if (token) headers.Authorization = 'Bearer ' + token
  const c = ctx && typeof ctx === 'object' ? ctx : {}
  const app = c.app === undefined || c.app === null ? '' : String(c.app)
  const src = c.src === undefined || c.src === null ? '' : String(c.src)
  const wid = c.wid === undefined || c.wid === null ? '' : String(c.wid)
  if (HEADER_FORMATS.app.test(app)) headers['X-HA-Menu-App'] = app
  if (HEADER_FORMATS.src.test(src)) headers['X-HA-Menu-Device'] = src
  if (HEADER_FORMATS.wid.test(wid)) headers['X-HA-Menu-Watch'] = wid
  if (hasBody) headers['Content-Type'] = 'application/json'
  return headers
}

// The body as an object, or undefined when it is empty or not JSON.
export function readBody(body) {
  if (body === undefined || body === null || body === '') return undefined
  if (typeof body === 'object') return body
  if (typeof body !== 'string') return undefined
  try {
    return JSON.parse(body)
  } catch (e) {
    return undefined
  }
}

// The kind of a request, for the error mapping (DESIGN.md 4.6, "Mapping").
export const KINDS = { read: 'read', call: 'call', history: 'history', info: 'info' }

// The watch code of an integration code. unknown_item and not_ready depend
// on the kind (below).
const CODE_MAP = {
  bad_request: ERROR_CODES.BAD_REQUEST,
  no_action: ERROR_CODES.BAD_ITEM,
  not_allowed: ERROR_CODES.NOT_ALLOWED,
  stale_item: ERROR_CODES.STALE_MENU,
  stale_menu: ERROR_CODES.STALE_MENU,
  unknown_item: ERROR_CODES.BAD_ITEM,
  pin_wrong: ERROR_CODES.PIN_WRONG,
  pin_not_set: ERROR_CODES.PIN_NOT_SET,
  bad_value: ERROR_CODES.BAD_VALUE,
  template_error: ERROR_CODES.BAD_ITEM,
  no_service: ERROR_CODES.BAD_ITEM,
  pin_locked: ERROR_CODES.PIN_LOCKED,
  app_too_old: ERROR_CODES.UPDATE_APP,
  confirm_required: ERROR_CODES.CONFIRM,
  busy: ERROR_CODES.BUSY,
  action_failed: ERROR_CODES.ACTION_FAILED,
  no_history: ERROR_CODES.NO_HISTORY,
  history_slow: ERROR_CODES.NO_HISTORY,
  not_installed: ERROR_CODES.NO_INTEGRATION
}

// CALL: the statuses that have one code each (DESIGN.md 4.6, answers table).
const CALL_STATUS = {
  400: ERROR_CODES.BAD_REQUEST,
  403: ERROR_CODES.NOT_ALLOWED,
  406: ERROR_CODES.PIN_WRONG,
  409: ERROR_CODES.STALE_MENU,
  410: ERROR_CODES.BAD_ITEM,
  412: ERROR_CODES.PIN_NOT_SET,
  422: ERROR_CODES.BAD_VALUE,
  423: ERROR_CODES.PIN_LOCKED,
  426: ERROR_CODES.UPDATE_APP,
  428: ERROR_CODES.CONFIRM,
  429: ERROR_CODES.BUSY,
  502: ERROR_CODES.ACTION_FAILED
}
const READ_STATUS = {
  400: ERROR_CODES.BAD_REQUEST,
  403: ERROR_CODES.NOT_ALLOWED,
  409: ERROR_CODES.STALE_MENU,
  426: ERROR_CODES.UPDATE_APP
}
const HISTORY_STATUS = {
  400: ERROR_CODES.BAD_REQUEST,
  403: ERROR_CODES.NOT_ALLOWED,
  410: ERROR_CODES.NO_HISTORY,
  422: ERROR_CODES.NO_HISTORY,
  426: ERROR_CODES.UPDATE_APP,
  503: ERROR_CODES.NO_HISTORY
}

const DETAIL_MAX = 80

// The plain error of an answer that is not 2xx (DESIGN.md 4.6 "Mapping",
// 8.6). Order: 401 and 404 by status only; else the code of the body when
// the body can be read; else the status table of the kind.
export function errorOfAnswer(kind, status, body) {
  if (status === 401) return haError(ERROR_CODES.AUTH, { status: status })
  if (status === 404) return haError(ERROR_CODES.NO_INTEGRATION, { status: status })
  const data = readBody(body)
  const ha = data && typeof data === 'object' && typeof data.code === 'string' ? data.code : ''
  let code = null
  if (kind === KINDS.history && (status === 410 || status === 422 || status === 503)) {
    code = ERROR_CODES.NO_HISTORY
  } else if (ha && Object.prototype.hasOwnProperty.call(CODE_MAP, ha)) {
    code = CODE_MAP[ha]
  }
  if (!code) {
    const table = kind === KINDS.call ? CALL_STATUS : kind === KINDS.history ? HISTORY_STATUS : READ_STATUS
    code = Object.prototype.hasOwnProperty.call(table, status) ? table[status] : ERROR_CODES.HTTP
  }
  const err = haError(code, { status: status })
  if (ha) err.message = ha
  if (data && typeof data === 'object') {
    for (const f of ['tries_left', 'retry_after_s', 'retry_after_ms', 'api', 'api_min']) {
      if (typeof data[f] === 'number' && isFinite(data[f])) err[f] = data[f]
    }
    if (typeof data.confirm === 'string') err.confirm = data.confirm
    if (typeof data.detail === 'string') err.detail = data.detail.slice(0, DETAIL_MAX)
  }
  return err
}

// A fetch that gets no answer in time rejects with this marker. The fetch
// itself goes on (the runtime has no abort), and its late answer is dropped.
const LATE = { late: true }

function withTimeout(promise, ms, timers) {
  return new Promise((resolve, reject) => {
    const id = timers.setTimeout(() => reject(LATE), ms)
    promise.then(
      (v) => {
        timers.clearTimeout(id)
        resolve(v)
      },
      (e) => {
        timers.clearTimeout(id)
        reject(e)
      }
    )
  })
}

const GLOBAL_TIMERS = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id)
}

// settings: the output of settings.js readSettings().
// ctx: the ctx of the watch request (messages.js), for the headers.
// preferBase: optional, the HA address that answered the last request of
// this Side Service (see lastBase()).
// timers: { setTimeout, clearTimeout }, now(): the clock (tests give fakes).
// readMs: the time for one read fetch. budgetMs: the time for all reads of
// this client, counted from its creation (messages.js READ_BUDGET_MS).
// serviceMs: the time for POST /call.
//
// The Zepp docs list only url, method, headers and body for fetch. zml adds
// timeout: 10000, and it is not verified that the phone uses it. So the
// client has its own timer for each fetch, and also passes timeout.
// The simulator fetch honors timeout and rejects at that time, a little
// before the client timer (seen in the simulator). A rejection reads as
// NETWORK, so the POST /call gives the fetch SERVICE_FETCH_EXTRA_MS more:
// the client timer ends first and gives TIMEOUT.
export const SERVICE_FETCH_EXTRA_MS = 3000
export function createHaClient({
  fetch,
  settings,
  ctx,
  preferBase,
  timers = GLOBAL_TIMERS,
  now = () => Date.now(),
  readMs = READ_FETCH_MS,
  budgetMs = READ_BUDGET_MS,
  serviceMs = SERVICE_FETCH_MS
}) {
  let lastBase = null
  const deadline = now() + budgetMs

  // Sends one request and gives the JSON body of a 2xx answer.
  // A read tries the address that answered last first (in this client, else
  // preferBase), then the other one, but only if the fetch itself fails or
  // gets no answer in time. An HTTP answer comes from a reachable HA, so the
  // client does not try the next address.
  // once: POST /call. One address only (see call), its own time, and no
  // answer in time gives TIMEOUT, not NETWORK.
  // base: one address only (the Test of each address).
  async function request(path, { method = 'GET', body, once = false, kind = KINDS.read, base } = {}) {
    let bases = base ? [base] : baseUrls(settings)
    if (bases.length === 0) throw haError(ERROR_CODES.NOT_SET_UP)
    const known = lastBase || preferBase
    if (once) {
      bases = [known && bases.indexOf(known) !== -1 ? known : bases[0]]
    } else if (known && bases.indexOf(known) > 0) {
      bases = [known].concat(bases.filter((b) => b !== known))
    }
    const hasBody = body !== undefined
    let lastError = null
    for (const b of bases) {
      const ms = once ? serviceMs : Math.min(readMs, deadline - now())
      if (ms <= 0) {
        lastError = lastError || haError(ERROR_CODES.TIMEOUT, { message: 'no time left' })
        break
      }
      let res
      try {
        let p
        try {
          p = Promise.resolve(
            fetch({
              url: joinUrl(b, path),
              method: method,
              headers: headersFor(settings.token, ctx, hasBody),
              body: hasBody ? JSON.stringify(body) : undefined,
              timeout: once ? ms + SERVICE_FETCH_EXTRA_MS : ms
            })
          )
        } catch (e) {
          p = Promise.reject(e)
        }
        res = await withTimeout(p, ms, timers)
      } catch (e) {
        if (e === LATE) {
          lastError = haError(ERROR_CODES.TIMEOUT, { message: 'no answer in ' + ms + ' ms' })
          if (once) throw lastError
        } else {
          lastError = haError(ERROR_CODES.NETWORK, {
            message: e && e.message ? String(e.message) : 'fetch failed'
          })
        }
        continue
      }
      lastBase = b
      const status = res && typeof res.status === 'number' ? res.status : 200
      if (status < 200 || status >= 300) throw errorOfAnswer(kind, status, res && res.body)
      const data = readBody(res && res.body)
      if (!data || typeof data !== 'object') throw haError(ERROR_CODES.BAD_BODY, { status: status })
      return data
    }
    throw lastError
  }

  return {
    request: request,
    // GET /info on one address (the Settings Test), or on the addresses in order.
    info: (base) => request(API_BASE + 'info', { base: base, kind: KINDS.info }),
    menu: (base) => request(API_BASE + 'menu', { base: base }),
    states: (rev) => request(API_BASE + 'states?rev=' + encodeURIComponent(String(rev === undefined ? '' : rev))),
    history: (id) =>
      request(API_BASE + 'history?id=' + encodeURIComponent(String(id === undefined ? '' : id)), {
        kind: KINDS.history
      }),
    // POST /call. One address only: a fetch can fail after HA got the
    // request (a timeout), and a second try on the other address could
    // open the door twice. A retry of the watch with the same request_id
    // is safe: HA answers it from its replay table (DESIGN.md 4.6).
    call: (body) => request(API_BASE + 'call', { method: 'POST', body: body, once: true, kind: KINDS.call }),
    // The HA address that answered the last request of this client, or null.
    lastBase: () => lastBase
  }
}
