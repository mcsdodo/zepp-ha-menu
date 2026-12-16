// Pure functions on the menu draft (DESIGN.md 11.9): new id, add, move, delete,
// type change, draft diff, tile slots. No DOM, no hass. The backend checks each
// save again (DESIGN.md 5.2, 6.7); these functions only keep the draft tidy.
// Each function returns a new menu or a new item. The input stays as it is.

export const TYPES = ['action', 'toggle', 'info', 'group', 'cover', 'level', 'select', 'app']
export const COLORS = ['ok', 'bad', 'on', 'muted']
export const MARKS = ['lock', 'lock-open', 'pause']
export const BUTTONS = ['open', 'stop', 'close']
export const ID_RE = /^[a-z0-9]{6}$/
export const ENTITY_RE = /^[a-z0-9_]+\.[a-z0-9_]+$/

// DESIGN.md 6.4: the types that may have each field. id, type, name, icon,
// hidden and visible are allowed on all types.
const ALL = TYPES
export const FIELD_TYPES = {
  id: ALL,
  type: ALL,
  name: ALL,
  icon: ALL,
  hidden: ALL,
  visible: ALL,
  entity: ['action', 'toggle', 'info', 'cover', 'level', 'select'],
  state: ['action', 'toggle', 'info', 'group', 'cover', 'level', 'select'],
  states: ['action', 'toggle', 'info', 'cover', 'select'],
  color: ['action', 'toggle', 'info', 'group', 'cover', 'level', 'select'],
  confirm: ['action', 'toggle', 'cover'],
  pin: ['action', 'toggle', 'cover'],
  exit: ['action', 'toggle', 'cover', 'level', 'select'],
  tap: ['action'],
  history: ['info'],
  items: ['group'],
  title: ['group'],
  buttons: ['cover'],
  mode: ['select'],
  level: ['level'],
  app: ['app'],
}

// The types that need an entity (DESIGN.md 6.4).
export const ENTITY_REQUIRED = ['toggle', 'cover', 'level', 'select']

export function allows(type, field) {
  const list = FIELD_TYPES[field]
  return Array.isArray(list) && list.indexOf(type) !== -1
}

export function clone(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v))
}

export function emptyMenu() {
  return { version: 1, title: 'Home', chips: [], card: { tiles: [], title: '' }, items: [] }
}

// A menu with all top-level fields present (a stored menu has them; an
// import or an old draft may not).
export function normalize(menu) {
  const m = clone(menu) || emptyMenu()
  if (typeof m.version !== 'number') m.version = 1
  if (typeof m.title !== 'string') m.title = 'Home'
  if (!Array.isArray(m.chips)) m.chips = []
  if (!m.card || typeof m.card !== 'object') m.card = { tiles: [], title: '' }
  if (!Array.isArray(m.card.tiles)) m.card.tiles = []
  if (typeof m.card.title !== 'string') m.card.title = ''
  if (!Array.isArray(m.items)) m.items = []
  return m
}

// ---- ids ----

function randomChars(n, rand) {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789'
  let s = ''
  for (let i = 0; i < n; i++) s += abc[Math.floor(rand() * abc.length) % abc.length]
  return s
}

function defaultRand() {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const a = new Uint32Array(1)
    crypto.getRandomValues(a)
    return a[0] / 4294967296
  }
  return Math.random()
}

// All ids of the menu: items at all levels and chips (DESIGN.md 6.4: unique in
// the menu, items and chips).
export function allIds(menu) {
  const out = new Set()
  walk(menu, (it) => { if (it && typeof it.id === 'string') out.add(it.id) })
  for (const c of (menu && menu.chips) || []) if (c && typeof c.id === 'string') out.add(c.id)
  return out
}

export function newId(menu, rand = defaultRand) {
  const used = menu instanceof Set ? menu : allIds(menu)
  for (let i = 0; i < 1000; i++) {
    const id = randomChars(6, rand)
    if (!used.has(id)) return id
  }
  throw new Error('no free id')
}

// ---- walk and find ----

// Calls fn(item, parentGroup or null, depth) for each item, parents first.
// depth 1 is the home list.
export function walk(menu, fn) {
  const go = (list, parent, depth) => {
    for (const it of list || []) {
      fn(it, parent, depth)
      if (it && it.type === 'group' && Array.isArray(it.items)) go(it.items, it, depth + 1)
    }
  }
  go(menu && menu.items, null, 1)
}

// {item, parent, list, index, depth} or null.
export function find(menu, id) {
  let res = null
  const go = (list, parent, depth) => {
    for (let i = 0; i < (list || []).length && !res; i++) {
      const it = list[i]
      if (it && it.id === id) { res = { item: it, parent, list, index: i, depth }; return }
      if (it && it.type === 'group' && Array.isArray(it.items)) go(it.items, it, depth + 1)
    }
  }
  go(menu && menu.items, null, 1)
  return res
}

// The ids of the item and all items under it.
export function subtreeIds(item) {
  const out = []
  const go = (it) => {
    if (!it) return
    out.push(it.id)
    if (it.type === 'group') for (const c of it.items || []) go(c)
  }
  go(item)
  return out
}

// The number of list levels that a group adds under itself: 0 for a non-group
// item, 1 for a group with no group child.
export function groupDepth(item) {
  if (!item || item.type !== 'group') return 0
  let d = 0
  for (const c of item.items || []) d = Math.max(d, groupDepth(c))
  return 1 + d
}

// True when the item or a parent group is hidden.
export function isHiddenPath(menu, id) {
  let res = false
  const go = (list, hiddenAbove) => {
    for (const it of list || []) {
      const h = hiddenAbove || !!it.hidden
      if (it.id === id) { res = h; return true }
      if (it.type === 'group' && go(it.items, h)) return true
    }
    return false
  }
  go(menu && menu.items, false)
  return res
}

// The list of the group with this id, or the home list for null.
function listOf(menu, groupId) {
  if (groupId == null) return menu.items
  const f = find(menu, groupId)
  if (!f || f.item.type !== 'group') return null
  if (!Array.isArray(f.item.items)) f.item.items = []
  return f.item.items
}

// ---- edit ----

// A new item of a type, with the fields it needs (DESIGN.md 6.3, 6.4).
export function newItem(type, menu, name = '', rand = defaultRand) {
  const item = { id: newId(menu, rand), type, name: name || '' }
  return withTypeDefaults(item)
}

function withTypeDefaults(item) {
  if (item.type === 'action' && !item.tap) item.tap = { action: '' }
  if (item.type === 'group' && !Array.isArray(item.items)) item.items = []
  if (item.type === 'app' && !item.app) item.app = { target: 'music' }
  if (item.type === 'cover' && !item.buttons) item.buttons = BUTTONS.slice()
  return item
}

// Adds an item at the end of a list (groupId null: home list), or at index.
export function addItem(menu, item, groupId = null, index = null) {
  const m = clone(menu)
  const list = listOf(m, groupId)
  if (!list) throw new Error('no such group: ' + groupId)
  const it = clone(item)
  if (index == null || index < 0 || index > list.length) list.push(it)
  else list.splice(index, 0, it)
  return m
}

// Copies of items for this menu: an id that is wrong, or that the menu or an
// earlier copy uses, gets a new one (also in a group).
export function freshIds(menu, items) {
  const used = allIds(menu)
  const fix = (it) => {
    if (!ID_RE.test(it.id || '') || used.has(it.id)) it.id = newId(used)
    used.add(it.id)
    for (const c of it.items || []) fix(c)
    return it
  }
  return items.map((it) => fix(clone(it)))
}

// Adds items at the end of a list. Returns {menu, ids of the new items}.
export function addItems(menu, items, groupId = null) {
  const fresh = freshIds(menu, items)
  return { menu: fresh.reduce((m, it) => addItem(m, it, groupId), menu), ids: fresh.map((it) => it.id) }
}

// A copy of the item directly under it, with new ids for it and its children.
// Returns {menu, id of the copy}, or null when the id is not in the menu.
export function copyItem(menu, id) {
  const f = find(menu, id)
  if (!f) return null
  const [copy] = freshIds(menu, [f.item])
  return { menu: addItem(menu, copy, f.parent ? f.parent.id : null, f.index + 1), id: copy.id }
}

// The number of rows that a list can still take (DESIGN.md 6.7).
export function roomIn(menu, groupId, max) {
  return Math.max(0, max - (listOf(menu, groupId) || []).length)
}

// Removes the item (and its children) and their ids from card.tiles
// (DESIGN.md 6.2: each tile id exists).
export function removeItem(menu, id) {
  const m = clone(menu)
  const f = find(m, id)
  if (!f) return m
  const gone = new Set(subtreeIds(f.item))
  f.list.splice(f.index, 1)
  m.card.tiles = (m.card.tiles || []).filter((t) => !gone.has(t))
  if (gone.has(m.card.select)) delete m.card.select
  return m
}

// Changes the fields of one item: patch is an object (a value undefined
// removes the field) or a function that changes the given copy.
export function updateItem(menu, id, patch) {
  const m = clone(menu)
  const f = find(m, id)
  if (!f) return m
  if (typeof patch === 'function') {
    const res = patch(f.item)
    if (res && res !== f.item) f.list[f.index] = res
  } else {
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) delete f.item[k]
      else f.item[k] = clone(v)
    }
  }
  return cleanTiles(m)
}

// Removes from card.tiles the ids that are missing or hidden (DESIGN.md 6.2:
// not hidden, not inside a hidden group).
export function cleanTiles(menu) {
  const m = menu
  const ok = (t) => { const f = find(m, t); return !!f && !isHiddenPath(m, t) }
  m.card.tiles = (m.card.tiles || []).filter(ok)
  // card.select follows the same rule (DESIGN.md 6.2, 11.5).
  if (m.card.select && !ok(m.card.select)) delete m.card.select
  return m
}

export function setHidden(menu, id, hidden) {
  return updateItem(menu, id, { hidden: hidden ? true : undefined })
}

// Moves an item to a list (groupId null: home) at an index. Refuses a move
// into itself or below itself, and a move that gives more than maxLevels list
// levels (DESIGN.md 6.7: 3, home, group, group). A tile that moves into a
// hidden group leaves card.tiles (DESIGN.md 6.2). Returns {menu, error}.
export function moveItem(menu, id, groupId, index, maxLevels = 3) {
  const f = find(menu, id)
  if (!f) return { menu, error: 'not_found' }
  if (groupId != null) {
    if (subtreeIds(f.item).indexOf(groupId) !== -1) return { menu, error: 'into_itself' }
    const g = find(menu, groupId)
    if (!g || g.item.type !== 'group') return { menu, error: 'not_found' }
    // The target list has level g.depth + 1. The item adds groupDepth levels.
    if (g.depth + 1 + groupDepth(f.item) > maxLevels) return { menu, error: 'too_deep' }
  }
  const m = clone(menu)
  const src = find(m, id)
  const it = src.list.splice(src.index, 1)[0]
  const list = listOf(m, groupId)
  let i = index
  if (i == null || i < 0 || i > list.length) i = list.length
  list.splice(i, 0, it)
  return { menu: cleanTiles(m), error: null }
}

// Moves an item one place up (delta -1) or down (+1) in its own list.
export function moveBy(menu, id, delta) {
  const f = find(menu, id)
  if (!f) return menu
  const j = f.index + delta
  if (j < 0 || j >= f.list.length) return menu
  return moveItem(menu, id, f.parent ? f.parent.id : null, j).menu
}

// The groups that an item can move into: [{id, name, depth}], with the depth
// rule of moveItem. The item itself and its children are left out.
export function moveTargets(menu, id, maxLevels = 3) {
  const f = find(menu, id)
  const out = []
  if (!f) return out
  const below = new Set(subtreeIds(f.item))
  walk(menu, (it, parent, depth) => {
    if (it.type !== 'group' || below.has(it.id)) return
    if (depth + 1 + groupDepth(f.item) > maxLevels) return
    out.push({ id: it.id, name: it.name, depth })
  })
  return out
}

// Changes the type of an item. Keeps the fields that the new type allows and
// drops the rest (DESIGN.md 11.4). Returns {item, dropped: [field names]}.
export function changeType(item, type) {
  const out = {}
  const dropped = []
  for (const [k, v] of Object.entries(item)) {
    if (k === 'type') continue
    if (allows(type, k)) out[k] = clone(v)
    else dropped.push(k)
  }
  out.type = type
  // Keys in a stable order: id, type, name first.
  const ordered = { id: out.id, type, name: out.name }
  for (const [k, v] of Object.entries(out)) if (!(k in ordered)) ordered[k] = v
  // A PIN in mode code is only for an action, or a toggle of domain lock.
  if (ordered.pin && ordered.pin.mode === 'code' && !pinCodeAllowed(ordered)) {
    ordered.pin = { mode: 'check' }
  }
  return { item: withTypeDefaults(ordered), dropped }
}

// DESIGN.md 6.4: mode code only on an action item, or a toggle of domain lock.
export function pinCodeAllowed(item) {
  if (!item) return false
  if (item.type === 'action') return true
  return item.type === 'toggle' && typeof item.entity === 'string' && item.entity.split('.')[0] === 'lock'
}

// ---- card tiles ----

// The 3 tile slots: an id or null each.
export function tileSlots(menu) {
  const t = (menu && menu.card && menu.card.tiles) || []
  return [0, 1, 2].map((i) => (typeof t[i] === 'string' ? t[i] : null))
}

// The slot (0 to 2) of an item id, or -1.
export function tileOf(menu, id) {
  return tileSlots(menu).indexOf(id)
}

// Puts an id into a slot (null clears it). An id is in one slot at most.
// The list has no holes: empty slots go to the end (DESIGN.md 6.2: tiles is a
// list of 0 to 3 ids).
export function setTile(menu, slot, id) {
  const m = clone(menu)
  const slots = tileSlots(m).map((s) => (s === id ? null : s))
  slots[slot] = id || null
  m.card.tiles = slots.filter((s) => s)
  return m
}

// The item of the SELECT key on the card (DESIGN.md 6.2, 8.7): an id, or ''
// for "Open the app".
export function selectOf(menu) {
  const v = menu && menu.card && menu.card.select
  return typeof v === 'string' ? v : ''
}

// Sets card.select. An empty id removes the field, so a menu that never had
// a select stays the same.
export function setSelect(menu, id) {
  const m = clone(menu)
  if (id) m.card.select = id
  else delete m.card.select
  return m
}

// The items that can be a tile: all levels, not hidden, not in a hidden group.
// [{id, name, path}] where path is the names of the parent groups.
export function tileChoices(menu) {
  const out = []
  const go = (list, names, hidden) => {
    for (const it of list || []) {
      const h = hidden || !!it.hidden
      if (!h) out.push({ id: it.id, name: it.name, type: it.type, path: names.slice() })
      if (it.type === 'group') go(it.items, names.concat([it.name]), h)
    }
  }
  go(menu && menu.items, [], false)
  return out
}

// The ids that the card shows: card.tiles, else the first 3 top-level items
// (DESIGN.md 8.7). A hidden item never goes to the phone (DESIGN.md 7.3), so
// the watch takes the first 3 items that are not hidden.
export function cardTiles(menu) {
  const t = (menu && menu.card && menu.card.tiles) || []
  if (t.length) return t.slice(0, 3)
  return ((menu && menu.items) || []).filter((it) => !it.hidden).slice(0, 3).map((it) => it.id)
}

// ---- draft diff ----

function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']'
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}'
  }
  return JSON.stringify(v === undefined ? null : v)
}

export function sameMenu(a, b) {
  return canonical(a) === canonical(b)
}

// The ids added, changed and removed from saved to draft (items at all levels
// and chips). A group whose own fields changed is "changed"; a change of a
// child only is not a change of the group.
export function draftDiff(saved, draft) {
  const flat = (menu) => {
    const out = new Map()
    walk(menu, (it) => {
      const own = Object.assign({}, it)
      if (own.type === 'group') own.items = (it.items || []).map((c) => c.id)
      out.set(it.id, own)
    })
    for (const c of (menu && menu.chips) || []) out.set(c.id, c)
    return out
  }
  const a = flat(saved)
  const b = flat(draft)
  const added = []
  const changed = []
  const removed = []
  for (const [id, v] of b) {
    if (!a.has(id)) added.push(id)
    else if (canonical(a.get(id)) !== canonical(v)) changed.push(id)
  }
  for (const id of a.keys()) if (!b.has(id)) removed.push(id)
  return { added, changed, removed }
}

// An HA Menu export file (DESIGN.md 6.9): an object with "format": "ha_menu".
// The import dialog refuses another file before it calls ha_menu/import.
export function isExportFile(data) {
  return !!data && typeof data === 'object' && !Array.isArray(data) && data.format === 'ha_menu'
}

// ---- the import dialog (DESIGN.md 11.8) ----

const TARGET_KEYS = ['entity_id', 'device_id', 'area_id', 'floor_id', 'label_id']
const listText = (v) => (Array.isArray(v) ? v.map(String).join(', ') : String(v))
const domainOf = (entity) => (typeof entity === 'string' ? entity.split('.')[0] : '')

// The list of a select item (DESIGN.md 6.6), from the table select_domains of
// ha_menu/info and the HA state of the entity: {modes, mode, service, options,
// value}. modes: the modes of the domain, [] for a domain with one `options`.
export function selectList(info, item, state) {
  const d = ((info || {}).select_domains || {})[domainOf(item.entity)] || {}
  const modes = Object.keys(d.modes || {})
  const mode = item.mode || modes[0] || ''
  const spec = modes.length ? d.modes[mode] || {} : { service: d.service, options: 'options', value: null }
  const attrs = (state && state.attributes) || {}
  const list = attrs[spec.options]
  const value = spec.value ? attrs[spec.value] : state && state.state
  return {
    modes, mode, service: spec.service || '',
    options: Array.isArray(list) ? list.map(String) : [],
    value: value === undefined || value === null ? '' : String(value),
  }
}

// The field `mode` of the item when it gets this entity: the same mode if the
// domain has it, else undefined (the default mode of the domain).
export function modeFor(info, item, entity) {
  return item.mode && selectList(info, { entity }).modes.includes(item.mode) ? item.mode : undefined
}

// What a tap of the item does, from the item alone and the tables of
// ha_menu/info (DESIGN.md 6.6). Returns a text key with its variables
// ({key, vars}), or a plain text ({text}) when no text key fits.
export function importTap(item, info = {}) {
  const it = item || {}
  const entity = it.entity || ''
  const via = (services) => ({ key: 'import.tapAction', vars: { action: services, target: entity } })
  if (it.type === 'action') {
    const tap = it.tap || {}
    const target = tap.target && typeof tap.target === 'object' ? tap.target : null
    const key = target && TARGET_KEYS.find((k) => target[k] !== undefined && target[k] !== '')
    if (!key) return { text: String(tap.action || '') }
    return { key: 'import.tapAction', vars: { action: String(tap.action || ''), target: listText(target[key]) } }
  }
  if (it.type === 'toggle') {
    const d = (info.toggle_domains || {})[domainOf(entity)]
    return d ? { key: 'tap.toggleLine', vars: { entity, on: d.turn_on, off: d.turn_off } } : { text: entity }
  }
  if (it.type === 'cover') {
    const d = (info.cover_domains || {})[domainOf(entity)]
    if (!d) return { text: entity }
    const buttons = Array.isArray(it.buttons) && it.buttons.length ? it.buttons : BUTTONS
    return via(BUTTONS.filter((b) => buttons.includes(b)).map((b) => d[b]).join(', '))
  }
  if (it.type === 'level') {
    const d = (info.level_domains || {})[domainOf(entity)]
    return d ? via(d.service) : { text: entity }
  }
  if (it.type === 'select') {
    const { service } = selectList(info, it)
    return service ? via(service) : { text: entity }
  }
  if (it.type === 'app') return { key: 'import.tapApp', vars: { app: (it.app && it.app.target) || '' } }
  return { key: 'import.tapNone' }
}

// The marks of an imported item. `saved` is the item with the same id in the
// saved menu, or null for an added item. Each mark is {key, warn}: warn marks
// show in the warning color.
export function importMarks(saved, item) {
  const it = item || {}
  const marks = []
  const mark = (key, warn = false) => marks.push({ key, warn })
  if (!saved) {
    if (it.pin) mark('import.markPin')
    if (it.confirm) mark('import.markConfirm')
    if (it.type === 'action' && !it.pin && !it.confirm) mark('import.markNoSafety', true)
    return marks
  }
  if (saved.pin && !it.pin) mark('import.markPinRemoved', true)
  else if (saved.pin && it.pin && canonical(saved.pin) !== canonical(it.pin)) mark('import.markPinMode')
  if (saved.confirm && !it.confirm) mark('import.markConfirmRemoved', true)
  else if (saved.confirm && it.confirm && canonical(saved.confirm) !== canonical(it.confirm)) mark('import.markConfirmChanged')
  const action = (x) => canonical({ type: x.type, mode: x.mode, tap: x.tap, buttons: x.buttons, level: x.level, app: x.app })
  if (action(saved) !== action(it)) mark('import.markAction', true)
  if ((saved.entity || '') !== (it.entity || '')) mark('import.markEntity', true)
  return marks
}

// ---- counts and limits ----

export function countItems(menu) {
  let n = 0
  walk(menu, () => { n++ })
  return n
}

// The id of each list (null: home) with more rows than the limit.
export function longLists(menu, limit) {
  const out = []
  if (((menu && menu.items) || []).length >= limit) out.push(null)
  walk(menu, (it) => {
    if (it.type === 'group' && (it.items || []).length >= limit) out.push(it.id)
  })
  return out
}

// A validation path of the backend ("items[2].items[0].name", DESIGN.md 5.1)
// to the id of the item that it names, or null (a top-level field or a chip).
export function itemIdOfPath(menu, path) {
  if (typeof path !== 'string') return null
  const re = /items\[(\d+)\]/g
  let list = menu && menu.items
  let item = null
  let m
  let pos = 0
  while ((m = re.exec(path)) !== null) {
    if (m.index !== pos && path.slice(pos, m.index) !== '.') break
    if (!Array.isArray(list)) return item ? item.id : null
    item = list[Number(m[1])]
    if (!item) return null
    list = item.items
    pos = re.lastIndex
  }
  return item ? item.id : null
}

// True when the error goes away with the field. `not_allowed_here` of a PIN mode
// is a wrong value of a field that the item needs: the editor corrects it.
export function canRemoveField(err) {
  return err.code === 'not_allowed_here' && !String(err.path || '').endsWith('.pin.mode')
}

// Removes the field at a validation path, for an error "Unknown field" of a
// menu of a newer version (DESIGN.md 11.3). A key of the states map can have a
// point, so each step takes the longest key that fits. A path that is not
// there, and a list entry, change nothing.
export function removeField(menu, path) {
  const m = clone(menu)
  const go = (obj, rest) => {
    const at = /^\[(\d+)\]\.?/.exec(rest)
    if (at) return Array.isArray(obj) ? go(obj[Number(at[1])], rest.slice(at[0].length)) : false
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || !rest) return false
    const keys = Object.keys(obj).filter((k) => rest === k || rest.startsWith(k + '.') || rest.startsWith(k + '['))
    for (const k of keys.sort((a, b) => b.length - a.length)) {
      if (rest === k) { delete obj[k]; return true }
      if (go(obj[k], rest.slice(k.length).replace(/^\./, ''))) return true
    }
    return false
  }
  go(m, String(path || ''))
  return m
}

// ---- action field (DESIGN.md 11.2, "Action selector to tap") ----

// The value of the HA action selector for a tap.
export function actionValueFromTap(tap) {
  if (!tap || !tap.action) return []
  const step = { action: tap.action }
  if (tap.target && Object.keys(tap.target).length) step.target = clone(tap.target)
  if (tap.data && Object.keys(tap.data).length) step.data = clone(tap.data)
  return [step]
}

// The tap of an action selector value: {tap} or {error: 'one_action'}.
// One element only, with the key action; action, target and data are copied;
// metadata and other keys are dropped.
export function tapFromActionValue(value) {
  const list = Array.isArray(value) ? value : (value && typeof value === 'object' ? [value] : [])
  if (list.length === 0) return { tap: { action: '' } }
  if (list.length > 1 || !list[0] || typeof list[0].action !== 'string') return { error: 'one_action' }
  const s = list[0]
  const tap = { action: s.action }
  if (s.target && typeof s.target === 'object' && Object.keys(s.target).length) tap.target = clone(s.target)
  if (s.data && typeof s.data === 'object' && Object.keys(s.data).length) tap.data = clone(s.data)
  return { tap }
}

// ---- truth rule (DESIGN.md 7.2 step 2), for the live previews ----

export function truthy(result) {
  const s = String(result == null ? '' : result).trim().toLowerCase()
  return ['false', '0', 'no', 'off', 'none', ''].indexOf(s) === -1
}

export function isTemplate(text) {
  return typeof text === 'string' && (text.indexOf('{{') !== -1 || text.indexOf('{%') !== -1)
}

// ---- chips line (DESIGN.md 8.5 "Chips"; SPEC.md "Home chips") ----

// The watch draws the chips in order and stops at the first chip that does not
// fit whole on the line. The panel uses the chip shape of the spec page
// (watch-app/tools/spec_page.py chips_row): 22 px left part with the glyph,
// 6 px gap, the text, 22 px right part, 8 px between chips, text 18 px at about
// 0.56 of the size per character. The line is the row width, 400 px.
export const CHIP_LINE = { width: 400, left: 28, right: 22, gap: 8, size: 18, charW: 0.56, maxChars: 12 }

export function chipWidth(text, g = CHIP_LINE) {
  const s = String(text || '').slice(0, g.maxChars)
  return g.left + s.length * g.size * g.charW + g.right
}

// The number of chips, from the first, before the cut: the chips at this
// index and after it are not drawn. A chip with an empty text is not drawn
// and takes no room.
export function chipsThatFit(texts, g = CHIP_LINE) {
  let used = 0
  let n = 0
  for (const t of texts) {
    if (!t) { n++; continue }
    const w = chipWidth(t, g) + (used > 0 ? g.gap : 0)
    if (used + w > g.width) break
    used += w
    n++
  }
  return n
}
