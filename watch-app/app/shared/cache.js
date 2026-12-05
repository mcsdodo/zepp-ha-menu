// The localStorage cache of the watch, version 2 (SPEC.md, "Architecture";
// ha-integration/DESIGN.md 8.7, "Cache v2"). No @zos imports here.
//
// One key, one JSON string: { v: 2, at, build, reset, menu }
//   menu:  the MENU answer with the later records merged in by id
//          (list-model.js applyStates, applyRecord), with phone
//   at:    the time of the last full good MENU or STATES answer (ms), or
//          null. A CALL result changes one item, but not at.
//   build: the app version code of the page that wrote it (ctx.js
//          APP_BUILD). The card compares it with its own.
//   reset: phone.reset of the menu: the Reset cache id that the cache saw.
// The value is a string, because the doc of setItem says "unknown" and only
// strings are sure to come back the same. A cache of version 1 (the paths
// of menu.json) is not read.

import { APP_BUILD } from './ctx.js'

export const CACHE_KEY = 'ha-menu.cache'
export const CACHE_VERSION = 2

function resetOf(menu) {
  return menu && menu.phone && typeof menu.phone.reset === 'string' ? menu.phone.reset : ''
}

export function encodeCache(menu, at, build) {
  return JSON.stringify({
    v: CACHE_VERSION,
    at: typeof at === 'number' ? at : null,
    build: typeof build === 'number' ? build : APP_BUILD,
    reset: resetOf(menu),
    menu: menu
  })
}

function validItems(items) {
  if (!Array.isArray(items)) return false
  for (const it of items) {
    if (!it || typeof it !== 'object' || typeof it.id !== 'string' || typeof it.type !== 'string') return false
    if (it.items !== undefined && !validItems(it.items)) return false
  }
  return true
}

// Returns { menu, at, build, reset } or null for a missing, old or broken cache.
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
  return {
    menu: menu,
    at: typeof data.at === 'number' && isFinite(data.at) ? data.at : null,
    build: typeof data.build === 'number' ? data.build : null,
    reset: typeof data.reset === 'string' ? data.reset : ''
  }
}

// storage: { getItem(key), setItem(key, value), removeItem?(key) } (the
// @zos/storage LocalStorage). Errors of the storage do not stop the page.
export function loadCache(storage) {
  try {
    return decodeCache(storage.getItem(CACHE_KEY))
  } catch (e) {
    return null
  }
}

// build: optional, the default is APP_BUILD of this app.
export function saveCache(storage, menu, at, build) {
  if (!menu) return false
  try {
    storage.setItem(CACHE_KEY, encodeCache(menu, at, build))
    return true
  } catch (e) {
    return false
  }
}

export function clearCache(storage) {
  try {
    if (typeof storage.removeItem === 'function') storage.removeItem(CACHE_KEY)
    else storage.setItem(CACHE_KEY, '')
    return true
  } catch (e) {
    return false
  }
}

// The demo flag of a menu (phone.demo), false for no menu.
export function demoOf(menu) {
  return !!(menu && menu.phone && menu.phone.demo === true)
}

// The demo flag of an answer: phone.demo of a MENU or STATES answer, demo
// of an error object, else null (not known).
export function demoOfAnswer(data) {
  if (!data || typeof data !== 'object') return null
  if (data.phone && typeof data.phone.demo === 'boolean') return data.phone.demo
  if (typeof data.demo === 'boolean') return data.demo
  return null
}

// What the page does with an answer when it has a menu (DESIGN.md 8.7,
// "Demo switch"; 8.3 "resetCache"). kind: 'MENU', 'STATES' or 'error'.
// Returns { clear, next }:
//   clear: drop the menu and the cache first (the demo flag of the answer
//          is not the one of the menu, or phone.reset is a new id)
//   next:  'draw' (a MENU answer: draw it), 'apply' (a STATES answer: merge
//          it), 'menu' (a STATES answer after a clear: drop it and send
//          MENU), 'error' (show the error, its screen or its strip)
export function switchOf(menu, kind, data) {
  let clear = false
  if (menu) {
    const demo = demoOfAnswer(data)
    if (demo !== null && demo !== demoOf(menu)) clear = true
    if (kind !== 'error' && data && data.phone && typeof data.phone.reset === 'string' && data.phone.reset !== resetOf(menu)) {
      clear = true
    }
  }
  if (kind === 'MENU') return { clear: clear, next: 'draw' }
  if (kind === 'STATES') return { clear: clear, next: clear ? 'menu' : 'apply' }
  return { clear: clear, next: 'error' }
}
