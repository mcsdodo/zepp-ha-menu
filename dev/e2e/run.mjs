// End-to-end harness of HA Menu on the LOCAL test HA only (127.0.0.1:$HA_MENU_PORT, default 8123).
// The real Side Service handler (watch-app/app/shared/side-handler.js) runs
// under node against the running ha_menu integration with a watch token.
// Run: node dev/e2e/run.mjs (or all.sh). Output goes to $HA_MENU_DEV/e2e-out.
// Not committed. Prints a pass/fail table; exit code = fail count.
import { readFileSync } from 'node:fs'
import { U, ADMIN, DEV, wait, adminWs, states, makeTable, sameKeys } from './lib.mjs'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const OUT_DIR = join(DEV, 'e2e-out')
mkdirSync(OUT_DIR, { recursive: true })

const R = fileURLToPath(new URL('../../watch-app', import.meta.url))
const { createRequestHandler } = await import(R + '/app/shared/side-handler.js')
const { makeCtx, makeRequestId, APP_VERSION } = await import(R + '/app/shared/ctx.js')
const { makeZeppFetch } = await import(R + '/tests/zepp_fetch.mjs')
const { glyphOf } = await import(R + '/app/shared/icons.js')

const T = makeTable()
const { check } = T
const HASS_LOG = join(DEV, 'hass.log')
const logStart = readFileSync(HASS_LOG, 'utf8').length
const MENU = JSON.parse(readFileSync(new URL('./menu_e2e.json', import.meta.url), 'utf8'))
const PIN = '2468'
const RUN = Date.now().toString(36)
const raw = [] // every HTTP request: {path, status, body, ms}

const a = await adminWs()
const ADMIN_NAME = (await a.call('auth/current_user')).name // 'Admin' from dev/setup.sh, 'admin' in older state folders
const events = []
const evCtx = new Map() // request_id -> context
const svc = [] // call_service events: {domain, service, data, user}
await a.subscribe('subscribe_events', { event_type: 'call_service' }, (ev) => svc.push({ domain: ev.data.domain, service: ev.data.service, data: ev.data.service_data || {}, user: ev.context && ev.context.user_id }))
const svcOf = (d, sv, n0) => svc.slice(n0).filter((x) => x.domain === d && x.service === sv)
await a.subscribe('subscribe_events', { event_type: 'ha_menu_action' }, (ev) => { events.push(ev.data); evCtx.set(ev.data.request_id, ev.context) })

// ---------- 1. install and entry ----------
const entries = await a.call('config_entries/get', { domain: 'ha_menu' })
check('setup', 'one ha_menu config entry, loaded', entries.length === 1 && entries[0].state === 'loaded', entries)
const ENTRY = entries[0] && entries[0].entry_id
const winfo = await a.call('ha_menu/info')
check('setup', 'ws info shape 5.2', sameKeys(winfo, ['integration', 'api', 'api_min', 'rev', 'saved_at', 'entry_id', 'toggle_domains', 'level_domains', 'select_domains', 'cover_domains', 'system_apps', 'limits']) && winfo.entry_id === ENTRY, Object.keys(winfo))
check('setup', 'ws info 13 toggle domains, 10 level domains', Object.keys(winfo.toggle_domains).length === 13 && Object.keys(winfo.level_domains).length === 10, winfo)

// ---------- 2. token (9.3) ----------
const tok1 = await a.call('ha_menu/token/create', { name: 'Watch' })
check('token', 'create: result shape', sameKeys(tok1, ['token', 'user_id', 'user_name', 'created_user']) && typeof tok1.token === 'string', Object.keys(tok1))
const tok2 = await a.call('ha_menu/token/create', { name: 'Other name' })
check('token', 'second press: same user, not created again', tok2.user_id === tok1.user_id && tok2.created_user === false && tok2.token !== tok1.token, tok2)
const users = (await a.call('ha_menu/users/list')).users
const wu = users.find((u) => u.id === tok2.user_id)
check('token', 'watch user: not admin, active, allowed, watch_user', wu && !wu.is_admin && wu.is_active && wu.allowed && wu.watch_user, wu)
const opts0 = await a.call('ha_menu/options/get')
check('token', 'user in allowed_users', opts0.allowed_users.includes(tok2.user_id), opts0)
const WATCH = tok2.token
{ const { writeFileSync } = await import('node:fs'); writeFileSync(OUT_DIR + '/watch-token', WATCH, { mode: 0o600 }) }
const OLD = tok1.token

// ---------- 3. the e2e menu ----------
async function saveMenu(menu) {
  const cur = await a.call('ha_menu/menu/get')
  return a.call('ha_menu/menu/save', { menu, base_rev: cur.rev })
}
{
  const cur = await a.call('ha_menu/menu/get')
  const c = await a.cmd('ha_menu/menu/save', { menu: MENU, base_rev: 'ffffffffffff' })
  check('menu', 'save with a stale base_rev: error conflict, nothing saved', !c.success && c.error.code === 'conflict' && (await a.call('ha_menu/menu/get')).rev === cur.rev, c)
}
// Start with no PIN: a save of a menu with no items forgets the PINs of the
// last run (DESIGN.md 6.5).
await saveMenu({ version: 1, title: 'Home', chips: [], card: { tiles: [], title: '' }, items: [] })
const saved = await saveMenu(MENU)
check('menu', 'save e2e menu ok', saved.ok === true, saved)
const warnCodes = (saved.warnings || []).map((w) => w.code)
check('menu', 'save warns pin_not_set on the 2 check items', warnCodes.filter((c) => c === 'pin_not_set').length === 2, saved.warnings)
check('menu', 'the e2e menu has no emoji warning', !warnCodes.includes('emoji'), saved.warnings)
{
  // The emoji warning (DESIGN.md 6.4): a warning, not an error.
  const m = JSON.parse(JSON.stringify(MENU))
  m.items[0].name = 'Go \u{1F680}'
  const v = await a.call('ha_menu/menu/validate', { menu: m })
  const ew = (v.warnings || []).filter((w) => w.code === 'emoji')
  check('menu', 'validate: an emoji in a name gives the warning emoji, no error', (v.errors || []).length === 0 && ew.length === 1 && ew[0].path === 'items[0].name' && ew[0].message === 'The watch cannot draw emoji', v)
}
await a.call('ha_menu/pin/set', { item_id: 'p1n2oo', pin: PIN })
await a.call('ha_menu/pin/unlock', { item_id: 'p1n2oo' })
await a.call('ha_menu/pin/unlock', { item_id: 'a9l1gg' })
const pst = await a.call('ha_menu/pin/status')
check('menu', 'pin/status: p1n2oo set, k1d2nn not set', pst.items.p1n2oo && pst.items.p1n2oo.set === true && pst.items.k1d2nn && pst.items.k1d2nn.set === false, pst)

// demo entities to a known start
await a.service('lock', 'lock', {}, { entity_id: 'lock.front_door' })
await a.service('light', 'turn_on', { brightness_pct: 70 }, { entity_id: 'light.kitchen_lights' })
await a.service('select', 'select_option', { option: 'ridiculous_speed' }, { entity_id: 'select.speed' })
await a.service('climate', 'set_temperature', { temperature: 21 }, { entity_id: 'climate.hvac' })
await a.service('cover', 'close_cover', {}, { entity_id: 'cover.garage_door' })
await a.service('cover', 'close_cover', {}, { entity_id: 'cover.kitchen_window' })
await a.service('lock', 'unlock', {}, { entity_id: 'lock.poorly_installed_door' })
await wait(2600)

// ---------- 4. the Side Service handler ----------
function handlerFor(token, { headerPatch } = {}) {
  const settings = new Map([['haUrl', U], ['token', token]])
  const zf = makeZeppFetch()
  const fetch = async (req) => {
    if (headerPatch) req = Object.assign({}, req, { headers: Object.assign({}, req.headers, headerPatch) })
    const t0 = Date.now()
    const res = await zf(req)
    let body
    try { body = JSON.parse(res.body) } catch (e) { body = res.body }
    raw.push({ path: req.url.replace(U, ''), method: req.method || 'GET', status: res.status, body, ms: Date.now() - t0, sent: req.body ? JSON.parse(req.body) : undefined, headers: req.headers })
    return res
  }
  const handler = createRequestHandler({ getItem: (k) => settings.get(k), setItem: (k, v) => settings.set(k, v), fetch })
  return { handler, settings }
}
const lastRaw = () => raw[raw.length - 1]
const ctx = makeCtx({ deviceSource: 10551552, uuid: 'e2e-harness-watch' })
const H = handlerFor(WATCH).handler
let seq = 0
const rid = () => makeRequestId(ctx.wid, Date.now() + ++seq, Math.random) // unique per run
const req = (method, params = {}) => H.handle({ method, params: Object.assign({ ctx }, params) })
const tryReq = async (method, params, h = H) => {
  try {
    return { ok: true, v: await h.handle({ method, params: Object.assign({ ctx }, params) }) }
  } catch (e) {
    return { ok: false, e }
  }
}

// Settings Test (info then menu)
const test = await H.test()
check('info', 'Settings Test: line ok, user, version', test.lines.length === 1 && test.lines[0].ok && test.lines[0].user === wu.name && test.lines[0].version === APP_VERSION && test.last.ok && test.last.count === 15, test)
const infoRaw = raw.find((r) => r.path === '/api/ha_menu/info')
check('info', 'GET info 200, shape 4.4', infoRaw && infoRaw.status === 200 && sameKeys(infoRaw.body, ['integration', 'api', 'api_min', 'rev', 'allowed', 'user']) && infoRaw.body.allowed === true && infoRaw.body.api === 1 && infoRaw.body.api_min === 1, infoRaw)
check('info', 'GET info under 100 ms', infoRaw && infoRaw.ms < 100, infoRaw && infoRaw.ms)

// MENU
const menu = await req('MENU')
const menuRaw = lastRaw()
check('menu', 'MENU 200 under 1 s', menuRaw.status === 200 && menuRaw.ms < 1000, [menuRaw.status, menuRaw.ms])
check('menu', 'MENU top level 4.5 (+phone)', sameKeys(menu, ['api', 'api_min', 'integration', 'rev', 'title', 'opts', 'chips', 'card', 'items', 'phone']) && menu.title === 'E2E home' && menu.opts.hold_ms === 10000, Object.keys(menu))
check('menu', 'phone block 8.1', JSON.stringify(menu.phone) === JSON.stringify({ demo: false, haptics: false, screen_on: false, reset: '' }), menu.phone)
check('menu', 'raw MENU has no glyph/phone; handler adds them', !('phone' in menuRaw.body) && !('glyph' in menuRaw.body.items[0]) && typeof menu.items[0].glyph === 'number', menu.items[0])
check('menu', 'headers sent: Api, App, Device, Watch', menuRaw.headers['X-HA-Menu-Api'] === '1' && menuRaw.headers['X-HA-Menu-App'] === APP_VERSION && menuRaw.headers['X-HA-Menu-Device'] === '10551552' && menuRaw.headers['X-HA-Menu-Watch'] === ctx.wid, menuRaw.headers)
const byId = {}
const walk = (list) => { for (const it of list) { byId[it.id] = it; if (it.items) walk(it.items) } }
walk(menu.items)
check('menu', 'hidden item h0d3nn not sent; 15 top items', !byId.h0d3nn && menu.items.length === 15, Object.keys(byId))
check('menu', 'card tiles and title', JSON.stringify(menu.card.tiles) === '["k3f9aa","m2x1bb","q8w2cc"]' && menu.card.title === 'Alarm disarmed', menu.card)
check('menu', 'card.select of the HA page (8.7)', menu.card.select === 'm2x1bb', menu.card)
check('menu', '2 chips with glyph, 4 keys + glyph', menu.chips.length === 2 && menu.chips.every((c) => sameKeys(c, ['id', 'icon', 'text', 'color', 'glyph'])) && menu.chips[1].text === 'disarmed', menu.chips)
const REC = ['state', 'raw', 'color', 'mark', 'icon', 'glyph']
const shape = {
  k3f9aa: [...REC, 'id', 'type', 'name', 'arev', 'buttons', 'confirm', 'position'],
  hw1cov: [...REC, 'id', 'type', 'name', 'arev', 'buttons', 'confirm', 'position'],
  m2x1bb: [...REC, 'id', 'type', 'name', 'arev', 'exit', 'on', 'confirm'],
  p1n2oo: [...REC, 'id', 'type', 'name', 'arev', 'on', 'confirm', 'pin'],
  q8w2cc: [...REC, 'id', 'type', 'name', 'arev', 'confirm'],
  s4t1dd: [...REC, 'id', 'type', 'name', 'history'],
  h1m2dd: [...REC, 'id', 'type', 'name'],
  b8c2ee: [...REC, 'id', 'type', 'name', 'arev', 'level'],
  c1l2mt: [...REC, 'id', 'type', 'name', 'arev', 'level'],
  x7y8ff: [...REC, 'id', 'type', 'name', 'arev', 'options', 'option'],
  a9l1gg: [...REC, 'id', 'type', 'name', 'arev', 'confirm', 'pin'],
  g5h7hh: [...REC, 'id', 'type', 'name', 'title', 'items', 'count'],
  m5u5mm: [...REC, 'id', 'type', 'name', 'app'],
  e1m2jj: [...REC, 'id', 'type', 'name', 'arev', 'confirm'],
  a4z9ll: ['id', 'type', 'name', 'arev', 'visible', 'icon', 'glyph']
}
for (const [id, keys] of Object.entries(shape)) check('menu', `item ${id} keys (7.7)`, byId[id] && sameKeys(byId[id], keys), byId[id] && Object.keys(byId[id]).sort())
check('menu', 'cover garage closed: ok, icon garage, position null', byId.k3f9aa.raw === 'closed' && byId.k3f9aa.color === 'ok' && byId.k3f9aa.icon === 'garage' && byId.k3f9aa.position === null, byId.k3f9aa)
check('menu', 'front door locked: on, lock mark, confirm Unlock?', byId.m2x1bb.raw === 'locked' && byId.m2x1bb.on === true && byId.m2x1bb.mark === 'lock' && byId.m2x1bb.confirm === 'Unlock?' && byId.m2x1bb.exit === true, byId.m2x1bb)
check('menu', 'lock default color/mark (no states map): p1n2oo ok/lock', byId.p1n2oo.color === 'ok' && byId.p1n2oo.mark === 'lock' && byId.p1n2oo.icon === 'lock' && byId.p1n2oo.pin === true, byId.p1n2oo)
check('menu', 'info Outside 15.6 °C, history', byId.s4t1dd.state === '15.6 °C' && byId.s4t1dd.history === true, byId.s4t1dd)
check('menu', 'info Humidity default state "54 %"', byId.h1m2dd.state === '54 %' && byId.h1m2dd.raw === '54', byId.h1m2dd)
check('menu', 'level light 70 %', byId.b8c2ee.state === '70 %' && JSON.stringify(byId.b8c2ee.level) === JSON.stringify({ value: 70, min: 0, max: 100, step: 10, unit: '%' }), byId.b8c2ee)
check('menu', 'level climate: attrs min 7 max 35 step 0.5 unit °C', byId.c1l2mt.level && byId.c1l2mt.level.min === 7 && byId.c1l2mt.level.max === 35 && byId.c1l2mt.level.step === 0.5 && byId.c1l2mt.level.value === 21 && byId.c1l2mt.level.unit === '°C', byId.c1l2mt)
check('menu', 'select options and option', byId.x7y8ff.option === 'ridiculous_speed' && byId.x7y8ff.options.length === 3 && byId.x7y8ff.state === 'ridiculous_speed', byId.x7y8ff)
check('menu', 'group count, color on, children', byId.g5h7hh.count === true && byId.g5h7hh.color === 'on' && byId.g5h7hh.items.length === 4, byId.g5h7hh)
check('menu', 'visible:false record only visible+icon (+static)', byId.a4z9ll.visible === false && byId.a4z9ll.icon === 'window-shutter' && byId.a4z9ll.glyph === glyphOf('window-shutter'), byId.a4z9ll)
check('menu', 'states table item Car: unlocked, lock-open mark, color bad', byId.e1m2jj.state === 'unlocked' && byId.e1m2jj.mark === 'lock-open' && byId.e1m2jj.color === 'bad' && byId.e1m2jj.icon === 'car', byId.e1m2jj)
check('menu', 'app music static app', JSON.stringify(byId.m5u5mm.app) === '{"target":"music"}', byId.m5u5mm)
check('menu', 'glyph matches icon on every item', Object.values(byId).every((it) => it.glyph === glyphOf(it.icon)), null)
const REV = menu.rev

// STATES
const st = await req('STATES', { rev: REV })
const stRaw = lastRaw()
check('states', 'STATES 200 under 1 s, keys', stRaw.status === 200 && stRaw.ms < 1000 && sameKeys(st, ['rev', 'chips', 'card', 'records', 'phone']), [stRaw.status, Object.keys(st)])
check('states', 'raw states keys rev, chips, card, records', sameKeys(stRaw.body, ['rev', 'chips', 'card', 'records']) && sameKeys(stRaw.body.card, ['title']), stRaw.body && Object.keys(stRaw.body))
check('states', 'a record for each item, all levels (19)', Object.keys(st.records).length === 19 && Object.keys(st.records).every((k) => byId[k]), Object.keys(st.records))
check('states', 'records have glyph, no static fields', Object.values(st.records).every((r) => typeof r.glyph === 'number' && !('name' in r) && !('arev' in r)), st.records.k3f9aa)
let e = await tryReq('STATES', { rev: 'aaaaaaaaaaaa' })
check('states', 'old rev: STALE_MENU, raw 409 stale_menu + rev', !e.ok && e.e.code === 'STALE_MENU' && lastRaw().status === 409 && lastRaw().body.code === 'stale_menu' && lastRaw().body.rev === REV, [e, lastRaw()])
e = await tryReq('STATES', {})
check('states', 'no rev: STALE_MENU 409', !e.ok && e.e.code === 'STALE_MENU' && lastRaw().status === 409, e)

// ---------- CALL ----------
const evFor = (r) => events.filter((x) => x.request_id === r)
const call = (id, extra = {}, r = rid()) => tryReq('CALL', Object.assign({ id, arev: byId[id].arev, request_id: r }, extra))

// action with confirm, template data
let r1 = rid()
e = await call('q8w2cc', {}, r1)
check('call action', 'no confirmed: CONFIRM 428 with text', !e.ok && e.e.code === 'CONFIRM' && e.e.confirm === 'Goodnight?' && lastRaw().status === 428 && lastRaw().body.code === 'confirm_required', [e, lastRaw()])
check('call action', '428 is not stored: no event', evFor(r1).length === 0, evFor(r1))
const guestBefore = (await states())['input_boolean.guest_mode'].state
let nSvc = svc.length
e = await call('q8w2cc', { confirmed: true }, r1)
check('call action', 'confirmed (same request_id after 428): 200 ok + item', e.ok && e.v.ok === true && e.v.item && e.v.item.icon === 'bed' && typeof e.v.item.glyph === 'number' && lastRaw().status === 200, [e, lastRaw()])
check('call action', 'raw 200 body keys ok,item', sameKeys(lastRaw().body, ['ok', 'item']), lastRaw().body)
await wait(300)
const guestAfter = (await states())['input_boolean.guest_mode'].state
check('call action', 'script ran (guest_mode toggled)', guestBefore !== guestAfter, [guestBefore, guestAfter])
await wait(300)
const gs = svcOf('script', 'goodnight', nSvc)
check('call action', 'template data rendered at call time: mode ' + (guestBefore === 'off' ? 'away' : 'home') + ', phone user context', gs.length === 1 && gs[0].data.mode === (guestBefore === 'off' ? 'away' : 'home') && gs[0].user === tok2.user_id, gs)
check('call action', 'event data keys of 4.6 and the phone user context', evFor(r1)[0] && sameKeys(evFor(r1)[0], ['item_id', 'name', 'type', 'user_id', 'request_id', 'result']) && evCtx.get(r1) && evCtx.get(r1).user_id === tok2.user_id, [evFor(r1)[0], evCtx.get(r1)])
check('call action', 'CALL item = the record only (7.6 fields), no static fields', e.ok && sameKeys(e.v.item, ['state', 'raw', 'color', 'mark', 'icon', 'confirm', 'glyph']), e.ok && Object.keys(e.v.item))
check('call action', 'one ha_menu_action event, result ok, user', evFor(r1).length === 1 && evFor(r1)[0].result === 'ok' && evFor(r1)[0].user_id === tok2.user_id && evFor(r1)[0].type === 'action' && evFor(r1)[0].item_id === 'q8w2cc', evFor(r1))
e = await call('q8w2cc', { confirmed: true }, r1)
check('call action', 'replay of a done call: 200 raw replay:true, no new event', e.ok && lastRaw().status === 200 && lastRaw().body.replay === true && evFor(r1).length === 1, [lastRaw().body, evFor(r1).length])
const guestAfter2 = (await states())['input_boolean.guest_mode'].state
check('call action', 'replay did not run the script again', guestAfter2 === guestAfter, guestAfter2)
e = await call('s4t1dd', {}, r1)
check('call action', 'same request_id, other id: BAD_REQUEST 400', !e.ok && e.e.code === 'BAD_REQUEST' && lastRaw().status === 400, [e, lastRaw()])
e = await tryReq('CALL', { id: 'q8w2cc', arev: byId.q8w2cc.arev, request_id: 'abc' })
check('call action', 'bad request_id: BAD_REQUEST 400 bad_request', !e.ok && e.e.code === 'BAD_REQUEST' && lastRaw().body.code === 'bad_request', [e, lastRaw()])
e = await tryReq('CALL', { id: 'q8w2cc', arev: 'deadbeef', request_id: rid(), confirmed: true })
check('call action', 'stale arev: STALE_MENU, raw 409 stale_item + rev', !e.ok && e.e.code === 'STALE_MENU' && lastRaw().status === 409 && lastRaw().body.code === 'stale_item' && lastRaw().body.rev === REV, [e, lastRaw()])
e = await tryReq('CALL', { id: 'h0d3nn', arev: 'deadbeef', request_id: rid() })
check('call action', 'hidden item: BAD_ITEM 410 unknown_item', !e.ok && e.e.code === 'BAD_ITEM' && lastRaw().status === 410 && lastRaw().body.code === 'unknown_item', [e, lastRaw()])
e = await tryReq('CALL', { id: 'zzzzzz', arev: 'deadbeef', request_id: rid() })
check('call action', 'unknown item: BAD_ITEM 410', !e.ok && e.e.code === 'BAD_ITEM' && lastRaw().status === 410, [e, lastRaw()])
// arev is HMAC-SHA256 with the key of the installation (DESIGN.md 6.8). The
// test HA keeps the key in its private store; only this harness reads it.
const arevOf = async (fields) => {
  const canon = (o) => (Array.isArray(o) ? '[' + o.map(canon).join(',') + ']' : o && typeof o === 'object' ? '{' + Object.keys(o).sort().map((k) => JSON.stringify(k) + ':' + canon(o[k])).join(',') + '}' : JSON.stringify(o))
  const { createHmac } = await import('node:crypto')
  const secrets = JSON.parse(readFileSync(join(DEV, 'hass-config', '.storage', 'ha_menu.secrets'), 'utf8'))
  return createHmac('sha256', Buffer.from(secrets.data.arev_key, 'hex')).update(canon(fields), 'utf8').digest('hex').slice(0, 8)
}
e = await tryReq('CALL', { id: 's4t1dd', arev: await arevOf({ type: 'info', entity: 'sensor.outside_temperature' }), request_id: rid() })
check('call action', 'info item (right arev): BAD_ITEM, raw 400 no_action', !e.ok && e.e.code === 'BAD_ITEM' && lastRaw().status === 400 && lastRaw().body.code === 'no_action', [e, lastRaw()])
e = await tryReq('CALL', { id: 'm5u5mm', arev: await arevOf({ type: 'app', app: { target: 'music' } }), request_id: rid() })
check('call action', 'app item (right arev): BAD_ITEM, raw 400 no_action', !e.ok && e.e.code === 'BAD_ITEM' && lastRaw().status === 400 && lastRaw().body.code === 'no_action', [e, lastRaw()])
e = await tryReq('CALL', { id: 'g5h7hh', arev: '00000000', request_id: rid() })
check('call action', 'group item with a wrong arev: STALE_MENU 409 (step 6 before 7)', !e.ok && e.e.code === 'STALE_MENU' && lastRaw().status === 409, [e, lastRaw()])

// toggle with confirm + busy guard + running replay (demo lock sleeps 2 s)
await wait(2100)
const sts = await req('STATES', { rev: REV })
const door = sts.records.m2x1bb
check('call toggle', 'door locked before, confirm Unlock?', door.raw === 'locked' && door.on === true && door.confirm === 'Unlock?', door)
e = await call('m2x1bb', { on: true })
check('call toggle', 'unlock without confirmed: CONFIRM 428', !e.ok && e.e.code === 'CONFIRM' && e.e.confirm === 'Unlock?', e)
const rA = rid()
const rB = rid()
const t0 = Date.now()
const pA = call('m2x1bb', { on: true, confirmed: true }, rA)
await wait(250)
const pB = call('m2x1bb', { on: true, confirmed: true }, rB)
const nB = raw.length
const eB = await pB
const rawB = raw.slice(nB - 1).find((x) => x.sent && x.sent.request_id === rB)
check('call toggle', 'busy guard: other request_id gets BUSY 429 retry_after_ms>=500', !eB.ok && eB.e.code === 'BUSY' && eB.e.retry_after_ms >= 500 && rawB && rawB.status === 429 && rawB.body.code === 'busy', [eB, rawB])
const pC = call('m2x1bb', { on: true, confirmed: true }, rA)
const [eA, eC] = await Promise.all([pA, pC])
const tA = Date.now() - t0
await wait(300)
const rawA = raw.filter((x) => x.sent && x.sent.request_id === rA)
check('call toggle', 'confirmed unlock: 200 ok, on false', eA.ok && eA.v.ok && eA.v.item.on === false, eA)
check('call toggle', 'unlock answered after the 2 s demo service', tA >= 1800 && tA < 6500, tA)
check('call toggle', 'running replay: same request_id waits, 200 replay:true', eC.ok && rawA.length === 2 && rawA.some((x) => x.body.replay === true) && rawA.every((x) => x.status === 200), rawA.map((x) => [x.status, x.body]))
check('call toggle', 'one event for rA, none for rB', evFor(rA).length === 1 && evFor(rB).length === 0 && evFor(rA)[0].type === 'toggle', [evFor(rA), evFor(rB)])
await wait(2300)
const lockNow = (await states())['lock.front_door'].state
check('call toggle', 'lock.front_door unlocked (service ran once)', lockNow === 'unlocked', lockNow)
await wait(2100) // render cache
e = await call('m2x1bb', { on: false })
check('call toggle', 'lock again: no confirm needed (when false), 200', e.ok && e.v.ok, e)
await wait(2300)
check('call toggle', 'lock.front_door locked again', (await states())['lock.front_door'].state === 'locked', null)
// group child toggle (light.kitchen_lights)
e = await call('a1z9ii', { on: true })
check('call toggle', 'group child toggle off: 200 on false', e.ok && e.v.item.on === false && e.v.item.raw === 'off', e)
e = await call('a1z9ii', { on: false })
check('call toggle', 'group child toggle on: 200 on true', e.ok && e.v.item.on === true, e)

// pending: a small budget (the Side Service clamps to 1000) on the 2 s demo lock
{
  const { createHaClient } = await import(R + '/app/shared/ha-client.js')
  const cl = createHaClient({ fetch: async (q) => { const res = await makeZeppFetch()(q); raw.push({ path: q.url.replace(U, ''), status: res.status, body: JSON.parse(res.body) }); return res }, settings: { haUrl: U, haUrl2: '', token: WATCH }, ctx })
  await wait(2100)
  const sp = await req('STATES', { rev: REV })
  const rp = rid()
  const t1 = Date.now()
  const ans = await cl.call({ id: 'm2x1bb', arev: byId.m2x1bb.arev, request_id: rp, on: sp.records.m2x1bb.on, confirmed: true, budget_ms: 1000 })
  const dt = Date.now() - t1
  check('call pending', 'budget 1000 on a 2 s service: 200 ok pending + item, by the deadline', ans.ok === true && ans.pending === true && ans.item && dt < 1300, [ans, dt])
  await wait(300)
  check('call pending', 'event result pending', evFor(rp).length === 1 && evFor(rp)[0].result === 'pending', evFor(rp))
  await wait(2200)
  const fin = await cl.call({ id: 'm2x1bb', arev: byId.m2x1bb.arev, request_id: rp, on: sp.records.m2x1bb.on, confirmed: true, budget_ms: 1000 })
  check('call pending', 'retry after pending: final answer, replay, no pending', fin.ok === true && !fin.pending && fin.replay === true && fin.item.raw === (sp.records.m2x1bb.on ? 'unlocked' : 'locked'), fin)
  const e2 = await tryReq('CALL', { id: 'm2x1bb', arev: byId.m2x1bb.arev, request_id: rp, on: sp.records.m2x1bb.on, confirmed: true })
  check('call pending', 'handler answer of the replay: {ok,item} (no replay field to the watch)', e2.ok && sameKeys(e2.v, ['ok', 'item']), e2)
  await a.service('lock', 'lock', {}, { entity_id: 'lock.front_door' })
  await wait(2300)
}
// settings errors: nothing goes to HA
{
  const n0 = raw.length
  const ns = handlerFor('').handler
  const e1 = await tryReq('MENU', {}, ns)
  check('errors', 'no token: NOT_SET_UP, no request', !e1.ok && e1.e.code === 'NOT_SET_UP' && raw.length === n0, e1)
  const bt = handlerFor('not a token').handler
  const e3 = await tryReq('MENU', {}, bt)
  check('errors', 'bad token text: BAD_TOKEN, no request', !e3.ok && e3.e.code === 'BAD_TOKEN' && raw.length === n0, e3)
}

// cover
for (const b of ['open', 'close']) {
  e = await call('k3f9aa', { button: b })
  check('call cover', `garage ${b}: 200`, e.ok && e.v.ok && lastRaw().status === 200, [e, lastRaw()])
  await wait(300)
}
e = await call('k3f9aa', { button: 'stop' })
check('call cover', 'garage stop: ACTION_FAILED 502 (demo garage has no stop) with detail', !e.ok && e.e.code === 'ACTION_FAILED' && lastRaw().status === 502 && typeof lastRaw().body.detail === 'string' && lastRaw().body.detail.length <= 80, [e, lastRaw()])
for (const b of ['open', 'stop', 'close']) {
  e = await call('hw1cov', { button: b })
  check('call cover', `hall window ${b}: 200, position`, e.ok && e.v.ok && 'position' in e.v.item, [e, lastRaw()])
}
e = await call('hw1cov', { button: 'wiggle' })
check('call cover', 'bad button: BAD_VALUE 422 bad_value', !e.ok && e.e.code === 'BAD_VALUE' && lastRaw().status === 422 && lastRaw().body.code === 'bad_value', [e, lastRaw()])
e = await call('hw1cov', {})
check('call cover', 'no button: BAD_VALUE 422', !e.ok && e.e.code === 'BAD_VALUE', e)
e = await call('hw1cov', { button: 'open', value: 'x', option: 7 })
check('call cover', 'fields of other types ignored', e.ok, e)
await a.service('cover', 'close_cover', {}, { entity_id: 'cover.hall_window' })

// level
nSvc = svc.length
e = await call('b8c2ee', { value: 50 })
await wait(300)
const ls = svcOf('light', 'turn_on', nSvc)
check('call level', 'light.turn_on data brightness_pct 50, phone user', ls.length === 1 && ls[0].data.brightness_pct === 50 && ls[0].user === tok2.user_id, ls)
check('call level', 'light 50: 200, level.value 50, state "50 %"', e.ok && e.v.item.level.value === 50 && e.v.item.state === '50 %', e)
e = await call('b8c2ee', { value: 55 })
check('call level', 'light 55 (off grid): BAD_VALUE 422', !e.ok && e.e.code === 'BAD_VALUE' && lastRaw().status === 422, e)
e = await call('b8c2ee', { value: 101 })
check('call level', 'light 101: BAD_VALUE', !e.ok && e.e.code === 'BAD_VALUE', e)
e = await call('b8c2ee', {})
check('call level', 'no value: BAD_VALUE', !e.ok && e.e.code === 'BAD_VALUE', e)
e = await call('b8c2ee', { value: 0 })
check('call level', 'light 0: turn_off, value 0', e.ok && e.v.item.level.value === 0 && e.v.item.raw === 'off', e)
e = await call('b8c2ee', { value: 100 })
check('call level', 'light 100: 200', e.ok && e.v.item.level.value === 100, e)
e = await call('c1l2mt', { value: 22.5 })
check('call level', 'climate 22.5: 200, value 22.5', e.ok && e.v.item.level.value === 22.5, e)
e = await call('c1l2mt', { value: 22.3 })
check('call level', 'climate 22.3 (off grid): BAD_VALUE', !e.ok && e.e.code === 'BAD_VALUE', e)
e = await call('c1l2mt', { value: 35 })
check('call level', 'climate 35 (max): 200', e.ok && e.v.item.level.value === 35, e)
await a.service('climate', 'set_temperature', { temperature: 21 }, { entity_id: 'climate.hvac' })

// select
e = await call('x7y8ff', { option: 'light_speed' })
check('call select', 'light_speed: 200, option', e.ok && e.v.item.option === 'light_speed' && e.v.item.state === 'light_speed', e)
const stAfter = await req('STATES', { rev: REV })
check('call select', 'STATES right after the CALL has the new option (cache updated)', stAfter.records.x7y8ff.option === 'light_speed', stAfter.records.x7y8ff)
e = await call('x7y8ff', { option: 'warp_speed' })
check('call select', 'error object to the watch: {code, message, status, demo:false}', !e.ok && e.e.demo === false && e.e.status === 422 && typeof e.e.message === 'string', e.e)
check('call select', 'unknown option: BAD_VALUE 422', !e.ok && e.e.code === 'BAD_VALUE' && lastRaw().status === 422, e)
e = await call('x7y8ff', { option: 'ridiculous_speed' })
check('call select', 'back to ridiculous_speed', e.ok && e.v.item.option === 'ridiculous_speed', e)

// PIN check mode (p1n2oo on lock.front_door, locked now)
e = await call('k1d2nn', { on: false, pin: '1111' })
check('call pin', 'PIN not set: PIN_NOT_SET 412', !e.ok && e.e.code === 'PIN_NOT_SET' && lastRaw().status === 412 && lastRaw().body.code === 'pin_not_set', [e, lastRaw()])
e = await call('p1n2oo', { on: true })
check('call pin', 'no pin: PIN_WRONG 406', !e.ok && e.e.code === 'PIN_WRONG' && lastRaw().status === 406 && typeof lastRaw().body.tries_left === 'number', [e, lastRaw()])
e = await call('p1n2oo', { on: true, pin: '0000' })
check('call pin', 'wrong pin: PIN_WRONG tries_left 4', !e.ok && e.e.code === 'PIN_WRONG' && e.e.tries_left === 4, e)
const rP = rid()
e = await call('p1n2oo', { on: true, pin: PIN }, rP)
check('call pin', 'right pin: 200 unlock', e.ok && e.v.ok && e.v.item.on === false && e.v.item.pin === true, e)
await wait(2300)
e = await call('p1n2oo', { on: false, pin: PIN })
check('call pin', 'right pin: lock again 200', e.ok, e)
await wait(2300)
const lockSeq = []
for (let i = 0; i < 5; i++) {
  e = await call('p1n2oo', { on: true, pin: '999' + i })
  lockSeq.push([lastRaw().status, lastRaw().body.code, lastRaw().body.tries_left ?? lastRaw().body.retry_after_s])
}
check('call pin', '5 wrong: 406 x4 (4..1 left), 5th 423 retry 300', JSON.stringify(lockSeq) === JSON.stringify([[406, 'pin_wrong', 4], [406, 'pin_wrong', 3], [406, 'pin_wrong', 2], [406, 'pin_wrong', 1], [423, 'pin_locked', 300]]), lockSeq)
e = await call('p1n2oo', { on: true, pin: PIN })
check('call pin', 'locked: right pin gets PIN_LOCKED 423 retry_after_s', !e.ok && e.e.code === 'PIN_LOCKED' && e.e.retry_after_s > 0 && e.e.retry_after_s <= 300, e)
await wait(2100)
const sLocked = await req('STATES', { rev: REV })
check('call pin', 'record has pin_locked seconds', sLocked.records.p1n2oo.pin === true && sLocked.records.p1n2oo.pin_locked > 0, sLocked.records.p1n2oo)
await a.call('ha_menu/pin/unlock', { item_id: 'p1n2oo' })
e = await call('p1n2oo', { on: true, pin: PIN })
check('call pin', 'after unlock: right pin 200', e.ok, e)
await wait(2300)
await call('p1n2oo', { on: false, pin: PIN })
await wait(2300)

// PIN code mode (alarm, code 1234 in the demo)
const rW = rid()
e = await call('a9l1gg', { pin: '0000' }, rW)
await wait(300)
check('call code', 'wrong code: PIN_WRONG 406 tries_left (invalid_code)', !e.ok && e.e.code === 'PIN_WRONG' && lastRaw().status === 406 && typeof lastRaw().body.tries_left === 'number', [e, lastRaw()])
check('call code', 'wrong code reached step 12: event result failed', evFor(rW).length === 1 && evFor(rW)[0].result === 'failed', evFor(rW))
e = await call('a9l1gg', { pin: '0000' }, rW)
check('call code', 'wrong code is stored: replay 406', !e.ok && lastRaw().status === 406 && lastRaw().body.replay === true, lastRaw().body)
e = await call('a9l1gg', {})
check('call code', 'no code: PIN_WRONG 406', !e.ok && e.e.code === 'PIN_WRONG', e)
nSvc = svc.length
e = await call('a9l1gg', { pin: '1234' })
await wait(300)
const as = svcOf('alarm_control_panel', 'alarm_disarm', nSvc)
check('call code', 'alarm_disarm data code 1234 (field code), phone user', as.length === 1 && String(as[0].data.code) === '1234' && as[0].user === tok2.user_id, as)
check('call code', 'right code: 200 disarmed', e.ok && e.v.item.raw === 'disarmed', e)
await a.call('ha_menu/pin/unlock', { item_id: 'a9l1gg' })

// HISTORY
e = await tryReq('HISTORY', { id: 's4t1dd' })
const hr = lastRaw()
check('history', 'HISTORY 200 under 3 s, shape 4.7', e.ok && hr.status === 200 && hr.ms < 3000 && sameKeys(e.v, ['id', 'unit', 'now', 'from', 'to', 'step_s', 'bars', 'min', 'max']), [e, hr.status])
if (e.ok) {
  const h = e.v
  check('history', '24 bars, step 900, 6 h window, unit, now', h.bars.length === 24 && h.step_s === 900 && h.to - h.from === 21600 && h.unit === '°C' && h.now === '15.6' && Number.isInteger(h.from), h)
  check('history', 'last bar 15.6, min/max', h.bars[23] === 15.6 && h.max === 15.6 && h.min === 15.6, h)
}
e = await tryReq('HISTORY', { id: 'h1m2dd' })
check('history', 'item without history: NO_HISTORY, raw 422 no_history', !e.ok && e.e.code === 'NO_HISTORY' && lastRaw().status === 422 && lastRaw().body.code === 'no_history', [e, lastRaw()])
e = await tryReq('HISTORY', { id: 'zzzzzz' })
check('history', 'unknown id: NO_HISTORY, raw 410', !e.ok && e.e.code === 'NO_HISTORY' && lastRaw().status === 410, [e, lastRaw()])
e = await tryReq('HISTORY', { id: 'h0d3nn' })
check('history', 'hidden id: NO_HISTORY, raw 410', !e.ok && e.e.code === 'NO_HISTORY' && lastRaw().status === 410, [e, lastRaw()])

// ---------- errors ----------
const old = handlerFor(OLD).handler
for (const m of ['MENU', 'STATES', 'CALL', 'HISTORY']) {
  e = await tryReq(m, { rev: REV, id: 's4t1dd', arev: 'x', request_id: rid() }, old)
  check('errors', `replaced token, ${m}: AUTH 401`, !e.ok && e.e.code === 'AUTH' && lastRaw().status === 401, [e, lastRaw()])
}
const otest = await old.test()
check('errors', 'replaced token, Settings Test: AUTH', !otest.last.ok && otest.last.code === 'AUTH', otest)
const adm = handlerFor(ADMIN).handler
for (const m of ['MENU', 'STATES', 'CALL', 'HISTORY']) {
  e = await tryReq(m, { rev: REV, id: 's4t1dd', arev: '00000000', request_id: rid() }, adm)
  check('errors', `user not allowed (admin), ${m}: NOT_ALLOWED 403 not_allowed`, !e.ok && e.e.code === 'NOT_ALLOWED' && lastRaw().status === 403 && lastRaw().body.code === 'not_allowed', [e, lastRaw()])
}
const atest = await adm.test()
check('errors', 'not allowed, Settings Test: NOT_ALLOWED with user name; info allowed:false', !atest.last.ok && atest.last.code === 'NOT_ALLOWED' && atest.last.user === ADMIN_NAME && atest.info && atest.info.allowed === false, atest)
const oldApi = handlerFor(WATCH, { headerPatch: { 'X-HA-Menu-Api': '0' } }).handler
e = await tryReq('MENU', {}, oldApi)
check('errors', 'api 0 < api_min: UPDATE_APP, raw 426 app_too_old api/api_min', !e.ok && e.e.code === 'UPDATE_APP' && lastRaw().status === 426 && lastRaw().body.code === 'app_too_old' && lastRaw().body.api === 1 && lastRaw().body.api_min === 1, [e, lastRaw()])
e = await tryReq('CALL', { id: 'q8w2cc', arev: byId.q8w2cc.arev, request_id: rid() }, oldApi)
check('errors', 'api 0, CALL: UPDATE_APP 426', !e.ok && e.e.code === 'UPDATE_APP' && lastRaw().status === 426, e)
const evCount = events.length
// integration missing: disable the entry, then enable it again
await a.call('config_entries/disable', { entry_id: ENTRY, disabled_by: 'user' })
await wait(1000)
try {
  for (const m of ['MENU', 'STATES', 'CALL', 'HISTORY']) {
    e = await tryReq(m, { rev: REV, id: 's4t1dd', arev: 'x', request_id: rid() })
    check('errors', `entry disabled, ${m}: NO_INTEGRATION, raw 404 not_installed`, !e.ok && e.e.code === 'NO_INTEGRATION' && lastRaw().status === 404 && lastRaw().body.code === 'not_installed', [e, lastRaw()])
  }
  const dtest = await H.test()
  check('errors', 'entry disabled, Settings Test: NO_INTEGRATION', !dtest.last.ok && dtest.last.code === 'NO_INTEGRATION', dtest)
  const wsm = await a.cmd('ha_menu/info')
  check('errors', 'entry disabled, ws command: not_found not_installed', !wsm.success && wsm.error.code === 'not_found' && /not_installed/.test(wsm.error.message), wsm)
} finally {
  await a.call('config_entries/disable', { entry_id: ENTRY, disabled_by: null })
}
let back = null
for (let i = 0; i < 20 && !(back && back.ok); i++) {
  await wait(500)
  back = await tryReq('STATES', { rev: REV })
}
check('errors', 'entry enabled again: STATES 200 with the same rev', back && back.ok && back.v.rev === REV, back)
check('errors', 'no events from refused calls', events.length === evCount, events.slice(evCount))

// ---------- test_call (panel command) ----------
{
  const n0 = events.length
  const tc = await a.call('ha_menu/test_call', { item: { id: 'zz9tc1', type: 'select', name: 'T', entity: 'select.speed' }, option: 'ludicrous_speed' })
  check('test_call', 'result {ok, item, duration_ms, pending}', tc.ok === true && sameKeys(tc, ['ok', 'item', 'duration_ms', 'pending']) && tc.item.option === 'ludicrous_speed' && Number.isInteger(tc.duration_ms), tc)
  await wait(300)
  const ev = events.slice(n0)
  check('test_call', 'event with test:true and the admin context', ev.length === 1 && ev[0].test === true && ev[0].result === 'ok', ev)
  const bad = await a.call('ha_menu/test_call', { item: { id: 'zz9tc1', type: 'select', name: 'T', entity: 'select.speed' }, option: 'nope' })
  check('test_call', 'bad option: {ok:false, code:bad_value}', bad.ok === false && bad.code === 'bad_value', bad)
  await a.service('select', 'select_option', { option: 'ridiculous_speed' }, { entity_id: 'select.speed' })
}

// ---------- area/suggest (5.3) with a real area ----------
{
  const area = await a.call('config/area_registry/create', { name: 'E2E room ' + RUN, icon: 'mdi:sofa' })
  const ents = ['light.bed_light', 'switch.ac', 'lock.openable_lock', 'cover.pergola_roof', 'climate.heatpump', 'media_player.walkman', 'sensor.carbon_monoxide', 'button.push', 'sun.sun']
  const regd = []
  const devs = new Map() // device_id -> old area
  try {
    // HA 2026.11 sets the area of an entity with no name of its own on its device
    for (const id of ents) {
      const r = await a.cmd('config/entity_registry/get', { entity_id: id })
      if (!r.success || !r.result.device_id) continue
      const dev = r.result.device_id
      if (!devs.has(dev)) {
        const list = await a.call('config/device_registry/list')
        const d = list.find((x) => x.id === dev)
        devs.set(dev, d ? d.area_id : null)
        await a.call('config/device_registry/update', { device_id: dev, area_id: area.area_id })
      }
      regd.push(id)
    }
    const sg = await a.call('ha_menu/area/suggest', { area_id: area.area_id })
    const g = sg.group
    check('area', 'suggest: group shape, area name, icon mdi:sofa', g.type === 'group' && g.name === area.name && g.icon === 'mdi:sofa' && /^[a-z0-9]{6}$/.test(g.id), g)
    const typeOf = Object.fromEntries(g.items.map((it) => [it.entity, it]))
    const want = { 'light.bed_light': 'toggle', 'switch.ac': 'toggle', 'lock.openable_lock': 'toggle', 'cover.pergola_roof': 'cover', 'climate.heatpump': 'level', 'media_player.walkman': 'level', 'sensor.carbon_monoxide': 'info', 'button.push': 'action' }
    const okTypes = Object.entries(want).filter(([e]) => regd.includes(e)).every(([e, ty]) => typeOf[e] && typeOf[e].type === ty)
    check('area', 'suggest: row types of 5.3', okTypes, g.items.map((it) => [it.entity, it.type]))
    const lk = typeOf['lock.openable_lock']
    check('area', 'suggest: lock has confirm.when locked', !regd.includes('lock.openable_lock') || lk && lk.confirm && lk.confirm.when === "{{ is_state('lock.openable_lock', 'locked') }}", lk)
    const bt = typeOf['button.push']
    check('area', 'suggest: button action button.press target', bt && bt.tap && bt.tap.action === 'button.press' && bt.tap.target.entity_id === 'button.push', bt)
    check('area', 'suggest: sun.sun skipped (no row type)', !typeOf['sun.sun'] && sg.skipped >= (regd.includes('sun.sun') ? 1 : 0), [sg.skipped, regd])
    const draft = JSON.parse(JSON.stringify(MENU))
    draft.items.push(g)
    const v = await a.call('ha_menu/menu/validate', { menu: draft })
    check('area', 'the suggested group validates in the menu', v.ok === true, v.errors)
  } finally {
    for (const [dev, old] of devs) await a.cmd('config/device_registry/update', { device_id: dev, area_id: old })
    await a.cmd('config/area_registry/delete', { area_id: area.area_id })
  }
}

// ---------- Watches, diagnostics ----------
const wl = (await a.call('ha_menu/watches/list')).watches
const mine = wl.find((w) => w.key === tok2.user_id + ':' + ctx.wid)
check('watches', 'harness watch record (key user:wid)', !!mine, wl.map((w) => w.key))
if (mine) check('watches', 'record: app version, api 1, user name, rev_current', mine.app === APP_VERSION && mine.api === 1 && mine.user_name === wu.name && mine.rev_current === true, mine)
const diag = await a.call('ha_menu/diagnostics')
check('diag', 'diagnostics: no token, no entity id, no PIN', !JSON.stringify(diag).includes(WATCH) && !JSON.stringify(diag).includes('lock.front_door') && !JSON.stringify(diag).includes(PIN + '"'), null)

// ---------- HA log ----------
const logNew = readFileSync(HASS_LOG, 'utf8').slice(logStart)
const bad = logNew.split('\n').filter((l) => /ha_menu/.test(l) && /(ERROR|Traceback|Exception)/.test(l))
check('log', 'no ha_menu ERROR or traceback in hass.log during the run', bad.length === 0, bad.slice(0, 5).join(' | '))
const blocking = logNew.split('\n').filter((l) => /Detected blocking call/.test(l) && /ha_menu/.test(l))
check('log', 'no blocking-call warning of ha_menu', blocking.length === 0, blocking.slice(0, 3).join(' | '))

// restore demo states
await a.service('light', 'turn_on', { brightness_pct: 70 }, { entity_id: 'light.kitchen_lights' })
await a.service('select', 'select_option', { option: 'ridiculous_speed' }, { entity_id: 'select.speed' })
a.close()
const fails = T.print()
process.exit(fails)
