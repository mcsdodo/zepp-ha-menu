// Watch texts (Slovak, as in menu.json).
// Texts with "spec" come from SPEC.md. The others are new in M1.

export const TEXTS = {
  loading: 'Načítavam...', // spec
  unsupported: 'nepodporované', // spec
  phoneUnavailable: 'Telefón nedostupný', // spec
  haUnavailable: 'HA nedostupný', // spec
  badToken: 'Zlý token', // spec
  noAnswer: 'Bez odpovede', // spec
  httpError: 'Chyba: HTTP ', // spec, the code follows
  noAddress: 'Chýba adresa HA',
  badMenu: 'Chybné menu',
  emptyMenu: 'Menu je prázdne',
  error: 'Chyba'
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
    default:
      return TEXTS.error
  }
}
