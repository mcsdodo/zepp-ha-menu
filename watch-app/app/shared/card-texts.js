// The texts of the shortcut card, for the case that getText of @zos/i18n
// does not work in an app widget (ha-integration/DESIGN.md 8.9, open
// point 7: not verified on the watch or in the simulator). The card uses
// makeT(getText, CARD_TEXTS[language]): getText wins when it gives a text.
// The values are copies of page/i18n/*.po; tests/card-texts.test.mjs checks
// that they are the same. No @zos imports here.

// getLanguage() of @zos/settings gives a number: 2 is en-US, 32 is sk-SK
// (zeppos-docs, related-resources/language-list.mdx, read).
export const LANGUAGE_CODES = { 2: 'en-US', 32: 'sk-SK' }

export const CARD_TEXTS = {
  'en-US': {
    appName: 'HA Menu',
    cardMore: 'More',
    cardEmpty: 'No data yet',
    cardEmptyHint: 'Tap to open HA Menu',
    cardDemo: 'Demo',
    restartWatch: 'Restart the watch',
    ageNow: 'just now',
    ageMin: '{n} min ago',
    ageHour: '{n} h ago',
    ageDay: '{n} d ago',
    groupCount: '{on} of {all}',
    groupCountOn: '{on} of {all} on',
    tapHint: 'tap',
    tapHintConfirm: 'tap 2x',
    unsupported: 'not supported',
    templateError: 'template error',
    locked: 'locked',
    stateOn: 'on',
    stateOff: 'off',
    stateUnavailable: 'unavailable',
    stateUnknown: 'unknown',
    stateLocked: 'locked',
    stateUnlocked: 'unlocked',
    stateOpen: 'open',
    stateClosed: 'closed',
    stateOpening: 'opening',
    stateClosing: 'closing',
    stateJammed: 'jammed',
    stateLocking: 'locking',
    stateUnlocking: 'unlocking'
  },
  'sk-SK': {
    appName: 'HA Menu',
    cardMore: 'Ďalšie',
    cardEmpty: 'Zatiaľ bez údajov',
    cardEmptyHint: 'Ťukni a otvor HA Menu',
    cardDemo: 'Demo',
    restartWatch: 'Reštartuj hodinky',
    ageNow: 'pred chvíľou',
    ageMin: 'pred {n} min',
    ageHour: 'pred {n} h',
    ageDay: 'pred {n} d',
    groupCount: '{on} z {all}',
    groupCountOn: '{on} z {all} zapnuté',
    tapHint: 'ťukni',
    tapHintConfirm: 'ťukni 2x',
    unsupported: 'nepodporované',
    templateError: 'chyba šablóny',
    locked: 'zamknuté',
    stateOn: 'zapnuté',
    stateOff: 'vypnuté',
    stateUnavailable: 'nedostupné',
    stateUnknown: 'neznáme',
    stateLocked: 'zamknuté',
    stateUnlocked: 'odomknuté',
    stateOpen: 'otvorené',
    stateClosed: 'zatvorené',
    stateOpening: 'otvára sa',
    stateClosing: 'zatvára sa',
    stateJammed: 'zaseknuté',
    stateLocking: 'zamyká sa',
    stateUnlocking: 'odomyká sa'
  }
}

// The table of a getLanguage() code. Other languages get en-US.
export function cardTexts(code) {
  const lang = Object.prototype.hasOwnProperty.call(LANGUAGE_CODES, code) ? LANGUAGE_CODES[code] : 'en-US'
  return CARD_TEXTS[lang]
}
