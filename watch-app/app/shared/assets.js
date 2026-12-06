// Image and font paths of the app, relative to assets/default.r/.
// tools/make_icons.py makes the images, tools/make_icon_font.py the font.
// tests/assets.test.mjs checks that each path that these functions can give
// exists.
//
// The row icon (SPEC.md, "Row icons") is a circle image with a glyph of the
// MDI font over it, in the color of the icon tone. The watch gets the code
// point (glyph) from the Side Service. It imports no table of mdi-glyphs.js:
// the code points it needs are literals here, and
// tests/assets.test.mjs checks them against mdi-glyphs.js.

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

// The glyph 'circle-small': the icon of an item whose icon name has no glyph.
export const DEFAULT_GLYPH = 0xe074

// The code point of a watch item or chip: its glyph, else DEFAULT_GLYPH.
export function glyphFor(glyph) {
  if (typeof glyph === 'number' && glyph > 0 && glyph <= 0x10ffff) return glyph
  return DEFAULT_GLYPH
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

// The glyph 'home-automation': the logo of the setup page, of the card with no
// data and of the tile "More". A literal, so that the card does not load all of
// MDI_GLYPHS (tests/card-model.test.mjs checks the import, tests/assets.test.mjs
// the code point).
export const LOGO_GLYPH = 0xe0fe

export const BACK_SRC = 'icons/back.png'

// The images of the item screens (tools/make_icons.py): the cover buttons,
// "-" and "+" of the level screen, and the delete key of the PIN pad.
export const COVER_SRCS = { open: 'icons/cover-open.png', stop: 'icons/cover-stop.png', close: 'icons/cover-close.png' }
export const COVER_SIZES = { open: { w: 32, h: 20 }, stop: { w: 28, h: 28 }, close: { w: 32, h: 20 } }
export const LEVEL_MINUS_SRC = 'icons/level-minus.png'
export const LEVEL_PLUS_SRC = 'icons/level-plus.png'
export const PIN_DEL_SRC = 'icons/pin-del.png'
export const SELECT_CHECK_SRC = 'icons/select-check.png'
