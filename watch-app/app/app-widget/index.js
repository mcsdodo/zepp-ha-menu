import { createWidget, deleteWidget, widget, align, text_style, getAppWidgetSize, setAppWidgetSize } from '@zos/ui'
import { px, log as Logger } from '@zos/utils'
import { push } from '@zos/router'
import { LocalStorage } from '@zos/storage'

import { loadCache } from '../shared/cache.js'
import { cardOf } from '../shared/card-model.js'
import { ICON_FONT, LOGO_GLYPH, glyphText } from '../shared/assets.js'
import { TEXTS } from '../shared/texts.js'

// The shortcut card (SPEC.md, "Shortcut card"; screens.json "card",
// "card-old", "card-empty"). It reads the cache of the app and sends nothing:
// a tile with a call opens the action screen, and that page sends the CALL
// (shared/card-action.js).
//
// Measured on the T-Rex 3 Pro (2026-12-03): w 400, h 264, margin 40,
// radius 36. x counts from the screen edge (not from the card edge, as the
// docs say), y from the top of the card. The system draws a grey card; the
// card fills it with its own color.

const logger = Logger.getLogger('ha-menu')
const HOME_PAGE = 'page/home/index.page'
const GROUP_PAGE = 'page/group/index.page'
const ACTION_PAGE = 'page/action/index.page'

const CARD = { w: 400, h: 264, margin: 40, radius: 36 }
const TILE = { x: 16, y: 50, w: 180, h: 95, gap: 8, radius: 24 }
const C = {
  card: 0x16181b, tile: 0x24272b, bad: 0x3d1a18, press: 0x3a3d42,
  text: 0xffffff, title: 0xd6d9dc, muted: 0x9aa0a6
}
const TONES = { ok: 0x3ddc84, bad: 0xff5a52, on: 0xff9933, muted: 0x8d939a }

function open(url, params) {
  try {
    push(params ? { url: url, params: JSON.stringify(params) } : { url: url })
  } catch (e) {
    logger.log('card push: ' + (e && e.message))
  }
}

// A tile tap does the action of the item (SPEC.md, "Shortcut card", "Tap").
// This tap is tap 1: the action needs 2 taps, 3 with a confirm.
function openTile(t) {
  if (t.act === 'home') open(HOME_PAGE)
  else if (t.group) open(GROUP_PAGE, { path: t.path })
  else if (t.act === 'call') open(ACTION_PAGE, { path: t.path })
  else open(HOME_PAGE, { focus: t.path })
}

AppWidget({
  build() {
    this.widgets = []
    this.drawn = ''
    try {
      setAppWidgetSize({ h: px(CARD.h) })
    } catch (e) {
      logger.log('card size: ' + (e && e.message))
    }
    this.draw()
  },

  // The card comes into view again: the age, and a newer cache.
  onResume() {
    this.draw()
  },

  add(type, props, touch) {
    const w = createWidget(type, props)
    this.widgets.push(w)
    // A text over a button must not take the tap.
    if (!touch && w && w.setEnable) w.setEnable(false)
    return w
  },

  text(x, y, w, h, size, color, text, more) {
    this.add(widget.TEXT, Object.assign({
      x: px(x), y: px(y), w: px(w), h: px(h), text_size: px(size), color: color,
      align_h: align.LEFT, align_v: align.CENTER_V, text_style: text_style.ELLIPSIS, text: text
    }, more || {}))
  },

  button(x, y, w, h, radius, color, press, onTap) {
    this.add(widget.BUTTON, {
      x: px(x), y: px(y), w: px(w), h: px(h), radius: px(radius),
      normal_color: color, press_color: press, text: '', click_func: onTap
    }, true)
  },

  draw() {
    try {
      // A new LocalStorage each time: the app writes the cache in another page.
      const card = cardOf(loadCache(new LocalStorage()), Date.now())
      const key = JSON.stringify(card)
      if (this.widgets.length && key === this.drawn) return
      this.drawn = key
      for (const w of this.widgets) deleteWidget(w)
      this.widgets = []
      let size = null
      try {
        size = getAppWidgetSize()
      } catch (e) {
        // the measured sizes
      }
      const x0 = size && typeof size.margin === 'number' ? size.margin : CARD.margin
      const radius = size && size.radius ? size.radius : CARD.radius
      // The card itself is the button of the title and of the empty card.
      this.button(x0, 0, CARD.w, CARD.h, radius, C.card, C.card, () => open(HOME_PAGE))
      if (!card) this.drawEmpty(x0)
      else this.drawTiles(x0, card)
    } catch (e) {
      logger.log('card draw: ' + (e && e.message))
    }
  },

  drawEmpty(x0) {
    const center = { align_h: align.CENTER_H }
    this.text(x0, 40, CARD.w, 72, 64, C.title, glyphText(LOGO_GLYPH), Object.assign({ font: ICON_FONT }, center))
    this.text(x0 + 16, 132, CARD.w - 32, 36, 26, C.text, TEXTS.cardEmpty, center)
    this.text(x0 + 16, 172, CARD.w - 32, 30, 21, C.muted, TEXTS.cardEmptyHint, center)
  },

  drawTiles(x0, card) {
    this.text(x0 + 30, 14, 160, 30, 20, C.title, TEXTS.appName)
    this.text(x0 + 200, 14, 170, 30, 20, card.old ? C.text : C.muted, card.age, { align_h: align.RIGHT })
    card.tiles.forEach((t, i) => {
      const x = x0 + TILE.x + (i % 2) * (TILE.w + TILE.gap)
      const y = TILE.y + Math.floor(i / 2) * (TILE.h + TILE.gap)
      const tone = TONES[t.tone] || TONES.muted
      this.button(x, y, TILE.w, TILE.h, TILE.radius, t.bad ? C.bad : C.tile, C.press, () => openTile(t))
      this.text(x + 14, y + 12, 36, 36, 34, t.tone === 'muted' ? C.title : tone, glyphText(t.glyph), { font: ICON_FONT })
      this.text(x + 56, y + 15, TILE.w - 64, 30, 19, tone, t.sub)
      this.text(x + 14, y + 53, TILE.w - 22, 32, 21, C.text, t.name)
    })
  }
})
