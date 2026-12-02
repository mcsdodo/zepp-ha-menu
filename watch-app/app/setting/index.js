import { SETTINGS_KEYS, SETTINGS_DEFAULTS, readSettings } from '../shared/settings.js'

// Settings App (Zepp App on the phone). It writes plain strings with
// settingsStorage.setItem. The Side Service reads them with readSettings().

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

    return View({ style: { padding: '12px 20px' } }, [
      Section({ title: 'Home Assistant' }, [
        field(storage, current, 'haUrl', 'Adresa HA', SETTINGS_DEFAULTS.haUrl),
        field(storage, current, 'haUrl2', 'Druhá adresa HA (mimo domu)', 'https://...'),
        field(storage, current, 'token', 'Token (long-lived, administrátor)', 'token'),
        field(storage, current, 'menuPath', 'Adresa menu', SETTINGS_DEFAULTS.menuPath)
      ])
      // Later milestone: the Test button. It shows "OK, N položiek" or the error.
    ])
  }
})
