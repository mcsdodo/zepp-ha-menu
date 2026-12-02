import { push, back } from '@zos/router'
import { log as Logger } from '@zos/utils'
import {
  Vibrator,
  VIBRATOR_SCENE_SHORT_MIDDLE,
  VIBRATOR_SCENE_SHORT_STRONG,
  VIBRATOR_SCENE_DURATION
} from '@zos/sensor'

import { createListView } from './list-view.js'
import { bindKeys } from './keys.js'
import { createKeyNav } from '../../shared/key-nav.js'
import { buildScreen, applyStates, screenShape } from '../../shared/list-model.js'
import { createRowActions, displayRow } from '../../shared/row-actions.js'
import { METHODS, MENU_TIMEOUT_MS, STATES_TIMEOUT_MS, CALL_TIMEOUT_MS } from '../../shared/messages.js'
import { TEXTS, errorText } from '../../shared/texts.js'

const logger = Logger.getLogger('ha-menu')

// The rows with a spinner or a countdown ring are drawn again this often.
const ANIM_MS = 100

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

// The menu of the app session: the MENU answer with the later STATES merged
// in. It lives in the app globalData, because the router destroys a page on
// push and builds it again on back (router.md). M4 adds the localStorage cache.
function store() {
  return getApp()._options.globalData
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
      this.busy = false
      this.actions = null
      this.ticker = null
    },

    build() {
      const life = this.life
      try {
        const buzz = makeBuzzer()
        this.actions = createRowActions({
          timers: {
            setTimeout: (fn, ms) => setTimeout(fn, ms),
            clearTimeout: (id) => clearTimeout(id),
            now: () => Date.now()
          },
          // CALL sends only the path (SPEC.md, "The watch sends no service names").
          send: (path) => this.request({ method: METHODS.CALL, params: { path: path } }, { timeout: CALL_TIMEOUT_MS }),
          buzz: buzz,
          onChange: () => this.redraw(),
          onResult: (path, item) => {
            const states = {}
            states[path] = item
            store().menu = applyStates(store().menu, states)
          }
        })
        this.view = createListView({
          back: !home,
          onBack: () => back(),
          onRowTap: (i) => this.act(i, 'touch'),
          onScroll: (y) => {
            if (!life.dead && this.actions) this.actions.onScroll(y)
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
          onRefresh: () => this.refresh(),
          timers: {
            setInterval: (fn, ms) => setInterval(fn, ms),
            clearInterval: (id) => clearInterval(id),
            now: () => Date.now()
          }
        })
        bindKeys(this.nav, () => life.dead, (e) => this.showError(e))
        if (store().menu) {
          this.show()
          this.refresh()
        } else {
          this.view.setStatus(TEXTS.loading)
          this.loadMenu()
        }
      } catch (e) {
        this.showError(e)
      }
    },

    onDestroy() {
      this.life.dead = true
      // No answer and no timer of this page acts after this point
      // (research.md: AmazHA 0.12.5, blank or doubled home screen).
      if (this.actions) this.actions.destroy()
      this.stopTicker()
      if (this.nav) this.nav.stop()
      if (this.view) this.view.destroy()
    },

    // Draws the screen again (a row action changed, or the ticker).
    redraw() {
      if (this.life.dead || !this.view) return
      try {
        this.show()
      } catch (e) {
        this.showError(e)
      }
    },

    // One interval for all spinners and countdown rings, only while one shows.
    syncTicker() {
      const need = !this.life.dead && !!this.actions && this.actions.animating()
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
    // open now says so, instead of going black").
    showError(e) {
      logger.log('page error: ' + messageOf(e))
      try {
        if (this.view) this.view.setNote(TEXTS.error + ': ' + messageOf(e), true)
      } catch (e2) {
        // nothing more to do
      }
    },

    // Draws the screen from the menu in globalData, with the state of the
    // row actions (confirm, sending, done, error) on top.
    show() {
      const screen = buildScreen(store().menu, this.groupPath)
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
      if (this.view.setScreen(shown, Date.now())) {
        // New rows: the ring goes away, the keys start again from no ring.
        this.nav.setIndex(-1)
      }
      this.syncTicker()
    },

    loadMenu() {
      const life = this.life
      if (this.busy) return
      this.busy = true
      this.request({ method: METHODS.MENU }, { timeout: MENU_TIMEOUT_MS })
        .then((menu) => {
          if (life.dead) return
          this.busy = false
          const error = menu && menu.error
          if (menu) delete menu.error
          store().menu = menu
          this.show()
          this.view.setNote(error ? errorText(error) : '', !!error)
        })
        .catch((err) => {
          if (life.dead) return
          this.busy = false
          logger.log('MENU failed: ' + (err && err.code))
          this.view.setStatus(errorText(err))
        })
        .catch((e) => this.showError(e))
    },

    // STATES: one template request for all states. SELECT held calls it.
    refresh() {
      const life = this.life
      if (!store().menu) {
        this.loadMenu()
        return
      }
      if (this.busy) return
      this.busy = true
      this.view.setNote(TEXTS.loading, false)
      this.request({ method: METHODS.STATES }, { timeout: STATES_TIMEOUT_MS })
        .then((res) => {
          if (life.dead) return
          this.busy = false
          store().menu = applyStates(store().menu, res && res.states)
          // A refresh ends the error and "nezmenené" rows (screens.json "error").
          this.actions.clearResults()
          this.show()
          this.view.setNote('', false)
        })
        .catch((err) => {
          if (life.dead) return
          this.busy = false
          logger.log('STATES failed: ' + (err && err.code))
          this.view.setNote(errorText(err), true)
        })
        .catch((e) => this.showError(e))
    },

    // A tap on row i (source 'touch'), or SELECT on the row with the ring
    // (source 'key'). shared/row-actions.js does the buzz, the confirm and
    // the CALL.
    act(i, source) {
      try {
        if (this.life.dead) return
        const row = this.screen && this.screen.rows[i]
        if (!row || !this.actions) return
        if (this.actions.tap(row, source) === 'open') {
          push({ url: GROUP_PAGE, params: JSON.stringify({ path: row.path }) })
        }
      } catch (e) {
        this.showError(e)
      }
    }
  }
}
