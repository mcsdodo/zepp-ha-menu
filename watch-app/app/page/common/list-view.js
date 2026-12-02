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
  rowTop,
  contentHeight,
  scrollForRow
} from '../../shared/list-geometry.js'
import { rowIconSrc, leadSrc, rightSrc, BACK_SRC } from '../../shared/assets.js'
import { screenShape } from '../../shared/list-model.js'

// Colors of spec/screens.json and tools/spec_page.py (black background,
// the accent #ff9933 for "on" and for the focus ring).
export const COLORS = {
  bg: 0x000000,
  text: 0xffffff,
  rowBg: 0x16181b,
  rowPress: 0x24272b,
  note: 0x9aa0a6,
  error: 0xff5a52,
  accent: 0xff9933
}
const TONE_COLORS = { ok: 0x3ddc84, bad: 0xff5a52, on: 0xff9933, muted: 0x8d939a, plain: 0xffffff }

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
// opts: { back: bool, onBack(), onRowTap(index) }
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
  function textBox(row, part, withLead) {
    const end = row.right === 'none' ? ROW_PARTS.textEnd : ROW_PARTS.textEndWithRight
    const x = part.x + (withLead ? ROW_PARTS.lead.gap : 0)
    return { x: x, w: end - x }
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

  function drawRowParts(entry, row, i) {
    const top = rowTop(i)
    const rx = ROW.x
    const P = ROW_PARTS
    setImage(entry, 'icon', rowIconSrc(row.icon, row.iconTone), rx + P.icon.x, top + P.icon.y, P.icon.size, P.icon.size)
    setImage(entry, 'lead', leadSrc(row.lead), rx + P.lead.x, top + P.lead.y, P.lead.size, P.lead.size)
    if (row.right === 'chev') {
      setImage(entry, 'right', rightSrc(row.right), rx + P.chev.x, top + P.chev.y, P.chev.w, P.chev.h)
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
    } else {
      entry.widgets.name.setProperty(hmUI.prop.MORE, nameProps)
      entry.widgets.sub.setProperty(hmUI.prop.MORE, subProps)
    }
    entry.row = row
  }

  function buildRows(rows) {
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
        if (info && typeof info.yoffset === 'number') v.posY = info.yoffset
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
      const entry = { row: null, button: btn, widgets: {}, srcs: {} }
      drawRowParts(entry, row, i)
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
    // screen: { title, rows } from buildScreen(). Same shape: update the rows
    // in place (the scroll position and the ring stay). Else build again.
    // Returns true if the rows were built again.
    setScreen(screen) {
      const rows = screen ? screen.rows : []
      const shape = screenShape(screen) + '#' + rows.map((r) => r.right === 'none').join(',')
      if (shape === v.shape && v.container) {
        rows.forEach((row, i) => drawRowParts(v.rows[i], row, i))
        return false
      }
      buildRows(rows)
      v.shape = rows.length ? shape : ''
      return true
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
