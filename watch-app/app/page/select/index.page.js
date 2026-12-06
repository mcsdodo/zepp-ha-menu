import { BasePage } from '@zeppos/zml/base-page'
import * as hmUI from '@zos/ui'
import { px } from '@zos/utils'
import { back } from '@zos/router'

import { createItemView, toneColor, passTouch, COLORS } from '../common/item-view.js'
import { bindKeys } from '../common/keys.js'
import { phoneConnected } from '../common/cache-store.js'
import { t, TIMERS, session, itemDeps, keepAwake, logger, messageOf } from '../common/app-session.js'
import { createKeyNav } from '../../shared/key-nav.js'
import { createItemCall, selectRow, selectView } from '../../shared/item-screen.js'
import { DEMO_LINE, SCREEN } from '../../shared/list-geometry.js'
import { phoneOf, paramsOf, str } from '../../shared/session.js'
import { SELECT_CHECK_SRC } from '../../shared/assets.js'

// The select list (SPEC.md, "Item screens"; DESIGN.md 8.5;
// screens.json "select"; spec_page.py select_body()). The options of the
// item (up to 20), a check on the current option. A tap or SELECT sends the
// option; the check moves after the answer. UP and DOWN move the ring. No
// timed refresh. Router params: {"id": "<item id>"}.

const NOTE = { y: 68, h: 24, size: 18 }
const LIST_Y = 96
const OPT = { x: 40, w: 400, h: 74, pitch: 86, radius: 24, size: 28, top: 4 }
const CHECK = { w: 34, h: 26, right: 58 }

function listTop(demo) {
  return LIST_Y + (demo ? DEMO_LINE.shift : 0)
}

// The scroll offset that puts option i in the middle of the screen.
function scrollFor(i, n, top) {
  const center = OPT.top + i * OPT.pitch + OPT.h / 2
  const want = center - (SCREEN.h / 2 - top)
  const content = OPT.top + n * OPT.pitch + SCREEN.h / 2
  const max = Math.max(0, content - (SCREEN.h - top))
  return Math.round(Math.min(max, Math.max(0, want)))
}

Page(
  BasePage({
    onInit(params) {
      this.life = { dead: false }
      this.id = str(paramsOf(params).id)
      this.view = null
      this.itemCall = null
      this.nav = null
      this.box = null
      this.boxWidgets = []
      this.ring = null
      this.drawn = ''
      this.posY = 0
      this.awake = null
    },

    build() {
      const life = this.life
      try {
        const st = session()
        this.awake = keepAwake(st)
        this.view = createItemView()
        this.itemCall = createItemCall(itemDeps(this, this.id, () => phoneConnected(), { onChange: () => this.draw() }))
        const item = this.itemCall.item()
        if (!item) {
          back()
          return
        }
        this.view.backTitle(str(item.name), () => back())
        this.nav = createKeyNav({
          getCount: () => this.options().length,
          onFocus: () => this.draw(),
          onSelect: (i) => this.choose(i, 'key'),
          onRefresh: () => {},
          timers: TIMERS
        })
        bindKeys(this.nav, () => life.dead, (e) => this.showError(e), () => this.awake.poke())
        this.awake.poke(true)
        this.draw()
      } catch (e) {
        this.showError(e)
      }
    },

    onDestroy() {
      this.life.dead = true
      if (this.itemCall) this.itemCall.destroy()
      if (this.nav) this.nav.stop()
      this.dropBox()
      if (this.view) this.view.destroy()
    },

    options() {
      const item = this.itemCall ? this.itemCall.item() : null
      return item ? selectView(item, t) : []
    },

    choose(i, source) {
      try {
        if (this.life.dead) return
        this.awake.poke()
        const item = this.itemCall.item()
        const o = this.options()[i]
        if (item && o) this.itemCall.press(selectRow(item, o.option), source)
        this.draw()
      } catch (e) {
        this.showError(e)
      }
    },

    showError(e) {
      logger.log('select: ' + messageOf(e))
      try {
        if (this.view) this.view.text({ x: 90, y: NOTE.y, w: 300, h: NOTE.h, size: NOTE.size, color: COLORS.error, text: t('error') + ': ' + messageOf(e) })
      } catch (e2) {
        // nothing more to do
      }
    },

    dropBox() {
      for (const w of this.boxWidgets) {
        try {
          hmUI.deleteWidget(w)
        } catch (e) {
          // already gone
        }
      }
      this.boxWidgets = []
      if (this.box) {
        try {
          hmUI.deleteWidget(this.box)
        } catch (e) {
          // already gone
        }
      }
      this.box = null
      this.ring = null
    },

    child(type, props, touch) {
      const w = this.box.createWidget(type, props)
      this.boxWidgets.push(w)
      return touch ? w : passTouch(w)
    },

    draw() {
      if (this.life.dead || !this.view || !this.itemCall) return
      const item = this.itemCall.item()
      if (!item) {
        back()
        return
      }
      const st = session()
      const demo = phoneOf(st.menu).demo ? t('demo') : ''
      const opts = this.options()
      const focus = this.nav ? this.nav.index : -1
      const status = this.itemCall.status(this.id)
      const key = JSON.stringify([opts, focus, status, demo])
      if (key === this.drawn) return
      this.drawn = key
      const v = this.view
      v.clear()
      v.demoLine(demo)
      const noteY = NOTE.y + (demo ? DEMO_LINE.shift : 0)
      v.text({ x: 90, y: noteY - 2, w: 300, h: NOTE.h, size: NOTE.size, color: toneColor(status.tone), text: status.text })
      // The options are built again: the list is short (20 at most).
      this.dropBox()
      const top = listTop(demo)
      this.box = hmUI.createWidget(hmUI.widget.VIEW_CONTAINER, {
        x: 0,
        y: px(top),
        w: px(SCREEN.w),
        h: px(SCREEN.h - top),
        scroll_enable: 1,
        // The ring row in the middle; with no ring, the scroll of the touch
        // user stays.
        pos_y: focus >= 0 ? -px(scrollFor(focus, opts.length, top)) : this.posY,
        scroll_frame_func: (info) => {
          if (info && typeof info.yoffset === 'number') this.posY = info.yoffset
        }
      })
      if (focus >= 0) this.posY = -px(scrollFor(focus, opts.length, top))
      opts.forEach((o, i) => {
        const y = OPT.top + i * OPT.pitch
        this.child(
          hmUI.widget.BUTTON,
          {
            x: px(OPT.x),
            y: px(y),
            w: px(OPT.w),
            h: px(OPT.h),
            radius: px(OPT.radius),
            normal_color: COLORS.rowBg,
            press_color: COLORS.rowPress,
            text: '',
            click_func: () => this.choose(i, 'touch')
          },
          true
        )
        this.child(hmUI.widget.TEXT, {
          x: px(OPT.x + 28),
          y: px(y),
          w: px(OPT.w - 28 - CHECK.right - 8),
          h: px(OPT.h),
          color: o.checked ? COLORS.text : 0xd6d9dc,
          text_size: px(OPT.size),
          align_h: hmUI.align.LEFT,
          align_v: hmUI.align.CENTER_V,
          text_style: hmUI.text_style.ELLIPSIS,
          text: o.option
        })
        if (o.checked) {
          this.child(hmUI.widget.IMG, {
            x: px(OPT.x + OPT.w - CHECK.right),
            y: px(y + (OPT.h - CHECK.h) / 2),
            w: px(CHECK.w),
            h: px(CHECK.h),
            src: SELECT_CHECK_SRC
          })
        }
        if (i === focus) {
          this.child(hmUI.widget.STROKE_RECT, {
            x: px(OPT.x),
            y: px(y),
            w: px(OPT.w),
            h: px(OPT.h),
            radius: px(OPT.radius),
            line_width: px(3),
            color: COLORS.accent
          })
        }
      })
      const end = OPT.top + opts.length * OPT.pitch
      this.child(hmUI.widget.FILL_RECT, { x: 0, y: px(end), w: px(SCREEN.w), h: px(SCREEN.h / 2), color: COLORS.bg })
    }
  })
)
