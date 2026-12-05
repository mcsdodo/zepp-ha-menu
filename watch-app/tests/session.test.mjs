// shared/session.js: the screen-on option (DESIGN.md 8.8), a CALL answer
// that wins over an older MENU answer (8.4), and the one-time reads of a
// page with no reader (reloadMenu, reloadStates). Fake clock, no @zos.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  createKeepAwake,
  bootSession,
  menuWithNewer,
  reloadMenu,
  reloadStates,
  KEEP_AWAKE_EVERY_MS
} from '../app/shared/session.js'
import { findItem } from '../app/shared/list-model.js'
import { METHODS } from '../app/shared/messages.js'
import { deferred, flush } from './fake_clock.mjs'
import * as fx from './fixtures/answers.mjs'

const CTX = { src: 10551552, wid: '9f03a1c2', app: '1.0.0', build: 2 }
const PH = { demo: false, haptics: false, screen_on: false, reset: '' }

test('screen-on: poke(true) at build, poke() after a key at most once each 60 s, sync() only when the option becomes true', () => {
  const o = { on: false, time: 0, applied: 0 }
  const a = createKeepAwake({ on: () => o.on, now: () => o.time, apply: () => o.applied++ })
  assert.equal(a.poke(true), false, 'the option is off: nothing')
  assert.equal(a.sync(), false)
  // the first answer turns the option on: one apply
  o.on = true
  assert.equal(a.sync(), true)
  assert.equal(o.applied, 1)
  // redraws with no key and no tap (the clock, the timed refresh) apply nothing more
  for (let i = 0; i < 100; i++) {
    o.time += 5000
    assert.equal(a.sync(), false)
  }
  assert.equal(o.applied, 1)
  // a key applies again, at most once each 60 s
  assert.equal(a.poke(), true)
  assert.equal(a.poke(), false)
  o.time += KEEP_AWAKE_EVERY_MS
  assert.equal(a.poke(), true)
  assert.equal(o.applied, 3)
  // off, then on again: one apply
  o.on = false
  assert.equal(a.sync(), false)
  o.on = true
  assert.equal(a.sync(), true)
  assert.equal(o.applied, 4)
})

test('screen-on: on at build, then redraws apply nothing', () => {
  const o = { time: 0, applied: 0 }
  const a = createKeepAwake({ on: () => true, now: () => o.time, apply: () => o.applied++ })
  assert.equal(a.poke(true), true)
  o.time += 120000
  assert.equal(a.sync(), false)
  assert.equal(o.applied, 1)
})

test('menuWithNewer: the record of an id with a newer CALL answer stays; a cleared session keeps nothing', () => {
  const st = bootSession({}, { menu: Object.assign(fx.menu(), { phone: PH }), at: 1 })
  st.menu.items[0] = Object.assign({}, st.menu.items[0], { raw: 'open', color: 'bad' })
  st.clock.mark('k3f9aa', 500)
  const data = Object.assign(fx.menu(), { phone: PH })
  data.items[0].arev = 'eeeeeeee'
  const out = menuWithNewer(st, data, 400)
  assert.equal(findItem(out, 'k3f9aa').raw, 'open')
  assert.equal(findItem(out, 'k3f9aa').arev, 'eeeeeeee')
  assert.equal(findItem(menuWithNewer(st, data, 600), 'k3f9aa').raw, 'closed', 'the CALL answer is older than the MENU request')
  st.clock.clear()
  st.menu = null
  assert.equal(findItem(menuWithNewer(st, data, 400), 'k3f9aa').raw, 'closed')
})

test('reloadMenu: a CALL answer that came while the MENU waited wins', async () => {
  const st = bootSession({}, { menu: Object.assign(fx.menu(), { phone: PH }), at: 1 })
  let time = 1000
  const d = deferred()
  const p = reloadMenu(st, () => d.promise, CTX, null, () => time)
  time = 1100
  st.menu.items[0] = Object.assign({}, st.menu.items[0], { raw: 'open' })
  st.clock.mark('k3f9aa', time)
  d.resolve(Object.assign(fx.menu(), { phone: PH }))
  assert.equal(await p, true)
  assert.equal(findItem(st.menu, 'k3f9aa').raw, 'open')
  assert.equal(st.link.menuLoaded, true)
})

test('reloadStates: STATES with the rev; with no MENU of this app session it reads MENU', async () => {
  const st = bootSession({}, { menu: Object.assign(fx.menu(), { phone: PH }), at: 1 })
  const reqs = []
  const request = (method, params) => {
    const d = deferred()
    reqs.push({ method, params, d })
    return d.promise
  }
  const p1 = reloadStates(st, request, CTX, null, () => 2000)
  assert.equal(reqs[0].method, METHODS.MENU, 'a cached menu: MENU first')
  reqs[0].d.resolve(Object.assign(fx.menu(), { phone: PH }))
  assert.equal(await p1, true)
  const p2 = reloadStates(st, request, CTX, null, () => 3000)
  assert.equal(reqs[1].method, METHODS.STATES)
  assert.deepEqual(reqs[1].params, { rev: '3f9c0a1b77e2', ctx: CTX })
  reqs[1].d.resolve(Object.assign(fx.states(), { phone: PH, records: { k3f9aa: { raw: 'opening', state: '', color: 'bad', mark: '', icon: 'garage-open' } } }))
  assert.equal(await p2, true)
  assert.equal(findItem(st.menu, 'k3f9aa').raw, 'opening')
  assert.equal(st.link.at, 3000)
  // a demo switch in the answer: MENU
  const p3 = reloadStates(st, request, CTX, { write() {}, clear() {} }, () => 4000)
  reqs[2].d.resolve(Object.assign(fx.states(), { phone: Object.assign({}, PH, { demo: true }) }))
  await flush()
  assert.equal(reqs[3].method, METHODS.MENU)
  reqs[3].d.resolve(Object.assign(fx.menu(), { phone: Object.assign({}, PH, { demo: true }) }))
  assert.equal(await p3, true)
})
