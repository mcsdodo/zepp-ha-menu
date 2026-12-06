// The logic of the item screens (SPEC.md, "Item screens";
// ha-integration/DESIGN.md 8.5): level, PIN pad, cover buttons, select
// list, history, app row. Pure functions, no @zos imports. Texts come
// through t (i18n.js).

// ---- Level screen (M4) ----
//
// UP and DOWN change a local value by step between min and max. The values
// are the grid min + k * step, and max. A step that passes max stops at max
// (also when max is not on the grid). An unknown value (level.value null)
// shows "--" and starts at min; SELECT sends only after UP or DOWN. So does
// a known value off the grid.

const EPS = 1e-6

function decimals(step) {
  const s = String(step)
  const i = s.indexOf('.')
  return i === -1 ? 0 : Math.min(4, s.length - i - 1)
}

function roundTo(v, d) {
  const f = Math.pow(10, d)
  return Math.round(v * f) / f
}

// level: the record field { value, min, max, step, unit }. Returns the state
// of the screen, or null for a level that cannot work (no min, max or step).
export function initLevel(level) {
  const l = level && typeof level === 'object' ? level : {}
  const num = (v) => typeof v === 'number' && isFinite(v)
  if (!num(l.min) || !num(l.max) || !num(l.step) || l.step <= 0 || l.min >= l.max) return null
  const known = num(l.value)
  const d = decimals(l.step)
  const value = known ? Math.max(l.min, Math.min(l.max, l.value)) : l.min
  return { value: roundTo(value, d), known: known, changed: false, min: l.min, max: l.max, step: l.step, unit: typeof l.unit === 'string' ? l.unit : '', d: d }
}

// dir: +1 (UP) or -1 (DOWN). Returns the new state.
export function stepLevel(state, dir) {
  if (!state) return state
  const k = (state.value - state.min) / state.step
  let next
  if (dir > 0) {
    // the next grid value above, else max
    const up = state.min + (Math.floor(k + EPS) + 1) * state.step
    next = up > state.max + EPS ? state.max : up
  } else {
    // the grid value below
    const down = state.min + (Math.ceil(k - EPS) - 1) * state.step
    next = down < state.min - EPS ? state.min : down
  }
  next = roundTo(next, state.d)
  return Object.assign({}, state, { value: next, changed: true })
}

// True for a value that HA accepts (DESIGN.md 6.6): min to max, and on the
// step grid or max. The tolerance is the one of HA (1e-6).
export function levelOnGrid(state) {
  if (!state || state.value < state.min - EPS || state.value > state.max + EPS) return false
  if (Math.abs(state.value - state.max) <= EPS) return true
  const k = (state.value - state.min) / state.step
  return Math.abs(k - Math.round(k)) <= EPS
}

// SELECT sends a value that UP or DOWN changed, or a known value that HA
// accepts. HA gives the real value, which can be off the grid (a light at
// brightness 110 of 255 shows 43 % with a step of 10); HA refuses that
// value with 422, so SELECT sends it only after UP or DOWN.
export function canSendLevel(state) {
  return !!state && (state.changed || (state.known && levelOnGrid(state)))
}

// The value text in large type: "60 %", or "--" (levelUnknown).
export function levelText(state, t) {
  if (!state) return t('levelUnknown')
  if (!state.known && !state.changed) return t('levelUnknown')
  const v = state.value.toFixed(state.d)
  return state.unit ? v + ' ' + state.unit : v
}

// The bar: 0 to 1 of the range.
export function levelFraction(state) {
  if (!state || (!state.known && !state.changed)) return 0
  return Math.max(0, Math.min(1, (state.value - state.min) / (state.max - state.min)))
}

// ---- PIN pad (M8) ----
//
// 12 keys: 1 to 9, delete, 0, OK. UP and DOWN move the focus ring over the
// keys, SELECT presses. 4 to 8 digits. The digits are never stored or logged.

export const PIN_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok']
export const PIN_MIN = 4
export const PIN_MAX = 8

export function initPin() {
  return { digits: '', focus: -1 }
}

// Returns { state, submit }: submit is the PIN to send (OK with 4 to 8 digits).
export function pressPin(state, key) {
  const s = Object.assign({}, state)
  if (key === 'del') {
    s.digits = s.digits.slice(0, -1)
    return { state: s, submit: null }
  }
  if (key === 'ok') {
    if (s.digits.length >= PIN_MIN && s.digits.length <= PIN_MAX) return { state: s, submit: s.digits }
    return { state: s, submit: null }
  }
  if (/^[0-9]$/.test(key) && s.digits.length < PIN_MAX) s.digits += key
  return { state: s, submit: null }
}

// UP (-1) and DOWN (+1) move the ring round the 12 keys.
export function movePin(state, dir) {
  const n = PIN_KEYS.length
  const f = state.focus < 0 ? (dir > 0 ? 0 : n - 1) : (state.focus + dir + n) % n
  return Object.assign({}, state, { focus: f })
}

// A wrong PIN clears the digits; the screen stays.
export function clearPin(state) {
  return Object.assign({}, state, { digits: '' })
}

// The marks of the entered digits (the digits never show).
export function pinDots(state) {
  return '*'.repeat(state.digits.length)
}

// What the PIN screen does with an error (DESIGN.md 8.5, "PIN pad"):
// 'stay' (PIN_WRONG: clear the digits, show the text), 'back' (PIN_LOCKED:
// show the text, back to the list), 'confirm' (CONFIRM: one more tap), or
// 'leave' (another error: its text for 3 s, then back to the list).
export function pinErrorAction(err) {
  const code = err && err.code
  if (code === 'PIN_WRONG') return 'stay'
  if (code === 'PIN_LOCKED') return 'back'
  if (code === 'CONFIRM') return 'confirm'
  return 'leave'
}

// ---- Cover screen (M3) ----

export const COVER_BUTTONS = ['open', 'stop', 'close']

// The buttons of the item, in the order open, stop, close: [{ button, label }].
export function coverButtons(item, t) {
  const list = item && Array.isArray(item.buttons) && item.buttons.length ? item.buttons : COVER_BUTTONS
  return COVER_BUTTONS.filter((b) => list.indexOf(b) !== -1).map((b) => ({ button: b, label: t(b) }))
}

// ---- Select list (M5) ----

export function selectRows(item) {
  const options = item && Array.isArray(item.options) ? item.options : []
  return options.map((o) => ({ option: String(o), checked: o === item.option }))
}

// ---- History screen (M6) ----

// answer: the HISTORY answer. Returns { now, bars, span, min, max }:
// bars are 0 to 1 of the min to max range, or null (no bar).
export function historyView(answer, t) {
  const a = answer && typeof answer === 'object' ? answer : {}
  const unit = typeof a.unit === 'string' && a.unit ? ' ' + a.unit : ''
  const vals = Array.isArray(a.bars) ? a.bars : []
  const nums = vals.filter((v) => typeof v === 'number' && isFinite(v))
  const lo = typeof a.min === 'number' ? a.min : nums.length ? Math.min.apply(null, nums) : 0
  const hi = typeof a.max === 'number' ? a.max : nums.length ? Math.max.apply(null, nums) : 0
  const range = hi - lo
  const bars = vals.map((v) => {
    if (typeof v !== 'number' || !isFinite(v)) return null
    // a flat line draws half bars
    return range > 0 ? Math.max(0, Math.min(1, (v - lo) / range)) : 0.5
  })
  return {
    now: (a.now === undefined || a.now === null ? '' : String(a.now)) + unit,
    bars: bars,
    span: t('historySpan'),
    min: nums.length ? t('historyMin', { v: lo + unit }) : '',
    max: nums.length ? t('historyMax', { v: hi + unit }) : ''
  }
}

// ---- App row (M7) ----

// The Zepp OS constant of @zos/router for each app.target (DESIGN.md 6.6).
// The page reads the value with router[name] and calls launchApp in try /
// catch; an exception gives "not available on this watch".
export const APP_TARGETS = {
  music: 'SYSTEM_APP_MUSIC',
  find_phone: 'SYSTEM_APP_FINE_PHONE',
  countdown: 'SYSTEM_APP_COUNTDOWN',
  alarm: 'SYSTEM_APP_ALARM',
  calendar: 'SYSTEM_APP_CALENDAR',
  todo: 'SYSTEM_APP_TODO_LIST'
}

export function appConstantOf(item) {
  const target = item && item.app && typeof item.app.target === 'string' ? item.app.target : ''
  return Object.prototype.hasOwnProperty.call(APP_TARGETS, target) ? APP_TARGETS[target] : null
}
