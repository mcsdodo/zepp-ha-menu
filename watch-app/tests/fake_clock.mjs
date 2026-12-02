// Test helpers: a fake clock with setTimeout and clearTimeout, and a flush
// of the pending promise callbacks. Not a test file (npm test runs *.test.mjs).

// advance(ms) fires the timeouts that are due, in time order.
export function fakeTimers(start = 10000) {
  const t = { time: start, list: new Map(), next: 1 }
  return {
    t,
    setTimeout(fn, ms) {
      const id = t.next++
      t.list.set(id, { at: t.time + ms, fn })
      return id
    },
    clearTimeout(id) {
      t.list.delete(id)
    },
    now: () => t.time,
    advance(ms) {
      const end = t.time + ms
      for (;;) {
        let best = null
        for (const [id, x] of t.list) if (x.at <= end && (!best || x.at < best[1].at)) best = [id, x]
        if (!best) break
        t.list.delete(best[0])
        t.time = best[1].at
        best[1].fn()
      }
      t.time = end
    },
    pending: () => t.list.size
  }
}

export const flush = () => new Promise((r) => setImmediate(r))

// Advances the fake clock in steps until the promise settles. Returns
// { ok, value, error, at } where at is the fake time of the settle.
export async function settle(promise, timers, { step = 100, max = 60000 } = {}) {
  let done = null
  promise.then(
    (value) => (done = { ok: true, value }),
    (error) => (done = { ok: false, error })
  )
  const start = timers.now()
  await flush()
  while (!done && timers.now() - start < max) {
    timers.advance(step)
    await flush()
  }
  if (!done) throw new Error('the promise did not settle in ' + max + ' ms')
  return Object.assign(done, { at: timers.now() - start })
}

// A promise that the test resolves or rejects by hand.
export function deferred() {
  let resolve, reject
  const promise = new Promise((a, b) => {
    resolve = a
    reject = b
  })
  return { promise, resolve, reject }
}
