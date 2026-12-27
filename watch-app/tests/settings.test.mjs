import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  readSettings,
  settingsError,
  phoneBlock,
  addressWrites,
  tokenWrites,
  removeTokenWrites,
  demoWrites,
  buttonTime,
  tokenLooksValid,
  tokenPlaceholder,
  tokenFromInput,
  SETTINGS_DEFAULTS,
  SETTINGS_KEYS
} from '../app/shared/settings.js'
import { TEST_TOKEN } from './fixtures/answers.mjs'

const get = (obj) => (k) => obj[k]

test('defaults: no address, no token, all options off (E2: no private default)', () => {
  const s = readSettings(() => null)
  assert.deepEqual(s, { haUrl: '', haUrl2: '', token: '', demo: false, haptics: false, screenOn: false, reset: '' })
  assert.equal(SETTINGS_DEFAULTS.haUrl, '')
  assert.ok(!('menuPath' in SETTINGS_KEYS))
})

test('readSettings trims and reads the flags', () => {
  const s = readSettings(get({ haUrl: ' https://a ', token: ' x.y.z ', demo: '1', haptics: 'true', screenOn: '0', resetCache: 'r1' }))
  assert.equal(s.haUrl, 'https://a')
  assert.equal(s.token, 'x.y.z')
  assert.equal(s.demo, true)
  assert.equal(s.haptics, true)
  assert.equal(s.screenOn, false)
  assert.equal(s.reset, 'r1')
})

test('readSettings: a getItem that throws counts as no value', () => {
  const s = readSettings(() => {
    throw new Error('x')
  })
  assert.equal(s.haUrl, '')
})

test('settingsError: NOT_SET_UP, BAD_ADDRESS, BAD_TOKEN, or null', () => {
  const base = { haUrl: 'https://ha.example', haUrl2: '', token: TEST_TOKEN }
  assert.equal(settingsError(base), null)
  assert.equal(settingsError({ ...base, haUrl: '' }), 'NOT_SET_UP')
  assert.equal(settingsError({ ...base, token: '' }), 'NOT_SET_UP')
  assert.equal(settingsError({ ...base, haUrl: 'ha.example' }), 'BAD_ADDRESS')
  assert.equal(settingsError({ ...base, haUrl2: 'https://x/y' }), null, 'one valid address is enough')
  assert.equal(settingsError({ ...base, haUrl: 'ha.example', haUrl2: 'https://b.example' }), null, 'also when it is the second one')
  assert.equal(settingsError({ ...base, haUrl: 'ha.example', haUrl2: 'https://x/y' }), 'BAD_ADDRESS', 'no valid address')
  assert.equal(settingsError({ ...base, haUrl: '', haUrl2: 'https://x/y' }), 'BAD_ADDRESS')
  assert.equal(settingsError({ ...base, haUrl: '', haUrl2: 'https://b.example' }), null, 'the second address alone is enough')
  assert.equal(settingsError({ ...base, token: 'abc' }), 'BAD_TOKEN')
})

test('token character check: a JWT with 3 parts', () => {
  assert.equal(tokenLooksValid(TEST_TOKEN), true)
  assert.equal(tokenLooksValid('a.b'), false)
  assert.equal(tokenLooksValid('a.b.c.d'), false)
  assert.equal(tokenLooksValid('a.b.c d'), false)
  assert.equal(tokenLooksValid('a.b.c' + String.fromCharCode(0x2026)), false)
  assert.equal(tokenLooksValid('a.b.'), false)
})

test('phoneBlock', () => {
  assert.deepEqual(phoneBlock({ demo: true, haptics: false, screenOn: true, reset: 'r' }), {
    demo: true,
    haptics: false,
    screen_on: true,
    reset: 'r'
  })
})

test('a new non-empty first address turns the demo off (critique I2)', () => {
  assert.deepEqual(addressWrites('haUrl', '', 'https://a'), [['testRequest', ''], ['haUrl', 'https://a'], ['demo', '0']])
  assert.deepEqual(addressWrites('haUrl', 'https://a', ' https://a '), [['haUrl', 'https://a']])
  assert.deepEqual(addressWrites('haUrl', 'https://a', ''), [['testRequest', ''], ['haUrl', '']])
  assert.deepEqual(addressWrites('haUrl2', '', 'https://b'), [['testRequest', ''], ['haUrl2', 'https://b'], ['demo', '0']])
})

test('the token is never shown, and the placeholder is not a token', () => {
  assert.equal(tokenPlaceholder('', 'none', '... (hidden)'), 'none')
  assert.equal(tokenPlaceholder(TEST_TOKEN, 'none', '... (hidden)'), TEST_TOKEN.slice(0, 10) + '... (hidden)')
  assert.equal(tokenFromInput(''), null)
  assert.equal(tokenFromInput(TEST_TOKEN.slice(0, 10) + '... (skrytý)'), null)
  assert.equal(tokenFromInput(' ' + TEST_TOKEN + ' '), TEST_TOKEN)
})

test('a new token, a removed token and the demo option remove the old Test result first', () => {
  assert.deepEqual(tokenWrites('', TEST_TOKEN), [['testRequest', ''], ['tokenRemove', ''], ['token', TEST_TOKEN]])
  assert.deepEqual(tokenWrites(TEST_TOKEN, TEST_TOKEN), [])
  assert.deepEqual(tokenWrites(TEST_TOKEN, ''), [], 'an empty field keeps the token')
  assert.deepEqual(removeTokenWrites(), [['testRequest', ''], ['tokenRemove', ''], ['token', '']])
  assert.deepEqual(demoWrites(true), [['testRequest', ''], ['demo', '1']])
  assert.deepEqual(demoWrites(false), [['testRequest', ''], ['demo', '0']])
})

test('buttonTime: the local time of a press, for 24 h', () => {
  const at = new Date(2030, 0, 2, 4, 5).getTime()
  const day = 24 * 3600 * 1000
  assert.equal(buttonTime(at + '-12', at + 1000), '04:05')
  assert.equal(buttonTime(at + '-12', at + day - 1), '04:05')
  assert.equal(buttonTime(at + '-12', at + day), '')
  assert.equal(buttonTime(at + '-12', at - 1), '')
  assert.equal(buttonTime('', at), '')
  assert.equal(buttonTime('r1', at), '')
})
