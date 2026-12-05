// The texts of the watch and of the Settings App (DESIGN.md 8.9): .po files
// in English and Slovak, and the text function of shared/i18n.js.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { format, makeT, parsePo } from '../app/shared/i18n.js'
import { loadPo, tEn, tSk } from './po.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const DESIGN = join(HERE, '..', '..', 'ha-integration', 'DESIGN.md')
const SHARED = join(HERE, '..', 'app', 'shared')

// The key table of DESIGN.md 8.9: { key: [en, sk] }.
function designTable() {
  const md = readFileSync(DESIGN, 'utf8')
  const start = md.indexOf('### 8.9 Texts')
  const end = md.indexOf('### 8.10', start)
  const out = {}
  for (const line of md.slice(start, end).split('\n')) {
    const m = /^\| `([A-Za-z0-9]+)` \| (.*) \| (.*) \|$/.exec(line)
    if (m) out[m[1]] = [m[2], m[3]]
  }
  return out
}

test('format and makeT', () => {
  assert.equal(format('{on} of {all} on', { on: 2, all: 5 }), '2 of 5 on')
  assert.equal(format('x {n}', {}), 'x {n}')
  assert.equal(format('x {n}', { n: 0 }), 'x 0')
  const t = makeT((k) => ({ a: 'A {n}' })[k] || '', { b: 'B' })
  assert.equal(t('a', { n: 1 }), 'A 1')
  assert.equal(t('b'), 'B', 'fallback table')
  assert.equal(t('c'), 'c', 'an unknown key gives the key')
  const tk = makeT((k) => k)
  assert.equal(tk('zz'), 'zz', 'getText gives the key back for an unknown key')
  const bad = makeT(() => {
    throw new Error('x')
  })
  assert.equal(bad('q'), 'q')
})

test('parsePo reads msgid and msgstr with escapes', () => {
  assert.deepEqual(parsePo('# c\nmsgid "a"\nmsgstr "x \\"y\\" \\\\ z"\n\nmsgid "b"\nmsgstr ""\n'), { a: 'x "y" \\ z', b: '' })
})

test('the watch .po files have each key and text of DESIGN.md 8.9, in both languages', () => {
  const table = designTable()
  assert.ok(Object.keys(table).length >= 70, 'the table of 8.9 was not found')
  const en = loadPo('page', 'en-US')
  const sk = loadPo('page', 'sk-SK')
  for (const [key, [e, s]] of Object.entries(table)) {
    assert.equal(en[key], e, 'en-US ' + key)
    assert.equal(sk[key], s, 'sk-SK ' + key)
  }
})

test('each .po pair has the same keys and no empty text', () => {
  for (const part of ['page', 'setting']) {
    const en = loadPo(part, 'en-US')
    const sk = loadPo(part, 'sk-SK')
    assert.deepEqual(Object.keys(en).sort(), Object.keys(sk).sort(), part)
    for (const [k, v] of [...Object.entries(en), ...Object.entries(sk)]) assert.ok(v !== '', part + ' ' + k)
    // A variable in one language is in the other too.
    for (const k of Object.keys(en)) {
      const vars = (s) => (s.match(/\{[a-z]+\}/gi) || []).sort().join()
      assert.equal(vars(en[k]), vars(sk[k]), part + ' ' + k)
    }
  }
})

test('the Settings App has the setting keys of DESIGN.md 8.9 and the error texts of 8.6', () => {
  const en = loadPo('setting', 'en-US')
  for (const k of ['haAddress', 'secondAddress', 'token', 'tokenHidden', 'tokenBadChars', 'test', 'testRunning',
    'testOkOne', 'testOkFew', 'testOkMany', 'testAddressLine', 'demoMode', 'haptics', 'screenOn', 'resetCache',
    'supportText', 'testUserNotAllowed', 'testUpdateIntegration', 'testUpdateApp']) {
    assert.ok(en[k], k)
  }
  assert.equal(en.tokenBadChars, 'The token is not complete or has a wrong character. Copy it again.')
  assert.equal(en.testOkMany, 'OK, {n} items')
  assert.equal(loadPo('setting', 'sk-SK').testOkMany, 'OK, {n} položiek')
})

// Each t('key') of a shared module is a key of the .po files that the
// module uses: the watch keys, and for settings-test.js the setting keys.
test('each text key in the shared code exists', () => {
  const watch = loadPo('page', 'en-US')
  const setting = loadPo('setting', 'en-US')
  const bad = []
  for (const f of readdirSync(SHARED).filter((n) => n.endsWith('.js'))) {
    const text = readFileSync(join(SHARED, f), 'utf8')
    for (const m of text.matchAll(/\bt\('([A-Za-z0-9]+)'/g)) {
      const k = m[1]
      const inWatch = k in watch
      const inSetting = k in setting
      if (f === 'settings-test.js' ? !inSetting : !inWatch) bad.push(f + ': ' + k)
    }
    for (const m of text.matchAll(/:\s*'([a-z][A-Za-z0-9]+)'/g)) {
      // keys in tables (texts.js STATE_KEYS, STRIP_KEYS)
      if (f === 'texts.js' && /^(state|phone|ha|bad|not|no|update)/.test(m[1]) && !(m[1] in watch)) bad.push(f + ': ' + m[1])
    }
  }
  assert.deepEqual(bad, [])
})

test('Slovak and English texts', () => {
  assert.equal(tSk('pinWrong', { n: 3 }), 'Zlý PIN, ostáva 3')
  assert.equal(tEn('pinWrong', { n: 3 }), 'Wrong PIN, 3 left')
  assert.equal(tSk('groupCountOn', { on: 2, all: 5 }), '2 z 5 zapnuté')
})
