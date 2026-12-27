// The request handler of the Side Service, without zml and without globals
// (SPEC.md, "Messages"; DESIGN.md 8.1, 8.2).
// app-side/index.js gives it the settings storage and the fetch function.
//
// For each request, in this order:
//   1. DEMO writes the setting demo and answers { ok: true }.
//   2. The settings are read again (a change applies at the next request).
//      Demo on: the answer comes from demo.js, no request leaves the phone.
//   3. No address or no token: NOT_SET_UP. No valid address: BAD_ADDRESS. A
//      token that fails the character check: BAD_TOKEN. Nothing goes to HA.
//   4. The request goes to the integration (ha-client.js).
// Each answer gets glyph next to each icon, and MENU and STATES get the
// phone block. Each error gets demo (the demo setting now). The Side Service
// keeps no menu copy: only goodBase (the address that answered last) and
// the last ctx (for the Settings Test and the support text). A CALL with no
// goodBase and 2 addresses first sends GET /info to pick the address
// (pickCallBase). The CALL after a request that no address answered does the
// same.

import { ERROR_CODES, haError, toPlainError } from './errors.js'
import {
  METHODS,
  APP_API,
  APP_API_MIN,
  CALL_SEND_LIMIT_MS,
  CALL_PROBE_FETCH_MS,
  CALL_PROBE_MARGIN_MS,
  CALL_FIELDS,
  callBudgetMs
} from './messages.js'
import { CLEAR_TEST, SETTINGS_KEYS, readSettings, settingsError, phoneBlock } from './settings.js'
import { createHaClient } from './ha-client.js'
import { baseUrls } from './url.js'
import { itemWithGlyphs, chipsWithGlyphs, recordsWithGlyphs, withGlyph } from './icons.js'
import { createDemo, DEMO_CALL_MS } from './demo.js'
import { runSettingsTest, testSummary } from './settings-test.js'
import { supportText } from './support.js'

// The method names of messages.js. A Set, so that a name of
// Object.prototype (toString, constructor, __proto__) is not a method.
const KNOWN_METHODS = new Set(Object.values(METHODS))

// getItem, setItem: settingsStorage.
// fetch: the Zepp Side Service fetch shape (see ha-client.js).
// timers ({ setTimeout, clearTimeout }), now: optional, for the tests.
export function createRequestHandler({ getItem, setItem, fetch, timers, now }) {
  const clock = now || (() => Date.now())
  const sleepTimers = timers || { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (id) => clearTimeout(id) }
  const sleep = (ms) => new Promise((resolve) => sleepTimers.setTimeout(resolve, ms))
  // The HA address that answered last. A call goes only to it.
  let goodBase = null
  // True after a request that no address answered: the phone can be on another
  // network now, so the next CALL checks the addresses again (pickCallBase).
  let goodBaseFailed = false
  // The last ctx of a watch request: the Settings Test sends its headers.
  let lastCtx = null
  // The reset id of the last request. A new id clears the memory.
  let lastReset = null
  // The demo state lives as long as the Side Service.
  let demo = null
  // The facts of the support text (support.js).
  const support = { ctx: null, integration: null, lastError: null, test: null }

  function write(key, value) {
    if (!setItem) return
    try {
      setItem(key, value)
    } catch (e) {
      // a failed write must not fail the request
    }
  }

  function writeSupport() {
    support.ctx = lastCtx
    const text = supportText(support)
    let old = null
    try {
      old = getItem(SETTINGS_KEYS.supportText)
    } catch (e) {
      old = null
    }
    // Each write is a settings change: write only a new text.
    if (old !== text) write(SETTINGS_KEYS.supportText, text)
  }

  function settingsNow() {
    const s = readSettings(getItem)
    if (lastReset !== null && s.reset !== lastReset) {
      // Reset cache: the Side Service clears its memory (DESIGN.md 8.3).
      goodBase = null
      demo = null
    }
    lastReset = s.reset
    return s
  }

  function client(settings, ctx, base) {
    const opts = { fetch: fetch, settings: settings, ctx: ctx, preferBase: base === undefined ? goodBase : base, now: clock }
    if (timers) opts.timers = timers
    return createHaClient(opts)
  }

  // Keeps the address that answered, also when a later step fails.
  // No address answered: the next CALL checks the addresses again. Not when
  // another request found a new goodBase meanwhile.
  async function withClient(settings, ctx, fn) {
    const before = goodBase
    const ha = client(settings, ctx)
    try {
      return await fn(ha)
    } finally {
      if (ha.lastBase()) {
        goodBase = ha.lastBase()
        goodBaseFailed = false
      } else if (goodBase === before) {
        goodBaseFailed = true
      }
    }
  }

  function paramsOf(req) {
    return req && req.params && typeof req.params === 'object' ? req.params : {}
  }

  // The integration answer of MENU and of the Test: api and api_min against
  // the app (DESIGN.md 8.6).
  function checkApi(ans) {
    if (typeof ans.api === 'number' && ans.api < APP_API_MIN) {
      throw haError(ERROR_CODES.UPDATE_INTEGRATION, { api: ans.api, api_min: ans.api_min })
    }
    if (typeof ans.api_min === 'number' && ans.api_min > APP_API) {
      throw haError(ERROR_CODES.UPDATE_APP, { api: ans.api, api_min: ans.api_min })
    }
  }

  function menuAnswer(ans, settings) {
    if (!ans || !Array.isArray(ans.items)) throw haError(ERROR_CODES.BAD_MENU, { message: 'no items' })
    checkApi(ans)
    const out = Object.assign({}, ans)
    out.items = ans.items.map(itemWithGlyphs)
    out.chips = chipsWithGlyphs(ans.chips)
    out.phone = phoneBlock(settings)
    return out
  }

  function statesAnswer(ans, settings) {
    if (!ans || !ans.records || typeof ans.records !== 'object') {
      throw haError(ERROR_CODES.BAD_MENU, { message: 'no records' })
    }
    return {
      rev: ans.rev,
      chips: chipsWithGlyphs(ans.chips),
      card: ans.card && typeof ans.card === 'object' ? ans.card : {},
      records: recordsWithGlyphs(ans.records),
      phone: phoneBlock(settings)
    }
  }

  function callAnswer(ans) {
    const out = { ok: ans && ans.ok === true, item: ans && ans.item ? withGlyph(ans.item) : null }
    if (ans && ans.pending === true) out.pending = true
    return out
  }

  // The body of POST /call: the fields of the watch, and budget_ms.
  function callBody(params, start) {
    const body = {}
    for (const f of CALL_FIELDS) {
      if (params[f] !== undefined && params[f] !== null) body[f] = params[f]
    }
    body.budget_ms = callBudgetMs(start, clock())
    return body
  }

  async function fromDemo(method, params, settings) {
    if (!demo) demo = createDemo({ now: clock })
    if (method === METHODS.MENU) return menuAnswer(demo.menu(), settings)
    if (method === METHODS.STATES) return statesAnswer(demo.states(params.rev), settings)
    if (method === METHODS.HISTORY) return demo.history(params.id)
    // CALL: the demo state changes at once; the answer comes after DEMO_CALL_MS.
    let ans
    let err = null
    try {
      ans = demo.call(params)
    } catch (e) {
      err = e
    }
    await sleep(DEMO_CALL_MS)
    if (err) throw err
    return callAnswer(ans)
  }

  // A CALL goes to one address only (ha-client.js call): goodBase, else
  // address 1. A new Side Service (for example after a tap on a card tile)
  // has no goodBase. With 2 addresses, a short GET /info then picks the
  // address that answers, so a dead address 1 does not fail each card call.
  // GET /info runs no action, and the POST still goes to one address only.
  // An HTTP answer also names a reachable address. No answer in time:
  // NETWORK, because nothing went to HA (the watch does not hold the row).
  // A goodBase that is no longer in the settings (a new address) counts as
  // no goodBase.
  // After a request with no answer (goodBaseFailed), the same GET /info checks
  // the addresses. If none answers in this short time, the POST still goes to
  // goodBase: it can be slow, not dead.
  async function pickCallBase(settings, ctx, start) {
    const bases = baseUrls(settings)
    const known = goodBase !== null && bases.indexOf(goodBase) !== -1
    if (bases.length < 2 || (known && !goodBaseFailed)) return
    const left = CALL_SEND_LIMIT_MS - CALL_PROBE_MARGIN_MS - (clock() - start)
    if (left <= 0) return
    const opts = { fetch: fetch, settings: settings, ctx: ctx, preferBase: null, now: clock, readMs: CALL_PROBE_FETCH_MS, budgetMs: left }
    if (timers) opts.timers = timers
    const ha = createHaClient(opts)
    try {
      await ha.info()
    } catch (e) {
      // the address that answered counts, also with an error
    }
    if (ha.lastBase()) {
      goodBase = ha.lastBase()
      goodBaseFailed = false
    } else if (!known) {
      throw haError(ERROR_CODES.NETWORK, { message: 'no address answered GET /info' })
    }
  }

  async function fromHa(method, params, settings, ctx, start) {
    if (method === METHODS.CALL) {
      await pickCallBase(settings, ctx, start)
      // The Side Service does not start the POST later than
      // CALL_SEND_LIMIT_MS after the request came (messages.js). Before
      // withClient: nothing was sent, so this says nothing about goodBase.
      if (clock() - start > CALL_SEND_LIMIT_MS) {
        throw haError(ERROR_CODES.TIMEOUT, { message: 'too late to send the call' })
      }
    }
    return withClient(settings, ctx, async (ha) => {
      if (method === METHODS.MENU) {
        const ans = await ha.menu()
        support.integration = { integration: ans.integration, api: ans.api, api_min: ans.api_min }
        return menuAnswer(ans, settings)
      }
      if (method === METHODS.STATES) return statesAnswer(await ha.states(params.rev), settings)
      if (method === METHODS.HISTORY) return ha.history(params.id)
      return callAnswer(await ha.call(callBody(params, start)))
    })
  }

  // Returns a Promise with the answer data. Rejects with a plain error
  // object that has demo (the demo setting now).
  async function handle(req) {
    const start = clock()
    const method = req && req.method
    const params = paramsOf(req)
    if (params.ctx && typeof params.ctx === 'object') lastCtx = params.ctx
    let settings = null
    try {
      if (method === METHODS.DEMO) {
        write(CLEAR_TEST[0], CLEAR_TEST[1])
        write(SETTINGS_KEYS.demo, params.on === true ? '1' : '0')
        return { ok: true }
      }
      if (!KNOWN_METHODS.has(method)) {
        throw haError(ERROR_CODES.UNKNOWN_METHOD, { message: 'unknown method ' + String(method) })
      }
      settings = settingsNow()
      if (settings.demo) return await fromDemo(method, params, settings)
      const bad = settingsError(settings)
      if (bad) throw haError(bad)
      return await fromHa(method, params, settings, params.ctx, start)
    } catch (err) {
      const e = toPlainError(err)
      e.demo = settings ? !!settings.demo : readSettings(getItem).demo
      // A failed request writes the support text. An error of the demo
      // does not: no request went to HA.
      if (!settings || !settings.demo) {
        support.lastError = { code: e.code }
        if (typeof e.status === 'number') support.lastError.status = e.status
        writeSupport()
      }
      throw e
    }
  }

  // The Test button of the Settings App (settings-test.js). Writes the
  // support text too. Demo on: the answer comes from the demo menu, as for
  // MENU, and no request leaves the phone (SPEC.md, "Side Service"). The
  // support text does not change: no request went to HA.
  async function test() {
    const settings = settingsNow()
    if (settings.demo) {
      if (!demo) demo = createDemo({ now: clock })
      const menu = demo.menu()
      const count = Array.isArray(menu.items) ? menu.items.length : 0
      return { lines: [], last: { ok: true, count: count }, info: null, demo: true }
    }
    const result = await runSettingsTest(settings, (base) => client(settings, lastCtx, base))
    if (result.info) {
      support.integration = { integration: result.info.integration, api: result.info.api, api_min: result.info.api_min }
    }
    support.test = testSummary(result)
    if (result.last && !result.last.ok) {
      support.lastError = { code: result.last.code }
      if (typeof result.last.status === 'number') support.lastError.status = result.last.status
    }
    writeSupport()
    return result
  }

  return { handle: handle, test: test }
}
