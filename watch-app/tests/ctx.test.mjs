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

// The 13 round 480 x 480 watches with API_LEVEL 3.0 or higher (SPEC.md
// "Goal", DESIGN.md 8.11), with the deviceSource values of the Zeus CLI
// device data. The T-Rex 3 Pro 48mm is first: the reference watch.
const MODELS = [
  ['trex3pro48', [10551552, 10551553, 10551555]],
  ['trex3', [8716544, 8716545, 8716547]],
  ['trexultra2', [10879232, 10879233, 10879235]],
  ['cheetahpro', [8126720, 8126721]],
  ['cheetahprokk', [8126727]],
  ['cheetah2ultra', [9978112, 9978113]],
  ['balance', [8519936, 8519937, 8519939]],
  ['balance2', [9568512, 9568513, 9568515]],
  ['balance2xt', [10486016, 10486017, 10486019]],
  ['balance3', [11141376, 11141377, 11141379]],
  ['balance3ti', [11145472, 11145473, 11145475]],
  ['balanceultra', [11075840, 11075841, 11092224, 11092225]],
  ['activemax', [10813697, 10813699]]
]

test('app.json: version, the deviceSource values of the 13 watches, apiVersion 3.0, i18n (DESIGN.md 8.11)', () => {
  assert.equal(APP_JSON.app.version.name, APP_VERSION)
  assert.equal(APP_JSON.app.version.code, APP_BUILD)
  assert.ok(!/Private use/.test(APP_JSON.app.description))
  const api = APP_JSON.runtime.apiVersion
  assert.equal(api.minVersion, '3.0')
  assert.equal(api.compatible, api.minVersion)
  assert.equal(api.target, api.minVersion)
  const targets = Object.values(APP_JSON.targets)
  assert.equal(targets.length, 1)
  assert.deepEqual(
    targets[0].platforms.map((p) => [p.name, p.deviceSource, p.st, p.dw]),
    MODELS.flatMap(([name, codes]) => codes.map((c) => [name, c, 'r', 480]))
  )
  assert.deepEqual(APP_JSON.i18n, { 'en-US': { appName: 'HA Menu' }, 'sk-SK': { appName: 'HA Menu' } })
  assert.equal(APP_JSON.defaultLanguage, 'en-US')
})
