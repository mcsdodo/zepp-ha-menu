// A small local Home Assistant mock for the tests of HA Menu.
//
// It serves:
//   GET  <menuPath>                    the menu (default: fixtures/menu.json), no token needed
//   POST /api/template                 needs the token; answers from opts.template(body)
//   POST /api/services/<d>/<s>         needs the token; records the call, answers
//                                      opts.service(domain, service, data) or []
// Every request goes into calls[] (method, path, authorization, body).
// override(path, { status, body, delayMs }) replaces the answer for one path.
//
// Run it alone (for the simulator in a later milestone):
//   node tests/mock_ha.mjs [port] [token]

import http from 'node:http'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const FIXTURE_MENU = path.join(HERE, 'fixtures', 'menu.json')

export async function startMockHa(opts = {}) {
  const menuText = opts.menuText ?? readFileSync(FIXTURE_MENU, 'utf8')
  const menuPath = opts.menuPath ?? '/local/garmin/menu.json'
  const token = opts.token ?? 'test-token'
  const template = opts.template ?? (() => '')
  const service = opts.service ?? (() => [])
  const calls = []
  const overrides = new Map()

  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      const url = new URL(req.url, 'http://mock')
      const call = {
        method: req.method,
        path: url.pathname,
        authorization: req.headers.authorization ?? null,
        contentType: req.headers['content-type'] ?? null,
        body: body || null
      }
      calls.push(call)
      if (opts.printAll) console.log(new Date().toISOString() + ' ' + req.method + ' ' + req.url)

      const send = (status, payload, type = 'application/json') => {
        res.writeHead(status, { 'Content-Type': type })
        res.end(typeof payload === 'string' ? payload : JSON.stringify(payload))
      }

      const ov = overrides.get(url.pathname)
      if (ov) {
        const go = () => send(ov.status ?? 200, ov.body ?? '', ov.type)
        if (ov.delayMs) setTimeout(go, ov.delayMs)
        else go()
        return
      }

      if (req.method === 'GET' && url.pathname === menuPath) {
        return send(200, menuText)
      }

      const authOk = req.headers.authorization === 'Bearer ' + token
      if (url.pathname.startsWith('/api/')) {
        if (!authOk) return send(401, '401: Unauthorized', 'text/plain')
        if (req.method === 'POST' && url.pathname === '/api/template') {
          let data = {}
          try {
            data = JSON.parse(body || '{}')
          } catch (e) {
            return send(400, { message: 'bad json' })
          }
          return send(200, String(template(data)), 'text/plain; charset=utf-8')
        }
        if (req.method === 'POST' && url.pathname.startsWith('/api/services/')) {
          const parts = url.pathname.split('/')
          let data = {}
          try {
            data = JSON.parse(body || '{}')
          } catch (e) {
            return send(400, { message: 'bad json' })
          }
          return send(200, service(parts[3], parts[4], data) ?? [])
        }
      }
      send(404, '404: Not Found', 'text/plain')
    })
  })

  await new Promise((resolve) => server.listen(opts.port ?? 0, opts.host ?? '127.0.0.1', resolve))
  const { port } = server.address()

  return {
    url: 'http://127.0.0.1:' + port,
    port,
    token,
    calls,
    override(p, answer) {
      overrides.set(p, answer)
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
  const token = process.argv[3] || 'test-token'
  const mock = await startMockHa({ port, token })
  console.log('mock HA on ' + mock.url + ' (token from the command line, not printed)')
}
