// The reads of one page: MENU or STATES, one at a time (SPEC.md, "States and
// errors"). Pure logic with injected timers.
//
// Why its own timers: zml 0.0.38 does not reject a waiting request when
// Bluetooth goes away (its loop runs Object.entries over a Map, which gives
// nothing, then clears the handlers; research-messaging.md, section 4). The
// request then rejects only at its zml timeout. So:
//   - after reasonMs with no answer, onSlow() runs (the screen shows the
//     reason), but the read still waits for its answer;
//   - abandon() drops the read at once (Bluetooth lost): its late answer or
//     error is ignored, and a new read can start.
//
// opts:
//   timers: { setTimeout, clearTimeout }
//   request(kind) -> Promise of the answer (kind: 'MENU' | 'STATES')
//   reasonMs
//   now() -> the clock, optional (default Date.now)
//   onSlow(kind), onAnswer(kind, data, startedAt), onError(kind, err)
//   startedAt: the now() time at which the read started.
export function createReader(opts) {
  const timers = opts.timers
  const now = opts.now || (() => Date.now())
  let gen = 0
  let cur = null // { gen, kind, slow, timer }
  let dead = false

  function finish(g) {
    if (dead || !cur || cur.gen !== g) return null
    const c = cur
    timers.clearTimeout(c.timer)
    cur = null
    return c
  }

  // Returns false if a read already waits (no second read).
  function start(kind) {
    if (dead || cur) return false
    gen += 1
    const g = gen
    cur = { gen: g, kind: kind, slow: false, timer: null, at: now() }
    cur.timer = timers.setTimeout(() => {
      if (dead || !cur || cur.gen !== g) return
      cur.slow = true
      opts.onSlow(kind)
    }, opts.reasonMs)
    let p
    try {
      p = opts.request(kind)
    } catch (err) {
      p = Promise.reject(err)
    }
    Promise.resolve(p).then(
      (data) => {
        const c = finish(g)
        if (c) opts.onAnswer(kind, data, c.at)
      },
      (err) => {
        if (finish(g)) opts.onError(kind, err)
      }
    )
    return true
  }

  function abandon() {
    if (!cur) return false
    timers.clearTimeout(cur.timer)
    cur = null
    return true
  }

  return {
    start: start,
    abandon: abandon,
    busy: () => !!cur,
    slow: () => !!(cur && cur.slow),
    kind: () => (cur ? cur.kind : null),
    destroy() {
      abandon()
      dead = true
    }
  }
}
