// shared/refresh.js: the timed refresh of DESIGN.md 8.4.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createRefresh, createCallClock, stopsRefresh, STOP_CODES } from '../app/shared/refresh.js'
import { REFRESH_MS } from '../app/shared/messages.js'
import { applyStates, findItem } from '../app/shared/list-model.js'
import { fakeTimers } from './fake_clock.mjs'
import * as fx from './fixtures/answers.mjs'

function setup() {
  const timers = fakeTimers()
  const ticks = []
  const r = createRefresh({ timers, onTick: () => ticks.push(timers.now()) })
  return { timers, ticks, r }
}

test('STATES 8 s after each answer, not on a fixed interval', () => {
  const s = setup()
  s.r.start()
  s.timers.advance(REFRESH_MS)
  assert.equal(s.ticks.length, 1)
  // the read takes 3 s: the next tick is 8 s after its answer
  s.timers.advance(3000)
  s.r.answered()
  s.timers.advance(REFRESH_MS - 1)
  assert.equal(s.ticks.length, 1)
  s.timers.advance(1)
  assert.equal(s.ticks.length, 2)
  // no answer: no next tick
  s.timers.advance(60000)
  assert.equal(s.ticks.length, 2)
})

test('a bad answer also schedules the next tick, except the stop codes', () => {
  const s = setup()
  s.r.answered({ code: 'NETWORK' })
  s.timers.advance(REFRESH_MS)
  assert.equal(s.ticks.length, 1)
  for (const code of STOP_CODES) {
    const x = setup()
    x.r.answered({ code })
    assert.equal(x.r.stopped(), true, code)
    x.timers.advance(60000)
    assert.equal(x.ticks.length, 0, code)
  }
})

test('stop on lost Bluetooth; start again after SELECT held, a new page or a good read', () => {
  const s = setup()
  s.r.answered()
  s.r.stop()
  s.timers.advance(60000)
  assert.equal(s.ticks.length, 0)
  s.r.answered()
  s.timers.advance(60000)
  assert.equal(s.ticks.length, 0, 'answered() does not start a stopped refresh')
  s.r.start()
  s.timers.advance(REFRESH_MS)
  assert.equal(s.ticks.length, 1)
  s.r.destroy()
  s.r.start()
  s.timers.advance(60000)
  assert.equal(s.ticks.length, 1)
})

test('stopsRefresh: the codes of 8.4 and the Bluetooth zml codes', () => {
  assert.deepEqual(STOP_CODES.slice().sort(), ['AUTH', 'BAD_ADDRESS', 'BAD_TOKEN', 'NOT_ALLOWED', 'NOT_SET_UP', 'NO_INTEGRATION', 'UPDATE_APP', 'UPDATE_INTEGRATION'])
  assert.equal(stopsRefresh({ code: 2 }), true)
  assert.equal(stopsRefresh({ code: 4 }), false)
  assert.equal(stopsRefresh({ code: 'TIMEOUT' }), false)
  assert.equal(stopsRefresh({ code: 'HTTP', status: 403 }), false)
  assert.equal(stopsRefresh(null), false)
})

test('a CALL answer wins over an older STATES answer', () => {
  const clock = createCallClock()
  const readStart = 1000
  clock.mark('m2x1bb', 1500) // the CALL answer came after the STATES request started
  clock.mark('a1z9ii', 900) // before
  const skip = clock.newerThan(readStart)
  assert.deepEqual(skip, ['m2x1bb'])
  const menu = applyStates(fx.menu(), {
    records: {
      m2x1bb: { state: '', raw: 'locked', color: 'ok', mark: 'lock', icon: 'door', on: true },
      a1z9ii: { state: '', raw: 'off', color: 'muted', mark: '', icon: 'lightbulb', on: false }
    }
  }, skip)
  assert.equal(findItem(menu, 'a1z9ii').on, false)
  assert.equal(findItem(menu, 'm2x1bb').raw, 'locked', 'the CALL record stays (the fixture value)')
})
