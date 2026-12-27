import { gettext } from 'i18n'

import {
  SETTINGS_KEYS,
  ADDRESS_PLACEHOLDER,
  readSettings,
  addressWrites,
  addressNotUsed,
  tokenLooksValid,
  tokenPlaceholder,
  tokenWrites,
  removeTokenWrites,
  demoWrites,
  buttonTime,
  newButtonId
} from '../shared/settings.js'
import { testView, statusView } from '../shared/settings-test.js'
import { makeT } from '../shared/i18n.js'

// Settings App (Zepp App on the phone; SPEC.md, "Settings (phone)";
// DESIGN.md 8.3). It writes plain strings with
// settingsStorage.setItem. The Side Service reads them at each request.
// The page builds again on each settingsStorage change (register.md), so the
// test result and the support text show when the Side Service writes them.
// The texts follow the language of the phone: setting/i18n/<lang>.po.

const t = makeT(gettext)

const COLORS = { ok: '#3ddc84', error: '#ff5a52', demo: '#ff9933', running: '#9aa0a6', none: '#9aa0a6', hint: '#9aa0a6' }

function writeAll(storage, writes) {
  for (const [key, value] of writes) storage.setItem(key, value)
}

function note(text, color) {
  return Text({ paragraph: true, style: { color: color, fontSize: '12px', marginTop: '4px' } }, [text])
}

// An address field. A new non-empty address turns the demo off (critique I2).
// An address that is not valid gets a red line under the field.
function addressField(storage, current, name, label, placeholder, hint) {
  const parts = [
    TextInput({
      label: label,
      placeholder: placeholder,
      value: current[name],
      onChange: (value) => writeAll(storage, addressWrites(name, current[name], value))
    })
  ]
  if (addressNotUsed(current[name])) parts.push(note(t('addressNotUsed'), COLORS.error))
  if (hint) parts.push(note(hint, COLORS.hint))
  return View({}, parts)
}

// The token field: the value is always '', the placeholder shows the hidden
// token (shared/settings.js). An empty text keeps the stored token. A token
// that fails the character check gets a red line under the field.
function tokenField(storage, current) {
  const parts = [
    TextInput({
      label: t('token'),
      placeholder: tokenPlaceholder(current.token, t('tokenEmpty'), t('tokenHidden')),
      value: '',
      onChange: (value) => writeAll(storage, tokenWrites(current.token, value))
    })
  ]
  if (current.token && !tokenLooksValid(current.token)) parts.push(note(t('tokenBadChars'), COLORS.error))
  parts.push(note(t('tokenHint'), COLORS.hint))
  return View({}, parts)
}

function toggle(storage, current, name, label) {
  return Toggle({
    label: label,
    value: !!current[name],
    onChange: (value) => storage.setItem(SETTINGS_KEYS[name], value ? '1' : '0')
  })
}

// The status line at the top: the last Test, or what is missing.
function statusLine(status) {
  const color = COLORS[status.tone]
  return View({ style: { border: '1px solid ' + color, borderRadius: '12px', padding: '10px 14px', marginBottom: '12px' } }, [
    Text({ bold: true, paragraph: true, style: { color: color } }, [status.text])
  ])
}

// The lines under the Test button, each error with its fix.
function testResult(result) {
  const parts = []
  for (const line of result.lines) {
    parts.push(Text({ paragraph: true, style: { color: COLORS[line.tone] } }, [line.text]))
    if (line.fix) parts.push(note(line.fix, COLORS.hint))
  }
  if (result.state === 'running') parts.push(note(t('testRunningHint'), COLORS.hint))
  return View({ style: { marginTop: '8px' } }, parts)
}

// "Remove token", only when a token is set. The first tap asks.
function removeToken(storage, current) {
  if (!current.token) return []
  if (storage.getItem(SETTINGS_KEYS.tokenRemove) !== '1') {
    return [Button({ label: t('removeToken'), style: { color: COLORS.error }, onClick: () => storage.setItem(SETTINGS_KEYS.tokenRemove, '1') })]
  }
  return [
    Button({ label: t('removeTokenYes'), style: { color: COLORS.error }, onClick: () => writeAll(storage, removeTokenWrites()) }),
    Button({ label: t('cancel'), onClick: () => storage.setItem(SETTINGS_KEYS.tokenRemove, '') })
  ]
}

AppSettingsPage({
  build(props) {
    const storage = props.settingsStorage
    const getItem = (key) => storage.getItem(key)
    const current = readSettings(getItem)
    const support = storage.getItem(SETTINGS_KEYS.supportText) || ''
    const resetAt = buttonTime(current.reset, Date.now())

    return View({ style: { padding: '12px 20px' } }, [
      statusLine(statusView(getItem, current, t)),
      Section({ title: t('sectionHa') }, [
        addressField(storage, current, 'haUrl', t('haAddress'), ADDRESS_PLACEHOLDER, ''),
        tokenField(storage, current),
        addressField(storage, current, 'haUrl2', t('secondAddress'), '', t('secondAddressHint')),
        Toggle({
          label: t('demoMode'),
          value: current.demo,
          onChange: (value) => writeAll(storage, demoWrites(value))
        }),
        // Test: GET /info on each address, then GET /menu (shared/settings-test.js).
        Button({
          label: t('test'),
          color: 'primary',
          onClick: () => storage.setItem(SETTINGS_KEYS.testRequest, newButtonId(Date.now(), Math.random()))
        }),
        testResult(testView(getItem, t))
      ]),
      Section({ title: t('sectionOptions') }, [
        toggle(storage, current, 'haptics', t('haptics')),
        toggle(storage, current, 'screenOn', t('screenOn'))
      ]),
      Section({ title: t('sectionSupport') }, [].concat(
        Button({
          label: t('resetCache'),
          onClick: () => storage.setItem(SETTINGS_KEYS.resetCache, newButtonId(Date.now(), Math.random()))
        }),
        resetAt ? [note(t('resetCacheAt', { time: resetAt }), COLORS.hint)] : [],
        note(t('resetCacheHint'), COLORS.hint),
        // Support text (E12): written by the Side Service. No clipboard API is
        // documented, so the user selects and copies it by hand (critique N12).
        TextInput({
          label: t('supportText'),
          multiline: true,
          rows: 4,
          value: support,
          onChange: () => {
            // read only: the Side Service writes it
          }
        }),
        note(t('supportTextHint'), COLORS.hint),
        removeToken(storage, current)
      ))
    ])
  }
})
