import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

import {
  iconBgSrc,
  leadSrc,
  rightSrc,
  BACK_SRC,
  ICON_TONES,
  ICON_FONT,
  LEADS,
  RIGHTS,
  DEFAULT_GLYPH,
  LOGO_GLYPH,
  glyphFor,
  glyphText,
  COVER_SRCS,
  LEVEL_MINUS_SRC,
  LEVEL_PLUS_SRC,
  PIN_DEL_SRC,
  SELECT_CHECK_SRC
} from '../app/shared/assets.js'
import { MDI_GLYPHS } from '../app/shared/mdi-glyphs.js'

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app', 'assets', 'default.r')

test('each image path of the app exists in assets/default.r (tools/make_icons.py)', () => {
  const srcs = [BACK_SRC]
  for (const tone of ICON_TONES) srcs.push(iconBgSrc(tone))
  srcs.push(ICON_FONT)
  for (const lead of LEADS) srcs.push(leadSrc(lead))
  for (const right of RIGHTS) srcs.push(rightSrc(right))
  srcs.push(...Object.values(COVER_SRCS), LEVEL_MINUS_SRC, LEVEL_PLUS_SRC, PIN_DEL_SRC, SELECT_CHECK_SRC)
  for (const src of srcs) assert.ok(existsSync(path.join(ASSETS, src)), src)
})

test('image paths', () => {
  assert.equal(iconBgSrc('ok'), 'icons/icon-bg.png')
  assert.equal(iconBgSrc('confirm'), 'icons/icon-bg-confirm.png')
  assert.equal(ICON_FONT, 'fonts/mdi.ttf')
  assert.equal(leadSrc(''), '')
  assert.equal(leadSrc('lock-open'), 'icons/lead-lock-open.png')
  assert.equal(rightSrc('none'), '')
  assert.equal(rightSrc('chev'), 'icons/chev.png')
})

test('each mark of DESIGN.md 6.4 has an image', () => {
  for (const mark of ['lock', 'lock-open', 'pause']) assert.ok(LEADS.includes(mark), mark)
})

test('the images are PNG files', () => {
  const sig = readFileSync(path.join(ASSETS, iconBgSrc('on'))).subarray(0, 8)
  assert.deepEqual([...sig], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
})

// The PNG size is in the IHDR chunk: width at byte 16, height at byte 20.
function pngSize(src) {
  const b = readFileSync(path.join(ASSETS, src))
  return [b.readUInt32BE(16), b.readUInt32BE(20)]
}

test('the row images have the sizes of list-geometry.js (rows 1.2 x the first design)', async () => {
  const { ROW_PARTS } = await import('../app/shared/list-geometry.js')
  const P = ROW_PARTS
  for (const tone of ICON_TONES) assert.deepEqual(pngSize(iconBgSrc(tone)), [P.icon.size, P.icon.size], tone)
  for (const lead of LEADS) assert.deepEqual(pngSize(leadSrc(lead)), [P.lead.size, P.lead.size], lead)
  assert.deepEqual(pngSize(rightSrc('toggle-on')), [P.pill.w, P.pill.h])
  assert.deepEqual(pngSize(rightSrc('toggle-off')), [P.pill.w, P.pill.h])
  assert.deepEqual(pngSize(rightSrc('chev')), [P.chev.w, P.chev.h])
  assert.deepEqual(pngSize(rightSrc('check')), [P.dial.mark, P.dial.mark])
  assert.deepEqual(pngSize(rightSrc('x')), [P.dial.mark, P.dial.mark])
})

// The code points of the cmap of a TrueType font (format 4 and 12 subtables).
function fontCodePoints(file) {
  const b = readFileSync(file)
  assert.equal(b.readUInt32BE(0), 0x00010000, 'a TrueType font')
  const n = b.readUInt16BE(4)
  let cmap = -1
  for (let i = 0; i < n; i++) {
    const rec = 12 + 16 * i
    if (b.toString('ascii', rec, rec + 4) === 'cmap') cmap = b.readUInt32BE(rec + 8)
  }
  assert.ok(cmap > 0, 'a cmap table')
  const out = new Set()
  const count = b.readUInt16BE(cmap + 2)
  for (let i = 0; i < count; i++) {
    const sub = cmap + b.readUInt32BE(cmap + 4 + 8 * i + 4)
    const format = b.readUInt16BE(sub)
    if (format === 12) {
      const groups = b.readUInt32BE(sub + 12)
      for (let g = 0; g < groups; g++) {
        const start = b.readUInt32BE(sub + 16 + 12 * g)
        const end = b.readUInt32BE(sub + 20 + 12 * g)
        for (let cp = start; cp <= end; cp++) out.add(cp)
      }
    } else if (format === 4) {
      const segs = b.readUInt16BE(sub + 6) / 2
      for (let s = 0; s < segs; s++) {
        const end = b.readUInt16BE(sub + 14 + 2 * s)
        const start = b.readUInt16BE(sub + 16 + 2 * segs + 2 * s)
        for (let cp = start; cp <= end && cp !== 0xffff; cp++) out.add(cp)
      }
    }
  }
  return out
}

test('the font has a glyph for each code point of mdi-glyphs.js (tools/make_icon_font.py)', () => {
  const cps = fontCodePoints(path.join(ASSETS, ICON_FONT))
  const names = Object.keys(MDI_GLYPHS)
  assert.ok(names.length > 600, 'the "Home Automation" icons')
  for (const name of names) assert.ok(cps.has(MDI_GLYPHS[name]), name)
  for (const name of ['circle-small', 'home-automation', 'car']) assert.ok(cps.has(MDI_GLYPHS[name]), name)
})

// The offset of each table of a TrueType font, by tag.
function fontTables(b) {
  const out = {}
  for (let i = 0; i < b.readUInt16BE(4); i++) {
    const rec = 12 + 16 * i
    out[b.toString('ascii', rec, rec + 4)] = b.readUInt32BE(rec + 8)
  }
  return out
}

// The watch draws a glyph with its left ink edge at the pen position: it ignores the
// left side bearing, but it centers the text by the advance width (seen on the watch: each
// row icon sat left of the center of its circle, by its own left bearing). So in the app
// font each icon glyph starts at x = 0, and its advance width is its ink width.
test('each icon glyph has no left bearing and an advance of its ink width (tools/make_icon_font.py)', () => {
  const b = readFileSync(path.join(ASSETS, ICON_FONT))
  const t = fontTables(b)
  const longLoca = b.readInt16BE(t.head + 50) === 1
  const numGlyphs = b.readUInt16BE(t.maxp + 4)
  const numMetrics = b.readUInt16BE(t.hhea + 34)
  const loca = (i) => (longLoca ? b.readUInt32BE(t.loca + 4 * i) : 2 * b.readUInt16BE(t.loca + 2 * i))
  let checked = 0
  for (let i = 1; i < numGlyphs; i++) {
    if (loca(i + 1) === loca(i)) continue // no outline
    const g = t.glyf + loca(i)
    const xMin = b.readInt16BE(g + 2)
    const xMax = b.readInt16BE(g + 6)
    const m = Math.min(i, numMetrics - 1)
    const advance = b.readUInt16BE(t.hmtx + 4 * m)
    const lsb = i < numMetrics ? b.readInt16BE(t.hmtx + 4 * i + 2) : b.readInt16BE(t.hmtx + 4 * numMetrics + 2 * (i - numMetrics))
    assert.equal(xMin, 0, 'glyph ' + i + ' xMin')
    assert.equal(lsb, 0, 'glyph ' + i + ' left side bearing')
    assert.equal(advance, xMax, 'glyph ' + i + ' advance')
    checked++
  }
  assert.ok(checked > 600, 'the icon glyphs')
})

test('the code points of assets.js are the ones of mdi-glyphs.js', () => {
  assert.equal(DEFAULT_GLYPH, MDI_GLYPHS['circle-small'])
  assert.equal(LOGO_GLYPH, MDI_GLYPHS['home-automation'])
})

test('glyphFor: the glyph of the item, else circle-small', () => {
  assert.equal(glyphFor(0xe0da), 0xe0da)
  assert.equal(glyphFor(undefined), DEFAULT_GLYPH)
  assert.equal(glyphFor('0xe0da'), DEFAULT_GLYPH, 'only a number counts')
  assert.equal(glyphFor(0x110000), DEFAULT_GLYPH)
  assert.equal(glyphFor(0), DEFAULT_GLYPH)
})

test('no watch module imports the full MDI_GLYPHS table, demo.js or the HA client', async () => {
  const { readdirSync } = await import('node:fs')
  const shared = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app', 'shared')
  // the files that only the Side Service and the Settings App use
  const phone = ['icons.js', 'demo.js', 'ha-client.js', 'side-handler.js', 'settings.js', 'settings-test.js', 'support.js', 'url.js', 'mdi-glyphs.js', 'errors.js']
  const watch = readdirSync(shared).filter((f) => f.endsWith('.js') && !phone.includes(f))
  const bad = []
  for (const f of watch) {
    const text = readFileSync(path.join(shared, f), 'utf8')
    for (const m of text.matchAll(/from '\.\/([a-z-]+\.js)'/g)) {
      if (['icons.js', 'demo.js', 'ha-client.js', 'side-handler.js', 'mdi-glyphs.js'].includes(m[1])) bad.push(f + ' imports ' + m[1])
    }
    if (/^import .*'@zos\//m.test(text)) bad.push(f + ' imports @zos')
  }
  assert.deepEqual(bad, [])
})

test('glyphText: a surrogate pair above U+FFFF', () => {
  assert.equal(glyphText(0xf06d9), String.fromCodePoint(0xf06d9))
  assert.equal(glyphText(0xf06d9).length, 2)
  assert.equal(glyphText(0xe000), '\ue000')
  for (const cp of Object.values(MDI_GLYPHS)) assert.equal(glyphText(cp).codePointAt(0), cp)
})
