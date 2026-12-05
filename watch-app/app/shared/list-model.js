// The list model of one watch screen, from the MENU answer
// (ha-integration/DESIGN.md 7.6, 7.7, 8.1, 8.5). The page draws one row for
// each entry. No @zos imports here. Texts come through t (i18n.js).
//
// An item of the menu is its static fields (STATIC_FIELDS) plus its record
// (state, raw, color, mark, icon, glyph, and the fields of its type). A new
// record from STATES or from a CALL answer replaces the old record whole.
//
// Row: { id, type, kind, name, sub, tone, icon, glyph, iconTone, lead, right,
//        nameTone, rightSlot, action, confirm, toggle, on, pin, locked, exit }
//   kind:     'item', 'group' or 'unsupported'
//   sub:      the state line
//   tone:     color of the state line: 'ok' | 'bad' | 'on' | 'muted'
//   glyph:    the code point of the icon in the app font (assets.js glyphFor)
//   iconTone: the tone of the icon, 'plain' for the neutral grey
//   lead:     the small icon before the state line: 'lock', 'lock-open',
//             'pause' or ''
//   right:    'toggle-on' | 'toggle-off' | 'chev' | 'none'
//   nameTone: 'plain' (white) or 'muted' (unsupported item)
//   rightSlot: true if the row keeps room for a right part
//   action:   'call' (action, toggle: a tap sends CALL), 'open' (a group:
//             open its screen), 'screen' (cover, level, select, info with
//             history: open the screen of the item), 'app' (open a watch
//             app), 'none'
//   confirm:  the confirm text of the record ('' if the row needs no second tap)
//   toggle:   true for a toggle item; on: true, false, or null when not known
//   pin:      the item needs a PIN (the PIN screen opens before the call)
//   locked:   the PIN of the item is locked: the row shows "locked" and a
//             tap opens nothing
//   exit:     after a good result the watch goes to the watch face

import { stateText, groupText } from './texts.js'
import { glyphFor } from './assets.js'

export const ROW_KINDS = { item: 'item', group: 'group', unsupported: 'unsupported' }
export const ITEM_TYPES = ['action', 'toggle', 'info', 'group', 'cover', 'level', 'select', 'app']
export const TONES = ['ok', 'bad', 'on', 'muted']
const LEADS = ['lock', 'lock-open', 'pause']
// The fields that a new record does not replace (DESIGN.md 8.1).
export const STATIC_FIELDS = ['id', 'type', 'name', 'arev', 'exit', 'title', 'items', 'buttons', 'app', 'history']
// The most chips on the home screen, and the most characters of a chip text.
export const CHIPS_MAX = 3
export const CHIP_TEXT_MAX = 12

export function isSupportedType(type) {
  return ITEM_TYPES.indexOf(type) !== -1
}

// The icon takes the color of the state when the state has a meaning
// (ok, bad, on), else the neutral grey.
function iconToneFor(tone) {
  return tone === 'ok' || tone === 'bad' || tone === 'on' ? tone : 'plain'
}

function str(v) {
  return typeof v === 'string' ? v : ''
}

// The item with this id at any level, or null.
export function findItem(menu, id) {
  const walk = (items) => {
    for (const it of items || []) {
      if (!it) continue
      if (it.id === id) return it
      if (it.items) {
        const hit = walk(it.items)
        if (hit) return hit
      }
    }
    return null
  }
  return menu && Array.isArray(menu.items) && typeof id === 'string' ? walk(menu.items) : null
}

// The group that holds the item id, or null for a top-level item (or no item).
export function findParent(menu, id) {
  const walk = (items, parent) => {
    for (const it of items || []) {
      if (!it) continue
      if (it.id === id) return { parent: parent }
      if (it.items) {
        const hit = walk(it.items, it)
        if (hit) return hit
      }
    }
    return null
  }
  const hit = menu && Array.isArray(menu.items) ? walk(menu.items, null) : null
  return hit ? hit.parent : null
}

// The count of a group (DESIGN.md 8.5, "Group count"): its toggle children
// whose record has no visible: false. all: their number, on: the number
// with on: true.
export function groupCount(group) {
  let all = 0
  let on = 0
  for (const child of (group && group.items) || []) {
    if (!child || child.type !== 'toggle' || child.visible === false) continue
    all += 1
    if (child.on === true) on += 1
  }
  return { on: on, all: all }
}

// The state line of an item that has none: the text of raw (toggle, info,
// cover), the tap hint (action), else ''.
function defaultSub(item, t) {
  switch (item.type) {
    case 'action':
      return str(item.confirm) ? t('tapHintConfirm') : t('tapHint')
    case 'toggle':
    case 'info':
    case 'cover':
      return stateText(str(item.raw), t)
    default:
      return ''
  }
}

function actionOf(item) {
  switch (item.type) {
    case 'action':
    case 'toggle':
      return 'call'
    case 'group':
      return 'open'
    case 'cover':
    case 'level':
    case 'select':
      return 'screen'
    case 'info':
      return item.history === true ? 'screen' : 'none'
    case 'app':
      return 'app'
    default:
      return 'none'
  }
}

// One row of a watch item. t: the text function (i18n.js).
export function rowFor(item, t) {
  const supported = isSupportedType(item.type)
  const row = {
    id: item.id,
    type: item.type,
    kind: !supported ? ROW_KINDS.unsupported : item.type === 'group' ? ROW_KINDS.group : ROW_KINDS.item,
    name: str(item.name),
    icon: str(item.icon),
    glyph: glyphFor(item.glyph),
    lead: '',
    nameTone: 'plain',
    right: 'none',
    sub: '',
    tone: 'muted',
    confirm: '',
    toggle: false,
    on: null,
    pin: false,
    locked: false,
    exit: item.exit === true,
    hidden: item.visible === false
  }
  if (!supported) {
    row.sub = t('unsupported')
    row.nameTone = 'muted'
    row.action = 'none'
    row.rightSlot = false
    row.iconTone = 'plain'
    return row
  }
  const state = str(item.state)
  row.tone = TONES.indexOf(item.color) !== -1 ? item.color : 'muted'
  row.lead = LEADS.indexOf(item.mark) !== -1 ? item.mark : ''
  if (item.type === 'group') {
    const c = groupCount(item)
    row.sub = state || (c.all > 0 ? groupText(c.on, c.all, t) : '')
    if (item.count === true) row.tone = c.on > 0 ? 'on' : 'muted'
    row.right = 'chev'
  } else {
    row.sub = state || defaultSub(item, t)
    if (item.error === 'template' && !state) {
      row.sub = t('templateError')
      row.tone = 'muted'
      row.lead = ''
    }
    if (item.type === 'toggle') {
      row.toggle = true
      row.on = typeof item.on === 'boolean' ? item.on : null
      row.right = row.on === null ? 'none' : row.on ? 'toggle-on' : 'toggle-off'
    } else if (actionOf(item) === 'screen' || item.type === 'app') {
      row.right = 'chev'
    }
  }
  if (item.type === 'action' || item.type === 'toggle' || item.type === 'cover') {
    row.confirm = str(item.confirm)
    row.pin = item.pin === true
    if (typeof item.pin_locked === 'number' && item.pin_locked > 0) {
      row.locked = true
      row.sub = t('locked')
      row.tone = 'muted'
      row.lead = ''
    }
  }
  row.action = actionOf(item)
  // Toggle rows and rows with a chevron keep room for the right part, also
  // when it is not drawn yet, so that the texts do not move when the states come.
  row.rightSlot = row.toggle || row.right === 'chev'
  row.iconTone = iconToneFor(row.tone)
  return row
}

// menu: the MENU answer (with later records). groupId: '' for the home
// screen, or the id of a group. Returns { title, rows } or null if the group
// does not exist. A row whose record has visible: false is not in rows.
export function buildScreen(menu, groupId, t) {
  if (!menu || !Array.isArray(menu.items)) return null
  let title = str(menu.title)
  let items = menu.items
  if (groupId) {
    const group = findItem(menu, groupId)
    if (!group || group.type !== 'group' || !Array.isArray(group.items)) return null
    title = str(group.title) || str(group.name)
    items = group.items
  }
  const rows = []
  for (const it of items) {
    if (!it || typeof it !== 'object') continue
    const row = rowFor(it, t)
    if (!row.hidden) rows.push(row)
  }
  return { title: title, rows: rows }
}

// The chips of the home screen (DESIGN.md 8.5, "Chips"): up to CHIPS_MAX,
// the text cut to CHIP_TEXT_MAX characters. A chip with an empty text is
// not drawn. The page draws them in order and stops at the first chip that
// does not fit whole on the line.
export function chipsOf(menu) {
  const out = []
  for (const c of (menu && Array.isArray(menu.chips) ? menu.chips : []).slice(0, CHIPS_MAX)) {
    if (!c || typeof c !== 'object') continue
    const text = str(c.text).slice(0, CHIP_TEXT_MAX)
    if (!text) continue
    out.push({ id: str(c.id), text: text, tone: TONES.indexOf(c.color) !== -1 ? c.color : 'muted', glyph: glyphFor(c.glyph) })
  }
  return out
}

// The item with the static fields of old and the record rec.
export function withRecord(old, rec) {
  const out = {}
  for (const f of STATIC_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(old, f)) out[f] = old[f]
  }
  for (const k of Object.keys(rec)) {
    if (STATIC_FIELDS.indexOf(k) === -1) out[k] = rec[k]
  }
  return out
}

function mapItems(items, fn) {
  return items.map((it) => {
    const out = fn(it)
    if (Array.isArray(it.items)) out.items = mapItems(it.items, fn)
    return out
  })
}

// A new menu with the records of a STATES answer (DESIGN.md 8.1). Each
// record replaces the record of its item whole; an item with no record keeps
// its record. chips, card.title and phone come from the answer when present.
// skip: optional ids whose record is not applied (a newer CALL answer,
// refresh.js). The input is not changed.
export function applyStates(menu, answer, skip) {
  if (!menu || !Array.isArray(menu.items)) return menu
  const a = answer && typeof answer === 'object' ? answer : {}
  const records = a.records && typeof a.records === 'object' ? a.records : {}
  const drop = Array.isArray(skip) ? skip : []
  const items = mapItems(menu.items, (it) => {
    const has = Object.prototype.hasOwnProperty.call(records, it.id) && drop.indexOf(it.id) === -1
    const rec = has ? records[it.id] : null
    return rec && typeof rec === 'object' ? withRecord(it, rec) : Object.assign({}, it)
  })
  const out = Object.assign({}, menu, { items: items })
  if (Array.isArray(a.chips)) out.chips = a.chips
  if (a.card && typeof a.card === 'object' && typeof a.card.title === 'string') {
    out.card = Object.assign({}, menu.card || {}, { title: a.card.title })
  }
  if (a.phone && typeof a.phone === 'object') out.phone = a.phone
  return out
}

// A new menu with the record of one item (the item of a CALL answer).
export function applyRecord(menu, id, rec) {
  if (!rec || typeof rec !== 'object') return menu
  const records = {}
  records[id] = rec
  return applyStates(menu, { records: records })
}

// The shape of a screen: the same ids, kinds and right slots in the same
// order. If the shape is the same, the page can update the rows in place.
export function screenShape(screen) {
  if (!screen) return ''
  return screen.rows.map((r) => r.id + ':' + r.kind + (r.rightSlot ? ':r' : '')).join('|')
}

// The page and the params that open the app on an item (DESIGN.md 8.7):
// a top-level item: the home page with focus; a child: its group page.
export const HOME_PAGE = 'page/home/index.page'
export const GROUP_PAGE = 'page/group/index.page'

export function itemPageOf(menu, id) {
  const parent = findParent(menu, id)
  if (parent) return { url: GROUP_PAGE, params: JSON.stringify({ id: parent.id, focus: id }) }
  return { url: HOME_PAGE, params: JSON.stringify({ focus: id }) }
}
