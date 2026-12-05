// Messages between the watch and the Side Service (SPEC.md, "Messages").
// The watch sends { method, params }. The Side Service answers with data,
// or rejects with a plain error object (see errors.js).

// MENU answer:
//   { title, rev, items: [item], error? }
//   rev: the revision of menu.json (menu.js menuRev). The watch keeps it with
//     the menu (also in the cache) and sends it with STATES and CALL.
//   item: { path, name, type, icon, state?, color?, lead?, on?, confirm?, title?, items? }
//     icon:    row icon name (icons.js)
//     state:   template: the text without emoji; toggle: the raw HA state ("on")
//     color:   template only: 'ok' | 'bad' | 'muted' (from the emoji, emoji.js)
//     lead:    template only: 'lock' | 'lock-open' | 'pause' | '' (from the emoji)
//     on:      toggle only: true if the state is "on"
//     action:  true if a tap sends CALL (tap or template item with a valid
//              tap_action, toggle item with a valid entity)
//     confirm: the confirm text of tap_action (a string), or true if the
//              confirm field is set but is not a text. The watch shows
//              "ťukni 2x" and asks for the second tap.
//   error: set when the menu came but the state template failed. The items
//   then have no state.
// STATES { params: { rev } }: answer { states: { path: { state, color?, lead?, on? } } }
// CALL { params: { path, rev } }: the watch sends the path of the item and
//   the revision of the menu that it shows, never a service name. The Side
//   Service takes the service and the data from its own copy of menu.json
//   (side-handler.js). Answer: { ok: true, item } where item is the state
//   record of the item, read again after the call ({ state, color?, lead?,
//   on? }), or null if the item has no state or the read failed.
//   An error rejects with a plain error object (errors.js).
// STATES and CALL with no rev, or with a rev that is not the one of the menu
// copy of the Side Service, reject with STALE_MENU and send nothing to HA.
// So a menu.json that changed (the Test button, a restart of the Side
// Service, an old watch cache) cannot make a path run a different item.
export const METHODS = {
  MENU: 'MENU',
  STATES: 'STATES',
  CALL: 'CALL'
}

// Timeouts (SPEC.md, "States and errors"). The times fit together like this:
//
//   Side Service, each read fetch (menu GET, POST /api/template): READ_FETCH_MS.
//   A read that gets no answer in time goes on to the second HA address.
//   All reads of one request share READ_BUDGET_MS, so MENU and STATES answer
//   in less than READ_BUDGET_MS, also when both addresses are dead.
//   The watch shows the reason after REASON_MS (MENU 10 s). It still waits for
//   the answer until READ_TIMEOUT_MS (the zml timeout), so a slow answer
//   through the second address is not lost.
//
//   CALL: the watch starts its CALL_TIMEOUT_MS (8 s) timer at the tap, when
//   it gives the request to zml. zml can first wait for its shake with the
//   Side Service (ZML_SHAKE_MS, zml 0.0.38 dist: shakeTimeout 5e3), and the
//   request then goes over Bluetooth (CALL_TRANSFER_MS, an assumption: not
//   measured). The Side Service does not start the service POST later than
//   CALL_SEND_LIMIT_MS after the request came (the menu GET after a Side
//   Service restart can take time). The limit is what is left of the 8 s
//   after the shake and the transfer, so HA gets the POST before the watch
//   shows "Bez odpovede" (if the transfer stays under CALL_TRANSFER_MS).
//   The service POST itself has SERVICE_FETCH_MS. HA can run the service
//   and answer later than 8 s: the watch then shows "Bez odpovede" for a
//   call that HA did. SPEC.md, "States and errors", accepts that: "HA can
//   still do the call after this".
//   The state read after the service POST ends CALL_ANSWER_MARGIN_MS before
//   the 8 s, counted from the time the request came, so the answer can
//   still reach the watch in time. If no time is left, the answer has no item.

// The screen shows the reason when no MENU or STATES answer came in this time.
export const REASON_MS = 10000
// The zml request timeout of MENU and STATES on the watch.
export const READ_TIMEOUT_MS = 15000
// Time that the watch waits for the CALL answer ("Call sent, no answer in 8 s").
export const CALL_TIMEOUT_MS = 8000
// Side Service: one read fetch, and all reads of one request.
export const READ_FETCH_MS = 4000
export const READ_BUDGET_MS = 9000
// zml 0.0.38: the longest wait for the shake before a request goes out.
export const ZML_SHAKE_MS = 5000
// The time for the CALL request to go over Bluetooth (an assumption).
export const CALL_TRANSFER_MS = 1000
// Side Service: the service POST, and the latest time to start it.
export const SERVICE_FETCH_MS = 7000
export const CALL_SEND_LIMIT_MS = CALL_TIMEOUT_MS - ZML_SHAKE_MS - CALL_TRANSFER_MS
// Side Service: the state read after the service POST ends this long before
// CALL_TIMEOUT_MS (counted from the time the request came).
export const CALL_ANSWER_MARGIN_MS = 1500
// Side Service, a toggle with CALL params.on: HA answers the service POST
// before a light reports its new state (seen on the watch: the row showed
// "nezmenené", the light was on). So the state is read again
// every TOGGLE_POLL_MS until it is not params.on, for at most
// TOGGLE_SETTLE_MS after the POST (and never after the read end above).
export const TOGGLE_POLL_MS = 500
export const TOGGLE_SETTLE_MS = 3000
