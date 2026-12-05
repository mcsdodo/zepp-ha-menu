// The action screen that a tap on a card tile opens (SPEC.md, "Shortcut
// card", "Tap"; screens.json "card-confirm", "card-done"). The card cannot
// use Bluetooth, so this page of the app sends the CALL. Pure logic with
// injected timers: the page gives the globals, the tests give a fake clock.
// No @zos imports here.
//
//   start()  the tile tap was tap 1, so the screen opens in the confirm
//            state with a CONFIRM_MS ring: 1 tap left (CARD_TAPS, no
//            confirm) or 2 taps left (CARD_TAPS_CONFIRM).
//   tap()    a tap on the screen or SELECT. In the confirm state it counts
//            only CONFIRM_GAP_MS or more after the tap before (the tile tap
//            for the first one); a tap that counts starts the ring again.
//            The last tap sends. Other phases: nothing.
//   The end of the ring exits with 'cancel' and no call. The answer gives
//   'done' for CARD_DONE_MS, an error gives 'error' for CARD_ERROR_MS, then
//   onExit('done' | 'error'). No answer in CALL_TIMEOUT_MS is an error
//   ("Bez odpovede"); a later answer changes nothing.
//
// opts:
//   timers:    { setTimeout, clearTimeout, now }
//   confirm:   the confirm text, '' for no confirm (2 taps, not 3)
//   send()     -> Promise of the CALL answer { ok, item }
//   onChange() the screen must be drawn again
//   onExit(why) go back to the card

import { CONFIRM_MS, CONFIRM_GAP_MS } from './row-actions.js'
import { CALL_TIMEOUT_MS } from './messages.js'
import { errorText, TEXTS } from './texts.js'

// The card needs one tap more than the app (decided by the operator
// 2026-12-05): 2 taps with no confirm, 3 with a confirm. The tile tap is
// tap 1.
export const CARD_TAPS = 2
export const CARD_TAPS_CONFIRM = 3
export const CARD_DONE_MS = 1500
export const CARD_ERROR_MS = 3000

export const CARD_PHASES = { confirm: 'confirm', sending: 'sending', done: 'done', error: 'error' }

// "Ťukni ešte 2x": the taps that are left.
export function tapMoreText(left) {
  return TEXTS.tapMore + left + 'x'
}

// The item at path in a watch menu (also in a group), or null.
export function findItem(menu, path) {
  const walk = (items) => {
    for (const it of items || []) {
      if (!it) continue
      if (it.path === path) return it
      if (it.items) {
        const hit = walk(it.items)
        if (hit) return hit
      }
    }
    return null
  }
  return menu && Array.isArray(menu.items) ? walk(menu.items) : null
}

export function createCardAction(opts) {
  const timers = opts.timers
  let dead = false
  let phase = null
  let left = 0
  let lastTap = 0
  let ringAt = 0
  let timer = null
  let item = null
  let error = ''
  let callId = 0

  function changed() {
    if (!dead) opts.onChange()
  }

  function clearTimer() {
    if (timer !== null) timers.clearTimeout(timer)
    timer = null
  }

  function later(ms, fn) {
    clearTimer()
    timer = timers.setTimeout(() => {
      timer = null
      if (!dead) fn()
    }, ms)
  }

  function exit(why) {
    if (dead) return
    clearTimer()
    opts.onExit(why)
  }

  function finish(next, value) {
    clearTimer()
    phase = next
    if (next === CARD_PHASES.done) {
      item = value || null
      later(CARD_DONE_MS, () => exit('done'))
    } else {
      error = value
      later(CARD_ERROR_MS, () => exit('error'))
    }
    changed()
  }

  function send() {
    phase = CARD_PHASES.sending
    const id = ++callId
    later(CALL_TIMEOUT_MS, () => finish(CARD_PHASES.error, TEXTS.noAnswer))
    changed()
    let p
    try {
      p = Promise.resolve(opts.send())
    } catch (e) {
      p = Promise.reject(e)
    }
    p.then(
      (ans) => {
        if (dead || id !== callId || phase !== CARD_PHASES.sending) return
        if (ans && ans.ok) finish(CARD_PHASES.done, ans.item)
        else finish(CARD_PHASES.error, errorText(ans && ans.error))
      },
      (err) => {
        if (dead || id !== callId || phase !== CARD_PHASES.sending) return
        finish(CARD_PHASES.error, errorText(err))
      }
    )
  }

  function arm() {
    ringAt = timers.now()
    later(CONFIRM_MS, () => exit('cancel'))
  }

  return {
    start() {
      if (dead || phase !== null) return
      phase = CARD_PHASES.confirm
      left = (opts.confirm ? CARD_TAPS_CONFIRM : CARD_TAPS) - 1
      lastTap = timers.now()
      arm()
      changed()
    },

    tap() {
      if (dead || phase !== CARD_PHASES.confirm) return
      const now = timers.now()
      if (now - lastTap < CONFIRM_GAP_MS) return
      lastTap = now
      left -= 1
      if (left <= 0) {
        send()
        return
      }
      arm()
      changed()
    },

    // What the screen shows. ringLeft: ms left of the confirm ring.
    view() {
      const v = { phase: phase, left: left, item: item, error: error, text: '', ringLeft: 0, ringTotal: CONFIRM_MS }
      if (phase === CARD_PHASES.confirm) {
        v.text = tapMoreText(left)
        v.ringLeft = Math.max(0, CONFIRM_MS - (timers.now() - ringAt))
      }
      return v
    },

    animating() {
      return !dead && (phase === CARD_PHASES.confirm || phase === CARD_PHASES.sending)
    },

    destroy() {
      dead = true
      clearTimer()
    }
  }
}
