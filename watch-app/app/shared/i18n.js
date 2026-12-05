// The text function t(key, vars) of the watch and of the Settings App
// (SPEC.md, "Texts and language"; ha-integration/DESIGN.md 8.9).
// No @zos imports here: the shared modules get t as an argument.
//
// The texts are in .po files: page/i18n/<lang>.po (the watch and the card)
// and setting/i18n/<lang>.po (the Settings App), en-US and sk-SK. The system
// gives the text of a key in its language:
//   watch:        getText(key) of '@zos/i18n'
//   Settings App: gettext(key) of 'i18n'
// Neither fills in variables, so a text with a number has a variable in
// braces, "Wrong PIN, {n} left", and t fills it in. So each language has its
// own word order.
//
//   import { getText } from '@zos/i18n'
//   const t = makeT(getText)
//   t('pinWrong', { n: 3 })   // "Wrong PIN, 3 left"

// Fills in {name} with vars.name. A name with no value stays as it is.
export function format(text, vars) {
  const s = text === undefined || text === null ? '' : String(text)
  if (!vars || typeof vars !== 'object') return s
  return s.replace(/\{([A-Za-z0-9_]+)\}/g, (m, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) && vars[name] !== undefined && vars[name] !== null
      ? String(vars[name])
      : m
  )
}

// get: getText or gettext. fallback: optional { key: text } for a key that
// the system does not know (get gives '' or the key back).
export function makeT(get, fallback) {
  return function t(key, vars) {
    let text = ''
    try {
      text = get(key)
    } catch (e) {
      text = ''
    }
    if (typeof text !== 'string' || text === '' || text === key) {
      text = fallback && Object.prototype.hasOwnProperty.call(fallback, key) ? fallback[key] : key
    }
    return format(text, vars)
  }
}

// Reads the msgid and msgstr pairs of a .po file into { key: text }.
// Only the plain form that the app uses: one line each, "..." with the
// escapes \" \\ \n. For the Node tests and the tools.
export function parsePo(text) {
  const out = {}
  const unq = (s) => {
    const m = /^"((?:[^"\\]|\\.)*)"$/.exec(s.trim())
    if (!m) return null
    return m[1].replace(/\\(.)/g, (x, c) => (c === 'n' ? '\n' : c))
  }
  let id = null
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim()
    if (line.indexOf('msgid ') === 0) id = unq(line.slice(6))
    else if (line.indexOf('msgstr ') === 0 && id !== null) {
      const v = unq(line.slice(7))
      if (v !== null) out[id] = v
      id = null
    }
  }
  return out
}
