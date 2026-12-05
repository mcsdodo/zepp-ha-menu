// shared/ctx.js and app.json (DESIGN.md 2, 8.2, 8.5, 8.11).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

import { watchKey, makeCtx, makeRequestId, APP_VERSION, APP_BUILD } from '../app/shared/ctx.js'
import { HEADER_FORMATS, headersFor } from '../app/shared/ha-client.js'

const APP_JSON = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app', 'app.json'), 'utf8'))

test('watchKey: FNV-1a 32 bit, 8 hex characters', () => {
  // FNV-1a 32 test vectors
  assert.equal(watchKey(''), '811c9dc5')
  assert.equal(watchKey('a'), 'e40c292c')
  assert.equal(watchKey('foobar'), 'bf9cf968')
  assert.match(watchKey('3f2a-uuid-of-a-watch'), /^[0-9a-f]{8}$/)
})

test('makeCtx: the header values pass the format check of the integration', () => {
  const c = makeCtx({ deviceSource: 10551552, uuid: 'abc' })
  assert.deepEqual(c, { src: 10551552, wid: watchKey('abc'), app: APP_VERSION, build: APP_BUILD })
  assert.ok(HEADER_FORMATS.src.test(String(c.src)))
  assert.ok(HEADER_FORMATS.wid.test(c.wid))
  assert.ok(HEADER_FORMATS.app.test(c.app))
  assert.equal(makeCtx(null).src, null)
  assert.equal(headersFor('t', makeCtx(null), false)['X-HA-Menu-Device'], undefined, 'no header for an unknown model')
})

test('makeRequestId: <wid>-<now base 36>-<6 characters>, within the pattern of DESIGN.md 4.6', () => {
  let i = 0
  const r = () => [0.1, 0.5, 0.99, 0, 0.3, 0.7][i++ % 6]
  const id = makeRequestId('9f03a1c2', 1765021600000, r)
  assert.match(id, /^9f03a1c2-[0-9a-z]+-[0-9a-z]{6}$/)
  assert.match(id, /^[A-Za-z0-9_-]{8,48}$/)
  assert.notEqual(makeRequestId('9f03a1c2', 1, Math.random), makeRequestId('9f03a1c2', 1, Math.random))
  assert.match(makeRequestId('bad', 1, Math.random), /^00000000-/)
})

test('app.json: version, the 3 deviceSource values, apiVersion, i18n (DESIGN.md 8.11)', () => {
  assert.equal(APP_JSON.app.version.name, APP_VERSION)
  assert.equal(APP_JSON.app.version.code, APP_BUILD)
  assert.ok(!/Private use/.test(APP_JSON.app.description))
  const api = APP_JSON.runtime.apiVersion
  assert.equal(api.compatible, api.minVersion)
  assert.equal(api.target, api.minVersion)
  const targets = Object.values(APP_JSON.targets)
  assert.equal(targets.length, 1)
  assert.deepEqual(
    targets[0].platforms.map((p) => [p.deviceSource, p.st, p.dw]),
    [[10551552, 'r', 480], [10551553, 'r', 480], [10551555, 'r', 480]]
  )
  assert.deepEqual(APP_JSON.i18n, { 'en-US': { appName: 'HA Menu' }, 'sk-SK': { appName: 'HA Menu' } })
  assert.equal(APP_JSON.defaultLanguage, 'en-US')
})
