// Key navigation of a list screen (SPEC.md, "Keys and gestures"). Pure logic:
// the page maps the @zos/interaction constants to the names below and draws
// the focus ring in onFocus.
//
//   UP / DOWN click   move the ring to the previous / next row; the first
//                     press puts it on the first row. At an end the ring goes
//                     round to the other end.
//   UP / DOWN held    the ring moves fast (one row each FAST_MS) until the key
//                     is released or the ring reaches an end.
//   SELECT click      act on the row with the ring, as a tap. No ring: nothing.
//   SELECT held       refresh the states.
//   BACK              not handled: the system default stays (go back, or
//                     close the app on the home page).
//
// Keys: 'up' | 'down' | 'select' | 'back' | 'other'.
// Events: 'click' | 'long' | 'press' | 'release' | 'double' | 'other'.
// handle() returns true to skip the system default of the key, else false.

export const FAST_MS = 150
// A SELECT click that comes this soon after a SELECT long press is not a
// row action. Not verified: if the watch sends a click after a long press.
export const LONG_CLICK_GUARD_MS = 1500

// opts:
//   getCount():    the number of rows now
//   onFocus(index) draw the ring on row index and scroll to it
//   onSelect(index)
//   onRefresh()
//   timers:        { setInterval, clearInterval, now } (the page gives the
//                  globals; tests give fakes)
export function createKeyNav(opts) {
  const timers = opts.timers
  let index = -1
  let fastTimer = null
  let guardUntil = 0

  function count() {
    const n = opts.getCount()
    return typeof n === 'number' && n > 0 ? n : 0
  }

  // Returns true if the ring moved.
  function move(dir, wrap) {
    const n = count()
    if (n === 0) return false
    let next
    if (index < 0 || index >= n) {
      next = 0
    } else {
      next = index + dir
      if (next < 0 || next >= n) {
        if (!wrap) return false
        next = dir > 0 ? 0 : n - 1
      }
    }
    if (next === index) return false
    index = next
    opts.onFocus(index)
    return true
  }

  function stopFast() {
    if (fastTimer !== null) {
      timers.clearInterval(fastTimer)
      fastTimer = null
      return true
    }
    return false
  }

  function startFast(dir) {
    stopFast()
    if (!move(dir, false)) return
    let steps = 0
    fastTimer = timers.setInterval(() => {
      steps += 1
      // count() bounds the steps, so the timer stops even if no release comes
      if (steps > count() || !move(dir, false)) stopFast()
    }, FAST_MS)
  }

  function handle(key, event) {
    if (key === 'up' || key === 'down') {
      const dir = key === 'up' ? -1 : 1
      if (event === 'click') {
        stopFast()
        move(dir, true)
        return true
      }
      if (event === 'long') {
        startFast(dir)
        return true
      }
      if (event === 'release') return stopFast()
      return false
    }
    if (key === 'select') {
      if (event === 'long') {
        stopFast()
        guardUntil = timers.now() + LONG_CLICK_GUARD_MS
        opts.onRefresh()
        return true
      }
      if (event === 'click') {
        stopFast()
        if (timers.now() < guardUntil) {
          guardUntil = 0
          return true
        }
        if (index >= 0 && index < count()) opts.onSelect(index)
        return true
      }
      return false
    }
    // BACK and other keys: the system default.
    return false
  }

  return {
    handle: handle,
    // The row with the ring, or -1.
    get index() {
      return index
    },
    // Put the ring on a row (after a redraw), or -1 for no ring.
    setIndex(i) {
      index = typeof i === 'number' && i >= 0 && i < count() ? i : -1
    },
    stop: stopFast
  }
}
