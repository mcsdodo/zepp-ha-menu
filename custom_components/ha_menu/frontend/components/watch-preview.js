// The watch preview of the Menu tab (DESIGN.md 11.4, right column): a round
// 480 px screen at 60 % scale with the title, the chips and the rows of the
// home screen or of the open group, from ha_menu/preview of the draft. The
// focus ring is on the item in the editor. The icons are ha-icon with the
// font names of the records. Sizes are the watch sizes of the watch app spec
// ("Screens", "Row size": rows 400 x 94 px, a new row each 106 px).

import { h, svgIcon, PATHS, fill, clear, add } from '../dom.js'
import { t } from '../i18n.js'
import { iconView } from '../fields.js'
import * as M from '../model.js'
import { stateLine, rightPart, TONE_COLORS, iconColor } from './row-text.js'

const ROW_STEP = 106
const LIST_TOP_HOME = 156
const LIST_TOP_GROUP = 112
const CHIP_TOP = 103

class WatchPreview extends HTMLElement {
  setup(store) {
    this.store = store
    for (const ev of ['draft', 'preview', 'select', 'hass']) {
      store.on(ev, () => (ev === 'hass' ? null : this.render()))
    }
    this.render()
    return this
  }

  render() {
    const s = this.store
    if (!s.draft) { clear(this); return }
    const menu = s.draft
    const pv = s.preview || {}
    const records = pv.records || {}
    // The list on the screen: the group of the selected item, else home.
    let group = null
    if (s.selectedId) {
      const f = M.find(menu, s.selectedId)
      if (f && f.parent) group = f.parent
    }
    const list = (group ? group.items : menu.items) || []
    // The title, the chips and the rows scroll together, as on the watch.
    const inner = h('div', { class: 'watch-scroll' })
    const warnings = []

    if (group) {
      add(inner, h('div', { class: 'w-back' }), h('div', { class: 'w-title', style: { left: '120px' } }, group.title || group.name))
    } else {
      add(inner, h('div', { class: 'w-title' }, menu.title || ''))
    }

    // Chips: home screen only (DESIGN.md 8.5 "Chips").
    let top = group ? LIST_TOP_GROUP : LIST_TOP_HOME
    if (!group) {
      const chips = pv.chips || []
      if (chips.length || (menu.chips || []).length) {
        const texts = chips.map((c) => String(c.text || '').slice(0, 12))
        const fit = M.chipsThatFit(texts)
        const line = h('div', { class: 'w-chips', style: { top: CHIP_TOP + 'px' } })
        chips.slice(0, fit).forEach((c) => {
          if (!c.text) return
          const col = TONE_COLORS[c.color] || TONE_COLORS.muted
          add(line, h('span', { class: 'w-chip', style: { color: col } }, iconView(c.icon || '', 22), String(c.text).slice(0, 12)))
        })
        add(inner, line)
        const shown = texts.slice(0, fit).filter(Boolean).length
        const want = texts.filter(Boolean).length
        if (shown < want) warnings.push(t('watch.chipCut', { n: want - shown }))
        if (chips.some((c) => c.error === 'template')) warnings.push(t('watch.chipError'))
      } else {
        top = LIST_TOP_HOME - 44
      }
    }

    // Rows: not hidden, in order. A record with visible false shows grey and struck.
    const rows = list.filter((it) => !it.hidden)
    const focusIndex = rows.findIndex((it) => it.id === s.selectedId)
    // Scroll so that the focus row shows: the watch keeps the ring in view.
    const shift = focusIndex > 1 ? (focusIndex - 1) * ROW_STEP : 0
    inner.style.transform = 'translateY(' + (-shift) + 'px)'
    const box = h('div', { class: 'w-list', style: { top: top + 'px' } })
    rows.forEach((it, i) => add(box, this.row(it, records[it.id], records, i, it.id === s.selectedId)))
    if (!rows.length) add(inner, h('div', { class: 'w-empty' }, t('w.emptyMenu')))
    add(inner, box)

    const screen = h('div', { class: 'watch-screen', role: 'img', 'aria-label': t('watch.aria') }, h('div', { class: 'watch-inner' }, inner))
    const note = h('div', { class: 'watch-note' }, t('watch.note1'), h('br'), t('watch.note2'))
    const extra = []
    if (s.previewError === 'invalid') extra.push(h('div', { class: 'watch-warn' }, t('watch.invalid')))
    else if (s.previewError) extra.push(h('div', { class: 'watch-warn' }, t('watch.previewFailed', { error: s.previewError })))
    for (const w of warnings) extra.push(h('div', { class: 'watch-warn' }, w))
    if (focusIndex === -1 && s.selectedId) {
      const f = M.find(menu, s.selectedId)
      if (f && f.item.hidden) extra.push(h('div', { class: 'watch-note' }, t('watch.hiddenNote')))
    }
    fill(this, h('aside', { class: 'col-watch-inner stack', 'aria-label': t('watch.title'), style: { alignItems: 'center' } },
      h('div', { class: 'watch-bezel' }, screen), note, extra))
  }

  row(it, rec, records, i, focus) {
    const r = rec || {}
    const line = stateLine(it, rec, records)
    const tone = TONE_COLORS[line.tone] || TONE_COLORS.muted
    const dim = r.visible === false
    const right = rightPart(it, rec)
    let rightEl = null
    if (right === 'pill-on' || right === 'pill-off') rightEl = h('span', { class: 'w-pill' + (right === 'pill-on' ? ' on' : '') })
    else if (right === 'chev') rightEl = h('span', { class: 'w-chev' })
    const mark = r.mark === 'lock' ? PATHS.lock : r.mark === 'lock-open' ? PATHS.lockOpen : r.mark === 'pause' ? PATHS.pause : null
    const sub = h('span', { class: 'w-sub', style: { color: line.tone === 'muted' ? TONE_COLORS.muted : tone } },
      mark ? svgIcon(mark, 20) : null, dim ? '' : line.text)
    return h('div', { class: 'w-row' + (focus ? ' focus' : '') + (dim ? ' dim' : ''), style: { top: (i * ROW_STEP) + 'px' } },
      h('span', { class: 'w-circle', style: { color: dim ? '#9aa0a6' : iconColor(line.tone) } }, iconView(r.icon || '', 34)),
      h('span', { class: 'w-name' }, it.name),
      sub,
      rightEl ? h('span', { class: 'w-right' }, rightEl) : null)
  }
}

if (!customElements.get('ha-menu-watch-preview')) customElements.define('ha-menu-watch-preview', WatchPreview)

export function watchPreview(store) {
  return document.createElement('ha-menu-watch-preview').setup(store)
}
