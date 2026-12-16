// The Settings App page (app/setting/index.js) in Node: the page functions
// of the Zepp App (Section, TextInput, ...) are stubs that return plain
// objects, and 'i18n' gives the English texts. It checks which texts show,
// not the look: the Zepp App does that.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

import { loadPo } from './po.mjs'
import { TEST_TOKEN } from './fixtures/answers.mjs'

const HOOK = `export async function resolve(s, c, next) {
  if (s === 'i18n') return { url: 'data:text/javascript,export const gettext = (k) => globalThis.__texts[k] || k', shortCircuit: true }
  return next(s, c)
}`
register('data:text/javascript,' + encodeURIComponent(HOOK))

globalThis.__texts = loadPo('setting', 'en-US')
for (const name of ['Section', 'View', 'Text']) globalThis[name] = (props, children) => ({ name, props, children: children || [] })
for (const name of ['TextInput', 'Toggle', 'Button']) globalThis[name] = (props) => ({ name, props, children: [] })
let page = null
globalThis.AppSettingsPage = (o) => {
  page = o
}
await import('../app/setting/index.js')

const NOTE = globalThis.__texts.addressNotUsed

// The labels and the note lines of the page, in their order.
function linesOf(settings) {
  const out = []
  const walk = (n) => {
    if (typeof n === 'string') out.push(n)
    else {
      if (n.props && n.props.label) out.push('[' + n.props.label + ']')
      n.children.forEach(walk)
    }
  }
  walk(page.build({ settingsStorage: { getItem: (k) => settings[k], setItem: () => {} } }))
  return out
}

test('an address that is not valid gets a red line under its field; an empty or a good one does not', () => {
  assert.ok(NOTE, 'the text addressNotUsed')
  const good = { haUrl: 'https://first.example', haUrl2: '', token: TEST_TOKEN }
  assert.equal(linesOf(good).includes(NOTE), false)
  assert.equal(linesOf({}).includes(NOTE), false)
  const second = linesOf({ ...good, haUrl2: 'https://second.example/lovelace/0' })
  assert.equal(second[second.indexOf('[Second address]') + 1], NOTE)
  assert.equal(second.filter((l) => l === NOTE).length, 1)
  const first = linesOf({ ...good, haUrl: 'first.example', haUrl2: 'https://second.example' })
  assert.equal(first[first.indexOf('[HA address]') + 1], NOTE)
})
