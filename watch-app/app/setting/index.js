import { SETTINGS_KEYS, SETTINGS_DEFAULTS, readSettings, tokenPlaceholder, tokenFromInput } from '../shared/settings.js'
import { testView, newTestId } from '../shared/settings-test.js'

// Settings App (Zepp App on the phone). It writes plain strings with
// settingsStorage.setItem. The Side Service reads them with readSettings().
// The page builds again on each settingsStorage change (register.md), so the
// test result shows when the Side Service writes it.

const RESULT_COLORS = { ok: '#3ddc84', error: '#ff5a52', running: '#9aa0a6', none: '#9aa0a6' }

// The token field: the value is always '', the placeholder shows the hidden
// token (shared/settings.js). An empty text keeps the stored token.
function tokenField(storage, current, label) {
  return TextInput({
    label: label,
    placeholder: tokenPlaceholder(current.token, 'long-lived token administrátora'),
    value: '',
    onChange: (value) => {
      const token = tokenFromInput(value)
      if (token !== null) storage.setItem(SETTINGS_KEYS.token, token)
    }
  })
}

function field(storage, current, name, label, placeholder) {
  return TextInput({
    label: label,
    placeholder: placeholder,
    value: current[name],
    onChange: (value) => {
      storage.setItem(SETTINGS_KEYS[name], String(value).trim())
    }
  })
}

AppSettingsPage({
  build(props) {
    const storage = props.settingsStorage
    const current = readSettings((key) => storage.getItem(key))
    const result = testView((key) => storage.getItem(key))

    return View({ style: { padding: '12px 20px' } }, [
      // The field labels of screens.json "settings".
      Section({ title: 'Home Assistant' }, [
        field(storage, current, 'haUrl', 'HA adresa', SETTINGS_DEFAULTS.haUrl),
        field(storage, current, 'haUrl2', 'Druhá adresa', '(prázdne)'),
        tokenField(storage, current, 'Token'),
        field(storage, current, 'menuPath', 'Menu', SETTINGS_DEFAULTS.menuPath)
      ]),
      // Test: the Side Service gets the menu and runs the state template once
      // (shared/settings-test.js).
      Section({}, [
        Button({
          label: 'Test',
          color: 'primary',
          onClick: () => {
            storage.setItem(SETTINGS_KEYS.testRequest, newTestId(Date.now(), Math.random()))
          }
        }),
        Text({ style: { color: RESULT_COLORS[result.state], marginTop: '8px' } }, [result.text])
      ])
    ])
  }
})
