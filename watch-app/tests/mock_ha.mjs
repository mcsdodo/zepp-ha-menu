// A small local mock of the HA Menu integration for the tests of HA Menu
// (ha-integration/DESIGN.md 4). Not a test file.
//
// It serves, with the Bearer token (else 401 with a text body, as HA does):
//   GET  /api/ha_menu/info            opts.info()     (default fixtures info)
//   GET  /api/ha_menu/menu            opts.menu()     (default fixtures menu)
//   GET  /api/ha_menu/states?rev=     opts.states(rev): 409 stale_menu for an old rev
//   POST /api/ha_menu/call            opts.call(body) -> { status?, body }
//   GET  /api/ha_menu/history?id=     opts.history(id): a body, or { status, body }
// Other paths: 404 with a text body (HA with no integration).
// Every request goes into calls[] (method, path, query, headers, body).
// override(path, { status, body, delayMs, type }) replaces the answer for one path.
//
// Run it alone:
//   node tests/mock_ha.mjs [port] [token]

import http from 'node:http'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

import * as fx from './fixtures/answers.mjs'

export async function startMockHa(opts = {}) {
  const token = opts.token ?? fx.TEST_TOKEN
  const info = opts.info ?? (() => fx.info())
  const menu = opts.menu ?? (() => fx.menu())
  const states = opts.states ?? ((rev) => (rev === menu().rev ? { status: 200, body: fx.states() } : { status: 409, body: { message: 'stale', code: 'stale_menu', rev: menu().rev } }))
  const call = opts.call ?? (() => ({ status: 200, body: fx.callOk() }))
  const history = opts.history ?? (() => fx.history())
  const calls = []
  const overrides = new Map()

  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      const url = new URL(req.url, 'http://mock')
      const entry = {
        method: req.method,
        path: url.pathname,
        query: Object.fromEntries(url.searchParams.entries()),
        headers: req.headers,
        authorization: req.headers.authorization ?? null,
        body: body || null
      }
      calls.push(entry)
      if (opts.printAll) console.log(new Date().toISOString() + ' ' + req.method + ' ' + req.url)

      const send = (status, payload, type = 'application/json') => {
        res.writeHead(status, { 'Content-Type': type })
        res.end(typeof payload === 'string' ? payload : JSON.stringify(payload))
      }
      const answer = (a) => send(a.status ?? 200, a.body ?? '', a.type)

      const ov = overrides.get(url.pathname)
      if (ov) {
        if (ov.delayMs) setTimeout(() => answer(ov), ov.delayMs)
        else answer(ov)
        return
      }
      if (!url.pathname.startsWith('/api/ha_menu/')) return send(404, '404: Not Found', 'text/plain')
      if (req.headers.authorization !== 'Bearer ' + token) return send(401, '401: Unauthorized', 'text/plain')
      const route = req.method + ' ' + url.pathname
      if (route === 'GET /api/ha_menu/info') return send(200, info())
      if (route === 'GET /api/ha_menu/menu') return send(200, menu())
      if (route === 'GET /api/ha_menu/states') return answer(states(url.searchParams.get('rev')))
      if (route === 'GET /api/ha_menu/history') {
        const h = history(url.searchParams.get('id'))
        return h && typeof h.status === 'number' && 'body' in h ? answer(h) : send(200, h)
      }
      if (route === 'POST /api/ha_menu/call') {
        let data
        try {
          data = JSON.parse(body || '{}')
        } catch (e) {
          return send(400, { message: 'bad json', code: 'bad_request' })
        }
        return answer(call(data))
      }
      send(404, { message: 'not installed', code: 'not_installed' })
    })
  })

  await new Promise((resolve) => server.listen(opts.port ?? 0, opts.host ?? '127.0.0.1', resolve))
  const { port } = server.address()

  return {
    url: 'http://127.0.0.1:' + port,
    port,
    token,
    calls,
    override(p, a) {
      overrides.set(p, a)
    },
    clearOverrides() {
      overrides.clear()
    },
    close() {
      server.closeAllConnections?.()
      return new Promise((resolve) => server.close(resolve))
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const port = Number(process.argv[2] || 8123)
  const token = process.argv[3] || fx.TEST_TOKEN
  const mock = await startMockHa({ port, token })
  console.log('mock HA Menu on ' + mock.url + ' (token from the command line or the test token, not printed)')
}
