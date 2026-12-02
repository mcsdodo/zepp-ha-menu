// Messages between the watch and the Side Service (SPEC.md, "Messages").
// The watch sends { method, params }. The Side Service answers with data,
// or rejects with a plain error object (see errors.js).

export const METHODS = {
  MENU: 'MENU' // M1: { title, items: [{ path, name, type, title?, items? }] }
  // M2: STATES. M3: CALL { path }.
}

// Time that the watch waits for the MENU answer (SPEC.md, "States and errors": 10 s).
export const MENU_TIMEOUT_MS = 10000
