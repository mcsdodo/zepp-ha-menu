// The HA service of a menu item (SPEC.md, "Messages": CALL by path).
// Used by the Side Service, which takes the service and the data from its
// own copy of menu.json. The watch never sends a service name.
//
//   tap, template  tap_action.service ("domain.service") with tap_action.data
//   toggle         <domain of entity>.toggle with { entity_id: entity }
//
// No @zos imports.

// "domain.service" and "domain.object": lowercase letters, digits and "_".
// The check keeps a path such as "../" or "?" out of the service URL.
export const SERVICE_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

// node: a parsed menu node (menu.js parseMenu). Returns
// { domain, service, data } or null if the item has no valid action.
export function serviceOf(node) {
  if (!node || typeof node !== 'object') return null
  const raw = isPlainObject(node.raw) ? node.raw : {}
  if (node.type === 'toggle') {
    const entity = raw.entity
    if (typeof entity !== 'string' || !SERVICE_ID.test(entity)) return null
    return { domain: entity.split('.')[0], service: 'toggle', data: { entity_id: entity } }
  }
  if (node.type === 'tap' || node.type === 'template') {
    const ta = raw.tap_action
    if (!isPlainObject(ta)) return null
    // "action" is the newer HA name of the same field. menu.json uses "service".
    const id = typeof ta.service === 'string' ? ta.service : typeof ta.action === 'string' ? ta.action : ''
    if (!SERVICE_ID.test(id)) return null
    const dot = id.indexOf('.')
    const data = isPlainObject(ta.data) ? ta.data : {}
    return { domain: id.slice(0, dot), service: id.slice(dot + 1), data: data }
  }
  return null
}

// The confirm field of tap_action, for the watch: the text, true when the
// field is set but is not a text, or null when there is no confirm.
export function confirmOf(node) {
  const raw = node && isPlainObject(node.raw) ? node.raw : {}
  const ta = raw.tap_action
  if (!isPlainObject(ta) || !ta.confirm) return null
  return typeof ta.confirm === 'string' ? ta.confirm : true
}
