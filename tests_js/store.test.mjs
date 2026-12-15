// node --test for frontend/store.js: the save with base_rev (DESIGN.md 11.3)
// against a mock hass.callWS.
// Run: node --test tests_js/*.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Store } from '../custom_components/ha_menu/frontend/store.js'

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function menu(name) {
  return { version: 1, title: 'Home', chips: [], card: { tiles: [], title: '' }, items: [{ id: 'aaaaaa', type: 'info', name }] }
}

function rename(s, name) {
  s.update((m) => { const c = JSON.parse(JSON.stringify(m)); c.items[0].name = name; return c })
}

// A store with a mock hass. handlers: type -> async (msg) => result.
function makeStore(handlers) {
  const s = new Store()
  s.previewSoon = () => {}
  const sent = []
  s.hass = {
    callWS: async (msg) => {
      sent.push(msg)
      const fn = handlers[msg.type]
      if (!fn) return {}
      return fn(msg)
    },
  }
  s.setSaved({ menu: menu('A'), rev: 'r1' })
  return { s, sent }
}

test('save: an edit made while the save runs stays in the draft', async () => {
  const { s, sent } = makeStore({
    'ha_menu/menu/save': async (msg) => { await delay(50); return { ok: true, rev: msg.base_rev === 'r1' ? 'r2' : 'r3', warnings: [] } },
    'ha_menu/pin/status': async () => ({ items: {} }),
  })
  rename(s, 'A1')
  const p = s.save()
  await delay(10)
  rename(s, 'A1 typed during save')
  assert.equal(await p, true)
  assert.equal(s.saved.rev, 'r2')
  assert.equal(s.saved.menu.items[0].name, 'A1')
  assert.equal(s.draft.items[0].name, 'A1 typed during save')
  assert.equal(s.dirty, true)
  // The next save sends the new rev as base_rev.
  assert.equal(await s.save(), true)
  const saves = sent.filter((m) => m.type === 'ha_menu/menu/save')
  assert.equal(saves[1].base_rev, 'r2')
  assert.equal(saves[1].menu.items[0].name, 'A1 typed during save')
  assert.equal(s.dirty, false)
})

test('save: with no edit during the save, the draft is the saved menu', async () => {
  const { s } = makeStore({
    'ha_menu/menu/save': async () => ({ ok: true, rev: 'r2', warnings: [] }),
    'ha_menu/pin/status': async () => ({ items: {} }),
  })
  rename(s, 'A1')
  assert.equal(await s.save(), true)
  assert.equal(s.draft.items[0].name, 'A1')
  assert.equal(s.dirty, false)
})

test('save: a conflict sets the conflict message and keeps the draft', async () => {
  const { s } = makeStore({
    'ha_menu/menu/save': async () => { throw { code: 'conflict', message: 'conflict' } },
  })
  rename(s, 'A1')
  assert.equal(await s.save(), false)
  assert.equal(s.message.kind, 'conflict')
  assert.equal(s.draft.items[0].name, 'A1')
  assert.equal(s.dirty, true)
})

test('save: a save that fails validation keeps no warnings (nothing was saved)', async () => {
  const { s } = makeStore({
    'ha_menu/menu/save': async () => ({
      ok: false,
      errors: [{ path: 'items[0].name', code: 'too_long', message: 'Name is too long' }],
      warnings: [{ path: 'items[0].pin', code: 'pin_not_set', message: 'Set the PIN' }],
    }),
  })
  s.saveWarnings = [{ path: 'x', code: 'old', message: 'old' }]
  rename(s, 'A'.repeat(40))
  assert.equal(await s.save(), false)
  assert.equal(s.saveErrors.length, 1)
  assert.deepEqual(s.saveWarnings, [])
})

test('onEvent: an own rev hides only its own event, not a later save of the same content', async () => {
  const revOf = (m) => 'rev-' + m.items[0].name
  const { s } = makeStore({
    'ha_menu/menu/save': async (msg) => ({ ok: true, rev: revOf(msg.menu), warnings: [] }),
    'ha_menu/pin/status': async () => ({ items: {} }),
  })
  rename(s, 'A1')
  assert.equal(await s.save(), true)
  s.onEvent({ event: 'saved', rev: 'rev-A1' }) // the event of our own save
  rename(s, 'B1')
  assert.equal(await s.save(), true)
  s.onEvent({ event: 'saved', rev: 'rev-B1' })
  assert.equal(s.message, null)
  // Another window saves the content A1 again.
  s.onEvent({ event: 'saved', rev: 'rev-A1' })
  assert.equal(s.message && s.message.kind, 'conflict')
})

// ---- a stored menu that failed on load (DESIGN.md 6.1, 11.3) ----

const ERR = { path: 'items[0].state', code: 'template_syntax', message: 'No filter named x' }

// A store after menu/get with a failed menu. stored: the menu, or null when the page cannot draw it.
function failedStore(stored, handlers = {}) {
  const r = makeStore(Object.assign({ 'ha_menu/pin/status': async () => ({ items: {} }) }, handlers))
  r.s.setSaved({ menu: { version: 1, items: [] }, rev: 'r0', load_errors: [ERR], stored_menu: stored })
  return r
}

test('repair: the stored menu is the draft, and Save is there before a change', () => {
  const { s } = failedStore(menu('Bad'))
  assert.equal(s.draft.items[0].name, 'Bad')
  assert.equal(s.saved.menu.items.length, 0)
  // No change of the user yet: no "unsaved" question of the browser.
  assert.equal(s.dirty, false)
  assert.equal(s.canSave, true)
  rename(s, 'Good')
  assert.equal(s.dirty, true)
})

test('repair: Discard goes back to the stored menu, not to the empty menu', () => {
  const { s } = failedStore(menu('Bad'))
  s.update((m) => Object.assign({}, m, { items: [] }))
  s.discard()
  assert.equal(s.draft.items[0].name, 'Bad')
})

test('repair: the save says replace_failed, and a normal save does not', async () => {
  const { s, sent } = failedStore(menu('Bad'), { 'ha_menu/menu/save': async () => ({ ok: true, rev: 'r1', warnings: [] }) })
  assert.equal(await s.save(), true)
  assert.equal(s.saved.failed, false)
  assert.equal(s.canSave, false)
  rename(s, 'B')
  await s.save()
  const saves = sent.filter((m) => m.type === 'ha_menu/menu/save')
  assert.equal(saves[0].replace_failed, true)
  assert.equal(saves[0].menu.items[0].name, 'Bad')
  assert.equal('replace_failed' in saves[1], false)
})

test('repair: a menu that the page cannot draw gives an empty draft', () => {
  const { s } = failedStore(null)
  assert.equal(s.saved.failed, true)
  assert.equal(s.repair, false)
  assert.equal(s.draft.items.length, 0)
  assert.equal(s.canSave, false)
})

test('repair: the error list follows the preview of the draft', async () => {
  let answer = { ok: false, errors: [ERR] }
  const { s } = failedStore(menu('Bad'), { 'ha_menu/preview': async () => answer })
  assert.deepEqual(s.repairErrors().map((e) => e.itemId), ['aaaaaa'])
  await s.runPreview()
  assert.equal(s.repairErrors().length, 1)
  // The errors of a refused save go away with the last error of the draft.
  s.saveErrors = [ERR]
  answer = { ok: true, records: {} }
  await s.runPreview()
  assert.deepEqual(s.repairErrors(), [])
  assert.deepEqual(s.saveErrors, [])
})
