// node --test for frontend/styles.js: the contrast of the text colors.
// Run: node --test ha-integration/tests_js/*.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CSS } from '../custom_components/ha_menu/frontend/styles.js'

function lum(hex) {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)))
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
}
const ratio = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }

// The value of a custom property in a block of CSS.
function prop(block, name) {
  const m = block.match(new RegExp(name + ':\\s*(#[0-9a-fA-F]{6})'))
  return m && m[1]
}

const light = CSS.slice(CSS.indexOf(':host {'), CSS.indexOf(':host([dark])'))
const dark = CSS.slice(CSS.indexOf(':host([dark])'), CSS.indexOf('}', CSS.indexOf(':host([dark])')))
const NAMES = ['--hm-warn-text', '--hm-ok-text', '--hm-bad-text', '--hm-tone-ok', '--hm-tone-on', '--hm-tone-bad']

test('text colors: 4.5:1 or more on the white card (light) and the dark card (#1c1c1c)', () => {
  for (const n of NAMES) {
    const l = prop(light, n)
    const d = prop(dark, n)
    assert.ok(l && d, n + ' is set in both themes')
    assert.ok(ratio(l, '#ffffff') >= 4.5, n + ' light ' + l + ' ' + ratio(l, '#ffffff').toFixed(2))
    assert.ok(ratio(d, '#1c1c1c') >= 4.5, n + ' dark ' + d + ' ' + ratio(d, '#1c1c1c').toFixed(2))
  }
})

test('text classes use the text colors, not the theme colors', () => {
  for (const cls of ['.warn-text', '.err-text', '.ok-text', '.dirty-note', '.list-warn', '.watch-warn', '.field-error', '.err-list']) {
    const rule = CSS.slice(CSS.indexOf(cls + ' {'), CSS.indexOf('}', CSS.indexOf(cls + ' {')))
    assert.match(rule, /color: var\(--hm-(warn|ok|bad)-text\)/, cls)
  }
})
