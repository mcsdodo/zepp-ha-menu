// Image paths of the app, relative to assets/default.r/.
// tools/make_icons.py makes the files. tests/assets.test.mjs checks that each
// path that these functions can give exists.
//
// The Device App cannot tint a PNG (no verified API), so each row icon has one
// file for each tone: icons/<name>.png (neutral grey), icons/<name>-ok.png,
// icons/<name>-bad.png, icons/<name>-on.png, icons/<name>-confirm.png.

// 'confirm': the icon of a confirm row (black on the accent fill).
export const ICON_TONES = ['plain', 'ok', 'bad', 'on', 'confirm']
export const LEADS = ['lock', 'lock-open', 'pause']
// 'check' and 'x': the right part of a done row and of an error row.
export const RIGHTS = ['toggle-on', 'toggle-off', 'chev', 'check', 'x']

export function rowIconSrc(icon, tone) {
  const t = ICON_TONES.indexOf(tone) !== -1 ? tone : 'plain'
  return 'icons/' + icon + (t === 'plain' ? '' : '-' + t) + '.png'
}

// '' when there is no lead icon.
export function leadSrc(lead) {
  return LEADS.indexOf(lead) !== -1 ? 'icons/lead-' + lead + '.png' : ''
}

// '' for 'none'.
export function rightSrc(right) {
  return RIGHTS.indexOf(right) !== -1 ? 'icons/' + right + '.png' : ''
}

export const BACK_SRC = 'icons/back.png'
