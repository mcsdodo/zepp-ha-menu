// The Shortcut card tab (DESIGN.md 11.5, board Card.dc.html): a drawing of
// the card at 400 x 264 px, the tile slots (a select each, or a drop target
// for a row dragged from the side list), the card title template with its
// live preview, the item of the SELECT key, and the notes of the board.

import { h, fill, focusKey, restoreFocus } from '../dom.js'
import { t } from '../i18n.js'
import * as F from '../fields.js'
import * as M from '../model.js'
import { templateWithPreview } from '../components/template-field.js'
import { stateLine, TONE_COLORS, iconColor, groupCount } from '../components/row-text.js'

class CardTab extends HTMLElement {
  setup(store) {
    this.store = store
    this.drawing = h('div', { class: 'card-stage' })
    this.slots = h('div', { class: 'stack' })
    this.titleBox = h('div', { class: 'stack' })
    this.selectBox = h('div', { class: 'stack' })
    this.src = h('div')
    fill(this, h('div', { class: 'cols' },
      this.drawing,
      h('section', { class: 'card stack', style: { flex: '1 1 380px', minWidth: '0' }, 'aria-label': t('card.settings') },
        h('h2', null, t('card.tiles')), this.slots, this.src,
        h('h2', null, t('card.title')), this.titleBox,
        h('h2', null, t('card.select')), this.selectBox,
        h('h2', null, t('card.how')),
        h('p', { class: 'muted' }, t('card.note1')),
        h('p', { class: 'muted' }, t('card.note2')))))
    this.titleKey = null
    store.on('draft', (d) => { this.draw(); if (!d || d.source !== 'card-title') this.drawTitle() })
    store.on('preview', () => this.drawCard())
    this.draw()
    this.drawTitle()
    return this
  }

  draw() {
    if (!this.store.draft) return
    this.drawCard()
    this.drawSlots()
    this.drawSelect()
  }

  // "SELECT on the card" (DESIGN.md 11.5): "Open the app" or an item of
  // all levels that is not hidden, with the labels of the tile slots.
  drawSelect() {
    const s = this.store
    const menu = s.draft
    const choices = M.tileChoices(menu)
    const label = (c) => (c.path.length ? c.path.join(' / ') + ' / ' : '') + (c.name || c.id)
    const sel = F.selectField({
      label: '', value: M.selectOf(menu), plain: true,
      options: [{ value: '', label: t('card.selectApp') }].concat(choices.map((c) => ({ value: c.id, label: label(c) }))),
      onChange: (v) => s.setDraft(M.setSelect(s.draft, v || ''), 'card'),
    })
    if (sel.select) sel.select.setAttribute('aria-label', t('card.select'))
    const focus = focusKey(this.selectBox)
    fill(this.selectBox, sel.el, h('p', { class: 'muted small' }, t('card.selectNote')))
    restoreFocus(this.selectBox, focus)
  }

  drawCard() {
    const s = this.store
    const menu = s.draft
    if (!menu) return
    const pv = s.preview || {}
    const records = pv.records || {}
    const ids = M.cardTiles(menu)
    const tiles = ids.map((id, i) => {
      const f = M.find(menu, id)
      if (!f) return h('div', { class: 'wtile' })
      const it = f.item
      const r = records[id] || {}
      let line = stateLine(it, records[id], records)
      if (it.type === 'group') {
        const n = groupCount(it, records)
        line = { text: r.state || (n.all ? t('w.groupCount', { on: n.on, all: n.all }) : ''), tone: line.tone }
      }
      const grey = r.visible === false
      const tone = TONE_COLORS[line.tone] || TONE_COLORS.muted
      return h('div', { class: 'wtile' + (grey ? ' grey' : ''), dataset: { slot: String(i) } },
        h('span', { class: 'tl', style: { color: line.tone === 'muted' ? TONE_COLORS.muted : tone } },
          h('span', { style: { color: iconColor(line.tone), display: 'flex' } }, F.iconView(r.icon || '', 30)), grey ? '' : line.text),
        h('span', { class: 'nm' }, it.name))
    })
    while (tiles.length < 3) tiles.push(h('div', { class: 'wtile' }))
    tiles.push(h('div', { class: 'wtile' },
      h('span', { class: 'tl', style: { color: '#d6d9dc' } }, F.iconView('home-automation', 30), 'HA Menu'),
      h('span', { class: 'nm' }, t('w.more'))))
    const title = (pv.card && pv.card.title) || 'HA Menu'
    const card = h('div', { class: 'wcard', role: 'img', 'aria-label': t('card.aria') },
      h('div', { class: 'wcard-title' }, h('span', { class: 't' }, title), h('span', { class: 'age' }, t('w.ageNow'))),
      h('div', { class: 'wcard-tiles' }, tiles))
    const notes = [h('div', { class: 'watch-note' }, t('card.size'))]
    if (!(menu.card.tiles || []).length) notes.push(h('div', { class: 'watch-note' }, t('card.defaultTiles')))
    fill(this.drawing, card, ...notes)
  }

  drawSlots() {
    const s = this.store
    const menu = s.draft
    const choices = M.tileChoices(menu)
    const slots = M.tileSlots(menu)
    const label = (c) => (c.path.length ? c.path.join(' / ') + ' / ' : '') + (c.name || c.id)
    const rows = slots.map((id, i) => {
      const sel = F.selectField({
        label: '', value: id || '', plain: true,
        options: [{ value: '', label: t('card.slotEmpty') }].concat(choices.map((c) => ({ value: c.id, label: label(c) }))),
        onChange: (v) => this.setSlot(i, v || null),
      })
      if (sel.select) sel.select.setAttribute('aria-label', t('card.tile', { n: i + 1 }))
      const slotEl = h('div', { class: 'slot', dataset: { slot: String(i) } }, h('span', null, t('card.tile', { n: i + 1 })), sel.el)
      slotEl.addEventListener('dragover', (ev) => { ev.preventDefault(); slotEl.classList.add('drop') })
      slotEl.addEventListener('dragleave', () => slotEl.classList.remove('drop'))
      slotEl.addEventListener('drop', (ev) => {
        ev.preventDefault()
        slotEl.classList.remove('drop')
        const dropped = ev.dataTransfer.getData('text/x-ha-menu-id')
        if (dropped) this.setSlot(i, dropped)
      })
      return slotEl
    })
    rows.push(h('div', { class: 'slot' }, h('span', null, t('card.tile', { n: 4 })), h('span', { class: 'muted' }, t('card.tile4'))))
    // Each draft event draws the slots again: keep the focus on the same
    // slot select, and keep the drag list open when it was open.
    const focus = focusKey(this.slots)
    fill(this.slots, ...rows)
    restoreFocus(this.slots, focus)
    // The side list: drag a row onto a slot.
    const src = h('div', { class: 'drag-src', 'aria-label': t('card.dragList') }, choices.map((c) => {
      const el = h('div', { class: 'src', draggable: 'true' }, label(c))
      el.addEventListener('dragstart', (ev) => { ev.dataTransfer.setData('text/x-ha-menu-id', c.id); ev.dataTransfer.effectAllowed = 'copy' })
      return el
    }))
    const old = this.src.querySelector('details')
    const srcFocus = focusKey(this.src)
    fill(this.src, h('details', { open: !!(old && old.open) }, h('summary', null, t('card.dragList')), h('p', { class: 'muted small' }, t('card.dragNote')), src))
    restoreFocus(this.src, srcFocus)
  }

  // Slot i gets the id. Tiles have no holes, so a slot after the last tile
  // adds the id at the end.
  setSlot(i, id) {
    const s = this.store
    let m = s.draft
    const n = (m.card.tiles || []).length
    m = M.setTile(m, Math.min(i, id ? n : i), id)
    s.setDraft(m, 'card')
  }

  drawTitle() {
    const s = this.store
    if (!s.draft) return
    if (this.titleKey === s.draft.card.title && this.titleBox.firstChild) return
    this.titleKey = s.draft.card.title
    const f = templateWithPreview({
      store: s, label: t('card.titleLabel'), value: s.draft.card.title || '', mode: 'text', emptyText: t('card.titleEmpty'),
      maxLength: 200, placeholder: "Alarm {{ states('alarm_control_panel.home') }}",
      onChange: (v) => {
        this.titleKey = v
        s.update((m) => { const c = M.clone(m); c.card.title = v; return c }, 'card-title')
      },
    })
    fill(this.titleBox, f, h('p', { class: 'muted small' }, t('card.titleNote')))
  }
}

if (!customElements.get('ha-menu-card-tab')) customElements.define('ha-menu-card-tab', CardTab)

export function cardTab(store) {
  return document.createElement('ha-menu-card-tab').setup(store)
}
