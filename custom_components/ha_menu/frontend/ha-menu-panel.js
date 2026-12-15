// The HA Menu panel (DESIGN.md 11): the element ha-menu-panel, the tabs and
// the draft state. HA sets hass, narrow, panel and route. The panel talks only
// to the websocket commands of DESIGN.md 5 (api.js).

import { h, svgIcon, PATHS, downloadJson, fill, focusKey, restoreFocus } from './dom.js'
import { CSS } from './styles.js'
import { t, setLanguage } from './i18n.js'
import { loadHaElements, forcedSimple } from './load-ha-elements.js'
import * as F from './fields.js'
import * as M from './model.js'
import * as api from './api.js'
import { Store } from './store.js'
import { menuTab } from './tabs/menu-tab.js'
import { cardTab } from './tabs/card-tab.js'
import { watchesTab } from './tabs/watches-tab.js'
import { settingsTab } from './tabs/settings-tab.js'
import { openImportDialog, readJsonFile, pickFile } from './components/import-dialog.js'

const TABS = ['menu', 'card', 'watches', 'settings']
const PREVIEW_EVERY_MS = 10000

// A draft that was not saved when the panel element went away; a new
// element of the same page takes it back.
let keptDraft = null
const livePanels = new Set()

// One listener for the module, not one for each element: the browser asks
// before a reload or a tab close also when the panel is not on the page (HA
// shows another page) and a kept draft waits.
window.addEventListener('beforeunload', (ev) => {
  const dirty = !!keptDraft || Array.from(livePanels).some((p) => p.store.dirty)
  if (dirty) { ev.preventDefault(); ev.returnValue = '' }
})

class HaMenuPanel extends HTMLElement {
  constructor() {
    super()
    this.attachShadow({ mode: 'open' })
    this.store = new Store()
    this.tab = 'menu'
    this._started = false
  }

  set hass(hass) {
    const first = !this._hass
    this._hass = hass
    this.toggleAttribute('dark', !!(hass && hass.themes && hass.themes.darkMode))
    this.store.setHass(hass)
    if (first) this.start()
  }

  get hass() { return this._hass }

  set narrow(v) {
    this._narrow = !!v
    this.toggleAttribute('narrow', this._narrow)
  }

  get narrow() { return this._narrow }

  set panel(p) { this._panel = p }
  get panel() { return this._panel }
  set route(r) { this._route = r }
  get route() { return this._route }

  connectedCallback() {
    livePanels.add(this)
    if (this._started && this.store.saved) {
      // The same element is back: its store has the draft.
      keptDraft = null
      if (!this._timer) this.startTimer()
      if (!this._unsub) this.subscribe()
    }
  }

  disconnectedCallback() {
    livePanels.delete(this)
    this.stopTimer()
    this.unsubscribe()
    if (this.store.dirty) keptDraft = { rev: this.store.saved.rev, draft: this.store.draft }
    else if (this.store.saved) keptDraft = null
  }

  // ha_menu/subscribe while the panel is on the page (DESIGN.md 11.3).
  async subscribe() {
    const p = api.subscribe(this._hass, (ev) => this.store.onEvent(ev))
    this._unsub = p
    try {
      await p
    } catch (err) {
      // The page works without the events; a save conflict still shows.
      if (this._unsub === p) this._unsub = null
    }
  }

  unsubscribe() {
    const p = this._unsub
    this._unsub = null
    if (p) p.then((fn) => { if (typeof fn === 'function') fn() }).catch(() => {})
  }

  startTimer() {
    this.stopTimer()
    this._timer = setInterval(() => {
      if (document.hidden) return
      if (this.tab === 'menu' || this.tab === 'card') this.store.runPreview()
    }, PREVIEW_EVERY_MS)
  }

  stopTimer() {
    if (this._timer) clearInterval(this._timer)
    this._timer = null
  }

  async start() {
    if (this._started) return
    this._started = true
    const root = this.shadowRoot
    fill(root, h('style', null, CSS), h('div', { class: 'empty' }, '...'))
    await setLanguage(this._hass.language)
    await loadHaElements(this._hass)
    this.shell()
    try {
      await this.store.load()
    } catch (err) {
      this.showLoadError(err)
      return
    }
    this.showTab(this.tab)
    if (keptDraft && keptDraft.rev === this.store.saved.rev) {
      this.store.setDraft(keptDraft.draft, 'load')
      this.store.setMessage('info', t('msg.keptDraft'))
    } else if (keptDraft) {
      // Another window saved in the meantime: the kept draft is based on an
      // old menu. Say that it is gone.
      this.store.setMessage('info', t('msg.keptDraftDropped'))
    }
    keptDraft = null
    if (this.isConnected) {
      this.subscribe()
      this.startTimer()
    }
  }

  showLoadError(err) {
    const code = err && err.code
    const text = code === 'unknown_command' ? t('msg.notLoaded') : t('msg.loadFailed', { error: api.errorText(err) })
    fill(this.page, h('div', { class: 'banner err' }, text, F.button(t('msg.retry'), () => location.reload())))
  }

  shell() {
    const root = this.shadowRoot
    const s = this.store
    F.setDialogHost(root)
    this.tabEls = {}
    this.tabButtons = TABS.map((k) => h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': k === this.tab ? 'true' : 'false', onclick: () => this.showTab(k) }, t('tab.' + k)))
    this.actions = h('div', { class: 'top-actions' })
    const menuBtn = h('button', { class: 'menu-btn', type: 'button', 'aria-label': t('top.sidebar'),
      onclick: () => this.dispatchEvent(new CustomEvent('hass-toggle-menu', { bubbles: true, composed: true })) }, svgIcon(PATHS.menu, 24))
    this.top = h('header', { class: 'top' }, h('div', { class: 'top-row' }, menuBtn, h('h1', null, t('top.title')),
      h('div', { class: 'tabs', role: 'tablist', 'aria-label': t('top.sections') }, this.tabButtons), this.actions))
    this.banners = h('div')
    this.simpleNote = h('div', { class: 'simple-note' })
    this.page = h('div', { class: 'page' })
    fill(root, h('style', null, CSS), this.top, this.banners, this.simpleNote, this.page)
    s.on('draft', () => this.drawActions())
    s.on('saved', () => { this.drawActions(); this.drawBanners() })
    s.on('busy', () => this.drawActions())
    s.on('message', () => this.drawBanners())
    s.on('errors', () => this.drawBanners())
    s.on('preview', () => {
      this.drawSimpleNote()
      // Draw the banners again only when the draft errors change, so the
      // preview every 10 s does not take the focus from a banner button.
      const key = JSON.stringify([this.draftErrors(), s.repairErrors()])
      if (key !== this._draftErrorsKey) { this._draftErrorsKey = key; this.drawBanners() }
    })
    this.drawActions()
    this.drawSimpleNote()
    this.showTab(this.tab)
  }

  showTab(k) {
    const s = this.store
    if (!s.saved) {
      // Not loaded yet: remember the tab.
      this.tab = k
      return
    }
    const prev = this.tabEls[this.tab]
    if (prev && prev.deactivate) prev.deactivate()
    this.tab = k
    if (!this.tabEls[k]) {
      const make = { menu: menuTab, card: cardTab, watches: watchesTab, settings: settingsTab }[k]
      this.tabEls[k] = make(s)
      this.page.appendChild(this.tabEls[k])
    }
    for (const [name, el] of Object.entries(this.tabEls)) el.classList.toggle('hidden', name !== k)
    this.tabButtons.forEach((b, i) => b.setAttribute('aria-selected', TABS[i] === k ? 'true' : 'false'))
    const el = this.tabEls[k]
    if (el.activate) el.activate()
    if (k === 'menu' || k === 'card') s.runPreview()
    this.drawSimpleNote()
  }

  drawActions() {
    const s = this.store
    if (!this.actions) return
    // Draw again only when the set of buttons changes (a draft change on each
    // key). A save changes only the text of Save: the button stays, so the
    // keyboard focus stays on it. Save stays enabled; store.save() refuses a
    // second save while one runs.
    const key = s.dirty ? 'd' : s.canSave ? 's' : ''
    if (key === this._actionsKey && this.actions.childNodes.length) {
      if (this._saveBtn) this._saveBtn.textContent = s.busy ? t('top.saving') : t('top.save')
      return
    }
    this._actionsKey = key
    const parts = [
      F.button(t('top.import'), () => pickFile(this.shadowRoot, (f) => readJsonFile(f).then((data) => openImportDialog(s, data)).catch((e) => s.setMessage('error', e.message)))),
      F.button(t('top.export'), () => this.exportFile()),
    ]
    this._saveBtn = null
    if (s.dirty) {
      this._saveBtn = F.button(s.busy ? t('top.saving') : t('top.save'), () => this.saveDraft(), { variant: 'primary' })
      parts.unshift(
        h('span', { class: 'dirty-note' }, t('top.unsaved')),
        F.button(t('top.discard'), async () => {
          if (await F.ask(null, t('top.discardTitle'), t('top.discardText'), t('top.discard'))) s.discard()
        }),
        this._saveBtn)
    } else if (s.canSave) {
      this._saveBtn = F.button(s.busy ? t('top.saving') : t('top.save'), () => this.saveDraft(), { variant: 'primary' })
      parts.unshift(this._saveBtn)
    }
    const focus = focusKey(this.actions)
    fill(this.actions, ...parts)
    // After a save, Save and Discard go away: the focus goes to Import.
    restoreFocus(this.actions, focus, true)
  }

  // A stored menu that the page cannot open goes away with the save: ask first.
  async saveDraft() {
    const s = this.store
    if (s.saved && s.saved.failed && !s.repair && !(await F.ask(null, t('repair.replaceTitle'), t('repair.replaceText'), t('repair.replace')))) return
    s.save()
  }

  async exportFile() {
    const s = this.store
    if (s.dirty) this.store.setMessage('info', t('msg.exportSaved'))
    try {
      const res = await api.exportMenu(this._hass)
      downloadJson(res.file_name || 'ha-menu.json', res.data)
    } catch (err) {
      s.setMessage('error', api.errorText(err))
    }
  }

  drawBanners() {
    const s = this.store
    const out = []
    const m = s.message
    if (m && m.kind === 'conflict') {
      out.push(h('div', { class: 'banner warn', role: 'alert' }, h('span', null, t('msg.conflict')),
        F.button(t('msg.loadAgain'), async () => {
          if (s.dirty && !(await F.ask(null, t('msg.loadAgain'), t('msg.loseDraft'), t('msg.loadAgain')))) return
          s.setMessage(null)
          try {
            await s.reload()
          } catch (err) {
            s.setMessage('error', t('msg.loadFailed', { error: api.errorText(err) }))
          }
        }, { variant: 'primary' }),
        F.button(t('common.close'), () => s.setMessage(null), { variant: 'plain' })))
    } else if (m) {
      out.push(h('div', { class: 'banner ' + (m.kind === 'error' ? 'err' : 'ok'), role: m.kind === 'error' ? 'alert' : 'status' }, h('span', null, m.text || ''),
        F.button(t('common.close'), () => s.setMessage(null), { variant: 'plain' })))
    }
    if (s.saved && s.saved.failed) out.push(this.repairBanner())
    const lw = (s.saved && s.saved.load_warnings) || []
    if (lw.length) {
      out.push(h('div', { class: 'banner warn', role: 'status' }, h('div', null, h('strong', null, t('msg.loadWarnings')),
        h('ul', null, lw.map((e) => h('li', null, (e.message || e.code) + (e.path ? ' (' + e.path + ')' : '')))))))
    }
    if (s.saveErrors.length) {
      out.push(h('div', { class: 'banner err', role: 'alert' }, h('div', null, h('strong', null, t('msg.saveErrors', { n: s.saveErrors.length })),
        h('ul', { class: 'err-list' }, s.saveErrors.map((e) => h('li', null,
          e.itemId ? h('a', { href: '#', onclick: (ev) => { ev.preventDefault(); this.showTab('menu'); s.select(e.itemId) } }, e.message || e.code) : (e.message || e.code),
          ' ', h('span', { class: 'muted mono' }, '(' + e.path + ')')))))))
    }
    // The errors of an invalid draft that are not on an item (a chip, the
    // title, the card): the item editor shows the errors of its item.
    const de = this.draftErrors()
    if (de.length) {
      out.push(h('div', { class: 'banner err', role: 'alert' }, h('div', null, h('strong', null, t('msg.draftErrors')),
        h('ul', { class: 'err-list' }, de.map((e) => h('li', null, e.message || e.code, ' ', h('span', { class: 'muted mono' }, '(' + e.path + ')')))))))
    }
    if (s.saveWarnings.length) {
      out.push(h('div', { class: 'banner warn' }, h('div', null, h('strong', null, t('msg.saveWarnings')),
        h('ul', null, s.saveWarnings.map((e) => h('li', null, (e.message || e.code) + (e.path ? ' (' + e.path + ')' : ''))))),
      F.button(t('common.close'), () => { s.saveWarnings = []; this.drawBanners() }, { variant: 'plain' })))
    }
    fill(this.banners, ...out)
  }

  // The stored menu failed on load (DESIGN.md 6.1, 11.3): what to do, and the
  // errors that are left. A click on an error opens its item. An unknown field
  // (a menu of a newer version) has no control in the editor, so its error has
  // the button "Remove the field".
  repairBanner() {
    const s = this.store
    const errs = s.repair ? s.repairErrors() : s.saved.load_errors
    const text = !s.repair ? t('repair.cannotOpen') : errs.length ? t('repair.howTo') : t('repair.done')
    const line = (e) => h('li', null,
      e.itemId ? h('a', { href: '#', onclick: (ev) => { ev.preventDefault(); this.showTab('menu'); s.select(e.itemId) } }, e.message || e.code) : (e.message || e.code),
      ' ', e.path ? h('span', { class: 'muted mono' }, '(' + e.path + ')') : null,
      s.repair && M.canRemoveField(e)
        ? F.button(t('repair.removeField'), () => s.update((m) => M.removeField(m, e.path), 'repair'), { variant: 'plain' }) : null)
    return h('div', { class: 'banner ' + (errs.length ? 'err' : 'ok'), role: errs.length ? 'alert' : 'status' },
      h('div', null, h('strong', null, t('msg.loadErrors')), h('div', null, text),
        errs.length ? h('ul', { class: 'err-list' }, errs.map(line)) : null),
      s.repair ? null : F.button(t('top.export'), () => this.exportFile()))
  }

  // The preview errors of the draft (ha_menu/preview with ok false) that have
  // no item. A repair has its own list with all errors.
  draftErrors() {
    const s = this.store
    if (s.previewError !== 'invalid' || s.repair) return []
    const shown = new Set(s.saveErrors.map((e) => e.path + ' ' + e.code))
    return (s.previewInvalid || []).filter((e) => !e.itemId && !shown.has(e.path + ' ' + e.code))
  }

  drawSimpleNote() {
    if (!this.simpleNote) return
    this.simpleNote.textContent = forcedSimple() || F.fallbackUsed.value ? t('top.simple') : ''
  }
}

if (!customElements.get('ha-menu-panel')) customElements.define('ha-menu-panel', HaMenuPanel)
