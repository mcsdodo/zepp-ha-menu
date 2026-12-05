// The item list of the Menu tab (DESIGN.md 11.4, left column): one row for
// each item with the icon, the name, the live state line, the type, a pin
// mark for a card tile and an eye-off mark for a hidden item. A group opens
// its children in place. Drag (ha-sortable) or the up and down buttons sort
// the rows.

import { h, svgIcon, PATHS, fill, clear, add } from '../dom.js'
import { t } from '../i18n.js'
import { iconView, sortable, button } from '../fields.js'
import * as M from '../model.js'
import { stateLine, TONE_COLORS } from './row-text.js'

class ItemList extends HTMLElement {
  setup(store, actions) {
    this.store = store
    this.actions = actions // {addItem(), addFromArea()}
    this.expanded = new Set()
    this.offs = ['draft', 'preview', 'select', 'errors', 'info'].map((ev) => store.on(ev, () => this.render()))
    this.render()
    return this
  }

  disconnectedCallback() {
    // The list lives as long as the panel; nothing to stop.
  }

  // The parents of the selected item open, so the row shows.
  openParents() {
    const s = this.store
    if (!s.selectedId || !s.draft) return
    let f = M.find(s.draft, s.selectedId)
    while (f && f.parent) {
      this.expanded.add(f.parent.id)
      f = M.find(s.draft, f.parent.id)
    }
  }

  render() {
    const s = this.store
    if (!s.draft) { clear(this); return }
    this.openParents()
    const menu = s.draft
    const records = (s.preview && s.preview.records) || {}
    const limits = s.limits
    const warnAt = limits.warn_rows || 30
    const errIds = new Set(s.saveErrors.map((e) => e.itemId).concat((s.previewInvalid || []).map((e) => e.itemId)).filter(Boolean))

    const buildList = (list, parentId) => {
      const box = h('div', { class: 'list' })
      list.forEach((it, i) => {
        box.appendChild(this.row(it, i, list.length, records, menu, errIds))
        if (it.type === 'group' && this.expanded.has(it.id)) {
          const kids = buildList(it.items || [], it.id)
          box.appendChild(h('div', { class: 'children' }, kids))
        }
      })
      // Only the item rows move (not the boxes of the children), so the
      // indexes of the drag are item indexes.
      const wrapped = sortable(box, '.handle', (oldI, newI) => this.onDrag(list, parentId, oldI, newI), '.irow')
      const out = h('div', null, wrapped)
      if (list.length >= warnAt) out.appendChild(h('div', { class: 'list-warn' }, t('list.manyRows', { n: list.length, max: limits.items_per_list || 40 })))
      if (!list.length && parentId) out.appendChild(h('div', { class: 'muted small', style: { padding: '6px 10px' } }, t('list.emptyGroup')))
      return out
    }

    const head = h('div', { class: 'card-head' },
      h('h2', null, t('list.title')),
      h('span', { class: 'muted small' }, t('list.count', { n: menu.items.length })))
    const foot = h('div', { class: 'list-foot' },
      button(t('list.add'), () => this.actions.addItem(), { variant: 'primary' }),
      button(t('list.addArea'), () => this.actions.addFromArea()))
    const body = menu.items.length ? buildList(menu.items, null) : h('div', { class: 'empty' }, t('list.empty'))
    fill(this, h('section', { class: 'card', 'aria-label': t('list.title') }, head, body, foot))
  }

  onDrag(list, parentId, oldI, newI) {
    const item = list[oldI]
    if (!item) return
    const r = M.moveItem(this.store.draft, item.id, parentId, newI)
    if (!r.error) this.store.setDraft(r.menu, 'list')
    else this.render()
  }

  row(it, i, n, records, menu, errIds) {
    const s = this.store
    const rec = records[it.id]
    const line = stateLine(it, rec, records)
    const tile = M.tileOf(menu, it.id)
    const hiddenPath = M.isHiddenPath(menu, it.id)
    const iconName = rec && rec.icon ? rec.icon : ''
    let sub = line.text
    if (line.none) sub = it.entity || ''
    if (rec && rec.visible === false) sub = t('list.notShownNow')
    const tone = TONE_COLORS[line.tone] || TONE_COLORS.muted
    const up = h('button', { class: 'icon-btn', type: 'button', title: t('list.up'), 'aria-label': t('list.up'), disabled: i === 0,
      onclick: (ev) => { ev.stopPropagation(); this.store.setDraft(M.moveBy(this.store.draft, it.id, -1), 'list') } }, svgIcon(PATHS.up, 16))
    const down = h('button', { class: 'icon-btn', type: 'button', title: t('list.down'), 'aria-label': t('list.down'), disabled: i === n - 1,
      onclick: (ev) => { ev.stopPropagation(); this.store.setDraft(M.moveBy(this.store.draft, it.id, 1), 'list') } }, svgIcon(PATHS.down, 16))
    const exp = it.type === 'group'
      ? h('button', { class: 'icon-btn', type: 'button', 'aria-expanded': this.expanded.has(it.id) ? 'true' : 'false',
        title: t('list.openGroup'), 'aria-label': t('list.openGroup'),
        onclick: (ev) => { ev.stopPropagation(); if (this.expanded.has(it.id)) this.expanded.delete(it.id); else this.expanded.add(it.id); this.render() } },
      svgIcon(this.expanded.has(it.id) ? PATHS.down : PATHS.right, 16))
      : h('span', { style: { width: '32px', flex: '0 0 32px' } })
    const marks = h('span', { class: 'marks' })
    if (tile !== -1) add(marks, h('span', { title: t('list.tile', { n: tile + 1 }), style: { display: 'flex', alignItems: 'center' } }, svgIcon(PATHS.pin, 14), String(tile + 1)))
    if (it.hidden) add(marks, h('span', { class: 'hid', title: t('list.hidden') }, svgIcon(PATHS.eyeoff, 16)))
    const cls = 'irow' + (s.selectedId === it.id ? ' sel' : '') + (hiddenPath ? ' is-hidden' : '') + (errIds.has(it.id) ? ' has-error' : '')
    return h('div', {
      class: cls, role: 'button', tabindex: '0', 'aria-label': it.name || t('type.' + it.type), dataset: { id: it.id },
      onclick: () => s.select(it.id),
      onkeydown: (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); s.select(it.id) } },
    },
    h('span', { class: 'handle', title: t('list.drag') }, svgIcon(PATHS.drag, 18)),
    exp,
    h('span', { class: 'circle', style: { color: line.tone === 'muted' ? 'var(--state-icon-color, var(--hm-muted))' : tone } }, iconView(iconName, 20)),
    h('span', { class: 'txt' },
      h('span', { class: 'name' }, it.name || h('span', { class: 'muted' }, t('list.noName'))),
      h('span', { class: 'sub', style: { color: line.tone === 'muted' ? 'var(--hm-muted)' : tone } }, sub)),
    h('span', { class: 'kind' }, t('type.' + it.type)),
    marks,
    h('span', { class: 'ud' }, up, down))
  }
}

if (!customElements.get('ha-menu-item-list')) customElements.define('ha-menu-item-list', ItemList)

export function itemList(store, actions) {
  return document.createElement('ha-menu-item-list').setup(store, actions)
}
