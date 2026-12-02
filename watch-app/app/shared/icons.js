// Row icons (SPEC.md, "Row icons"). Each icon is an MDI name of the app font
// (mdi-glyphs.js, made by tools/make_icon_font.py). menu.json has no icon
// field, and the app does not add fields to the file. The Side Service takes
// the icon of a row from the first source that gives one:
//
// 1. The `icon` attribute of the entity of the item in HA, for example
//    "mdi:garage" (iconFromHa; states.js reads it with the state template).
//    An icon that is not in the font counts as no icon.
// 2. The rules below, from the entity and the service of the item. The first
//    rule that matches wins:
//
//   group                                         -> the icon of its first child that is not 'circle-small'
//   entity or service domain "cover"              -> 'garage'
//   entity domain "lock"                          -> 'car'   (in menu.json the only lock is the car)
//   entity domain "camera", service domain "dahua",
//     or "door" in the entity or service name      -> 'door'
//   entity or service domain "media_player",
//     or the word "tv" in the entity or service name -> 'television'
//   the word "pc" in the entity or service name   -> 'desktop-tower'
//   entity or service domain "light" or "switch"  -> 'lightbulb'
//   all others                                    -> 'circle-small'

import { MDI_GLYPHS } from './mdi-glyphs.js'

export const ROW_ICONS = ['garage', 'car', 'door', 'television', 'desktop-tower', 'lightbulb', 'circle-small']
export const DEFAULT_ICON = 'circle-small'

// The code point of an MDI name in the app font, or null.
export function glyphOf(name) {
  return typeof name === 'string' && Object.prototype.hasOwnProperty.call(MDI_GLYPHS, name) ? MDI_GLYPHS[name] : null
}

// The MDI name of an HA icon attribute ("mdi:desktop-tower"), or null when
// it is not an MDI icon of the app font.
export function iconFromHa(value) {
  if (typeof value !== 'string' || value.indexOf('mdi:') !== 0) return null
  const name = value.slice(4)
  return glyphOf(name) === null ? null : name
}

function domainOf(id) {
  if (typeof id !== 'string') return ''
  const i = id.indexOf('.')
  return i > 0 ? id.slice(0, i) : ''
}

function objectOf(id) {
  if (typeof id !== 'string') return ''
  const i = id.indexOf('.')
  return i > 0 ? id.slice(i + 1) : ''
}

// "tv" as a word of an object id: "tv_mode", "living_tv", "tv".
function hasWord(objectId, word) {
  return objectId.split(/[^a-z0-9]+/).indexOf(word) !== -1
}

// raw: the original menu.json item (node.raw of shared/menu.js).
// children: the parsed child nodes of a group (node.items), if any.
export function rowIcon(raw, children) {
  const item = raw && typeof raw === 'object' ? raw : {}
  if (item.type === 'group') {
    for (const child of children || []) {
      const icon = rowIcon(child.raw, child.items)
      if (icon !== DEFAULT_ICON) return icon
    }
    return DEFAULT_ICON
  }
  const entity = typeof item.entity === 'string' ? item.entity.toLowerCase() : ''
  const service =
    item.tap_action && typeof item.tap_action.service === 'string' ? item.tap_action.service.toLowerCase() : ''
  const domains = [domainOf(entity), domainOf(service)]
  const objects = [objectOf(entity), objectOf(service)]
  const isDomain = (d) => domains.indexOf(d) !== -1
  const isWord = (w) => objects.some((o) => hasWord(o, w))

  if (isDomain('cover')) return 'garage'
  if (domainOf(entity) === 'lock') return 'car'
  if (domainOf(entity) === 'camera' || domainOf(service) === 'dahua' || isWord('door')) return 'door'
  if (isDomain('media_player') || isWord('tv')) return 'television'
  if (isWord('pc')) return 'desktop-tower'
  if (isDomain('light') || isDomain('switch')) return 'lightbulb'
  return DEFAULT_ICON
}
