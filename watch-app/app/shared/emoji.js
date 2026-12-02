// Emoji in the state text of a template item (SPEC.md, "Menu file").
// The watch font may not draw emoji, so the Side Service removes each emoji
// from the text and maps some of them to a lead icon and a color:
//   U+1F512 (closed lock)            -> lead 'lock',      color 'ok'    (green)
//   U+1F513 (open lock)              -> lead 'lock-open', color 'bad'   (red)
//   U+23F8 (pause), with or without U+FE0F -> lead 'pause', color 'muted' (grey)
// Other emoji are removed with no icon. A text with no mapped emoji is grey.
// A character with U+FE0F (emoji style) or U+20E3 (keycap) after it is an
// emoji too (for example U+00A9 U+FE0F, "1" U+FE0F U+20E3), so it is
// removed with them.
//
// No regex Unicode property escapes (\p{...}): the JS engine of the phone
// is not known. The code walks the code points and tests explicit ranges.

export const EMOJI_LEADS = {
  0x1f512: { lead: 'lock', color: 'ok' },
  0x1f513: { lead: 'lock-open', color: 'bad' },
  0x23f8: { lead: 'pause', color: 'muted' }
}

// The color of a state text without a mapped emoji.
export const DEFAULT_STATE_COLOR = 'muted'

// Code point ranges that count as emoji or as emoji parts (closed intervals).
const EMOJI_RANGES = [
  [0x200d, 0x200d], // zero width joiner
  [0x20e3, 0x20e3], // combining enclosing keycap
  [0x2122, 0x2122], // trade mark
  [0x2139, 0x2139], // information source
  [0x2190, 0x21ff], // arrows
  [0x2300, 0x23ff], // miscellaneous technical (watch, hourglass, pause, ...)
  [0x25a0, 0x25ff], // geometric shapes (play, stop, squares, ...)
  [0x2600, 0x27bf], // miscellaneous symbols, dingbats
  [0x2b00, 0x2bff], // arrows and stars (U+2B50 star, ...)
  [0x3030, 0x3030], // wavy dash
  [0x303d, 0x303d], // part alternation mark
  [0x3297, 0x3297], // circled ideograph congratulation
  [0x3299, 0x3299], // circled ideograph secret
  [0xfe00, 0xfe0f], // variation selectors (U+FE0F emoji style)
  [0x1f000, 0x1faff], // mahjong ... symbols and pictographs extended-A
  [0xe0020, 0xe007f] // tag characters (flag sequences)
]

export function isEmojiCodePoint(cp) {
  for (const r of EMOJI_RANGES) {
    if (cp >= r[0] && cp <= r[1]) return true
  }
  return false
}

// Code points of a string, without String.prototype.codePointAt or for...of
// on strings, in case the engine is old.
function codePoints(text) {
  const out = []
  for (let i = 0; i < text.length; i++) {
    const hi = text.charCodeAt(i)
    if (hi >= 0xd800 && hi <= 0xdbff && i + 1 < text.length) {
      const lo = text.charCodeAt(i + 1)
      if (lo >= 0xdc00 && lo <= 0xdfff) {
        out.push((hi - 0xd800) * 0x400 + (lo - 0xdc00) + 0x10000)
        i += 1
        continue
      }
    }
    out.push(hi)
  }
  return out
}

function fromCodePoint(cp) {
  if (cp < 0x10000) return String.fromCharCode(cp)
  const v = cp - 0x10000
  return String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff))
}

// text: the rendered content of a template item.
// Returns { state, color, lead }. lead is '' when no emoji maps to an icon.
// The first mapped emoji in the text sets lead and color.
// U+FE0F (emoji style) and U+20E3 (keycap) make the character before them
// an emoji.
const EMOJI_MAKERS = { 0xfe0f: true, 0x20e3: true }

export function splitEmoji(text) {
  const src = text === undefined || text === null ? '' : String(text)
  let lead = ''
  let color = DEFAULT_STATE_COLOR
  const out = []
  // True when the code point before was kept in out.
  let lastKept = false
  for (const cp of codePoints(src)) {
    if (isEmojiCodePoint(cp)) {
      const hit = EMOJI_LEADS[cp]
      if (hit && !lead) {
        lead = hit.lead
        color = hit.color
      }
      if (EMOJI_MAKERS[cp] && lastKept && !/\s/.test(fromCodePoint(out[out.length - 1]))) out.pop()
      lastKept = false
      continue
    }
    out.push(cp)
    lastKept = true
  }
  const state = out.map(fromCodePoint).join('')
  return { state: state.replace(/\s+/g, ' ').trim(), color: color, lead: lead }
}
