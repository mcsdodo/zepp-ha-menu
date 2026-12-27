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
    // an on/off row: a View with a tap, its label is the first text
    if (n.name === 'View' && n.props.onClick) buttons[n.children[0].children[0]] = n.props.onClick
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
  assert.equal(second[second.indexOf('Second address') + 1], NOTE)
  assert.equal(second.filter((l) => l === NOTE).length, 1)
  const first = linesOf({ ...good, haUrl: 'first.example', haUrl2: 'https://second.example' })
  assert.equal(first[first.indexOf('HA address') + 1], NOTE)
})

test('the order of the page, with the status line first', () => {
  const lines = linesOf({ haUrl: 'https://first.example', token: TEST_TOKEN })
  assert.equal(lines[0], 'Not tested')
  assert.deepEqual(
    lines.slice(1),
    ['Home Assistant', 'HA address', 'Token', '[' + TEST_TOKEN.slice(0, 10) + '... (hidden)]', globalThis.__texts.tokenHint,
      'Second address', '[(empty)]', globalThis.__texts.secondAddressHint, 'Demo mode', '[Test]',
      'Watch options', 'Buzz on the result', 'Screen stays on',
      'Troubleshooting', '[Reset cache]', globalThis.__texts.resetCacheHint, 'Support text', '[(empty)]',
      globalThis.__texts.supportTextHint, '[Remove token]']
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

test('an on/off row switches its option; the demo row removes the old Test result', () => {
  const s = { haUrl: 'https://first.example', token: TEST_TOKEN, testRequest: 'x' }
  nodesOf(s).buttons['Buzz on the result']()
  assert.equal(s.haptics, '1')
  assert.equal(s.testRequest, 'x')
  nodesOf(s).buttons['Buzz on the result']()
  assert.equal(s.haptics, '0')
  nodesOf(s).buttons['Demo mode']()
  assert.equal(s.demo, '1')
  assert.equal(s.testRequest, '')
  assert.equal(linesOf(s)[0], 'Demo: nothing is sent')
})

test('each text has a color, and the token is in no property of the page', () => {
  const s = { haUrl: 'https://first.example', token: TEST_TOKEN, supportText: 'x' }
  const walk = (n) => {
    if (typeof n === 'string') return
    if (n.name === 'Text') assert.ok(n.props.style.color, n.children[0])
    if (n.name === 'TextInput') assert.ok((n.props.value ? n.props.subStyle : n.props.labelStyle).color)
    assert.equal(JSON.stringify(n.props).includes(TEST_TOKEN), false)
    n.children.forEach(walk)
  }
  walk(page.build({ settingsStorage: { getItem: (k) => s[k], setItem: () => {} } }))
})
