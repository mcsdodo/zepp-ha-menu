// Messages between the watch and the Side Service (SPEC.md, "Messages").
// The watch sends { method, params }. The Side Service answers with data,
// or rejects with a plain error object (see errors.js).

// MENU answer:
//   { title, items: [item], error? }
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
// STATES answer: { states: { path: { state, color?, lead?, on? } } }
// CALL { params: { path } }: the watch sends only the path of the item. The
//   Side Service takes the service and the data from its own copy of
//   menu.json (side-handler.js). Answer: { ok: true, item } where item is the
//   state record of the item, read again after the call ({ state, color?,
//   lead?, on? }), or null if the item has no state or the read failed.
//   An error rejects with a plain error object (errors.js).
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
//   CALL: the watch waits CALL_TIMEOUT_MS (8 s). The Side Service does not
//   start the service POST later than CALL_SEND_LIMIT_MS after the request
//   came (the menu GET after a Side Service restart can take time), so the
//   door does not open after the watch shows "Bez odpovede". The service POST
//   itself has SERVICE_FETCH_MS.

// The screen shows the reason when no MENU or STATES answer came in this time.
export const REASON_MS = 10000
// The zml request timeout of MENU and STATES on the watch.
export const READ_TIMEOUT_MS = 15000
// Time that the watch waits for the CALL answer ("Call sent, no answer in 8 s").
export const CALL_TIMEOUT_MS = 8000
// Side Service: one read fetch, and all reads of one request.
export const READ_FETCH_MS = 4000
export const READ_BUDGET_MS = 9000
// Side Service: the service POST, and the latest time to start it.
export const SERVICE_FETCH_MS = 7000
export const CALL_SEND_LIMIT_MS = 5000
