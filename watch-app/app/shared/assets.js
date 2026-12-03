// Image and font paths of the app, relative to assets/default.r/.
// tools/make_icons.py makes the images, tools/make_icon_font.py the font.
// tests/assets.test.mjs checks that each path that these functions can give
// exists.
//
// The row icon (SPEC.md, "Row icons") is a circle image with a glyph of the
// MDI font over it, in the color of the icon tone. The watch gets the code
// point from the Side Service. It imports only ROW_GLYPHS of mdi-glyphs.js,
// not the full MDI_GLYPHS.

import { ROW_GLYPHS } from './mdi-glyphs.js'

// 'confirm': the icon of a confirm row (black on the accent fill).
export const ICON_TONES = ['plain', 'ok', 'bad', 'on', 'confirm']
export const ICON_FONT = 'fonts/mdi.ttf'
export const LEADS = ['lock', 'lock-open', 'pause']
// 'check' and 'x': the right part of a done row and of an error row.
export const RIGHTS = ['toggle-on', 'toggle-off', 'chev', 'check', 'x']

// The circle behind the row icon: darker on the accent fill of a confirm row.
export function iconBgSrc(tone) {
  return tone === 'confirm' ? 'icons/icon-bg-confirm.png' : 'icons/icon-bg.png'
}

// The code points of the icons of the rules (shared/icons.js), and of the
// icon names that a menu of an older app version can have in the watch cache
// (names with no glyph): 'tv', 'bulb', 'dot'.
export const CACHED_GLYPHS = Object.assign({}, ROW_GLYPHS, {
  tv: ROW_GLYPHS.television,
  bulb: ROW_GLYPHS.lightbulb,
  dot: ROW_GLYPHS['circle-small']
})
export const DEFAULT_GLYPH = CACHED_GLYPHS['circle-small']

// The code point of a watch item: its glyph, else the glyph of its icon name.
export function glyphFor(glyph, icon) {
  if (typeof glyph === 'number' && glyph > 0 && glyph <= 0x10ffff) return glyph
  return Object.prototype.hasOwnProperty.call(CACHED_GLYPHS, icon) ? CACHED_GLYPHS[icon] : DEFAULT_GLYPH
}

// The text of a code point for a TEXT widget. Above U+FFFF: a surrogate pair,
// built by hand (no String.fromCodePoint: the JS engine of the watch is not
// known, see emoji.js).
export function glyphText(cp) {
  if (cp <= 0xffff) return String.fromCharCode(cp)
  const v = cp - 0x10000
  return String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff))
}

// '' when there is no lead icon.
export function leadSrc(lead) {
  return LEADS.indexOf(lead) !== -1 ? 'icons/lead-' + lead + '.png' : ''
}

// '' for 'none'.
export function rightSrc(right) {
  return RIGHTS.indexOf(right) !== -1 ? 'icons/' + right + '.png' : ''
}

// The glyph 'home-assistant' of the card with no data. A literal, so that the
// card does not load all of MDI_GLYPHS (tests/card-model.test.mjs checks it).
export const LOGO_GLYPH = 0xe0fd

export const BACK_SRC = 'icons/back.png'
