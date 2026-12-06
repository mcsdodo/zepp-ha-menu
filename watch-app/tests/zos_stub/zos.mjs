// One stub module for all '@zos/*' modules of the page smoke test
// (tests/pages.test.mjs). It records the widgets, the key callback, the
// router calls and the storage in globalThis.__zos. Only the names that the
// app imports. Not a test file.

function z() {
  return globalThis.__zos
}

let nextId = 1

function makeWidget(type, props, parent) {
  const w = {
    id: nextId++,
    type: type,
    props: Object.assign({}, props),
    parent: parent || null,
    deleted: false,
    enabled: true,
    setProperty(k, v) {
      if (k === prop.MORE) Object.assign(w.props, v)
      else w.props[k] = v
    },
    getProperty(k) {
      return w.props[k]
    },
    setEnable(on) {
      w.enabled = on
    },
    createWidget(t, p) {
      return makeWidget(t, p, w)
    }
  }
  z().widgets.push(w)
  return w
}

export const widget = new Proxy({}, { get: (o, k) => String(k) })
export const prop = { MORE: 'MORE', VISIBLE: 'VISIBLE', TEXT: 'text', SRC: 'src' }
export const align = { LEFT: 'left', RIGHT: 'right', CENTER_H: 'center_h', CENTER_V: 'center_v' }
export const text_style = { WRAP: 'wrap', ELLIPSIS: 'ellipsis', NONE: 'none' }
export function createWidget(type, props) {
  return makeWidget(type, props, null)
}
export function deleteWidget(w) {
  if (w) w.deleted = true
}
export function getTextLayout(text, o) {
  return { width: String(text).length * o.text_size * 0.55, height: o.text_size }
}
export function getAppWidgetSize() {
  return { w: 400, h: 264, margin: 40, radius: 36 }
}
export function setAppWidgetSize() {}

export function px(n) {
  return n
}
export const log = {
  getLogger: () => ({
    log: (...a) => z().logs.push(a.join(' ')),
    error: (...a) => z().logs.push(a.join(' ')),
    debug: () => {}
  })
}

export function push(o) {
  z().routes.push(['push', o])
}
export function replace(o) {
  z().routes.push(['replace', o])
}
export function back() {
  z().routes.push(['back'])
}
export function home() {
  z().routes.push(['home'])
}
export function exit() {
  z().routes.push(['exit'])
}
export function launchApp(o) {
  z().routes.push(['launchApp', o])
  if (z().launchFails) throw new Error('no such app')
}
export const SYSTEM_APP_MUSIC = 101
export const SYSTEM_APP_FINE_PHONE = 102
export const SYSTEM_APP_COUNTDOWN = 103
export const SYSTEM_APP_ALARM = 104
export const SYSTEM_APP_CALENDAR = 105
export const SYSTEM_APP_TODO_LIST = 106

export const KEY_UP = 'UP'
export const KEY_DOWN = 'DOWN'
export const KEY_SELECT = 'SELECT'
export const KEY_BACK = 'BACK'
export const KEY_EVENT_CLICK = 'click'
export const KEY_EVENT_LONG_PRESS = 'long'
export const KEY_EVENT_PRESS = 'press'
export const KEY_EVENT_RELEASE = 'release'
export const KEY_EVENT_DOUBLE_CLICK = 'double'
export function onKey(o) {
  z().keys = o.callback
}
export function offKey() {
  z().keys = null
}

export function getText(key) {
  const tbl = z().texts
  return Object.prototype.hasOwnProperty.call(tbl, key) ? tbl[key] : key
}
export function getLanguage() {
  return z().language
}
export function getDeviceInfo() {
  return { deviceSource: 10551552, uuid: 'stub-watch-uuid', width: 480, height: 480 }
}
export function connectStatus() {
  return z().connected
}

export class LocalStorage {
  getItem(k) {
    return z().storage.has(k) ? z().storage.get(k) : undefined
  }
  setItem(k, v) {
    z().storage.set(k, v)
  }
  removeItem(k) {
    z().storage.delete(k)
  }
}

export function setPageBrightTime(o) {
  z().awake.push(['bright', o.brightTime])
  return 0
}
export function pauseDropWristScreenOff(o) {
  z().awake.push(['wrist', o.duration])
  return 0
}

export const VIBRATOR_SCENE_SHORT_MIDDLE = 1
export const VIBRATOR_SCENE_DURATION = 2
export class Vibrator {
  start(o) {
    z().buzz.push(o && o.mode)
  }
  stop() {}
}
