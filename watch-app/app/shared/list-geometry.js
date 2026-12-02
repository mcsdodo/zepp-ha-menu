// Geometry of a list screen, in design pixels of the round 480 x 480 screen.
// The values come from row() and head() in tools/spec_page.py (the spec page
// draws the screen with a bezel of 14 px; these are screen pixels).
// No @zos imports: the page converts with px() (px(n) = n on a 480 wide watch).

export const SCREEN = { w: 480, h: 480 }

// Title: centered, baseline at 62 (spec_page.py: y = 76 with the bezel).
export const TITLE = { x: 80, y: 28, w: 320, h: 40, size: 30 }
// Title of the group screen: shifted right for the back chevron.
export const TITLE_BACK = { x: 132, y: 28, w: 240, h: 40, size: 27 }
// The back chevron and its touch area (the whole title line).
export const BACK = { x: 109, y: 39, w: 16, h: 28, touchX: 90, touchY: 20, touchW: 300, touchH: 56 }
// One line under the title for an error ("HA nedostupný", ...).
export const NOTE = { x: 90, y: 68, w: 300, h: 22, size: 17 }
// Status text in the middle when there are no rows ("Načítavam...", errors).
export const STATUS = { x: 60, y: 180, w: 360, h: 120, size: 32 }

// The scroll container: below the title, to the bottom of the screen.
export const LIST = { x: 0, y: 90, w: 480, h: 390 }

// The red strip under the title (spec_page.py head(): 250 x 30, radius 15,
// #b3261e, white text 17 px, top at screen y 72).
export const STRIP = { x: 115, y: 72, w: 250, h: 30, radius: 15, size: 17, color: 0xb3261e }
// With a strip, the note line and the list move down (the title stays).
export const NOTE_UNDER_STRIP_Y = 104
export const LIST_UNDER_STRIP_Y = 126

// The positions of the note line and of the list, with or without a strip.
export function headLayout(strip) {
  const listY = strip ? LIST_UNDER_STRIP_Y : LIST.y
  return { noteY: strip ? NOTE_UNDER_STRIP_Y : NOTE.y, listY: listY, listH: SCREEN.h - listY }
}

// The first start screen (spec_page.py screen_svg() 'loading'): a ring of
// r 34 and 7 px in the middle, an accent arc of 110 degrees that turns, and
// "Načítavam..." 24 px with its baseline at screen y 306.
export const LOADING = { cx: 240, cy: 240, r: 34, lineWidth: 7, span: 110, track: 0x24272b, textY: 282, textH: 34, size: 24 }

// The dimmed rows (spec_page.py: opacity .42): a black FILL_RECT over the
// row with alpha 0.58 x 255.
export const DIM_ALPHA = 148

// Rows, in container coordinates. spec_page.py row(): the sizes of the
// first design times ROW_K = 1.2, rounded (decided by the operator
// 2026-12-02): x = 40, w = 400 (the round screen has no room for 1.2 x 376),
// h = 94, a new row each 106 px. The first row starts 8 px below the
// container top (screen y 98).
export const ROW = { x: 40, w: 400, h: 94, pitch: 106, top: 8, radius: 29 }

// Parts of a row, relative to the row top left corner. The right parts hang
// from x + w - 17 (spec_page.py right_part()).
export const ROW_PARTS = {
  icon: { x: 18, y: 17, size: 60, glyph: 34 }, // a 60 px circle with a 34 px MDI glyph
  name: { x: 94, y: 10, h: 38, size: 30 },
  sub: { x: 94, y: 50, h: 31, size: 23 },
  lead: { x: 94, y: 54, size: 20, gap: 26 }, // the sub text moves right by gap
  pill: { x: 316, y: 28, w: 67, h: 38 },
  chev: { x: 358, y: 31, w: 19, h: 31 },
  // The round right part of a row (center at x + w - 41, cy): check and x
  // (r 20), spinner (r 17), countdown ring (r 19).
  dial: { cx: 359, cy: 47, mark: 40, spin: 17, ring: 19, lineWidth: 5, digitSize: 18 },
  // Right edge of the texts: before the right element, or 19 px from the row edge.
  textEndWithRight: 306,
  textEnd: 381
}

export const RING = { lineWidth: 3 }
// The border of a done row (green) and of an error row (red): spec_page.py
// row() draws it 2.5 px wide; the watch draws 3 px.
export const RESULT_BORDER = { lineWidth: 3 }

export function rowTop(index) {
  return ROW.top + index * ROW.pitch
}

// The height of the container content. It lets the last row scroll up to the
// middle of the screen, where the round screen is widest.
export function contentHeight(count) {
  if (count <= 0) return 0
  const lastCenter = rowTop(count - 1) + ROW.h / 2
  return Math.ceil(lastCenter + SCREEN.h / 2)
}

// The scroll offset (px of content above the container top, >= 0) that puts
// row index in the middle of the screen, clamped to the ends of the list.
// The page sets the VIEW_CONTAINER pos_y to the negative of this value.
// listY: the container top (headLayout), default LIST.y.
export function scrollForRow(index, count, listY) {
  const top = typeof listY === 'number' ? listY : LIST.y
  const center = rowTop(index) + ROW.h / 2
  const want = center - (SCREEN.h / 2 - top)
  const max = Math.max(0, contentHeight(count) - (SCREEN.h - top))
  return Math.round(Math.min(max, Math.max(0, want)))
}

// A scroll offset (px of content above the container top, >= 0) clamped to
// the ends of a list of count rows with its container top at listY. The
// page uses it to keep the scroll position when the list is built again
// (the strip moves the list down).
export function clampScroll(offset, count, listY) {
  const top = typeof listY === 'number' ? listY : LIST.y
  const max = Math.max(0, contentHeight(count) - (SCREEN.h - top))
  const want = typeof offset === 'number' && isFinite(offset) ? offset : 0
  return Math.round(Math.min(max, Math.max(0, want)))
}
