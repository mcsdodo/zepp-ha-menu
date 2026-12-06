// A smoke test of the real pages and the card: the page files run in Node
// with stubs of the @zos modules (tests/zos_stub/) against the Side Service
// handler in demo mode (shared/side-handler.js, shared/demo.js). It finds
// bad imports, wrong names and broken wiring that the unit tests and
// `zeus build` do not see. It does not check the look: the simulator and
// the watch do that.
import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

import { createRequestHandler } from '../app/shared/side-handler.js'
import { loadPo } from './po.mjs'

register('./zos_stub/hooks.mjs', import.meta.url)

const EN = loadPo('page', 'en-US')
const SK = loadPo('page', 'sk-SK')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let seq = 0
let pages = []

function world({ settings = { demo: '1' }, connected = true, texts = EN, language = 2 } = {}) {
  const store = new Map(Object.entries(settings))
  globalThis.__zos = {
    widgets: [],
    keys: null,
    routes: [],
    storage: new Map(),
    texts: texts,
    language: language,
    connected: connected,
    logs: [],
    awake: [],
    buzz: [],
    requests: [],
    launchFails: false,
    settings: store,
    handler: createRequestHandler({
      getItem: (k) => (store.has(k) ? store.get(k) : undefined),
      setItem: (k, v) => store.set(k, v),
      fetch: () => Promise.reject(new Error('the smoke test has no HA'))
    })
  }
  globalThis.__globalData = {}
  globalThis.getApp = () => ({ _options: { globalData: globalThis.__globalData } })
  globalThis.Page = (o) => {
    globalThis.__page = o
  }
  globalThis.AppWidget = (o) => {
    globalThis.__widget = o
  }
}

// A new app session (the globalData of a new app start), same storage.
function newSession() {
  globalThis.__globalData = {}
}

async function open(file, params) {
  await import('../app/' + file + '?v=' + ++seq)
  const inst = Object.create(globalThis.__page)
  inst.onInit(params === undefined ? undefined : JSON.stringify(params))
  inst.build()
  pages.push(inst)
  await wait(20)
  return inst
}

// The router destroys a page on push: the widgets of the pages so far go.
function leave() {
  for (const p of pages) p.onDestroy()
  pages = []
  z().widgets = []
}

async function card() {
  await import('../app/app-widget/index.js?v=' + ++seq)
  const inst = Object.create(globalThis.__widget)
  inst.build()
  return inst
}

const z = () => globalThis.__zos
function gone(w) {
  return w.deleted || (w.parent ? gone(w.parent) : false)
}
const live = () => z().widgets.filter((w) => !gone(w) && w.props.VISIBLE !== false)
const texts = () => live().filter((w) => w.type === 'TEXT').map((w) => w.props.text)
const has = (s) => texts().some((x) => typeof x === 'string' && x.indexOf(s) !== -1)

// The BUTTON under the text widget with this text.
function buttonOf(label) {
  const tw = live().find((w) => w.type === 'TEXT' && w.props.text === label)
  const btns = live().filter((w) => w.type === 'BUTTON')
  if (!tw) {
    const own = btns.find((b) => b.props.text === label)
    if (own) return own
    throw new Error('no text ' + label + ' in ' + JSON.stringify(texts()))
  }
  const cx = tw.props.x + 2
  const cy = tw.props.y + tw.props.h / 2
  const hit = btns.filter(
    (b) => b.parent === tw.parent && cx >= b.props.x && cx <= b.props.x + b.props.w && cy >= b.props.y && cy <= b.props.y + b.props.h
  )
  if (!hit.length) throw new Error('no button under ' + label)
  return hit[hit.length - 1]
}

function click(label) {
  buttonOf(label).props.click_func()
}

function key(k, ev = 'click') {
  return z().keys(k, ev)
}

const calls = () => z().requests.filter((r) => r.method === 'CALL')
const lastCall = () => calls()[calls().length - 1]

beforeEach(() => {
  pages = []
  world()
})

afterEach(() => {
  for (const p of pages) p.onDestroy()
})

test('home in demo mode: MENU with ctx, the rows, the chips, the demo line, the cache', async () => {
  await open('page/home/index.page.js')
  assert.equal(z().requests[0].method, 'MENU')
  assert.deepEqual(Object.keys(z().requests[0].params.ctx).sort(), ['app', 'build', 'src', 'wid'])
  for (const s of ['Garage', 'Front door', 'Goodnight', 'Kitchen', 'Music', 'Demo: nothing is sent']) assert.ok(has(s), s)
  assert.ok(has('1 of 2 on'), 'the group count line')
  // the chips of the demo: on the screen, not in the list container
  const chips = live().filter((w) => w.type === 'TEXT' && !w.parent && w.props.text_size === 18).map((w) => w.props.text)
  assert.deepEqual(chips, ['2 on', 'armed_away'])
  const cached = JSON.parse(z().storage.get('ha-menu.cache'))
  assert.equal(cached.v, 2)
  assert.equal(cached.menu.phone.demo, true)
})

test('not set up and no cache: the setup page; "Try the demo" turns the demo on and goes home', async () => {
  world({ settings: {} })
  await open('page/home/index.page.js')
  assert.deepEqual(z().routes[0], ['replace', { url: 'page/setup/index.page' }])
  leave()
  await open('page/setup/index.page.js')
  assert.ok(has('Not set up'))
  assert.ok(has('Zepp app'))
  click('Try the demo')
  await wait(20)
  assert.equal(z().settings.get('demo'), '1')
  assert.deepEqual(z().routes[z().routes.length - 1], ['replace', { url: 'page/home/index.page' }])
})

test('a row with a confirm: 2 taps send CALL with confirmed, then "done"', async () => {
  await open('page/home/index.page.js')
  click('Goodnight')
  assert.ok(has('Tap again'))
  await wait(650)
  click('Tap again')
  await wait(20)
  const c = lastCall()
  assert.equal(c.params.id, 'dnight')
  assert.equal(c.params.confirmed, true)
  assert.match(c.params.request_id, /^[0-9a-f]{8}-[0-9a-z]+-[0-9a-z]{6}$/)
  await wait(700)
  assert.ok(has('done'))
})

test('keys: DOWN puts the ring on the first row, SELECT acts, SELECT held reads again', async () => {
  await open('page/home/index.page.js')
  const n = z().requests.length
  assert.equal(key('DOWN'), true)
  const ring = live().find((w) => w.type === 'STROKE_RECT' && w.props.color === 0xff9933)
  assert.ok(ring, 'the focus ring')
  key('SELECT')
  // the first row is the garage (cover): its screen opens
  assert.deepEqual(z().routes[z().routes.length - 1], ['push', { url: 'page/cover/index.page', params: JSON.stringify({ id: 'dgar01' }) }])
  key('SELECT', 'long')
  await wait(20)
  assert.equal(z().requests.length, n + 1)
  assert.equal(z().requests[n].method, 'STATES')
})

test('a group row opens the group page; the group page shows its rows', async () => {
  await open('page/home/index.page.js')
  click('Kitchen')
  assert.deepEqual(z().routes[z().routes.length - 1], ['push', { url: 'page/group/index.page', params: JSON.stringify({ id: 'dkitch' }) }])
  leave()
  await open('page/group/index.page.js', { id: 'dkitch' })
  assert.ok(has('Ceiling'))
  assert.ok(has('Coffee maker'))
})

test('an app row calls launchApp; a failure shows "not available on this watch"', async () => {
  await open('page/home/index.page.js')
  click('Music')
  assert.deepEqual(z().routes[z().routes.length - 1], ['launchApp', { appId: 101, native: true }])
  z().launchFails = true
  click('Music')
  await wait(10)
  assert.ok(has('not available on this watch'))
})

test('a PIN row opens the PIN page; the PIN pad sends the PIN, a wrong PIN stays, a good one goes back', async () => {
  await open('page/home/index.page.js')
  click('Disarm alarm')
  const r = z().routes[z().routes.length - 1]
  assert.equal(r[1].url, 'page/pin/index.page')
  const p = JSON.parse(r[1].params)
  leave()
  await open('page/pin/index.page.js', p)
  assert.ok(has('Enter the PIN'))
  for (const k of ['1', '1', '1', '1']) click(k)
  click('OK')
  await wait(700)
  assert.equal(lastCall().params.pin, '1111')
  assert.ok(has('Wrong PIN, 4 left'), JSON.stringify(texts()))
  for (const k of ['1', '2', '3', '4']) click(k)
  click('OK')
  await wait(700)
  assert.equal(lastCall().params.pin, '1234')
  assert.notEqual(calls()[0].params.request_id, lastCall().params.request_id)
  assert.ok(has('done'))
  await wait(2100)
  assert.deepEqual(z().routes[z().routes.length - 1], ['back'])
})

test('the cover screen: the buttons, a press sends button, the state from the answer', async () => {
  await open('page/home/index.page.js')
  leave()
  await open('page/cover/index.page.js', { id: 'dgar01' })
  for (const s of ['Garage', 'closed', 'Open', 'Stop', 'Close']) assert.ok(has(s), s)
  // the round buttons, left to right: open, stop, close
  const btns = live().filter((w) => w.type === 'BUTTON' && w.props.w === 88).sort((a, b) => a.props.x - b.props.x)
  assert.equal(btns.length, 3)
  btns[0].props.click_func()
  await wait(700)
  assert.equal(lastCall().params.button, 'open')
  assert.equal(lastCall().params.id, 'dgar01')
  assert.ok(has('done'), JSON.stringify(texts()))
  assert.ok(!has('closed'), JSON.stringify(texts()))
})

test('the level screen: UP changes the value, SELECT sends it', async () => {
  await open('page/home/index.page.js')
  leave()
  await open('page/level/index.page.js', { id: 'dlamp1' })
  assert.ok(has('60'))
  key('UP')
  assert.ok(has('70'))
  key('SELECT')
  await wait(700)
  assert.equal(lastCall().params.value, 70)
  assert.ok(has('done'))
})

test('the select list: a tap sends the option, the check moves after the answer', async () => {
  await open('page/home/index.page.js')
  leave()
  await open('page/select/index.page.js', { id: 'dfan01' })
  for (const s of ['low', 'medium', 'high']) assert.ok(has(s), s)
  click('high')
  await wait(700)
  assert.equal(lastCall().params.option, 'high')
  assert.ok(has('done'))
})

test('the history screen: HISTORY once, the bars, min, max and the span', async () => {
  await open('page/home/index.page.js')
  leave()
  await open('page/history/index.page.js', { id: 'dtemp1' })
  await wait(20)
  assert.equal(z().requests.filter((r) => r.method === 'HISTORY').length, 1)
  assert.ok(has('last 6 h'))
  assert.ok(has('min '))
  const bars = live().filter((w) => w.type === 'FILL_RECT' && w.props.w < 20 && w.props.h > 0)
  assert.ok(bars.length >= 20, 'bars: ' + bars.length)
})

test('the card: tiles, the demo pill, a tile tap opens the action screen; 3 taps with a confirm send the call', async () => {
  await open('page/home/index.page.js')
  leave()
  newSession()
  const c = await card()
  assert.ok(has('More'))
  assert.ok(has('Demo'))
  assert.ok(has('Alarm armed_away'), 'the card title from the cache')
  const tile = live().find((w) => w.type === 'TEXT' && w.props.text === 'Goodnight')
  assert.ok(tile, 'the tile of the demo card')
  click('Goodnight')
  leave()
  const r = z().routes[z().routes.length - 1]
  assert.deepEqual(r, ['push', { url: 'page/action/index.page', params: JSON.stringify({ id: 'dnight' }) }], JSON.stringify(z().logs))
  const page = await open('page/action/index.page.js', { id: 'dnight' })
  assert.ok(has('Tap 2x more'))
  await wait(650)
  key('SELECT')
  assert.ok(has('Tap 1x more'))
  await wait(650)
  key('SELECT')
  await wait(700)
  assert.equal(lastCall().params.confirmed, true)
  assert.ok(has('done'))
  assert.ok(c && page)
})

test('the card: SELECT opens the home screen while the card has the focus, the other keys keep the system action (UC38)', async () => {
  await open('page/home/index.page.js')
  leave()
  newSession()
  z().keys = null
  const c = await card()
  c.onResume()
  assert.equal(typeof z().keys, 'function', 'the card registers a key callback when it has the focus')
  assert.equal(key('UP'), false)
  assert.equal(key('DOWN'), false)
  assert.equal(key('BACK'), false)
  assert.equal(key('SELECT', 'long'), false)
  const before = z().routes.length
  assert.equal(key('SELECT'), true)
  assert.deepEqual(z().routes.slice(before), [['push', { url: 'page/home/index.page' }]])
  c.onPause()
  assert.equal(key('SELECT'), false, 'no action after the focus leaves the card')
  assert.equal(z().routes.length, before + 1)
})

test('the card: SELECT with card.select does the tap of that item; an id not in the cache opens home (UC39)', async () => {
  await open('page/home/index.page.js')
  leave()
  newSession()
  const raw = JSON.parse(z().storage.get('ha-menu.cache'))
  raw.menu.card.select = 'dnight'
  z().storage.set('ha-menu.cache', JSON.stringify(raw))
  const c = await card()
  c.onResume()
  let before = z().routes.length
  assert.equal(key('SELECT'), true)
  assert.deepEqual(z().routes.slice(before), [['push', { url: 'page/action/index.page', params: JSON.stringify({ id: 'dnight' }) }]])
  raw.menu.card.select = 'gone00'
  z().storage.set('ha-menu.cache', JSON.stringify(raw))
  c.onResume()
  before = z().routes.length
  assert.equal(key('SELECT'), true)
  assert.deepEqual(z().routes.slice(before), [['push', { url: 'page/home/index.page' }]])
})

test('the card does not take the keys of the page that it opened (UC38)', async () => {
  await open('page/home/index.page.js')
  leave()
  newSession()
  const c = await card()
  c.onResume()
  key('SELECT')
  const home = await open('page/home/index.page.js')
  c.onPause()
  c.onDestroy()
  assert.equal(typeof z().keys, 'function', 'the page keeps its key callback')
  assert.equal(key('UP'), true, 'UP still reaches the home page')
  assert.ok(home)
})

test('the card texts come from the table of getLanguage() when getText gives nothing', async () => {
  await open('page/home/index.page.js')
  leave()
  world({ texts: {}, language: 32 })
  // the cache of the earlier world is gone: the empty card
  await card()
  assert.ok(has('Zatiaľ bez údajov'))
})

test('the card shows "Restart the watch" for a cache of another build', async () => {
  await open('page/home/index.page.js')
  const raw = JSON.parse(z().storage.get('ha-menu.cache'))
  raw.build = 1
  z().storage.set('ha-menu.cache', JSON.stringify(raw))
  leave()
  await card()
  assert.ok(has('Restart the watch'))
})

test('haptics and screen-on options: a buzz on the result, the screen stays on', async () => {
  world({ settings: { demo: '1', haptics: '1', screenOn: '1' } })
  await open('page/home/index.page.js')
  assert.deepEqual(z().awake.slice(0, 2), [['bright', 300000], ['wrist', 300000]])
  leave()
  await open('page/group/index.page.js', { id: 'dkitch' })
  click('Ceiling')
  await wait(700)
  assert.equal(lastCall().params.on, true)
  assert.deepEqual(z().buzz, [1])
})

test('with the options off: no buzz, no screen-on call', async () => {
  await open('page/group/index.page.js', { id: 'dkitch' })
  await wait(20)
  click('Ceiling')
  await wait(700)
  assert.deepEqual(z().buzz, [])
  assert.deepEqual(z().awake, [])
})

test('no Bluetooth: the phone strip and no request', async () => {
  world({ connected: false })
  await open('page/home/index.page.js')
  assert.equal(z().requests.length, 0)
  assert.ok(has('Phone unreachable'))
  assert.ok(!has('The menu is empty'))
  assert.ok(has('HA Menu'), 'the app name as the title')
})

test('first start with no cache and HA unreachable: the strip, not "The menu is empty"', async () => {
  const { TEST_TOKEN } = await import('./fixtures/answers.mjs')
  world({ settings: { haUrl: 'http://192.0.2.1:8123', token: TEST_TOKEN } })
  await open('page/home/index.page.js')
  await wait(50)
  assert.equal(z().requests[0].method, 'MENU')
  assert.ok(has('HA unreachable'), JSON.stringify(texts()))
  assert.ok(!has('The menu is empty'))
})

test('the card opens the app on an item that is not drawn: the ring goes to the first row', async () => {
  await open('page/home/index.page.js')
  leave()
  const raw = JSON.parse(z().storage.get('ha-menu.cache'))
  const win = raw.menu.items.find((i) => i.id === 'dkitch').items.find((i) => i.id === 'dwin01')
  for (const k of Object.keys(win)) if (!['id', 'type', 'name', 'arev'].includes(k)) delete win[k]
  Object.assign(win, { visible: false, icon: 'window-shutter' })
  z().storage.set('ha-menu.cache', JSON.stringify(raw))
  newSession()
  // no Bluetooth: the cached screen stays (no answer draws the window again)
  z().connected = false
  await open('page/group/index.page.js', { id: 'dkitch', focus: 'dwin01' })
  assert.ok(!has('Close the window'))
  const ring = live().find((w) => w.type === 'STROKE_RECT' && w.props.color === 0xff9933)
  assert.ok(ring, 'a ring')
  assert.equal(ring.props.y, 8, 'the ring is on the first row')
})

test('the card action screen: no Bluetooth gives "Phone unreachable" and Retry; Retry sends the same request_id', async () => {
  await open('page/home/index.page.js')
  leave()
  await open('page/action/index.page.js', { id: 'ddoor1' })
  assert.ok(has('Tap 2x more'), 'Front door has a confirm')
  z().connected = false
  await wait(650)
  key('SELECT')
  await wait(650)
  key('SELECT')
  await wait(20)
  assert.ok(has('Phone unreachable'))
  assert.equal(calls().length, 0)
  z().connected = true
  click('Retry')
  await wait(700)
  assert.equal(calls().length, 1)
  assert.equal(lastCall().params.id, 'ddoor1')
  assert.equal(lastCall().params.on, true)
  assert.equal(lastCall().params.confirmed, true)
  assert.ok(has('done'))
})

test('the card action screen: a 428 shows its confirm text, else "<name>?"', async () => {
  for (const [text, want] of [['Lock it?', 'Lock it?'], [undefined, 'Ceiling?']]) {
    await open('page/home/index.page.js')
    leave()
    // HA asks for a confirm that the cache does not show (DESIGN.md 8.7).
    const real = z().handler
    z().handler = {
      handle: (d) => {
        if (d.method === 'CALL' && d.params.confirmed !== true) {
          return Promise.reject(Object.assign({ code: 'CONFIRM', status: 428, demo: true }, text ? { confirm: text } : {}))
        }
        return real.handle(d)
      }
    }
    await open('page/action/index.page.js', { id: 'dceil1' })
    assert.ok(has('Tap 1x more'), 'Ceiling has no confirm')
    await wait(650)
    key('SELECT')
    await wait(20)
    assert.ok(has('Tap 1x more'), 'one more tap after the 428')
    assert.ok(has(want), want + ' in ' + JSON.stringify(texts()))
    await wait(650)
    key('SELECT')
    await wait(700)
    assert.equal(lastCall().params.confirmed, true)
    z().handler = real
    leave()
  }
})

test('a PIN tile of the card opens the PIN pad', async () => {
  await open('page/home/index.page.js')
  // the alarm is not a tile of the demo card: put it on the card
  const raw = JSON.parse(z().storage.get('ha-menu.cache'))
  raw.menu.card.tiles = ['dalarm']
  z().storage.set('ha-menu.cache', JSON.stringify(raw))
  leave()
  await card()
  click('Disarm alarm')
  assert.deepEqual(z().routes[z().routes.length - 1], ['push', { url: 'page/pin/index.page', params: JSON.stringify({ id: 'dalarm', key: 'dalarm', confirmed: false }) }])
})

test('app.json lists each page file, and each page file is listed (DESIGN.md 8.11)', async () => {
  const { readFileSync, existsSync, readdirSync } = await import('node:fs')
  const { join, dirname } = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const app = join(dirname(fileURLToPath(import.meta.url)), '..', 'app')
  const json = JSON.parse(readFileSync(join(app, 'app.json'), 'utf8'))
  const listed = json.targets['default.r'].module.page.pages
  for (const p of listed) assert.ok(existsSync(join(app, p + '.js')), p)
  const dirs = readdirSync(join(app, 'page')).filter((d) => existsSync(join(app, 'page', d, 'index.page.js')))
  assert.deepEqual(dirs.map((d) => 'page/' + d + '/index.page').sort(), listed.slice().sort())
  for (const p of ['setup', 'cover', 'level', 'select', 'pin', 'history']) assert.ok(listed.includes('page/' + p + '/index.page'), p)
})

test('the ring stays on its item when a row above it is hidden (a record with visible: false)', async () => {
  const page = await open('page/home/index.page.js')
  for (let i = 0; i < 4; i++) key('DOWN') // Garage, Front door, Goodnight, Outside
  const st = globalThis.__globalData
  st.menu = Object.assign({}, st.menu, {
    items: st.menu.items.map((it) => (it.id === 'dnight' ? { id: it.id, type: it.type, name: it.name, arev: it.arev, visible: false, icon: 'bed' } : it))
  })
  page.redraw()
  assert.ok(!has('Goodnight'))
  key('SELECT')
  assert.deepEqual(z().routes[z().routes.length - 1], ['push', { url: 'page/history/index.page', params: JSON.stringify({ id: 'dtemp1' }) }])
})
