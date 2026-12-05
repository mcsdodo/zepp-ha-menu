import { BasePage } from '@zeppos/zml/base-page'
import * as hmUI from '@zos/ui'
import { px } from '@zos/utils'
import { back } from '@zos/router'

import { createItemView, toneColor, KEY_FILL, KEY_PRESS, COLORS } from '../common/item-view.js'
import { bindKeys } from '../common/keys.js'
import { phoneConnected } from '../common/cache-store.js'
import { t, session, itemDeps, keepAwake, logger, messageOf } from '../common/app-session.js'
import { createLevelScreen } from '../../shared/item-screen.js'
import { estimateTextWidth } from '../../shared/list-geometry.js'
import { phoneOf, paramsOf, str } from '../../shared/session.js'
import { LEVEL_MINUS_SRC, LEVEL_PLUS_SRC } from '../../shared/assets.js'

// The level screen (SPEC.md, "Item screens"; ha-integration/DESIGN.md 8.5;
// screens.json "level"; spec_page.py level_body()). The value in large type
// with its unit, a bar from min to max, - and + for touch, and OK. UP and
// DOWN change the value by one step on the watch, SELECT or OK sends it,
// BACK goes back with no call. No timed refresh.
// Router params: {"id": "<item id>"}.

const CX = 240
const VALUE = { y: 140, h: 64, size: 72 }
const UNIT = { size: 30 }
const BAR = { x: 90, y: 218, w: 300, h: 12 }
const RANGE = { y: 238, h: 24, size: 17 }
const BTN = { cy: 338, dx: 118, r: 40, ok: 46 }
const STATUS = { y: 398, h: 28, size: 20 }

// Keys of the level screen (SPEC.md, "Keys and gestures"): UP and DOWN
// change the value, SELECT sends it. BACK keeps the system default.
function levelKeys(screen, onSend, onDraw) {
  return {
    handle(key, event) {
      if (key === 'up' || key === 'down') {
        if (event === 'click' || event === 'long') {
          screen.step(key === 'up' ? 1 : -1)
          onDraw()
          return true
        }
        return event === 'release'
      }
      if (key === 'select') {
        if (event === 'click') {
          onSend('key')
          return true
        }
        return event === 'long'
      }
      return false
    }
  }
}

Page(
  BasePage({
    onInit(params) {
      this.life = { dead: false }
      this.id = str(paramsOf(params).id)
      this.view = null
      this.screen = null
      this.drawn = ''
      this.awake = null
    },

    build() {
      const life = this.life
      try {
        const st = session()
        this.awake = keepAwake(st)
        this.view = createItemView()
        this.screen = createLevelScreen(
          itemDeps(this, this.id, () => phoneConnected(), {
            onChange: () => this.draw()
          })
        )
        const item = this.screen.call.item()
        if (!item) {
          back()
          return
        }
        this.view.backTitle(str(item.name), () => back())
        bindKeys(
          levelKeys(this.screen, (src) => this.send(src), () => this.draw()),
          () => life.dead,
          (e) => this.showError(e),
          () => this.awake.poke()
        )
        this.awake.poke(true)
        this.draw()
      } catch (e) {
        this.showError(e)
      }
    },

    onDestroy() {
      this.life.dead = true
      if (this.screen) this.screen.call.destroy()
      if (this.view) this.view.destroy()
    },

    send(source) {
      try {
        if (this.life.dead || !this.screen) return
        this.screen.send(source)
        this.draw()
      } catch (e) {
        this.showError(e)
      }
    },

    step(dir) {
      if (this.life.dead || !this.screen) return
      this.awake.poke()
      this.screen.step(dir)
      this.draw()
    },

    showError(e) {
      logger.log('level: ' + messageOf(e))
      try {
        if (this.view) this.view.text({ x: 60, y: STATUS.y, w: 360, h: STATUS.h, size: STATUS.size, color: COLORS.error, text: t('error') + ': ' + messageOf(e) })
      } catch (e2) {
        // nothing more to do
      }
    },

    draw() {
      if (this.life.dead || !this.view || !this.screen) return
      const item = this.screen.call.item()
      if (!item) {
        back()
        return
      }
      const lv = this.screen.view(t)
      const st = session()
      const demo = phoneOf(st.menu).demo ? t('demo') : ''
      const key = JSON.stringify([lv, demo])
      if (key === this.drawn) return
      this.drawn = key
      const v = this.view
      v.clear()
      v.demoLine(demo)
      // The value and the unit: the unit text is smaller, after the value.
      const parts = lv.text.split(' ')
      const value = parts[0]
      const unit = parts.length > 1 ? parts.slice(1).join(' ') : ''
      const vw = estimateTextWidth(value, VALUE.size) * 1.05
      v.text({ x: 40, y: VALUE.y, w: 400 - (unit ? 40 : 0), h: VALUE.h, size: VALUE.size, color: COLORS.text, text: value })
      if (unit) {
        v.text({ x: CX - 20 + vw / 2 + 8, y: VALUE.y + 22, w: 90, h: 40, size: UNIT.size, color: COLORS.note, text: unit, align: 'left' })
      }
      v.add(hmUI.widget.FILL_RECT, { x: px(BAR.x), y: px(BAR.y), w: px(BAR.w), h: px(BAR.h), radius: px(BAR.h / 2), color: 0x2a2d31 })
      const fw = Math.round(BAR.w * lv.fraction)
      if (fw > 0) v.add(hmUI.widget.FILL_RECT, { x: px(BAR.x), y: px(BAR.y), w: px(Math.max(fw, BAR.h)), h: px(BAR.h), radius: px(BAR.h / 2), color: COLORS.accent })
      v.text({ x: BAR.x, y: RANGE.y, w: 120, h: RANGE.h, size: RANGE.size, color: COLORS.note, text: lv.min, align: 'left' })
      v.text({ x: BAR.x + BAR.w - 120, y: RANGE.y, w: 120, h: RANGE.h, size: RANGE.size, color: COLORS.note, text: lv.max, align: 'right' })
      for (const [dx, dir, src] of [[-BTN.dx, -1, LEVEL_MINUS_SRC], [BTN.dx, 1, LEVEL_PLUS_SRC]]) {
        v.circleButton(CX + dx, BTN.cy, BTN.r, KEY_FILL, KEY_PRESS, () => this.step(dir))
        v.add(hmUI.widget.IMG, { x: px(CX + dx - 14), y: px(BTN.cy - 14), w: px(28), h: px(28), src: src })
      }
      v.circleButton(CX, BTN.cy, BTN.ok, COLORS.accent, 0xcc7a29, () => this.send('touch'))
      v.text({ x: CX - BTN.ok, y: BTN.cy - 20, w: 2 * BTN.ok, h: 40, size: 26, color: COLORS.ink, text: t('pinOk') })
      const s = lv.status
      const text = s.phase === 'confirm' ? s.text + ': ' + s.sub : s.text
      v.text({ x: 70, y: STATUS.y, w: 340, h: STATUS.h, size: STATUS.size, color: toneColor(s.tone), text: text })
    }
  })
)
