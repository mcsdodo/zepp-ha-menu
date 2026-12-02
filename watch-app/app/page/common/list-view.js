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
  rowTop,
  contentHeight,
  scrollForRow
} from '../../shared/list-geometry.js'
import { rowIconSrc, leadSrc, rightSrc, BACK_SRC } from '../../shared/assets.js'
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

// A widget that lies on top of a row button must not take the touch, so the
// tap reaches the button below (setEnable doc).
function passTouch(w) {
  if (w && w.setEnable) w.setEnable(false)
  return w
}

// The list screen: a title (with a back button on a group screen), a note
// line for errors, a status text for an empty screen, and a VIEW_CONTAINER
// with one BUTTON per row. The page gives the rows (shared/list-model.js).
//
// opts: { back: bool, onBack(), onRowTap(index), onScroll(yoffset) }
export function createListView(opts) {
  const v = {
    title: null,
    note: null,
    status: null,
    container: null,
    children: [], // every widget in the container, to delete them one by one
    rows: [], // per row: { row, widgets: { icon, name, sub, lead, right } }
    ring: null,
    shape: '',
    posY: 0, // the container pos_y: 0, or negative when the list scrolled down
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
    return touch ? w : passTouch(w)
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

  // row: a row of list-model.js, or a row of row-actions.js displayRow()
  // (with style, ring, spin). now: the time for the spinner.
  function drawRowParts(entry, row, i, now) {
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
    setImage(entry, 'icon', rowIconSrc(row.icon, row.iconTone), rx + P.icon.x, top + P.icon.y, P.icon.size, P.icon.size)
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
    v.container = hmUI.createWidget(hmUI.widget.VIEW_CONTAINER, {
      x: px(LIST.x),
      y: px(LIST.y),
      w: px(LIST.w),
      h: px(LIST.h),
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
        keys: { fillOn: false, borderOn: false }
      }
      drawRowParts(entry, row, i, now)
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

  return {
    setTitle(text) {
      setText(v.title, text)
    },
    // isError: red text, else grey.
    setNote(text, isError) {
      if (!v.note) return
      v.note.setProperty(hmUI.prop.MORE, {
        x: px(NOTE.x),
        y: px(NOTE.y),
        w: px(NOTE.w),
        h: px(NOTE.h),
        color: isError ? COLORS.error : COLORS.note,
        text: text || ''
      })
    },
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
    focus(index) {
      if (!v.container) return
      if (index < 0 || index >= v.rows.length) {
        removeChild(v.ring)
        v.ring = null
        return
      }
      const props = { x: px(ROW.x), y: px(rowTop(index)), w: px(ROW.w), h: px(ROW.h) }
      if (!v.ring) {
        v.ring = child(
          hmUI.widget.STROKE_RECT,
          Object.assign({ color: COLORS.accent, line_width: px(RING.lineWidth), radius: px(ROW.radius) }, props)
        )
      } else {
        v.ring.setProperty(hmUI.prop.MORE, props)
      }
      const posY = -px(scrollForRow(index, v.rows.length))
      if (posY !== v.posY) {
        v.posY = posY
        v.container.setProperty(hmUI.prop.MORE, { pos_y: posY })
      }
    },
    destroy() {
      v.dead = true
    }
  }
}
