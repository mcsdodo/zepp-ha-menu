// The list model of one watch screen, from the MENU answer.
// The page turns it into SCROLL_LIST data. No @zos imports here.

import { TEXTS } from './texts.js'

// Row kinds. Each kind is one item_config type of the SCROLL_LIST.
export const ROW_KINDS = {
  item: 1, // template, tap, toggle: name (M2 adds the state line)
  group: 2, // name and ">"
  unsupported: 3 // grey name and "nepodporované"
}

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

function rowFor(item) {
  if (item.type === 'group') {
    return { path: item.path, kind: ROW_KINDS.group, name: item.name, sub: '', more: '>' }
  }
  if (item.type === 'template' || item.type === 'tap' || item.type === 'toggle') {
    return { path: item.path, kind: ROW_KINDS.item, name: item.name, sub: '', more: '' }
  }
  return { path: item.path, kind: ROW_KINDS.unsupported, name: item.name, sub: TEXTS.unsupported, more: '' }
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

// SCROLL_LIST data for the rows: data_array and data_type_config.
// One data_type_config entry for each run of rows of the same kind.
// start and end form a closed interval [start, end] (SCROLL_LIST doc).
export function scrollListData(rows) {
  const dataArray = rows.map((r) => ({ name: r.name, sub: r.sub, more: r.more }))
  const typeConfig = []
  rows.forEach((r, i) => {
    const last = typeConfig[typeConfig.length - 1]
    if (last && last.type_id === r.kind && last.end === i - 1) {
      last.end = i
    } else {
      typeConfig.push({ start: i, end: i, type_id: r.kind })
    }
  })
  return {
    data_array: dataArray,
    data_count: dataArray.length,
    data_type_config: typeConfig,
    data_type_config_count: typeConfig.length
  }
}
