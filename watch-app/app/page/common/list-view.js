import * as hmUI from '@zos/ui'
import { px } from '@zos/utils'

import {
  TITLE,
  TITLE_BACK,
  BACK,
  NOTE,
  STATUS,
  LIST,
  ROW,
  ROW_PARTS,
  RING,
  RESULT_BORDER,
  STRIP,
  LOADING,
  DIM_ALPHA,
  DEMO_LINE,
  CHIPS,
  headLayout,
  layoutChips,
  estimateTextWidth,
  rowTop,
  contentHeight,
  scrollForRow,
  clampScroll
} from '../../shared/list-geometry.js'
import { iconBgSrc, glyphText, ICON_FONT, leadSrc, rightSrc, BACK_SRC } from '../../shared/assets.js'
import { screenShape } from '../../shared/list-model.js'
import { countdownOf, spinAngles } from '../../shared/row-actions.js'

// Colors of spec/screens.json and tools/spec_page.py (black background,
// the accent #ff9933 for "on" and for the focus ring).
export const COLORS = {
  bg: 0x000000,
  text: 0xffffff,
  rowBg: 0x16181b,
  rowPress: 0x24272b,
  note: 0x9aa0a6,
  error: 0xff5a52,
  accent: 0xff9933,
  ok: 0x3ddc84,
  // spec_page.py right_part() 'ring': the track is rgba(0,0,0,.25) on the
  // accent fill, so 0.75 x 0xff9933.
  ringTrack: 0xbf7326,
  ink: 0x000000
}
// 'ink': the black texts of a confirm row (accent fill).
const TONE_COLORS = { ok: 0x3ddc84, bad: 0xff5a52, on: 0xff9933, muted: 0x8d939a, plain: 0xffffff, ink: 0x000000 }

function toneColor(tone) {
  return Object.prototype.hasOwnProperty.call(TONE_COLORS, tone) ? TONE_COLORS[tone] : TONE_COLORS.muted
}

// The colors of the row icon glyph, by icon tone (spec_page.py row(): the
// neutral grey, the state colors, black on a confirm row).
const ICON_COLORS = { plain: 0xd6d9dc, ok: 0x3ddc84, bad: 0xff5a52, on: 0xff9933, confirm: 0x000000 }

function iconColor(tone) {
  return Object.prototype.hasOwnProperty.call(ICON_COLORS, tone) ? ICON_COLORS[tone] : ICON_COLORS.plain
}

// A widget that lies on top of a row button must not take the touch, so the
// tap reaches the button below (setEnable doc).
function passTouch(w) {
  if (w && w.setEnable) w.setEnable(false)
  return w
}

// The last resort when the view cannot be made: a red text in the middle of
// the screen, so the screen is not black (0.12.7 in
// platform.md, "Zepp OS problems that AmazHA fixed").
export function showFatal(text) {
  try {
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: px(60),
      y: px(150),
      w: px(360),
      h: px(180),
      color: COLORS.error,
      text_size: px(24),
      align_h: hmUI.align.CENTER_H,
      align_v: hmUI.align.CENTER_V,
      text_style: hmUI.text_style.WRAP,
      text: text
    })
  } catch (e) {
    // nothing more to do
  }
}

// The list screen: a title (with a back button on a group screen), a red
// strip, a note line (age, loading, errors), a status text for an empty
// screen, the first start spinner, and a VIEW_CONTAINER with one BUTTON per
// row. The page gives the rows (shared/list-model.js) and the head
// (shared/link.js headOf).
//
// opts: { back: bool, onBack(), onRowTap(index), onScroll(yoffset),
//         onScrollSet(posY), t }
//   onScrollSet: the view set the scroll itself (a new build of the list
//   for the strip, the demo line or the chips), not a drag.
//   t: the text function (shared/i18n.js).
export function createListView(opts) {
  const v = {
    title: null,
    note: null,
    status: null,
    container: null,
    children: [], // every widget in the container, to delete them one by one
    rows: [], // per row: { row, widgets: { icon, name, sub, lead, right } }
    ring: null,
    focusIndex: -1,
    shape: '',
    posY: 0, // the container pos_y: 0, or negative when the list scrolled down
    layout: headLayout({}), // the head parts and the list move with the strip, the demo line and the chips
    layoutKey: '{}',
    hasStrip: false,
    chips: [], // the chip widgets
    chipsKey: '',
    stripKey: '',
    noteKey: '',
    dim: false,
    lastRows: [],
    made: 0, // widgets made in the container (to see a new widget over a dim cover)
    loading: null, // { track, arc, text } of the first start screen
    dead: false
  }

  if (opts.back) {
    hmUI.createWidget(hmUI.widget.BUTTON, {
      x: px(BACK.touchX),
      y: px(BACK.touchY),
      w: px(BACK.touchW),
      h: px(BACK.touchH),
      radius: px(BACK.touchH / 2),
      normal_color: COLORS.bg,
      press_color: COLORS.rowPress,
      text: '',
      click_func: () => {
        if (!v.dead) opts.onBack()
      }
    })
    passTouch(
      hmUI.createWidget(hmUI.widget.IMG, { x: px(BACK.x), y: px(BACK.y), w: px(BACK.w), h: px(BACK.h), src: BACK_SRC })
    )
  }
  const t = opts.back ? TITLE_BACK : TITLE
  v.title = passTouch(
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: px(t.x),
      y: px(t.y),
      w: px(t.w),
      h: px(t.h),
      color: COLORS.text,
      text_size: px(t.size),
      align_h: hmUI.align.CENTER_H,
      align_v: hmUI.align.CENTER_V,
      text_style: hmUI.text_style.ELLIPSIS,
      text: ''
    })
  )
  v.note = passTouch(
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: px(NOTE.x),
      y: px(NOTE.y),
      w: px(NOTE.w),
      h: px(NOTE.h),
      color: COLORS.note,
      text_size: px(NOTE.size),
      align_h: hmUI.align.CENTER_H,
      align_v: hmUI.align.CENTER_V,
      text_style: hmUI.text_style.ELLIPSIS,
      text: ''
    })
  )
  v.status = hmUI.createWidget(hmUI.widget.TEXT, {
    x: px(STATUS.x),
    y: px(STATUS.y),
    w: px(STATUS.w),
    h: px(STATUS.h),
    color: COLORS.note,
    text_size: px(STATUS.size),
    align_h: hmUI.align.CENTER_H,
    align_v: hmUI.align.CENTER_V,
    text_style: hmUI.text_style.WRAP,
    text: ''
  })
  // The red strip (screens.json "offline"), hidden until there is a reason.
  v.stripBg = passTouch(
    hmUI.createWidget(hmUI.widget.FILL_RECT, {
      x: px(STRIP.x),
      y: px(STRIP.y),
      w: px(STRIP.w),
      h: px(STRIP.h),
      radius: px(STRIP.radius),
      color: STRIP.color
    })
  )
  v.stripText = passTouch(
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: px(STRIP.x + 8),
      y: px(STRIP.y),
      w: px(STRIP.w - 16),
      h: px(STRIP.h),
      color: COLORS.text,
      text_size: px(STRIP.size),
      align_h: hmUI.align.CENTER_H,
      align_v: hmUI.align.CENTER_V,
      text_style: hmUI.text_style.ELLIPSIS,
      text: ''
    })
  )
  v.stripBg.setProperty(hmUI.prop.VISIBLE, false)
  v.stripText.setProperty(hmUI.prop.VISIBLE, false)
  v.stripShown = false
  // The demo line "Demo: nothing is sent" (DESIGN.md 8.10), hidden when not in demo mode.
  v.demo = passTouch(
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: px(DEMO_LINE.x),
      y: px(DEMO_LINE.y),
      w: px(DEMO_LINE.w),
      h: px(DEMO_LINE.h),
      color: COLORS.accent,
      text_size: px(DEMO_LINE.size),
      align_h: hmUI.align.CENTER_H,
      align_v: hmUI.align.CENTER_V,
      text_style: hmUI.text_style.ELLIPSIS,
      text: ''
    })
  )
  v.demo.setProperty(hmUI.prop.VISIBLE, false)
  v.demoText = ''

  // The strip moves down under the demo line.
  function placeStrip() {
    const y = v.layout.stripY
    v.stripBg.setProperty(hmUI.prop.MORE, { x: px(STRIP.x), y: px(y), w: px(STRIP.w), h: px(STRIP.h) })
    v.stripText.setProperty(hmUI.prop.MORE, { x: px(STRIP.x + 8), y: px(y), w: px(STRIP.w - 16), h: px(STRIP.h) })
  }

  function deleteChips() {
    for (const w of v.chips) {
      try {
        hmUI.deleteWidget(w)
      } catch (e) {
        // already gone
      }
    }
    v.chips = []
  }

  // The home chips (DESIGN.md 8.5, "Chips"): in order, only the chips that
  // fit whole on the line. measure(text, size): the text width, or null.
  function drawChips(chips, measure) {
    deleteChips()
    if (!chips.length) return
    const y = v.layout.chipsY
    const widths = chips.map((c) => {
      let w = null
      try {
        w = measure ? measure(c.text, CHIPS.size) : null
      } catch (e) {
        w = null
      }
      return typeof w === 'number' && w > 0 ? w : estimateTextWidth(c.text, CHIPS.size)
    })
    for (const place of layoutChips(widths, y)) {
      const c = chips[place.index]
      const color = toneColor(c.tone)
      v.chips.push(
        passTouch(
          hmUI.createWidget(hmUI.widget.FILL_RECT, {
            x: px(place.x),
            y: px(y),
            w: px(place.w),
            h: px(CHIPS.h),
            radius: px(CHIPS.radius),
            color: CHIPS.color
          })
        )
      )
      v.chips.push(
        passTouch(
          hmUI.createWidget(hmUI.widget.TEXT, {
            x: px(place.x + CHIPS.padL),
            y: px(y),
            w: px(CHIPS.glyph),
            h: px(CHIPS.h),
            color: color,
            text_size: px(CHIPS.glyph),
            align_h: hmUI.align.CENTER_H,
            align_v: hmUI.align.CENTER_V,
            font: ICON_FONT,
            text: glyphText(c.glyph)
          })
        )
      )
      const tx = place.x + CHIPS.padL + CHIPS.glyph + CHIPS.glyphGap
      v.chips.push(
        passTouch(
          hmUI.createWidget(hmUI.widget.TEXT, {
            x: px(tx),
            y: px(y),
            w: px(place.x + place.w - tx),
            h: px(CHIPS.h),
            color: color,
            text_size: px(CHIPS.size),
            align_h: hmUI.align.LEFT,
            align_v: hmUI.align.CENTER_V,
            text: c.text
          })
        )
      )
    }
  }

  function setText(w, text) {
    if (w) w.setProperty(hmUI.prop.TEXT, text || '')
  }

  function deleteContainer() {
    for (const w of v.children) {
      try {
        hmUI.deleteWidget(w)
      } catch (e) {
        // already gone
      }
    }
    v.children = []
    v.rows = []
    v.ring = null
    v.focusIndex = -1
    if (v.container) {
      try {
        hmUI.deleteWidget(v.container)
      } catch (e) {
        // already gone
      }
    }
    v.container = null
    v.shape = ''
    v.posY = 0
  }

  function child(type, props, touch) {
    const w = v.container.createWidget(type, props)
    v.children.push(w)
    v.made += 1
    return touch ? w : passTouch(w)
  }

  // The dim cover of a row: a black FILL_RECT with alpha over the row. It is
  // made last, so it lies over the icon and the texts. A widget made later
  // (a new icon, a spinner) lies over it, so drawRowParts makes it again.
  function setDimCover(entry, i, on) {
    if (entry.dimW) {
      removeChild(entry.dimW)
      entry.dimW = null
    }
    if (!on) return
    const top = rowTop(i)
    entry.dimW = child(hmUI.widget.FILL_RECT, {
      x: px(ROW.x),
      y: px(top),
      w: px(ROW.w),
      h: px(ROW.h),
      radius: px(ROW.radius),
      color: COLORS.bg,
      alpha: DIM_ALPHA
    })
  }

  function removeChild(w) {
    if (!w) return
    const i = v.children.indexOf(w)
    if (i !== -1) v.children.splice(i, 1)
    try {
      hmUI.deleteWidget(w)
    } catch (e) {
      // already gone
    }
  }

  // Row text x and width: the state line moves right when it has a lead icon.
  // The texts end before the right part (pill, >, check, x, spinner, ring).
  function textBox(row, part, withLead) {
    const busy = row.rightSlot || (row.right && row.right !== 'none') || row.spin || !!row.ring
    const end = busy ? ROW_PARTS.textEndWithRight : ROW_PARTS.textEnd
    const x = part.x + (withLead ? ROW_PARTS.lead.gap : 0)
    return { x: x, w: end - x }
  }

  // setProperty(MORE) only when the values changed: the page draws the
  // animated rows each ANIM_MS, and most values stay the same.
  function setProps(entry, key, w, props) {
    const k = JSON.stringify(props)
    if (entry.keys[key] === k) return
    entry.keys[key] = k
    w.setProperty(hmUI.prop.MORE, props)
  }

  // VISIBLE goes alone, not in MORE (setProperty doc).
  function setVisible(entry, key, w, on) {
    if (entry.keys[key] === on) return
    entry.keys[key] = on
    w.setProperty(hmUI.prop.VISIBLE, on)
  }

  // An IMG of a row, made again when its image changes. A change of the
  // image of an existing IMG (prop.SRC, or src in prop.MORE) is not
  // verified, so the page deletes the IMG and makes a new one.
  function setImage(entry, key, src, x, y, w, h) {
    const old = entry.widgets[key]
    if (old && entry.srcs[key] === src) return
    removeChild(old)
    entry.widgets[key] = null
    entry.srcs[key] = src
    if (!src) return
    entry.widgets[key] = child(hmUI.widget.IMG, { x: px(x), y: px(y), w: px(w), h: px(h), src: src })
  }

  // An ARC of the dial (the round right part), made when needed.
  function arc(entry, key, r, color, angles, top) {
    const D = ROW_PARTS.dial
    const props = {
      x: px(ROW.x + D.cx - r - D.lineWidth / 2),
      y: px(top + D.cy - r - D.lineWidth / 2),
      w: px(2 * r + D.lineWidth),
      h: px(2 * r + D.lineWidth),
      radius: px(r),
      start_angle: angles.start,
      end_angle: angles.end,
      line_width: px(D.lineWidth),
      color: color
    }
    if (!entry.widgets[key]) {
      entry.widgets[key] = child(hmUI.widget.ARC, props)
      entry.keys[key] = JSON.stringify(props)
    } else {
      setProps(entry, key, entry.widgets[key], props)
    }
  }

  function dropWidget(entry, key) {
    if (!entry.widgets[key]) return
    removeChild(entry.widgets[key])
    entry.widgets[key] = null
    entry.keys[key] = undefined
  }

  // The spinner (sending) and the countdown ring (confirm), at time now.
  function drawDial(entry, row, top, now) {
    const D = ROW_PARTS.dial
    if (row.spin) {
      arc(entry, 'spin', D.spin, COLORS.accent, spinAngles(now), top)
    } else {
      dropWidget(entry, 'spin')
    }
    if (row.ring) {
      const cd = countdownOf(row.ring.left, row.ring.total)
      arc(entry, 'track', D.ring, COLORS.ringTrack, { start: 0, end: 360 }, top)
      arc(entry, 'count', D.ring, COLORS.ink, { start: cd.start, end: cd.end }, top)
      const size = 2 * D.ring + D.lineWidth
      const props = {
        x: px(ROW.x + D.cx - size / 2),
        y: px(top + D.cy - size / 2),
        w: px(size),
        h: px(size),
        color: COLORS.ink,
        text: String(cd.seconds)
      }
      if (!entry.widgets.digit) {
        entry.widgets.digit = child(
          hmUI.widget.TEXT,
          Object.assign(
            { text_size: px(D.digitSize), align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V },
            props
          )
        )
        entry.keys.digit = JSON.stringify(props)
      } else {
        setProps(entry, 'digit', entry.widgets.digit, props)
      }
    } else {
      dropWidget(entry, 'track')
      dropWidget(entry, 'count')
      dropWidget(entry, 'digit')
    }
  }

  // The row icon: the circle image, and the MDI glyph over it (SPEC.md, "Row
  // icons"). A new circle image lies over the glyph, so the glyph is made
  // again after it.
  function drawIcon(entry, row, top) {
    const P = ROW_PARTS
    const x = ROW.x + P.icon.x
    const y = top + P.icon.y
    const before = entry.widgets.icon
    setImage(entry, 'icon', iconBgSrc(row.iconTone), x, y, P.icon.size, P.icon.size)
    if (entry.widgets.icon !== before) dropWidget(entry, 'glyph')
    const props = {
      x: px(x),
      y: px(y),
      w: px(P.icon.size),
      h: px(P.icon.size),
      color: iconColor(row.iconTone),
      text: glyphText(row.glyph)
    }
    if (!entry.widgets.glyph) {
      entry.widgets.glyph = child(
        hmUI.widget.TEXT,
        Object.assign(
          { text_size: px(P.icon.glyph), align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V, font: ICON_FONT },
          props
        )
      )
      entry.keys.glyph = JSON.stringify(props)
    } else {
      setProps(entry, 'glyph', entry.widgets.glyph, props)
    }
  }

  // row: a row of list-model.js, or a row of row-actions.js displayRow()
  // (with style, ring, spin). now: the time for the spinner.
  function drawRowParts(entry, row, i, now) {
    const made = v.made
    drawRowInner(entry, row, i, now)
    if (entry.dimW && v.made !== made) {
      setDimCover(entry, i, true)
      // The new cover lies over the ring: make the ring again over it.
      if (v.ring && v.focusIndex === i) {
        removeChild(v.ring)
        v.ring = null
        drawRing(i)
      }
    }
  }

  function drawRowInner(entry, row, i, now) {
    const top = rowTop(i)
    const rx = ROW.x
    const P = ROW_PARTS
    const D = P.dial
    const style = row.style || 'normal'
    // The accent fill of a confirm row and the border of a result row: made
    // with the row (under the texts), shown and hidden here.
    setVisible(entry, 'fillOn', entry.fill, style === 'confirm')
    if (style === 'done' || style === 'error') {
      setProps(entry, 'border', entry.border, {
        x: px(rx),
        y: px(top),
        w: px(ROW.w),
        h: px(ROW.h),
        radius: px(ROW.radius),
        line_width: px(RESULT_BORDER.lineWidth),
        color: style === 'done' ? COLORS.ok : COLORS.error
      })
      setVisible(entry, 'borderOn', entry.border, true)
    } else {
      setVisible(entry, 'borderOn', entry.border, false)
    }
    drawIcon(entry, row, top)
    setImage(entry, 'lead', leadSrc(row.lead), rx + P.lead.x, top + P.lead.y, P.lead.size, P.lead.size)
    if (row.right === 'chev') {
      setImage(entry, 'right', rightSrc(row.right), rx + P.chev.x, top + P.chev.y, P.chev.w, P.chev.h)
    } else if (row.right === 'check' || row.right === 'x') {
      const m = D.mark
      setImage(entry, 'right', rightSrc(row.right), rx + D.cx - m / 2, top + D.cy - m / 2, m, m)
    } else {
      setImage(entry, 'right', rightSrc(row.right), rx + P.pill.x, top + P.pill.y, P.pill.w, P.pill.h)
    }
    const nb = textBox(row, P.name, false)
    const nameProps = {
      x: px(rx + nb.x),
      y: px(top + P.name.y),
      w: px(nb.w),
      h: px(P.name.h),
      color: toneColor(row.nameTone),
      text: row.name
    }
    const sb = textBox(row, P.sub, !!row.lead)
    const subProps = {
      x: px(rx + sb.x),
      y: px(top + P.sub.y),
      w: px(sb.w),
      h: px(P.sub.h),
      color: toneColor(row.tone),
      text: row.sub
    }
    if (!entry.widgets.name) {
      const common = { align_h: hmUI.align.LEFT, align_v: hmUI.align.CENTER_V, text_style: hmUI.text_style.ELLIPSIS }
      entry.widgets.name = child(hmUI.widget.TEXT, Object.assign({ text_size: px(P.name.size) }, common, nameProps))
      entry.widgets.sub = child(hmUI.widget.TEXT, Object.assign({ text_size: px(P.sub.size) }, common, subProps))
      entry.keys.name = JSON.stringify(nameProps)
      entry.keys.sub = JSON.stringify(subProps)
    } else {
      setProps(entry, 'name', entry.widgets.name, nameProps)
      setProps(entry, 'sub', entry.widgets.sub, subProps)
    }
    drawDial(entry, row, top, now)
    entry.row = row
  }

  function buildRows(rows, now) {
    deleteContainer()
    if (!rows.length) return
    v.lastRows = rows
    v.container = hmUI.createWidget(hmUI.widget.VIEW_CONTAINER, {
      x: px(LIST.x),
      y: px(v.layout.listY),
      w: px(LIST.w),
      h: px(v.layout.listH),
      scroll_enable: 1,
      pos_y: 0,
      // yoffset (API_LEVEL 3.0): the scroll position, in the pos_y sign
      scroll_frame_func: (info) => {
        if (v.dead || !info || typeof info.yoffset !== 'number') return
        v.posY = info.yoffset
        if (opts.onScroll) opts.onScroll(info.yoffset)
      }
    })
    rows.forEach((row, i) => {
      const top = rowTop(i)
      // The row background is the button: a tap anywhere on the row.
      const btn = child(
        hmUI.widget.BUTTON,
        {
          x: px(ROW.x),
          y: px(top),
          w: px(ROW.w),
          h: px(ROW.h),
          radius: px(ROW.radius),
          normal_color: COLORS.rowBg,
          press_color: COLORS.rowPress,
          text: '',
          click_func: () => {
            if (!v.dead) opts.onRowTap(i)
          }
        },
        true
      )
      // Over the button, under the icon and the texts: the accent fill of a
      // confirm row and the border of a result row, hidden at first.
      const rect = { x: px(ROW.x), y: px(top), w: px(ROW.w), h: px(ROW.h), radius: px(ROW.radius) }
      const fill = child(hmUI.widget.FILL_RECT, Object.assign({ color: COLORS.accent }, rect))
      const border = child(
        hmUI.widget.STROKE_RECT,
        Object.assign({ color: COLORS.ok, line_width: px(RESULT_BORDER.lineWidth) }, rect)
      )
      fill.setProperty(hmUI.prop.VISIBLE, false)
      border.setProperty(hmUI.prop.VISIBLE, false)
      const entry = {
        row: null,
        button: btn,
        fill: fill,
        border: border,
        widgets: {},
        srcs: {},
        keys: { fillOn: false, borderOn: false },
        dimW: null
      }
      drawRowParts(entry, row, i, now)
      setDimCover(entry, i, v.dim)
      v.rows.push(entry)
    })
    // Room under the last row, so that the last row can scroll up to the
    // middle of the screen (shared/list-geometry.js).
    const end = rowTop(rows.length - 1) + ROW.h
    const room = contentHeight(rows.length) - end
    if (room > 0) {
      child(hmUI.widget.FILL_RECT, { x: 0, y: px(end), w: px(LIST.w), h: px(room), color: COLORS.bg })
    }
  }

  // The ring on row index, with no scroll. A ring made last lies over the
  // other widgets of the row (also over a dim cover).
  function drawRing(index) {
    v.focusIndex = index
    const props = { x: px(ROW.x), y: px(rowTop(index)), w: px(ROW.w), h: px(ROW.h) }
    if (!v.ring) {
      v.ring = child(
        hmUI.widget.STROKE_RECT,
        Object.assign({ color: COLORS.accent, line_width: px(RING.lineWidth), radius: px(ROW.radius) }, props)
      )
    } else {
      v.ring.setProperty(hmUI.prop.MORE, props)
    }
  }

  // The ring on row index, and the scroll that puts the row in the middle.
  function focus(index) {
    if (!v.container) return
    if (index < 0 || index >= v.rows.length) {
      removeChild(v.ring)
      v.ring = null
      v.focusIndex = -1
      return
    }
    drawRing(index)
    const posY = -px(scrollForRow(index, v.rows.length, v.layout.listY))
    if (posY !== v.posY) {
      v.posY = posY
      v.container.setProperty(hmUI.prop.MORE, { pos_y: posY })
    }
  }

  function setNote(text, isError) {
    if (!v.note) return
    const props = {
      x: px(NOTE.x),
      y: px(v.layout.noteY),
      w: px(NOTE.w),
      h: px(NOTE.h),
      color: isError ? COLORS.error : COLORS.note,
      text: text || ''
    }
    const k = JSON.stringify(props)
    if (k === v.noteKey) return
    v.noteKey = k
    v.note.setProperty(hmUI.prop.MORE, props)
  }

  // The strip moves the note line and the list down. The list is built
  // again with the same rows (a move of the container with setProperty y is
  // not tested on the watch). The ring comes back on the same row. With no
  // ring, the scroll position comes back, clamped to the new list end.
  // parts: { strip, demo, chips } (booleans).
  function relayout(parts, now) {
    const key = JSON.stringify(parts)
    if (key === v.layoutKey) return
    v.layoutKey = key
    v.hasStrip = !!parts.strip
    v.layout = headLayout(parts)
    placeStrip()
    // the chips are drawn again at their new place
    v.chipsKey = ''
    if (!v.container) return
    const ring = v.focusIndex
    const shape = v.shape
    const oldPosY = v.posY
    buildRows(v.lastRows, now || 0)
    v.shape = shape
    if (ring >= 0) {
      focus(ring)
    } else if (v.container && oldPosY !== 0) {
      // posY is in device px; clampScroll works in design px.
      const scale = px(100) / 100
      const posY = -px(clampScroll(-oldPosY / scale, v.rows.length, v.layout.listY))
      if (posY !== v.posY) {
        v.posY = posY
        v.container.setProperty(hmUI.prop.MORE, { pos_y: posY })
      }
    }
    // The page sets the scroll of the row actions, as after a key move.
    if (opts.onScrollSet) opts.onScrollSet(v.posY)
  }

  function setDim(on) {
    if (on === v.dim) return
    v.dim = on
    v.rows.forEach((entry, i) => setDimCover(entry, i, on))
    // The ring stays over the cover (with no scroll: a touch user can have
    // moved the list since the last key move).
    if (v.ring && on && v.focusIndex >= 0) {
      const i = v.focusIndex
      removeChild(v.ring)
      v.ring = null
      drawRing(i)
    }
  }

  // The first start screen: a ring, a turning accent arc, "Načítavam...".
  function setLoading(on, now) {
    if (!on) {
      if (v.loading) {
        for (const k of ['track', 'arc', 'text']) {
          try {
            hmUI.deleteWidget(v.loading[k])
          } catch (e) {
            // already gone
          }
        }
        v.loading = null
      }
      return
    }
    const L = LOADING
    const box = {
      x: px(L.cx - L.r - L.lineWidth / 2),
      y: px(L.cy - L.r - L.lineWidth / 2),
      w: px(2 * L.r + L.lineWidth),
      h: px(2 * L.r + L.lineWidth),
      radius: px(L.r),
      line_width: px(L.lineWidth)
    }
    const a = spinAngles(now || 0, L.span)
    if (!v.loading) {
      v.loading = {
        track: passTouch(
          hmUI.createWidget(hmUI.widget.ARC, Object.assign({ start_angle: 0, end_angle: 360, color: L.track }, box))
        ),
        arc: passTouch(
          hmUI.createWidget(hmUI.widget.ARC, Object.assign({ start_angle: a.start, end_angle: a.end, color: COLORS.accent }, box))
        ),
        text: passTouch(
          hmUI.createWidget(hmUI.widget.TEXT, {
            x: px(60),
            y: px(L.textY),
            w: px(360),
            h: px(L.textH),
            color: COLORS.note,
            text_size: px(L.size),
            align_h: hmUI.align.CENTER_H,
            align_v: hmUI.align.CENTER_V,
            text: opts.t ? opts.t('loading') : ''
          })
        ),
        key: ''
      }
    }
    const k = a.start + ':' + a.end
    if (k !== v.loading.key) {
      v.loading.key = k
      v.loading.arc.setProperty(hmUI.prop.MORE, Object.assign({ start_angle: a.start, end_angle: a.end, color: COLORS.accent }, box))
    }
  }

  return {
    setTitle(text) {
      setText(v.title, text)
    },
    // isError: red text, else grey.
    setNote: setNote,
    // head: shared/link.js headOf(). now: the time for a rebuild.
    // chips: the home chips (shared/list-model.js chipsOf), [] for none.
    // measure(text, size): the width of a text (getTextLayout), or null.
    setHead(head, now, chips, measure) {
      const strip = !!head.strip
      const list = Array.isArray(chips) ? chips : []
      relayout({ strip: strip, demo: !!head.demo, chips: list.length > 0 }, now)
      if (head.demo !== v.demoText) {
        v.demoText = head.demo || ''
        setText(v.demo, v.demoText)
        v.demo.setProperty(hmUI.prop.VISIBLE, !!v.demoText)
      }
      const ck = JSON.stringify(list)
      if (ck !== v.chipsKey) {
        v.chipsKey = ck
        drawChips(list, measure)
      }
      const sk = strip + '|' + head.strip + '|' + head.stripOn
      if (sk !== v.stripKey) {
        v.stripKey = sk
        if (strip) setText(v.stripText, head.strip)
        const on = strip && head.stripOn
        if (on !== v.stripShown) {
          v.stripShown = on
          v.stripBg.setProperty(hmUI.prop.VISIBLE, on)
          v.stripText.setProperty(hmUI.prop.VISIBLE, on)
        }
      }
      setNote(head.note, head.noteRed)
      setDim(!!head.dim)
    },
    setLoading: setLoading,
    setStatus(text) {
      setText(v.status, text)
      v.status.setProperty(hmUI.prop.VISIBLE, !!text)
    },
    // screen: { title, rows, shape? }: the rows of buildScreen(), or the
    // rows of displayRow() with the shape of the buildScreen() screen.
    // Same shape: update the rows in place (the scroll position and the ring
    // stay). Else build again. now: the time for the spinners.
    // Returns true if the rows were built again.
    setScreen(screen, now) {
      const rows = screen ? screen.rows : []
      const shape = screen && typeof screen.shape === 'string' ? screen.shape : screenShape(screen)
      if (shape === v.shape && v.container) {
        rows.forEach((row, i) => drawRowParts(v.rows[i], row, i, now || 0))
        v.lastRows = rows
        return false
      }
      buildRows(rows, now || 0)
      v.shape = rows.length ? shape : ''
      return true
    },
    // The scroll offset of the list, in the pos_y sign.
    scrollY() {
      return v.posY
    },
    rowCount() {
      return v.rows.length
    },
    // The focus ring on row index, and scroll so that the row is in the
    // middle of the screen. -1: no ring.
    focus: focus,
    destroy() {
      v.dead = true
    }
  }
}
