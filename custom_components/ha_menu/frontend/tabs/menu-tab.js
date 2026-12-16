// The Menu tab (DESIGN.md 11.4, board Main.dc.html): three columns. Left: the
// item list and the home screen (title and chips). Middle: the item editor.
// Right: the watch preview.

import { h, svgIcon, PATHS, fill } from '../dom.js'
import { t } from '../i18n.js'
import * as F from '../fields.js'
import * as M from '../model.js'
import { itemList } from '../components/item-list.js'
import { itemEditor } from '../components/item-editor.js'
import { watchPreview } from '../components/watch-preview.js'
import { openAreaDialog } from '../components/area-dialog.js'
import { openEntityDialog } from '../components/entity-dialog.js'
import { templateWithPreview } from '../components/template-field.js'

class MenuTab extends HTMLElement {
  setup(store) {
    this.store = store
    this.list = itemList(store, { addItem: () => this.addItem(), addFromArea: () => this.addFromArea() })
    this.home = h('div')
    this.editor = itemEditor(store)
    this.preview = watchPreview(store)
    fill(this, h('div', { class: 'cols' },
      h('div', { class: 'col-list' }, this.list, this.home),
      h('div', { class: 'col-edit' }, this.editor),
      h('div', { class: 'col-watch' }, this.preview)))
    this.homeKey = ''
    store.on('draft', (d) => { if (!d || d.source !== 'home') this.drawHome() })
    store.on('preview', () => this.drawChipResults())
    store.on('info', () => this.drawHome(true))
    this.drawHome(true)
    return this
  }

  // The list that "Add" uses: the selected group, else the list of the
  // selected item, else home.
  openList() {
    const s = this.store
    const f = s.selectedId && M.find(s.draft, s.selectedId)
    if (!f) return { groupId: null, depth: 1 }
    if (f.item.type === 'group') return { groupId: f.item.id, depth: f.depth + 1 }
    return { groupId: f.parent ? f.parent.id : null, depth: f.depth }
  }

  // "Add item": ready items of picked entities, or an empty item. The empty
  // item is an info item: it needs no field, so the draft stays valid and the
  // preview goes on. After the dialog the focus goes to the first new row, or
  // back to the button.
  addItem() {
    const s = this.store
    const groupId = this.openList().groupId
    let first = null
    const put = (items) => {
      const r = M.addItems(s.draft, items, groupId)
      first = r.ids[0]
      s.setDraft(r.menu, 'list')
      s.select(first)
    }
    openEntityDialog(s, groupId, {
      onAdd: put,
      onEmpty: () => put([M.newItem('info', s.draft, t('list.newName'))]),
      onClosed: () => this.list.restoreFocus(first ? { id: first, ctl: 'row' } : { id: null, ctl: 'add' }),
    })
  }

  addFromArea() {
    const target = this.openList()
    openAreaDialog(this.store, target, (group, tg) => {
      const s = this.store
      const max = s.limits.list_levels || 3
      // A group adds one list level; at the deepest level it goes to home.
      const groupId = tg.depth + 1 + M.groupDepth(group) - 1 > max ? null : tg.groupId
      s.setDraft(M.addItem(s.draft, group, groupId), 'list')
      s.select(group.id)
    })
  }

  // ---- home screen: title and chips (DESIGN.md 6.2, 11.4) ----

  drawHome(force = false) {
    const s = this.store
    if (!s.draft) return
    const key = JSON.stringify({ title: s.draft.title, chips: s.draft.chips })
    if (!force && key === this.homeKey) return
    this.homeKey = key
    const limits = s.limits
    const menu = s.draft
    const setHome = (fn) => {
      s.update((m) => { const c = M.clone(m); fn(c); return c }, 'home')
      this.homeKey = JSON.stringify({ title: s.draft.title, chips: s.draft.chips })
    }
    const title = F.textField({ label: t('home.title'), value: menu.title || '', hass: s.hass, maxLength: limits.title || 24,
      helper: t('editor.nameCount', { n: (menu.title || '').length, max: limits.title || 24 }),
      onChange: (v) => { title.helper = t('editor.nameCount', { n: v.length, max: limits.title || 24 }); setHome((m) => { m.title = v }) } })
    this.chipOut = {}
    const chips = (menu.chips || []).map((c, i) => {
      const out = h('span', { class: 'pill c-muted' }, '...')
      this.chipOut[c.id] = out
      const icon = F.iconField({ label: t('home.chipIcon'), value: c.icon || '', onChange: (v) => setHome((m) => { m.chips[i].icon = v }) })
      const text = templateWithPreview({ store: s, label: t('home.chipText'), value: c.text || '', mode: 'text', maxLength: limits.chip_text || 12,
        onChange: (v) => setHome((m) => { m.chips[i].text = v }) })
      const color = templateWithPreview({ store: s, label: t('home.chipColor'), value: c.color || '', mode: 'color', emptyText: t('home.chipColorEmpty'),
        placeholder: "{{ 'on' if is_state('light.x', 'on') else 'muted' }}",
        onChange: (v) => setHome((m) => { m.chips[i].color = v }) })
      const del = h('button', { class: 'icon-btn', type: 'button', title: t('common.remove'), 'aria-label': t('common.remove'),
        onclick: () => { setHome((m) => { m.chips.splice(i, 1) }); this.drawHome(true) } }, svgIcon(PATHS.close, 16))
      return h('div', { class: 'chip-ed' }, h('div', { class: 'chip-ed-head' }, h('strong', null, t('home.chip', { n: i + 1 })), out, h('span', { style: { flex: '1' } }), del),
        icon.el, text, color)
    })
    const maxChips = limits.chips || 3
    const add = F.button(t('home.addChip'), () => {
      setHome((m) => { m.chips.push({ id: M.newId(m), icon: '', text: '', color: '' }) })
      this.drawHome(true)
    }, { disabled: (menu.chips || []).length >= maxChips })
    this.chipWarn = h('div', { class: 'warn-text small' })
    fill(this.home, h('section', { class: 'card stack', 'aria-label': t('home.section') },
      h('div', { class: 'card-head', style: { marginBottom: '0' } }, h('h2', null, t('home.section')), h('span', { class: 'muted small' }, t('home.chipsNote'))),
      title.el, chips, this.chipWarn, h('div', null, add)))
    this.trackTitle = title
    this.drawChipResults()
  }

  drawChipResults() {
    const s = this.store
    const pv = s.preview || {}
    const res = new Map((pv.chips || []).map((c) => [c.id, c]))
    for (const [id, out] of Object.entries(this.chipOut || {})) {
      const c = res.get(id)
      if (!c) { out.className = 'pill c-muted'; out.textContent = ''; continue }
      if (c.error) { out.className = 'pill c-err'; out.textContent = t('w.templateError'); continue }
      out.className = 'pill c-' + (c.color || 'muted')
      fill(out, F.iconView(c.icon || '', 16), String(c.text || '').slice(0, 12))
    }
    if (this.chipWarn) {
      const texts = (pv.chips || []).map((c) => String(c.text || '').slice(0, 12))
      const fit = M.chipsThatFit(texts)
      const cut = texts.slice(fit).filter(Boolean).length
      this.chipWarn.textContent = cut ? t('watch.chipCut', { n: cut }) : ''
    }
  }
}

if (!customElements.get('ha-menu-menu-tab')) customElements.define('ha-menu-menu-tab', MenuTab)

export function menuTab(store) {
  return document.createElement('ha-menu-menu-tab').setup(store)
}
