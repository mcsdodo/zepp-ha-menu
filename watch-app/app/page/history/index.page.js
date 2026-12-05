import { BasePage } from '@zeppos/zml/base-page'
import * as hmUI from '@zos/ui'
import { px } from '@zos/utils'
import { back } from '@zos/router'

import { createItemView, COLORS } from '../common/item-view.js'
import { phoneConnected } from '../common/cache-store.js'
import { t, session, ctx, requester, keepAwake, logger, messageOf, CACHE } from '../common/app-session.js'
import { findItem } from '../../shared/list-model.js'
import { historyView } from '../../shared/item-screens.js'
import { errorText } from '../../shared/texts.js'
import { BLE_ERROR } from '../../shared/link.js'
import { METHODS, READ_TIMEOUT_MS } from '../../shared/messages.js'
import { DEMO_LINE } from '../../shared/list-geometry.js'
import { phoneOf, paramsOf, str, clearSession } from '../../shared/session.js'
import { switchOf } from '../../shared/cache.js'

// The history screen (SPEC.md, "Item screens"; ha-integration/DESIGN.md
// 8.5, 4.7; screens.json "history"; spec_page.py history_body()). The value
// now in large type, 24 bars of 15 min (6 h, the oldest on the left), a
// step with no value has no bar, min and max under the bars. The screen
// reads HISTORY once when it opens; no refresh. NO_HISTORY: "No history".
// Router params: {"id": "<item id>"}.
//
// The bars are FILL_RECT widgets, not the HISTOGRAM widget: HISTOGRAM takes
// a number for each column (zeppos-docs HISTOGRAM.mdx, read), so it cannot
// leave the place of a null step empty.

const CX = 240
const NOW = { y: 118, h: 60, size: 54 }
const BARS = { x: 72, w: 336, top: 200, bot: 316, min: 12, gap: 3 }
const LABEL = { y: 326, h: 26, size: 18 }
const SPAN = { y: 356, h: 24, size: 17, color: 0x6d7379 }
const BAR_COLOR = 0x5b6168

Page(
  BasePage({
    onInit(params) {
      this.life = { dead: false }
      this.id = str(paramsOf(params).id)
      this.view = null
      this.state = { phase: 'loading', data: null, error: null }
    },

    build() {
      try {
        const st = session()
        keepAwake(st).poke(true)
        this.view = createItemView()
        const item = findItem(st.menu, this.id)
        if (!item) {
          back()
          return
        }
        this.view.backTitle(str(item.name), () => back())
        this.draw()
        this.load()
      } catch (e) {
        this.showError(e)
      }
    },

    onDestroy() {
      this.life.dead = true
      if (this.view) this.view.destroy()
    },

    load() {
      const life = this.life
      const st = session()
      if (!phoneConnected()) {
        this.state = { phase: 'error', data: null, error: BLE_ERROR }
        this.draw()
        return
      }
      requester(this)(METHODS.HISTORY, { id: this.id, ctx: ctx() }, READ_TIMEOUT_MS).then(
        (data) => {
          if (life.dead) return
          this.state = { phase: 'ready', data: data, error: null }
          this.draw()
        },
        (err) => {
          if (life.dead) return
          // The demo flag of the error can clear the cache (DESIGN.md 8.7).
          if (switchOf(st.menu, 'error', err).clear) clearSession(st, CACHE)
          this.state = { phase: 'error', data: null, error: err }
          this.draw()
        }
      )
    },

    showError(e) {
      logger.log('history: ' + messageOf(e))
      try {
        if (this.view) this.view.text({ x: 60, y: NOW.y, w: 360, h: NOW.h, size: 24, color: COLORS.error, text: t('error') + ': ' + messageOf(e) })
      } catch (e2) {
        // nothing more to do
      }
    },

    draw() {
      if (this.life.dead || !this.view) return
      const v = this.view
      v.clear()
      const st = session()
      const demo = phoneOf(st.menu).demo
      v.demoLine(demo ? t('demo') : '')
      const d = demo ? DEMO_LINE.shift : 0
      if (this.state.phase === 'loading') {
        v.text({ x: 60, y: NOW.y + d, w: 360, h: NOW.h, size: 24, color: COLORS.note, text: t('loading') })
        return
      }
      if (this.state.phase === 'error') {
        v.text({ x: 50, y: NOW.y + d, w: 380, h: NOW.h, size: 26, color: COLORS.note, text: errorText(this.state.error, t), wrap: true })
        return
      }
      const h = historyView(this.state.data, t)
      v.text({ x: 40, y: NOW.y, w: 400, h: NOW.h, size: NOW.size, color: COLORS.text, text: h.now })
      const n = h.bars.length || 1
      const bw = BARS.w / n
      h.bars.forEach((f, i) => {
        if (f === null) return
        const bh = Math.round(BARS.min + (BARS.bot - BARS.top - BARS.min) * f)
        v.add(hmUI.widget.FILL_RECT, {
          x: px(Math.round(BARS.x + i * bw + BARS.gap / 2)),
          y: px(BARS.bot - bh),
          w: px(Math.max(2, Math.round(bw - BARS.gap))),
          h: px(bh),
          radius: px(3),
          color: i === h.bars.length - 1 ? COLORS.accent : BAR_COLOR
        })
      })
      v.add(hmUI.widget.FILL_RECT, { x: px(BARS.x), y: px(BARS.bot + 1), w: px(BARS.w), h: px(2), color: 0x3a3d42 })
      v.text({ x: BARS.x + 10, y: LABEL.y, w: 150, h: LABEL.h, size: LABEL.size, color: COLORS.note, text: h.min, align: 'left' })
      v.text({ x: BARS.x + BARS.w - 160, y: LABEL.y, w: 150, h: LABEL.h, size: LABEL.size, color: COLORS.note, text: h.max, align: 'right' })
      v.text({ x: CX - 150, y: SPAN.y, w: 300, h: SPAN.h, size: SPAN.size, color: SPAN.color, text: h.span })
    }
  })
)
