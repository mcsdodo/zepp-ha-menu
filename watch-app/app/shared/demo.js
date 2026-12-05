// The demo: a sample home that the Side Service answers from
// (SPEC.md, "Setup and demo"; ha-integration/DESIGN.md 8.10). No request
// leaves the phone. The answers have the shape of the integration answers
// (DESIGN.md 4.5 to 4.7, 7.7): the Side Service adds glyph and phone as for
// HA. Generic names and ids. No @zos imports here, and only the Side
// Service imports this file.
//
// createDemo() keeps the demo state in memory:
//   menu()            the MENU answer
//   states(rev)       the STATES answer; another rev throws STALE_MENU
//   call(params)      runs CALL on the demo state; throws an error object
//                     for a refused call (as the integration answers)
//   history(id)       the HISTORY answer
// The Side Service waits DEMO_CALL_MS before it answers a CALL.

import { ERROR_CODES, haError } from './errors.js'

export const DEMO_CALL_MS = 600
export const DEMO_PIN = '1234'
export const DEMO_REV = 'demo00000001'
export const DEMO_INTEGRATION = '1.0.0'
const PIN_TRIES = 5
const PIN_LOCK_S = 300

// The static part of the demo menu. Each id is 6 characters [a-z0-9].
// arev: a fixed sample value of each runnable item.
function staticMenu() {
  return [
    { id: 'dgar01', type: 'cover', name: 'Garage', arev: 'd0000001', buttons: ['open', 'stop', 'close'] },
    { id: 'ddoor1', type: 'toggle', name: 'Front door', arev: 'd0000002' },
    { id: 'dnight', type: 'action', name: 'Goodnight', arev: 'd0000003' },
    { id: 'dtemp1', type: 'info', name: 'Outside', history: true },
    { id: 'dlamp1', type: 'level', name: 'Lamp', arev: 'd0000004' },
    { id: 'dfan01', type: 'select', name: 'Fan speed', arev: 'd0000005' },
    { id: 'dalarm', type: 'action', name: 'Disarm alarm', arev: 'd0000006' },
    {
      id: 'dkitch',
      type: 'group',
      name: 'Kitchen',
      title: 'Kitchen',
      items: [
        { id: 'dceil1', type: 'toggle', name: 'Ceiling', arev: 'd0000007' },
        { id: 'dcoff1', type: 'toggle', name: 'Coffee maker', arev: 'd0000008' },
        { id: 'dwin01', type: 'action', name: 'Close the window', arev: 'd0000009' }
      ]
    },
    { id: 'dmusic', type: 'app', name: 'Music', app: { target: 'music' } }
  ]
}

function initialState() {
  return {
    garage: 'closed',
    door: 'locked',
    lamp: 60,
    fan: 'medium',
    alarm: 'armed_away',
    ceiling: 'on',
    coffee: 'off',
    window: 'open',
    outside: 15.6,
    pinWrong: 0,
    pinLockUntil: 0
  }
}

const FAN_OPTIONS = ['low', 'medium', 'high']
const LAMP = { min: 0, max: 100, step: 10, unit: '%' }

function rec(fields) {
  return Object.assign({ state: '', raw: '', color: 'muted', mark: '', icon: 'play' }, fields)
}

export function createDemo({ now = () => Date.now() } = {}) {
  const s = initialState()
  const replay = new Map()

  function pinLeftS() {
    const left = Math.ceil((s.pinLockUntil - now()) / 1000)
    return left > 0 ? left : 0
  }

  // The record of each item from the demo state (DESIGN.md 7.6).
  function record(id) {
    switch (id) {
      case 'dgar01': {
        const color = s.garage === 'closed' ? 'ok' : s.garage === 'open' ? 'bad' : 'on'
        return rec({ raw: s.garage, color: color, icon: s.garage === 'closed' ? 'garage' : 'garage-open', confirm: '', position: null })
      }
      case 'ddoor1': {
        const locked = s.door === 'locked'
        return rec({
          raw: s.door,
          color: locked ? 'ok' : 'bad',
          mark: locked ? 'lock' : 'lock-open',
          icon: 'door',
          on: locked,
          confirm: locked ? 'Unlock?' : ''
        })
      }
      case 'dnight':
        return rec({ icon: 'bed', confirm: 'Goodnight?' })
      case 'dtemp1':
        return rec({ state: s.outside.toFixed(1) + ' °C', raw: s.outside.toFixed(1), icon: 'thermometer' })
      case 'dlamp1':
        return rec({
          state: s.lamp + ' %',
          raw: s.lamp > 0 ? 'on' : 'off',
          color: s.lamp > 0 ? 'on' : 'muted',
          icon: 'lightbulb',
          level: { value: s.lamp, min: LAMP.min, max: LAMP.max, step: LAMP.step, unit: LAMP.unit }
        })
      case 'dfan01':
        return rec({ state: s.fan, raw: s.fan, icon: 'fan', options: FAN_OPTIONS.slice(), option: s.fan })
      case 'dalarm': {
        const r = rec({
          state: s.alarm,
          raw: s.alarm,
          color: s.alarm === 'disarmed' ? 'muted' : 'ok',
          mark: s.alarm === 'disarmed' ? '' : 'lock',
          icon: 'shield-home',
          confirm: '',
          pin: true
        })
        if (pinLeftS() > 0) r.pin_locked = pinLeftS()
        return r
      }
      case 'dkitch': {
        const on = s.ceiling === 'on' || s.coffee === 'on'
        return rec({ color: on ? 'on' : 'muted', icon: 'home-lightbulb', count: true })
      }
      case 'dceil1':
        return rec({ raw: s.ceiling, color: s.ceiling === 'on' ? 'on' : 'muted', icon: 'lightbulb', on: s.ceiling === 'on', confirm: '' })
      case 'dcoff1':
        return rec({ raw: s.coffee, color: s.coffee === 'on' ? 'on' : 'muted', icon: 'coffee-maker', on: s.coffee === 'on', confirm: '' })
      case 'dwin01':
        if (s.window === 'closed') return { visible: false, icon: 'window-shutter' }
        return rec({ icon: 'window-shutter', confirm: '' })
      case 'dmusic':
        return rec({ icon: 'play' })
      default:
        return null
    }
  }

  function walk(items, fn) {
    for (const it of items) {
      fn(it)
      if (it.items) walk(it.items, fn)
    }
  }

  function findStatic(id) {
    let hit = null
    walk(staticMenu(), (it) => {
      if (it.id === id) hit = it
    })
    return hit
  }

  function chips() {
    const lights = (s.ceiling === 'on' ? 1 : 0) + (s.lamp > 0 ? 1 : 0)
    return [
      { id: 'dchip1', icon: 'lightbulb-group', text: lights + ' on', color: lights > 0 ? 'on' : 'muted' },
      { id: 'dchip2', icon: 'shield-home', text: s.alarm, color: s.alarm === 'disarmed' ? 'muted' : 'ok' }
    ]
  }

  function cardTitle() {
    return 'Alarm ' + s.alarm
  }

  function full(it) {
    const out = Object.assign({}, it, record(it.id))
    if (it.items) out.items = it.items.map(full)
    return out
  }

  function menu() {
    return {
      api: 1,
      api_min: 1,
      integration: DEMO_INTEGRATION,
      rev: DEMO_REV,
      title: 'Demo home',
      opts: { hold_ms: 10000 },
      chips: chips(),
      card: { tiles: ['dgar01', 'ddoor1', 'dnight'], title: cardTitle() },
      items: staticMenu().map(full)
    }
  }

  function states(rev) {
    if (rev !== DEMO_REV) throw haError(ERROR_CODES.STALE_MENU, { status: 409 })
    const records = {}
    walk(staticMenu(), (it) => {
      records[it.id] = record(it.id)
    })
    return { rev: DEMO_REV, chips: chips(), card: { title: cardTitle() }, records: records }
  }

  function checkLevel(v) {
    if (typeof v !== 'number' || !isFinite(v) || v < LAMP.min || v > LAMP.max) return false
    const k = (v - LAMP.min) / LAMP.step
    return Math.abs(k - Math.round(k)) < 1e-6 || v === LAMP.max
  }

  // The action of one runnable item on the demo state.
  function run(it, p) {
    switch (it.id) {
      case 'dgar01':
        if (p.button === 'open') s.garage = 'open'
        else if (p.button === 'close') s.garage = 'closed'
        else if (p.button !== 'stop') throw haError(ERROR_CODES.BAD_VALUE, { status: 422 })
        return
      case 'ddoor1': {
        const locked = typeof p.on === 'boolean' ? p.on : s.door === 'locked'
        s.door = locked ? 'unlocked' : 'locked'
        return
      }
      case 'dnight':
        s.ceiling = 'off'
        s.lamp = 0
        return
      case 'dlamp1':
        if (!checkLevel(p.value)) throw haError(ERROR_CODES.BAD_VALUE, { status: 422 })
        s.lamp = p.value
        return
      case 'dfan01':
        if (FAN_OPTIONS.indexOf(p.option) === -1) throw haError(ERROR_CODES.BAD_VALUE, { status: 422 })
        s.fan = p.option
        return
      case 'dalarm':
        s.alarm = 'disarmed'
        return
      case 'dceil1': {
        const on = typeof p.on === 'boolean' ? p.on : s.ceiling === 'on'
        s.ceiling = on ? 'off' : 'on'
        return
      }
      case 'dcoff1': {
        const on = typeof p.on === 'boolean' ? p.on : s.coffee === 'on'
        s.coffee = on ? 'off' : 'on'
        return
      }
      case 'dwin01':
        s.window = 'closed'
        return
      default:
        throw haError(ERROR_CODES.BAD_ITEM, { status: 400 })
    }
  }

  // The checks of DESIGN.md 4.6 that apply to the demo: item, arev, type,
  // confirm, PIN. A refused call is not stored for a replay.
  function call(params) {
    const p = params && typeof params === 'object' ? params : {}
    const key = typeof p.request_id === 'string' ? p.request_id : ''
    if (key && replay.has(key)) {
      const old = replay.get(key)
      if (old.id !== p.id) throw haError(ERROR_CODES.BAD_REQUEST, { status: 400 })
      return Object.assign({}, old.answer, { replay: true })
    }
    const it = findStatic(p.id)
    if (!it) throw haError(ERROR_CODES.BAD_ITEM, { status: 410, message: 'unknown_item' })
    if (p.arev !== it.arev) throw haError(ERROR_CODES.STALE_MENU, { status: 409 })
    if (['action', 'toggle', 'cover', 'level', 'select'].indexOf(it.type) === -1) {
      throw haError(ERROR_CODES.BAD_ITEM, { status: 400, message: 'no_action' })
    }
    const r = record(it.id)
    if (r && r.confirm && p.confirmed !== true) {
      throw haError(ERROR_CODES.CONFIRM, { status: 428, confirm: r.confirm })
    }
    if (r && r.pin) {
      if (pinLeftS() > 0) throw haError(ERROR_CODES.PIN_LOCKED, { status: 423, retry_after_s: pinLeftS() })
      if (p.pin !== DEMO_PIN) {
        s.pinWrong += 1
        if (s.pinWrong >= PIN_TRIES) {
          s.pinWrong = 0
          s.pinLockUntil = now() + PIN_LOCK_S * 1000
          throw haError(ERROR_CODES.PIN_LOCKED, { status: 423, retry_after_s: PIN_LOCK_S })
        }
        throw haError(ERROR_CODES.PIN_WRONG, { status: 406, tries_left: PIN_TRIES - s.pinWrong })
      }
      s.pinWrong = 0
    }
    run(it, p)
    const answer = { ok: true, item: record(it.id) }
    if (key) replay.set(key, { id: p.id, answer: answer })
    return answer
  }

  function history(id) {
    const it = findStatic(id)
    if (!it || it.type !== 'info' || !it.history) throw haError(ERROR_CODES.NO_HISTORY, { status: 422 })
    const to = Math.floor(now() / 1000)
    const bars = []
    for (let i = 0; i < 24; i++) bars.push(Math.round((12 + 3.6 * Math.sin(i / 4)) * 10) / 10)
    bars[23] = s.outside
    return {
      id: id,
      unit: '°C',
      now: s.outside.toFixed(1),
      from: to - 6 * 3600,
      to: to,
      step_s: 900,
      bars: bars,
      min: Math.min.apply(null, bars),
      max: Math.max.apply(null, bars)
    }
  }

  return { menu: menu, states: states, call: call, history: history }
}
