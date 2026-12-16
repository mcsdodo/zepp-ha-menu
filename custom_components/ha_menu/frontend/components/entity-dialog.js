// "Add item" (DESIGN.md 11.6): the user picks entities, ha_menu/entity/suggest
// gives one ready item for each, and the dialog shows their names and types.
// "Empty item" adds an item with no entity, for a template row, a group or a
// watch app.

import { h, fill, add } from '../dom.js'
import { t } from '../i18n.js'
import * as F from '../fields.js'
import * as M from '../model.js'
import * as api from '../api.js'

// groupId: the open list (null: home). onAdd(items), onEmpty(), onClosed().
export function openEntityDialog(store, groupId, { onAdd, onEmpty, onClosed }) {
  const d = F.dialog(t('add.title'), { wide: true })
  const max = store.limits.items_per_list || 40
  const room = M.roomIn(store.draft, groupId, max)
  const group = groupId && M.find(store.draft, groupId)
  const list = group ? group.item.name : t('more.home')
  const out = h('div', { class: 'stack', 'aria-live': 'polite' })
  let items = []
  // A sequence number: only the answer of the last change counts.
  let seq = 0
  const load = async (ids) => {
    const mine = ++seq
    items = []
    addBtn.disabled = true
    if (!room || ids.length > room) { fill(out, h('p', { class: 'warn-text' }, t('add.full', { list, n: room, max }))); return }
    if (!ids.length) { fill(out, h('p', { class: 'muted small' }, t('add.help'))); return }
    try {
      const res = await api.entitySuggest(store.hass, ids)
      if (mine !== seq) return
      items = res.items || []
      fill(out,
        h('div', { class: 'sug-group' }, items.map((it) => h('div', { class: 'sug-row' },
          h('span', { class: 'sug-name' }, it.name),
          h('span', { class: 'kind muted small' }, t('type.' + it.type)),
          it.confirm ? h('span', { class: 'muted small' }, t('add.confirm')) : null))),
        h('p', { class: 'muted' }, t('add.preview', { n: items.length, list })))
      addBtn.disabled = false
    } catch (err) {
      if (mine === seq) fill(out, h('p', { class: 'err-text' }, api.errorText(err)))
    }
  }
  const ents = F.entitiesField({ label: t('add.entities'), hass: store.hass, onChange: load })
  // ha-dialog closes with an animation: a second click must not add the rows again.
  let done = false
  const finish = (fn) => { if (!done) { done = true; fn(); d.close() } }
  const addBtn = F.button(t('add.add'), () => finish(() => onAdd(items)), { variant: 'primary', plain: true, disabled: true })
  const trackOff = store.on('hass', (hs) => { ents.hass = hs })
  d.onClosed = () => { trackOff(); onClosed() }
  add(d.body, ents.el, out, h('div', { class: 'dlg-actions' },
    F.button(t('common.cancel'), () => d.close(), { plain: true }),
    F.button(t('add.empty'), () => finish(onEmpty), { plain: true, disabled: !room }),
    addBtn))
  load([])
  d.open()
  if (ents.input) ents.input.focus()
  return d
}
