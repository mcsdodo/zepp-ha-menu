import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createKeyNav, FAST_MS, LONG_CLICK_GUARD_MS, RELEASE_CLICK_GUARD_MS } from '../app/shared/key-nav.js'
import { rowTop, contentHeight, scrollForRow, LIST, ROW, SCREEN } from '../app/shared/list-geometry.js'

// Fake timers: run() fires the interval callbacks by hand.
function fakeTimers() {
  const t = { time: 1000, intervals: new Map(), next: 1 }
  return {
    t,
    setInterval(fn) {
      const id = t.next++
      t.intervals.set(id, fn)
      return id
    },
    clearInterval(id) {
      t.intervals.delete(id)
    },
    now: () => t.time,
    tick() {
      t.time += FAST_MS
      for (const fn of [...t.intervals.values()]) fn()
    }
  }
}

function setup(n = 5) {
  const timers = fakeTimers()
  const log = []
  let count = n
  const nav = createKeyNav({
    getCount: () => count,
    onFocus: (i) => log.push('focus ' + i),
    onSelect: (i) => log.push('select ' + i),
    onRefresh: () => log.push('refresh'),
    timers
  })
  return { nav, log, timers, setCount: (c) => (count = c) }
}

test('no ring until the first UP or DOWN; the first press puts it on the first row', () => {
  const { nav, log } = setup()
  assert.equal(nav.index, -1)
  assert.equal(nav.handle('select', 'click'), true, 'SELECT with no ring: handled, nothing happens')
  assert.deepEqual(log, [])
  assert.equal(nav.handle('up', 'click'), true)
  assert.deepEqual(log, ['focus 0'])
})

test('DOWN and UP move the ring and go round at the ends', () => {
  const { nav, log } = setup(3)
  nav.handle('down', 'click') // 0
  nav.handle('down', 'click') // 1
  nav.handle('down', 'click') // 2
  nav.handle('down', 'click') // 0 (round)
  nav.handle('up', 'click') // 2 (round)
  assert.deepEqual(log, ['focus 0', 'focus 1', 'focus 2', 'focus 0', 'focus 2'])
})

test('SELECT click acts on the row with the ring', () => {
  const { nav, log } = setup()
  nav.handle('down', 'click')
  nav.handle('down', 'click')
  nav.handle('select', 'click')
  assert.deepEqual(log, ['focus 0', 'focus 1', 'select 1'])
})

test('SELECT held refreshes; a click right after the long press is not a row action', () => {
  const { nav, log, timers } = setup()
  nav.handle('down', 'click')
  assert.equal(nav.handle('select', 'long'), true)
  assert.equal(nav.handle('select', 'click'), true)
  assert.deepEqual(log, ['focus 0', 'refresh'])
  timers.t.time += LONG_CLICK_GUARD_MS + 1
  nav.handle('select', 'click')
  assert.deepEqual(log, ['focus 0', 'refresh', 'select 0'])
})

test('a long hold: the click right after the release is ignored, a later click works', () => {
  const { nav, log, timers } = setup()
  nav.handle('down', 'click') // 0
  nav.handle('select', 'press')
  nav.handle('select', 'long')
  timers.t.time += 5000 // held for 5 s
  nav.handle('select', 'release')
  nav.handle('select', 'click') // the click of the same hold: ignored
  timers.t.time += RELEASE_CLICK_GUARD_MS + 1
  nav.handle('select', 'press')
  nav.handle('select', 'click')
  assert.deepEqual(log, ['focus 0', 'refresh', 'select 0'])
})

test('a fast move: the click on release does not move the ring one more row', () => {
  const { nav, log, timers } = setup(3)
  nav.handle('down', 'press')
  nav.handle('down', 'long') // 0
  timers.tick() // 1
  timers.tick() // 2, end: the timer stops
  nav.handle('down', 'release')
  nav.handle('down', 'click') // ignored: no going round to 0
  assert.deepEqual(log, ['focus 0', 'focus 1', 'focus 2'])
  timers.t.time += RELEASE_CLICK_GUARD_MS + 1
  nav.handle('down', 'click') // a new click goes round
  assert.deepEqual(log, ['focus 0', 'focus 1', 'focus 2', 'focus 0'])
})

test('a press with no long press ends the guard', () => {
  const { nav, log } = setup()
  nav.handle('down', 'long') // 0
  nav.handle('down', 'release')
  nav.handle('down', 'press')
  nav.handle('down', 'click') // a new press: not the click of the hold
  assert.deepEqual(log, ['focus 0', 'focus 1'])
})

test('UP or DOWN held: the ring moves fast and stops at the end (no going round)', () => {
  const { nav, log, timers } = setup(4)
  assert.equal(nav.handle('down', 'long'), true)
  assert.deepEqual(log, ['focus 0'])
  timers.tick()
  timers.tick()
  timers.tick()
  timers.tick()
  timers.tick()
  assert.deepEqual(log, ['focus 0', 'focus 1', 'focus 2', 'focus 3'])
  assert.equal(timers.t.intervals.size, 0, 'the timer stops at the end with no release')
})

test('release stops the fast move', () => {
  const { nav, log, timers } = setup(10)
  nav.handle('down', 'click') // 0
  nav.handle('down', 'long') // 1
  timers.tick() // 2
  assert.equal(nav.handle('down', 'release'), true)
  timers.tick()
  assert.deepEqual(log, ['focus 0', 'focus 1', 'focus 2'])
  assert.equal(nav.handle('down', 'release'), false, 'a release with no fast move keeps the default')
})

test('BACK and other events keep the system default', () => {
  const { nav, log } = setup()
  assert.equal(nav.handle('back', 'click'), false)
  assert.equal(nav.handle('back', 'long'), false)
  assert.equal(nav.handle('up', 'press'), false)
  assert.equal(nav.handle('select', 'press'), false)
  assert.equal(nav.handle('other', 'click'), false)
  assert.deepEqual(log, [])
})

test('no rows: nothing moves; a shorter list drops a ring that is out of range', () => {
  const { nav, log, setCount } = setup(0)
  nav.handle('down', 'click')
  assert.deepEqual(log, [])
  setCount(5)
  nav.setIndex(4)
  setCount(2)
  nav.handle('select', 'click')
  assert.deepEqual(log, [], 'index 4 is out of range: no select')
  nav.setIndex(9)
  assert.equal(nav.index, -1)
})

test('geometry: rows each 106 px (1.2 x 88), the last row can scroll to the middle', () => {
  assert.equal(rowTop(0), ROW.top)
  assert.equal(rowTop(4), ROW.top + 4 * 106)
  assert.equal(ROW.pitch, 106)
  assert.equal(ROW.h, 94)
  // the middle of the screen in container coordinates
  const mid = SCREEN.h / 2 - LIST.y
  const last = rowTop(4) + ROW.h / 2
  assert.equal(scrollForRow(4, 5), Math.round(last - mid))
  assert.ok(contentHeight(5) - LIST.h >= scrollForRow(4, 5))
  assert.equal(scrollForRow(0, 5), 0, 'the first row does not scroll')
  assert.equal(scrollForRow(0, 1), 0)
  assert.equal(contentHeight(0), 0)
  // the screen y of the focused row center is the screen middle
  const y = LIST.y + rowTop(3) + ROW.h / 2 - scrollForRow(3, 5)
  assert.equal(y, SCREEN.h / 2)
})

test('scrollForRow with the list under the strip', async () => {
  const { headLayout, LIST_UNDER_STRIP_Y } = await import('../app/shared/list-geometry.js')
  const l = headLayout(true)
  assert.equal(l.listY, LIST_UNDER_STRIP_Y)
  assert.equal(l.listH, SCREEN.h - LIST_UNDER_STRIP_Y)
  const plain = headLayout(false)
  assert.deepEqual([plain.noteY, plain.listY, plain.listH], [68, LIST.y, LIST.h])
  // The row is in the middle of the screen, also with the list lower.
  const y = l.listY + rowTop(3) + ROW.h / 2 - scrollForRow(3, 5, l.listY)
  assert.equal(y, SCREEN.h / 2)
  assert.ok(contentHeight(5) - l.listH >= scrollForRow(4, 5, l.listY))
  assert.equal(scrollForRow(3, 5), scrollForRow(3, 5, LIST.y))
})

test('review zepp F4: clampScroll keeps a scroll position inside the list after the strip moves it', async () => {
  const { clampScroll, headLayout } = await import('../app/shared/list-geometry.js')
  const strip = headLayout(true).listY
  const n = 8
  const maxNo = contentHeight(n) - (SCREEN.h - LIST.y)
  const maxStrip = contentHeight(n) - (SCREEN.h - strip)
  assert.equal(clampScroll(200, n, LIST.y), 200, 'a position inside the list stays')
  assert.equal(clampScroll(200, n, strip), 200)
  assert.equal(clampScroll(maxNo, n, strip), Math.min(maxNo, maxStrip), 'the end moves with the list top')
  assert.equal(clampScroll(99999, n, strip), maxStrip)
  assert.equal(clampScroll(-50, n, strip), 0)
  assert.equal(clampScroll(NaN, n, strip), 0)
  assert.equal(clampScroll(100, 0, strip), 0, 'no rows: no scroll')
  // The ends agree with scrollForRow.
  assert.equal(clampScroll(99999, n, strip), scrollForRow(n - 1, n, strip))
})

test('headLayout: the demo line moves the strip, the note and the list down; chips move the list', async () => {
  const { headLayout, DEMO_LINE, CHIPS, STRIP, LIST_UNDER_STRIP_Y } = await import('../app/shared/list-geometry.js')
  const a = headLayout({ demo: true })
  assert.equal(a.stripY, STRIP.y + DEMO_LINE.shift)
  assert.equal(a.noteY, 68 + DEMO_LINE.shift)
  assert.equal(a.listY, LIST.y + DEMO_LINE.shift)
  const b = headLayout({ strip: true, demo: true, chips: true })
  assert.equal(b.chipsY, LIST_UNDER_STRIP_Y + DEMO_LINE.shift)
  assert.equal(b.listY, b.chipsY + CHIPS.shift)
  assert.equal(b.listH, SCREEN.h - b.listY)
  assert.ok(b.demoY + DEMO_LINE.h <= b.stripY)
})

test('layoutChips: in order, the first chip that does not fit ends the line, centered', async () => {
  const { layoutChips, chipWidth, CHIPS } = await import('../app/shared/list-geometry.js')
  assert.equal(chipWidth(60), 110)
  const two = layoutChips([60, 60])
  assert.equal(two.length, 2)
  const total = two[1].x + two[1].w - two[0].x
  assert.equal(total, chipWidth(60) * 2 + CHIPS.gap)
  assert.ok(Math.abs(two[0].x + total / 2 - SCREEN.w / 2) <= 1)
  // the second chip is too wide: the third is not drawn, also when it would fit
  assert.deepEqual(layoutChips([60, 400, 10]).map((c) => c.index), [0])
  assert.deepEqual(layoutChips([]), [])
  // the 3 chips of screens.json "chips" at 18 px do not all fit
  const est = (s) => s.length * 18 * 0.56
  assert.equal(layoutChips([est('2 zapnuté'), est('zatvorená'), est('4.5 °C')]).length, 2)
})

test('layoutChips gives the same cut as the panel preview (ha-integration frontend/model.js chipsThatFit)', async () => {
  const { layoutChips, estimateTextWidth, CHIPS } = await import('../app/shared/list-geometry.js')
  const { existsSync } = await import('node:fs')
  const url = new URL('../../ha-integration/custom_components/ha_menu/frontend/model.js', import.meta.url)
  if (!existsSync(url)) return
  const { chipsThatFit } = await import(url.href)
  const cases = [
    ['5 on', 'disarmed', '21.5 °C'],
    ['2 zapnuté', 'zatvorená', '4.5 °C'],
    ['123456789012', '123456789012', '1'],
    ['a', 'b', 'c'],
    ['123456789012', '12345678', '12345678901']
  ]
  for (const texts of cases) {
    const watch = layoutChips(texts.map((t) => estimateTextWidth(t, CHIPS.size))).length
    assert.equal(watch, chipsThatFit(texts), JSON.stringify(texts))
  }
})
