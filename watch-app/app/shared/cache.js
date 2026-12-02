// The localStorage cache of the watch (SPEC.md, "Architecture": "It keeps the
// last menu and states in localStorage, so the home screen draws at once").
//
// One key, one JSON string: { v, at, menu }
//   menu: the MENU answer with the later states merged in (list-model.js)
//   at:   the time of the last full good MENU or STATES answer (ms), or null
//         when no state came yet. A CALL result changes one item, but not
//         at: the other items stay as old as they were.
// The value is a string, because the doc of setItem says "unknown" and only
// strings are sure to come back the same.

export const CACHE_KEY = 'ha-menu.cache'
export const CACHE_VERSION = 1

export function encodeCache(menu, at) {
  return JSON.stringify({ v: CACHE_VERSION, at: typeof at === 'number' ? at : null, menu: menu })
}

function validItems(items) {
  if (!Array.isArray(items)) return false
  for (const it of items) {
    if (!it || typeof it !== 'object' || typeof it.path !== 'string' || typeof it.type !== 'string') return false
    if (it.items !== undefined && !validItems(it.items)) return false
  }
  return true
}

// Returns { menu, at } or null for a missing, old or broken cache.
export function decodeCache(raw) {
  let data = raw
  if (typeof raw === 'string') {
    if (raw === '') return null
    try {
      data = JSON.parse(raw)
    } catch (e) {
      return null
    }
  }
  if (!data || typeof data !== 'object' || data.v !== CACHE_VERSION) return null
  const menu = data.menu
  if (!menu || typeof menu !== 'object' || !validItems(menu.items)) return null
  const at = typeof data.at === 'number' && isFinite(data.at) ? data.at : null
  return { menu: menu, at: at }
}

// storage: { getItem(key), setItem(key, value) } (the @zos/storage
// LocalStorage). Errors of the storage do not stop the page.
export function loadCache(storage) {
  try {
    return decodeCache(storage.getItem(CACHE_KEY))
  } catch (e) {
    return null
  }
}

export function saveCache(storage, menu, at) {
  if (!menu) return false
  try {
    storage.setItem(CACHE_KEY, encodeCache(menu, at))
    return true
  } catch (e) {
    return false
  }
}
