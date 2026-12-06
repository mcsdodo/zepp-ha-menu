// The Watches tab (DESIGN.md 11.7, 12, board Watches.dc.html): a table from
// ha_menu/watches/list, a "Forget" button on each row, and "Download
// diagnostics" (ha_menu/diagnostics).

import { h, ageParts, downloadJson, debounce, fill } from '../dom.js'
import { t } from '../i18n.js'
import * as F from '../fields.js'
import * as api from '../api.js'

class WatchesTab extends HTMLElement {
  setup(store) {
    this.store = store
    this.body = h('div')
    this.msg = h('span', { class: 'small' })
    fill(this, h('section', { class: 'card stack', 'aria-label': t('tab.watches') },
      h('p', { class: 'muted' }, t('watches.intro')),
      this.body,
      h('div', { class: 'row-wrap' }, F.button(t('watches.diag'), () => this.diag()), h('span', { class: 'muted small' }, t('watches.diagNote')), this.msg)))
    this.reloadSoon = debounce(() => this.load(), 500)
    store.on('watch', () => { if (this.active) this.reloadSoon() })
    store.on('saved', () => { if (this.active) this.draw() })
    return this
  }

  activate() {
    this.active = true
    this.load()
  }

  deactivate() {
    this.active = false
  }

  async load() {
    const hass = this.store.hass
    try {
      const [w, users] = await Promise.all([api.watchesList(hass), api.usersList(hass).catch(() => ({ users: [] }))])
      this.watches = (w && w.watches) || []
      this.users = new Map(((users && users.users) || []).map((u) => [u.id, u.name]))
      this.error = ''
    } catch (err) {
      this.error = api.errorText(err)
    }
    this.draw()
  }

  draw() {
    if (this.error) { fill(this.body, h('p', { class: 'err-text' }, this.error)); return }
    if (!this.watches) { fill(this.body, h('p', { class: 'muted' }, t('common.loading'))); return }
    if (!this.watches.length) { fill(this.body, h('p', { class: 'empty' }, t('watches.none'))); return }
    const rev = this.store.saved && this.store.saved.rev
    const age = (s) => { const a = ageParts(s); return a ? t(a.key, { n: a.n }) : t('watches.never') }
    const rows = this.watches.map((w) => {
      const user = w.user_name || this.users.get(w.user_id) || t('watches.unknownUser')
      const cur = rev && w.rev_seen === rev
      const err = w.last_error && w.last_error.code
      return h('tr', null,
        h('td', null, user),
        h('td', null, w.model || t('watches.unknownModel')),
        h('td', { style: { whiteSpace: 'nowrap' } }, t('watches.app', { app: w.app || '?', api: w.api == null ? '?' : w.api })),
        h('td', { style: { whiteSpace: 'nowrap', color: w.rev_seen ? (cur ? 'var(--hm-ok-text)' : 'var(--hm-warn-text)') : 'var(--hm-muted)' } },
          w.rev_seen ? String(w.rev_seen).slice(0, 4) + ', ' + (cur ? t('watches.current') : t('watches.old')) : '-'),
        h('td', { style: { whiteSpace: 'nowrap' } }, age(w.last_call || w.last_seen)),
        h('td', { style: { color: err ? 'var(--hm-bad-text)' : 'var(--hm-muted)' } }, err ? err + (w.last_error.at ? ', ' + age(w.last_error.at) : '') : t('watches.noError')),
        h('td', null, F.button(t('watches.forget'), () => this.forget(w), { variant: 'plain' })))
    })
    fill(this.body, h('div', { class: 'table-wrap' }, h('table', null,
      h('thead', null, h('tr', null, ['user', 'watch', 'app', 'menu', 'last', 'error'].map((k) => h('th', null, t('watches.col.' + k))), h('th'))),
      h('tbody', null, rows))))
  }

  async forget(w) {
    const yes = await F.ask(null, t('watches.forgetTitle'), t('watches.forgetText'), t('watches.forget'))
    if (!yes) return
    try {
      await api.watchesForget(this.store.hass, w.key)
      this.load()
    } catch (err) {
      this.msg.className = 'small err-text'
      this.msg.textContent = api.errorText(err)
    }
  }

  async diag() {
    try {
      const data = await api.diagnostics(this.store.hass)
      downloadJson('ha-menu-diagnostics.json', data)
    } catch (err) {
      this.msg.className = 'small err-text'
      this.msg.textContent = api.errorText(err)
    }
  }
}

if (!customElements.get('ha-menu-watches-tab')) customElements.define('ha-menu-watches-tab', WatchesTab)

export function watchesTab(store) {
  return document.createElement('ha-menu-watches-tab').setup(store)
}
