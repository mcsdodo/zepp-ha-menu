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

// settings: the output of readSettings().
export function createHaClient({ fetch, settings }) {
  // Sends one request. Tries the first HA address, then the second, but
  // only if the fetch itself fails (no answer). An HTTP error answer comes
  // from a reachable HA, so the client does not try the next address.
  async function request(path, { method = 'GET', body } = {}) {
    const bases = /^https?:\/\//i.test(path) ? [''] : baseUrls(settings)
    if (bases.length === 0) throw haError(ERROR_CODES.NO_ADDRESS)
    const hasBody = body !== undefined
    let lastError = null
    for (const base of bases) {
      const url = base ? joinUrl(base, path) : path
      let res
      try {
        res = await fetch({
          url: url,
          method: method,
          headers: headersFor(settings, hasBody),
          body: hasBody ? JSON.stringify(body) : undefined
        })
      } catch (e) {
        lastError = haError(ERROR_CODES.NETWORK, {
          message: e && e.message ? String(e.message) : 'fetch failed'
        })
        continue
      }
      checkStatus(res)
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
  async function renderStates(template) {
    const res = await request('/api/template', { method: 'POST', body: { template: template } })
    return parseStateResult(res.body)
  }

  // M3: callService(domain, service, data) -> POST /api/services/<domain>/<service>.
  return { request: request, getMenu: getMenu, renderStates: renderStates }
}
