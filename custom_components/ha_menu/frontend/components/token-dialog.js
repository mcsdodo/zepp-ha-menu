// "Make a watch token" (DESIGN.md 9.3, 11.8): runs ha_menu/token/create and
// shows the token once, with "Copy" and the steps for the Zepp app. The panel
// does not keep the token: it is gone when the dialog closes. While the token
// shows, only the Close button closes the dialog (not Escape, not a click
// outside it): the old token is gone at create.

import { h, fill, add } from '../dom.js'
import { t } from '../i18n.js'
import * as F from '../fields.js'
import * as api from '../api.js'

export function openTokenDialog(store, onDone) {
  const d = F.dialog(t('token.title'))
  const out = h('div', { class: 'stack' })
  let closed = false
  // ha-dialog fires closed only after its close animation, and its open
  // stays true until then. Its inner wa-dialog fires wa-hide (composed) at
  // the start of the close (read in the frontend bundle of HA 2026.11.2).
  d.el.addEventListener('wa-hide', (ev) => { if (!ev.defaultPrevented) closed = true })
  const isClosed = () => closed || !d.el.isConnected || d.el.open === false
  const makeBtn = F.button(t('token.make'), async () => {
    makeBtn.disabled = true
    fill(out, h('p', { class: 'muted' }, t('common.loading')))
    let res
    try {
      res = await api.tokenCreate(store.hass, 'Watch')
    } catch (err) {
      makeBtn.disabled = false
      fill(out, h('p', { class: 'err-text' }, api.errorText(err)))
      if (isClosed()) store.setMessage('error', api.errorText(err))
      return
    }
    // The old token is gone now (DESIGN.md 9.3 step 3), so the new token
    // must show, also when the user closed the dialog during the request.
    if (onDone) onDone()
    if (isClosed()) {
      const again = F.dialog(t('token.title'))
      const box = h('div', { class: 'stack' })
      showToken(box, res)
      add(again.body, box, h('div', { class: 'dlg-actions' }, F.button(t('common.close'), () => again.close(), { plain: true })))
      again.lock(true)
      again.open()
      return
    }
    showToken(out, res)
    d.lock(true)
    makeBtn.remove()
  }, { variant: 'primary', plain: true })
  add(d.body, h('p', null, t('token.intro')), h('p', { class: 'muted small' }, t('token.replace')), out,
    h('div', { class: 'dlg-actions' }, F.button(t('common.close'), () => d.close(), { plain: true }), makeBtn))
  d.onClosed = () => { closed = true }
  d.open()
  return d
}

// The token, "Copy" and the steps for the Zepp app, into the element out.
function showToken(out, res) {
  const box = h('div', { class: 'token-box', tabindex: '0' }, res.token)
  const copied = h('span', { class: 'small ok-text' })
  const copy = F.button(t('token.copy'), async () => {
    try {
      await navigator.clipboard.writeText(res.token)
      copied.textContent = t('token.copied')
    } catch (e) {
      // No clipboard (for example plain http): select the text instead.
      const sel = box.getRootNode().getSelection ? box.getRootNode().getSelection() : window.getSelection()
      const range = document.createRange()
      range.selectNodeContents(box)
      sel.removeAllRanges()
      sel.addRange(range)
      copied.textContent = t('token.selectCopy')
    }
  }, { variant: 'primary', plain: true })
  fill(out,
    h('p', null, res.created_user ? t('token.createdUser', { name: res.user_name }) : t('token.sameUser', { name: res.user_name })),
    box,
    h('div', { class: 'row-wrap' }, copy, copied),
    h('p', { class: 'warn-text' }, t('token.once')),
    h('p', null, t('token.steps')))
}
