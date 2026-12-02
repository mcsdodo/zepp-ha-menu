import { push, back } from '@zos/router'
import { log as Logger } from '@zos/utils'
import {
  Vibrator,
  VIBRATOR_SCENE_SHORT_MIDDLE,
  VIBRATOR_SCENE_SHORT_STRONG,
  VIBRATOR_SCENE_DURATION
} from '@zos/sensor'

import { createListView, showFatal } from './list-view.js'
import { bindKeys } from './keys.js'
import { readCache, writeCache, phoneConnected } from './cache-store.js'
import { createKeyNav } from '../../shared/key-nav.js'
import { buildScreen, applyStates, screenShape, carryStates } from '../../shared/list-model.js'
import { createRowActions, displayRow, BLOCKED_ANSWER } from '../../shared/row-actions.js'
import { createReader } from '../../shared/reader.js'
import {
  initialLink,
  afterGood,
  afterMenuNoStates,
  afterError,
  afterBle,
  afterCall,
  afterCallError,
  callErrorStrip,
  isStale,
  headOf
} from '../../shared/link.js'
import { METHODS, REASON_MS, READ_TIMEOUT_MS, CALL_TIMEOUT_MS } from '../../shared/messages.js'
import { ERROR_CODES } from '../../shared/errors.js'
import { TEXTS } from '../../shared/texts.js'

const logger = Logger.getLogger('ha-menu')

// The rows with a spinner or a countdown ring, the first start spinner and
// a blinking strip are drawn again this often.
const ANIM_MS = 100
// The age under the title and the Bluetooth state are checked this often.
const CLOCK_MS = 5000

// The buzz of a tap, of a good result and of an error (SPEC.md, "States and
// errors"; scenes from the Vibrator doc: SHORT_MIDDLE and SHORT_STRONG are
// 20 ms, DURATION is 600 ms). start({ mode }) is the form that the doc and
// the typings agree on. stop() first, as ha-zepp does, so a new buzz is not
// lost behind a running one.
function makeBuzzer() {
  let vibrator = null
  try {
    vibrator = new Vibrator()
  } catch (e) {
    vibrator = null
  }
  const modes = { tap: VIBRATOR_SCENE_SHORT_MIDDLE, ok: VIBRATOR_SCENE_SHORT_STRONG, error: VIBRATOR_SCENE_DURATION }
  return (kind) => {
    if (!vibrator) return
    try {
      vibrator.stop()
      vibrator.start({ mode: modes[kind] })
    } catch (e) {
      // a buzz error must not stop the action
    }
  }
}

export const GROUP_PAGE = 'page/group/index.page'

// The app session state lives in the app globalData, because the router
// destroys a page on push and builds it again on back (router.md):
//   menu: the MENU answer with the later states merged in
//   link: the connection state (shared/link.js): the age, the strip
// At the first page of the session, both come from the localStorage cache.
function store() {
  const st = getApp()._options.globalData
  if (!st.booted) {
    st.booted = true
    const cache = readCache()
    st.menu = cache ? cache.menu : null
    st.link = initialLink(cache)
  }
  return st
}

// The group path from the router params: a JSON string {"path": "4"}, or an
// object. '' for the home screen.
export function groupPathOf(params) {
  if (!params) return ''
  let p = params
  if (typeof params === 'string') {
    try {
      p = JSON.parse(params)
    } catch (e) {
      return ''
    }
  }
  return p && typeof p.path === 'string' ? p.path : ''
}

function messageOf(e) {
  return e && e.message ? String(e.message) : String(e)
}

// The page options of a list screen, for Page(BasePage(...)).
// home: true for the home screen (no back button, path ''), false for a group
// screen (path from the router params).
export function listPage({ home }) {
  return {
    onInit(params) {
      // One object per page instance. Callbacks of an old instance (a late
      // answer, a timer) see life.dead and do nothing. BasePage shares the
      // state object between instances, so the page does not use it for this.
      this.life = { dead: false }
      this.groupPath = home ? '' : groupPathOf(params)
      this.view = null
      this.nav = null
      this.screen = null
      this.actions = null
      this.reader = null
      this.ticker = null
      this.clock = null
      this.anim = false
      this.blinkAt = null
      this.pageError = ''
      this.connected = true
    },

    build() {
      const life = this.life
      try {
        const st = store()
        const buzz = makeBuzzer()
        const timers = {
          setTimeout: (fn, ms) => setTimeout(fn, ms),
          clearTimeout: (id) => clearTimeout(id),
          now: () => Date.now()
        }
        // One counter for the row actions and the reader: a read ends the
        // wait of a "Bez odpovede" row only if it started after the timeout
        // (row-actions.js clearResults). A counter, not the clock: the clock
        // can move back.
        let marks = 0
        const mark = () => ++marks
        this.actions = createRowActions({
          timers: timers,
          mark: mark,
          // CALL sends the path and the menu revision, never a service name
          // (SPEC.md, "The watch sends no service names"; messages.js).
          send: (path) => {
            const rev = st.menu ? st.menu.rev : undefined
            return this.request({ method: METHODS.CALL, params: { path: path, rev: rev } }, { timeout: CALL_TIMEOUT_MS }).then(
              (ans) => {
                // A new menu came while the call was out: the path can be
                // another row now, so the item of the answer is not used.
                if (ans && ans.item && (!st.menu || st.menu.rev !== rev)) return Object.assign({}, ans, { item: null })
                return ans
              },
              (err) => {
                if (life.dead) throw err
                st.link = afterCallError(st.link, err)
                if (callErrorStrip(err)) {
                  // Every call fails (a bad token, no route to HA, no
                  // Bluetooth): the strip, not a row error. A read starts,
                  // so that a good answer ends the strip.
                  this.actions.cancelConfirm()
                  this.blinkAt = Date.now()
                  this.redraw()
                  this.read()
                  return BLOCKED_ANSWER
                }
                // The menu of the watch is old: read MENU again.
                if (isStale(err)) this.readMenu()
                throw err
              }
            )
          },
          buzz: buzz,
          onChange: () => this.redraw(),
          // No answer: HA can still do the call. Read the states at once;
          // the row sends nothing until they come (row-actions.js).
          onNoAnswer: () => {
            if (!life.dead) this.read()
          },
          onResult: (path, item) => {
            const states = {}
            states[path] = item
            st.menu = applyStates(st.menu, states)
            // One item is new; the others are as old as before (link.js).
            st.link = afterCall(st.link, Date.now())
            writeCache(st.menu, st.link.at)
          }
        })
        this.reader = createReader({
          timers: timers,
          // STATES sends the menu revision (messages.js); MENU sends nothing.
          request: (kind) => {
            const req = { method: kind }
            if (kind === METHODS.STATES) req.params = { rev: st.menu ? st.menu.rev : undefined }
            return this.request(req, { timeout: READ_TIMEOUT_MS })
          },
          now: mark,
          reasonMs: REASON_MS,
          onSlow: () => this.onSlow(),
          onAnswer: (kind, data, startedAt) => this.onRead(kind, data, startedAt),
          onError: (kind, err) => this.onReadError(err)
        })
        this.view = createListView({
          back: !home,
          onBack: () => back(),
          onRowTap: (i) => this.act(i, 'touch'),
          onScroll: (y) => {
            if (!life.dead && this.actions) this.actions.onScroll(y)
          },
          onScrollSet: (y) => {
            if (!life.dead && this.actions) this.actions.setScroll(y)
          }
        })
        this.nav = createKeyNav({
          getCount: () => (this.view ? this.view.rowCount() : 0),
          onFocus: (i) => {
            // A key move of the ring cancels a confirm (screens.json "confirm").
            this.actions.cancelConfirm()
            this.view.focus(i)
            this.actions.setScroll(this.view.scrollY())
          },
          onSelect: (i) => this.act(i, 'key'),
          // SELECT held: read again. Also the way out of a strip.
          onRefresh: () => this.read(),
          timers: {
            setInterval: (fn, ms) => setInterval(fn, ms),
            clearInterval: (id) => clearInterval(id),
            now: () => Date.now()
          }
        })
        bindKeys(this.nav, () => life.dead, (e) => this.showError(e))
        this.connected = phoneConnected()
        if (!this.connected) st.link = afterBle(st.link, false)
        this.clock = setInterval(() => {
          if (life.dead) return
          this.setConnected(phoneConnected())
          this.redraw()
        }, CLOCK_MS)
        this.show()
        this.read()
      } catch (e) {
        this.showError(e)
      }
    },

    onDestroy() {
      this.life.dead = true
      // No answer and no timer of this page acts on the screen after this
      // point (only the item of a CALL that was sending goes to onResult)
      // (research.md: AmazHA 0.12.5, blank or doubled home screen).
      if (this.actions) this.actions.destroy()
      if (this.reader) this.reader.destroy()
      this.stopTicker()
      if (this.clock !== null) {
        clearInterval(this.clock)
        this.clock = null
      }
      if (this.nav) this.nav.stop()
      if (this.view) this.view.destroy()
    },

    // zml page hook (zml page-plugin.js, also in the 0.0.38 dist): the
    // Bluetooth state changed. The clock checks connectStatus() too.
    onBleChanged(status) {
      this.setConnected(status !== false)
    },

    setConnected(connected) {
      if (this.life.dead || !this.reader || connected === this.connected) return
      this.connected = connected
      const st = store()
      try {
        st.link = afterBle(st.link, connected)
        if (!connected) {
          // zml does not reject a waiting request when Bluetooth goes away.
          this.reader.abandon()
          this.actions.cancelConfirm()
          this.show()
        } else {
          this.show()
          this.read()
        }
      } catch (e) {
        this.showError(e)
      }
    },

    // Draws the screen again (a row action changed, a timer).
    redraw() {
      if (this.life.dead || !this.view) return
      try {
        this.show()
      } catch (e) {
        this.showError(e)
      }
    },

    // One interval for all moving parts, only while one shows.
    syncTicker() {
      const need = !this.life.dead && ((!!this.actions && this.actions.animating()) || this.anim)
      if (need && this.ticker === null) {
        const life = this.life
        this.ticker = setInterval(() => {
          if (life.dead) return
          this.redraw()
        }, ANIM_MS)
      } else if (!need) {
        this.stopTicker()
      }
    },

    stopTicker() {
      if (this.ticker !== null) {
        clearInterval(this.ticker)
        this.ticker = null
      }
    },

    // Nobody sees the logs during development, so an error in the page code
    // goes to the screen (research.md: AmazHA 0.12.7, "A screen that fails to
    // open now says so, instead of going black"). With no view, a plain text.
    showError(e) {
      logger.log('page error: ' + messageOf(e))
      this.pageError = TEXTS.error + ': ' + messageOf(e)
      try {
        if (this.view) this.view.setNote(this.pageError, true)
        else showFatal(this.pageError)
      } catch (e2) {
        showFatal(this.pageError)
      }
    },

    // Draws the head (strip, note, dim) and the rows from the menu in
    // globalData, with the state of the row actions on top.
    show() {
      const st = store()
      const now = Date.now()
      const head = headOf(
        st.link,
        {
          hasMenu: !!st.menu,
          loading: !!this.reader && this.reader.busy(),
          slow: !!this.reader && this.reader.slow(),
          blinkAt: this.blinkAt,
          pageError: this.pageError
        },
        now
      )
      this.view.setHead(head, now)
      this.anim = head.animating || head.spinner
      if (!st.menu) {
        // First start with no cache (screens.json "loading").
        this.screen = null
        this.view.setTitle(TEXTS.appName)
        this.view.setScreen(null)
        this.view.setStatus('')
        this.view.setLoading(head.spinner, now)
        this.syncTicker()
        return
      }
      this.view.setLoading(false)
      const screen = buildScreen(st.menu, this.groupPath)
      this.screen = screen
      if (!screen) {
        this.view.setScreen(null)
        this.view.setTitle('')
        this.view.setStatus(this.groupPath ? TEXTS.badMenu : TEXTS.emptyMenu)
        this.syncTicker()
        return
      }
      this.view.setTitle(screen.title)
      this.view.setStatus(screen.rows.length ? '' : TEXTS.emptyMenu)
      const actions = this.actions
      const shown = {
        title: screen.title,
        rows: screen.rows.map((row) => displayRow(row, actions ? actions.view(row.path) : null)),
        // The shape of the rows without the action states, so that an
        // action does not build the rows again (the ring stays).
        shape: screenShape(screen)
      }
      if (this.view.setScreen(shown, now)) {
        // New rows: the ring goes away, the keys start again from no ring.
        this.nav.setIndex(-1)
      }
      this.syncTicker()
    },

    // MENU at the first read of the app session (a cached menu can be old:
    // menu.json can have changed), else STATES (one template request).
    read() {
      if (this.life.dead || !this.reader) return
      const st = store()
      try {
        if (!phoneConnected()) {
          // zml would reject at once with 'ble disconnect'; the strip says it.
          this.connected = false
          st.link = afterBle(st.link, false)
          this.actions.cancelConfirm()
          this.show()
          return
        }
        const kind = st.menu && st.link.menuLoaded ? METHODS.STATES : METHODS.MENU
        if (this.reader.start(kind)) this.show()
      } catch (e) {
        this.showError(e)
      }
    },

    // The Side Service has another menu.json (STALE_MENU): MENU now. A STATES
    // read that waits is dropped (its answer has no use).
    readMenu() {
      if (this.life.dead || !this.reader) return
      const st = store()
      st.link = Object.assign({}, st.link, { menuLoaded: false })
      if (this.reader.busy() && this.reader.kind() === METHODS.STATES) this.reader.abandon()
      this.read()
    },

    // startedAt: the time at which the read started (reader.js).
    onRead(kind, data, startedAt) {
      if (this.life.dead) return
      const st = store()
      try {
        const now = Date.now()
        if (kind === METHODS.MENU) {
          if (!data || !Array.isArray(data.items)) {
            this.onReadError({ code: ERROR_CODES.BAD_MENU, message: 'no items' })
            return
          }
          const menu = Object.assign({}, data)
          const error = menu.error
          delete menu.error
          if (error) {
            // The rows came, the states not: keep the old states, with their age.
            st.menu = carryStates(menu, st.menu)
            st.link = afterMenuNoStates(st.link, error, phoneConnected())
          } else {
            st.menu = menu
            st.link = afterGood(st.link, now, true)
          }
        } else {
          if (!data || !data.states || typeof data.states !== 'object') {
            // Not a full answer: the age must stay.
            this.onReadError({ code: ERROR_CODES.BAD_BODY, message: 'no states' })
            return
          }
          st.menu = applyStates(st.menu, data.states)
          st.link = afterGood(st.link, now, false)
        }
        // A good read ends the error and "nezmenené" rows (screens.json "error").
        // A "Bez odpovede" row needs a read that started after its timeout.
        this.actions.clearResults(startedAt)
        if (st.link.strip) this.actions.cancelConfirm()
        writeCache(st.menu, st.link.at)
        this.show()
        // onNoAnswer found a read that was already running: read once more,
        // so that the wait ends.
        if (this.actions.waiting()) this.read()
      } catch (e) {
        this.showError(e)
      }
    },

    onReadError(err) {
      if (this.life.dead) return
      const st = store()
      try {
        logger.log('read failed: ' + (err && err.code))
        st.link = afterError(st.link, err, phoneConnected())
        if (st.link.strip) this.actions.cancelConfirm()
        this.show()
        // STATES of an old menu (STALE_MENU): MENU now (afterError cleared
        // menuLoaded). A MENU never gives STALE_MENU, so this cannot loop.
        if (isStale(err)) this.read()
      } catch (e) {
        this.showError(e)
      }
    },

    // REASON_MS with no answer. With no Bluetooth: the phone strip, and the
    // read is dropped (zml would wait until its own timeout). Else the note
    // says "Bez odpovede" and the read still waits.
    onSlow() {
      if (this.life.dead) return
      try {
        if (!phoneConnected()) {
          this.connected = false
          this.reader.abandon()
          store().link = afterBle(store().link, false)
          this.actions.cancelConfirm()
        }
        this.show()
      } catch (e) {
        this.showError(e)
      }
    },

    // A tap on row i (source 'touch'), or SELECT on the row with the ring
    // (source 'key'). shared/row-actions.js does the buzz, the confirm and
    // the CALL. With a strip, a tap sends nothing: a short buzz and the
    // strip blinks (screens.json "offline").
    act(i, source) {
      try {
        if (this.life.dead) return
        const row = this.screen && this.screen.rows[i]
        if (!row || !this.actions) return
        const st = store()
        const blocked = !!st.menu && !!st.link.strip
        const r = this.actions.tap(row, source, blocked)
        if (r === 'open') {
          push({ url: GROUP_PAGE, params: JSON.stringify({ path: row.path }) })
        } else if (r === 'blocked') {
          this.blinkAt = Date.now()
          this.show()
        }
      } catch (e) {
        this.showError(e)
      }
    }
  }
}
