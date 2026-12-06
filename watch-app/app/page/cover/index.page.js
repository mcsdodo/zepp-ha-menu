import { BasePage } from '@zeppos/zml/base-page'
import * as hmUI from '@zos/ui'
import { px } from '@zos/utils'
import { back, push } from '@zos/router'

import { createItemView, toneColor, ICON_COLORS, KEY_FILL, KEY_PRESS, COLORS } from '../common/item-view.js'
import { bindKeys } from '../common/keys.js'
import { phoneConnected } from '../common/cache-store.js'
import { t, TIMERS, session, itemDeps, keepAwake, logger, messageOf } from '../common/app-session.js'
import { createKeyNav } from '../../shared/key-nav.js'
import { createItemCall, coverRows, coverStateText, pinPageOf } from '../../shared/item-screen.js'
import { rowFor } from '../../shared/list-model.js'
import { phoneOf, paramsOf, str } from '../../shared/session.js'
import { ICON_FONT, glyphText, COVER_SRCS, COVER_SIZES } from '../../shared/assets.js'

// The cover screen (SPEC.md, "Item screens"; DESIGN.md 8.5;
// screens.json "cover"; spec_page.py cover_body()). The state in large
// type, and the buttons of the item: open, stop, close. UP and DOWN move
// the ring, SELECT or a tap presses. A confirm and a PIN come before the
// call. The screen stays and shows the new state from the answer. No timed
// refresh. Router params: {"id": "<item id>"}.

const CX = 240
const DISC = { cy: 154, r: 54, glyph: 64 }
const STATE = { y: 222, h: 44, size: 34 }
const BTN = { cy: 326, r: 44, ring: 50 }
const LABEL = { y: 382, h: 24, size: 18 }
const STATUS = { y: 410, h: 28, size: 20 }

function offsets(n) {
  return n === 1 ? [0] : n === 2 ? [-66, 66] : [-120, 0, 120]
}

Page(
  BasePage({
    onInit(params) {
      this.life = { dead: false }
      this.id = str(paramsOf(params).id)
      this.view = null
      this.itemCall = null
      this.nav = null
      this.drawn = ''
      this.awake = null
    },

    build() {
      const life = this.life
      try {
        const st = session()
        this.awake = keepAwake(st)
        this.view = createItemView()
        this.itemCall = createItemCall(
          itemDeps(this, this.id, () => phoneConnected(), {
            onChange: () => this.draw(),
            onPin: (row) => {
              if (!life.dead) push(pinPageOf(row, !!row.confirm))
            }
          })
        )
        const item = this.itemCall.item()
        if (!item) {
          back()
          return
        }
        this.view.backTitle(str(item.name), () => back())
        this.nav = createKeyNav({
          getCount: () => this.rows().length,
          onFocus: () => {
            this.itemCall.cancelConfirm()
            this.draw()
          },
          onSelect: (i) => this.press(i, 'key'),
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
      if (this.view) this.view.destroy()
    },

    rows() {
      const item = this.itemCall ? this.itemCall.item() : null
      const st = session()
      return item ? coverRows(item, t, st.link ? st.link.at : null, Date.now()) : []
    },

    press(i, source) {
      try {
        if (this.life.dead) return
        this.awake.poke()
        const row = this.rows()[i]
        if (row) this.itemCall.press(row, source)
        this.draw()
      } catch (e) {
        this.showError(e)
      }
    },

    showError(e) {
      logger.log('cover: ' + messageOf(e))
      try {
        if (this.view) this.view.text({ x: 60, y: STATUS.y, w: 360, h: STATUS.h, size: STATUS.size, color: COLORS.error, text: t('error') + ': ' + messageOf(e) })
      } catch (e2) {
        // nothing more to do
      }
    },

    // Draws the screen again when its content changed. The end of a
    // confirm and of a call come from the timers of row-actions.js, which
    // call onChange.
    draw() {
      if (this.life.dead || !this.view || !this.itemCall) return
      const item = this.itemCall.item()
      if (!item) {
        back()
        return
      }
      const rowsNow = this.rows()
      const key = JSON.stringify([item, this.nav ? this.nav.index : -1, rowsNow.map((r) => this.itemCall.view(r.id))])
      if (key === this.drawn) return
      this.drawn = key
      const v = this.view
      v.clear()
      const st = session()
      v.demoLine(phoneOf(st.menu).demo ? t('demo') : '')
      const row = rowFor(item, t)
      const tone = row.tone
      v.add(hmUI.widget.CIRCLE, { center_x: px(CX), center_y: px(DISC.cy), radius: px(DISC.r), color: 0x24272b })
      v.text({ x: CX - DISC.r, y: DISC.cy - DISC.r, w: 2 * DISC.r, h: 2 * DISC.r, size: DISC.glyph, color: ICON_COLORS[tone] || ICON_COLORS.plain, text: glyphText(row.glyph), font: ICON_FONT })
      v.text({ x: 40, y: STATE.y, w: 400, h: STATE.h, size: STATE.size, color: toneColor(tone), text: coverStateText(item, t) })
      const rows = this.rows()
      const xs = offsets(rows.length)
      const focus = this.nav ? this.nav.index : -1
      let status = { text: '', tone: 'muted' }
      rows.forEach((r, i) => {
        const bx = CX + xs[i]
        v.circleButton(bx, BTN.cy, BTN.r, r.button === 'stop' ? 0x2a1513 : KEY_FILL, KEY_PRESS, () => this.press(i, 'touch'))
        if (i === focus) v.circleRing(bx, BTN.cy, BTN.ring, COLORS.accent, 4)
        const size = COVER_SIZES[r.button]
        v.add(hmUI.widget.IMG, { x: px(bx - size.w / 2), y: px(BTN.cy - size.h / 2), w: px(size.w), h: px(size.h), src: COVER_SRCS[r.button] })
        v.text({ x: bx - 60, y: LABEL.y, w: 120, h: LABEL.h, size: LABEL.size, color: COLORS.note, text: r.label })
        const s = this.itemCall.status(r.id)
        if (s.phase) status = s.phase === 'confirm' ? { text: s.text + ': ' + (s.sub || r.label), tone: 'on' } : s
      })
      if (row.locked) status = { text: t('locked'), tone: 'muted' }
      v.text({ x: 70, y: STATUS.y, w: 340, h: STATUS.h, size: STATUS.size, color: toneColor(status.tone), text: status.text })
    }
  })
)
