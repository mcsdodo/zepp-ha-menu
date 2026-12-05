// HTTP calls to Home Assistant. Used only by the Side Service.
//
// fetch has the Zepp Side Service shape:
//   fetch({ url, method, headers, body }) -> Promise<{ status?, body }>
// body can be a string or an object (the docs say it depends on the model).
// status can be missing. Node tests give a mock with the same shape.

import { ERROR_CODES, haError } from './errors.js'
import { baseUrls, joinUrl } from './url.js'
import { parseMenu } from './menu.js'
import { parseStateResult } from './states.js'
import { READ_FETCH_MS, READ_BUDGET_MS, SERVICE_FETCH_MS } from './messages.js'

function headersFor(settings, hasBody) {
  const headers = { Accept: 'application/json' }
  if (settings.token) headers.Authorization = 'Bearer ' + settings.token
  if (hasBody) headers['Content-Type'] = 'application/json'
  return headers
}

function checkStatus(res) {
  const status = res && typeof res.status === 'number' ? res.status : null
  if (status === null) return
  if (status === 401) throw haError(ERROR_CODES.AUTH, { status: status })
  if (status < 200 || status >= 300) throw haError(ERROR_CODES.HTTP, { status: status })
}

export function parseJsonBody(body) {
  if (typeof body !== 'string') return body
  try {
    return JSON.parse(body)
  } catch (e) {
    throw haError(ERROR_CODES.BAD_BODY)
  }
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

// settings: the output of readSettings().
// preferBase: optional, the HA address that answered the last request of
// this Side Service (see lastBase()).
// timers: { setTimeout, clearTimeout }, now(): the clock (tests give fakes).
// readMs: the time for one read fetch. budgetMs: the time for all reads of
// this client, counted from its creation (messages.js READ_BUDGET_MS).
// serviceMs: the time for the service POST.
//
// The Zepp docs list only url, method, headers and body for fetch. zml adds
// timeout: 10000, and it is not verified that the phone uses it. So the
// client has its own timer for each fetch, and also passes timeout.
// The simulator fetch honors timeout and rejects at that time, a little
// before the client timer (seen in the simulator). A rejection reads as NETWORK,
// so a slow service POST came back as "HA nedostupný". HA can still run a
// service after a timeout, so the service POST gives the fetch
// SERVICE_FETCH_EXTRA_MS more: the client timer ends first and gives TIMEOUT.
export const SERVICE_FETCH_EXTRA_MS = 3000
export function createHaClient({
  fetch,
  settings,
  preferBase,
  timers = GLOBAL_TIMERS,
  now = () => Date.now(),
  readMs = READ_FETCH_MS,
  budgetMs = READ_BUDGET_MS,
  serviceMs = SERVICE_FETCH_MS
}) {
  let lastBase = null
  const deadline = now() + budgetMs

  // Sends one request.
  // A read tries the address that answered last first (in this client, else
  // preferBase), then the other one, but only if the fetch itself fails or
  // gets no answer in time. An HTTP error answer comes from a reachable HA,
  // so the client does not try the next address.
  // once: a service POST. Only one address (see callService), its own time,
  // and no answer in time gives TIMEOUT, not NETWORK.
  // until: optional, a read ends at this clock time (now()) at the latest,
  // also before the budget ends. A read with no time left sends nothing.
  async function request(path, { method = 'GET', body, once = false, until } = {}) {
    let bases = /^https?:\/\//i.test(path) ? [''] : baseUrls(settings)
    if (bases.length === 0) throw haError(ERROR_CODES.NO_ADDRESS)
    const known = lastBase || preferBase
    if (once) {
      // The address that answered in this client (the menu GET of a CALL),
      // else the one that answered last in this Side Service, else the first.
      bases = [known && bases.indexOf(known) !== -1 ? known : bases[0]]
    } else if (known && bases.indexOf(known) > 0) {
      bases = [known].concat(bases.filter((b) => b !== known))
    }
    const hasBody = body !== undefined
    let lastError = null
    const end = typeof until === 'number' ? Math.min(deadline, until) : deadline
    for (const base of bases) {
      const ms = once ? serviceMs : Math.min(readMs, end - now())
      if (ms <= 0) {
        lastError = lastError || haError(ERROR_CODES.TIMEOUT, { message: 'no time left' })
        break
      }
      const url = base ? joinUrl(base, path) : path
      let res
      try {
        let p
        try {
          p = Promise.resolve(
            fetch({
              url: url,
              method: method,
              headers: headersFor(settings, hasBody),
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
      checkStatus(res)
      if (base) lastBase = base
      return res
    }
    throw lastError
  }

  async function getMenu() {
    const res = await request(settings.menuPath)
    return parseMenu(parseJsonBody(res.body))
  }

  // POST /api/template with one template. HA answers text/plain: the
  // rendered text. The state template renders JSON, so the result is the
  // parsed object (see states.js). The token must belong to an HA administrator.
  // until: optional, see request().
  async function renderStates(template, until) {
    const res = await request('/api/template', { method: 'POST', body: { template: template }, until: until })
    return parseStateResult(res.body)
  }

  // POST /api/services/<domain>/<service> with the data of the item.
  // domain and service are checked by the caller (actions.js SERVICE_ID).
  // One address only: a fetch can fail after HA got the request (a timeout),
  // and a second try on the other address could then open the door or switch
  // a light twice. HA answers with the list of states that changed; the
  // caller reads the state again with the template, so the body is not used.
  async function callService(domain, service, data) {
    return request('/api/services/' + domain + '/' + service, { method: 'POST', body: data || {}, once: true })
  }

  return {
    request: request,
    getMenu: getMenu,
    renderStates: renderStates,
    callService: callService,
    // The HA address that answered the last request of this client, or null.
    lastBase: () => lastBase
  }
}
