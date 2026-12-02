import { test } from 'node:test'
import assert from 'node:assert/strict'

import { errorText, TEXTS } from '../app/shared/texts.js'

test('Side Service error codes map to the SPEC texts', () => {
  assert.equal(errorText({ code: 'NETWORK' }), 'HA nedostupný')
  assert.equal(errorText({ code: 'AUTH', status: 401 }), 'Zlý token')
  assert.equal(errorText({ code: 'HTTP', status: 500 }), 'Chyba: HTTP 500')
  assert.equal(errorText({ code: 'NO_ADDRESS' }), TEXTS.noAddress)
  assert.equal(errorText({ code: 'BAD_MENU' }), TEXTS.badMenu)
})

test('zml MessageError codes map to phone and timeout texts', () => {
  assert.equal(errorText({ code: 1 }), 'Telefón nedostupný')
  assert.equal(errorText({ code: 2 }), 'Telefón nedostupný')
  assert.equal(errorText({ code: 3 }), 'Telefón nedostupný')
  assert.equal(errorText({ code: 4 }), 'Bez odpovede')
})

test('unknown errors give the plain error text', () => {
  assert.equal(errorText(undefined), TEXTS.error)
  assert.equal(errorText({}), TEXTS.error)
  assert.equal(errorText('boom'), TEXTS.error)
})
