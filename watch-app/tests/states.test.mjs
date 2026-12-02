import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { parseMenu } from '../app/shared/menu.js'
import { buildStateTemplate, parseStateResult, decorateStates, stateSources } from '../app/shared/states.js'
import { createRequestHandler } from '../app/shared/side-handler.js'
import { startMockHa, FIXTURE_MENU } from './mock_ha.mjs'
import { makeZeppFetch } from './zepp_fetch.mjs'
import { MDI_GLYPHS as G } from '../app/shared/mdi-glyphs.js'

const fixtureText = readFileSync(FIXTURE_MENU, 'utf8')
const menu = parseMenu(fixtureText)
const PATHS = ['0', '1', '4/0', '4/1', '4/2', '4/3', '4/4']

// What HA answered for the fixture template: the output of the Jinja2
// ImmutableSandboxedEnvironment (jinja2 3.1.6) with stub states, copied from
// ~/.cache/ha-app/m2/render_local.py. tojson escapes non-ASCII.
const HA_ANSWER =
  '{"0": "\\ud83d\\udd12 zatvoren\\u00e1", "1": "\\ud83d\\udd12 zamknut\\u00e9", "4/0": "on", "4/1": "off", "4/2": "on", "4/3": "off", "4/4": "off"}'

test('template: one entry for each template item and each toggle, in menu order', () => {
  const { template, paths } = buildStateTemplate(menu)
  assert.deepEqual(paths, PATHS)
  assert.ok(template.startsWith('{% set hm_ns = namespace(d={}) %}'))
  assert.ok(template.endsWith('{{ hm_ns.d | tojson }}'))
  assert.ok(!template.includes('\n'), 'one line: no text outside the tags')
  for (const p of PATHS) assert.ok(template.includes('**{"' + p + '": '), 'key ' + p)
  // The content of each template item goes in as it is, in a set block.
  assert.ok(template.includes('{% set hm_v %}' + menu.items[0].raw.content + '{% endset %}'))
  assert.ok(template.includes('{% set hm_v %}' + menu.items[1].raw.content + '{% endset %}'))
  assert.ok(template.includes('**{"4/0": states("light.plug_3")}'))
  assert.ok(template.includes('**{"4/4": states("light.kids_room_wall_right")}'))
  assert.ok(!template.includes('.update('), 'no dict.update in the HA sandbox')
})

test('template: items without a state are skipped; bad entity ids are skipped', () => {
  const m = parseMenu({
    title: 't',
    items: [
      { name: 'a', type: 'tap', tap_action: { service: 'x.y' } },
      { name: 'b', type: 'toggle', entity: 'light.ok_1' },
      { name: 'c', type: 'toggle', entity: 'light.x") }}{{ 1' },
      { name: 'd', type: 'toggle' },
      { name: 'e', type: 'template' },
      { name: 'f', type: 'numeric', entity: 'input_number.x' }
    ]
  })
  assert.deepEqual(stateSources(m).map((s) => s.path), ['1'])
  assert.deepEqual(buildStateTemplate(parseMenu({ title: 't', items: [] })), { template: null, paths: [], iconPaths: [] })
})

test('parse the template result: string or object; errors are BAD_BODY', () => {
  const r = parseStateResult(HA_ANSWER)
  assert.deepEqual(Object.keys(r), PATHS)
  assert.equal(r['0'], '\u{1F512} zatvorená')
  assert.deepEqual(parseStateResult({ 0: 'x' }), { 0: 'x' })
  assert.throws(() => parseStateResult('oops'), { code: 'BAD_BODY' })
  assert.throws(() => parseStateResult('[1]'), { code: 'BAD_BODY' })
  assert.throws(() => parseStateResult(''), { code: 'BAD_BODY' })
})

test('decorate: emoji to lead and color for templates, on for toggles', () => {
  const states = decorateStates(menu, parseStateResult(HA_ANSWER))
  assert.deepEqual(states['0'], { state: 'zatvorená', color: 'ok', lead: 'lock' })
  assert.deepEqual(states['1'], { state: 'zamknuté', color: 'ok', lead: 'lock' })
  assert.deepEqual(states['4/0'], { state: 'on', on: true })
  assert.deepEqual(states['4/1'], { state: 'off', on: false })
  assert.equal(Object.keys(states).length, 7)
  const partial = decorateStates(menu, { 0: '\u{1F513} otvorená', '4/1': 'unavailable' })
  assert.deepEqual(partial, {
    0: { state: 'otvorená', color: 'bad', lead: 'lock-open' },
    '4/1': { state: 'unavailable', on: false }
  })
})

// Side handler against the local mock. The mock never calls the live HA.
let mock
let renders = []
let answer = HA_ANSWER
const zeppFetch = makeZeppFetch()

before(async () => {
  mock = await startMockHa({
    template: (body) => {
      renders.push(body.template)
      return answer
    }
  })
})
after(async () => {
  await mock.close()
})
beforeEach(() => {
  mock.calls.length = 0
  mock.clearOverrides()
  renders = []
  answer = HA_ANSWER
})

function handlerWith(extra = {}) {
  const store = { haUrl: mock.url, token: mock.token, ...extra }
  return createRequestHandler({ getItem: (k) => store[k], fetch: zeppFetch })
}

test('MENU: one GET of the menu and one POST /api/template, the items carry the states', async () => {
  const answerMenu = await handlerWith().handle({ method: 'MENU' })
  assert.deepEqual(
    mock.calls.map((c) => c.method + ' ' + c.path),
    ['GET /local/garmin/menu.json', 'POST /api/template']
  )
  assert.equal(mock.calls[1].authorization, 'Bearer ' + mock.token)
  assert.equal(mock.calls[1].contentType, 'application/json')
  assert.equal(renders.length, 1)
  assert.equal(renders[0], buildStateTemplate(menu).template)
  assert.equal(answerMenu.error, undefined)
  assert.deepEqual(answerMenu.items[0], {
    path: '0', name: 'Garáž', type: 'template', icon: 'garage', glyph: G.garage, action: true, state: 'zatvorená', color: 'ok', lead: 'lock'
  })
  assert.deepEqual(answerMenu.items[2], {
    path: '2', name: 'Front door', type: 'tap', icon: 'door', glyph: G.door, action: true, confirm: 'Open the front door?'
  })
  assert.deepEqual(answerMenu.items[4].items[2], {
    path: '4/2', name: 'left wall', type: 'toggle', icon: 'lightbulb', glyph: G.lightbulb, action: true, state: 'on', on: true
  })
  assert.deepEqual(JSON.parse(JSON.stringify(answerMenu)), answerMenu)
  assert.ok(!mock.calls.some((c) => c.path.startsWith('/api/services/')), 'no service call')
})

test('STATES: states only, with one POST /api/template (menu copy kept)', async () => {
  const h = handlerWith()
  await h.handle({ method: 'MENU' })
  mock.calls.length = 0
  answer = HA_ANSWER.replace('"4/1": "off"', '"4/1": "on"')
  const res = await h.handle({ method: 'STATES', params: { rev: menu.rev } })
  assert.deepEqual(mock.calls.map((c) => c.method + ' ' + c.path), ['POST /api/template'])
  assert.deepEqual(Object.keys(res), ['states'])
  assert.deepEqual(Object.keys(res.states), PATHS)
  assert.deepEqual(res.states['4/1'], { state: 'on', on: true })
})

test('STATES after a restart of the Side Service: gets the menu first', async () => {
  const res = await handlerWith().handle({ method: 'STATES', params: { rev: menu.rev } })
  assert.deepEqual(
    mock.calls.map((c) => c.method + ' ' + c.path),
    ['GET /local/garmin/menu.json', 'POST /api/template']
  )
  assert.equal(Object.keys(res.states).length, 7)
})

test('MENU with a failed template: the rows come, with the error and no states', async () => {
  const noToken = await handlerWith({ token: '' }).handle({ method: 'MENU' })
  assert.deepEqual(noToken.error, { code: 'AUTH', message: 'AUTH', status: 401 })
  assert.equal(noToken.items.length, 5)
  assert.equal(noToken.items[0].state, undefined)

  mock.override('/api/template', { status: 400, body: '{"message":"Error rendering template"}' })
  const bad = await handlerWith().handle({ method: 'MENU' })
  assert.deepEqual(bad.error, { code: 'HTTP', message: 'HTTP', status: 400 })

  mock.clearOverrides()
  answer = 'not json'
  const garbage = await handlerWith().handle({ method: 'MENU' })
  assert.equal(garbage.error.code, 'BAD_BODY')
})

test('STATES with a failed template rejects', async () => {
  mock.override('/api/template', { status: 500, body: 'x' })
  await assert.rejects(handlerWith().handle({ method: 'STATES', params: { rev: menu.rev } }), { code: 'HTTP', status: 500 })
})

test('template: the HA icon attribute of each item with an entity, under "<path>#icon"', () => {
  const { template, iconPaths } = buildStateTemplate(menu)
  assert.deepEqual(iconPaths, ['0', '1', '2', '4/0', '4/1', '4/2', '4/3', '4/4'])
  assert.ok(template.includes('**{"0#icon": state_attr("cover.garage_door", "icon")}'))
  assert.ok(template.includes('**{"2#icon": state_attr("camera.front_gate", "icon")}'))
  assert.ok(!template.includes('"4#icon"'), 'a group has no icon source')
  const one = buildStateTemplate(menu, ['2'])
  assert.deepEqual([one.paths, one.iconPaths], [[], ['2']], 'a tap item with an entity: only its icon')
})

test('decorateStates: an MDI icon of the font replaces the icon of the rules; others are ignored', () => {
  const result = parseStateResult(HA_ANSWER)
  result['0#icon'] = 'mdi:garage-open'
  result['1#icon'] = 'mdi:no-such-icon'
  result['2#icon'] = 'mdi:door-open'
  result['4/0#icon'] = null
  const st = decorateStates(menu, result)
  assert.deepEqual(st['0'], { state: 'zatvorená', color: 'ok', lead: 'lock', icon: 'garage-open', glyph: G['garage-open'] })
  assert.equal(st['1'].icon, undefined)
  assert.deepEqual(st['2'], { icon: 'door-open', glyph: G['door-open'] }, 'a tap item gets a record with the icon only')
  assert.deepEqual(st['4/0'], { state: 'on', on: true })
})
