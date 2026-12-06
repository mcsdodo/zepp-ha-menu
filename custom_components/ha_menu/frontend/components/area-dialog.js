// "Add from an area" (DESIGN.md 11.6, E13): a select of the areas, then
// ha_menu/area/suggest gives a draft group. The rows show with checkboxes,
// grouped by domain; the config and diagnostic entities (hidden: true) are
// under a fold. "Add group" puts the group at the end of the open list.

import { h, fill, clear, add } from '../dom.js'
import { t } from '../i18n.js'
import * as F from '../fields.js'
import * as M from '../model.js'
import * as api from '../api.js'

// target: {groupId or null, depth of that list}. onAdd(group, groupId).
export function openAreaDialog(store, target, onAdd) {
  const d = F.dialog(t('area.title'), { wide: true })
  const out = h('div', { class: 'stack' })
  let suggestion = null
  let chosen = new Map() // id -> bool
  let groupName = ''
  const area = F.areaField({
    label: t('area.area'), hass: store.hass, value: '',
    onChange: (v) => load(v),
  })
  const addBtn = F.button(t('area.add'), () => addGroup(), { variant: 'primary', plain: true, disabled: true })
  // A sequence number: only the answer of the last picked area counts.
  let seq = 0
  const load = async (areaId) => {
    const mine = ++seq
    suggestion = null
    addBtn.disabled = true
    if (!areaId) { clear(out); return }
    fill(out, h('p', { class: 'muted' }, t('common.loading')))
    try {
      const res = await api.areaSuggest(store.hass, areaId)
      if (mine !== seq) return
      suggestion = res
      chosen = new Map()
      for (const it of (res.group && res.group.items) || []) chosen.set(it.id, !it.hidden)
      groupName = (res.group && res.group.name) || ''
      draw()
    } catch (err) {
      if (mine !== seq) return
      fill(out, h('p', { class: 'err-text' }, api.errorText(err)))
    }
  }
  const draw = () => {
    const g = suggestion.group || { items: [] }
    const items = g.items || []
    const byDomain = new Map()
    const folded = []
    for (const it of items) {
      if (it.hidden) { folded.push(it); continue }
      const dom = (it.entity || '').split('.')[0] || it.type
      if (!byDomain.has(dom)) byDomain.set(dom, [])
      byDomain.get(dom).push(it)
    }
    const row = (it) => {
      const cb = h('input', { type: 'checkbox', onchange: () => { chosen.set(it.id, cb.checked); count() } })
      cb.checked = !!chosen.get(it.id)
      // The row wraps: a long entity id goes to the next line in a narrow
      // dialog, not past its edge.
      return h('label', { class: 'sug-row' }, cb, h('span', { class: 'sug-name' }, it.name), h('span', { class: 'kind muted small' }, t('type.' + it.type)),
        it.entity ? h('span', { class: 'sug-entity muted small mono' }, it.entity) : null)
    }
    const nameInput = h('input', { type: 'text', value: groupName, maxlength: store.limits.name || 32, oninput: (ev) => { groupName = ev.target.value; count() } })
    const countEl = h('p', { class: 'muted' })
    const count = () => {
      const n = items.filter((it) => chosen.get(it.id)).length
      countEl.textContent = t('area.preview', { name: groupName, n })
      addBtn.disabled = !groupName.trim()
    }
    const groups = Array.from(byDomain.entries()).map(([dom, list]) => h('div', { class: 'sug-group' }, h('div', { class: 'muted small' }, dom), list.map(row)))
    const parts = [h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('area.groupName')), nameInput)]
    if (!items.length) parts.push(h('p', { class: 'muted' }, t('area.none')))
    parts.push(...groups)
    if (folded.length) {
      parts.push(h('details', null, h('summary', null, t('area.fold', { n: folded.length })),
        h('p', { class: 'muted small' }, t('area.foldNote')), h('div', { class: 'sug-group' }, folded.map(row))))
    }
    if (suggestion.skipped) parts.push(h('p', { class: 'muted small' }, t('area.skipped', { n: suggestion.skipped })))
    parts.push(countEl)
    fill(out, ...parts)
    count()
  }
  const addGroup = () => {
    if (!suggestion) return
    const g = M.clone(suggestion.group)
    g.name = groupName.trim().slice(0, store.limits.name || 32)
    g.items = (g.items || []).filter((it) => chosen.get(it.id))
    // The backend makes new ids against the saved menu; the draft can have
    // more ids, so check them again here.
    const used = M.allIds(store.draft)
    const fix = (it) => {
      if (!it.id || used.has(it.id) || !M.ID_RE.test(it.id)) it.id = M.newId(used)
      used.add(it.id)
      for (const c of it.items || []) fix(c)
    }
    fix(g)
    onAdd(g, target)
    d.close()
  }
  const trackOff = store.on('hass', (hs) => { area.hass = hs })
  d.onClosed = () => trackOff()
  add(d.body, area.el, out, h('div', { class: 'dlg-actions' }, F.button(t('common.cancel'), () => d.close(), { plain: true }), addBtn))
  d.open()
  return d
}
