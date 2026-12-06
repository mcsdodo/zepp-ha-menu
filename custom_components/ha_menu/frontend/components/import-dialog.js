// The import (DESIGN.md 6.9, 11.8): an HA Menu export file (ha-menu.json)
// goes to ha_menu/import. The dialog shows the format, the diff ("6 items
// added, 0 changed, 0 removed") and the notes.
// Save replaces the whole menu and saves it; Cancel changes nothing.

import { h, fill, add } from '../dom.js'
import { t } from '../i18n.js'
import * as F from '../fields.js'
import * as M from '../model.js'
import * as api from '../api.js'

// Reads a File as JSON. Resolves the data or rejects with a text.
export function readJsonFile(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => {
      try { resolve(JSON.parse(String(r.result))) } catch (e) { reject(new Error(t('import.notJson'))) }
    }
    r.onerror = () => reject(new Error(t('import.readFailed')))
    r.readAsText(file)
  })
}

// The browser fetches the URL; the integration never fetches a URL
// (DESIGN.md 11.8). CORS can block it.
export async function fetchJsonUrl(url) {
  let res
  try {
    res = await fetch(url, { credentials: 'omit' })
  } catch (e) {
    throw new Error(t('import.fetchBlocked'))
  }
  if (!res.ok) throw new Error(t('import.fetchHttp', { code: res.status }))
  try {
    return await res.json()
  } catch (e) {
    throw new Error(t('import.notJson'))
  }
}

export async function openImportDialog(store, data) {
  const d = F.dialog(t('import.title'), { wide: true })
  const out = h('div', { class: 'stack' }, h('p', { class: 'muted' }, t('common.loading')))
  const saveBtn = F.button(t('import.save'), () => save(), { variant: 'primary', plain: true, disabled: true })
  add(d.body, out, h('div', { class: 'dlg-actions' }, F.button(t('common.cancel'), () => d.close(), { plain: true }), saveBtn))
  d.open()
  // Another file (for example a menu.json of another app): a panel text in
  // the language of the user, and no call to HA.
  if (!M.isExportFile(data)) {
    fill(out, h('p', { class: 'err-text' }, t('import.notOwnFormat')))
    return d
  }
  let res = null
  try {
    res = await api.importMenu(store.hass, data, 'auto')
  } catch (err) {
    fill(out, h('p', { class: 'err-text' }, api.errorText(err)))
    return d
  }
  const menu = M.normalize(res.menu)
  const diff = res.diff || { added: [], changed: [], removed: [] }
  const nameOf = (id, m) => { const f = M.find(m, id); return f ? f.item.name || id : id }
  const savedMenu = (store.saved && store.saved.menu) || M.emptyMenu()
  const list = (ids, m) => (ids.length ? h('ul', { class: 'diff-list' }, ids.map((id) => h('li', null, nameOf(id, m)))) : null)
  const parts = [
    h('p', null, t('import.format.own')),
    h('p', null, h('strong', null, t('import.diff', { added: diff.added.length, changed: diff.changed.length, removed: diff.removed.length }))),
  ]
  if (diff.added.length) parts.push(h('details', null, h('summary', null, t('import.added')), list(diff.added, menu)))
  if (diff.changed.length) parts.push(h('details', null, h('summary', null, t('import.changed')), list(diff.changed, menu)))
  if (diff.removed.length) parts.push(h('details', { open: true }, h('summary', null, t('import.removed')), list(diff.removed, savedMenu)))
  const notes = res.notes || []
  if (notes.length) {
    parts.push(h('h3', null, t('import.notes')), h('ul', { class: 'diff-list' }, notes.map((n) => h('li', null, n.text, ' ', h('span', { class: 'muted mono small' }, n.path || '')))))
  }
  parts.push(h('p', { class: 'muted small' }, t('import.items', { n: M.countItems(menu) })))
  if (store.dirty) parts.push(h('p', { class: 'warn-text' }, t('import.dirty')))
  fill(out, ...parts)
  saveBtn.disabled = false
  const save = async () => {
    saveBtn.disabled = true
    store.setDraft(menu, 'import')
    store.select(null)
    const ok = await store.save()
    d.close()
    // A conflict or an error of HA: store.save() has set its message (the
    // conflict banner has "Load again"); keep it. Validation errors: they
    // show in the error banner, and this line says where the import is.
    if (!ok && (store.saveErrors.length || !store.message)) store.setMessage('error', t('import.saveFailed'))
  }
  return d
}

// A hidden file input; calls onFile(file) after the user picks one.
export function pickFile(host, onFile) {
  const input = h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } })
  input.addEventListener('change', () => {
    const f = input.files && input.files[0]
    input.remove()
    if (f) onFile(f)
  })
  // A cancelled file dialog fires cancel, not change.
  input.addEventListener('cancel', () => input.remove())
  host.appendChild(input)
  input.click()
}
