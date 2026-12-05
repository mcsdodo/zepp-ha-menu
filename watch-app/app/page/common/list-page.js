import { push, back, replace } from '@zos/router'
import * as router from '@zos/router'
import { getTextLayout } from '@zos/ui'

import { createListView, showFatal } from './list-view.js'
import { bindKeys } from './keys.js'
import { phoneConnected } from './cache-store.js'
import {
  t,
  CACHE,
  TIMERS,
  logger,
  session,
  ctx,
  newRequestId,
  requester,
  buzzer,
  keepAwake,
  goWatchFace,
  messageOf
} from './app-session.js'
import { createKeyNav } from '../../shared/key-nav.js'
import { createListController } from '../../shared/list-controller.js'
import { screenShape, findItem, GROUP_PAGE } from '../../shared/list-model.js'
import { displayRow } from '../../shared/row-actions.js'
import { screenPageOf, pinPageOf, SETUP_PAGE } from '../../shared/item-screen.js'
import { appConstantOf } from '../../shared/item-screens.js'
import { paramsOf, str } from '../../shared/session.js'

// The list screens: the home screen and a group screen (SPEC.md, "Menu
// file", "States and errors", "Keys and gestures"; screens.json "home",
// "chips", "group", "rows-new"). The logic is in
// shared/list-controller.js; this file draws and gives the @zos parts.

// The rows with a spinner or a countdown ring, the first start spinner and
// a blinking strip are drawn again this often.
const ANIM_MS = 100
// The age under the title and the Bluetooth state are checked this often.
const CLOCK_MS = 5000
// "not available on this watch" of an app row shows this long.
const NOTICE_MS = 3000

export { GROUP_PAGE }

// The width of a text on the watch (getTextLayout, API_LEVEL 2.0), or null.
function measure(text, size) {
  const r = getTextLayout(text, { text_size: size, text_width: 0, wrapped: 0 })
  return r && typeof r.width === 'number' ? r.width : null
}

// Opens a watch app (DESIGN.md 8.5, "App row"): launchApp with the system
// app constant, in try / catch. Returns false when it failed.
function openApp(item) {
  const name = appConstantOf(item)
  const appId = name ? router[name] : undefined
  if (typeof appId !== 'number') return false
  try {
    router.launchApp({ appId: appId, native: true })
    return true
  } catch (e) {
    logger.log('launchApp: ' + messageOf(e))
    return false
  }
}

// The page options of a list screen, for Page(BasePage(...)).
// home: true for the home screen (no back button), false for a group
// screen (the group id from the router params).
export function listPage({ home }) {
  return {
    onInit(params) {
      // One object per page instance. Callbacks of an old instance (a late
      // answer, a timer) see life.dead and do nothing.
      this.life = { dead: false }
      const p = paramsOf(params)
      this.groupId = home ? '' : str(p.id)
      // The item that the shortcut card opened: the ring goes on its row.
      this.focusId = str(p.focus)
      this.view = null
      this.nav = null
      this.screen = null
      this.ctl = null
      this.ticker = null
      this.clock = null
      this.anim = false
      this.pageError = ''
      this.notice = null
      this.awake = null
      this.leaving = false
    },

    build() {
      const life = this.life
      try {
        const st = session()
        this.awake = keepAwake(st)
        this.ctl = createListController({
          st: st,
          groupId: this.groupId,
          timers: TIMERS,
          cache: CACHE,
          ctx: ctx(),
          t: t,
          connected: () => phoneConnected(),
          newRequestId: newRequestId,
          request: requester(this),
          buzz: buzzer(st),
          onChange: () => this.redraw(),
          onExit: () => {
            if (!life.dead) goWatchFace()
          }
        })
        this.view = createListView({
          back: !home,
          t: t,
          onBack: () => back(),
          onRowTap: (i) => this.act(i, 'touch'),
          onScroll: (y) => {
            if (!life.dead && this.ctl) this.ctl.actions.onScroll(y)
          },
          onScrollSet: (y) => {
            if (!life.dead && this.ctl) this.ctl.actions.setScroll(y)
          }
        })
        this.nav = createKeyNav({
          getCount: () => (this.view ? this.view.rowCount() : 0),
          onFocus: (i) => {
            this.focusId = ''
            // A key move of the ring cancels a confirm (app/README.md, "Keys").
            this.ctl.actions.cancelConfirm()
            this.view.focus(i)
            this.ctl.actions.setScroll(this.view.scrollY())
          },
          onSelect: (i) => this.act(i, 'key'),
          // SELECT held: read again, and start the timed refresh again.
          onRefresh: () => this.ctl.refreshNow(),
          timers: TIMERS
        })
        bindKeys(this.nav, () => life.dead, (e) => this.showError(e), () => this.awake.poke())
        this.clock = setInterval(() => {
          if (life.dead) return
          this.ctl.setConnected(phoneConnected())
          this.redraw()
        }, CLOCK_MS)
        this.awake.poke(true)
        this.show()
        this.ctl.start()
      } catch (e) {
        this.showError(e)
      }
    },

    onDestroy() {
      this.life.dead = true
      // No answer and no timer of this page acts on the screen after this
      // point (only the record of a CALL that was sending goes into the menu).
      if (this.ctl) this.ctl.destroy()
      this.stopTicker()
      if (this.clock !== null) {
        clearInterval(this.clock)
        this.clock = null
      }
      if (this.nav) this.nav.stop()
      if (this.view) this.view.destroy()
    },

    // zml page hook (zml page-plugin.js): the Bluetooth state changed.
    onBleChanged(status) {
      if (!this.life.dead && this.ctl) this.ctl.setConnected(status !== false)
    },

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
      const need = !this.life.dead && ((!!this.ctl && this.ctl.actions.animating()) || this.anim)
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

    // An error in the page code goes to the screen, so the screen is not black.
    showError(e) {
      logger.log('page error: ' + messageOf(e))
      this.pageError = t('error') + ': ' + messageOf(e)
      try {
        if (this.view) this.view.setNote(this.pageError, true)
        else showFatal(this.pageError)
      } catch (e2) {
        showFatal(this.pageError)
      }
    },

    // The "Not set up" screen (DESIGN.md 8.10): NOT_SET_UP and no cache.
    // replace, not push: BACK on it closes the app.
    goSetup() {
      if (this.leaving) return
      this.leaving = true
      try {
        replace({ url: SETUP_PAGE })
      } catch (e) {
        this.leaving = false
        this.showError(e)
      }
    },

    show() {
      const now = Date.now()
      // The screen-on option is known after the first answer: apply it once
      // when it becomes true. Only a key or a tap applies it again
      // (DESIGN.md 8.8), so the screen can turn off.
      if (this.awake) this.awake.sync()
      const noticeText = this.notice && now < this.notice.until ? this.notice.text : ''
      const head = this.ctl.head(this.pageError || noticeText)
      if (head.setup) {
        this.goSetup()
        return
      }
      const chips = this.ctl.chips()
      this.view.setHead(head, now, head.spinner ? [] : chips, measure)
      this.anim = head.animating || head.spinner || !!noticeText
      if (!session().menu) {
        // No menu yet (first start, no cache): the spinner, or the reason in
        // the strip (screens.json "loading").
        this.screen = null
        this.view.setTitle(t('appName'))
        this.view.setScreen(null)
        this.view.setStatus('')
        this.view.setLoading(head.spinner, now)
        this.syncTicker()
        return
      }
      const screen = this.ctl.screen()
      if (!screen) {
        // A group id that the menu does not have.
        this.screen = null
        this.view.setTitle('')
        this.view.setScreen(null)
        this.view.setStatus(t('badItem'))
        this.view.setLoading(false)
        this.syncTicker()
        return
      }
      this.view.setLoading(false)
      // The item under the ring, from the rows that showed until now.
      const old = this.screen
      const ringId = this.nav.index >= 0 && old && old.rows[this.nav.index] ? old.rows[this.nav.index].id : ''
      this.screen = screen
      this.view.setTitle(screen.title)
      this.view.setStatus(screen.rows.length ? '' : t('emptyMenu'))
      const actions = this.ctl.actions
      const shown = {
        title: screen.title,
        rows: screen.rows.map((row) => displayRow(row, actions.view(row.id), t)),
        // The shape of the rows without the action states, so that an
        // action does not build the rows again (the ring stays).
        shape: screenShape(screen)
      }
      if (this.view.setScreen(shown, now)) {
        // New rows: the ring goes to the row of focus (the card), or stays on
        // its item, else it goes away.
        this.nav.setIndex(-1)
        const want = this.focusId || ringId
        let i = want ? screen.rows.findIndex((r) => r.id === want) : -1
        // The item of the card is not drawn (visible: false): the ring goes
        // to the first row (DESIGN.md 8.7).
        if (i === -1 && this.focusId && screen.rows.length) i = 0
        if (i !== -1) {
          this.nav.setIndex(i)
          this.view.focus(i)
          this.ctl.actions.setScroll(this.view.scrollY())
        }
      }
      this.syncTicker()
    },

    // A tap on row i (source 'touch'), or SELECT on the row with the ring
    // (source 'key'). shared/row-actions.js does the confirm and the CALL.
    act(i, source) {
      try {
        if (this.life.dead) return
        if (this.awake) this.awake.poke()
        const row = this.screen && this.screen.rows[i]
        if (!row || !this.ctl) return
        this.focusId = ''
        const r = this.ctl.tap(row, source)
        const st = session()
        if (r === 'open') {
          push({ url: GROUP_PAGE, params: JSON.stringify({ id: row.id }) })
        } else if (r === 'screen') {
          const page = screenPageOf(findItem(st.menu, row.id))
          if (page) push(page)
        } else if (r === 'pin') {
          // The confirm taps came first when the row has a confirm text.
          push(pinPageOf(row, !!row.confirm))
        } else if (r === 'app') {
          if (!openApp(findItem(st.menu, row.id))) {
            this.notice = { text: t('notAvailable'), until: Date.now() + NOTICE_MS }
            this.show()
          }
        }
      } catch (e) {
        this.showError(e)
      }
    }
  }
}
