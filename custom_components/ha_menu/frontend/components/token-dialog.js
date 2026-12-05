// "Make a watch token" (DESIGN.md 9.3, 11.8): runs ha_menu/token/create and
// shows the token once, with "Copy" and the steps for the Zepp app. The panel
// does not keep the token: it is gone when the dialog closes.

import { h, fill, add } from '../dom.js'
import { t } from '../i18n.js'
import * as F from '../fields.js'
import * as api from '../api.js'

export function openTokenDialog(store, onDone) {
  const d = F.dialog(t('token.title'))
  const out = h('div', { class: 'stack' })
  let made = false
  const makeBtn = F.button(t('token.make'), async () => {
    makeBtn.disabled = true
    fill(out, h('p', { class: 'muted' }, t('common.loading')))
    try {
      const res = await api.tokenCreate(store.hass, 'Watch')
      made = true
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
      makeBtn.remove()
    } catch (err) {
      makeBtn.disabled = false
      fill(out, h('p', { class: 'err-text' }, api.errorText(err)))
    }
  }, { variant: 'primary', plain: true })
  add(d.body, h('p', null, t('token.intro')), h('p', { class: 'muted small' }, t('token.replace')), out,
    h('div', { class: 'dlg-actions' }, F.button(t('common.close'), () => d.close(), { plain: true }), makeBtn))
  d.onClosed = () => { if (made && onDone) onDone() }
  d.open()
  return d
}
