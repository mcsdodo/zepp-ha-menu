// The action screen that a tap on a card tile opens (SPEC.md, "Shortcut
// card"; ha-integration/DESIGN.md 8.7). The card cannot use Bluetooth, so
// this page of the app sends the CALL. Pure logic with injected timers: the
// page gives the globals, the tests give a fake clock. No @zos imports here.
//
//   start()  the tile tap was tap 1, so the screen opens in the confirm
//            state with a CONFIRM_MS ring: 1 tap left (CARD_TAPS, no
//            confirm) or 2 taps left (CARD_TAPS_CONFIRM).
//   tap()    a tap on the screen or SELECT. In the confirm state it counts
//            only CONFIRM_GAP_MS or more after the tap before (the tile tap
//            for the first one); a tap that counts starts the ring again.
//            The last tap sends CALL with a new request_id (and confirmed:
//            true when the item has a confirm). Other phases: nothing.
//   retry()  in the error phase with retry: sends the same call again, with
//            the same request_id (HA does not run it twice).
//   The end of the ring exits with 'cancel' and no call. The answer gives
//   'done' for CARD_DONE_MS (pending: the text "sent"), then onExit('done');
//   an item with exit gives onExit('home') after EXIT_MS (the page goes to
//   the watch face). CONFIRM (HTTP 428) goes back to the confirm state with
//   1 tap left. An error gives 'error' for CARD_ERROR_MS, or for RETRY_MS
//   with the Retry button for TIMEOUT, NETWORK, BUSY and the zml codes;
//   then onExit('error'). No answer in CALL_TIMEOUT_MS is TIMEOUT; a later
//   answer changes nothing.
//
// opts:
//   timers:    { setTimeout, clearTimeout, now }
//   confirm:   the confirm text of the record, '' for no confirm (2 taps, not 3)
//   name:      the item name: a 428 with no text and no confirm text of the
//              record shows "<name>?" (DESIGN.md 4.6, "Mapping")
//   exit:      the item has exit
//   send(params) -> Promise of the CALL answer { ok, item, pending? }.
//              params: { request_id, confirmed? }; the page adds id, arev,
//              on and ctx.
//   newRequestId() -> a new request id (ctx.js makeRequestId)
//   buzz(kind) optional: 'ok' | 'error' (the haptics option)
//   t:         the text function (i18n.js)
//   onChange() the screen must be drawn again
//   onExit(why) 'done' | 'error' | 'cancel' | 'home'

import { CONFIRM_MS, CONFIRM_GAP_MS, EXIT_MS, canRetry } from './row-actions.js'
import { CALL_TIMEOUT_MS } from './messages.js'
import { errorText, tapMoreText } from './texts.js'

export { findItem } from './list-model.js'

// The card needs one tap more than the app (SPEC.md, "Shortcut card"):
// 2 taps with no confirm, 3 with a confirm. The tile tap is tap 1.
export const CARD_TAPS = 2
export const CARD_TAPS_CONFIRM = 3
export const CARD_DONE_MS = 1500
export const CARD_ERROR_MS = 3000
// The Retry button shows this long (DESIGN.md 8.7, critique I11).
export const RETRY_MS = 5000

export const CARD_PHASES = { confirm: 'confirm', sending: 'sending', done: 'done', error: 'error' }

export function createCardAction(opts) {
  const timers = opts.timers
  const t = opts.t
  let dead = false
  let phase = null
  let left = 0
  let lastTap = 0
  let ringAt = 0
  let timer = null
  let item = null
  let pending = false
  let error = null
  let confirmText = opts.confirm || ''
  let confirmed = !!opts.confirm
  let requestId = ''
  let callId = 0

  function changed() {
    if (!dead) opts.onChange()
  }

  function buzz(kind) {
    if (dead || !opts.buzz) return
    try {
      opts.buzz(kind)
    } catch (e) {
      // a buzz error must not stop the screen
    }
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

  function arm() {
    ringAt = timers.now()
    later(CONFIRM_MS, () => exit('cancel'))
  }

  function done(ans) {
    clearTimer()
    phase = CARD_PHASES.done
    item = ans && ans.item ? ans.item : null
    pending = !!(ans && ans.pending === true)
    buzz('ok')
    if (opts.exit && !pending) later(EXIT_MS, () => exit('home'))
    else later(CARD_DONE_MS, () => exit('done'))
    changed()
  }

  function failed(err) {
    clearTimer()
    const e = err && typeof err === 'object' ? err : { code: 'INTERNAL' }
    if (e.code === 'CONFIRM') {
      // HA asks for a confirm that the card did not show: one more tap.
      phase = CARD_PHASES.confirm
      left = 1
      confirmed = true
      if (typeof e.confirm === 'string' && e.confirm) confirmText = e.confirm
      else if (!confirmText) confirmText = (opts.name || '') + '?'
      lastTap = timers.now()
      arm()
      changed()
      return
    }
    phase = CARD_PHASES.error
    error = e
    buzz('error')
    later(canRetry(e) ? RETRY_MS : CARD_ERROR_MS, () => exit('error'))
    changed()
  }

  function send(id) {
    phase = CARD_PHASES.sending
    requestId = id
    const c = ++callId
    later(CALL_TIMEOUT_MS, () => failed({ code: 'TIMEOUT' }))
    changed()
    const params = { request_id: id }
    if (confirmed) params.confirmed = true
    let p
    try {
      p = Promise.resolve(opts.send(params))
    } catch (e) {
      p = Promise.reject(e)
    }
    p.then(
      (ans) => {
        if (dead || c !== callId || phase !== CARD_PHASES.sending) return
        if (ans && ans.ok) done(ans)
        else failed(ans && ans.error)
      },
      (err) => {
        if (dead || c !== callId || phase !== CARD_PHASES.sending) return
        failed(err)
      }
    )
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
        send(opts.newRequestId())
        return
      }
      arm()
      changed()
    },

    retry() {
      if (dead || phase !== CARD_PHASES.error || !canRetry(error) || !requestId) return false
      send(requestId)
      return true
    },

    // What the screen shows. ringLeft: ms left of the confirm ring.
    view() {
      const v = {
        phase: phase,
        left: left,
        item: item,
        pending: pending,
        error: error,
        retry: phase === CARD_PHASES.error && canRetry(error),
        confirm: confirmText,
        text: '',
        ringLeft: 0,
        ringTotal: CONFIRM_MS,
        requestId: requestId
      }
      if (phase === CARD_PHASES.confirm) {
        v.text = tapMoreText(left, t)
        v.ringLeft = Math.max(0, CONFIRM_MS - (timers.now() - ringAt))
      } else if (phase === CARD_PHASES.sending) {
        v.text = t('sending')
      } else if (phase === CARD_PHASES.done) {
        v.text = t(pending ? 'sent' : 'done')
      } else if (phase === CARD_PHASES.error) {
        v.text = errorText(error, t)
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
