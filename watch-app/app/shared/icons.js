// Row icons (SPEC.md, "Row icons"). The integration chooses the icon of each
// item and sends its MDI name (without "mdi:"). The Side Service adds the
// code point of the name in the app font as glyph (DESIGN.md 8.1). A name
// that is not in the font gets no glyph: the watch then draws circle-small
// (assets.js glyphFor). This file imports the full MDI_GLYPHS table, so
// only the Side Service imports it, never a watch page.

import { MDI_GLYPHS } from './mdi-glyphs.js'

// The code point of an MDI name in the app font, or null.
export function glyphOf(name) {
  return typeof name === 'string' && Object.prototype.hasOwnProperty.call(MDI_GLYPHS, name) ? MDI_GLYPHS[name] : null
}

// A copy of an object with an icon (a record, a chip), with glyph next to
// icon. An old glyph field is removed when the icon has no glyph.
export function withGlyph(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj
  const out = Object.assign({}, obj)
  delete out.glyph
  const g = glyphOf(out.icon)
  if (g !== null) out.glyph = g
  return out
}

// An item of a MENU answer (and its children), with glyph.
export function itemWithGlyphs(item) {
  const out = withGlyph(item)
  if (out && Array.isArray(out.items)) out.items = out.items.map(itemWithGlyphs)
  return out
}

// A list of chips, with glyph.
export function chipsWithGlyphs(chips) {
  return Array.isArray(chips) ? chips.map(withGlyph) : []
}

// The records of a STATES answer ({ id: record }), with glyph.
export function recordsWithGlyphs(records) {
  const out = {}
  if (!records || typeof records !== 'object') return out
  for (const id of Object.keys(records)) out[id] = withGlyph(records[id])
  return out
}
