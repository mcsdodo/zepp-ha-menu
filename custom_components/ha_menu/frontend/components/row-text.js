// The state line and the tone of a row, as the watch shows them (DESIGN.md
// 8.5 "Rows", 7.1, 8.9), from the item and its preview record. The item
// list, the watch preview and the card drawing use these functions. The
// texts are the watch texts in the language of the panel.

import { t } from '../i18n.js'

const RAW_KEYS = {
  on: 'w.state.on', off: 'w.state.off', unavailable: 'w.state.unavailable', unknown: 'w.state.unknown',
  locked: 'w.state.locked', unlocked: 'w.state.unlocked', locking: 'w.state.locking', unlocking: 'w.state.unlocking',
  open: 'w.state.open', closed: 'w.state.closed', opening: 'w.state.opening', closing: 'w.state.closing',
  jammed: 'w.state.jammed',
}

export function rawText(raw) {
  if (raw == null || raw === '') return ''
  return RAW_KEYS[raw] ? t(RAW_KEYS[raw]) : String(raw)
}

// The toggle children of a group that the watch counts (DESIGN.md 8.5 "Group
// count"): not hidden, record without visible false. {on, all}.
export function groupCount(item, records) {
  let on = 0
  let all = 0
  for (const c of (item && item.items) || []) {
    if (c.type !== 'toggle' || c.hidden) continue
    const r = records && records[c.id]
    if (r && r.visible === false) continue
    all++
    if (r && r.on) on++
  }
  return { on, all }
}

// The state line of a row: {text, tone}. tone is ok, bad, on or muted.
export function stateLine(item, record, records) {
  const r = record || {}
  let tone = ['ok', 'bad', 'on', 'muted'].indexOf(r.color) !== -1 ? r.color : 'muted'
  if (!record) return { text: '', tone: 'muted', none: true }
  if (r.error === 'template' && !r.state) return { text: t('w.templateError'), tone: 'muted' }
  let text = r.state || ''
  switch (item.type) {
    case 'action':
      if (!text) text = r.confirm ? t('w.tapConfirm') : t('w.tap')
      break
    case 'toggle':
    case 'info':
    case 'cover':
      if (!text) text = rawText(r.raw)
      break
    case 'group': {
      const n = groupCount(item, records)
      if (!text && n.all > 0) text = t('w.groupCountOn', { on: n.on, all: n.all })
      if (r.count) tone = n.on > 0 ? 'on' : 'muted'
      break
    }
    case 'level':
    case 'select':
      break
    case 'app':
      text = ''
      break
    default:
      return { text: t('w.unsupported'), tone: 'muted' }
  }
  if (r.pin_locked) text = t('w.locked')
  return { text, tone }
}

// The right part of a row: 'pill-on', 'pill-off', 'chev' or ''.
export function rightPart(item, record) {
  const r = record || {}
  if (item.type === 'toggle') return r.on ? 'pill-on' : 'pill-off'
  if (item.type === 'info') return item.history ? 'chev' : ''
  if (['group', 'cover', 'level', 'select', 'app'].indexOf(item.type) !== -1) return 'chev'
  return ''
}

export const TONE_COLORS = { ok: '#3ddc84', bad: '#ff5a52', on: '#ff9933', muted: '#9aa0a6' }

// The icon color of a row on the watch: the tone for ok, bad and on, else
// light grey (watch app spec, "Row icons", the look).
export function iconColor(tone) {
  return tone === 'ok' || tone === 'bad' || tone === 'on' ? TONE_COLORS[tone] : '#d6d9dc'
}
