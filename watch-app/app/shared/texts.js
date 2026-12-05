// Watch texts (Slovak, as in menu.json).
// Texts with "spec" come from SPEC.md or screens.json. The others are new.

export const TEXTS = {
  loading: 'Načítavam...', // spec
  unsupported: 'nepodporované', // spec
  phoneUnavailable: 'Telefón nedostupný', // spec
  haUnavailable: 'HA nedostupný', // spec
  badToken: 'Zlý token', // spec
  noAnswer: 'Bez odpovede', // spec
  httpError: 'Chyba: HTTP ', // spec, the code follows
  tapHint: 'ťukni', // spec
  tapHintConfirm: 'ťukni 2x', // spec
  toggleOn: 'zapnuté', // spec (screen "Group")
  toggleOff: 'vypnuté', // spec (screen "Group")
  unavailable: 'nedostupné', // new in M2: HA state "unavailable"
  tapAgain: 'Ťukni znova', // spec (screen "Confirm")
  tapMore: 'Ťukni ešte ', // spec (screen "Card action, confirm"): "Ťukni ešte 2x"
  sending: 'posielam...', // spec (screen "Result")
  done: 'hotovo', // spec (screen "Result")
  unchanged: 'nezmenené', // spec (screen "Group")
  badItem: 'Chybná položka', // new in M3: CALL for an item with no valid action
  menuChanged: 'Menu sa zmenilo', // new: CALL with an old menu revision (STALE_MENU)
  groupCount: ' z ', // spec: "N z M zapnuté"
  noAddress: 'Chýba adresa HA',
  badMenu: 'Chybné menu',
  emptyMenu: 'Menu je prázdne',
  error: 'Chyba',
  appName: 'HA Menu', // new in M4: the title before the first menu
  ageNow: 'pred chvíľou', // new in M4: an age under 1 min
  agePrefix: 'pred ', // spec: "pred 12 min"
  cardEmpty: 'Zatiaľ bez údajov', // spec (screen "Shortcut card, no data")
  cardEmptyHint: 'Ťukni a otvor HA Menu', // spec (the same screen)
  cardMore: 'Ďalšie', // spec (screen "Shortcut card"): the tile that opens the app
  testRunning: 'Testujem...', // new in M4: Settings App, Test
  testOk: 'OK, ' // spec: "OK, N položiek"
}

// The age of the cached states, under the title (screens.json "offline":
// "pred 12 min"). ms: the age in milliseconds. A negative age (the watch
// clock moved back) counts as 0.
export function ageText(ms) {
  const age = typeof ms === 'number' && ms > 0 ? ms : 0
  const min = Math.floor(age / 60000)
  if (min < 1) return TEXTS.ageNow
  if (min < 60) return TEXTS.agePrefix + min + ' min'
  const h = Math.floor(min / 60)
  if (h < 24) return TEXTS.agePrefix + h + ' h'
  return TEXTS.agePrefix + Math.floor(h / 24) + ' d'
}

// "položka" (1), "položky" (2 to 4), "položiek" (0, 5 or more).
export function itemsWord(n) {
  if (n === 1) return 'položka'
  if (n >= 2 && n <= 4) return 'položky'
  return 'položiek'
}

// Settings App, Test: "OK, 5 položiek".
export function testOkText(count) {
  return TEXTS.testOk + count + ' ' + itemsWord(count)
}

// The text of a red strip (link.js STRIPS).
export function stripText(strip) {
  switch (strip) {
    case 'phone':
      return TEXTS.phoneUnavailable
    case 'ha':
      return TEXTS.haUnavailable
    case 'token':
      return TEXTS.badToken
    case 'noaddr':
      return TEXTS.noAddress
    default:
      return ''
  }
}

// "2 z 5 zapnuté": the state line of a group row.
export function groupText(on, all) {
  return on + TEXTS.groupCount + all + ' ' + TEXTS.toggleOn
}

// zml MessageError codes (zml src/shared/message.js).
const ZML_SHAKE_TIME_OUT = 1
const ZML_BLE_CLOSE = 2
const ZML_APP_CLOSE = 3
const ZML_REQUEST_TIME_OUT = 4

// Text for an error that the page request rejected with.
// err is a plain error from the Side Service (code is a string) or a zml
// MessageError (code is a number).
export function errorText(err) {
  const code = err && err.code
  if (code === ZML_SHAKE_TIME_OUT || code === ZML_BLE_CLOSE || code === ZML_APP_CLOSE) {
    return TEXTS.phoneUnavailable
  }
  if (code === ZML_REQUEST_TIME_OUT) return TEXTS.noAnswer
  switch (code) {
    case 'NETWORK':
      return TEXTS.haUnavailable
    case 'AUTH':
      return TEXTS.badToken
    case 'HTTP':
      return TEXTS.httpError + (err.status === undefined ? '?' : err.status)
    case 'NO_ADDRESS':
      return TEXTS.noAddress
    case 'BAD_BODY':
    case 'BAD_MENU':
      return TEXTS.badMenu
    case 'BAD_ITEM':
      return TEXTS.badItem
    case 'STALE_MENU':
      return TEXTS.menuChanged
    case 'TIMEOUT':
      // the CALL timer of the watch (row-actions.js), or a fetch of the
      // Side Service with no answer in time (ha-client.js)
      return TEXTS.noAnswer
    default:
      return TEXTS.error
  }
}
