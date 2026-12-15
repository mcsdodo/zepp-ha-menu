// The state of the panel: the saved menu, the draft, the selection, the
// preview of HA. The tabs and the parts listen to its events:
// 'hass', 'info', 'saved', 'draft' {source}, 'select', 'preview', 'pins',
// 'message', 'errors', 'tab'.

import * as api from './api.js'
import { clone, normalize, sameMenu, find, itemIdOfPath } from './model.js'
import { debounce } from './dom.js'

export class Store {
  constructor() {
    this.hass = null
    this.info = null
    this.saved = null // {menu, rev, saved_at, saved_by, load_errors, failed, stored}
    this.draft = null
    this.selectedId = null
    this.preview = null // the last ha_menu/preview answer
    this.previewError = ''
    this.saveErrors = [] // [{path, code, message, itemId}]
    this.saveWarnings = []
    this.pins = {} // ha_menu/pin/status items
    this.message = null // {kind: 'conflict'|'info'|'error', text}
    this.busy = false
    this.listeners = new Map()
    this.previewSoon = debounce(() => this.runPreview(), 1000)
    this._previewSeq = 0
    this._ownRevs = new Set()
  }

  on(ev, fn) {
    if (!this.listeners.has(ev)) this.listeners.set(ev, new Set())
    this.listeners.get(ev).add(fn)
    return () => this.listeners.get(ev).delete(fn)
  }

  emit(ev, detail) {
    for (const fn of Array.from(this.listeners.get(ev) || [])) {
      try { fn(detail) } catch (e) { console.error('ha-menu:', ev, e) }
    }
  }

  get limits() {
    return (this.info && this.info.limits) || {}
  }

  // The menu that the draft starts from: the saved menu, or the stored menu
  // that failed on load and that the user repairs (DESIGN.md 6.1, 11.3).
  get base() {
    return this.saved && (this.saved.stored || this.saved.menu)
  }

  get dirty() {
    return !!(this.saved && this.draft && !sameMenu(this.base, this.draft))
  }

  // True while the draft is the repair of a stored menu that failed.
  get repair() {
    return !!(this.saved && this.saved.stored)
  }

  // A repair can be saved with no change of the user: the errors can go away
  // without an edit, for example after the update of another integration.
  get canSave() {
    return this.dirty || this.repair
  }

  // The errors of the repair: those of the load, then those of the last preview.
  repairErrors() {
    if (!this.repair) return []
    const list = this.previewInvalid || this.saved.load_errors
    return list.map((e) => Object.assign({}, e, { itemId: itemIdOfPath(this.draft, e.path) }))
  }

  setHass(hass) {
    this.hass = hass
    this.emit('hass', hass)
  }

  setInfo(info) {
    this.info = info
    this.emit('info', info)
  }

  // A menu from menu/get (or after a save): it is the saved menu and the draft.
  setSaved(res, keepDraft = false) {
    this.saved = {
      menu: normalize(res.menu),
      rev: res.rev,
      saved_at: res.saved_at,
      saved_by: res.saved_by,
      load_errors: res.load_errors || [],
      load_warnings: res.load_warnings || [],
      failed: !!(res.load_errors && res.load_errors.length),
      stored: res.stored_menu ? normalize(res.stored_menu) : null,
    }
    if (!keepDraft || !this.draft) {
      this.draft = clone(this.base)
      this.previewInvalid = null // the errors of the draft before
    }
    if (this.selectedId && !find(this.draft, this.selectedId)) this.selectedId = null
    this.emit('saved', this.saved)
    this.emit('draft', { source: 'load' })
    this.previewSoon()
  }

  // source: who made the change; a part does not draw itself again for its
  // own change.
  setDraft(menu, source = '') {
    this.draft = menu
    this.emit('draft', { source })
    this.previewSoon()
  }

  update(fn, source = '') {
    this.setDraft(fn(this.draft), source)
  }

  select(id) {
    if (this.selectedId === id) return
    this.selectedId = id
    this.emit('select', id)
  }

  setMessage(kind, text, action) {
    this.message = kind ? { kind, text, action } : null
    this.emit('message', this.message)
  }

  async load() {
    const hass = this.hass
    const [info, menu] = await Promise.all([api.info(hass), api.menuGet(hass)])
    this.setInfo(info)
    this.setSaved(menu)
    this.loadPins()
  }

  async reload() {
    const menu = await api.menuGet(this.hass)
    this.saveErrors = []
    this.emit('errors')
    this.setSaved(menu)
    this.loadPins()
  }

  discard() {
    this.draft = clone(this.base)
    this.saveErrors = []
    this.emit('errors')
    if (this.selectedId && !find(this.draft, this.selectedId)) this.selectedId = null
    this.emit('draft', { source: 'load' })
    this.emit('select', this.selectedId)
    this.previewSoon()
  }

  async loadPins() {
    try {
      const res = await api.pinStatus(this.hass)
      this.pins = (res && res.items) || {}
    } catch (e) {
      this.pins = {}
    }
    this.emit('pins', this.pins)
  }

  // Saves the draft with base_rev (DESIGN.md 11.3). Returns true on success.
  async save() {
    if (!this.saved || this.busy) return false
    this.busy = true
    this.emit('busy', true)
    const menu = clone(this.draft)
    try {
      const res = await api.menuSave(this.hass, menu, this.saved.rev, this.saved.failed)
      if (res && res.ok) {
        this._ownRevs.add(res.rev)
        this.saveErrors = []
        this.saveWarnings = res.warnings || []
        this.emit('errors')
        // The editor stays open during the save. An edit made while the save
        // ran stays in the draft (it is then a new unsaved change).
        const editedMeanwhile = !sameMenu(this.draft, menu)
        this.setSaved({ menu, rev: res.rev, saved_at: Math.floor(Date.now() / 1000), saved_by: null }, editedMeanwhile)
        this.setMessage(null)
        this.loadPins()
        return true
      }
      this.saveErrors = ((res && res.errors) || []).map((e) => Object.assign({}, e, { itemId: itemIdOfPath(menu, e.path) }))
      // The warnings banner says "Saved, with warnings": nothing was saved.
      this.saveWarnings = []
      this.emit('errors')
      return false
    } catch (err) {
      if (err && err.code === 'conflict') this.setMessage('conflict')
      else this.setMessage('error', api.errorText(err))
      return false
    } finally {
      this.busy = false
      this.emit('busy', false)
    }
  }

  // An event of ha_menu/subscribe.
  onEvent(ev) {
    if (!ev) return
    if (ev.event === 'saved') {
      // rev is a hash of the content: a later save of the same content by
      // another window has the same rev, so an own rev counts only one time.
      if (this._ownRevs.has(ev.rev)) { this._ownRevs.delete(ev.rev); return }
      if (this.saved && ev.rev === this.saved.rev) return
      // Our own save can send the event before its answer: check again after it.
      if (this.busy) {
        const off = this.on('busy', (b) => {
          if (b) return
          off()
          this.onEvent(ev)
        })
        return
      }
      this.setMessage('conflict')
    } else if (ev.event === 'watch') {
      this.emit('watch', ev.key)
    }
  }

  async runPreview() {
    if (!this.hass || !this.draft) return
    const seq = ++this._previewSeq
    try {
      const res = await api.preview(this.hass, this.draft)
      if (seq !== this._previewSeq) return
      if (res && res.ok) {
        this.preview = res
        this.previewError = ''
        this.previewInvalid = []
        // The banner of a repair says "No errors are left": the errors of a
        // refused save before the correction go away too.
        if (this.repair && this.saveErrors.length) {
          this.saveErrors = []
          this.emit('errors')
        }
      } else {
        this.previewInvalid = ((res && res.errors) || []).map((e) => Object.assign({}, e, { itemId: itemIdOfPath(this.draft, e.path) }))
        this.previewError = 'invalid'
      }
    } catch (err) {
      if (seq !== this._previewSeq) return
      this.previewError = api.errorText(err)
    }
    this.emit('preview', this.preview)
  }

  record(id) {
    return (this.preview && this.preview.records && this.preview.records[id]) || null
  }

  errorsOf(id) {
    return this.saveErrors.filter((e) => e.itemId === id)
  }
}
