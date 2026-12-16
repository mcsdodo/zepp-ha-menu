// One function for each websocket command of DESIGN.md 5.2, and the core
// render_template subscription (DESIGN.md 5.2, under the info result).
// The panel talks to HA only through this file.

const call = (hass, type, params = {}) => hass.callWS(Object.assign({ type }, params))

export const info = (hass) => call(hass, 'ha_menu/info')
export const menuGet = (hass) => call(hass, 'ha_menu/menu/get')
export const menuValidate = (hass, menu) => call(hass, 'ha_menu/menu/validate', { menu })
// replaceFailed: the save may replace a stored menu that failed on load (DESIGN.md 6.1).
export const menuSave = (hass, menu, baseRev, replaceFailed = false) => call(hass, 'ha_menu/menu/save',
  Object.assign({ menu, base_rev: baseRev }, replaceFailed ? { replace_failed: true } : {}))
export const preview = (hass, menu) => call(hass, 'ha_menu/preview', { menu })

// params: {value?, option?, button?, pin?}
export function testCall(hass, item, params = {}) {
  const p = { item }
  for (const k of ['value', 'option', 'button', 'pin']) if (params[k] !== undefined && params[k] !== '') p[k] = params[k]
  return call(hass, 'ha_menu/test_call', p)
}

export const importMenu = (hass, data, format = 'auto') => call(hass, 'ha_menu/import', { data, format })
export const exportMenu = (hass) => call(hass, 'ha_menu/export')
export const areaSuggest = (hass, areaId) => call(hass, 'ha_menu/area/suggest', { area_id: areaId })
export const entitySuggest = (hass, entityIds) => call(hass, 'ha_menu/entity/suggest', { entity_ids: entityIds })
export const checkTemplate = (hass, template) => call(hass, 'ha_menu/check_template', { template })
export const pinSet = (hass, itemId, pin) => call(hass, 'ha_menu/pin/set', { item_id: itemId, pin })
export const pinStatus = (hass) => call(hass, 'ha_menu/pin/status')
export const pinUnlock = (hass, itemId) => call(hass, 'ha_menu/pin/unlock', { item_id: itemId })
export const usersList = (hass) => call(hass, 'ha_menu/users/list')
export const usersSetAllowed = (hass, userIds) => call(hass, 'ha_menu/users/set_allowed', { user_ids: userIds })
export const tokenCreate = (hass, name = 'Watch') => call(hass, 'ha_menu/token/create', { name })
export const optionsGet = (hass) => call(hass, 'ha_menu/options/get')
export const optionsSet = (hass, options) => call(hass, 'ha_menu/options/set', options)
export const watchesList = (hass) => call(hass, 'ha_menu/watches/list')
export const watchesForget = (hass, key) => call(hass, 'ha_menu/watches/forget', { key })
export const diagnostics = (hass) => call(hass, 'ha_menu/diagnostics')

// ha_menu/subscribe: onEvent gets {event: "saved", rev} and {event: "watch", key}.
// Returns a promise of the unsubscribe function.
export function subscribe(hass, onEvent) {
  return hass.connection.subscribeMessage(onEvent, { type: 'ha_menu/subscribe' })
}

// The core render_template subscription, with report_errors and a 3 s
// timeout. onResult gets {result} or {error}. Returns a promise of the
// unsubscribe function.
export function renderTemplate(hass, template, onResult) {
  return hass.connection.subscribeMessage(
    (msg) => {
      if (msg && msg.error !== undefined) onResult({ error: String(msg.error), level: msg.level })
      else onResult({ result: msg ? msg.result : '' })
    },
    { type: 'render_template', template, report_errors: true, timeout: 3 },
  )
}

// The text of a websocket error for the user (DESIGN.md 5.1: the panel
// shows message). An `invalid` error has the list of errors as JSON text in
// its message (DESIGN.md 5.1): the text is then "message (path)" for each
// entry, one entry on each line. A command that is in flight when the
// connection drops is rejected with the whole result message
// {type: "result", success: false, error: {code, message}} (the websocket
// library of the HA frontend): the text then comes from its error.
export function errorText(err) {
  if (!err) return ''
  if (typeof err === 'string') return err
  if (typeof err !== 'object') return String(err)
  if (err.message) return err.code === 'invalid' ? invalidText(String(err.message)) : String(err.message)
  if (err.error && typeof err.error === 'object') return errorText(err.error)
  if (err.code !== undefined && err.code !== null && err.code !== '') return String(err.code)
  if (typeof err.error === 'string' && err.error) return err.error
  try {
    return JSON.stringify(err)
  } catch (e) {
    return String(err)
  }
}

function invalidText(message) {
  let list
  try {
    list = JSON.parse(message)
  } catch (e) {
    return message
  }
  if (!Array.isArray(list) || !list.length) return message
  return list.map((e) => {
    if (!e || typeof e !== 'object') return String(e)
    const text = e.message || e.code || ''
    return e.path ? text + ' (' + e.path + ')' : text
  }).join('\n')
}
