import { createWidget, widget, align, prop, getAppWidgetSize, setAppWidgetSize } from '@zos/ui'
import { px } from '@zos/utils'
import { push } from '@zos/router'

import { readCache } from '../page/common/cache-store.js'
import { ICON_FONT, glyphText, DEFAULT_GLYPH } from '../shared/assets.js'
import { ROW_GLYPHS } from '../shared/mdi-glyphs.js'
import { ageText } from '../shared/texts.js'

// TEST CARD (SPEC.md, "Shortcut card", "First step of the build"). It is not
// the design. It shows what a shortcut card can do on this watch: the real
// size, the app cache, the icon font, a tap on one part of the card. Each
// check is in its own try, and its error shows on the card.

const HOME_PAGE = 'page/home/index.page'
const GROUP_PAGE = 'page/group/index.page'
const CARD_H = 264

function attempt(fn) {
  try {
    return fn()
  } catch (e) {
    return 'ERR ' + (e && e.message ? e.message : e)
  }
}

function line(y, text, color) {
  return createWidget(widget.TEXT, {
    x: px(24), y: px(y), w: px(340), h: px(30),
    text_size: px(21), color: color, align_h: align.LEFT, align_v: align.CENTER_V, text: text
  })
}

function sizeText() {
  const s = getAppWidgetSize()
  return 'w' + s.w + ' h' + s.h + ' m' + s.margin + ' r' + s.radius
}

function cacheText() {
  const c = readCache()
  if (!c) return 'cache: none'
  return 'cache: ' + c.menu.items.length + ', ' + (c.at === null ? '?' : ageText(Date.now() - c.at))
}

// The path of the first group in the cache, to test params of push().
function groupPath() {
  const c = readCache()
  const g = c && c.menu.items.filter((it) => it.type === 'group')[0]
  return g ? g.path : ''
}

function button(x, text, onTap) {
  createWidget(widget.BUTTON, {
    x: px(x), y: px(176), w: px(164), h: px(68), radius: px(20),
    normal_color: 0x24272b, press_color: 0x3a3d42, color: 0xffffff, text_size: px(22),
    text: text, click_func: onTap
  })
}

AppWidget({
  build() {
    this.resumes = 0
    attempt(() => setAppWidgetSize({ h: px(CARD_H) }))
    line(14, 'HA Menu test', 0xff9933)
    line(46, attempt(sizeText), 0xffffff)
    this.cacheLine = line(78, attempt(cacheText), 0xffffff)
    this.resumeLine = line(110, 'resume: 0', 0x9aa0a6)
    attempt(() =>
      createWidget(widget.TEXT, {
        x: px(290), y: px(96), w: px(60), h: px(60), text_size: px(48), color: 0x3ddc84,
        font: ICON_FONT, text: glyphText(ROW_GLYPHS.garage || DEFAULT_GLYPH)
      })
    )
    button(24, 'Domov', () => {
      const r = attempt(() => push({ url: HOME_PAGE }))
      if (typeof r === 'string') this.resumeLine.setProperty(prop.TEXT, r)
    })
    button(200, 'Skupina', () => {
      const r = attempt(() => push({ url: GROUP_PAGE, params: JSON.stringify({ path: groupPath() }) }))
      if (typeof r === 'string') this.resumeLine.setProperty(prop.TEXT, r)
    })
  },

  onResume() {
    this.resumes = (this.resumes || 0) + 1
    if (this.resumeLine) this.resumeLine.setProperty(prop.TEXT, 'resume: ' + this.resumes)
    if (this.cacheLine) this.cacheLine.setProperty(prop.TEXT, attempt(cacheText))
  }
})
