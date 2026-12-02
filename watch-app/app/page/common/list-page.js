import { push, back } from '@zos/router'
import { log as Logger } from '@zos/utils'

import { createListView } from './list-view.js'
import { bindKeys } from './keys.js'
import { createKeyNav } from '../../shared/key-nav.js'
import { buildScreen, applyStates, ROW_KINDS } from '../../shared/list-model.js'
import { METHODS, MENU_TIMEOUT_MS, STATES_TIMEOUT_MS } from '../../shared/messages.js'
import { TEXTS, errorText } from '../../shared/texts.js'

const logger = Logger.getLogger('ha-menu')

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
    },

    build() {
      const life = this.life
      try {
        this.view = createListView({
          back: !home,
          onBack: () => back(),
          onRowTap: (i) => this.act(i)
        })
        this.nav = createKeyNav({
          getCount: () => (this.view ? this.view.rowCount() : 0),
          onFocus: (i) => this.view.focus(i),
          onSelect: (i) => this.act(i),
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
      if (this.nav) this.nav.stop()
      if (this.view) this.view.destroy()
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

    // Draws the screen from the menu in globalData.
    show() {
      const screen = buildScreen(store().menu, this.groupPath)
      this.screen = screen
      if (!screen) {
        this.view.setScreen(null)
        this.view.setTitle('')
        this.view.setStatus(this.groupPath ? TEXTS.badMenu : TEXTS.emptyMenu)
        return
      }
      this.view.setTitle(screen.title)
      this.view.setStatus(screen.rows.length ? '' : TEXTS.emptyMenu)
      if (this.view.setScreen(screen)) {
        // New rows: the ring goes away, the keys start again from no ring.
        this.nav.setIndex(-1)
      }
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

    // A tap on row i, or SELECT on the row with the ring.
    act(i) {
      try {
        const row = this.screen && this.screen.rows[i]
        if (!row) return
        if (row.kind === ROW_KINDS.group) {
          push({ url: GROUP_PAGE, params: JSON.stringify({ path: row.path }) })
        }
        // M2: a template, tap or toggle row does nothing yet (M3 adds CALL).
      } catch (e) {
        this.showError(e)
      }
    }
  }
}
