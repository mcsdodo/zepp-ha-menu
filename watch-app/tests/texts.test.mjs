// shared/texts.js: the error texts of DESIGN.md 8.6, the ages, the states.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { errorText, stripText, ageText, stateText, groupText, groupTileText, tapMoreText } from '../app/shared/texts.js'
import { tEn, tSk } from './po.mjs'

test('errorText: each code of DESIGN.md 8.6 (English)', () => {
  const cases = [
    [{ code: 'NOT_SET_UP' }, 'Not set up'],
    [{ code: 'BAD_ADDRESS' }, 'Wrong address'],
    [{ code: 'BAD_TOKEN' }, 'Check the token'],
    [{ code: 'AUTH' }, 'Check the token'],
    [{ code: 'NETWORK' }, 'HA unreachable'],
    [{ code: 'TIMEOUT' }, 'No answer'],
    [{ code: 'NOT_ALLOWED' }, 'User not allowed'],
    [{ code: 'NO_INTEGRATION' }, 'Install HA Menu in HA'],
    [{ code: 'UPDATE_APP' }, 'Update the app'],
    [{ code: 'UPDATE_INTEGRATION' }, 'Update HA Menu in HA'],
    [{ code: 'STALE_MENU' }, 'Menu changed'],
    [{ code: 'BAD_ITEM' }, 'Bad item'],
    [{ code: 'BAD_REQUEST' }, 'Error'],
    [{ code: 'BAD_VALUE' }, 'Bad value'],
    [{ code: 'BUSY' }, 'still running'],
    [{ code: 'PIN_WRONG', tries_left: 3 }, 'Wrong PIN, 3 left'],
    [{ code: 'PIN_WRONG' }, 'Wrong PIN'],
    [{ code: 'PIN_LOCKED', retry_after_s: 300 }, 'Locked for 5 min'],
    [{ code: 'PIN_LOCKED', retry_after_s: 61 }, 'Locked for 2 min'],
    [{ code: 'PIN_NOT_SET' }, 'Set the PIN in HA'],
    [{ code: 'ACTION_FAILED' }, 'Action failed'],
    [{ code: 'NO_HISTORY' }, 'No history'],
    [{ code: 'HTTP', status: 500 }, 'Error: HTTP 500'],
    [{ code: 'HTTP' }, 'Error: HTTP ?'],
    [{ code: 'BAD_BODY' }, 'Bad answer'],
    [{ code: 'INTERNAL' }, 'Error'],
    [{ code: 1 }, 'Phone unreachable'],
    [{ code: 2 }, 'Phone unreachable'],
    [{ code: 3 }, 'Phone unreachable'],
    [{ code: 4 }, 'No answer'],
    [null, 'Error']
  ]
  for (const [err, want] of cases) assert.equal(errorText(err, tEn), want, JSON.stringify(err))
})

test('Slovak error texts', () => {
  assert.equal(errorText({ code: 'NOT_ALLOWED' }, tSk), 'Používateľ nemá prístup')
  assert.equal(errorText({ code: 'PIN_WRONG', tries_left: 2 }, tSk), 'Zlý PIN, ostáva 2')
  assert.equal(errorText({ code: 'HTTP', status: 503 }, tSk), 'Chyba: HTTP 503')
})

test('stripText', () => {
  assert.equal(stripText('phone', tEn), 'Phone unreachable')
  assert.equal(stripText('ha', tSk), 'HA nedostupný')
  assert.equal(stripText('setup', tEn), 'Not set up')
  assert.equal(stripText('integration', tEn), 'Install HA Menu in HA')
  assert.equal(stripText('update', tEn), 'Update HA Menu in HA')
  assert.equal(stripText(null, tEn), '')
})

test('ageText', () => {
  assert.equal(ageText(0, tEn), 'just now')
  assert.equal(ageText(-5000, tEn), 'just now')
  assert.equal(ageText(12 * 60000, tSk), 'pred 12 min')
  assert.equal(ageText(3 * 3600000, tEn), '3 h ago')
  assert.equal(ageText(50 * 3600000, tSk), 'pred 2 d')
})

test('stateText: the plain HA states, else the raw value', () => {
  assert.equal(stateText('locked', tSk), 'zamknuté')
  assert.equal(stateText('opening', tEn), 'opening')
  assert.equal(stateText('jammed', tSk), 'zaseknuté')
  assert.equal(stateText('heat', tSk), 'heat')
  assert.equal(stateText(undefined, tSk), '')
})

test('the texts with numbers use variables', () => {
  assert.equal(groupText(2, 5, tSk), '2 z 5 zapnuté')
  assert.equal(groupTileText(2, 5, tEn), '2 of 5')
  assert.equal(tapMoreText(2, tSk), 'Ťukni ešte 2x')
  assert.equal(tapMoreText(1, tEn), 'Tap 1x more')
})
