// Row icons. menu.json has no icon field, and the app does not add fields to
// the file. So the Side Service chooses the icon of a row from the entity and
// the service of the item. The first rule that matches wins:
//
//   group                                         -> the icon of its first child that is not 'dot'
//   entity or service domain "cover"              -> 'garage'
//   entity domain "lock"                          -> 'car'   (in menu.json the only lock is the car)
//   entity domain "camera", service domain "dahua",
//     or "door" in the entity or service name      -> 'door'
//   entity or service domain "media_player",
//     or the word "tv" in the entity or service name -> 'tv'
//   entity or service domain "light" or "switch"  -> 'bulb'
//   all others                                    -> 'dot'
//
// The shapes are the icons of the spec page (tools/spec_page.py, ICON) and the
// extra shapes of tools/make_icons.py.

export const ROW_ICONS = ['garage', 'car', 'door', 'tv', 'bulb', 'dot']
export const DEFAULT_ICON = 'dot'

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
  if (isDomain('media_player') || isWord('tv')) return 'tv'
  if (isDomain('light') || isDomain('switch')) return 'bulb'
  return DEFAULT_ICON
}
