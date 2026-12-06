// The JSON examples of ha-integration/DESIGN.md (sections 4.4 to 4.7 and
// 7.7) as test fixtures: the contract between the integration and the Side
// Service. The item ids and the rev and arev values are the samples of
// DESIGN.md. No entity id, no name of a real home. Each export is a
// function, so that a test can change its copy.

export const TEST_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJpc3MiOiJ0ZXN0In0.c2lnbmF0dXJl'

// DESIGN.md 4.4
export const info = () => ({
  integration: '1.0.0',
  api: 1,
  api_min: 1,
  rev: '3f9c0a1b77e2',
  allowed: true,
  user: 'Watch'
})

// DESIGN.md 7.7 (the example of 6.10, some items left out)
export const menu = () => ({
  api: 1,
  api_min: 1,
  integration: '1.0.0',
  rev: '3f9c0a1b77e2',
  title: 'Home',
  opts: { hold_ms: 10000 },
  chips: [
    { id: 'c1a2b3', icon: 'lightbulb-group', text: '5 on', color: 'on' },
    { id: 'c4d5e6', icon: 'shield-home', text: 'disarmed', color: 'muted' }
  ],
  card: { tiles: ['k3f9aa', 'm2x1bb', 'q8w2cc'], title: 'Alarm disarmed', select: 'k3f9aa' },
  items: [
    { id: 'k3f9aa', type: 'cover', name: 'Garage', arev: '0c1d2e3f', buttons: ['open', 'stop', 'close'],
      state: '', raw: 'closed', color: 'ok', mark: '', icon: 'garage', confirm: '', position: null },
    { id: 'm2x1bb', type: 'toggle', name: 'Front door', arev: 'a1b2c3d4', exit: true,
      state: '', raw: 'locked', color: 'ok', mark: 'lock', icon: 'door', on: true, confirm: 'Unlock?' },
    { id: 'q8w2cc', type: 'action', name: 'Goodnight', arev: '5e6f7a8b',
      state: '', raw: '', color: 'muted', mark: '', icon: 'bed', confirm: 'Goodnight?' },
    { id: 's4t1dd', type: 'info', name: 'Outside', history: true,
      state: '15.6 °C', raw: '15.6', color: 'muted', mark: '', icon: 'thermometer' },
    { id: 'b8c2ee', type: 'level', name: 'Kitchen light', arev: '9c0d1e2f',
      state: '100 %', raw: 'on', color: 'muted', mark: '', icon: 'lightbulb',
      level: { value: 100, min: 0, max: 100, step: 10, unit: '%' } },
    { id: 'x7y8ff', type: 'select', name: 'Speed', arev: '3a4b5c6d',
      state: 'ridiculous_speed', raw: 'ridiculous_speed', color: 'muted', mark: '', icon: 'home-switch',
      options: ['light_speed', 'ridiculous_speed', 'ludicrous_speed'], option: 'ridiculous_speed' },
    { id: 'a9l1gg', type: 'action', name: 'Disarm alarm', arev: '7e8f9a0b',
      state: 'disarmed', raw: 'disarmed', color: 'muted', mark: '', icon: 'shield-home', confirm: '', pin: true },
    { id: 'g5h7hh', type: 'group', name: 'Kitchen', title: 'Kitchen',
      state: '', raw: '', color: 'on', mark: '', icon: 'home-lightbulb', count: true,
      items: [
        { id: 'a1z9ii', type: 'toggle', name: 'Ceiling', arev: '1f2e3d4c',
          state: '', raw: 'on', color: 'on', mark: '', icon: 'lightbulb', on: true, confirm: '' },
        { id: 'a4z9ll', type: 'action', name: 'Close the window', arev: '6b5a4c3d',
          visible: false, icon: 'window-shutter' }
      ] },
    { id: 'm5u5mm', type: 'app', name: 'Music', app: { target: 'music' },
      state: '', raw: '', color: 'muted', mark: '', icon: 'play' }
  ]
})

// DESIGN.md 4.5
export const states = () => ({
  rev: '3f9c0a1b77e2',
  chips: [{ id: 'c1a2b3', icon: 'lightbulb-group', text: '1 on', color: 'on' }],
  card: { title: 'Alarm disarmed' },
  records: { k3f9aa: { state: '', raw: 'closed', color: 'ok', mark: '', icon: 'garage', confirm: '', position: null } }
})

// DESIGN.md 4.6: the request of a toggle, and a good answer.
export const callRequest = () => ({
  id: 'm2x1bb',
  arev: 'a1b2c3d4',
  request_id: '9f03a1c2-lq3x9k2-4fz81a',
  budget_ms: 6300,
  on: true,
  confirmed: true
})

export const callOk = () => ({
  ok: true,
  item: { state: '', raw: 'unlocked', color: 'bad', mark: 'lock-open', icon: 'door', on: false, confirm: '' }
})

// DESIGN.md 4.7
export const history = () => ({
  id: 's4t1dd',
  unit: '°C',
  now: '21.5',
  from: 1765000000,
  to: 1765021600,
  step_s: 900,
  bars: [20.1, 20.3, null, 20.8],
  min: 20.1,
  max: 21.5
})
