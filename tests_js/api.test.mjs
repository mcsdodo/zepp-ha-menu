// node --test for frontend/api.js: the error text of DESIGN.md 5.1.
// Run: node --test ha-integration/tests_js/*.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { errorText } from '../custom_components/ha_menu/frontend/api.js'

test('errorText: the message of an error', () => {
  assert.equal(errorText({ code: 'not_found', message: 'not_installed' }), 'not_installed')
  assert.equal(errorText({ code: 'failed' }), 'failed')
  assert.equal(errorText('text'), 'text')
  assert.equal(errorText(null), '')
})

test('errorText: an invalid error gives "message (path)" for each entry of its JSON list', () => {
  const list = [
    { path: 'items[0].name', code: 'too_long', message: 'Name is longer than 32 characters' },
    { path: 'chips[1].text', code: 'required', message: 'A chip needs a text' },
  ]
  assert.equal(errorText({ code: 'invalid', message: JSON.stringify(list) }),
    'Name is longer than 32 characters (items[0].name)\nA chip needs a text (chips[1].text)')
})

test('errorText: an invalid error with a plain message stays as it is', () => {
  assert.equal(errorText({ code: 'invalid', message: 'Not a menu file' }), 'Not a menu file')
  assert.equal(errorText({ code: 'invalid', message: '[]' }), '[]')
})

test('errorText: a result message rejected at a connection drop gives its error text', () => {
  const lost = { type: 'result', success: false, error: { code: 3, message: 'Connection lost' } }
  assert.equal(errorText(lost), 'Connection lost')
  assert.equal(errorText({ type: 'result', success: false, error: { code: 'conflict' } }), 'conflict')
  assert.equal(errorText(3), '3')
  assert.notEqual(errorText({ foo: 1 }), '[object Object]')
})
