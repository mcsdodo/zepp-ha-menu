import * as hmUI from '@zos/ui'
import { px } from '@zos/utils'

import { TITLE_BACK, BACK, DEMO_LINE } from '../../shared/list-geometry.js'
import { BACK_SRC } from '../../shared/assets.js'
import { COLORS } from './list-view.js'

// The widgets of an item screen (cover, level, select, PIN, history, setup;
// spec_page.py cover_body() and the others). A screen is drawn again whole
// when its content changes; the widgets of one draw are in one list.

export { COLORS }
export const TONE_COLORS = { ok: 0x3ddc84, bad: 0xff5a52, on: 0xff9933, muted: 0x8d939a, plain: 0xffffff }
export const ICON_COLORS = { ok: 0x3ddc84, bad: 0xff5a52, on: 0xff9933, muted: 0xd6d9dc, plain: 0xd6d9dc }
export const KEY_FILL = 0x1d2024
export const KEY_PRESS = 0x2a2d31

export function toneColor(tone) {
  return Object.prototype.hasOwnProperty.call(TONE_COLORS, tone) ? TONE_COLORS[tone] : TONE_COLORS.muted
}

// A widget that lies on top of a button must not take the touch.
export function passTouch(w) {
  if (w && w.setEnable) w.setEnable(false)
  return w
}

export function createItemView() {
  let widgets = []
  let fixed = []

  function make(list, type, props, touch) {
    const w = hmUI.createWidget(type, props)
    list.push(w)
    return touch ? w : passTouch(w)
  }

  const v = {
    // A widget of the current draw (deleted by clear()).
    add(type, props, touch) {
      return make(widgets, type, props, touch)
    },
    // A widget that stays (the title, the back button).
    keep(type, props, touch) {
      return make(fixed, type, props, touch)
    },
    clear() {
      for (const w of widgets) {
        try {
          hmUI.deleteWidget(w)
        } catch (e) {
          // already gone
        }
      }
      widgets = []
    },
    // A text in design px. o: { x, y, w, h, size, color, text, align, wrap, font }
    text(o, keep) {
      const props = {
        x: px(o.x),
        y: px(o.y),
        w: px(o.w),
        h: px(o.h),
        color: o.color,
        text_size: px(o.size),
        align_h: o.align === 'left' ? hmUI.align.LEFT : o.align === 'right' ? hmUI.align.RIGHT : hmUI.align.CENTER_H,
        align_v: hmUI.align.CENTER_V,
        text_style: o.wrap ? hmUI.text_style.WRAP : hmUI.text_style.ELLIPSIS,
        text: o.text || ''
      }
      if (o.font) props.font = o.font
      return keep ? v.keep(hmUI.widget.TEXT, props) : v.add(hmUI.widget.TEXT, props)
    },
    // The title with the back chevron (as the group screen). onBack: a tap
    // on the title line.
    backTitle(title, onBack) {
      v.keep(
        hmUI.widget.BUTTON,
        {
          x: px(BACK.touchX),
          y: px(BACK.touchY),
          w: px(BACK.touchW),
          h: px(BACK.touchH),
          radius: px(BACK.touchH / 2),
          normal_color: COLORS.bg,
          press_color: COLORS.rowPress,
          text: '',
          click_func: () => onBack()
        },
        true
      )
      v.keep(hmUI.widget.IMG, { x: px(BACK.x), y: px(BACK.y), w: px(BACK.w), h: px(BACK.h), src: BACK_SRC })
      v.text({ x: TITLE_BACK.x, y: TITLE_BACK.y, w: TITLE_BACK.w, h: TITLE_BACK.h, size: TITLE_BACK.size, color: COLORS.text, text: title }, true)
    },
    // The demo line "Demo: nothing is sent" (DESIGN.md 8.10) at y, '' for none.
    demoLine(text, y) {
      if (!text) return null
      return v.text({ x: DEMO_LINE.x, y: typeof y === 'number' ? y : DEMO_LINE.y, w: DEMO_LINE.w, h: DEMO_LINE.h, size: DEMO_LINE.size, color: COLORS.accent, text: text })
    },
    // A round button: a BUTTON with the radius of its half size.
    circleButton(cx, cy, r, fill, press, onTap) {
      return v.add(
        hmUI.widget.BUTTON,
        {
          x: px(cx - r),
          y: px(cy - r),
          w: px(2 * r),
          h: px(2 * r),
          radius: px(r),
          normal_color: fill,
          press_color: press,
          text: '',
          click_func: onTap
        },
        true
      )
    },
    // A focus ring around a circle.
    circleRing(cx, cy, r, color, width) {
      return v.add(hmUI.widget.ARC, {
        x: px(cx - r - width / 2),
        y: px(cy - r - width / 2),
        w: px(2 * r + width),
        h: px(2 * r + width),
        radius: px(r),
        start_angle: 0,
        end_angle: 360,
        line_width: px(width),
        color: color
      })
    },
    destroy() {
      v.clear()
      for (const w of fixed) {
        try {
          hmUI.deleteWidget(w)
        } catch (e) {
          // already gone
        }
      }
      fixed = []
    }
  }
  return v
}
