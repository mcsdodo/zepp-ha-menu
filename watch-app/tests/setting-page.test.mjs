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
  return nodesOf(settings).lines
}

function nodesOf(settings) {
  const out = []
  const buttons = {}
  const walk = (n) => {
    if (n.name === 'Button') buttons[n.props.label] = n.props.onClick
    if (typeof n === 'string') out.push(n)
    else {
      if (n.props && n.props.label) out.push('[' + n.props.label + ']')
      n.children.forEach(walk)
    }
  }
  walk(page.build({ settingsStorage: { getItem: (k) => settings[k], setItem: (k, v) => (settings[k] = v) } }))
  return { lines: out, buttons }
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

test('the order of the page, with the status line first', () => {
  const lines = linesOf({ haUrl: 'https://first.example', token: TEST_TOKEN })
  assert.equal(lines[0], 'Not tested')
  assert.deepEqual(
    lines.filter((l) => l.startsWith('[')),
    ['[HA address]', '[Token]', '[Second address]', '[Demo mode]', '[Test]', '[Buzz on the result]', '[Screen stays on]',
      '[Reset cache]', '[Support text]', '[Remove token]']
  )
})

test('Remove token: asks first, Cancel keeps the token, Yes removes it; no token, no button', () => {
  const s = { haUrl: 'https://first.example', token: TEST_TOKEN, testRequest: 'x' }
  nodesOf(s).buttons['Remove token']()
  assert.equal(s.token, TEST_TOKEN)
  nodesOf(s).buttons.Cancel()
  assert.ok(nodesOf(s).buttons['Remove token'])
  nodesOf(s).buttons['Remove token']()
  nodesOf(s).buttons['Yes, remove']()
  assert.equal(s.token, '')
  assert.equal(s.testRequest, '')
  const after = nodesOf(s)
  assert.equal(after.lines[0], 'Not set up')
  assert.equal(after.buttons['Remove token'], undefined)
})

test('Reset cache shows the time of the press; a running Test shows the hint', () => {
  const s = { haUrl: 'https://first.example', token: TEST_TOKEN }
  assert.equal(linesOf(s).some((l) => l.startsWith('Last requested')), false)
  nodesOf(s).buttons['Reset cache']()
  assert.ok(linesOf(s).some((l) => /^Last requested: \d\d:\d\d\.$/.test(l)))
  nodesOf(s).buttons.Test()
  assert.ok(linesOf(s).includes(globalThis.__texts.testRunningHint))
})
