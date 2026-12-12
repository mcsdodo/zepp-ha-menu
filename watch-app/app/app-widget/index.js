import { createWidget, deleteWidget, widget, align, text_style, getAppWidgetSize, setAppWidgetSize } from '@zos/ui'
import { px, log as Logger } from '@zos/utils'
import { push } from '@zos/router'
import * as router from '@zos/router'
import { LocalStorage } from '@zos/storage'
import { getText } from '@zos/i18n'
import { getLanguage } from '@zos/settings'
import { onKey, KEY_SELECT, KEY_EVENT_CLICK } from '@zos/interaction'

import { loadCache } from '../shared/cache.js'
import { findItem } from '../shared/list-model.js'
import { cardOf } from '../shared/card-model.js'
import { makeT } from '../shared/i18n.js'
import { cardTexts } from '../shared/card-texts.js'
import { appConstantOf } from '../shared/item-screens.js'
import { ICON_FONT, LOGO_GLYPH, glyphText } from '../shared/assets.js'

// The shortcut card (SPEC.md, "Shortcut card"; screens.json "card",
// "card-title", "card-old", "card-empty", "card-restart", "card-demo"). It
// reads the cache of the app and sends nothing: a tile with a call opens
// the action screen, and that page sends the CALL (shared/card-action.js).
//
// Texts: getText of @zos/i18n, with the table of shared/card-texts.js for
// the language of getLanguage() when getText gives nothing (DESIGN.md 8.9:
// that getText works in an app widget is not verified).
//
// Measured on the T-Rex 3 Pro: w 400, h 264, margin 40,
// radius 36 (the fallback). The card takes w, margin and radius from
// getAppWidgetSize() (December 2026 on the T-Rex 3 Pro: w 436, margin 22):
// a firmware can give a wider card, and a card of fixed
// width then leaves the right part of the system card empty. x counts from
// the screen edge (not from the card edge, as the docs say), y from the top
// of the card. The system draws a grey card; the
// card fills it with its own color.

const logger = Logger.getLogger('ha-menu')
const HOME_PAGE = 'page/home/index.page'
const ACTION_PAGE = 'page/action/index.page'
const PIN_PAGE = 'page/pin/index.page'
const ITEM_PAGES = {
  cover: 'page/cover/index.page',
  level: 'page/level/index.page',
  select: 'page/select/index.page',
  info: 'page/history/index.page'
}

function makeCardT() {
  let table = null
  try {
    table = cardTexts(getLanguage())
  } catch (e) {
    table = cardTexts(null)
  }
  return makeT((key) => getText(key), table)
}

const CARD = { w: 400, h: 264, margin: 40, radius: 36 }
const TILE = { x: 16, y: 50, w: 180, h: 95, gap: 8, radius: 24 }
const C = {
  card: 0x16181b, tile: 0x24272b, bad: 0x3d1a18, press: 0x3a3d42,
  text: 0xffffff, title: 0xd6d9dc, muted: 0x9aa0a6
}
const TONES = { ok: 0x3ddc84, bad: 0xff5a52, on: 0xff9933, muted: 0x8d939a }

function open(url, params) {
  try {
    push(params ? { url: url, params: typeof params === 'string' ? params : JSON.stringify(params) } : { url: url })
  } catch (e) {
    logger.log('card push: ' + (e && e.message))
  }
}

// An app tile (DESIGN.md 8.5, "App row"): launchApp in try / catch. If it
// fails, the app opens on the item.
function launch(tile, cache) {
  const item = cache ? findItem(cache.menu, tile.id) : null
  const name = appConstantOf(item)
  const appId = name ? router[name] : undefined
  if (typeof appId === 'number') {
    try {
      router.launchApp({ appId: appId, native: true })
      return
    } catch (e) {
      logger.log('card launchApp: ' + (e && e.message))
    }
  }
  open(tile.page ? tile.page.url : HOME_PAGE, tile.page ? tile.page.params : null)
}

// A tile tap (SPEC.md, "Shortcut card", "Tap"; DESIGN.md 8.7). This tap is
// tap 1: an action or a toggle needs 2 taps, 3 with a confirm (the action
// screen counts them). A PIN item opens the PIN pad; a group, a cover, a
// level, a select and an info item with history open their screen.
function openTile(tile, cache) {
  switch (tile.act) {
    case 'home':
      open(HOME_PAGE)
      return
    case 'call':
      open(ACTION_PAGE, { id: tile.id })
      return
    case 'pin':
      open(PIN_PAGE, { id: tile.id, key: tile.id, confirmed: false })
      return
    case 'screen':
      open(ITEM_PAGES[tile.type] || HOME_PAGE, { id: tile.id })
      return
    case 'app':
      launch(tile, cache)
      return
    default:
      // 'group' and 'open' carry their page (card-model.js).
      if (tile.page) open(tile.page.url, tile.page.params)
      else open(HOME_PAGE)
  }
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
    this.focused = true
    this.draw()
    this.bindSelect()
  },

  onPause() {
    this.focused = false
  },

  onDestroy() {
    this.focused = false
  },

  // SELECT on the card with the focus does the tap of the tile of
  // card.select, else opens the home screen, as a tap on the title (SPEC.md,
  // "Shortcut card", "SELECT key"; DESIGN.md 8.7). onKey has one
  // registration, so the card does not call offKey: that could remove the
  // keys of the page that the card opened. The flag makes the callback keep
  // the system action when the card has no focus, and every other key keeps
  // its system action (false), as in page/common/keys.js.
  bindSelect() {
    try {
      onKey({
        callback: (key, ev) => {
          if (!this.focused) return false
          if (key === KEY_SELECT && ev === KEY_EVENT_CLICK) {
            const sel = this.card ? this.card.select : null
            if (sel) openTile(sel, this.cache)
            else open(HOME_PAGE)
            return true
          }
          return false
        }
      })
    } catch (e) {
      logger.log('card onKey: ' + (e && e.message))
    }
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
      const cache = loadCache(new LocalStorage())
      this.cache = cache
      if (!this.t) this.t = makeCardT()
      const card = cardOf(cache, Date.now(), this.t)
      this.card = card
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
      if (size && !this.sizeLogged) {
        this.sizeLogged = true
        logger.log('card size: w ' + size.w + ' h ' + size.h + ' margin ' + size.margin + ' radius ' + size.radius)
      }
      const x0 = size && typeof size.margin === 'number' ? size.margin : CARD.margin
      const radius = size && size.radius ? size.radius : CARD.radius
      // The width of the system card, in design px (px() scales it).
      this.w = size && typeof size.w === 'number' && size.w > 200 ? size.w : CARD.w
      this.tileW = Math.floor((this.w - 2 * TILE.x - TILE.gap) / 2)
      // The card itself is the button of the title and of the empty card.
      this.button(x0, 0, this.w, CARD.h, radius, C.card, C.card, () => open(HOME_PAGE))
      if (!card) this.drawEmpty(x0)
      else this.drawTiles(x0, card)
    } catch (e) {
      logger.log('card draw: ' + (e && e.message))
    }
  },

  drawEmpty(x0) {
    const center = { align_h: align.CENTER_H }
    this.text(x0, 40, this.w, 72, 64, C.title, glyphText(LOGO_GLYPH), Object.assign({ font: ICON_FONT }, center))
    this.text(x0 + 16, 132, this.w - 32, 36, 26, C.text, this.t('cardEmpty'), center)
    this.text(x0 + 16, 172, this.w - 32, 30, 21, C.muted, this.t('cardEmptyHint'), center)
  },

  // The title line: the card title from HA, else "HA Menu", with the age
  // (DESIGN.md 8.7). A cache of another build: "Restart the watch" in red in
  // the title line (screens.json "card-restart"). Demo: the pill "Demo"
  // after the title (screens.json "card-demo").
  drawTiles(x0, card) {
    const ageW = 150
    if (card.restart) {
      this.text(x0 + 30, 14, this.w - 60 - ageW, 30, 20, TONES.bad, this.t('restartWatch'))
    } else {
      const titleW = this.w - 60 - ageW - (card.demo ? 72 : 0)
      this.text(x0 + 30, 14, titleW, 30, 20, C.title, card.title)
      if (card.demo) {
        const pw = 62
        const px0 = x0 + 30 + titleW + 8
        this.add(widget.FILL_RECT, { x: px(px0), y: px(17), w: px(pw), h: px(24), radius: px(12), color: TONES.on })
        this.text(px0, 15, pw, 28, 16, 0x000000, this.t('cardDemo'), { align_h: align.CENTER_H })
      }
    }
    this.text(x0 + this.w - 30 - ageW, 14, ageW, 30, 20, card.old ? C.text : C.muted, card.age, { align_h: align.RIGHT })
    const tw = this.tileW
    card.tiles.forEach((t, i) => {
      const x = x0 + TILE.x + (i % 2) * (tw + TILE.gap)
      const y = TILE.y + Math.floor(i / 2) * (TILE.h + TILE.gap)
      const tone = TONES[t.tone] || TONES.muted
      this.button(x, y, tw, TILE.h, TILE.radius, t.bad ? C.bad : C.tile, C.press, () => openTile(t, this.cache))
      this.text(x + 14, y + 12, 36, 36, 34, t.tone === 'muted' ? C.title : tone, glyphText(t.glyph), { font: ICON_FONT })
      this.text(x + 56, y + 15, tw - 64, 30, 19, tone, t.sub)
      // A tile whose row is not shown now is grey (DESIGN.md 8.7).
      this.text(x + 14, y + 53, tw - 22, 32, 21, t.grey ? C.muted : C.text, t.name)
    })
  }
})
