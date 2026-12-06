// A template field with its live preview (DESIGN.md 11.2, 11.4): the core
// render_template subscription gives the result while the field shows; it is
// closed when the text changes or the field goes away. ha_menu/check_template
// adds the slow-template warning (DESIGN.md 7.5).
//
// Preview modes: text (the result), color (one of the 4 colors), bool (the
// truth rule of DESIGN.md 7.2 step 2), icon (an icon of the watch font).

import { h, debounce, fill, clear, add } from '../dom.js'
import { templateField, iconView, loadIcons } from '../fields.js'
import * as api from '../api.js'
import { t } from '../i18n.js'
import { COLORS, truthy, isTemplate } from '../model.js'

class TemplateFieldEl extends HTMLElement {
  constructor() {
    super()
    this.opts = {}
    this._unsub = null
    this._seq = 0
    this._renderSoon = debounce(() => this.renderPreview(), 400)
    this._checkSoon = debounce(() => this.check(), 1200)
  }

  // opts: {store, label, value, mode, emptyText, placeholder, onChange, rows, maxLength}
  setup(opts) {
    this.opts = opts
    this.store = opts.store
    this.field = templateField({
      label: opts.label,
      value: opts.value || '',
      hass: this.store.hass,
      placeholder: opts.placeholder,
      rows: opts.rows,
      onChange: (v) => {
        this._value = v
        if (opts.onChange) opts.onChange(v)
        this._renderSoon()
        this._checkSoon()
      },
    })
    this._value = opts.value || ''
    this.prev = h('span', { class: 'tpl-out' })
    this.slow = h('span', { class: 'warn-text small' })
    fill(this, this.field.el, h('div', { class: 'tpl-prev' }, h('span', null, t('tpl.now')), this.prev, this.slow))
    return this
  }

  get value() { return this._value }
  set value(v) {
    if (v === this._value) return
    this._value = v || ''
    this.field.value = this._value
    this._renderSoon()
  }

  connectedCallback() {
    if (!this.field) return
    if (!this._offHass) this._offHass = this.store.on('hass', (hs) => { this.field.hass = hs })
    this.field.hass = this.store.hass
    this._renderSoon()
  }

  disconnectedCallback() {
    this.stop()
    this._renderSoon.cancel()
    this._checkSoon.cancel()
    if (this._offHass) { this._offHass(); this._offHass = null }
  }

  stop() {
    const u = this._unsub
    this._unsub = null
    if (u) u.then((fn) => { if (typeof fn === 'function') fn() }).catch(() => {})
  }

  renderPreview() {
    this.stop()
    const seq = ++this._seq
    const text = this._value || ''
    if (!text.trim()) {
      this.show({ empty: true })
      return
    }
    if (!isTemplate(text)) {
      this.show({ result: text })
      return
    }
    if (!this.store.hass || !this.store.hass.connection) return
    this.show({ wait: true })
    const p = api.renderTemplate(this.store.hass, text, (r) => {
      if (seq !== this._seq) return
      this.show(r)
      // The core subscription parses the result ("2.0" gives 2, a list gives
      // "a,b"). The integration renders the text as it is (parse_result
      // False), and ha_menu/check_template does the same: show its text.
      if (r.error === undefined && typeof r.result !== 'string') this.showRaw(seq, text)
    })
    this._unsub = p
    p.catch((err) => { if (seq === this._seq) this.show({ error: api.errorText(err) }) })
  }

  async showRaw(seq, text) {
    try {
      const c = await api.checkTemplate(this.store.hass, text)
      if (seq !== this._seq || !c || c.error || c.slow || c.result == null) return
      this.show({ result: c.result })
    } catch (e) {
      // Keep the result of the subscription.
    }
  }

  async check() {
    const text = this._value || ''
    this.slow.textContent = ''
    if (!isTemplate(text) || !this.store.hass) return
    try {
      const r = await api.checkTemplate(this.store.hass, text)
      if (text !== this._value) return
      this.slow.textContent = r && r.slow ? t('tpl.slow') : ''
    } catch (e) {
      // ha_menu/check_template is a help only; the subscription shows errors.
    }
  }

  show(r) {
    const out = this.prev
    clear(out)
    const mode = this.opts.mode || 'text'
    if (r.wait) { add(out, h('span', { class: 'muted' }, '...')); return }
    if (r.empty) { add(out, h('span', { class: 'muted' }, this.opts.emptyText || t('tpl.empty'))); return }
    if (r.error !== undefined) {
      add(out, h('span', { class: 'pill c-err' }, t('tpl.error', { error: r.error })))
      return
    }
    const res = r.result == null ? '' : String(r.result)
    if (mode === 'bool') {
      const yes = truthy(res)
      add(out, h('span', { class: 'pill ' + (yes ? 'c-on' : 'c-muted') }, yes ? t('tpl.true') : t('tpl.false')),
        h('span', { class: 'muted' }, '(' + (res === '' ? '""' : res) + ')'))
    } else if (mode === 'color') {
      const c = res.trim()
      if (COLORS.indexOf(c) !== -1) add(out, h('span', { class: 'pill c-' + c }, h('span', { class: 'swatch', style: { background: 'currentColor' } }), t('color.' + c)))
      else add(out, h('span', { class: 'pill c-muted' }, t('tpl.colorIgnored', { result: res })))
    } else if (mode === 'icon') {
      const v = res.trim()
      const name = v.startsWith('mdi:') ? v.slice(4) : ''
      add(out, h('span', { class: 'pill' }, iconView(name, 18), v || '""'))
      loadIcons().then((list) => {
        if (list.length && (!name || list.indexOf(name) === -1)) add(out, h('span', { class: 'warn-text' }, t('editor.iconNotInFont')))
      })
    } else {
      const max = this.opts.maxLength || 64
      const cut = res.length > max ? res.slice(0, max) : res
      add(out, h('span', { class: 'pill' }, cut === '' ? '""' : cut))
      if (res.length > max) add(out, h('span', { class: 'muted' }, t('tpl.cut', { n: max })))
    }
  }
}

if (!customElements.get('ha-menu-template-field')) customElements.define('ha-menu-template-field', TemplateFieldEl)

export function templateWithPreview(opts) {
  const el = document.createElement('ha-menu-template-field')
  return el.setup(opts)
}
