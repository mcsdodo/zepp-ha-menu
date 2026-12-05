// The support text of the Settings App (ha-integration/DESIGN.md 8.3,
// "Support text"). The Side Service writes it after each Test and after
// each watch request that failed. The user copies it by hand. It has no
// address, no token and no names: only versions, the watch model number,
// error codes and HTTP statuses. It is in English in all languages: it is
// for the person who gives support. No @zos imports here.
//
//   HA Menu app 1.0.0 (API 1), watch 10551552
//   Integration 1.0.0 (API 1, min 1)
//   Last error: NOT_ALLOWED (HTTP 403)
//   Test: address 1 OK, address 2 NETWORK

import { APP_API } from './messages.js'

const SAFE = /^[0-9A-Za-z._+-]{1,24}$/

function safe(v) {
  const t = v === undefined || v === null ? '' : String(v)
  return SAFE.test(t) ? t : '?'
}

function int(v) {
  return typeof v === 'number' && isFinite(v) ? String(Math.floor(v)) : '?'
}

// info: { ctx, integration: { integration, api, api_min } | null,
//         lastError: { code, status? } | null,
//         test: [{ n, code }] | null }   code 'OK' for a good address
export function supportText(info) {
  const i = info || {}
  const ctx = i.ctx || {}
  const lines = []
  lines.push('HA Menu app ' + safe(ctx.app) + ' (API ' + APP_API + '), watch ' + safe(ctx.src))
  const g = i.integration
  lines.push(g ? 'Integration ' + safe(g.integration) + ' (API ' + int(g.api) + ', min ' + int(g.api_min) + ')' : 'Integration ?')
  const e = i.lastError
  if (e && typeof e.code === 'string') {
    lines.push('Last error: ' + safe(e.code) + (typeof e.status === 'number' ? ' (HTTP ' + e.status + ')' : ''))
  } else {
    lines.push('Last error: none')
  }
  if (Array.isArray(i.test) && i.test.length) {
    lines.push('Test: ' + i.test.map((t) => 'address ' + int(t.n) + ' ' + safe(t.code)).join(', '))
  } else {
    lines.push('Test: not run')
  }
  return lines.join('\n')
}
