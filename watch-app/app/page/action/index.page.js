import { BasePage } from '@zeppos/zml/base-page'
import * as hmUI from '@zos/ui'
import { px, log as Logger } from '@zos/utils'
import { back, exit } from '@zos/router'
import { onKey, KEY_SELECT, KEY_EVENT_CLICK } from '@zos/interaction'

import { readCache, writeCache, phoneConnected } from '../common/cache-store.js'
import { groupPathOf } from '../common/list-page.js'
import { createCardAction, findItem, CARD_ERROR_MS, CARD_PHASES } from '../../shared/card-action.js'
import { rowFor, applyStates } from '../../shared/list-model.js'
import { countdownOf, spinAngles } from '../../shared/row-actions.js'
import { METHODS, CALL_TIMEOUT_MS } from '../../shared/messages.js'
import { ICON_FONT, glyphText, leadSrc, rightSrc } from '../../shared/assets.js'
import { TEXTS } from '../../shared/texts.js'

// The action screen of a card tile (SPEC.md, "Shortcut card", "Tap";
// screens.json "card-confirm", "card-done"). The router params carry the
// item path: push({ url: 'page/action/index.page', params: '{"path":"2"}' }).
// The logic is in shared/card-action.js. Sizes follow spec_page.py
// action_body().

const logger = Logger.getLogger('ha-menu')
const ANIM_MS = 100
// zml MessageError code 2 (BLE_CLOSE): errorText() gives "Telefón nedostupný".
const BLE_CLOSE = { code: 2, message: 'ble disconnect' }

const CX = 240
const DISC = { cy: 196, r: 74, ring: 92, line: 8, glyph: 76 }
const BADGE = { cx: CX + 54, cy: DISC.cy + 54, r: 24, mark: 40 }
const LINES = [
  { y: 306, h: 46, size: 34 },
  { y: 354, h: 34, size: 24 },
  { y: 392, h: 32, size: 22 }
]
const C = {
  bg: 0x000000, disc: 0x24272b, accent: 0xff9933, track: 0x3a2a17,
  text: 0xffffff, muted: 0x9aa0a6, ok: 0x3ddc84, bad: 0xff5a52, ink: 0x000000
}
const TONES = { ok: C.ok, bad: C.bad, on: C.accent, muted: 0x8d939a }
const ICONS = { plain: 0xd6d9dc, ok: C.ok, bad: C.bad, on: C.accent }

function messageOf(e) {
  return e && e.message ? String(e.message) : String(e)
}

function leave() {
  try {
    back()
  } catch (e) {
    try {
      exit()
    } catch (e2) {
      // nothing more to do
    }
  }
}

Page(
  BasePage({
    onInit(params) {
      this.life = { dead: false }
      this.path = groupPathOf(params)
      this.row = null
      this.item = null
      this.action = null
      this.widgets = []
      this.anim = {}
      this.drawn = ''
      this.ticker = null
      this.exitTimer = null
    },

    build() {
      const life = this.life
      try {
        const cache = readCache()
        const item = cache ? findItem(cache.menu, this.path) : null
        const row = item ? rowFor(item) : null
        if (!row || row.action !== 'call') {
          this.showStatic(TEXTS.badItem)
          return
        }
        this.row = row
        this.item = item
        this.action = createCardAction({
          timers: {
            setTimeout: (fn, ms) => setTimeout(fn, ms),
            clearTimeout: (id) => clearTimeout(id),
            now: () => Date.now()
          },
          confirm: row.confirm,
          send: () => this.send(cache),
          onChange: () => this.draw(),
          onExit: () => {
            if (!life.dead) leave()
          }
        })
        onKey({
          callback: (key, ev) => {
            if (life.dead) return false
            if (key === KEY_SELECT && ev === KEY_EVENT_CLICK) {
              this.action.tap()
              return true
            }
            return false
          }
        })
        this.action.start()
        this.draw()
      } catch (e) {
        this.showStatic(TEXTS.error + ': ' + messageOf(e))
      }
    },

    onDestroy() {
      this.life.dead = true
      if (this.action) this.action.destroy()
      this.stopTicker()
      if (this.exitTimer !== null) clearTimeout(this.exitTimer)
    },

    // CALL with the path and the menu revision of the cache, never a service
    // name (SPEC.md, "The watch sends no service names"). A toggle also
    // sends the state that it shows.
    send(cache) {
      if (!phoneConnected()) return Promise.reject(BLE_CLOSE)
      const params = { path: this.path, rev: cache.menu ? cache.menu.rev : undefined }
      if (this.row.toggle && typeof this.row.on === 'boolean') params.on = this.row.on
      return this.request({ method: METHODS.CALL, params: params }, { timeout: CALL_TIMEOUT_MS }).then((ans) => {
        if (ans && ans.ok && ans.item) this.saveItem(ans.item)
        return ans
      })
    },

    // The new state goes into the cache, so the tile shows it. The other
    // states keep their age (link.js afterCall).
    saveItem(item) {
      try {
        const cache = readCache()
        if (!cache || !cache.menu) return
        const states = {}
        states[this.path] = item
        const menu = applyStates(cache.menu, states)
        writeCache(menu, typeof cache.at === 'number' ? cache.at : Date.now())
        const st = getApp()._options.globalData
        if (st && st.booted && st.menu && st.menu.rev === menu.rev) st.menu = applyStates(st.menu, states)
      } catch (e) {
        logger.log('card save: ' + messageOf(e))
      }
    },

    clear() {
      for (const w of this.widgets) hmUI.deleteWidget(w)
      this.widgets = []
      this.anim = {}
    },

    add(type, props, touch) {
      const w = hmUI.createWidget(type, props)
      this.widgets.push(w)
      if (!touch && w && w.setEnable) w.setEnable(false)
      return w
    },

    text(line, color, text, weight) {
      const L = LINES[line]
      return this.add(hmUI.widget.TEXT, {
        x: px(60), y: px(L.y), w: px(360), h: px(L.h), text_size: px(L.size), color: color,
        align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V, text_style: hmUI.text_style.ELLIPSIS,
        text: text
      })
    },

    arc(color, angles) {
      const r = DISC.ring
      return this.add(hmUI.widget.ARC, {
        x: px(CX - r - DISC.line / 2), y: px(DISC.cy - r - DISC.line / 2),
        w: px(2 * r + DISC.line), h: px(2 * r + DISC.line), radius: px(r),
        start_angle: angles.start, end_angle: angles.end, line_width: px(DISC.line), color: color
      })
    },

    disc(fill, glyphColor, glyph) {
      this.add(hmUI.widget.CIRCLE, { center_x: px(CX), center_y: px(DISC.cy), radius: px(DISC.r), color: fill })
      const g = DISC.glyph
      this.add(hmUI.widget.TEXT, {
        x: px(CX - g), y: px(DISC.cy - g), w: px(2 * g), h: px(2 * g), text_size: px(g), color: glyphColor,
        align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V, font: ICON_FONT, text: glyphText(glyph)
      })
    },

    badge(mark) {
      this.add(hmUI.widget.CIRCLE, { center_x: px(BADGE.cx), center_y: px(BADGE.cy), radius: px(BADGE.r), color: C.bg })
      const m = BADGE.mark
      this.add(hmUI.widget.IMG, { x: px(BADGE.cx - m / 2), y: px(BADGE.cy - m / 2), w: px(m), h: px(m), src: rightSrc(mark) })
    },

    // The whole screen is the tap area (screens.json "card-confirm").
    tapArea() {
      this.add(hmUI.widget.BUTTON, {
        x: 0, y: 0, w: px(480), h: px(480), radius: 0, normal_color: C.bg, press_color: C.bg, text: '',
        click_func: () => {
          if (!this.life.dead && this.action) this.action.tap()
        }
      }, true)
    },

    draw() {
      if (this.life.dead || !this.action) return
      try {
        const v = this.action.view()
        const key = JSON.stringify([v.phase, v.left, v.error, v.item])
        if (key !== this.drawn) {
          this.drawn = key
          this.clear()
          this.tapArea()
          this.drawPhase(v)
        }
        this.tick()
      } catch (e) {
        logger.log('card action draw: ' + messageOf(e))
      }
    },

    drawPhase(v) {
      const row = this.row
      if (v.phase === CARD_PHASES.confirm) {
        this.anim.track = this.arc(C.track, { start: 0, end: 360 })
        this.anim.count = this.arc(C.accent, countdownOf(v.ringLeft, v.ringTotal))
        this.disc(C.accent, C.ink, row.glyph)
        this.text(0, C.accent, v.text)
        // the confirm text, or the item name for an item with no confirm
        this.text(1, C.text, row.confirm || row.name)
        this.anim.seconds = this.text(2, C.muted, countdownOf(v.ringLeft, v.ringTotal).seconds + ' s')
        return
      }
      if (v.phase === CARD_PHASES.sending) {
        this.anim.spin = this.arc(C.accent, spinAngles(Date.now()))
        this.disc(C.disc, ICONS[row.iconTone] || ICONS.plain, row.glyph)
        this.text(0, C.text, row.name)
        this.text(1, C.muted, TEXTS.sending)
        return
      }
      if (v.phase === CARD_PHASES.done) {
        const now = v.item ? rowFor(Object.assign({}, this.item, v.item)) : row
        this.disc(C.disc, ICONS[now.iconTone] || ICONS.plain, now.glyph)
        this.badge('check')
        this.text(0, C.text, row.name)
        this.text(1, C.ok, TEXTS.done)
        if (v.item && now.sub) this.stateLine(now)
        return
      }
      // error
      this.disc(C.disc, ICONS.plain, row.glyph)
      this.badge('x')
      this.text(0, C.text, row.name)
      this.text(1, C.bad, v.error)
    },

    // The new state, with its lead icon (lock, open lock, pause) before it.
    stateLine(now) {
      const color = TONES[now.tone] || TONES.muted
      this.text(2, color, now.sub)
      const src = leadSrc(now.lead)
      if (!src) return
      // The text is centered; the icon goes before its estimated start.
      const half = Math.min(170, Math.round(now.sub.length * LINES[2].size * 0.27))
      this.add(hmUI.widget.IMG, { x: px(CX - half - 28), y: px(LINES[2].y + 6), w: px(20), h: px(20), src: src })
    },

    // The ring, the spinner and the seconds move; the rest stays.
    tick() {
      const v = this.action.view()
      const set = (w, props) => {
        if (w) w.setProperty(hmUI.prop.MORE, props)
      }
      if (v.phase === CARD_PHASES.confirm) {
        const cd = countdownOf(v.ringLeft, v.ringTotal)
        set(this.anim.count, { start_angle: cd.start, end_angle: cd.end })
        set(this.anim.seconds, { text: cd.seconds + ' s' })
      } else if (v.phase === CARD_PHASES.sending) {
        const a = spinAngles(Date.now())
        set(this.anim.spin, { start_angle: a.start, end_angle: a.end })
      }
      this.syncTicker()
    },

    syncTicker() {
      const need = !this.life.dead && this.action && this.action.animating()
      if (need && this.ticker === null) {
        const life = this.life
        this.ticker = setInterval(() => {
          if (!life.dead) this.tick()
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

    // A bad path or a page error: the text, then back to the card.
    showStatic(message) {
      logger.log('card action: ' + message)
      try {
        this.clear()
        this.add(hmUI.widget.CIRCLE, { center_x: px(CX), center_y: px(DISC.cy), radius: px(DISC.r), color: C.disc })
        this.badge('x')
        this.text(1, C.bad, message)
      } catch (e) {
        // nothing more to do
      }
      const life = this.life
      this.exitTimer = setTimeout(() => {
        this.exitTimer = null
        if (!life.dead) leave()
      }, CARD_ERROR_MS)
    }
  })
)
