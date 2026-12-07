// Helpers of the e2e harness. LOCAL test HA only (127.0.0.1:$HA_MENU_PORT, default 8123).
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const U = 'http://127.0.0.1:' + (process.env.HA_MENU_PORT || '8123')
// The state folder of the harness (dev/README.md).
export const DEV = process.env.HA_MENU_DEV || join(homedir(), '.cache', 'zepp-ha-menu')
export const ADMIN = readFileSync(join(DEV, 'test-token'), 'utf8').trim()
export const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// A websocket client of the admin.
export async function adminWs(token = ADMIN) {
  const ws = new WebSocket(U.replace('http', 'ws') + '/api/websocket')
  const pending = new Map()
  const subs = new Map()
  let n = 0
  let authed
  const ready = new Promise((r) => (authed = r))
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data)
    if (m.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: token }))
    else if (m.type === 'auth_ok') authed(true)
    else if (m.type === 'auth_invalid') authed(false)
    else if (m.type === 'event' && subs.has(m.id)) subs.get(m.id)(m.event, m)
    else if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m)
      pending.delete(m.id)
    }
  })
  if (!(await ready)) throw new Error('ws auth failed')
  const cmd = (type, p = {}) =>
    new Promise((r) => {
      const id = ++n
      pending.set(id, r)
      ws.send(JSON.stringify(Object.assign({ id, type }, p)))
    })
  // ok result or throw
  const call = async (type, p = {}) => {
    const m = await cmd(type, p)
    if (!m.success) throw new Error(type + ': ' + JSON.stringify(m.error))
    return m.result
  }
  const subscribe = async (type, p, fn) => {
    const id = ++n
    subs.set(id, fn)
    const m = await new Promise((r) => {
      pending.set(id, r)
      ws.send(JSON.stringify(Object.assign({ id, type }, p)))
    })
    return m
  }
  const service = (domain, service, data = {}, target) =>
    call('call_service', Object.assign({ domain, service, service_data: data }, target ? { target } : {}))
  return { ws, cmd, call, subscribe, service, close: () => ws.close() }
}

export async function states(token = ADMIN) {
  const r = await fetch(U + '/api/states', { headers: { Authorization: 'Bearer ' + token } })
  const out = {}
  for (const s of await r.json()) out[s.entity_id] = s
  return out
}

// The result table.
export function makeTable() {
  const rows = []
  function check(group, name, ok, detail) {
    rows.push({ group, name, ok: !!ok, detail: ok ? '' : detail === undefined ? '' : typeof detail === 'string' ? detail : JSON.stringify(detail) })
    return !!ok
  }
  function print() {
    let fail = 0
    const w = Math.max(...rows.map((r) => (r.group + ' / ' + r.name).length), 10)
    for (const r of rows) {
      if (!r.ok) fail++
      const label = (r.group + ' / ' + r.name).padEnd(w)
      console.log((r.ok ? 'PASS ' : 'FAIL ') + label + (r.ok ? '' : '  ' + r.detail.slice(0, 400)))
    }
    console.log(`\n${rows.length - fail} pass, ${fail} fail, ${rows.length} checks`)
    return fail
  }
  return { check, print, rows }
}

// keys of obj equal (as a set) the list
export function sameKeys(obj, keys) {
  const a = Object.keys(obj || {}).sort()
  const b = [...keys].sort()
  return JSON.stringify(a) === JSON.stringify(b)
}
