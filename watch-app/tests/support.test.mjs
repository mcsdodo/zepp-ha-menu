import { test } from 'node:test'
import assert from 'node:assert/strict'

import { supportText } from '../app/shared/support.js'

test('the support text of DESIGN.md 8.3', () => {
  const text = supportText({
    ctx: { src: 10551552, wid: '9f03a1c2', app: '1.0.0', build: 2 },
    integration: { integration: '1.0.0', api: 1, api_min: 1 },
    lastError: { code: 'NOT_ALLOWED', status: 403 },
    test: [{ n: 1, code: 'OK' }, { n: 2, code: 'NETWORK' }]
  })
  assert.equal(
    text,
    'HA Menu app 1.0.0 (API 1), watch 10551552\n' +
      'Integration 1.0.0 (API 1, min 1)\n' +
      'Last error: NOT_ALLOWED (HTTP 403)\n' +
      'Test: address 1 OK, address 2 NETWORK'
  )
})

test('nothing known yet; a value with other characters is not written', () => {
  assert.equal(
    supportText({}),
    'HA Menu app ? (API 1), watch ?\nIntegration ?\nLast error: none\nTest: not run'
  )
  const t = supportText({ ctx: { app: 'https://ha.example', src: 'x y' } })
  assert.ok(!t.includes('ha.example'))
})
