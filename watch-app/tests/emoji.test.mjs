import { test } from 'node:test'
import assert from 'node:assert/strict'

import { splitEmoji, isEmojiCodePoint } from '../app/shared/emoji.js'

// Escapes, not glyphs, so the test source shows which code point is meant.
const LOCK = '\u{1F512}'
const OPEN = '\u{1F513}'
const PAUSE = '⏸'
const VS16 = '️'

test('closed lock: green lock, emoji removed', () => {
  assert.deepEqual(splitEmoji(LOCK + ' zatvorená'), { state: 'zatvorená', color: 'ok', lead: 'lock' })
  assert.deepEqual(splitEmoji(LOCK + ' zamknuté'), { state: 'zamknuté', color: 'ok', lead: 'lock' })
})

test('open lock: red open lock', () => {
  assert.deepEqual(splitEmoji(OPEN + ' otvorená'), { state: 'otvorená', color: 'bad', lead: 'lock-open' })
})

test('pause with and without U+FE0F: grey pause', () => {
  assert.deepEqual(splitEmoji(PAUSE + VS16 + ' opening'), { state: 'opening', color: 'muted', lead: 'pause' })
  assert.deepEqual(splitEmoji(PAUSE + ' stopped'), { state: 'stopped', color: 'muted', lead: 'pause' })
})

test('other emoji are removed with no icon; the text is grey', () => {
  assert.deepEqual(splitEmoji('\u{1F4A1} svieti ☀️'), { state: 'svieti', color: 'muted', lead: '' })
  // a ZWJ sequence and a skin tone
  assert.deepEqual(splitEmoji('a \u{1F468}‍\u{1F469}\u{1F3FD} b'), { state: 'a b', color: 'muted', lead: '' })
  // a flag (regional indicators)
  assert.deepEqual(splitEmoji('\u{1F1F8}\u{1F1F0} SK'), { state: 'SK', color: 'muted', lead: '' })
})

test('no emoji: the text stays, Slovak letters stay', () => {
  assert.deepEqual(splitEmoji('  Ťažké  ľúbiť  '), { state: 'Ťažké ľúbiť', color: 'muted', lead: '' })
  assert.deepEqual(splitEmoji(''), { state: '', color: 'muted', lead: '' })
  assert.deepEqual(splitEmoji(null), { state: '', color: 'muted', lead: '' })
  assert.deepEqual(splitEmoji(42), { state: '42', color: 'muted', lead: '' })
})

test('the first mapped emoji wins', () => {
  assert.deepEqual(splitEmoji(OPEN + LOCK + ' x'), { state: 'x', color: 'bad', lead: 'lock-open' })
})

test('code point ranges', () => {
  assert.ok(isEmojiCodePoint(0x1f512))
  assert.ok(isEmojiCodePoint(0x23f8))
  assert.ok(isEmojiCodePoint(0xfe0f))
  assert.ok(!isEmojiCodePoint('á'.charCodeAt(0)))
  assert.ok(!isEmojiCodePoint('Ť'.charCodeAt(0)))
  assert.ok(!isEmojiCodePoint(0x20))
})

test('review F5: emoji with no own range and emoji-style sequences go away', () => {
  // U+25B6 U+FE0F (play), the arrows, U+2139 U+FE0F (information).
  assert.equal(splitEmoji('▶️ hrá').state, 'hrá')
  assert.equal(splitEmoji('↗ hore').state, 'hore')
  assert.equal(splitEmoji('ℹ️ info').state, 'info')
  assert.equal(splitEmoji('™ x 〰 〽 ㊗ ㊙ y').state, 'x y')
  // A character with U+FE0F after it is an emoji: U+00A9 U+FE0F, U+00AE U+FE0F.
  assert.equal(splitEmoji('©️ x ®️').state, 'x')
  // A keycap: "1" U+FE0F U+20E3, and "2" U+20E3.
  assert.equal(splitEmoji('1️⃣ prvý 2⃣').state, 'prvý')
  for (const cp of [0x2190, 0x21ff, 0x25a0, 0x25ff, 0x2122, 0x2139, 0x3030, 0x303d, 0x3297, 0x3299]) {
    assert.equal(isEmojiCodePoint(cp), true, cp.toString(16))
  }
})

test('review F5: a mapped emoji with U+FE0F keeps the text before it', () => {
  // The lock was removed, so the U+FE0F after it must not remove the "a".
  assert.deepEqual(splitEmoji('a 🔒️ b'), { state: 'a b', color: 'ok', lead: 'lock' })
  assert.deepEqual(splitEmoji('a🔒️b'), { state: 'ab', color: 'ok', lead: 'lock' })
  assert.deepEqual(splitEmoji('⏸️ stop'), { state: 'stop', color: 'muted', lead: 'pause' })
  // A U+FE0F after a space or at the start removes nothing more.
  assert.equal(splitEmoji('x ️y').state, 'x y')
  assert.equal(splitEmoji('️y').state, 'y')
  // Slovak letters stay.
  assert.equal(splitEmoji('žltá ďaleko').state, 'žltá ďaleko')
})
