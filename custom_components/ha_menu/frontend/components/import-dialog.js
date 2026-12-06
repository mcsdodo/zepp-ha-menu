// The import (DESIGN.md 6.9, 11.8): an HA Menu export file (ha-menu.json)
// goes to ha_menu/import. The dialog shows the format, the diff ("6 items
// added, 0 changed, 0 removed"), one line for each added or changed item with
// its marks, the notes and the warnings.
// "Review and save", then "Replace the menu", replaces the whole menu and
// saves it; Cancel and Back change nothing.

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
  // The first view: the changes, the warnings, "Review and save". The second
  // view: "Replace the whole menu?" with Back and "Replace the menu". Only
  // "Replace the menu" puts the menu into the draft and saves it, so no
  // preview of the imported menu runs before it (DESIGN.md 11.8).
  const reviewBtn = F.button(t('import.review'), () => showConfirm(), { variant: 'primary', plain: true, disabled: true })
  const listView = h('div', { class: 'stack' }, out,
    h('div', { class: 'dlg-actions' }, F.button(t('common.cancel'), () => d.close(), { plain: true }), reviewBtn))
  const confirmView = h('div', { class: 'stack imp-confirm hidden' })
  add(d.body, listView, confirmView)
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
  const savedMenu = (store.saved && store.saved.menu) || M.emptyMenu()
  const counts = { added: diff.added.length, changed: diff.changed.length, removed: diff.removed.length }
  const itemOf = (id, m) => { const f = M.find(m, id); return f ? f.item : null }
  // One line for each added or changed item: the name, the type, what a tap
  // does, and the marks of the safety changes.
  const line = (id) => {
    const it = itemOf(id, menu)
    if (!it) return h('li', null, id)
    const tap = M.importTap(it, store.info || {})
    if (tap.key === 'import.tapApp') tap.vars = { app: tap.vars.app ? t('app.' + tap.vars.app) : '' }
    const marks = M.importMarks(diff.changed.includes(id) ? itemOf(id, savedMenu) : null, it)
    return h('li', null, h('strong', null, it.name || id), ' (' + t('type.' + it.type) + '): ', tap.key ? t(tap.key, tap.vars) : tap.text,
      marks.map((m) => h('span', { class: 'imp-mark ' + (m.warn ? 'warn-text' : 'muted') }, t(m.key))))
  }
  const list = (ids, fn) => (ids.length ? h('ul', { class: 'diff-list' }, ids.map(fn)) : null)
  const parts = [
    h('p', null, t('import.format.own')),
    h('p', null, h('strong', null, t('import.diff', counts))),
    h('p', { class: 'warn-text' }, t('import.trust')),
  ]
  if (diff.added.length) parts.push(h('details', { open: true }, h('summary', null, t('import.added')), list(diff.added, line)))
  if (diff.changed.length) parts.push(h('details', { open: true }, h('summary', null, t('import.changed')), list(diff.changed, line)))
  if (diff.removed.length) {
    const removedLine = (id) => { const it = itemOf(id, savedMenu); return h('li', null, it ? it.name || id : id) }
    parts.push(h('details', { open: true }, h('summary', null, t('import.removed')), list(diff.removed, removedLine)))
  }
  const notes = res.notes || []
  if (notes.length) {
    parts.push(h('h3', null, t('import.notes')), h('ul', { class: 'diff-list' }, notes.map((n) => h('li', null, n.text, ' ', h('span', { class: 'muted mono small' }, n.path || '')))))
  }
  parts.push(h('p', { class: 'muted small' }, t('import.items', { n: M.countItems(menu) })))
  if (store.dirty) parts.push(h('p', { class: 'warn-text' }, t('import.dirty')))
  // The warnings of the import (DESIGN.md 6.9), above the buttons. A slow
  // template needs the tick before "Review and save".
  const warnings = res.warnings || []
  const slow = warnings.some((w) => w.code === 'slow_template')
  if (warnings.length) {
    const box = h('div', { class: 'imp-warn stack' }, h('h3', null, t('import.warnings')))
    if (slow) add(box, h('p', null, h('strong', null, t('import.slowTitle'))), h('p', null, t('import.slowText')))
    add(box, h('ul', { class: 'diff-list' }, warnings.map((w) => h('li', null, w.message || w.code, ' ', h('span', { class: 'muted mono small' }, '(' + (w.path || '') + ')')))))
    if (slow) {
      const tick = h('input', { type: 'checkbox', onchange: () => { reviewBtn.disabled = !tick.checked } })
      add(box, h('label', { class: 'switch-row imp-accept' }, tick, h('span', null, t('import.slowAccept'))))
    }
    parts.push(box)
  }
  fill(out, ...parts)
  reviewBtn.disabled = slow
  const showConfirm = () => {
    if (reviewBtn.disabled) return
    const replaceBtn = F.button(t('import.replace'), () => save(replaceBtn), { variant: 'primary', plain: true })
    fill(confirmView,
      h('h3', null, t('import.confirmTitle')),
      h('p', null, t('import.confirmText', counts)),
      h('div', { class: 'dlg-actions' }, F.button(t('import.back'), () => show(listView), { plain: true }), replaceBtn))
    show(confirmView)
  }
  const show = (view) => {
    listView.classList.toggle('hidden', view !== listView)
    confirmView.classList.toggle('hidden', view !== confirmView)
  }
  const save = async (btn) => {
    btn.disabled = true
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
