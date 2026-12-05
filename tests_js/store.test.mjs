// node --test for frontend/store.js: the save with base_rev (DESIGN.md 11.3)
// against a mock hass.callWS.
// Run: node --test ha-integration/tests_js/*.test.mjs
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
