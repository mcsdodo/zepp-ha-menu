import { BasePage } from '@zeppos/zml/base-page'
import * as hmUI from '@zos/ui'
import { px } from '@zos/utils'
import { back } from '@zos/router'

import { createItemView, toneColor, KEY_FILL, KEY_PRESS, COLORS } from '../common/item-view.js'
import { bindKeys } from '../common/keys.js'
import { phoneConnected } from '../common/cache-store.js'
import { t, TIMERS, session, itemDeps, keepAwake, logger, messageOf } from '../common/app-session.js'
import { createKeyNav } from '../../shared/key-nav.js'
import { createPinPad } from '../../shared/item-screen.js'
import { PIN_KEYS } from '../../shared/item-screens.js'
import { phoneOf, paramsOf, str } from '../../shared/session.js'
import { PIN_DEL_SRC } from '../../shared/assets.js'

// The PIN pad (SPEC.md, "Item screens"; ha-integration/DESIGN.md 8.5, 6.5;
// screens.json "pin", "pin-wrong"; spec_page.py pin_body()). 12 keys: 1 to
// 9, delete, 0, OK. UP and DOWN move the ring over the keys, SELECT presses.
// The digits show as marks and are never stored or logged. OK sends the call
// with the PIN and a new request_id. Router params: {"id", "key", "button",
// "confirmed"} (shared/item-screen.js pinPageOf).

const CX = 240
const TITLE = { y: 40, h: 36, size: 26 }
const DOTS = { y: 92, r: 8, gap: 26 }
const MSG = { y: 112, h: 26, size: 19 }
const KEY = { w: 76, h: 56, gap: 8, top: 140, radius: 18 }
const DEMO_Y = 396

Page(
  BasePage({
    onInit(params) {
      this.life = { dead: false }
      const p = paramsOf(params)
      this.p = { id: str(p.id), key: str(p.key) || str(p.id), button: str(p.button), confirmed: p.confirmed === true }
      this.view = null
      this.pad = null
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
        this.pad = createPinPad(
          itemDeps(this, this.p.id, () => phoneConnected(), {
            key: this.p.key,
            button: this.p.button,
            confirmed: this.p.confirmed,
            onChange: () => this.draw(),
            onBack: () => {
              if (!life.dead) back()
            }
          })
        )
        if (!this.pad.call.item()) {
          back()
          return
        }
        this.view.text({ x: 60, y: TITLE.y, w: 360, h: TITLE.h, size: TITLE.size, color: COLORS.text, text: t('pinTitle') }, true)
        this.nav = createKeyNav({
          getCount: () => PIN_KEYS.length,
          onFocus: () => this.draw(),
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
      if (this.pad) this.pad.destroy()
      if (this.nav) this.nav.stop()
      if (this.view) this.view.destroy()
    },

    press(i, source) {
      try {
        if (this.life.dead || !this.pad) return
        this.awake.poke()
        this.pad.press(PIN_KEYS[i], source)
        this.draw()
      } catch (e) {
        this.showError(e)
      }
    },

    showError(e) {
      logger.log('pin: ' + messageOf(e))
      try {
        if (this.view) this.view.text({ x: 60, y: MSG.y, w: 360, h: MSG.h, size: MSG.size, color: COLORS.error, text: t('error') + ': ' + messageOf(e) })
      } catch (e2) {
        // nothing more to do
      }
    },

    draw() {
      if (this.life.dead || !this.view || !this.pad) return
      const pv = this.pad.view()
      const focus = this.nav ? this.nav.index : -1
      const demo = phoneOf(session().menu).demo ? t('demo') : ''
      const key = JSON.stringify([pv, focus, demo])
      if (key === this.drawn) return
      this.drawn = key
      const v = this.view
      v.clear()
      // The marks of the digits: dots, or a short line for none.
      if (pv.count > 0) {
        for (let i = 0; i < pv.count; i++) {
          v.add(hmUI.widget.CIRCLE, { center_x: px(CX + (i - (pv.count - 1) / 2) * DOTS.gap), center_y: px(DOTS.y), radius: px(DOTS.r), color: COLORS.text })
        }
      } else {
        v.add(hmUI.widget.FILL_RECT, { x: px(CX - 22), y: px(DOTS.y - 2), w: px(44), h: px(4), radius: px(2), color: 0x3a3d42 })
      }
      v.text({ x: 50, y: MSG.y, w: 380, h: MSG.h, size: MSG.size, color: toneColor(pv.tone), text: pv.msg })
      const x0 = CX - (3 * KEY.w + 2 * KEY.gap) / 2
      PIN_KEYS.forEach((k, i) => {
        const kx = x0 + (i % 3) * (KEY.w + KEY.gap)
        const ky = KEY.top + Math.floor(i / 3) * (KEY.h + KEY.gap)
        const ok = k === 'ok'
        v.add(
          hmUI.widget.BUTTON,
          {
            x: px(kx),
            y: px(ky),
            w: px(KEY.w),
            h: px(KEY.h),
            radius: px(KEY.radius),
            normal_color: ok ? COLORS.accent : KEY_FILL,
            press_color: ok ? 0xcc7a29 : KEY_PRESS,
            text: '',
            click_func: () => this.press(i, 'touch')
          },
          true
        )
        if (k === 'del') {
          v.add(hmUI.widget.IMG, { x: px(kx + (KEY.w - 36) / 2), y: px(ky + (KEY.h - 26) / 2), w: px(36), h: px(26), src: PIN_DEL_SRC })
        } else {
          v.text({ x: kx, y: ky, w: KEY.w, h: KEY.h, size: ok ? 24 : 28, color: ok ? COLORS.ink : COLORS.text, text: ok ? t('pinOk') : k })
        }
        if (i === focus) {
          v.add(hmUI.widget.STROKE_RECT, { x: px(kx), y: px(ky), w: px(KEY.w), h: px(KEY.h), radius: px(KEY.radius), line_width: px(4), color: COLORS.text })
        }
      })
      v.demoLine(demo, DEMO_Y)
    }
  })
)
