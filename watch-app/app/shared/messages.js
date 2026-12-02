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

// Time that the watch waits for the MENU answer (SPEC.md, "States and errors": 10 s).
export const MENU_TIMEOUT_MS = 10000
// Time that the watch waits for the STATES answer.
export const STATES_TIMEOUT_MS = 10000
// Time that the watch waits for the CALL answer (SPEC.md, "States and errors":
// "Call sent, no answer in 8 s").
export const CALL_TIMEOUT_MS = 8000
