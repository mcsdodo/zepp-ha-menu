import { gettext } from 'i18n'

import {
  SETTINGS_KEYS,
  ADDRESS_PLACEHOLDER,
  readSettings,
  addressWrites,
  addressNotUsed,
  tokenLooksValid,
  tokenPlaceholder,
  tokenFromInput,
  newButtonId
} from '../shared/settings.js'
import { testView } from '../shared/settings-test.js'
import { makeT } from '../shared/i18n.js'

// Settings App (Zepp App on the phone; SPEC.md, "Settings (phone)";
// DESIGN.md 8.3). It writes plain strings with
// settingsStorage.setItem. The Side Service reads them at each request.
// The page builds again on each settingsStorage change (register.md), so the
// test result and the support text show when the Side Service writes them.
// The texts follow the language of the phone: setting/i18n/<lang>.po.

const t = makeT(gettext)

const COLORS = { ok: '#3ddc84', error: '#ff5a52', running: '#9aa0a6', none: '#9aa0a6', hint: '#9aa0a6' }

function note(text, color) {
  return Text({ paragraph: true, style: { color: color, fontSize: '12px', marginTop: '4px' } }, [text])
}

// An address field. A new non-empty address turns the demo off (critique I2).
// An address that is not valid gets a red line under the field.
function addressField(storage, current, name, label, placeholder) {
  const parts = [
    TextInput({
      label: label,
      placeholder: placeholder,
      value: current[name],
      onChange: (value) => {
        for (const [key, v] of addressWrites(name, current[name], value)) storage.setItem(key, v)
      }
    })
  ]
  if (addressNotUsed(current[name])) parts.push(note(t('addressNotUsed'), COLORS.error))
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
      onChange: (value) => {
        const token = tokenFromInput(value)
        if (token !== null) storage.setItem(SETTINGS_KEYS.token, token)
      }
    })
  ]
  if (current.token && !tokenLooksValid(current.token)) parts.push(note(t('tokenBadChars'), COLORS.error))
  return View({}, parts)
}

function toggle(storage, current, name, label) {
  return Toggle({
    label: label,
    value: !!current[name],
    onChange: (value) => storage.setItem(SETTINGS_KEYS[name], value ? '1' : '0')
  })
}

AppSettingsPage({
  build(props) {
    const storage = props.settingsStorage
    const current = readSettings((key) => storage.getItem(key))
    const result = testView((key) => storage.getItem(key), t)
    const support = storage.getItem(SETTINGS_KEYS.supportText) || ''

    return View({ style: { padding: '12px 20px' } }, [
      Section({ title: t('sectionHa') }, [
        addressField(storage, current, 'haUrl', t('haAddress'), ADDRESS_PLACEHOLDER),
        addressField(storage, current, 'haUrl2', t('secondAddress'), t('secondAddressHint')),
        tokenField(storage, current)
      ]),
      // Test: GET /info on each address, then GET /menu (shared/settings-test.js).
      Section({}, [
        Button({
          label: t('test'),
          color: 'primary',
          onClick: () => storage.setItem(SETTINGS_KEYS.testRequest, newButtonId(Date.now(), Math.random()))
        }),
        View(
          { style: { marginTop: '8px' } },
          result.lines.map((line) => Text({ paragraph: true, style: { color: COLORS[result.state] } }, [line]))
        )
      ]),
      Section({ title: t('sectionOptions') }, [
        toggle(storage, current, 'demo', t('demoMode')),
        toggle(storage, current, 'haptics', t('haptics')),
        toggle(storage, current, 'screenOn', t('screenOn')),
        Button({
          label: t('resetCache'),
          onClick: () => storage.setItem(SETTINGS_KEYS.resetCache, newButtonId(Date.now(), Math.random()))
        }),
        note(t('resetCacheHint'), COLORS.hint)
      ]),
      // Support text (E12): written by the Side Service. No clipboard API is
      // documented, so the user selects and copies it by hand (critique N12).
      Section({ title: t('sectionSupport') }, [
        TextInput({
          label: t('supportText'),
          multiline: true,
          rows: 4,
          value: support,
          onChange: () => {
            // read only: the Side Service writes it
          }
        }),
        note(t('supportTextHint'), COLORS.hint)
      ])
    ])
  }
})
