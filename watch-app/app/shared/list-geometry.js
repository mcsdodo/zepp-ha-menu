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

// Rows, in container coordinates. spec_page.py: x = 52, w = 376, h = 78,
// a new row each 88 px. The first row starts 8 px below the container top
// (screen y 98).
export const ROW = { x: 52, w: 376, h: 78, pitch: 88, top: 8, radius: 24 }

// Parts of a row, relative to the row top left corner.
export const ROW_PARTS = {
  icon: { x: 15, y: 14, size: 50 }, // a 50 px circle with a 28 px icon
  name: { x: 78, y: 8, h: 32, size: 25 },
  sub: { x: 78, y: 42, h: 26, size: 19 },
  lead: { x: 78, y: 45, size: 17, gap: 22 }, // the sub text moves right by gap
  pill: { x: 306, y: 23, w: 56, h: 32 },
  chev: { x: 341, y: 26, w: 16, h: 26 },
  // The round right part of a row (spec_page.py right_part(): center at
  // x + w - 34, cy): check and x (r 17), spinner (r 14), countdown ring (r 16).
  dial: { cx: 342, cy: 39, mark: 34, spin: 14, ring: 16, lineWidth: 4, digitSize: 15 },
  // Right edge of the texts: before the right element, or 16 px from the row edge.
  textEndWithRight: 298,
  textEnd: 360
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
export function scrollForRow(index, count) {
  const center = rowTop(index) + ROW.h / 2
  const want = center - (SCREEN.h / 2 - LIST.y)
  const max = Math.max(0, contentHeight(count) - LIST.h)
  return Math.round(Math.min(max, Math.max(0, want)))
}
