import { test } from 'node:test'
import assert from 'node:assert/strict'

import { readSettings, SETTINGS_DEFAULTS, SETTINGS_KEYS } from '../app/shared/settings.js'

const from = (obj) => (key) => obj[key]

test('defaults come from the SPEC table "Settings (phone)"', () => {
  assert.deepEqual(SETTINGS_DEFAULTS, {
    haUrl: 'https://homeassistant.example.com',
    haUrl2: '',
    token: '',
    menuPath: '/local/garmin/menu.json'
  })
})

test('nothing stored gives the defaults', () => {
  assert.deepEqual(readSettings(from({})), SETTINGS_DEFAULTS)
  assert.deepEqual(readSettings(() => null), SETTINGS_DEFAULTS)
})

test('stored values are trimmed', () => {
  const s = readSettings(
    from({
      [SETTINGS_KEYS.haUrl]: ' http://10.0.0.5:8123 ',
      [SETTINGS_KEYS.haUrl2]: ' https://ha.example ',
      [SETTINGS_KEYS.token]: ' abc ',
      [SETTINGS_KEYS.menuPath]: '/m.json'
    })
  )
  assert.deepEqual(s, { haUrl: 'http://10.0.0.5:8123', haUrl2: 'https://ha.example', token: 'abc', menuPath: '/m.json' })
})

test('an empty HA address or menu address falls back to the default', () => {
  const s = readSettings(from({ haUrl: '  ', menuPath: '', token: '', haUrl2: '' }))
  assert.equal(s.haUrl, SETTINGS_DEFAULTS.haUrl)
  assert.equal(s.menuPath, SETTINGS_DEFAULTS.menuPath)
  assert.equal(s.token, '')
  assert.equal(s.haUrl2, '')
})

test('review F7: the token field never shows the token; an empty or placeholder text keeps it', async () => {
  const { tokenPlaceholder, tokenFromInput, TOKEN_HIDDEN } = await import('../app/shared/settings.js')
  const token = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.secret-part'
  assert.equal(tokenPlaceholder(token, 'empty'), 'eyJhbGciOi... (skrytý)')
  assert.ok(!tokenPlaceholder(token, 'empty').includes('secret'))
  assert.equal(tokenPlaceholder('', 'empty'), 'empty')
  assert.equal(tokenPlaceholder(undefined, 'empty'), 'empty')
  assert.equal(tokenPlaceholder('  ', 'empty'), 'empty')
  assert.equal(tokenFromInput(''), null, 'the field starts empty: no change')
  assert.equal(tokenFromInput('   '), null)
  assert.equal(tokenFromInput(undefined), null)
  assert.equal(tokenFromInput('eyJhbGciOi' + TOKEN_HIDDEN), null, 'the placeholder text is not a token')
  assert.equal(tokenFromInput(' new-token '), 'new-token')
})
