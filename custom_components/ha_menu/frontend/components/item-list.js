// The item list of the Menu tab (DESIGN.md 11.4, left column): one row for
// each item with the icon, the name, the live state line, the type, a pin
// mark for a card tile and an eye-off mark for a hidden item. A group opens
// its children in place. Drag (ha-sortable) or the up and down buttons sort
// the rows.

import { h, svgIcon, PATHS, fill, clear, add } from '../dom.js'
import { t } from '../i18n.js'
import { iconView, sortable, button } from '../fields.js'
import * as M from '../model.js'
import { stateLine } from './row-text.js'

class ItemList extends HTMLElement {
  setup(store, actions) {
    this.store = store
    this.actions = actions // {addItem(), addFromArea()}
    this.expanded = new Set()
    this.dragging = false
    this.held = false
    this.parentKey = this.parentOfSelected()
    this.openParents()
    this.offs = ['draft', 'preview', 'errors', 'info'].map((ev) => store.on(ev, () => {
      // The "List" select of the editor can move the selected item into a
      // closed group: open it, so the selected row shows.
      const pk = this.parentOfSelected()
      if (pk !== this.parentKey) { this.parentKey = pk; this.openParents() }
      this.render()
    }))
    this.offs.push(store.on('select', () => {
      this.parentKey = this.parentOfSelected()
      this.openParents()
      this.render()
    }))
    // ha-sortable fires drag-start and drag-end (they bubble). A new list
    // during a drag removes the row that SortableJS holds, and the drop does
    // nothing. So the list does not draw itself again during a drag. The
    // render waits until ha-sortable has put the row back after drag-end.
    this.addEventListener('drag-start', () => { this.dragging = true })
    this.addEventListener('drag-end', () => {
      setTimeout(() => {
        this.dragging = false
        if (this.held) { this.held = false; this.render() }
      }, 0)
    })
    this.render()
    return this
  }

  // The id of the parent group of the selected item, or ''.
  parentOfSelected() {
    const s = this.store
    const f = s.selectedId && s.draft ? M.find(s.draft, s.selectedId) : null
    return f && f.parent ? f.parent.id : ''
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
    if (this.dragging) { this.held = true; return }
    if (!s.draft) { clear(this); return }
    const menu = s.draft
    const records = (s.preview && s.preview.records) || {}
    const limits = s.limits
    const warnAt = limits.warn_rows || 30
    const errIds = new Set(s.saveErrors.map((e) => e.itemId).concat((s.previewInvalid || []).map((e) => e.itemId)).filter(Boolean))

    const buildList = (list, parentId) => {
      const box = h('div', { class: 'list' })
      list.forEach((it, i) => {
        // One wrapper for each item: the row and, for an open group, the box
        // of its children. The wrappers are the only children of the list,
        // so the drag indexes (SortableJS counts all children) are item
        // indexes, and a group moves with its children.
        const wrap = h('div', { class: 'iwrap' }, this.row(it, i, list.length, records, menu, errIds))
        if (it.type === 'group' && this.expanded.has(it.id)) {
          const kids = buildList(it.items || [], it.id)
          wrap.appendChild(h('div', { class: 'children' }, kids))
        }
        box.appendChild(wrap)
      })
      const wrapped = sortable(box, '.handle', (oldI, newI) => this.onDrag(list, parentId, oldI, newI), '.iwrap')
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
    foot.children[0].dataset.ctl = 'add'
    foot.children[1].dataset.ctl = 'addArea'
    const body = menu.items.length ? buildList(menu.items, null) : h('div', { class: 'empty' }, t('list.empty'))
    const focus = this.focusKey()
    fill(this, h('section', { class: 'card', 'aria-label': t('list.title') }, head, body, foot))
    this.restoreFocus(focus)
  }

  // The list draws itself again on each draft, preview and select event
  // (not during a drag). The
  // focused row or row button is then a new element: these two functions
  // put the keyboard focus back on the same control of the same item.
  focusKey() {
    const root = this.getRootNode()
    const el = root && root.activeElement
    if (!el || !this.contains(el)) return null
    const row = el.closest('.irow')
    if (!row) {
      // A button under the list ("Add item", "Add from an area").
      const ctl = el.closest('[data-ctl]')
      return ctl ? { id: null, ctl: ctl.dataset.ctl } : null
    }
    return { id: row.dataset.id, ctl: el === row ? 'row' : (el.dataset.ctl || 'row') }
  }

  restoreFocus(key) {
    if (!key) return
    if (key.id === null) {
      const el = this.querySelector('.list-foot [data-ctl="' + key.ctl + '"]')
      // ha-button can take the focus only after its first render.
      const go = () => { try { el.focus({ preventScroll: true }) } catch (e) { /* not drawn */ } }
      if (el && el.updateComplete) el.updateComplete.then(go)
      else if (el) go()
      return
    }
    const row = Array.from(this.querySelectorAll('.irow')).find((r) => r.dataset.id === key.id)
    if (!row) return
    let el = key.ctl === 'row' ? row : row.querySelector('[data-ctl="' + key.ctl + '"]')
    if (!el || el.disabled) el = row
    el.focus({ preventScroll: true })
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
    // The theme tone, not the watch color: see --hm-tone-* in styles.js.
    const tone = ['ok', 'on', 'bad'].indexOf(line.tone) !== -1 ? 'var(--hm-tone-' + line.tone + ')' : 'var(--hm-muted)'
    const up = h('button', { class: 'icon-btn', type: 'button', dataset: { ctl: 'up' }, title: t('list.up'), 'aria-label': t('list.up'), disabled: i === 0,
      onclick: (ev) => { ev.stopPropagation(); this.store.setDraft(M.moveBy(this.store.draft, it.id, -1), 'list') } }, svgIcon(PATHS.up, 16))
    const down = h('button', { class: 'icon-btn', type: 'button', dataset: { ctl: 'down' }, title: t('list.down'), 'aria-label': t('list.down'), disabled: i === n - 1,
      onclick: (ev) => { ev.stopPropagation(); this.store.setDraft(M.moveBy(this.store.draft, it.id, 1), 'list') } }, svgIcon(PATHS.down, 16))
    const exp = it.type === 'group'
      ? h('button', { class: 'icon-btn', type: 'button', dataset: { ctl: 'exp' }, 'aria-expanded': this.expanded.has(it.id) ? 'true' : 'false',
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
      onkeydown: (ev) => {
        // Enter and Space on a button of the row (up, down, open) go to
        // that button, not to the row.
        if (ev.target !== ev.currentTarget) return
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); s.select(it.id) }
      },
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
