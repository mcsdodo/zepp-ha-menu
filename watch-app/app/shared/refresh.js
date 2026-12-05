// The timed refresh of a list screen (SPEC.md, "States and errors", "Timed
// refresh"; ha-integration/DESIGN.md 8.4, critique I4). Pure logic with
// injected timers. No @zos imports here.
//
// While the home list or a group list shows, the page sends STATES
// REFRESH_MS after the answer (good or bad) of the last read: not on a fixed
// interval, and not while a read waits (reader.js start() refuses a second
// read). A timed read is a background read: it does not clear the row
// results, does not cancel a confirm, and its error shows a strip only after
// 2 failures in a row (link.js afterBackgroundError).
//
// It stops after an error of STOP_CODES, and when Bluetooth is lost (the page
// calls stop()). HA can ban an address after failed logins. It starts again
// after SELECT held, a new page, a good foreground read, or Bluetooth back
// (the page calls start()). The cover, level, select, PIN and history
// screens do not use it.
//
// createRefresh({ timers, onTick, delayMs }):
//   answered(err?)  a read answered (err: its error, if any). Schedules the
//                   next tick, or stops for an error of STOP_CODES.
//   start()         starts again after a stop, and schedules the next tick
//   stop()          no more ticks until start()
//   stopped()       true after stop() or a stop code
//   destroy()
// onTick() runs the background read.

import { REFRESH_MS } from './messages.js'
import { ZML_CODES } from './texts.js'

export const STOP_CODES = [
  'AUTH',
  'NOT_ALLOWED',
  'NO_INTEGRATION',
  'UPDATE_APP',
  'UPDATE_INTEGRATION',
  'NOT_SET_UP',
  'BAD_ADDRESS',
  'BAD_TOKEN'
]

// True for an error after which the timed refresh stops: a code of
// STOP_CODES, or a zml code of a lost Bluetooth (1, 2, 3).
export function stopsRefresh(err) {
  const code = err && typeof err === 'object' ? err.code : undefined
  if (typeof code === 'string') return STOP_CODES.indexOf(code) !== -1
  return code === ZML_CODES.SHAKE_TIME_OUT || code === ZML_CODES.BLE_CLOSE || code === ZML_CODES.APP_CLOSE
}

export function createRefresh({ timers, onTick, delayMs = REFRESH_MS }) {
  let timer = null
  let off = false
  let dead = false

  function clear() {
    if (timer !== null) timers.clearTimeout(timer)
    timer = null
  }

  function schedule() {
    clear()
    if (dead || off) return
    timer = timers.setTimeout(() => {
      timer = null
      if (dead || off) return
      onTick()
    }, delayMs)
  }

  return {
    answered(err) {
      if (dead) return
      if (err && stopsRefresh(err)) {
        off = true
        clear()
        return
      }
      schedule()
    },
    start() {
      if (dead) return
      off = false
      schedule()
    },
    stop() {
      off = true
      clear()
    },
    stopped: () => off,
    pending: () => timer !== null,
    destroy() {
      dead = true
      clear()
    }
  }
}

// A CALL answer wins over an older STATES answer (DESIGN.md 8.4): the page
// keeps, for each id, the time of its last CALL answer. When a STATES answer
// comes, the records of the ids whose CALL answer came after that STATES
// request started are dropped (list-model.js applyStates, skip).
export function createCallClock() {
  const times = new Map()
  return {
    // A CALL answer of id came at time at.
    mark(id, at) {
      times.set(id, at)
    },
    // The ids to skip for a STATES request that started at readStart.
    newerThan(readStart) {
      const out = []
      for (const [id, at] of times) if (at >= readStart) out.push(id)
      return out
    },
    clear() {
      times.clear()
    }
  }
}
