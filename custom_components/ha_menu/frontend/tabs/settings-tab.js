// The Settings tab (DESIGN.md 11.8, board Settings.dc.html): phone access
// (the token button and the allowed users), the 3 call options, the PINs of
// the menu, the import, and the integration versions.

import { h, debounce, fill, clear } from '../dom.js'
import { t } from '../i18n.js'
import * as F from '../fields.js'
import * as M from '../model.js'
import * as api from '../api.js'
import { openTokenDialog } from '../components/token-dialog.js'
import { openImportDialog, readJsonFile, fetchJsonUrl, pickFile } from '../components/import-dialog.js'
import { pinControl } from '../components/pin-control.js'

// Documentation and issue links: the public repository is not decided yet
// (DESIGN.md 17, point 1); these are the manifest.json values.
const DOC_URL = 'https://github.com/OWNER/ha-menu'
const ISSUE_URL = 'https://github.com/OWNER/ha-menu/issues'

const OPTIONS = [
  { key: 'hold_s', min: 3, max: 60, step: 1, unit: 's' },
  { key: 'toggle_wait_s', min: 0, max: 5, step: 0.5, unit: 's' },
  { key: 'template_limit_s', min: 0.2, max: 3, step: 0.1, unit: 's' },
]

class SettingsTab extends HTMLElement {
  setup(store) {
    this.store = store
    this.access = h('section', { class: 'card stack' })
    this.calls = h('section', { class: 'card stack' })
    this.pins = h('section', { class: 'card stack' })
    this.importBox = h('section', { class: 'card stack' })
    this.about = h('section', { class: 'card stack' })
    fill(this, h('div', { class: 'stack', style: { maxWidth: '920px' } }, this.access, this.calls, this.pins, this.importBox, this.about))
    store.on('saved', () => { if (this.active) { this.drawPins(); this.drawAbout() } })
    store.on('info', () => { if (this.active) this.drawAbout() })
    this.drawImport()
    return this
  }

  activate() {
    this.active = true
    this.load()
    this.drawPins()
    this.drawAbout()
  }

  deactivate() {
    this.active = false
  }

  async load() {
    const hass = this.store.hass
    try {
      const [opts, users] = await Promise.all([api.optionsGet(hass), api.usersList(hass)])
      this.options = opts || {}
      this.users = (users && users.users) || []
      this.loadError = ''
    } catch (err) {
      this.loadError = api.errorText(err)
    }
    this.drawAccess()
    this.drawCalls()
  }

  // ---- phone access ----

  drawAccess() {
    const head = [h('h2', null, t('settings.access')), h('p', null, t('settings.accessText'))]
    if (this.loadError) { fill(this.access, ...head, h('p', { class: 'err-text' }, this.loadError)); return }
    const allowed = (this.options.allowed_users || []).slice()
    const byId = new Map(this.users.map((u) => [u.id, u]))
    const msg = h('span', { class: 'small' })
    const setAllowed = async (ids) => {
      msg.className = 'small'
      msg.textContent = '...'
      try {
        const res = await api.usersSetAllowed(this.store.hass, ids)
        this.options.allowed_users = (res && res.allowed_users) || ids
        await this.load()
      } catch (err) {
        msg.className = 'small err-text'
        msg.textContent = api.errorText(err)
      }
    }
    const userRows = allowed.map((id) => {
      const u = byId.get(id)
      return h('div', { class: 'row-wrap', style: { justifyContent: 'space-between', borderTop: '1px solid var(--hm-border)', padding: '6px 0' } },
        h('span', null, u ? u.name : id,
          u && u.is_admin ? h('span', { class: 'warn-text small', style: { marginLeft: '8px' } }, t('settings.adminWarn')) : null,
          u && !u.is_active ? h('span', { class: 'muted small', style: { marginLeft: '8px' } }, t('settings.inactive')) : null),
        F.button(t('common.remove'), () => setAllowed(allowed.filter((x) => x !== id)), { variant: 'plain' }))
    })
    const candidates = this.users.filter((u) => allowed.indexOf(u.id) === -1 && u.is_active !== false)
    let pick = ''
    const sel = F.selectField({ label: '', value: '', plain: true,
      options: [{ value: '', label: t('settings.chooseUser') }].concat(candidates.map((u) => ({ value: u.id, label: u.name + (u.is_admin ? ' (' + t('settings.admin') + ')' : '') }))),
      onChange: (v) => { pick = v } })
    if (sel.select) sel.select.setAttribute('aria-label', t('settings.chooseUser'))
    const add = F.button(t('settings.addUser'), () => { if (pick) setAllowed(allowed.concat([pick])) })
    fill(this.access, ...head,
      h('div', { class: 'row-wrap' }, F.button(t('settings.makeToken'), () => openTokenDialog(this.store, () => this.load()), { variant: 'primary' }),
        h('span', { class: 'muted small' }, t('settings.tokenOnce'))),
      h('h3', null, t('settings.users')),
      allowed.length ? h('div', null, userRows) : h('p', { class: 'warn-text' }, t('settings.noUsers')),
      candidates.length ? h('div', { class: 'row-wrap' }, h('div', { style: { minWidth: '220px' } }, sel.el), add) : null,
      msg,
      h('p', { class: 'muted small' }, t('settings.limitText')))
  }

  // ---- calls ----

  drawCalls() {
    if (this.loadError) { clear(this.calls); return }
    const msg = h('span', { class: 'small' })
    const pending = {}
    const send = debounce(async () => {
      const body = Object.assign({}, pending)
      for (const k of Object.keys(pending)) delete pending[k]
      msg.className = 'small'
      msg.textContent = '...'
      try {
        const res = await api.optionsSet(this.store.hass, body)
        Object.assign(this.options, (res && res.options) || body)
        msg.className = 'small ok-text'
        msg.textContent = t('settings.saved')
      } catch (err) {
        msg.className = 'small err-text'
        msg.textContent = api.errorText(err)
      }
    }, 800)
    const rows = OPTIONS.map((o) => {
      const f = F.numberField({ label: t('opt.' + o.key), value: this.options[o.key], min: o.min, max: o.max, step: o.step, unit: o.unit, hass: this.store.hass,
        onChange: (v) => {
          if (v === '' || isNaN(v) || v < o.min || v > o.max) { msg.className = 'small err-text'; msg.textContent = t('settings.range', { min: o.min, max: o.max }); return }
          pending[o.key] = v
          send()
        } })
      return h('div', null, f.el, h('p', { class: 'muted small' }, t('opt.' + o.key + '.help')))
    })
    fill(this.calls, h('h2', null, t('settings.calls')), h('div', { class: 'grid2' }, rows), msg)
  }

  // ---- PINs ----

  drawPins() {
    for (const d of this.pinDisposers || []) d()
    this.pinDisposers = []
    const menu = this.store.saved && this.store.saved.menu
    const items = []
    if (menu) M.walk(menu, (it) => { if (it.pin && it.pin.mode === 'check') items.push(it) })
    const rows = items.map((it) => {
      const pc = pinControl(this.store, it.id)
      this.pinDisposers.push(pc.dispose)
      return h('div', { style: { borderTop: '1px solid var(--hm-border)', paddingTop: '10px' } }, h('strong', null, it.name), pc)
    })
    fill(this.pins, h('h2', null, t('settings.pins')), h('p', { class: 'muted' }, t('settings.pinsText')),
      rows.length ? rows : h('p', { class: 'muted' }, t('settings.noPins')))
  }

  // ---- import ----

  drawImport() {
    const msg = h('p', { class: 'small err-text' })
    const run = async (getData) => {
      msg.textContent = ''
      try {
        const data = await getData()
        openImportDialog(this.store, data)
      } catch (err) {
        msg.textContent = err && err.message ? err.message : String(err)
      }
    }
    const url = h('input', { type: 'text', placeholder: 'https://.../ha-menu.json', spellcheck: 'false' })
    fill(this.importBox, h('h2', null, t('settings.import')), h('p', null, t('settings.importText')),
      h('div', { class: 'row-wrap' }, F.button(t('settings.chooseFile'), () => pickFile(this, (f) => run(() => readJsonFile(f))))),
      h('div', { class: 'row-wrap' }, h('div', { style: { flex: '1 1 280px' } }, url),
        F.button(t('settings.fromUrl'), () => { if (url.value.trim()) run(() => fetchJsonUrl(url.value.trim())) })),
      h('p', { class: 'muted small' }, t('settings.urlNote')),
      h('p', { class: 'muted small' }, t('settings.importDiff')), msg)
  }

  // ---- integration ----

  drawAbout() {
    const info = this.store.info || {}
    const saved = this.store.saved || {}
    const when = saved.saved_at ? new Date(saved.saved_at * 1000).toLocaleString(this.store.hass && this.store.hass.language) : '-'
    fill(this.about, h('h2', null, t('settings.integration')),
      h('div', { class: 'row-wrap', style: { gap: '8px 24px' } },
        h('span', null, t('settings.version'), ' ', h('strong', null, info.integration || '?')),
        h('span', null, t('settings.api', { api: info.api == null ? '?' : info.api, min: info.api_min == null ? '?' : info.api_min })),
        h('span', null, t('settings.menuRev', { rev: saved.rev ? String(saved.rev).slice(0, 4) : '-', when })),
        h('a', { href: DOC_URL, target: '_blank', rel: 'noreferrer' }, t('settings.docs')),
        h('a', { href: ISSUE_URL, target: '_blank', rel: 'noreferrer' }, t('settings.issue'))))
  }
}

if (!customElements.get('ha-menu-settings-tab')) customElements.define('ha-menu-settings-tab', SettingsTab)

export function settingsTab(store) {
  return document.createElement('ha-menu-settings-tab').setup(store)
}
