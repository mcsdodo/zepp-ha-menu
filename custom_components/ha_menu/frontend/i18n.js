// The panel texts (DESIGN.md 11.1): hass.language "sk" gives Slovak, else
// English. Each text of the panel is a key in i18n/en.json and i18n/sk.json.

const tables = {}
let lang = 'en'

async function loadTable(code) {
  if (tables[code]) return tables[code]
  try {
    const res = await fetch(new URL('./i18n/' + code + '.json', import.meta.url))
    tables[code] = res.ok ? await res.json() : {}
  } catch (e) {
    tables[code] = {}
  }
  return tables[code]
}

export function langOf(hassLanguage) {
  return typeof hassLanguage === 'string' && hassLanguage.toLowerCase().startsWith('sk') ? 'sk' : 'en'
}

// Loads English (the fallback) and the language of hass. Returns the code.
export async function setLanguage(hassLanguage) {
  lang = langOf(hassLanguage)
  await loadTable('en')
  if (lang !== 'en') await loadTable(lang)
  return lang
}

export function currentLanguage() {
  return lang
}

// t('editor.nameCount', {n: 4, max: 32}). A missing key gives the key itself.
export function t(key, vars) {
  const s = (tables[lang] && tables[lang][key]) || (tables.en && tables.en[key]) || key
  if (!vars) return s
  return s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m))
}

// For tests: set a table directly.
export function setTables(t2, code = 'en') {
  Object.assign(tables, t2)
  lang = code
}
