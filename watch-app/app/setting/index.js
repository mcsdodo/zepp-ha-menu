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

// The look of the page (spec/screens.json "settings"). The components of the
// Zepp App have a light look of their own, with black texts, so each text
// gets its color here and the boxes are Views (platform.md, "The Settings
// App and settingsStorage").
const COLORS = {
  ok: '#3ddc84',
  error: '#ff5a52',
  demo: '#ff9933',
  running: '#9aa0a6',
  none: '#9aa0a6',
  hint: '#9aa0a6',
  accent: '#ff9933',
  page: '#0f1113',
  field: '#1b1e21',
  line: '#34383d',
  off: '#3a3d42',
  title: '#ffffff',
  text: '#e6e8ea'
}

const TINTS = {
  ok: 'rgba(61, 220, 132, 0.14)',
  error: 'rgba(255, 90, 82, 0.14)',
  demo: 'rgba(255, 153, 51, 0.14)',
  running: 'rgba(154, 160, 166, 0.14)',
  none: 'rgba(154, 160, 166, 0.14)'
}

function writeAll(storage, writes) {
  for (const [key, value] of writes) storage.setItem(key, value)
}

function line(text, color, size, more) {
  return Text({ paragraph: true, style: Object.assign({ color: color, fontSize: size, lineHeight: '1.4', margin: '0' }, more || {}) }, [text])
}

function note(text, color) {
  return line(text, color, '13px', { marginTop: '6px' })
}

function dot(color, size, top) {
  return View({ style: { width: size, height: size, borderRadius: '50%', background: color, flexShrink: '0', marginTop: top, marginRight: '10px' } }, [])
}

// A part of the page: a line, a heading, its children.
function part(title, children) {
  return View({ style: { borderTop: '1px solid ' + COLORS.line, marginTop: '24px', paddingTop: '16px' } }, [
    line(title, COLORS.title, '18px', { fontWeight: '700' })
  ].concat(children))
}

// A text field: the label, then a box with the value. The Zepp App shows the
// label and the value of a TextInput as 2 texts, and never its placeholder.
// So a field with a value has an empty label, and a field with no value
// shows shownEmpty as its label. The padding is on the texts, so the whole
// box takes the tap.
function field(label, shownEmpty, emptyColor, input) {
  const box = {
    display: 'block',
    margin: '0',
    padding: '12px 14px',
    fontSize: '16px',
    lineHeight: '1.4',
    overflowWrap: 'anywhere'
  }
  const props = Object.assign({}, input)
  if (props.value) {
    props.label = ''
    props.labelStyle = { display: 'none' }
    props.subStyle = Object.assign({}, box, { color: COLORS.text }, input.subStyle || {})
  } else {
    props.label = shownEmpty
    props.labelStyle = Object.assign({}, box, { color: emptyColor })
    props.subStyle = { display: 'none' }
  }
  return View({ style: { marginTop: '16px' } }, [
    line(label, COLORS.hint, '14px', { fontWeight: '600', marginBottom: '6px' }),
    View({ style: { background: COLORS.field, border: '1px solid ' + COLORS.line, borderRadius: '10px', overflow: 'hidden' } }, [
      TextInput(props)
    ])
  ])
}

// An address field. A new non-empty address turns the demo off (critique I2).
// An address that is not valid gets a red line under the field.
function addressField(storage, current, name, label, placeholder, hint) {
  const parts = [
    field(label, t('fieldEmpty'), COLORS.hint, {
      placeholder: placeholder,
      value: current[name],
      onChange: (value) => writeAll(storage, addressWrites(name, current[name], value))
    })
  ]
  if (addressNotUsed(current[name])) parts.push(note(t('addressNotUsed'), COLORS.error))
  if (hint) parts.push(note(hint, COLORS.hint))
  return View({}, parts)
}

// The token field: the value is always '', the box shows the hidden token
// (shared/settings.js). An empty text keeps the stored token. A token that
// fails the character check gets a red line under the field.
function tokenField(storage, current) {
  const shown = tokenPlaceholder(current.token, t('fieldEmpty'), t('tokenHidden'))
  const parts = [
    field(t('token'), shown, current.token ? COLORS.text : COLORS.hint, {
      placeholder: t('tokenEmpty'),
      value: '',
      onChange: (value) => writeAll(storage, tokenWrites(current.token, value))
    })
  ]
  if (current.token && !tokenLooksValid(current.token)) parts.push(note(t('tokenBadChars'), COLORS.error))
  parts.push(note(t('tokenHint'), COLORS.hint))
  return View({}, parts)
}

// An on/off row. The Toggle of the Zepp App has no style prop, so this is a
// View with a tap on the whole row.
function toggle(label, on, onChange) {
  return View(
    {
      style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: '48px', marginTop: '8px' },
      onClick: () => onChange(!on)
    },
    [
      line(label, COLORS.text, '16px', { marginRight: '12px' }),
      View(
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: on ? 'flex-end' : 'flex-start',
            width: '48px',
            height: '28px',
            padding: '4px',
            boxSizing: 'border-box',
            borderRadius: '14px',
            flexShrink: '0',
            background: on ? COLORS.accent : COLORS.off
          }
        },
        [View({ style: { width: '20px', height: '20px', borderRadius: '50%', background: COLORS.title } }, [])]
      )
    ]
  )
}

function option(storage, current, name, label) {
  return toggle(label, !!current[name], (value) => storage.setItem(SETTINGS_KEYS[name], value ? '1' : '0'))
}

// A button over the full width: filled with the accent, or with an outline.
function button(label, kind, onClick) {
  const color = kind === 'danger' ? COLORS.error : COLORS.text
  const look =
    kind === 'main'
      ? { background: COLORS.accent, color: '#000000', border: 'none', fontSize: '18px', fontWeight: '700' }
      : { background: 'transparent', color: color, border: '1px solid ' + (kind === 'danger' ? color : COLORS.line), fontSize: '16px', fontWeight: '600' }
  return Button({
    label: label,
    style: Object.assign(
      { display: 'block', width: '100%', minHeight: '48px', marginTop: '14px', borderRadius: '24px', boxShadow: 'none', textTransform: 'none' },
      look
    ),
    onClick: onClick
  })
}

// The status line at the top: the last Test, or what is missing.
function statusLine(status) {
  const color = COLORS[status.tone]
  return View(
    { style: { display: 'flex', alignItems: 'center', border: '1px solid ' + color, background: TINTS[status.tone], borderRadius: '12px', padding: '14px 16px' } },
    [dot(color, '12px', '0'), line(status.text, color, '17px', { fontWeight: '700' })]
  )
}

// The lines under the Test button, each error with its fix.
function testResult(result) {
  const parts = []
  for (const l of result.lines) {
    const texts = [line(l.text, COLORS[l.tone], '14px', { fontWeight: '600' })]
    if (l.fix) texts.push(line(l.fix, COLORS.text, '14px', { marginTop: '2px' }))
    parts.push(View({ style: { display: 'flex', alignItems: 'flex-start', marginTop: '8px' } }, [dot(COLORS[l.tone], '10px', '5px'), View({}, texts)]))
  }
  if (result.state === 'running') parts.push(note(t('testRunningHint'), COLORS.hint))
  return View({ style: { marginTop: '12px' } }, parts)
}

// "Remove token", only when a token is set. The first tap asks.
function removeToken(storage, current) {
  if (!current.token) return []
  if (storage.getItem(SETTINGS_KEYS.tokenRemove) !== '1') {
    return [button(t('removeToken'), 'danger', () => storage.setItem(SETTINGS_KEYS.tokenRemove, '1'))]
  }
  return [
    button(t('removeTokenYes'), 'danger', () => writeAll(storage, removeTokenWrites())),
    button(t('cancel'), 'plain', () => storage.setItem(SETTINGS_KEYS.tokenRemove, ''))
  ]
}

AppSettingsPage({
  build(props) {
    const storage = props.settingsStorage
    const getItem = (key) => storage.getItem(key)
    const current = readSettings(getItem)
    const support = storage.getItem(SETTINGS_KEYS.supportText) || ''
    const resetAt = buttonTime(current.reset, Date.now())
    const press = (key) => () => storage.setItem(key, newButtonId(Date.now(), Math.random()))

    return View({ style: { background: COLORS.page, minHeight: '100vh', boxSizing: 'border-box', padding: '16px 20px 40px' } }, [
      statusLine(statusView(getItem, current, t)),
      part(t('sectionHa'), [
        addressField(storage, current, 'haUrl', t('haAddress'), ADDRESS_PLACEHOLDER, ''),
        tokenField(storage, current),
        addressField(storage, current, 'haUrl2', t('secondAddress'), '', t('secondAddressHint')),
        toggle(t('demoMode'), current.demo, (value) => writeAll(storage, demoWrites(value))),
        // Test: GET /info on each address, then GET /menu (shared/settings-test.js).
        button(t('test'), 'main', press(SETTINGS_KEYS.testRequest)),
        testResult(testView(getItem, t))
      ]),
      part(t('sectionOptions'), [
        option(storage, current, 'haptics', t('haptics')),
        option(storage, current, 'screenOn', t('screenOn'))
      ]),
      part(t('sectionSupport'), [].concat(
        button(t('resetCache'), 'plain', press(SETTINGS_KEYS.resetCache)),
        resetAt ? [note(t('resetCacheAt', { time: resetAt }), COLORS.hint)] : [],
        note(t('resetCacheHint'), COLORS.hint),
        // Support text (E12): written by the Side Service. No clipboard API is
        // documented, so the user selects and copies it by hand (critique N12).
        field(t('supportText'), t('fieldEmpty'), COLORS.hint, {
          multiline: true,
          rows: 4,
          value: support,
          subStyle: { fontSize: '13px', whiteSpace: 'pre-line' },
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
