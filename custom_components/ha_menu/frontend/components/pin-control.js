// The PIN of an item in mode "check" (DESIGN.md 6.5, 11.4 block 4): the
// state (set, not set, locked), "Set PIN", "Remove PIN" and "Unlock".
// ha_menu/pin/set needs the item with pin.mode "check" in the saved menu, so
// the control is off until the menu is saved.

import { h, fill, focusKey, restoreFocus } from '../dom.js'
import { t } from '../i18n.js'
import { button } from '../fields.js'
import * as api from '../api.js'
import * as M from '../model.js'

export function pinControl(store, itemId) {
  const box = h('div', { class: 'stack' })
  // The result text of the last action. It is kept outside draw(): the
  // 'pins' event after an action draws the control again.
  let note = { cls: 'small', text: '' }
  let msg = null
  const setNote = (cls, text) => {
    note = { cls, text }
    msg.className = cls
    msg.textContent = text
  }
  const draw = () => {
    const savedItem = store.saved && M.find(store.saved.menu, itemId)
    const inSaved = !!(savedItem && savedItem.item.pin && savedItem.item.pin.mode === 'check')
    const st = store.pins[itemId] || { set: false, locked_until: null }
    const now = Date.now() / 1000
    const locked = st.locked_until && st.locked_until > now
    const state = locked
      ? h('span', { class: 'pill c-bad' }, t('pin.locked', { n: Math.ceil((st.locked_until - now) / 60) }))
      : st.set ? h('span', { class: 'pill c-ok' }, t('pin.set')) : h('span', { class: 'pill c-on' }, t('pin.notSet'))
    msg = h('span', { class: note.cls }, note.text)
    const input = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'new-password', maxlength: 8, placeholder: t('pin.placeholder'), style: { maxWidth: '180px' } })
    const run = async (fn, okText) => {
      setNote('small', '...')
      try {
        await fn()
        input.value = ''
        setNote('small ok-text', okText)
        await store.loadPins()
      } catch (err) {
        setNote('small err-text', api.errorText(err))
      }
    }
    const setBtn = button(t('pin.setBtn'), () => {
      const v = input.value.trim()
      if (!/^[0-9]{4,8}$/.test(v)) { setNote('small err-text', t('pin.bad')); return }
      run(() => api.pinSet(store.hass, itemId, v), t('pin.saved'))
    }, { disabled: !inSaved })
    const rows = [h('div', { class: 'row-wrap' }, h('span', { class: 'muted small' }, t('pin.state')), state)]
    if (!inSaved) rows.push(h('div', { class: 'small warn-text' }, t('pin.saveFirst')))
    else if (!st.set) rows.push(h('div', { class: 'small warn-text' }, t('pin.notSetWarn')))
    rows.push(h('div', { class: 'row-wrap' }, input, setBtn,
      st.set ? button(t('pin.remove'), () => run(() => api.pinSet(store.hass, itemId, null), t('pin.removed')), { disabled: !inSaved }) : null,
      locked ? button(t('pin.unlock'), () => run(() => api.pinUnlock(store.hass, itemId), t('pin.unlocked'))) : null))
    input.disabled = !inSaved
    rows.push(msg)
    // Set PIN, Remove PIN and Unlock draw the control again: keep the focus.
    const focus = focusKey(box)
    fill(box, ...rows)
    restoreFocus(box, focus, true)
  }
  draw()
  const offs = [store.on('pins', draw), store.on('saved', draw)]
  // The owner calls box.dispose() when the control goes away.
  box.dispose = () => offs.forEach((f) => f())
  return box
}
