// The field functions of DESIGN.md 11.2. Each one makes the HA element when it
// is defined (the spike showed that they work in a custom panel), else a plain
// element. Each field is an object with `el` (the DOM node), a `value`
// property (setting it does not call onChange), a `hass` setter and a
// `disabled` setter. onChange(value) runs on each user change.

import { h, debounce, fill, clear, add, svgIcon, PATHS } from './dom.js'
import { has } from './load-ha-elements.js'
import { t } from './i18n.js'
import { tapFromActionValue, actionValueFromTap, ENTITY_RE } from './model.js'

let fieldSeq = 0
const nextId = (p) => p + '-' + (++fieldSeq)

// True when at least one field of this page used a fallback.
export const fallbackUsed = { value: false }

function noteFallback() {
  fallbackUsed.value = true
}

class Field {
  constructor(opts) {
    this.opts = opts || {}
    this._value = this.opts.value
    this._hass = this.opts.hass
    this.onChange = this.opts.onChange || (() => {})
  }
  get value() { return this._value }
  set value(v) { this._value = v; this.show(v) }
  set hass(hs) { this._hass = hs; this.hassChanged(hs) }
  get hass() { return this._hass }
  set disabled(d) { this.setDisabled(!!d) }
  show() {}
  hassChanged() {}
  setDisabled() {}
  emit(v) { this._value = v; this.onChange(v) }
}

function labelWrap(label, control, extra) {
  return h('label', { class: 'field' }, label ? h('span', { class: 'field-label' }, label) : null, control, extra || null)
}

// An ha-selector with a selector config. The element is controlled: the value
// is set again after each value-changed (DESIGN.md 11.2, "Spike result").
class SelectorField extends Field {
  constructor(opts, selector) {
    super(opts)
    const el = document.createElement('ha-selector')
    el.selector = selector
    if (opts.label) el.label = opts.label
    if (opts.helper) el.helper = opts.helper
    if (opts.placeholder !== undefined) el.placeholder = opts.placeholder
    el.required = !!opts.required
    el.hass = opts.hass
    el.value = this.toSelector(opts.value)
    el.addEventListener('value-changed', (ev) => {
      ev.stopPropagation()
      const raw = ev.detail ? ev.detail.value : undefined
      el.value = raw
      this.fromSelector(raw)
    })
    this.sel = el
    this.el = h('div', { class: 'field sel-field' }, el)
  }
  toSelector(v) { return v === '' ? undefined : v }
  fromSelector(raw) { this.emit(raw === undefined || raw === null ? '' : raw) }
  show(v) { this.sel.value = this.toSelector(v) }
  hassChanged(hs) { this.sel.hass = hs }
  setDisabled(d) { this.sel.disabled = d }
  set helper(text) { this.sel.helper = text }
}

// ---- text ----

export function textField(opts) {
  if (has('ha-selector') && !opts.plain) {
    const f = new SelectorField(opts, { text: opts.multiline ? { multiline: true } : {} })
    return f
  }
  if (!opts.plain) noteFallback()
  const f = new Field(opts)
  const input = h(opts.multiline ? 'textarea' : 'input', {
    type: 'text', placeholder: opts.placeholder || '', maxlength: opts.maxLength || null,
    rows: opts.multiline ? 3 : null,
    oninput: () => f.emit(input.value),
  })
  input.value = opts.value == null ? '' : opts.value
  const helper = h('span', { class: 'field-help' }, opts.helper || '')
  f.el = labelWrap(opts.label, input, helper)
  f.input = input
  f.show = (v) => { if (input.value !== (v == null ? '' : v)) input.value = v == null ? '' : v }
  f.setDisabled = (d) => { input.disabled = d }
  Object.defineProperty(f, 'helper', { set(v) { helper.textContent = v || '' } })
  return f
}

// ---- number ----

export function numberField(opts) {
  const sel = { number: { mode: 'box' } }
  if (opts.min !== undefined) sel.number.min = opts.min
  if (opts.max !== undefined) sel.number.max = opts.max
  if (opts.step !== undefined) sel.number.step = opts.step
  if (opts.unit) sel.number.unit_of_measurement = opts.unit
  if (has('ha-selector') && !opts.plain) {
    const f = new SelectorField(opts, sel)
    f.toSelector = (v) => (v === '' || v == null ? undefined : v)
    f.fromSelector = (raw) => f.emit(raw === undefined || raw === null || raw === '' ? '' : Number(raw))
    return f
  }
  if (!opts.plain) noteFallback()
  const f = new Field(opts)
  const input = h('input', {
    type: 'number', min: opts.min, max: opts.max, step: opts.step || 'any',
    placeholder: opts.placeholder == null ? '' : String(opts.placeholder),
    oninput: () => f.emit(input.value === '' ? '' : Number(input.value)),
  })
  input.value = opts.value == null ? '' : String(opts.value)
  f.el = labelWrap(opts.label, input, opts.helper ? h('span', { class: 'field-help' }, opts.helper) : null)
  f.show = (v) => { input.value = v == null ? '' : String(v) }
  f.setDisabled = (d) => { input.disabled = d }
  return f
}

// ---- select ----
// options: [{value, label}]. A value '' is the "none" choice.

export function selectField(opts) {
  if (has('ha-selector') && !opts.plain) {
    const NONE = '__none__'
    const options = (opts.options || []).map((o) => ({ value: o.value === '' ? NONE : o.value, label: o.label }))
    const f = new SelectorField(opts, { select: { options, mode: 'dropdown' } })
    f.toSelector = (v) => (v === '' || v == null ? (options.some((o) => o.value === NONE) ? NONE : undefined) : v)
    f.fromSelector = (raw) => f.emit(raw === NONE || raw == null ? '' : raw)
    f.sel.value = f.toSelector(opts.value)
    return f
  }
  if (!opts.plain) noteFallback()
  const f = new Field(opts)
  const sel = h('select', { onchange: () => f.emit(sel.value) },
    (opts.options || []).map((o) => h('option', { value: o.value }, o.label)))
  sel.value = opts.value == null ? '' : opts.value
  f.el = labelWrap(opts.label, sel)
  f.select = sel
  f.show = (v) => { sel.value = v == null ? '' : v }
  f.setDisabled = (d) => { sel.disabled = d }
  return f
}

// ---- switch (boolean) ----

export function switchField(opts) {
  const f = new Field(opts)
  let ctl
  if (has('ha-switch') && !opts.plain) {
    ctl = document.createElement('ha-switch')
    ctl.checked = !!opts.value
    ctl.addEventListener('change', () => f.emit(!!ctl.checked))
  } else {
    if (!opts.plain && !has('ha-switch')) noteFallback()
    ctl = h('input', { type: 'checkbox', onchange: () => f.emit(!!ctl.checked) })
    ctl.checked = !!opts.value
  }
  const id = nextId('sw')
  ctl.id = id
  f.el = h('label', { class: 'switch-row', for: id }, ctl, h('span', null, opts.label || ''))
  f.el.addEventListener('click', (ev) => {
    // A click on the text toggles the control (ha-switch is not a native input).
    if (ev.target === f.el || ev.target.tagName === 'SPAN') {
      ev.preventDefault()
      if (ctl.disabled) return
      ctl.checked = !ctl.checked
      f.emit(!!ctl.checked)
    }
  })
  f.show = (v) => { ctl.checked = !!v }
  f.setDisabled = (d) => { ctl.disabled = d; f.el.classList.toggle('disabled', d) }
  return f
}

// ---- entity ----
// domains: a list of entity domains, or null for all.

export function entityField(opts) {
  if (has('ha-selector') && !opts.plain) {
    const sel = { entity: {} }
    if (opts.domains && opts.domains.length) sel.entity.filter = [{ domain: opts.domains }]
    return new SelectorField(opts, sel)
  }
  noteFallback()
  const f = new Field(opts)
  const listId = nextId('ents')
  const dl = h('datalist', { id: listId })
  const input = h('input', {
    type: 'text', list: listId, placeholder: opts.placeholder || 'light.kitchen', spellcheck: 'false',
    oninput: () => f.emit(input.value.trim()),
    onfocus: () => fillList(),
  })
  input.value = opts.value || ''
  const fillList = () => {
    if (dl.childNodes.length || !f.hass) return
    const ids = Object.keys(f.hass.states || {}).sort()
    for (const id of ids) {
      if (opts.domains && opts.domains.length && opts.domains.indexOf(id.split('.')[0]) === -1) continue
      const name = (f.hass.states[id].attributes || {}).friendly_name || ''
      dl.appendChild(h('option', { value: id }, name))
    }
  }
  f.el = labelWrap(opts.label, input, dl)
  f.show = (v) => { input.value = v || '' }
  f.setDisabled = (d) => { input.disabled = d }
  f.hassChanged = () => {}
  return f
}

// ---- entities ----
// A list of entity ids. onChange(list) runs on each change. The fallback: an
// entity goes into the list with Enter or with a choice from the list of the
// browser, and each chosen entity has a remove button.

export function entitiesField(opts) {
  if (has('ha-selector') && !opts.plain) {
    const f = new SelectorField(Object.assign({}, opts, { value: [] }), { entity: { multiple: true } })
    f.fromSelector = (raw) => f.emit((Array.isArray(raw) ? raw : []).filter(Boolean))
    return f
  }
  const f = new Field(Object.assign({}, opts, { value: [] }))
  const picked = h('div', { class: 'row-wrap' })
  const one = entityField(Object.assign({}, opts, { value: '', plain: true, onChange: () => {} }))
  const input = one.el.querySelector('input')
  const draw = () => fill(picked, f.value.map((id) => h('span', { class: 'pill' }, id,
    h('button', { class: 'icon-btn', type: 'button', title: t('common.remove'), 'aria-label': t('common.remove') + ' ' + id,
      onclick: () => { f.emit(f.value.filter((x) => x !== id)); draw(); input.focus() } }, svgIcon(PATHS.close, 14)))))
  input.addEventListener('change', () => {
    const id = input.value.trim()
    if (!ENTITY_RE.test(id)) return
    input.value = ''
    if (f.value.indexOf(id) !== -1) return
    f.emit(f.value.concat([id]))
    draw()
  })
  f.el = h('div', { class: 'stack' }, one.el, picked)
  f.input = input
  f.hassChanged = (hs) => { one.hass = hs }
  return f
}

// ---- template ----

export function templateField(opts) {
  if (has('ha-selector') && !opts.plain) {
    return new SelectorField(opts, { template: {} })
  }
  noteFallback()
  const f = new Field(opts)
  const ta = h('textarea', {
    class: 'mono', rows: opts.rows || 2, spellcheck: 'false', placeholder: opts.placeholder || '',
    oninput: () => f.emit(ta.value),
  })
  ta.value = opts.value || ''
  f.el = labelWrap(opts.label, ta)
  f.show = (v) => { if (ta.value !== (v || '')) ta.value = v || '' }
  f.setDisabled = (d) => { ta.disabled = d }
  return f
}

// ---- area ----

export function areaField(opts) {
  if (has('ha-selector') && !opts.plain) {
    return new SelectorField(opts, { area: {} })
  }
  noteFallback()
  const f = new Field(opts)
  const sel = h('select', { onchange: () => f.emit(sel.value) })
  const fillList = () => {
    const keep = sel.value || f.value || ''
    fill(sel, h('option', { value: '' }, t('area.choose')))
    const areas = Object.values((f.hass && f.hass.areas) || {}).sort((a, b) => String(a.name).localeCompare(String(b.name)))
    for (const a of areas) sel.appendChild(h('option', { value: a.area_id }, a.name))
    sel.value = keep
  }
  fillList()
  f.el = labelWrap(opts.label, sel)
  f.show = (v) => { sel.value = v || '' }
  f.hassChanged = () => fillList()
  f.setDisabled = (d) => { sel.disabled = d }
  return f
}

// ---- action (tap) ----
// The value is a tap object {action, target?, data?} (DESIGN.md 6.4).
// onError(text or '') shows the field error.

export function actionField(opts) {
  const onError = opts.onError || (() => {})
  if (has('ha-selector') && !opts.plain) {
    const f = new SelectorField(Object.assign({}, opts, { value: undefined }), { action: {} })
    f.toSelector = (tap) => actionValueFromTap(tap)
    f.fromSelector = (raw) => {
      const r = tapFromActionValue(raw)
      if (r.error) { onError(t('editor.oneAction')); return }
      onError('')
      f.emit(r.tap)
    }
    f.value = opts.value
    return f
  }
  noteFallback()
  const f = new Field(opts)
  const listId = nextId('svc')
  const dl = h('datalist', { id: listId })
  const fillServices = () => {
    if (dl.childNodes.length || !f.hass) return
    const out = []
    for (const [d, svcs] of Object.entries(f.hass.services || {})) for (const s of Object.keys(svcs)) out.push(d + '.' + s)
    out.sort().forEach((s) => dl.appendChild(h('option', { value: s })))
  }
  const action = h('input', { type: 'text', list: listId, spellcheck: 'false', placeholder: 'script.goodnight', onfocus: fillServices, oninput: () => change() })
  const target = h('textarea', { class: 'mono', rows: 2, spellcheck: 'false', placeholder: '{"entity_id": "light.kitchen"}', oninput: () => change() })
  const data = h('textarea', { class: 'mono', rows: 3, spellcheck: 'false', placeholder: '{"brightness_pct": 50}', oninput: () => change() })
  const parse = (text) => {
    if (!text.trim()) return { ok: true, v: undefined }
    try {
      const v = JSON.parse(text)
      if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false }
      return { ok: true, v }
    } catch (e) {
      return { ok: false }
    }
  }
  const change = () => {
    const tg = parse(target.value)
    const dt = parse(data.value)
    if (!tg.ok || !dt.ok) { onError(t('editor.badJson')); return }
    onError('')
    const tap = { action: action.value.trim() }
    if (tg.v && Object.keys(tg.v).length) tap.target = tg.v
    if (dt.v && Object.keys(dt.v).length) tap.data = dt.v
    f.emit(tap)
  }
  f.show = (tap) => {
    const tp = tap || {}
    action.value = tp.action || ''
    target.value = tp.target ? JSON.stringify(tp.target, null, 1) : ''
    data.value = tp.data ? JSON.stringify(tp.data, null, 1) : ''
  }
  f.show(opts.value)
  f.el = h('div', { class: 'grid2' },
    labelWrap(t('editor.action'), action, dl),
    labelWrap(t('editor.target'), target),
    h('div', { class: 'span2' }, labelWrap(t('editor.data'), data)))
  f.setDisabled = (d) => { action.disabled = d; target.disabled = d; data.disabled = d }
  return f
}

// ---- icon ----
// Always an <input list> of the font names (DESIGN.md 11.2: the HA icon picker
// offers icons that the font does not have), with an ha-icon preview.

let iconsPromise = null
export function loadIcons() {
  if (!iconsPromise) {
    iconsPromise = fetch(new URL('./icons.json', import.meta.url))
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => (Array.isArray(list) ? list : []))
      .catch(() => [])
  }
  return iconsPromise
}

export function iconView(name, size = 20) {
  if (has('ha-icon')) {
    const ic = document.createElement('ha-icon')
    ic.icon = name ? (name.startsWith('mdi:') ? name : 'mdi:' + name) : 'mdi:circle-small'
    ic.style.setProperty('--mdc-icon-size', size + 'px')
    return ic
  }
  // No ha-icon: a dot in the color of the text.
  return h('span', { class: 'icon-dot', style: { width: size + 'px', height: size + 'px' } })
}

export function iconField(opts) {
  const f = new Field(opts)
  const listId = nextId('icons')
  const dl = h('datalist', { id: listId })
  let icons = []
  loadIcons().then((list) => { icons = list })
  const fillList = () => {
    if (dl.childNodes.length) return
    loadIcons().then((list) => {
      if (dl.childNodes.length) return
      const frag = document.createDocumentFragment()
      for (const n of list) frag.appendChild(h('option', { value: 'mdi:' + n }))
      dl.appendChild(frag)
    })
  }
  const prev = h('span', { class: 'icon-prev' })
  const note = h('span', { class: 'field-help' })
  const input = h('input', {
    type: 'text', list: listId, spellcheck: 'false', placeholder: opts.placeholder || t('editor.iconAuto'),
    onfocus: fillList,
    oninput: () => { update(input.value.trim()); f.emit(input.value.trim()) },
  })
  const update = (v) => {
    clear(prev)
    note.textContent = ''
    note.classList.remove('warn-text')
    if (!v) return
    if (v.indexOf('{{') !== -1 || v.indexOf('{%') !== -1) { note.textContent = t('editor.iconTemplate'); return }
    const name = v.startsWith('mdi:') ? v.slice(4) : v
    prev.appendChild(iconView(name, 22))
    if (icons.length && (!v.startsWith('mdi:') || icons.indexOf(name) === -1)) {
      note.textContent = t('editor.iconNotInFont')
      note.classList.add('warn-text')
    }
  }
  input.value = opts.value || ''
  loadIcons().then(() => update(input.value.trim()))
  f.el = h('label', { class: 'field' },
    opts.label ? h('span', { class: 'field-label' }, opts.label) : null,
    h('span', { class: 'icon-input' }, prev, input), dl, note)
  f.show = (v) => { input.value = v || ''; update(input.value) }
  f.setDisabled = (d) => { input.disabled = d }
  return f
}

// ---- sortable list ----
// Wraps a container whose children are rows. With ha-sortable the user drags
// a row by its handle (handleSelector). Only the children that match
// draggableSelector move. The indexes of item-moved (SortableJS oldIndex and
// newIndex) count all element children of the container, so the container
// must hold only draggable children. onMove(oldIndex, newIndex).

export function sortable(container, handleSelector, onMove, draggableSelector) {
  if (!has('ha-sortable')) return container
  const s = document.createElement('ha-sortable')
  s.handleSelector = handleSelector
  if (draggableSelector) s.draggableSelector = draggableSelector
  s.appendChild(container)
  s.addEventListener('item-moved', (ev) => {
    ev.stopPropagation()
    const d = ev.detail || {}
    if (typeof d.oldIndex === 'number' && typeof d.newIndex === 'number' && d.oldIndex !== d.newIndex) onMove(d.oldIndex, d.newIndex)
  })
  return s
}

// ---- button ----

export function button(label, onClick, opts = {}) {
  if (has('ha-button') && !opts.plain) {
    const b = document.createElement('ha-button')
    b.textContent = label
    if (opts.variant === 'primary') b.setAttribute('appearance', 'accent')
    else b.setAttribute('appearance', opts.variant === 'plain' ? 'plain' : 'outlined')
    if (opts.danger) b.setAttribute('variant', 'danger')
    if (opts.disabled) b.disabled = true
    if (opts.title) b.title = opts.title
    b.addEventListener('click', (ev) => { if (!b.disabled) onClick(ev) })
    return b
  }
  const cls = 'btn' + (opts.variant === 'primary' ? ' primary' : '') + (opts.danger ? ' danger' : '') + (opts.variant === 'plain' ? ' plain' : '')
  return h('button', { class: cls, type: 'button', disabled: !!opts.disabled, title: opts.title, onclick: onClick }, label)
}

// ---- dialog ----
// A dialog with a title and a body. ha-dialog when it is defined, else a
// plain <dialog>. Returns {el, body, open(), close(), lock(on), onClosed}.
// lock(true): Escape and a click outside the dialog do not close it; only
// close() (a button of the dialog) does. The dialog
// goes into the dialog host (the shadow root of the panel), so the panel
// styles apply to its body.

let dialogHost = null
export function setDialogHost(el) {
  dialogHost = el
}

export function dialog(title, opts = {}) {
  const body = h('div', { class: 'dlg-body' })
  const d = { body, onClosed: null }
  if (has('ha-dialog') && !opts.plain) {
    const el = document.createElement('ha-dialog')
    el.headerTitle = title
    if (opts.wide) el.width = 'large'
    el.appendChild(body)
    el.addEventListener('closed', (ev) => {
      if (ev.target !== el) return
      if (d.onClosed) d.onClosed()
      el.remove()
    })
    d.el = el
    d.open = (host) => { (host || dialogHost || document.body).appendChild(el); el.open = true }
    d.close = () => { el.open = false }
    // ha-dialog with preventScrimClose stops the close from Escape and from
    // the scrim; open = false still closes it (HA 2026.11.2 bundle).
    d.lock = (on) => { el.preventScrimClose = !!on }
    return d
  }
  const el = h('dialog', { class: 'plain-dialog' + (opts.wide ? ' wide' : '') },
    h('div', { class: 'dlg-head' }, h('h2', null, title),
      h('button', { class: 'btn plain', type: 'button', 'aria-label': t('common.close'), onclick: () => d.close() }, 'x')),
    body)
  el.addEventListener('close', () => { if (d.onClosed) d.onClosed(); el.remove() })
  let locked = false
  el.addEventListener('cancel', (ev) => { if (locked) ev.preventDefault() })
  d.lock = (on) => { locked = !!on }
  d.el = el
  d.open = (host) => { (host || dialogHost || document.body).appendChild(el); el.showModal() }
  d.close = () => { if (el.open) el.close() }
  return d
}

// Asks a yes or no question in a dialog. Resolves true or false.
export function ask(host, title, text, yesLabel) {
  return new Promise((resolve) => {
    const d = dialog(title)
    let answer = false
    add(d.body, 
      h('p', null, text),
      h('div', { class: 'dlg-actions' },
        button(t('common.cancel'), () => d.close()),
        button(yesLabel || t('common.ok'), () => { answer = true; d.close() }, { variant: 'primary' })))
    d.onClosed = () => resolve(answer)
    d.open(host)
  })
}

export { debounce }
