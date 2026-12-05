// Test helper: the text function t of i18n.js, made from the .po files of
// the app. Not a test file.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { makeT, parsePo } from '../app/shared/i18n.js'

const APP = join(dirname(fileURLToPath(import.meta.url)), '..', 'app')

// part: 'page' (the watch and the card) or 'setting' (the Settings App).
export function loadPo(part, lang) {
  return parsePo(readFileSync(join(APP, part, 'i18n', lang + '.po'), 'utf8'))
}

export function makeTestT(part = 'page', lang = 'en-US') {
  const table = loadPo(part, lang)
  return makeT((key) => (Object.prototype.hasOwnProperty.call(table, key) ? table[key] : key))
}

export const tEn = makeTestT('page', 'en-US')
export const tSk = makeTestT('page', 'sk-SK')
