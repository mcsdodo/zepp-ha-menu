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
