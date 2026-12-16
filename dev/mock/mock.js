// A mock of the HA Menu websocket commands (DESIGN.md 5) and of the core
// render_template subscription, for the panel test page. Not committed.

import { selectList } from './frontend/model.js'

const EXAMPLE = {
  version: 1, title: 'Home',
  chips: [
    { id: 'c1a2b3', icon: 'mdi:lightbulb-group', text: "{{ states.light | selectattr('state', 'eq', 'on') | list | count }} on", color: "{{ 'on' if states.light | selectattr('state', 'eq', 'on') | list | count > 0 else 'muted' }}" },
    { id: 'c4d5e6', icon: 'mdi:shield-home', text: "{{ states('alarm_control_panel.security') }}", color: "{{ 'muted' if is_state('alarm_control_panel.security', 'disarmed') else 'ok' }}" },
  ],
  card: { tiles: ['k3f9aa', 'm2x1bb', 'q8w2cc'], title: "Alarm {{ states('alarm_control_panel.security') }}" },
  items: [
    { id: 'k3f9aa', type: 'cover', name: 'Garage', icon: "{{ 'mdi:garage-open' if is_state('cover.garage_door', 'open') else 'mdi:garage' }}", entity: 'cover.garage_door', states: { closed: { color: 'ok' }, open: { color: 'bad' }, '*': { color: 'on' } }, buttons: ['open', 'stop', 'close'] },
    { id: 'm2x1bb', type: 'toggle', name: 'Front door', icon: 'mdi:door', entity: 'lock.front_door', states: { locked: { color: 'ok', mark: 'lock' }, unlocked: { color: 'bad', mark: 'lock-open' } }, confirm: { text: 'Unlock?', when: "{{ is_state('lock.front_door', 'locked') }}" }, exit: true },
    { id: 'q8w2cc', type: 'action', name: 'Goodnight', icon: 'mdi:bed', tap: { action: 'script.goodnight', data: { mode: "{{ 'away' if is_state('input_boolean.guest_mode', 'off') else 'home' }}" } }, confirm: { text: 'Goodnight?' } },
    { id: 's4t1dd', type: 'info', name: 'Outside', icon: 'mdi:thermometer', entity: 'sensor.outside_temperature', state: "{{ states('sensor.outside_temperature') | round(1) }} °C", color: "{{ 'bad' if states('sensor.outside_temperature') | float(0) > 30 else 'muted' }}", history: true },
    { id: 'b8c2ee', type: 'level', name: 'Kitchen light', icon: 'mdi:lightbulb', entity: 'light.kitchen_lights', level: { min: 0, max: 100, step: 10 } },
    { id: 'x7y8ff', type: 'select', name: 'Speed', entity: 'select.speed' },
    { id: 'a9l1gg', type: 'action', name: 'Disarm alarm', icon: 'mdi:shield-home', entity: 'alarm_control_panel.security', state: "{{ states('alarm_control_panel.security') }}", states: { disarmed: { color: 'muted' }, '*': { color: 'ok', mark: 'lock' } }, tap: { action: 'alarm_control_panel.alarm_disarm', target: { entity_id: 'alarm_control_panel.security' } }, pin: { mode: 'code', field: 'code' } },
    { id: 'g5h7hh', type: 'group', name: 'Kitchen', title: 'Kitchen', icon: 'mdi:home-lightbulb', items: [
      { id: 'a1z9ii', type: 'toggle', name: 'Ceiling', entity: 'light.kitchen_lights' },
      { id: 'a2z9jj', type: 'toggle', name: 'Decoration', entity: 'switch.decorative_lights' },
      { id: 'a3z9kk', type: 'level', name: 'Air conditioner', entity: 'climate.hvac' },
      { id: 'a4z9ll', type: 'action', name: 'Close the window', icon: 'mdi:window-shutter', visible: "{{ not is_state('cover.kitchen_window', 'closed') }}", tap: { action: 'cover.close_cover', target: { entity_id: 'cover.kitchen_window' } } },
    ] },
    { id: 'm5u5mm', type: 'app', name: 'Music', icon: 'mdi:play', app: { target: 'music' } },
    { id: 'p1n2oo', type: 'action', name: 'Gate', icon: 'mdi:gate', tap: { action: 'script.open_gate' }, pin: { mode: 'check' } },
    { id: 'h0d3nn', type: 'toggle', name: 'Guest mode', entity: 'input_boolean.guest_mode', hidden: true },
  ],
}

const ST = (state, attributes = {}) => ({ state, attributes, entity_id: '' })
export const STATES = {
  'cover.garage_door': ST('closed', { friendly_name: 'Garage door' }),
  'cover.kitchen_window': ST('open', { friendly_name: 'Kitchen window', current_position: 70 }),
  'lock.front_door': ST('locked', { friendly_name: 'Front door' }),
  'lock.kitchen_door': ST('unlocked', { friendly_name: 'Kitchen door' }),
  'sensor.outside_temperature': ST('15.6', { friendly_name: 'Outside temperature', unit_of_measurement: '°C' }),
  'light.kitchen_lights': ST('on', { friendly_name: 'Kitchen lights', brightness: 255 }),
  'light.bed_light': ST('off', { friendly_name: 'Bed light' }),
  'switch.decorative_lights': ST('on', { friendly_name: 'Decorative lights' }),
  'climate.hvac': ST('cool', { friendly_name: 'HVAC', temperature: 21, min_temp: 7, max_temp: 35, hvac_modes: ['off', 'heat', 'cool', 'fan_only'], preset_modes: ['none', 'eco', 'away'], preset_mode: 'eco' }),
  'select.speed': ST('ridiculous_speed', { friendly_name: 'Speed', options: ['light_speed', 'ridiculous_speed', 'ludicrous_speed'] }),
  'alarm_control_panel.security': ST('disarmed', { friendly_name: 'Security' }),
  'input_boolean.guest_mode': ST('off', { friendly_name: 'Guest mode' }),
  'script.goodnight': ST('off', { friendly_name: 'Goodnight' }),
}
for (const [k, v] of Object.entries(STATES)) v.entity_id = k

export const INFO = {
  integration: '1.0.0', api: 1, api_min: 1, rev: '3f9c0a1b77e2', saved_at: 1765021600, entry_id: '01JEXAMPLE0000000000000000',
  toggle_domains: Object.fromEntries(['light', 'switch', 'fan', 'input_boolean', 'automation', 'siren', 'humidifier', 'remote', 'script', 'media_player', 'lock', 'cover', 'valve'].map((d) => [d, { on_states: ['on'], turn_on: d + '.turn_on', turn_off: d + '.turn_off' }])),
  level_domains: {
    light: { min: 0, max: 100, step: 10, unit: '%', service: 'light.turn_on' },
    fan: { min: 0, max: 100, step: null, unit: '%', service: 'fan.set_percentage' },
    cover: { min: 0, max: 100, step: 10, unit: '%', service: 'cover.set_cover_position' },
    valve: { min: 0, max: 100, step: 10, unit: '%', service: 'valve.set_valve_position' },
    climate: { min: null, max: null, step: 0.5, unit: null, service: 'climate.set_temperature' },
    input_number: { min: null, max: null, step: null, unit: null, service: 'input_number.set_value' },
    number: { min: null, max: null, step: null, unit: null, service: 'number.set_value' },
    media_player: { min: 0, max: 100, step: 5, unit: '%', service: 'media_player.volume_set' },
    humidifier: { min: null, max: null, step: 5, unit: '%', service: 'humidifier.set_humidity' },
    water_heater: { min: null, max: null, step: 1, unit: null, service: 'water_heater.set_temperature' },
  },
  select_domains: { select: { service: 'select.select_option' }, input_select: { service: 'input_select.select_option' },
    climate: { service: 'climate.set_hvac_mode', modes: {
      hvac_mode: { service: 'climate.set_hvac_mode', options: 'hvac_modes', value: null },
      preset_mode: { service: 'climate.set_preset_mode', options: 'preset_modes', value: 'preset_mode' },
      fan_mode: { service: 'climate.set_fan_mode', options: 'fan_modes', value: 'fan_mode' },
    } },
    fan: { service: 'fan.set_preset_mode', modes: { preset_mode: { service: 'fan.set_preset_mode', options: 'preset_modes', value: 'preset_mode' } } },
    humidifier: { service: 'humidifier.set_mode', modes: { mode: { service: 'humidifier.set_mode', options: 'available_modes', value: 'mode' } } },
    water_heater: { service: 'water_heater.set_operation_mode', modes: { operation_mode: { service: 'water_heater.set_operation_mode', options: 'operation_list', value: 'operation_mode' } } } },
  cover_domains: { cover: { open: 'cover.open_cover', stop: 'cover.stop_cover', close: 'cover.close_cover' } },
  system_apps: ['music', 'find_phone', 'countdown', 'alarm', 'calendar', 'todo'],
  limits: { items_per_list: 40, warn_rows: 30, list_levels: 3, items_total: 200, chips: 3, tiles: 3, name: 32, title: 24, template: 2000, states_keys: 12, menu_bytes: 262144, state_text: 64, select_options: 20, chip_text: 12, card_title: 200, group_title: 32, confirm_text: 40, tap_bytes: 2048 },
}
INFO.toggle_domains.lock = { on_states: ['locked'], turn_on: 'lock.lock', turn_off: 'lock.unlock' }

const clone = (v) => JSON.parse(JSON.stringify(v))

// ---- a tiny template evaluator for the mock ----
function evalExpr(e) {
  e = e.trim()
  let m
  const st = (id) => (STATES[id] ? STATES[id].state : 'unknown')
  const isState = (a, b) => st(a) === b
  if ((m = e.match(/^(.*?) if (.*?) else (.*)$/))) {
    return evalCond(m[2]) ? evalExpr(m[1]) : evalExpr(m[3])
  }
  if ((m = e.match(/^'([^']*)'$/))) return m[1]
  if ((m = e.match(/^not is_state\('([^']+)',\s*'([^']+)'\)$/))) return isState(m[1], m[2]) ? 'False' : 'True'
  if ((m = e.match(/^is_state\('([^']+)',\s*'([^']+)'\)$/))) return isState(m[1], m[2]) ? 'True' : 'False'
  if ((m = e.match(/^states\('([^']+)'\)(.*)$/))) return st(m[1])
  if (/^states\.light/.test(e)) return String(Object.entries(STATES).filter(([k, v]) => k.startsWith('light.') && v.state === 'on').length)
  if (/^[0-9.+\- */]+$/.test(e)) { try { return String(Function('return (' + e + ')')()) } catch (x) { return e } }
  if (e.includes('bad_function')) throw new Error("UndefinedError: 'bad_function' is undefined")
  return e
}
function evalCond(c) {
  c = c.trim()
  let m
  if ((m = c.match(/^(.*) > (\d+)$/))) return Number(evalExpr(m[1].replace(/\|.*$/, ''))) > Number(m[2])
  return evalExpr(c) === 'True'
}
export function render(text) {
  if (typeof text !== 'string') return ''
  if ((text.match(/{{/g) || []).length !== (text.match(/}}/g) || []).length) throw new Error("TemplateSyntaxError: unexpected end of template")
  return text.replace(/{{(.*?)}}/g, (_, e) => evalExpr(e))
}

const TRUTH = (r) => ['false', '0', 'no', 'off', 'none', ''].indexOf(String(r).trim().toLowerCase()) === -1
const DOMAIN_ICON = { light: 'lightbulb', switch: 'power-socket-eu', fan: 'fan', lock: 'lock', cover: 'garage', valve: 'valve', climate: 'thermostat', media_player: 'television', alarm_control_panel: 'shield-home', sensor: 'gauge', input_number: 'gauge', number: 'gauge', input_boolean: 'toggle-switch-variant', script: 'play', button: 'power' }
const TYPE_ICON = { action: 'play', toggle: 'power', info: 'gauge', group: 'folder-home', cover: 'garage', level: 'gauge', select: 'home-switch', app: 'home-automation' }

function recordOf(it, errors, hidden) {
  const ent = it.entity && STATES[it.entity]
  let raw = ent ? ent.state : ''
  const dom = it.entity ? it.entity.split('.')[0] : ''
  let icon = ''
  try {
    const v = it.icon ? render(it.icon) : ''
    icon = v.startsWith('mdi:') ? v.slice(4) : ''
  } catch (e) { errors[it.id] = String(e.message) }
  if (!icon) icon = DOMAIN_ICON[dom] || TYPE_ICON[it.type] || 'circle-small'
  if (it.visible) {
    try {
      if (!TRUTH(render(it.visible))) return Object.assign({ visible: false, icon }, hidden ? { hidden: true } : {})
    } catch (e) { errors[it.id] = String(e.message) }
  }
  const r = { state: '', raw, color: '', mark: '', icon }
  try {
    if (it.state) r.state = render(it.state).slice(0, 64)
  } catch (e) { r.error = 'template'; errors[it.id] = String(e.message) }
  if (!it.state) {
    if (it.type === 'info' && ent && !isNaN(Number(raw))) r.state = raw + (ent.attributes.unit_of_measurement ? ' ' + ent.attributes.unit_of_measurement : '')
    if (it.type === 'level' && ent) r.state = dom === 'light' ? (raw === 'on' ? Math.round((ent.attributes.brightness || 0) * 100 / 255) : 0) + ' %' : (ent.attributes.temperature != null ? ent.attributes.temperature + ' °C' : '')
    if (it.type === 'select') r.state = r.raw = raw = selectList(INFO, it, ent).value
  }
  const key = it.state ? r.state : raw
  const map = it.states || {}
  const hit = map[key] || map['*']
  if (hit) {
    if (hit.text) r.state = hit.text
    if (hit.color) r.color = hit.color
    if (hit.mark) r.mark = hit.mark
  }
  if (it.color) {
    try {
      const c = render(it.color).trim()
      if (['ok', 'bad', 'on', 'muted'].includes(c)) r.color = c
    } catch (e) { r.error = 'template'; errors[it.id] = String(e.message) }
  }
  if (!r.color && !it.states && !it.color) {
    if (dom === 'lock') { r.color = raw === 'locked' ? 'ok' : 'bad'; r.mark = raw === 'locked' ? 'lock' : 'lock-open' }
    if (dom === 'cover') r.color = raw === 'closed' ? 'ok' : raw === 'open' ? 'bad' : 'on'
  }
  if (it.type === 'toggle') {
    const on = INFO.toggle_domains[dom] ? (dom === 'lock' ? raw === 'locked' : raw === 'on') : false
    r.on = on
    if (!r.color && on) r.color = 'on'
  }
  if (['action', 'toggle', 'cover'].includes(it.type)) {
    let need = false
    if (it.confirm) {
      if (it.confirm.when) { try { need = TRUTH(render(it.confirm.when)) } catch (e) { need = true } } else need = true
    }
    r.confirm = need ? (it.confirm.text || it.name + '?') : ''
    if (it.pin) r.pin = true
    if (it.id === 'p1n2oo' && pinLock.p1n2oo) r.pin_locked = 240
  }
  if (it.type === 'level') r.level = { value: 100, min: 0, max: 100, step: 10, unit: '%' }
  if (it.type === 'select' && ent) { const l = selectList(INFO, it, ent); r.options = l.options; r.option = l.value }
  if (it.type === 'cover') r.position = ent && ent.attributes.current_position != null ? ent.attributes.current_position : null
  if (!r.color) r.color = 'muted'
  if (hidden) r.hidden = true
  return r
}

function previewOf(menu) {
  const records = {}
  const errors = {}
  const timings = {}
  const go = (list, hiddenAbove) => {
    for (const it of list || []) {
      const hid = hiddenAbove || !!it.hidden
      records[it.id] = recordOf(it, errors, hid)
      timings[it.id] = it.id === 's4t1dd' ? 72.4 : 0.4
      if (it.type === 'group') {
        go(it.items, hid)
        const r = records[it.id]
        if (!it.state && !it.color) {
          r.count = true
          const anyOn = (it.items || []).some((c) => c.type === 'toggle' && !c.hidden && records[c.id] && records[c.id].on)
          r.color = anyOn ? 'on' : 'muted'
        }
      }
    }
  }
  go(menu.items, false)
  const chips = (menu.chips || []).map((c) => {
    try {
      const icon = render(c.icon || '')
      return { id: c.id, icon: icon.startsWith('mdi:') ? icon.slice(4) : '', text: render(c.text || '').slice(0, 12), color: c.color ? render(c.color).trim() || 'muted' : 'muted' }
    } catch (e) { return { id: c.id, icon: '', text: '', color: 'muted', error: 'template' } }
  })
  let title = ''
  try { title = render(menu.card.title || '') } catch (e) { title = '' }
  return { ok: true, records, chips, card: { tiles: menu.card.tiles, title }, errors, timings_ms: timings }
}

function validate(menu) {
  const errors = []
  const warnings = []
  const go = (list, path) => (list || []).forEach((it, i) => {
    const p = path + 'items[' + i + ']'
    if (!it.name) errors.push({ path: p + '.name', code: 'required', message: 'A name is required' })
    if ((it.name || '').length > 32) errors.push({ path: p + '.name', code: 'too_long', message: 'Name is longer than 32 characters' })
    if (it.type === 'action' && (!it.tap || !/^[a-z0-9_]+\.[a-z0-9_]+$/.test(it.tap.action || ''))) errors.push({ path: p + '.tap.action', code: 'bad_action', message: 'The action must be <domain>.<service>' })
    if (['toggle', 'cover', 'level', 'select'].includes(it.type) && !it.entity) errors.push({ path: p + '.entity', code: 'required', message: 'An entity is required' })
    if (it.entity && !STATES[it.entity]) warnings.push({ path: p + '.entity', code: 'entity_missing', message: 'The entity ' + it.entity + ' is not in HA now' })
    if (it.type === 'group') go(it.items, p + '.')
  })
  go(menu.items, '')
  return { ok: errors.length === 0, errors, warnings }
}

const pinLock = { p1n2oo: false }
const pins = { p1n2oo: { set: false, locked_until: null } }

export function makeMock(opts = {}) {
  let saved = { menu: clone(opts.menu || EXAMPLE), rev: '3f9c0a1b77e2', saved_at: Math.floor(Date.now() / 1000) - 3600, saved_by: 'admin' }
  const subs = new Set()
  let revN = 0
  const users = [
    { id: 'u-admin', name: 'admin', is_admin: true, is_active: true, allowed: false, watch_user: false },
    { id: 'u-watch', name: 'Watch', is_admin: false, is_active: true, allowed: true, watch_user: true },
    { id: 'u-maria', name: 'Maria', is_admin: false, is_active: true, allowed: false, watch_user: false },
  ]
  let options = { hold_s: 10, toggle_wait_s: 2, template_limit_s: 1, allowed_users: ['u-watch'] }
  let watches = [
    { key: 'u-watch:9f03a1c2', user_id: 'u-watch', device_source: 10551552, model: 'T-Rex 3 Pro 48mm', app: '1.0.0', api: 1, rev_seen: '3f9c0a1b77e2', first_seen: 1765000000, last_seen: Math.floor(Date.now() / 1000) - 120, last_call: Math.floor(Date.now() / 1000) - 120, last_error: null, counts: { calls: 12, errors: 0 } },
    { key: 'u-maria:1b2c3d4e', user_id: 'u-maria', device_source: 99, model: 'Zepp OS watch 99', app: '0.9.2', api: 1, rev_seen: 'c21e00000000', first_seen: 1764000000, last_seen: Math.floor(Date.now() / 1000) - 3 * 86400, last_call: Math.floor(Date.now() / 1000) - 3 * 86400, last_error: { code: 'stale_item', at: Math.floor(Date.now() / 1000) - 3 * 86400 }, counts: { calls: 3, errors: 1 } },
  ]
  const log = []
  const fail = (code, message) => { const e = new Error(message); e.code = code; throw e }
  const handlers = {
    'ha_menu/info': () => Object.assign(clone(INFO), { rev: saved.rev, saved_at: saved.saved_at }),
    'ha_menu/menu/get': () => clone(saved),
    'ha_menu/menu/validate': (m) => validate(m.menu),
    'ha_menu/menu/save': (m) => {
      if (m.base_rev !== saved.rev) fail('conflict', 'The menu was saved in another window')
      const v = validate(m.menu)
      if (!v.ok) return { ok: false, errors: v.errors, warnings: v.warnings }
      saved = { menu: clone(m.menu), rev: (++revN).toString(16).padStart(12, 'a'), saved_at: Math.floor(Date.now() / 1000), saved_by: 'admin' }
      setTimeout(() => subs.forEach((cb) => cb({ event: 'saved', rev: saved.rev })), 5)
      return { ok: true, rev: saved.rev, warnings: v.warnings }
    },
    'ha_menu/preview': (m) => {
      const v = validate(m.menu)
      if (!v.ok) return { ok: false, errors: v.errors }
      return previewOf(m.menu)
    },
    'ha_menu/test_call': (m) => (m.item.type === 'cover' && m.button === 'stop' ? { ok: false, code: 'action_failed', detail: 'Cover is not moving' } : { ok: true, item: recordOf(m.item, {}, false), duration_ms: 84, pending: false }),
    'ha_menu/import': (m) => {
      const data = m.data
      if (!data || data.format !== 'ha_menu' || !data.menu) fail('invalid', 'The file is not an HA Menu export file')
      const menu = data.menu
      const ids = (mm) => { const s = new Set(); const go = (l) => (l || []).forEach((i) => { s.add(i.id); go(i.items) }); go(mm.items); return s }
      const a = ids(saved.menu); const b = ids(menu)
      return { menu, format: 'ha_menu', notes: [], diff: { added: [...b].filter((x) => !a.has(x)), changed: [], removed: [...a].filter((x) => !b.has(x)) } }
    },
    'ha_menu/export': () => ({ file_name: 'ha-menu.json', data: { format: 'ha_menu', version: 1, integration: '1.0.0', menu: clone(saved.menu) } }),
    'ha_menu/area/suggest': (m) => ({
      group: { id: 'k3f9aa', type: 'group', name: m.area_id === 'kitchen' ? 'Kitchen' : 'Living room', items: [
        { id: 'zz0001', type: 'toggle', name: 'Kitchen lights', entity: 'light.kitchen_lights' },
        { id: 'zz0002', type: 'toggle', name: 'Decorative lights', entity: 'switch.decorative_lights' },
        { id: 'zz0003', type: 'level', name: 'HVAC', entity: 'climate.hvac' },
        { id: 'zz0004', type: 'cover', name: 'Kitchen window', entity: 'cover.kitchen_window' },
        { id: 'zz0005', type: 'info', name: 'Fridge signal', entity: 'sensor.fridge_signal', hidden: true },
      ] },
      skipped: 2,
    }),
    // The rules of area.py, short.
    'ha_menu/entity/suggest': (m) => ({
      items: m.entity_ids.map((e, i) => {
        const dom = e.split('.')[0]
        const type = { climate: 'level', cover: 'cover', select: 'select', script: 'action' }[dom] || (INFO.toggle_domains[dom] ? 'toggle' : 'info')
        const it = { id: 'zz10' + String(i).padStart(2, '0'), type, name: ((STATES[e] || ST('')).attributes || {}).friendly_name || e.split('.')[1], entity: e }
        if (dom === 'lock') it.confirm = { when: "{{ is_state('" + e + "', 'locked') }}" }
        if (dom === 'script') it.tap = { action: 'script.turn_on', target: { entity_id: e } }
        return it
      }),
    }),
    'ha_menu/check_template': (m) => { try { return { result: render(m.template), error: null, slow: m.template.includes('slow') } } catch (e) { return { result: null, error: e.message, slow: false } } },
    'ha_menu/pin/set': (m) => { const f = saved.menu.items.find((i) => i.id === m.item_id); if (!f || !f.pin || f.pin.mode !== 'check') fail('not_found', 'The item has no PIN of mode check in the saved menu'); pins[m.item_id] = { set: m.pin !== null, locked_until: null }; return { ok: true } },
    'ha_menu/pin/status': () => ({ items: clone(pins) }),
    'ha_menu/pin/unlock': (m) => { if (pins[m.item_id]) pins[m.item_id].locked_until = null; return { ok: true } },
    'ha_menu/users/list': () => ({ users: users.map((u) => Object.assign({}, u, { allowed: options.allowed_users.includes(u.id) })) }),
    'ha_menu/users/set_allowed': (m) => { for (const id of m.user_ids) if (!users.find((u) => u.id === id)) fail('invalid', 'Unknown user: ' + id); options.allowed_users = m.user_ids.slice(); return { ok: true, allowed_users: options.allowed_users } },
    'ha_menu/token/create': () => { if (!options.allowed_users.includes('u-watch')) options.allowed_users.push('u-watch'); return { token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.mock-token-' + Date.now(), user_id: 'u-watch', user_name: 'Watch', created_user: false } },
    'ha_menu/options/get': () => clone(options),
    'ha_menu/options/set': (m) => { for (const k of ['hold_s', 'toggle_wait_s', 'template_limit_s']) if (m[k] !== undefined) options[k] = m[k]; return { ok: true, options: clone(options) } },
    'ha_menu/watches/list': () => ({ watches: clone(watches) }),
    'ha_menu/watches/forget': (m) => { watches = watches.filter((w) => w.key !== m.key); return { ok: true } },
    'ha_menu/diagnostics': () => ({ versions: { integration: '1.0.0', api: 1, api_min: 1, ha: '2026.11.2' }, menu: { items: 12 } }),
  }
  const callWS = async (msg) => {
    log.push(msg.type)
    const fn = handlers[msg.type]
    if (!fn) fail('unknown_command', 'Unknown command.')
    await new Promise((r) => setTimeout(r, 20))
    return fn(msg)
  }
  const subscribeMessage = async (cb, msg) => {
    log.push(msg.type)
    if (msg.type === 'ha_menu/subscribe') { subs.add(cb); return () => subs.delete(cb) }
    if (msg.type === 'render_template') {
      let alive = true
      setTimeout(() => {
        if (!alive) return
        try { cb({ result: render(msg.template), listeners: {} }) } catch (e) { cb({ error: e.message, level: 'ERROR' }) }
      }, 30)
      return () => { alive = false }
    }
    fail('unknown_command', 'Unknown command.')
  }
  return {
    callWS, subscribeMessage, log, handlers,
    // For a test: another window saves.
    otherSave() { saved = Object.assign({}, saved, { rev: 'ffff00000000' }); subs.forEach((cb) => cb({ event: 'saved', rev: saved.rev })) },
    get saved() { return saved },
    get subCount() { return subs.size },
    // For a test: another window saved, and no event came.
    silentSave() { saved = Object.assign({}, saved, { rev: 'eeee00000000' }) },
    lockPin(id) { pins[id] = { set: true, locked_until: Math.floor(Date.now() / 1000) + 240 } },
  }
}

export function makeHass(mock, opts = {}) {
  return {
    language: opts.language || 'en',
    locale: { language: opts.language || 'en' },
    states: STATES,
    services: { light: { turn_on: {}, turn_off: {} }, script: { goodnight: {}, turn_on: {} }, cover: { open_cover: {}, close_cover: {}, stop_cover: {} }, alarm_control_panel: { alarm_disarm: {} } },
    areas: { kitchen: { area_id: 'kitchen', name: 'Kitchen' }, living_room: { area_id: 'living_room', name: 'Living room' } },
    entities: {},
    devices: {},
    user: { id: 'u-admin', name: 'admin', is_admin: true },
    themes: { darkMode: !!opts.dark },
    callWS: mock.callWS,
    connection: { subscribeMessage: mock.subscribeMessage },
    localize: (k) => k,
  }
}
