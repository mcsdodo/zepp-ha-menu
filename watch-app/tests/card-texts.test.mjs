// shared/card-texts.js: the text table of the card (the fallback when
// getText does not work in the app widget, DESIGN.md 8.9) has the same texts
// as the .po files, and holds each key that the card uses.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { CARD_TEXTS, cardTexts, LANGUAGE_CODES } from '../app/shared/card-texts.js'
import { cardOf } from '../app/shared/card-model.js'
import { makeT } from '../app/shared/i18n.js'
import { createDemo } from '../app/shared/demo.js'
import { loadPo } from './po.mjs'
import * as fx from './fixtures/answers.mjs'

test('each text of the card table equals the text of the .po file', () => {
  for (const lang of ['en-US', 'sk-SK']) {
    const po = loadPo('page', lang)
    for (const [k, v] of Object.entries(CARD_TEXTS[lang])) assert.equal(v, po[k], `${lang} ${k}`)
    assert.deepEqual(Object.keys(CARD_TEXTS[lang]).sort(), Object.keys(CARD_TEXTS['en-US']).sort())
  }
})

test('getLanguage codes: 2 en-US, 32 sk-SK, others en-US', () => {
  assert.equal(LANGUAGE_CODES[32], 'sk-SK')
  assert.equal(cardTexts(32), CARD_TEXTS['sk-SK'])
  assert.equal(cardTexts(2), CARD_TEXTS['en-US'])
  assert.equal(cardTexts(7), CARD_TEXTS['en-US'])
  assert.equal(cardTexts(undefined), CARD_TEXTS['en-US'])
})

test('the card uses only keys of the table (getText gives nothing)', () => {
  const used = new Set()
  const t = makeT(() => '', CARD_TEXTS['sk-SK'])
  const spy = (k, v) => {
    used.add(k)
    return t(k, v)
  }
  const demo = createDemo().menu()
  const menus = [fx.menu(), demo, Object.assign(fx.menu(), { card: { tiles: [], title: '' } })]
  for (const m of menus) {
    for (const age of [0, 5 * 60000, 3 * 3600000, 3 * 86400000, null]) {
      const at = age === null ? null : 1000000 - age
      cardOf({ menu: Object.assign(m, { phone: { demo: true } }), at: at, build: 1 }, 1000000, spy, 2)
    }
  }
  const missing = [...used].filter((k) => !(k in CARD_TEXTS['sk-SK']))
  assert.deepEqual(missing, [])
})
