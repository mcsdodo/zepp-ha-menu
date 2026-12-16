// The item editor of the Menu tab (DESIGN.md 11.4, middle column). Top: the
// icon, the name and the type control with 8 types. Blocks: Basics, State
// line, Tap, Safety, More. The fields are those of DESIGN.md 6.4. A type
// change keeps the fields that the new type allows and drops the rest, with
// an undo. The editor does not draw itself again for its own changes, so the
// focus and the HA elements keep their state while the user types.

import { h, clear, svgIcon, PATHS, fill, add, focusKey, restoreFocus, debounce } from '../dom.js'
import { t } from '../i18n.js'
import * as F from '../fields.js'
import * as M from '../model.js'
import * as api from '../api.js'
import { templateWithPreview } from './template-field.js'
import { pinControl } from './pin-control.js'
import { stateLine } from './row-text.js'

const STATE_SUGGEST = ['on', 'off', 'locked', 'unlocked', 'open', 'closed', 'opening', 'closing', 'unavailable', 'unknown', 'home', 'not_home', 'playing', 'paused', 'idle', 'disarmed', 'armed_home', 'armed_away', 'triggered']

class ItemEditor extends HTMLElement {
  setup(store) {
    this.store = store
    this.uiMode = {} // id -> 'state' or 'template'
    this.undo = null // {id, before, dropped}
    this.disposers = []
    store.on('select', () => this.rebuild())
    store.on('info', () => this.rebuild())
    store.on('draft', (d) => {
      if (d && d.source === 'editor') return
      // A load (Discard, Save, "Load again", a kept draft) or an import
      // ends the undo of a type change: its copy of the item is old now.
      if (d && (d.source === 'load' || d.source === 'import') && this.undo) {
        this.undo = null
        if (this.undoEl && this.item()) this.drawUndo()
      }
      // A change from another part (list, card tab, load): draw again only if
      // the item changed, so a list move does not reset the fields.
      const it = this.item()
      const key = it ? JSON.stringify(it) : ''
      if (key !== this.lastKey) this.rebuild()
      else this.refreshTileAndMove()
    })
    store.on('preview', () => { this.refreshLive(); this.refreshErrors() })
    store.on('errors', () => this.refreshErrors())
    this.rebuild()
    return this
  }

  item() {
    const s = this.store
    if (!s.draft || !s.selectedId) return null
    const f = M.find(s.draft, s.selectedId)
    return f ? f.item : null
  }

  // Changes fields of the selected item. patch: object (undefined removes).
  patch(p, redraw = []) {
    const id = this.store.selectedId
    this.store.update((m) => M.updateItem(m, id, p), 'editor')
    const key = JSON.stringify(this.item())
    // An edit after a type change ends its undo: the undo puts back the old
    // copy of the item and would drop this edit.
    if (this.undo && this.undo.id === id && key !== this.lastKey) {
      this.undo = null
      if (this.undoEl) clear(this.undoEl)
    }
    this.lastKey = key
    for (const b of redraw) this.drawBlock(b)
    this.refreshHead()
  }

  dispose() {
    for (const d of this.disposers) d()
    this.disposers = []
    for (const el of Object.values(this.blocks || {})) this.disposeBlock(el)
  }

  // A listener of a field. It stops when its block is drawn again, or at
  // the next rebuild.
  addDisposer(fn) {
    if (this._curBlock) this._curBlock._disposers.push(fn)
    else this.disposers.push(fn)
  }

  disposeBlock(el) {
    for (const d of el._disposers || []) d()
    el._disposers = []
  }

  rebuild() {
    // A type segment and Undo draw the whole editor again: keep the focus.
    const focus = focusKey(this)
    this.dispose()
    this.liveEl = null
    this.tileBox = null
    this.testOut = null
    const it = this.item()
    this.lastKey = it ? JSON.stringify(it) : ''
    if (!it) {
      fill(this, h('section', { class: 'card', 'aria-label': t('editor.aria') }, h('div', { class: 'empty' }, t('editor.none'))))
      return
    }
    this.blocks = {}
    this.headEl = h('div', { class: 'ed-head' })
    this.undoEl = h('div')
    this.errEl = h('div')
    const order = ['basics', 'state', 'tap', 'safety', 'more']
    for (const b of order) this.blocks[b] = h('div')
    this.footEl = h('div', { class: 'ed-foot' })
    fill(this, h('section', { class: 'card', 'aria-label': t('editor.aria') },
      this.headEl, this.undoEl, this.errEl, order.map((b) => this.blocks[b]), this.footEl))
    this.drawHead()
    this.drawUndo()
    this.refreshErrors()
    for (const b of order) this.drawBlock(b)
    this.drawFoot()
    // Undo removes its own button: the focus then goes to the checked type
    // segment (Enter on it does nothing), not to the first segment.
    restoreFocus(this, focus, this.headEl.querySelector('[aria-checked="true"]') || true)
  }

  drawBlock(name) {
    const el = this.blocks && this.blocks[name]
    if (!el) return
    const it = this.item()
    if (!it) return
    const focus = focusKey(el)
    this.disposeBlock(el)
    clear(el)
    const fn = { basics: this.basics, state: this.stateBlock, tap: this.tapBlock, safety: this.safetyBlock, more: this.moreBlock }[name]
    this._curBlock = el
    let content
    try {
      content = fn.call(this, it, el)
    } finally {
      this._curBlock = null
    }
    if (content) {
      el.className = name === 'basics' ? '' : 'block'
      add(el, content)
    } else {
      el.className = ''
    }
    restoreFocus(el, focus, true)
  }

  // ---- head ----

  drawHead() {
    const it = this.item()
    const rec = this.store.record(it.id)
    this.headIcon = h('span', { class: 'big-circle' }, F.iconView(rec && rec.icon ? rec.icon : '', 24))
    this.headName = h('h2', null, it.name || t('list.noName'))
    const seg = h('div', { class: 'seg ed-type', role: 'radiogroup', 'aria-label': t('editor.type') },
      M.TYPES.map((ty) => h('button', {
        type: 'button', role: 'radio', 'aria-checked': it.type === ty ? 'true' : 'false',
        onclick: () => this.changeType(ty),
      }, t('type.' + ty))))
    fill(this.headEl, this.headIcon, this.headName, seg)
  }

  refreshHead() {
    const it = this.item()
    if (!it || !this.headName) return
    this.headName.textContent = it.name || t('list.noName')
  }

  refreshLive() {
    const it = this.item()
    if (!it || !this.headIcon) return
    const rec = this.store.record(it.id)
    fill(this.headIcon, F.iconView(rec && rec.icon ? rec.icon : '', 24))
    if (this.liveEl) this.drawLive()
  }

  changeType(ty) {
    const it = this.item()
    if (!it || it.type === ty) return
    const before = M.clone(it)
    const tilesBefore = M.clone(this.store.draft.card.tiles || [])
    const r = M.changeType(it, ty)
    this.store.update((m) => M.updateItem(m, it.id, () => r.item), 'editor')
    // A group that becomes another type drops its children, and cleanTiles
    // drops their tiles. The undo puts these tiles back.
    this.undo = { id: it.id, before, dropped: r.dropped, tilesBefore, tilesAfter: M.clone(this.store.draft.card.tiles || []) }
    this.rebuild()
  }

  drawUndo() {
    const it = this.item()
    clear(this.undoEl)
    if (!this.undo || this.undo.id !== it.id) return
    const dropped = this.undo.dropped.filter((k) => k !== 'type')
    add(this.undoEl, h('div', { class: 'undo-bar' },
      h('span', null, dropped.length ? t('editor.typeChangedDropped', { fields: dropped.join(', ') }) : t('editor.typeChanged')),
      F.button(t('editor.undo'), () => {
        const u = this.undo
        this.undo = null
        this.store.update((m) => {
          const back = M.updateItem(m, u.id, () => u.before)
          // Only when the tiles did not change after the type change.
          if (JSON.stringify(back.card.tiles || []) === JSON.stringify(u.tilesAfter)) back.card.tiles = M.clone(u.tilesBefore)
          return M.cleanTiles(back)
        }, 'editor')
        this.rebuild()
      }, { variant: 'plain' })))
  }

  refreshErrors() {
    if (!this.errEl) return
    const it = this.item()
    clear(this.errEl)
    if (!it) return
    const errs = this.store.errorsOf(it.id).concat((this.store.previewInvalid || []).filter((e) => e.itemId === it.id))
    const seen = new Set()
    const list = errs.filter((e) => { const k = e.path + e.code; if (seen.has(k)) return false; seen.add(k); return true })
    if (!list.length) return
    add(this.errEl, h('div', { class: 'banner err', style: { margin: '0 0 12px' } },
      h('ul', { class: 'err-list' }, list.map((e) => h('li', null, e.message || e.code, ' ', h('span', { class: 'muted mono' }, '(' + e.path + ')'))))))
  }

  // ---- 1. Basics ----

  basics(it) {
    const limits = this.store.limits
    const maxName = limits.name || 32
    const name = F.textField({
      label: t('editor.name'), value: it.name, hass: this.store.hass, maxLength: maxName,
      helper: t('editor.nameCount', { n: (it.name || '').length, max: maxName }),
      onChange: (v) => {
        name.helper = t('editor.nameCount', { n: v.length, max: maxName })
        this.patch({ name: v })
      },
    })
    const icon = F.iconField({ label: t('editor.icon'), value: it.icon || '', onChange: (v) => this.patch({ icon: v || undefined }) })
    const parts = [name.el, icon.el]
    if (M.allows(it.type, 'entity')) {
      const domains = this.domainsFor(it.type)
      const ent = F.entityField({
        label: M.ENTITY_REQUIRED.indexOf(it.type) !== -1 ? t('editor.entity') : t('editor.entityOptional'),
        value: it.entity || '', hass: this.store.hass, domains, required: M.ENTITY_REQUIRED.indexOf(it.type) !== -1,
        onChange: (v) => {
          this.patch({ entity: v || undefined, mode: M.modeFor(this.store.info, this.item() || it, v) }, ['state', 'tap', 'safety'])
          entNote.textContent = this.entityNote(v)
        },
      })
      this.trackHass(ent)
      const entNote = h('span', { class: 'field-help' }, this.entityNote(it.entity))
      parts.push(h('div', { class: 'span2 field' }, ent.el, entNote))
    }
    if (it.type === 'group') {
      const title = F.textField({ label: t('editor.groupTitle'), value: it.title || '', hass: this.store.hass, maxLength: limits.group_title || 32, placeholder: it.name,
        onChange: (v) => this.patch({ title: v || undefined }) })
      parts.push(title.el)
    }
    this.trackHass(name)
    return h('div', { class: 'grid2' }, parts)
  }

  trackHass(field) {
    this.addDisposer(this.store.on('hass', (hs) => { field.hass = hs }))
  }

  // The entity domains that fit a type (DESIGN.md 6.6), from ha_menu/info.
  domainsFor(type) {
    const info = this.store.info || {}
    const keys = (o) => Object.keys(o || {})
    if (type === 'toggle') return keys(info.toggle_domains)
    if (type === 'level') return keys(info.level_domains)
    if (type === 'select') return keys(info.select_domains)
    if (type === 'cover') return keys(info.cover_domains)
    return null
  }

  entityNote(entity) {
    if (!entity) return ''
    const st = this.store.hass && this.store.hass.states && this.store.hass.states[entity]
    if (!st) return t('editor.entityMissing')
    const fn = (st.attributes || {}).friendly_name
    return (fn ? fn + ', ' : '') + t('editor.entityNow', { state: st.state })
  }

  // ---- 2. State line ----

  stateBlock(it) {
    if (!M.allows(it.type, 'state') && !M.allows(it.type, 'color')) return null
    const box = h('div', { class: 'stack' })
    const hasStates = M.allows(it.type, 'states')
    const mode = it.state ? 'template' : (this.uiMode[it.id] || 'state')
    const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('state.source') },
      ['state', 'template'].map((m) => h('button', {
        type: 'button', role: 'radio', 'aria-checked': mode === m ? 'true' : 'false',
        onclick: () => {
          if (mode === m) return
          this.uiMode[it.id] = m
          if (m === 'state') this.patch({ state: undefined }, ['state'])
          else {
            const start = it.entity ? "{{ states('" + it.entity + "') }}" : ''
            this.patch({ state: start || undefined }, ['state'])
          }
        },
      }, m === 'state' ? t('state.fromState') : t('state.template'))))
    add(box, h('div', { class: 'block-head' }, h('h3', null, t('state.title')), seg))

    if (mode === 'template') {
      add(box, templateWithPreview({
        store: this.store, label: t('state.templateLabel'), value: it.state || '', mode: 'text', maxLength: 64,
        onChange: (v) => this.patch({ state: v || undefined }),
      }))
      if (hasStates) add(box, h('div', { class: 'small muted' }, t('state.mapOnResult')))
    } else if (!hasStates) {
      add(box, h('div', { class: 'small muted' }, t('state.default.' + it.type)))
    }
    if (hasStates) add(box, this.statesTable(it))

    this.liveEl = h('div', { class: 'tpl-prev' })
    this.drawLive()
    add(box, this.liveEl)

    if (M.allows(it.type, 'color')) {
      add(box, templateWithPreview({
        store: this.store, label: t('state.color'), value: it.color || '', mode: 'color',
        emptyText: t('state.colorEmpty'), placeholder: "{{ 'bad' if is_state('lock.x', 'unlocked') else 'ok' }}",
        onChange: (v) => this.patch({ color: v || undefined }),
      }))
    }
    return box
  }

  drawLive() {
    const it = this.item()
    if (!it || !this.liveEl) return
    const rec = this.store.record(it.id)
    const records = (this.store.preview && this.store.preview.records) || {}
    const line = stateLine(it, rec, records)
    const errs = (this.store.preview && this.store.preview.errors && this.store.preview.errors[it.id]) || ''
    const parts = [h('span', null, t('state.live'))]
    if (!rec) parts.push(h('span', { class: 'muted' }, t('state.noPreview')))
    else if (rec.visible === false) parts.push(h('span', { class: 'pill c-muted' }, t('list.notShownNow')))
    else parts.push(h('span', { class: 'pill c-' + line.tone }, line.text || '""'))
    if (errs) parts.push(h('span', { class: 'err-text small' }, String(errs)))
    const ms = this.store.preview && this.store.preview.timings_ms && this.store.preview.timings_ms[it.id]
    if (typeof ms === 'number' && ms >= 50) parts.push(h('span', { class: 'muted small' }, t('state.renderMs', { n: Math.round(ms) })))
    fill(this.liveEl, ...parts)
  }

  // The states map (DESIGN.md 6.4 states): one row for each key, and a row
  // "any other" for "*".
  statesTable(it) {
    const rows = Object.entries(it.states || {}).map(([key, v]) => ({ key, text: v.text || '', color: v.color || '', mark: v.mark || '' }))
    const wrap = h('div', { class: 'smap' })
    const listId = 'stsug-' + it.id
    const sugg = new Set(STATE_SUGGEST)
    const st = it.entity && this.store.hass && this.store.hass.states && this.store.hass.states[it.entity]
    if (st) {
      // A select: the table matches the option, not the state (a preset of a thermostat).
      const list = it.type === 'select' ? M.selectList(this.store.info, it, st).options : [st.state].concat((st.attributes || {}).options || [])
      for (const o of list) sugg.add(String(o))
    }
    const dl = h('datalist', { id: listId }, Array.from(sugg).map((s) => h('option', { value: s })))
    const write = () => {
      const obj = {}
      for (const r of rows) {
        const k = r.key
        if (k === '') continue
        const v = {}
        if (r.text) v.text = r.text
        if (r.color) v.color = r.color
        if (r.mark) v.mark = r.mark
        obj[k] = v
      }
      this.patch({ states: Object.keys(obj).length ? obj : undefined })
    }
    const max = this.store.limits.states_keys || 12
    const draw = (focusRow = null) => {
      const focus = focusKey(wrap)
      const head = h('div', { class: 'smap-row' }, h('span', null, t('state.mapState')), h('span', null, t('state.mapText')),
        h('span', null, t('state.mapColor')), h('span', null, t('state.mapMark')), h('span'))
      const body = rows.map((r, i) => {
        const key = r.key === '*'
          ? h('span', { class: 'muted' }, t('state.anyOther'))
          : h('input', { type: 'text', class: 'mono', list: listId, value: r.key, 'aria-label': t('state.mapState'), oninput: (ev) => { r.key = ev.target.value.trim() === '*' ? '' : ev.target.value; write() } })
        const text = h('input', { type: 'text', value: r.text, maxlength: 32, placeholder: t('state.mapTextPh'), 'aria-label': t('state.mapText'), oninput: (ev) => { r.text = ev.target.value; write() } })
        const color = h('select', { 'aria-label': t('state.mapColor'), onchange: (ev) => { r.color = ev.target.value; write() } },
          h('option', { value: '' }, t('state.none')), M.COLORS.map((c) => h('option', { value: c }, t('color.' + c))))
        color.value = r.color
        const mark = h('select', { 'aria-label': t('state.mapMark'), onchange: (ev) => { r.mark = ev.target.value; write() } },
          h('option', { value: '' }, t('state.none')), M.MARKS.map((c) => h('option', { value: c }, t('mark.' + c))))
        mark.value = r.mark
        const del = h('button', { class: 'icon-btn', type: 'button', title: t('common.remove'), 'aria-label': t('common.remove'),
          onclick: () => { rows.splice(i, 1); write(); draw() } }, svgIcon(PATHS.close, 16))
        return h('div', { class: 'smap-row' }, key, text, color, mark, del)
      })
      const hasAny = rows.some((r) => r.key === '*')
      const foot = h('div', { class: 'row-wrap', style: { padding: '8px 10px' } },
        F.button(t('state.addState'), () => {
          const pos = rows.findIndex((r) => r.key === '*')
          const row = { key: '', text: '', color: '', mark: '' }
          if (pos === -1) rows.push(row)
          else rows.splice(pos, 0, row)
          draw(pos === -1 ? rows.length - 1 : pos)
        }, { variant: 'plain', disabled: rows.length >= max }),
        hasAny ? null : F.button(t('state.addAny'), () => { rows.push({ key: '*', text: '', color: 'muted', mark: '' }); write(); draw() }, { variant: 'plain', disabled: rows.length >= max }),
        rows.length ? null : h('span', { class: 'muted small' }, t('state.mapEmpty')))
      fill(wrap, head, ...body, foot, dl)
      // Add state: the focus goes to the state of the new row.
      const newRow = focusRow === null ? null : body[focusRow]
      const input = newRow && newRow.querySelector('input')
      if (input) input.focus({ preventScroll: true })
      else restoreFocus(wrap, focus, true)
    }
    draw()
    return wrap
  }

  // ---- 3. Tap ----

  tapBlock(it) {
    const info = this.store.info || {}
    const box = h('div', { class: 'stack' }, h('h3', null, t('tap.title')))
    const domain = it.entity ? it.entity.split('.')[0] : ''
    if (it.type === 'action') {
      const err = h('div', { class: 'field-error' })
      const f = F.actionField({ value: it.tap || { action: '' }, hass: this.store.hass, onChange: (v) => this.patch({ tap: v }), onError: (e) => { err.textContent = e } })
      this.trackHass(f)
      add(box, f.el, err, h('div', { class: 'small muted' }, t('tap.dataTemplates')))
    } else if (it.type === 'toggle') {
      const d = (info.toggle_domains || {})[domain]
      if (d) add(box, h('p', null, t('tap.toggleLine', { entity: it.entity, on: d.turn_on, off: d.turn_off })))
      else add(box, h('p', { class: it.entity ? 'warn-text' : 'muted' }, it.entity ? t('tap.toggleBadDomain', { domain }) : t('tap.needEntity')))
    } else if (it.type === 'cover') {
      const sel = new Set(it.buttons || M.BUTTONS)
      const row = h('div', { class: 'row-wrap' })
      for (const b of M.BUTTONS) {
        const sw = F.switchField({ label: t('cover.' + b), value: sel.has(b), plain: true, onChange: (v) => {
          if (v) sel.add(b); else sel.delete(b)
          const list = M.BUTTONS.filter((x) => sel.has(x))
          if (!list.length) { sel.add(b); sw.value = true; note.textContent = t('tap.coverOne'); return }
          note.textContent = ''
          this.patch({ buttons: list.length === 3 ? undefined : list })
        } })
        add(row, sw.el)
      }
      const note = h('span', { class: 'field-error' })
      add(box, h('p', { class: 'muted small' }, t('tap.coverLine')), row, note)
    } else if (it.type === 'level') {
      const d = (info.level_domains || {})[domain]
      const lv = it.level || {}
      const ph = (k) => (d ? (d[k] === null || d[k] === undefined ? t('tap.fromEntity') : String(d[k])) : '')
      const set = (k, v) => {
        const cur = Object.assign({}, (this.item() || {}).level || {})
        if (v === '' || v === undefined) delete cur[k]
        else cur[k] = v
        this.patch({ level: Object.keys(cur).length ? cur : undefined })
      }
      const grid = h('div', { class: 'grid2' },
        F.numberField({ label: t('tap.min'), value: lv.min, placeholder: ph('min'), step: 'any', hass: this.store.hass, onChange: (v) => set('min', v) }).el,
        F.numberField({ label: t('tap.max'), value: lv.max, placeholder: ph('max'), step: 'any', hass: this.store.hass, onChange: (v) => set('max', v) }).el,
        F.numberField({ label: t('tap.step'), value: lv.step, placeholder: ph('step'), step: 'any', hass: this.store.hass, onChange: (v) => set('step', v) }).el,
        F.textField({ label: t('tap.unit'), value: lv.unit || '', placeholder: ph('unit'), hass: this.store.hass, onChange: (v) => set('unit', v) }).el)
      add(box, h('p', { class: 'muted small' }, d ? t('tap.levelLine', { service: d.service }) : (it.entity ? t('tap.levelBadDomain', { domain }) : t('tap.needEntity'))), grid,
        h('p', { class: 'muted small' }, t('tap.levelDefaults')))
    } else if (it.type === 'select') {
      const st = it.entity && this.store.hass && this.store.hass.states && this.store.hass.states[it.entity]
      const list = M.selectList(info, it, st)
      const opts = list.options
      const max = this.store.limits.select_options || 20
      if (list.modes.length > 1) {
        // The default mode is not stored.
        add(box, F.selectField({ label: t('tap.mode'), value: list.mode, hass: this.store.hass,
          options: list.modes.map((m) => ({ value: m, label: t('mode.' + m) })),
          onChange: (v) => this.patch({ mode: v && v !== list.modes[0] ? v : undefined }, ['state', 'tap']) }).el)
      }
      if (list.modes.length) add(box, h('p', { class: 'muted small' }, t('tap.modeNoConfirm')))
      add(box, h('p', { class: 'muted small' }, t('tap.selectLine')),
        opts.length ? h('div', { class: 'row-wrap' }, opts.map((o) => h('span', { class: 'pill' + (list.value === o ? ' c-on' : '') }, o)))
          : h('p', { class: 'muted' }, it.entity ? t('tap.noOptions') : t('tap.needEntity')),
        opts.length > max ? h('p', { class: 'warn-text small' }, t('tap.manyOptions', { n: opts.length, max })) : null)
    } else if (it.type === 'app') {
      const apps = info.system_apps || ['music', 'find_phone', 'countdown', 'alarm', 'calendar', 'todo']
      const f = F.selectField({ label: t('tap.app'), value: (it.app && it.app.target) || apps[0], hass: this.store.hass,
        options: apps.map((a) => ({ value: a, label: t('app.' + a) })), onChange: (v) => this.patch({ app: { target: v || apps[0] } }) })
      add(box, f.el)
    } else if (it.type === 'info') {
      const sw = F.switchField({ label: t('tap.history'), value: !!it.history, onChange: (v) => this.patch({ history: v ? true : undefined }) })
      add(box, sw.el, h('p', { class: 'muted small' }, t('tap.historyNote')))
    } else if (it.type === 'group') {
      add(box, h('p', { class: 'muted' }, t('tap.group', { n: (it.items || []).length })))
    }
    if (['action', 'toggle', 'cover', 'level', 'select'].indexOf(it.type) !== -1) {
      this.testOut = h('div', { class: 'small' })
      add(box, h('div', { class: 'row-wrap' }, F.button(t('test.button'), () => this.testNow()), this.testOut))
    }
    return box
  }

  async testNow() {
    const it = this.item()
    if (!it) return
    const d = F.dialog(t('test.title', { name: it.name || '' }))
    const params = {}
    const inputs = []
    if (it.type === 'level') {
      const f = F.numberField({ label: t('test.value'), hass: this.store.hass, plain: true, onChange: (v) => { params.value = v } })
      inputs.push(f.el)
    } else if (it.type === 'select') {
      const st = it.entity && this.store.hass.states && this.store.hass.states[it.entity]
      const opts = M.selectList(this.store.info, it, st).options
      params.option = opts[0]
      inputs.push(F.selectField({ label: t('test.option'), value: opts[0], plain: true, options: opts.map((o) => ({ value: o, label: o })), onChange: (v) => { params.option = v } }).el)
    } else if (it.type === 'cover') {
      const btns = it.buttons || M.BUTTONS
      params.button = btns[0]
      inputs.push(F.selectField({ label: t('test.button2'), value: btns[0], plain: true, options: btns.map((b) => ({ value: b, label: t('cover.' + b) })), onChange: (v) => { params.button = v } }).el)
    }
    if (it.pin) {
      const pinF = F.textField({ label: t('test.pin'), plain: true, onChange: (v) => { params.pin = v } })
      // As in pin-control.js: the PIN or the alarm code does not show.
      pinF.input.type = 'password'
      pinF.input.inputMode = 'numeric'
      pinF.input.autocomplete = 'new-password'
      inputs.push(pinF.el)
    }
    const out = h('div', { class: 'small' })
    let runBtn
    const run = async () => {
      runBtn.disabled = true
      out.className = 'small'
      out.textContent = t('test.running')
      try {
        const res = await api.testCall(this.store.hass, M.clone(it), params)
        if (res && res.ok) {
          out.className = 'small ok-text'
          const rec = res.item || {}
          out.textContent = (res.pending ? t('test.pending') : t('test.done', { ms: res.duration_ms == null ? '?' : res.duration_ms })) +
            (rec.state || rec.raw ? ' ' + t('test.stateNow', { state: rec.state || rec.raw }) : '')
        } else {
          out.className = 'small err-text'
          out.textContent = t('test.failed', { code: (res && res.code) || '?', detail: (res && res.detail) || '' })
        }
      } catch (err) {
        out.className = 'small err-text'
        out.textContent = api.errorText(err)
      }
      runBtn.disabled = false
      if (this.testOut) this.testOut.textContent = out.textContent
    }
    runBtn = F.button(t('test.run'), run, { variant: 'primary', plain: true })
    add(d.body, h('p', null, t('test.text')), inputs, out,
      h('div', { class: 'dlg-actions' }, F.button(t('common.close'), () => d.close(), { plain: true }), runBtn))
    d.open()
  }

  // ---- 4. Safety ----

  safetyBlock(it) {
    if (!M.allows(it.type, 'confirm')) return null
    const box = h('div', { class: 'stack' }, h('h3', null, t('safety.title')))
    const mode = !it.confirm ? 'none' : (it.confirm.when !== undefined ? 'when' : 'always')
    const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('safety.title') },
      [['none', t('safety.none')], ['always', t('safety.always')], ['when', t('safety.when')]].map(([m, label]) => h('button', {
        type: 'button', role: 'radio', 'aria-checked': mode === m ? 'true' : 'false',
        onclick: () => {
          if (m === mode) return
          const cur = Object.assign({}, (this.item() || {}).confirm || {})
          if (m === 'none') this.patch({ confirm: undefined }, ['safety'])
          else if (m === 'always') { delete cur.when; this.patch({ confirm: cur }, ['safety']) } else {
            const ent = (this.item() || it).entity
            cur.when = ent ? "{{ is_state('" + ent + "', '" + (ent.startsWith('lock.') ? 'locked' : 'on') + "') }}" : ''
            this.patch({ confirm: cur }, ['safety'])
          }
        },
      }, label)))
    add(box, seg)
    if (mode !== 'none') {
      const maxText = this.store.limits.confirm_text || 40
      const text = F.textField({
        label: t('safety.text'), value: it.confirm.text || '', hass: this.store.hass, maxLength: maxText,
        placeholder: (it.name || '') + '?', helper: t('safety.textHelp', { name: (it.name || '') + '?' }),
        onChange: (v) => {
          const cur = Object.assign({}, (this.item() || {}).confirm || {})
          if (v) cur.text = v; else delete cur.text
          this.patch({ confirm: cur })
        },
      })
      this.trackHass(text)
      add(box, text.el)
      if (mode === 'when') {
        add(box, templateWithPreview({
          store: this.store, label: t('safety.whenLabel'), value: it.confirm.when || '', mode: 'bool',
          onChange: (v) => {
            const cur = Object.assign({}, (this.item() || {}).confirm || {})
            cur.when = v
            this.patch({ confirm: cur })
          },
        }), h('p', { class: 'muted small' }, t('safety.whenNote')))
      }
    }
    // PIN (DESIGN.md 6.5): a separate switch, so an item can have a confirm and a PIN.
    const pinSw = F.switchField({ label: t('safety.pin'), value: !!it.pin, onChange: (v) => this.patch({ pin: v ? { mode: 'check' } : undefined }, ['safety']) })
    add(box, pinSw.el)
    if (it.pin) {
      const codeOk = M.pinCodeAllowed(it)
      const modeSel = F.selectField({
        label: t('pin.mode'), value: it.pin.mode, hass: this.store.hass, plain: true,
        options: [{ value: 'check', label: t('pin.modeCheck') }].concat(codeOk ? [{ value: 'code', label: t('pin.modeCode') }] : []),
        onChange: (v) => this.patch({ pin: v === 'code' ? { mode: 'code', field: 'code' } : { mode: 'check' } }, ['safety']),
      })
      add(box, modeSel.el)
      if (!codeOk) add(box, h('p', { class: 'muted small' }, t('pin.codeOnly')))
      if (it.pin.mode === 'code') {
        // The warning code_not_checked (DESIGN.md 6.5, 11.4) under the mode select.
        const warnEl = h('p', { class: 'warn-text small hidden', role: 'status' })
        add(box, warnEl)
        if (it.type === 'toggle') add(box, h('p', { class: 'muted small' }, t('pin.codeRecommend')))
        this.watchCodeCheck(it.id, warnEl)
        const fieldName = F.textField({ label: t('pin.field'), value: it.pin.field || 'code', hass: this.store.hass, plain: true,
          onChange: (v) => this.patch({ pin: { mode: 'code', field: v || 'code' } }) })
        add(box, fieldName.el, h('p', { class: 'muted small' }, t('pin.codeNote')))
      } else {
        const pc = pinControl(this.store, it.id)
        this.addDisposer(pc.dispose)
        add(box, pc)
      }
    }
    return box
  }

  // The warning code_not_checked of the item, from ha_menu/menu/validate of
  // the draft (DESIGN.md 11.4). It runs when the block draws, and again 1 s
  // after each change of the draft, while the block shows mode code.
  watchCodeCheck(id, el) {
    let seq = 0
    const run = async () => {
      const n = ++seq
      let res = null
      try {
        res = await api.menuValidate(this.store.hass, this.store.draft)
      } catch (e) {
        return
      }
      if (n !== seq) return
      const draft = this.store.draft
      const hit = ((res && res.warnings) || []).some((w) => w.code === 'code_not_checked' && M.itemIdOfPath(draft, w.path) === id)
      const f = M.find(draft, id)
      const alarm = !!f && f.item.type === 'action' && String((f.item.tap || {}).action || '').startsWith('alarm_control_panel.')
      el.textContent = hit ? t(alarm ? 'pin.codeNotCheckedAlarm' : 'pin.codeNotChecked') : ''
      el.classList.toggle('hidden', !hit)
    }
    const soon = debounce(run, 1000)
    this.addDisposer(this.store.on('draft', () => soon()))
    this.addDisposer(() => { soon.cancel(); seq++ })
    run()
  }

  // ---- 5. More ----

  moreBlock(it) {
    const box = h('div', { class: 'stack' }, h('h3', null, t('more.title')))
    const visOn = !!it.visible
    const vis = F.switchField({ label: t('more.visible'), value: visOn, onChange: (v) => {
      const cur = this.item() || it
      this.patch({ visible: v ? "{{ is_state('" + (cur.entity || 'input_boolean.example') + "', 'on') }}" : undefined }, ['more'])
    } })
    add(box, vis.el)
    if (visOn) {
      add(box, templateWithPreview({ store: this.store, label: t('more.visibleLabel'), value: it.visible, mode: 'bool',
        onChange: (v) => this.patch({ visible: v || undefined }) }))
    }
    const hid = F.switchField({ label: t('more.hidden'), value: !!it.hidden, onChange: (v) => this.patch({ hidden: v ? true : undefined }, ['more']) })
    add(box, hid.el)
    if (it.hidden) add(box, h('p', { class: 'muted small' }, t('more.hiddenNote')))
    if (M.allows(it.type, 'exit')) {
      const ex = F.switchField({ label: t('more.exit'), value: !!it.exit, onChange: (v) => this.patch({ exit: v ? true : undefined }) })
      add(box, ex.el)
    }
    this.tileBox = h('div', { class: 'grid2' })
    add(box, this.tileBox)
    this.copyBtn = F.button(t('more.copy'), () => {
      const r = M.copyItem(this.store.draft, it.id)
      if (!r) return
      this.store.setDraft(r.menu, 'editor')
      this.store.select(r.id)
    })
    this.drawTileAndMove()
    const del = F.button(t('more.delete'), async () => {
      const cur = this.item() || it
      const yes = await F.ask(null, t('more.deleteTitle'), t('more.deleteText', { name: cur.name || '' }), t('more.delete'))
      if (!yes) return
      this.store.setDraft(M.removeItem(this.store.draft, it.id), 'editor-delete')
      this.store.select(null)
    }, { danger: true })
    add(box, h('div', { class: 'row-wrap' }, this.copyBtn, del))
    return box
  }

  drawTileAndMove() {
    const it = this.item()
    if (!it || !this.tileBox) return
    const menu = this.store.draft
    const slot = M.tileOf(menu, it.id)
    const hiddenPath = M.isHiddenPath(menu, it.id)
    const tile = F.selectField({
      label: t('more.tile'), value: slot === -1 ? '' : String(slot), plain: true,
      options: [{ value: '', label: t('more.tileNone') }, { value: '0', label: '1' }, { value: '1', label: '2' }, { value: '2', label: '3' }],
      onChange: (v) => {
        let m = this.store.draft
        const cur = M.tileOf(m, it.id)
        if (cur !== -1) m = M.setTile(m, cur, null)
        if (v !== '') {
          // The slot index counts the tiles that are there: a slot after the
          // end goes to the end (DESIGN.md 6.2, a list with no holes).
          m = M.setTile(m, Math.min(Number(v), m.card.tiles.length), it.id)
        }
        this.store.setDraft(m, 'editor')
        this.lastKey = JSON.stringify(this.item())
        this.drawTileAndMove()
      },
    })
    if (hiddenPath) tile.disabled = true
    const f = M.find(menu, it.id)
    const targets = M.moveTargets(menu, it.id, this.store.limits.list_levels || 3)
    const cur = f && f.parent ? f.parent.id : ''
    const max = this.store.limits.items_per_list || 40
    const full = M.roomIn(menu, cur || null, max) === 0
    this.copyBtn.disabled = full
    this.copyBtn.title = full ? t('add.full', { list: cur ? f.parent.name : t('more.home'), n: 0, max }) : ''
    const opts = [{ value: '', label: t('more.home') }].concat(targets.map((g) => ({ value: g.id, label: '  '.repeat(g.depth - 1) + g.name })))
    if (cur && !opts.find((o) => o.value === cur)) opts.push({ value: cur, label: f.parent.name })
    const move = F.selectField({
      label: t('more.list'), value: cur, plain: true, options: opts,
      onChange: (v) => {
        const r = M.moveItem(this.store.draft, it.id, v || null, null, this.store.limits.list_levels || 3)
        if (r.error) return
        this.store.setDraft(r.menu, 'editor')
        this.drawTileAndMove()
      },
    })
    const focus = focusKey(this.tileBox)
    fill(this.tileBox, tile.el, move.el, hiddenPath ? h('p', { class: 'muted small span2' }, t('more.tileHidden')) : null)
    restoreFocus(this.tileBox, focus)
  }

  refreshTileAndMove() {
    if (this.item()) this.drawTileAndMove()
  }

  drawFoot() {
    fill(this.footEl, h('span', { class: 'muted small' }, t('editor.foot')))
  }
}

if (!customElements.get('ha-menu-item-editor')) customElements.define('ha-menu-item-editor', ItemEditor)

export function itemEditor(store) {
  return document.createElement('ha-menu-item-editor').setup(store)
}
