// Messages between the watch and the Side Service (SPEC.md, "Messages";
// ha-integration/DESIGN.md 8.1 and 8.2). The watch sends { method, params }.
// The Side Service answers with data, or rejects with a plain error object
// (errors.js). No @zos imports here.
//
// Every request has params.ctx = { src, wid, app, build } (ctx.js):
//   src: the watch deviceSource, wid: the watch key, app: the app version
//   name, build: the app version code. The Side Service makes the request
//   headers of HA Menu from it (ha-client.js).
//
// MENU { ctx }: the integration answer of GET /api/ha_menu/menu, plus
//   glyph: the code point of icon in the app font, next to each icon of an
//     item and of a chip (no glyph when the name is not in the font)
//   phone: { demo, haptics, screen_on, reset } from the phone settings
// STATES { rev, ctx }: { rev, chips, card, records, phone }, glyph added to
//   each record icon and chip icon. A record replaces the old record of its
//   item whole (list-model.js applyStates).
// CALL { id, arev, request_id, on?, confirmed?, pin?, value?, option?,
//   button?, ctx }: { ok, item, pending? }, glyph added to item.
// HISTORY { id, ctx }: the integration answer of GET /api/ha_menu/history.
// DEMO { on }: writes the phone setting demo. Answer { ok: true }. The watch
//   then sends MENU at once.
//
// An error is { code, message, status?, demo } plus the extra fields of the
// code (errors.js EXTRA_FIELDS). demo is the demo setting now.

export const METHODS = {
  MENU: 'MENU',
  STATES: 'STATES',
  CALL: 'CALL',
  HISTORY: 'HISTORY',
  DEMO: 'DEMO'
}

// The API version of the app, and the oldest integration API that it can
// use (DESIGN.md 14.1). The Side Service sends APP_API in X-HA-Menu-Api.
export const APP_API = 1
export const APP_API_MIN = 1

// Timeouts (DESIGN.md 4.2). The times fit together like this:
//
//   Side Service, each read fetch (menu, states, history, info): READ_FETCH_MS.
//   A read that gets no answer in time goes on to the second HA address.
//   All reads of one request share READ_BUDGET_MS, so MENU and STATES answer
//   in less than READ_BUDGET_MS, also when both addresses are dead.
//   The watch shows the reason after REASON_MS. It still waits for the
//   answer until READ_TIMEOUT_MS (the zml timeout), so a slow answer through
//   the second address is not lost.
//
//   CALL: the watch starts its CALL_TIMEOUT_MS (8 s) timer at the tap, when
//   it gives the request to zml. zml can first wait for its shake with the
//   Side Service (ZML_SHAKE_MS, zml 0.0.38 dist: shakeTimeout 5e3), and the
//   request then goes over Bluetooth (CALL_TRANSFER_MS, an assumption: not
//   measured). The Side Service does not start the POST /call later than
//   CALL_SEND_LIMIT_MS after the request came. It gives HA the rest of the
//   8 s as budget_ms (callBudgetMs), so HA answers (or answers "pending")
//   CALL_ANSWER_MARGIN_MS before the watch timer ends.
//   With no good address yet and 2 addresses, a GET /info picks the address
//   of the POST first (side-handler.js): CALL_PROBE_FETCH_MS for each
//   address, and it ends CALL_PROBE_MARGIN_MS before CALL_SEND_LIMIT_MS.

// The screen shows the reason when no MENU or STATES answer came in this time.
export const REASON_MS = 10000
// The zml request timeout of MENU, STATES and HISTORY on the watch.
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
// Side Service: the fetch timer of POST /call, and the latest time to start it.
export const SERVICE_FETCH_MS = 7000
export const CALL_SEND_LIMIT_MS = CALL_TIMEOUT_MS - ZML_SHAKE_MS - CALL_TRANSFER_MS
// The GET /info that picks the address of a CALL: each fetch, and the time
// that it leaves before CALL_SEND_LIMIT_MS.
export const CALL_PROBE_FETCH_MS = 1000
export const CALL_PROBE_MARGIN_MS = 100
// The CALL answer must leave the phone this long before the 8 s end.
export const CALL_ANSWER_MARGIN_MS = 1500
// The limits of budget_ms (DESIGN.md 4.2).
export const CALL_BUDGET_MIN_MS = 1000
export const CALL_BUDGET_MAX_MS = 6500
// The timed refresh: STATES this long after the answer of the last read
// (DESIGN.md 8.4).
export const REFRESH_MS = 8000

// budget_ms of POST /call: start + CALL_TIMEOUT_MS - CALL_ANSWER_MARGIN_MS -
// now, clamped to CALL_BUDGET_MIN_MS to CALL_BUDGET_MAX_MS. start: the time
// the watch request came to the Side Service.
export function callBudgetMs(start, now) {
  const left = start + CALL_TIMEOUT_MS - CALL_ANSWER_MARGIN_MS - now
  return Math.max(CALL_BUDGET_MIN_MS, Math.min(CALL_BUDGET_MAX_MS, Math.round(left)))
}

// The params of CALL that go to POST /call as they are (DESIGN.md 4.6).
export const CALL_FIELDS = ['id', 'arev', 'request_id', 'on', 'confirmed', 'pin', 'value', 'option', 'button']
