// The list model of one watch screen, from the MENU answer (messages.js).
// The page draws one row for each entry. No @zos imports here.
//
// Row: { path, kind, name, sub, tone, icon, iconTone, lead, right, nameTone }
//   kind:     'item' (template, tap, toggle), 'group', 'unsupported'
//   sub:      the state line
//   tone:     color of the state line: 'ok' | 'bad' | 'on' | 'muted'
//             (the tones of spec/screens.json)
//   icon:     row icon, an MDI name (icons.js); glyph: its code point in
//             the app font (assets.js glyphFor); iconTone: the tone of the
//             icon, 'plain' for the neutral grey of spec_page.py
//   lead:     the small icon before the state line: 'lock', 'lock-open',
//             'pause' or ''
//   right:    'toggle-on' | 'toggle-off' | 'chev' | 'none'
//   nameTone: 'plain' (white) or 'muted' (unsupported item)
//   rightSlot: true if the row keeps room for a right part (toggle, group)
//   action:   'call' (a tap sends CALL), 'open' (a group: open its screen)
//             or 'none'
//   confirm:  the confirm text ('' if the row needs no second tap)
//   toggle:   true for a toggle item
//   on:       toggle only: true, false, or null when the state is not known

import { TEXTS, groupText } from './texts.js'
import { isSupportedType } from './menu.js'
import { glyphFor } from './assets.js'

export const ROW_KINDS = { item: 'item', group: 'group', unsupported: 'unsupported' }

const TONES = ['ok', 'bad', 'on', 'muted']

function findGroup(items, path) {
  for (const item of items) {
    if (item.path === path) return item
    if (item.items) {
      const hit = findGroup(item.items, path)
      if (hit) return hit
    }
  }
  return null
}

// The icon takes the color of the state when the state has a meaning
// (spec_page.py: ok, bad, on), else the neutral grey.
function iconToneFor(tone) {
  return tone === 'ok' || tone === 'bad' || tone === 'on' ? tone : 'plain'
}

function hasState(item) {
  return item.on === true || (typeof item.state === 'string' && item.state !== '')
}

// No state yet (no STATES answer, or the template failed): no pill, so the
// row does not say "off" for a state that is not known.
function toggleSub(item) {
  const state = typeof item.state === 'string' ? item.state : ''
  if (!hasState(item)) return { sub: '', tone: 'muted', right: 'none' }
  if (item.on === true || state === 'on') return { sub: TEXTS.toggleOn, tone: 'on', right: 'toggle-on' }
  if (state === 'off') return { sub: TEXTS.toggleOff, tone: 'muted', right: 'toggle-off' }
  if (state === 'unavailable') return { sub: TEXTS.unavailable, tone: 'muted', right: 'toggle-off' }
  return { sub: state, tone: 'muted', right: 'toggle-off' }
}

// "N z M zapnuté" from the toggle children of a group. M counts only the
// toggle items. A group with no toggle, or with no known toggle state, has
// no state line.
function groupSub(item) {
  let all = 0
  let on = 0
  let known = 0
  for (const child of item.items || []) {
    if (child.type !== 'toggle') continue
    all += 1
    if (hasState(child)) known += 1
    if (child.on === true || child.state === 'on') on += 1
  }
  if (all === 0 || known === 0) return { sub: '', tone: 'muted' }
  return { sub: groupText(on, all), tone: on > 0 ? 'on' : 'muted' }
}

// The confirm text of a row: the text of menu.json, or "<name>?" when the
// confirm field is not a text. '' when the row needs no second tap.
function confirmText(item) {
  if (item.type !== 'tap' && item.type !== 'template') return ''
  if (typeof item.confirm === 'string' && item.confirm !== '') return item.confirm
  if (item.confirm) return (item.name || '') + '?'
  return ''
}

export function rowFor(item) {
  const base = {
    path: item.path,
    name: item.name,
    icon: item.icon || 'circle-small',
    glyph: glyphFor(item.glyph, item.icon),
    lead: '',
    nameTone: 'plain'
  }
  let part
  if (!isSupportedType(item.type)) {
    part = { kind: ROW_KINDS.unsupported, sub: TEXTS.unsupported, tone: 'muted', right: 'none', nameTone: 'muted' }
  } else if (item.type === 'group') {
    part = Object.assign({ kind: ROW_KINDS.group, right: 'chev' }, groupSub(item))
  } else if (item.type === 'toggle') {
    part = Object.assign({ kind: ROW_KINDS.item }, toggleSub(item))
  } else if (item.type === 'tap') {
    part = { kind: ROW_KINDS.item, sub: item.confirm ? TEXTS.tapHintConfirm : TEXTS.tapHint, tone: 'muted', right: 'none' }
  } else {
    // template
    const tone = TONES.indexOf(item.color) !== -1 ? item.color : 'muted'
    part = {
      kind: ROW_KINDS.item,
      sub: typeof item.state === 'string' ? item.state : '',
      tone: tone,
      right: 'none',
      lead: typeof item.lead === 'string' ? item.lead : ''
    }
  }
  const row = Object.assign(base, part)
  // Toggle and group rows keep room for the right part, also when it is not
  // drawn yet, so that the texts and the screen shape do not change when
  // the states come.
  row.rightSlot = row.kind === ROW_KINDS.group || item.type === 'toggle'
  row.iconTone = row.kind === ROW_KINDS.unsupported ? 'plain' : iconToneFor(row.tone)
  row.action = row.kind === ROW_KINDS.group ? 'open' : row.kind === ROW_KINDS.item && item.action === true ? 'call' : 'none'
  row.confirm = confirmText(item)
  row.toggle = row.kind === ROW_KINDS.item && item.type === 'toggle'
  row.on = row.toggle && hasState(item) ? item.on === true || item.state === 'on' : null
  return row
}

// watchMenu: the MENU answer. groupPath: '' for the home screen,
// or the path of a group (for example "4").
// Returns { title, rows } or null if the group does not exist.
export function buildScreen(watchMenu, groupPath) {
  if (!watchMenu || !Array.isArray(watchMenu.items)) return null
  if (!groupPath) {
    return { title: watchMenu.title || '', rows: watchMenu.items.map(rowFor) }
  }
  const group = findGroup(watchMenu.items, groupPath)
  if (!group || !group.items) return null
  return { title: group.title || group.name, rows: group.items.map(rowFor) }
}

// A new menu with the states of a STATES answer. Items that are not in
// states keep their values. The input is not changed.
export function applyStates(watchMenu, states) {
  if (!watchMenu || !Array.isArray(watchMenu.items)) return watchMenu
  const map = states && typeof states === 'object' ? states : {}
  const copy = (item) => {
    const out = Object.assign({}, item)
    if (Object.prototype.hasOwnProperty.call(map, item.path)) Object.assign(out, map[item.path])
    if (item.items) out.items = item.items.map(copy)
    return out
  }
  return Object.assign({}, watchMenu, { items: watchMenu.items.map(copy) })
}

// The shape of a screen: the same paths, kinds and right slots in the same
// order. If the shape is the same, the page can update the rows in place.
export function screenShape(screen) {
  if (!screen) return ''
  return screen.rows.map((r) => r.path + ':' + r.kind + (r.rightSlot ? ':r' : '')).join('|')
}

// The state fields of a watch item (messages.js: state, color, lead, on).
const STATE_FIELDS = ['state', 'color', 'lead', 'on']

// A new MENU answer that came without states (its template failed) keeps
// the states of the old menu, but only for an item with the same path, type
// and name: menu.json can have changed. The input is not changed.
export function carryStates(newMenu, oldMenu) {
  if (!newMenu || !Array.isArray(newMenu.items)) return newMenu
  const old = {}
  const index = (items) => {
    for (const it of items || []) {
      if (it && typeof it.path === 'string') old[it.path] = it
      if (it && it.items) index(it.items)
    }
  }
  if (oldMenu && Array.isArray(oldMenu.items)) index(oldMenu.items)
  const copy = (item) => {
    const out = Object.assign({}, item)
    const o = old[item.path]
    if (o && o.type === item.type && o.name === item.name) {
      for (const f of STATE_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(o, f) && !Object.prototype.hasOwnProperty.call(out, f)) out[f] = o[f]
      }
    }
    if (item.items) out.items = item.items.map(copy)
    return out
  }
  return Object.assign({}, newMenu, { items: newMenu.items.map(copy) })
}
