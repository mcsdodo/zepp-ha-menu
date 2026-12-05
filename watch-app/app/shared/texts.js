// The texts of errors, strips, ages and states, through the text function
// t(key, vars) of i18n.js (SPEC.md, "Texts and language";
// ha-integration/DESIGN.md 8.6, 8.9). The keys are in page/i18n/*.po and
// setting/i18n/*.po. No @zos imports here.

// zml MessageError codes (zml src/shared/message.js).
export const ZML_CODES = { SHAKE_TIME_OUT: 1, BLE_CLOSE: 2, APP_CLOSE: 3, REQUEST_TIME_OUT: 4 }

// The age of the cached states, under the title (screens.json "offline").
// ms: the age in milliseconds. A negative age (the watch clock moved back)
// counts as 0.
export function ageText(ms, t) {
  const age = typeof ms === 'number' && ms > 0 ? ms : 0
  const min = Math.floor(age / 60000)
  if (min < 1) return t('ageNow')
  if (min < 60) return t('ageMin', { n: min })
  const h = Math.floor(min / 60)
  if (h < 24) return t('ageHour', { n: h })
  return t('ageDay', { n: Math.floor(h / 24) })
}

// "2 of 5 on": the state line of a group row. "2 of 5": a group tile of the card.
export function groupText(on, all, t) {
  return t('groupCountOn', { on: on, all: all })
}

export function groupTileText(on, all, t) {
  return t('groupCount', { on: on, all: all })
}

// "Tap 2x more": the taps that are left on the card action screen.
export function tapMoreText(left, t) {
  return t('tapMore', { n: left })
}

// The plain HA states that the watch translates (DESIGN.md 7.1).
const STATE_KEYS = {
  on: 'stateOn',
  off: 'stateOff',
  unavailable: 'stateUnavailable',
  unknown: 'stateUnknown',
  locked: 'stateLocked',
  unlocked: 'stateUnlocked',
  locking: 'stateLocking',
  unlocking: 'stateUnlocking',
  open: 'stateOpen',
  closed: 'stateClosed',
  opening: 'stateOpening',
  closing: 'stateClosing',
  jammed: 'stateJammed'
}

// The text of a raw HA state: the translation of a known state, else the
// raw value as it is.
export function stateText(raw, t) {
  if (typeof raw !== 'string') return ''
  return Object.prototype.hasOwnProperty.call(STATE_KEYS, raw) ? t(STATE_KEYS[raw]) : raw
}

// The text of a red strip (link.js STRIPS).
const STRIP_KEYS = {
  phone: 'phoneUnavailable',
  ha: 'haUnavailable',
  token: 'badToken',
  setup: 'notSetUp',
  address: 'badAddress',
  allowed: 'notAllowed',
  integration: 'noIntegration',
  app: 'updateApp',
  update: 'updateIntegration'
}

export function stripText(strip, t) {
  return Object.prototype.hasOwnProperty.call(STRIP_KEYS, strip) ? t(STRIP_KEYS[strip]) : ''
}

// The text of an error (DESIGN.md 8.6): a plain error of the Side Service
// (code is a string) or a zml MessageError (code is a number).
export function errorText(err, t) {
  const code = err && err.code
  if (code === ZML_CODES.SHAKE_TIME_OUT || code === ZML_CODES.BLE_CLOSE || code === ZML_CODES.APP_CLOSE) {
    return t('phoneUnavailable')
  }
  if (code === ZML_CODES.REQUEST_TIME_OUT) return t('noAnswer')
  switch (code) {
    case 'NOT_SET_UP':
      return t('notSetUp')
    case 'BAD_ADDRESS':
      return t('badAddress')
    case 'BAD_TOKEN':
    case 'AUTH':
      return t('badToken')
    case 'NETWORK':
      return t('haUnavailable')
    case 'TIMEOUT':
      // the CALL timer of the watch, or a fetch of the Side Service with no
      // answer in time; a read shows the strip "HA unreachable" (link.js)
      return t('noAnswer')
    case 'NOT_ALLOWED':
      return t('notAllowed')
    case 'NO_INTEGRATION':
      return t('noIntegration')
    case 'UPDATE_APP':
      return t('updateApp')
    case 'UPDATE_INTEGRATION':
      return t('updateIntegration')
    case 'STALE_MENU':
      return t('menuChanged')
    case 'BAD_ITEM':
      return t('badItem')
    case 'BAD_VALUE':
      return t('badValue')
    case 'BUSY':
      return t('stillRunning')
    case 'PIN_WRONG':
      return typeof err.tries_left === 'number' ? t('pinWrong', { n: err.tries_left }) : t('pinWrongNoCount')
    case 'PIN_LOCKED':
      return t('pinLocked', { n: typeof err.retry_after_s === 'number' ? Math.max(1, Math.ceil(err.retry_after_s / 60)) : 5 })
    case 'PIN_NOT_SET':
      return t('pinNotSet')
    case 'ACTION_FAILED':
      return t('actionFailed')
    case 'NO_HISTORY':
      return t('historyNone')
    case 'HTTP':
      return t('httpError', { code: typeof err.status === 'number' ? err.status : '?' })
    case 'BAD_BODY':
    case 'BAD_MENU':
      return t('badAnswer')
    default:
      // BAD_REQUEST, CONFIRM (the page shows the confirm state), INTERNAL,
      // UNKNOWN_METHOD
      return t('error')
  }
}

// The Slovak texts of the pages of the earlier message contract. Only the
// old pages (page/, app-widget/) import this table. The pages of the new
// contract use t() with the .po keys, and then this table goes.
export const TEXTS = {
  loading: 'Načítavam...',
  unsupported: 'nepodporované',
  phoneUnavailable: 'Telefón nedostupný',
  haUnavailable: 'HA nedostupný',
  badToken: 'Zlý token',
  noAnswer: 'Bez odpovede',
  tapHint: 'ťukni',
  tapHintConfirm: 'ťukni 2x',
  toggleOn: 'zapnuté',
  toggleOff: 'vypnuté',
  tapAgain: 'Ťukni znova',
  sending: 'posielam...',
  done: 'hotovo',
  unchanged: 'nezmenené',
  badItem: 'Chybná položka',
  menuChanged: 'Menu sa zmenilo',
  badMenu: 'Chybné menu',
  emptyMenu: 'Menu je prázdne',
  error: 'Chyba',
  appName: 'HA Menu',
  cardEmpty: 'Zatiaľ bez údajov',
  cardEmptyHint: 'Ťukni a otvor HA Menu',
  cardMore: 'Ďalšie'
}
