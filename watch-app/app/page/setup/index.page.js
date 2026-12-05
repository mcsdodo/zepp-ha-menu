import { BasePage } from '@zeppos/zml/base-page'
import * as hmUI from '@zos/ui'
import { px } from '@zos/utils'
import { replace } from '@zos/router'

import { createItemView, COLORS } from '../common/item-view.js'
import { bindKeys } from '../common/keys.js'
import { phoneConnected } from '../common/cache-store.js'
import { t, session, requester, logger, messageOf, CACHE } from '../common/app-session.js'
import { HOME_PAGE } from '../../shared/list-model.js'
import { errorText } from '../../shared/texts.js'
import { BLE_ERROR } from '../../shared/link.js'
import { METHODS, READ_TIMEOUT_MS } from '../../shared/messages.js'
import { clearSession } from '../../shared/session.js'
import { ICON_FONT, LOGO_GLYPH, glyphText } from '../../shared/assets.js'

// The "Not set up" screen (SPEC.md, "Setup and demo"; ha-integration/
// DESIGN.md 8.10; screens.json "setup"; spec_page.py setup_body()). The
// list page replaces itself with this page when a read gets NOT_SET_UP and
// there is no cache. The row "Try the demo" sends DEMO {on: true}, then the
// home page comes back and reads MENU at once. SELECT presses the row. BACK
// closes the app (the page replaced the home page).

const CX = 240
const LOGO = { y: 56, size: 56 }
const TITLE = { y: 136, h: 40, size: 30 }
const HINT = { x: 70, y: 182, w: 340, h: 100, size: 20 }
const BTN = { x: 90, y: 300, w: 300, h: 74, radius: 24 }
const STATUS = { y: 386, h: 28, size: 20 }

Page(
  BasePage({
    onInit() {
      this.life = { dead: false }
      this.view = null
      this.busy = false
      this.status = ''
    },

    build() {
      const life = this.life
      try {
        this.view = createItemView()
        const v = this.view
        v.text({ x: CX - 40, y: LOGO.y, w: 80, h: 70, size: LOGO.size, color: 0xd6d9dc, text: glyphText(LOGO_GLYPH), font: ICON_FONT }, true)
        v.text({ x: 40, y: TITLE.y, w: 400, h: TITLE.h, size: TITLE.size, color: COLORS.text, text: t('notSetUp') }, true)
        v.text({ x: HINT.x, y: HINT.y, w: HINT.w, h: HINT.h, size: HINT.size, color: COLORS.note, text: t('notSetUpHint'), wrap: true }, true)
        v.keep(
          hmUI.widget.BUTTON,
          {
            x: px(BTN.x),
            y: px(BTN.y),
            w: px(BTN.w),
            h: px(BTN.h),
            radius: px(BTN.radius),
            normal_color: COLORS.rowBg,
            press_color: COLORS.rowPress,
            color: COLORS.accent,
            text_size: px(24),
            text: t('tryDemo'),
            click_func: () => this.tryDemo()
          },
          true
        )
        v.keep(hmUI.widget.STROKE_RECT, { x: px(BTN.x), y: px(BTN.y), w: px(BTN.w), h: px(BTN.h), radius: px(BTN.radius), line_width: px(3), color: COLORS.accent })
        bindKeys(
          {
            handle: (key, event) => {
              if (key === 'select' && event === 'click') {
                this.tryDemo()
                return true
              }
              return key === 'select'
            }
          },
          () => life.dead,
          (e) => this.showStatus(t('error') + ': ' + messageOf(e))
        )
      } catch (e) {
        logger.log('setup: ' + messageOf(e))
      }
    },

    onDestroy() {
      this.life.dead = true
      if (this.view) this.view.destroy()
    },

    showStatus(text, red) {
      if (this.life.dead || !this.view) return
      this.view.clear()
      this.view.text({ x: 60, y: STATUS.y, w: 360, h: STATUS.h, size: STATUS.size, color: red ? COLORS.error : COLORS.note, text: text })
    },

    // DEMO {on: true} (DESIGN.md 8.10): the Side Service turns the demo on,
    // then the home page reads MENU. The demo answer clears the cache of the
    // session (cache.js switchOf).
    tryDemo() {
      if (this.busy || this.life.dead) return
      const life = this.life
      if (!phoneConnected()) {
        this.showStatus(errorText(BLE_ERROR, t), true)
        return
      }
      this.busy = true
      this.showStatus(t('loading'))
      requester(this)(METHODS.DEMO, { on: true }, READ_TIMEOUT_MS).then(
        () => {
          if (life.dead) return
          clearSession(session(), CACHE)
          try {
            replace({ url: HOME_PAGE })
          } catch (e) {
            this.busy = false
            this.showStatus(t('error') + ': ' + messageOf(e), true)
          }
        },
        (err) => {
          if (life.dead) return
          this.busy = false
          this.showStatus(errorText(err, t), true)
        }
      )
    }
  })
)
