// CALL by path (SPEC.md, "Messages"), against tests/mock_ha.mjs only.
// Never against the live HA: the menu opens the front door, unlocks the car
// and moves the garage.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import { createRequestHandler } from '../app/shared/side-handler.js'
import { serviceOf, confirmOf } from '../app/shared/actions.js'
import { parseMenu, menuRev } from '../app/shared/menu.js'
import { readFileSync } from 'node:fs'
import { toPlainError } from '../app/shared/errors.js'
import { errorText } from '../app/shared/texts.js'
import { startMockHa, FIXTURE_MENU } from './mock_ha.mjs'
import { makeZeppFetch } from './zepp_fetch.mjs'
import { TOGGLE_POLL_MS, TOGGLE_SETTLE_MS } from '../app/shared/messages.js'

let mock
// The fake HA state: the template value of each path.
let values
let serviceAnswer
const zeppFetch = makeZeppFetch()
const DEAD = 'http://127.0.0.1:9'
// The revision of the menu that the mock serves (the MENU answer has it).
const REV = parseMenu(readFileSync(FIXTURE_MENU, 'utf8')).rev

// The paths that the template asks for: '**{"<path>": ...'.
function pathsOf(template) {
  return [...template.matchAll(/\*\*\{"([^"]+)":/g)].map((m) => m[1])
}

before(async () => {
  mock = await startMockHa({
    template: (body) => {
      const out = {}
      for (const p of pathsOf(body.template)) if (p in values) out[p] = values[p]
      return JSON.stringify(out)
    },
    service: (domain, service, data) => serviceAnswer(domain, service, data)
  })
})
after(async () => {
  await mock.close()
})
beforeEach(() => {
  mock.calls.length = 0
  mock.clearOverrides()
  values = { 0: '🔒 zatvorená', 1: '🔓 odomknuté', '4/0': 'off', '4/1': 'on', '4/2': 'off', '4/3': 'off', '4/4': 'off' }
  // light.toggle flips the light of 4/0 (the only one the tests switch)
  serviceAnswer = (domain, service, data) => {
    if (domain === 'light' && service === 'toggle' && data.entity_id === 'light.plug_3') {
      values['4/0'] = values['4/0'] === 'on' ? 'off' : 'on'
      return [{ entity_id: 'light.plug_3', state: values['4/0'] }]
    }
    return []
  }
})

function handlerWith(extra = {}) {
  const settings = { haUrl: mock.url, token: mock.token, ...extra }
  return createRequestHandler({ getItem: (k) => settings[k], fetch: zeppFetch })
}

function serviceCalls() {
  return mock.calls.filter((c) => c.path.startsWith('/api/services/'))
}

test('serviceOf: tap_action service and data; toggle: <domain>.toggle with entity_id', () => {
  const menu = parseMenu(JSON.stringify(mockMenu()))
  assert.deepEqual(serviceOf(menu.items[0]), { domain: 'cover', service: 'stop_cover', data: { entity_id: 'cover.garage_door' } })
  assert.deepEqual(serviceOf(menu.items[2]), { domain: 'dahua', service: 'open_front_door', data: { door_id: 1 } })
  assert.deepEqual(serviceOf(menu.items[3]), { domain: 'script', service: 'tv_mode', data: { mode: 'Off' } })
  assert.deepEqual(serviceOf(menu.items[4].items[0]), { domain: 'light', service: 'toggle', data: { entity_id: 'light.plug_3' } })
  assert.equal(serviceOf(menu.items[4]), null, 'a group has no service')
  assert.equal(confirmOf(menu.items[2]), 'Open the front door?')
  assert.equal(confirmOf(menu.items[3]), null)
})

test('serviceOf: bad service ids and bad items give null', () => {
  const node = (type, raw) => ({ type, raw })
  assert.equal(serviceOf(node('tap', { tap_action: { service: '../states' } })), null)
  assert.equal(serviceOf(node('tap', { tap_action: { service: 'script.x?y=1' } })), null)
  assert.equal(serviceOf(node('tap', { tap_action: { service: 'Script.X' } })), null)
  assert.equal(serviceOf(node('tap', { tap_action: 'script.x' })), null)
  assert.equal(serviceOf(node('tap', {})), null)
  assert.equal(serviceOf(node('template', { content: 'x' })), null)
  assert.equal(serviceOf(node('toggle', { entity: 'light' })), null)
  assert.equal(serviceOf(node('toggle', { entity: 'light.a/b' })), null)
  assert.equal(serviceOf(node('other', { tap_action: { service: 'script.x' } })), null)
  assert.equal(serviceOf(null), null)
  assert.deepEqual(serviceOf(node('tap', { tap_action: { action: 'script.x' } })), { domain: 'script', service: 'x', data: {} })
  assert.deepEqual(serviceOf(node('tap', { tap_action: { service: 'script.x', data: [1] } })).data, {})
})

test('CALL tap: one POST /api/services/<domain>/<service> with the data of menu.json, ok with no state', async () => {
  const h = handlerWith()
  const ans = await h.handle({ method: 'CALL', params: { rev: REV, path: '3' } })
  assert.deepEqual(ans, { ok: true, item: null })
  const svc = serviceCalls()
  assert.equal(svc.length, 1)
  assert.equal(svc[0].method, 'POST')
  assert.equal(svc[0].path, '/api/services/script/tv_mode')
  assert.equal(svc[0].authorization, 'Bearer ' + mock.token)
  assert.equal(svc[0].contentType, 'application/json')
  assert.deepEqual(JSON.parse(svc[0].body), { mode: 'Off' })
  assert.ok(!mock.calls.some((c) => c.path === '/api/template'), 'TV has no state: no template read')
})

test('CALL door: script.open_front_door with door_id 1 (the watch does the confirm)', async () => {
  await handlerWith().handle({ method: 'CALL', params: { rev: REV, path: '2' } })
  const svc = serviceCalls()
  assert.equal(svc.length, 1)
  assert.equal(svc[0].path, '/api/services/dahua/open_front_door')
  assert.deepEqual(JSON.parse(svc[0].body), { door_id: 1 })
})

test('CALL template item: the service, then the state of this item only, read again', async () => {
  const ans = await handlerWith().handle({ method: 'CALL', params: { rev: REV, path: '0' } })
  assert.deepEqual(
    mock.calls.map((c) => c.method + ' ' + c.path),
    ['GET /local/garmin/menu.json', 'POST /api/services/cover/stop_cover', 'POST /api/template']
  )
  const tpl = JSON.parse(mock.calls[2].body).template
  assert.deepEqual(pathsOf(tpl), ['0', '0#icon'], 'the read asks for this item only (its state and its HA icon)')
  assert.deepEqual(ans, { ok: true, item: { state: 'zatvorená', color: 'ok', lead: 'lock' } })
})

test('CALL toggle: light.toggle with entity_id, then the new state', async () => {
  const ans = await handlerWith().handle({ method: 'CALL', params: { rev: REV, path: '4/0' } })
  const svc = serviceCalls()
  assert.equal(svc[0].path, '/api/services/light/toggle')
  assert.deepEqual(JSON.parse(svc[0].body), { entity_id: 'light.plug_3' })
  assert.deepEqual(ans, { ok: true, item: { state: 'on', on: true } })
})

// Found on the watch 2026-12-02: HA answers the service POST before the light
// reports its new state, so the first read had the old state ("nezmenené").
test('CALL toggle with on: the light reports late; reads again until the state changes', async () => {
  serviceAnswer = (domain, service, data) => {
    setTimeout(() => {
      values['4/0'] = 'on'
    }, 700)
    return []
  }
  const ans = await handlerWith().handle({ method: 'CALL', params: { rev: REV, path: '4/0', on: false } })
  assert.deepEqual(ans, { ok: true, item: { state: 'on', on: true } })
  const reads = mock.calls.filter((c) => c.path === '/api/template').length
  assert.ok(reads >= 2 && reads <= 4, 'reads: ' + reads)
})

test('CALL toggle with on: the state does not change; reads for at most 3 s, then the old state', async () => {
  assert.equal(TOGGLE_POLL_MS, 500)
  assert.equal(TOGGLE_SETTLE_MS, 3000)
  serviceAnswer = () => []
  const t0 = Date.now()
  const ans = await handlerWith().handle({ method: 'CALL', params: { rev: REV, path: '4/0', on: false } })
  const ms = Date.now() - t0
  assert.deepEqual(ans, { ok: true, item: { state: 'off', on: false } })
  assert.ok(ms >= TOGGLE_SETTLE_MS - TOGGLE_POLL_MS && ms < TOGGLE_SETTLE_MS + 1000, 'took ' + ms + ' ms')
  assert.equal(serviceCalls().length, 1, 'one service call only')
})

test('CALL toggle with no on, or a template item: one read, as before', async () => {
  serviceAnswer = () => []
  await handlerWith().handle({ method: 'CALL', params: { rev: REV, path: '4/0' } })
  assert.equal(mock.calls.filter((c) => c.path === '/api/template').length, 1)
  mock.calls.length = 0
  await handlerWith().handle({ method: 'CALL', params: { rev: REV, path: '0', on: false } })
  assert.equal(mock.calls.filter((c) => c.path === '/api/template').length, 1, 'on counts for a toggle only')
})

test('CALL reads only params.path: a service name or data from the watch is ignored', async () => {
  const ans = await handlerWith().handle({
    method: 'CALL',
    params: { rev: REV, path: '3', service: 'lock.unlock', domain: 'lock', data: { entity_id: 'lock.car_lock' } },
    service: 'lock.unlock'
  })
  assert.equal(ans.ok, true)
  const svc = serviceCalls()
  assert.equal(svc.length, 1)
  assert.equal(svc[0].path, '/api/services/script/tv_mode')
  assert.deepEqual(JSON.parse(svc[0].body), { mode: 'Off' })
})

test('CALL with a bad path or an item with no action: BAD_ITEM and no service call', async () => {
  const h = handlerWith()
  for (const params of [{ path: '4' }, { path: '9' }, { path: '4/9' }, { path: '' }, { path: 3 }, {}].map((p) => ({ rev: REV, ...p }))) {
    await assert.rejects(h.handle({ method: 'CALL', params }), (err) => {
      assert.equal(toPlainError(err).code, 'BAD_ITEM')
      assert.equal(errorText(toPlainError(err)), 'Chybná položka')
      return true
    })
  }
  assert.equal(serviceCalls().length, 0)
})

test('CALL uses the menu copy of the Side Service: no second GET of the menu', async () => {
  const h = handlerWith()
  await h.handle({ method: 'MENU' })
  mock.calls.length = 0
  await h.handle({ method: 'CALL', params: { rev: REV, path: '3' } })
  assert.deepEqual(mock.calls.map((c) => c.method + ' ' + c.path), ['POST /api/services/script/tv_mode'])
})

test('CALL: HTTP 500 of the service rejects with HTTP and the status; no state read', async () => {
  mock.override('/api/services/script/tv_mode', { status: 500, body: 'x', type: 'text/plain' })
  await assert.rejects(handlerWith().handle({ method: 'CALL', params: { rev: REV, path: '3' } }), (err) => {
    const e = toPlainError(err)
    assert.deepEqual(e, { code: 'HTTP', message: 'HTTP', status: 500 })
    assert.equal(errorText(e), 'Chyba: HTTP 500')
    return true
  })
  assert.ok(!mock.calls.some((c) => c.path === '/api/template'))
})

test('CALL: HTTP 401 rejects with AUTH', async () => {
  await assert.rejects(handlerWith({ token: 'wrong' }).handle({ method: 'CALL', params: { rev: REV, path: '3' } }), { code: 'AUTH' })
})

test('CALL: a failed state read after a good call answers ok with no item', async () => {
  mock.override('/api/template', { status: 500, body: 'x', type: 'text/plain' })
  const ans = await handlerWith().handle({ method: 'CALL', params: { rev: REV, path: '4/0' } })
  assert.deepEqual(ans, { ok: true, item: null })
  assert.equal(serviceCalls().length, 1)
})

test('CALL: the service goes to one address only, never a second try', async () => {
  // First address dead, second is the mock. The menu comes from the second.
  const h = handlerWith({ haUrl: DEAD, haUrl2: mock.url })
  await h.handle({ method: 'MENU' })
  mock.calls.length = 0
  // The address that answered last (the second) gets the call.
  await h.handle({ method: 'CALL', params: { rev: REV, path: '3' } })
  assert.equal(serviceCalls().length, 1)

  // A new Side Service whose menu came from the first address (a fetch stub
  // answers the menu there): the call goes to that address only. It is dead
  // for the service, so the call fails and the second is not tried.
  mock.calls.length = 0
  const onlyFirst = createRequestHandler({
    getItem: (k) => ({ haUrl: DEAD, haUrl2: mock.url, token: mock.token })[k],
    fetch: async (opts) => {
      if (opts.url.endsWith('/local/garmin/menu.json')) {
        return { body: JSON.stringify(mockMenu()) }
      }
      return zeppFetch(opts)
    }
  })
  await assert.rejects(onlyFirst.handle({ method: 'CALL', params: { path: '3', rev: menuRev(mockMenu()) } }), { code: 'NETWORK' })
  assert.equal(serviceCalls().length, 0, 'no second try on the other address')
})

test('CALL after a Side Service restart: the menu GET finds the address, the service goes to the same one', async () => {
  // A new handler (no menu copy, no known address). The first address is
  // dead, so the menu comes from the second; the call must go there too.
  const h = handlerWith({ haUrl: DEAD, haUrl2: mock.url })
  const ans = await h.handle({ method: 'CALL', params: { rev: REV, path: '3' } })
  assert.equal(ans.ok, true)
  assert.deepEqual(serviceCalls().map((c) => c.path), ['/api/services/script/tv_mode'])
})

// The review repro (no live HA): the watch got menu A, then menu.json
// changed to B (the door first). A CALL of path 0 with the revision of A
// must not open the door.
function menuB() {
  const m = mockMenu()
  return { title: m.title, items: [m.items[2], m.items[3]] }
}

function staleCheck(err) {
  const e = toPlainError(err)
  assert.equal(e.code, 'STALE_MENU')
  assert.equal(errorText(e), 'Menu sa zmenilo')
  return true
}

test('MENU answer carries the menu revision; also when the template failed', async () => {
  const ans = await handlerWith().handle({ method: 'MENU' })
  assert.equal(ans.rev, REV)
  assert.match(REV, /^[0-9a-f]{8}-\d+$/)
  const noStates = await handlerWith({ token: '' }).handle({ method: 'MENU' })
  assert.equal(noStates.error.code, 'AUTH')
  assert.equal(noStates.rev, REV)
  assert.notEqual(menuRev(menuB()), REV)
})

test('CALL after the Test button loaded another menu.json: STALE_MENU, no service call', async () => {
  const h = handlerWith()
  const a = await h.handle({ method: 'MENU' })
  mock.override('/local/garmin/menu.json', { status: 200, body: JSON.stringify(menuB()) })
  await h.test()
  mock.calls.length = 0
  await assert.rejects(h.handle({ method: 'CALL', params: { path: '0', rev: a.rev } }), staleCheck)
  assert.equal(serviceCalls().length, 0, 'the door does not open')
  // STATES of menu A would put the states of B on the rows of A.
  await assert.rejects(h.handle({ method: 'STATES', params: { rev: a.rev } }), staleCheck)
  assert.equal(mock.calls.filter((c) => c.path === '/api/template').length, 0)
  // After a new MENU, the CALL of the new revision works.
  const b = await h.handle({ method: 'MENU' })
  assert.equal(b.rev, menuRev(menuB()))
  assert.equal(b.items[0].confirm, 'Open the front door?')
  await h.handle({ method: 'CALL', params: { path: '1', rev: b.rev } })
  assert.deepEqual(serviceCalls().map((c) => c.path), ['/api/services/script/tv_mode'])
})

test('CALL after a Side Service restart with a changed menu.json: STALE_MENU, no service call', async () => {
  mock.override('/local/garmin/menu.json', { status: 200, body: JSON.stringify(menuB()) })
  // A new handler (no menu copy). The watch still shows the cached menu A.
  await assert.rejects(handlerWith().handle({ method: 'CALL', params: { path: '0', rev: REV } }), staleCheck)
  await assert.rejects(handlerWith().handle({ method: 'STATES', params: { rev: REV } }), staleCheck)
  assert.equal(serviceCalls().length, 0)
})

test('CALL or STATES with no revision (a cache from before it): STALE_MENU, nothing sent to HA', async () => {
  const h = handlerWith()
  await h.handle({ method: 'MENU' })
  mock.calls.length = 0
  for (const params of [{ path: '3' }, { path: '3', rev: '' }, { path: '3', rev: 5 }, {}, undefined]) {
    await assert.rejects(h.handle({ method: 'CALL', params }), staleCheck)
  }
  await assert.rejects(h.handle({ method: 'STATES' }), staleCheck)
  assert.deepEqual(mock.calls, [], 'no request to HA')
})

function mockMenu() {
  return {
    title: 'Home',
    items: [
      {
        entity: 'cover.garage_door',
        name: 'Garáž',
        type: 'template',
        content: 'x',
        tap_action: { service: 'cover.stop_cover', data: { entity_id: 'cover.garage_door' } }
      },
      { name: 'Auto', type: 'template', content: 'y', tap_action: { service: 'script.car_lock_toggle', data: { lock_entity_id: 'lock.car_lock' } } },
      {
        name: 'Front door',
        type: 'tap',
        tap_action: { service: 'script.open_front_door', data: { door_id: 1 }, confirm: 'Open the front door?' }
      },
      { name: 'TV', type: 'tap', tap_action: { service: 'script.tv_mode', data: { mode: 'Off' } } },
      { name: 'g', type: 'group', items: [{ entity: 'light.plug_3', name: 'fairy lights', type: 'toggle' }] }
    ]
  }
}
