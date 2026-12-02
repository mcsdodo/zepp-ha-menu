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
//     confirm: tap_action has a confirm text (the watch shows "ťukni 2x")
//   error: set when the menu came but the state template failed. The items
//   then have no state.
// STATES answer: { states: { path: { state, color?, lead?, on? } } }
export const METHODS = {
  MENU: 'MENU',
  STATES: 'STATES'
  // M3: CALL { path }.
}

// Time that the watch waits for the MENU answer (SPEC.md, "States and errors": 10 s).
export const MENU_TIMEOUT_MS = 10000
// Time that the watch waits for the STATES answer.
export const STATES_TIMEOUT_MS = 10000
