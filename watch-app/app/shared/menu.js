// menu.json in the GarminHomeAssistant format, as the Garmin watch reads it.
// The app does not add fields to the file.
//
// Item path: the index of the item in its list. A child adds its index
// after a slash. Example: "0" is the first top-level item, "4/2" is the third
// child of the fifth top-level item.

import { ERROR_CODES, haError } from './errors.js'
import { rowIcon, glyphOf } from './icons.js'
import { serviceOf, confirmOf } from './actions.js'

export const ITEM_TYPES = ['template', 'tap', 'toggle', 'group']

export function isSupportedType(type) {
  return ITEM_TYPES.indexOf(type) !== -1
}

export function childPath(parentPath, index) {
  return parentPath === '' ? String(index) : parentPath + '/' + index
}

function parseItems(list, parentPath) {
  if (!Array.isArray(list)) {
    throw haError(ERROR_CODES.BAD_MENU, { message: 'items is not a list at "' + parentPath + '"' })
  }
  return list.map((raw, index) => {
    const path = childPath(parentPath, index)
    const src = raw && typeof raw === 'object' ? raw : {}
    const type = typeof src.type === 'string' ? src.type : ''
    const node = {
      path: path,
      name: typeof src.name === 'string' ? src.name : '',
      type: type,
      supported: isSupportedType(type),
      raw: src
    }
    if (type === 'group') {
      node.title = typeof src.title === 'string' && src.title ? src.title : node.name
      node.items = parseItems(src.items || [], path)
    }
    return node
  })
}

// The revision of a menu.json: a hash of the parsed file (FNV-1a, 32 bit,
// over the JSON text of the object) and the length of that text. The MENU
// answer carries it, and the watch sends it back with STATES and CALL. The
// Side Service then knows that the watch shows the same menu.json as its own
// copy (SPEC.md: "a broken or old watch cache cannot call a wrong service").
// Not a security hash: it only finds a changed file.
export function menuRev(data) {
  const text = JSON.stringify(data === undefined ? null : data)
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    // h * 0x01000193 (the FNV prime) mod 2^32, with shifts only (no
    // Math.imul: the JS engine of the phone is not known).
    h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0
  }
  return ('0000000' + h.toString(16)).slice(-8) + '-' + text.length
}

// raw: the menu.json text or the parsed object.
// Returns { title, items: [node], rev }. Each node keeps the original item
// in raw, so later milestones can read entity, content and tap_action.
export function parseMenu(raw) {
  let data = raw
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw)
    } catch (e) {
      throw haError(ERROR_CODES.BAD_BODY, { message: 'menu.json is not JSON' })
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw haError(ERROR_CODES.BAD_MENU, { message: 'menu.json is not an object' })
  }
  return {
    title: typeof data.title === 'string' ? data.title : '',
    items: parseItems(data.items, ''),
    rev: menuRev(data)
  }
}

// Calls fn(node) for each item, parents before children.
export function walkMenu(menu, fn) {
  const visit = (list) => {
    for (const node of list) {
      fn(node)
      if (node.items) visit(node.items)
    }
  }
  visit(menu.items)
}

export function findItem(menu, path) {
  if (typeof path !== 'string' || path === '') return null
  let list = menu.items
  let node = null
  for (const part of path.split('/')) {
    if (!/^\d+$/.test(part) || !list) return null
    node = list[Number(part)]
    if (!node) return null
    list = node.items
  }
  return node
}

function toWatchItem(node, states) {
  const icon = rowIcon(node.raw, node.items)
  // The icon of the rules. A state record (states.js) can bring the icon of
  // HA instead: Object.assign below.
  const item = { path: node.path, name: node.name, type: node.type, icon: icon, glyph: glyphOf(icon) }
  if (serviceOf(node)) item.action = true
  if (node.type === 'tap' || node.type === 'template') {
    const confirm = confirmOf(node)
    if (confirm !== null) item.confirm = confirm
  }
  const st = states && Object.prototype.hasOwnProperty.call(states, node.path) ? states[node.path] : null
  if (st) Object.assign(item, st)
  if (node.items) {
    item.title = node.title
    item.items = node.items.map((child) => toWatchItem(child, states))
  }
  return item
}

// The MENU answer for the watch: only what the screens show, and the
// revision of the menu (messages.js).
// states: the output of decorateStates() in states.js, or null.
export function toWatchMenu(menu, states) {
  return { title: menu.title, rev: menu.rev, items: menu.items.map((node) => toWatchItem(node, states || null)) }
}

export function countItems(menu) {
  let all = 0
  walkMenu(menu, () => {
    all += 1
  })
  return { top: menu.items.length, all: all }
}
