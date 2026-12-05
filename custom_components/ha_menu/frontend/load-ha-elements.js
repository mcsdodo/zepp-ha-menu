// The load trick of DESIGN.md 11.2: HA defines its form elements only when a
// page of HA needs them. This module loads the automation editor of the config
// panel, which defines them, and the "config" texts that the action editor
// shows (DESIGN.md 11.2, "Spike result"). These are not a public API of HA, so
// all of it is in this one module, and the panel has a plain-field fallback.

export const NEEDED = ['ha-selector', 'ha-code-editor', 'ha-icon', 'ha-switch', 'ha-button', 'ha-dialog', 'ha-sortable']

let loading = null
const state = { tried: false, ok: false, defined: {} }

function within(promise, ms) {
  return Promise.race([promise.then(() => true), new Promise((r) => setTimeout(() => r(false), ms))])
}

// Returns true when the config panel loaded (the elements then come soon).
async function trick(hass) {
  let ok = false
  try {
    // Outside HA (a test page) this element is not there: stop at once.
    if (!(await within(customElements.whenDefined('partial-panel-resolver'), 2000))) return false
    const ppr = document.createElement('partial-panel-resolver')
    ppr.hass = { panels: [{ url_path: 'tmp', component_name: 'config' }] }
    ppr._updateRoutes()
    await ppr.routerOptions.routes.tmp.load()
    await within(customElements.whenDefined('ha-panel-config'), 5000)
    const cpr = document.createElement('ha-panel-config')
    await cpr.routerOptions.routes.automation.load()
    ok = true
  } catch (e) {
    // The fallback handles it: an element that is not defined gives a plain field.
  }
  try {
    if (hass && typeof hass.loadFragmentTranslation === 'function') await hass.loadFragmentTranslation('config')
  } catch (e) {
    // Labels of the action editor may then be empty; the values still work.
  }
  return ok
}

// Runs the trick once and waits up to timeoutMs for the elements.
// Returns {ok, defined: {name: bool}}. localStorage "ha-menu-simple" = "1"
// skips it (the fallback for tests).
export function loadHaElements(hass, timeoutMs = 10000) {
  if (loading) return loading
  loading = (async () => {
    state.tried = true
    if (forcedSimple()) {
      state.ok = false
      for (const n of NEEDED) state.defined[n] = false
      return state
    }
    let ok = false
    await Promise.race([trick(hass).then((r) => { ok = r }), new Promise((r) => setTimeout(r, timeoutMs))])
    // After a failed trick, take only what is defined now.
    const wait = ok ? timeoutMs : 200
    const res = await Promise.all(NEEDED.map((n) => within(customElements.whenDefined(n), wait)))
    NEEDED.forEach((n, i) => { state.defined[n] = res[i] })
    state.ok = res.every(Boolean)
    return state
  })()
  return loading
}

export function forcedSimple() {
  try {
    return globalThis.localStorage && globalThis.localStorage.getItem('ha-menu-simple') === '1'
  } catch (e) {
    return false
  }
}

// True when the element can be used now (and the fallback is not forced).
export function has(name) {
  return !forcedSimple() && !!state.defined[name] && !!customElements.get(name)
}

export function loadState() {
  return state
}
