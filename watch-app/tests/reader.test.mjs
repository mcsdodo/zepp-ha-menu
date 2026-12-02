// The reads of a page (shared/reader.js): one at a time, the reason after
// REASON_MS, abandon() on a Bluetooth drop.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createReader } from '../app/shared/reader.js'
import { REASON_MS, READ_TIMEOUT_MS, READ_BUDGET_MS } from '../app/shared/messages.js'
import { fakeTimers, flush, deferred } from './fake_clock.mjs'

function setup() {
  const timers = fakeTimers()
  const log = []
  const waits = []
  const reader = createReader({
    timers,
    reasonMs: REASON_MS,
    request: (kind) => {
      const d = deferred()
      waits.push({ kind, d })
      return d.promise
    },
    onSlow: (kind) => log.push(['slow', kind]),
    onAnswer: (kind, data) => log.push(['answer', kind, data]),
    onError: (kind, err) => log.push(['error', kind, err])
  })
  return { timers, log, waits, reader }
}

test('the times fit: the Side Service answers before the reason, the watch waits longer', () => {
  assert.equal(REASON_MS, 10000, 'SPEC.md: MENU 10 s')
  assert.ok(READ_BUDGET_MS < REASON_MS)
  assert.ok(READ_TIMEOUT_MS > REASON_MS)
})

test('one read at a time', async () => {
  const { reader, waits, log } = setup()
  assert.equal(reader.start('MENU'), true)
  assert.equal(reader.start('STATES'), false)
  assert.equal(waits.length, 1)
  assert.equal(reader.busy(), true)
  assert.equal(reader.kind(), 'MENU')
  waits[0].d.resolve({ items: [] })
  await flush()
  assert.deepEqual(log, [['answer', 'MENU', { items: [] }]])
  assert.equal(reader.busy(), false)
  assert.equal(reader.start('STATES'), true)
})

test('after REASON_MS: slow, and a late answer still counts', async () => {
  const { reader, waits, log, timers } = setup()
  reader.start('MENU')
  timers.advance(REASON_MS - 1)
  assert.equal(reader.slow(), false)
  timers.advance(1)
  assert.equal(reader.slow(), true)
  assert.deepEqual(log, [['slow', 'MENU']])
  waits[0].d.resolve('late')
  await flush()
  assert.deepEqual(log[1], ['answer', 'MENU', 'late'])
  assert.equal(timers.pending(), 0)
})

test('an error ends the read and clears its timer', async () => {
  const { reader, waits, log, timers } = setup()
  reader.start('STATES')
  waits[0].d.reject({ code: 'NETWORK' })
  await flush()
  assert.deepEqual(log, [['error', 'STATES', { code: 'NETWORK' }]])
  assert.equal(timers.pending(), 0)
})

test('abandon: the old answer is dropped and a new read can start', async () => {
  const { reader, waits, log, timers } = setup()
  reader.start('STATES')
  assert.equal(reader.abandon(), true)
  assert.equal(reader.busy(), false)
  assert.equal(timers.pending(), 0)
  assert.equal(reader.start('STATES'), true)
  waits[0].d.reject({ code: 4 })
  await flush()
  assert.deepEqual(log, [], 'the abandoned read says nothing')
  waits[1].d.resolve('new')
  await flush()
  assert.deepEqual(log, [['answer', 'STATES', 'new']])
})

test('a request that throws is an error', async () => {
  const timers = fakeTimers()
  const log = []
  const reader = createReader({
    timers,
    reasonMs: REASON_MS,
    request: () => {
      throw { code: 2 }
    },
    onSlow: () => {},
    onAnswer: () => {},
    onError: (kind, err) => log.push(err)
  })
  reader.start('MENU')
  await flush()
  assert.deepEqual(log, [{ code: 2 }])
})

test('destroy: no callback and no new read', async () => {
  const { reader, waits, log, timers } = setup()
  reader.start('MENU')
  reader.destroy()
  timers.advance(REASON_MS)
  waits[0].d.resolve('x')
  await flush()
  assert.deepEqual(log, [])
  assert.equal(reader.start('MENU'), false)
})

test('onAnswer gets the start time of the read (row-actions.js clearResults)', async () => {
  const timers = fakeTimers()
  const got = []
  let t = 5000
  const waits = []
  const reader = createReader({
    timers,
    now: () => t,
    reasonMs: REASON_MS,
    request: () => {
      const d = deferred()
      waits.push(d)
      return d.promise
    },
    onSlow: () => {},
    onAnswer: (kind, data, startedAt) => got.push([kind, startedAt]),
    onError: () => {}
  })
  reader.start('STATES')
  t = 9000
  waits[0].resolve({ states: {} })
  await flush()
  assert.deepEqual(got, [['STATES', 5000]])
})
