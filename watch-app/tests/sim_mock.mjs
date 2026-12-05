// A fake Home Assistant for a test of HA Menu in the Zepp OS Simulator.
// No call goes to the real HA, so a tap in the simulator opens no door.
//
//   node ha-app/tests/sim_mock.mjs [port] [token]
//
// The Side Service of the simulator cannot reach the Windows PC at
// 127.0.0.1 (seen in the simulator: its fetch hangs, so MENU gets no answer and
// the watch shows "Bez odpovede" or "Telefón nedostupný"). So listen on the
// LAN address of the VM:
//   HOST=0.0.0.0 node ha-app/tests/sim_mock.mjs 8123
// open the port for the Windows PC only (remove the rule after the test):
//   ufw allow from 192.0.2.10 to any port 8123 proto tcp
// and set the HA address in the Settings App Simulator to
// http://192.0.2.20:8123, the token to the one given here (default
// "sim-token"). Each request is printed, so the VM sees what the Side
// Service does.
//
// It serves the fixture menu.json, answers POST /api/template with the
// sample states below (all paths every time), and changes the states on a
// service call, as HA would. Each call is printed with its time.

import { startMockHa } from './mock_ha.mjs'

const port = Number(process.argv[2] || 8123)
const token = process.argv[3] || 'sim-token'
// HOST=0.0.0.0 also listens on the LAN address of the VM.
const host = process.env.HOST || '127.0.0.1'

const s = {
  garage: 'closed',
  car: 'locked',
  lights: { '4/0': 'on', '4/1': 'off', '4/2': 'on', '4/3': 'off', '4/4': 'off' }
}
const LIGHT_PATH = {
  'light.plug_3': '4/0',
  'light.kids_room_door_left': '4/1',
  'light.kids_room_wall_left': '4/2',
  'light.kids_room_door_right': '4/3',
  'light.kids_room_wall_right': '4/4'
}

function render() {
  const garage =
    s.garage === 'open' ? '\u{1F513} otvorená' : s.garage === 'closed' ? '\u{1F512} zatvorená' : '⏸️ ' + s.garage
  const car = s.car === 'locked' ? '\u{1F512} zamknuté' : '\u{1F513} odomknuté'
  return JSON.stringify({ 0: garage, 1: car, ...s.lights })
}

function service(domain, name, data) {
  const id = data && data.entity_id
  if (domain === 'cover' && name === 'stop_cover') s.garage = 'stopped'
  else if (domain === 'script' && name === 'car_lock_toggle') s.car = s.car === 'locked' ? 'unlocked' : 'locked'
  else if (domain === 'light' && name === 'toggle' && LIGHT_PATH[id]) {
    const p = LIGHT_PATH[id]
    s.lights[p] = s.lights[p] === 'on' ? 'off' : 'on'
  }
  console.log(new Date().toISOString() + ' SERVICE ' + domain + '.' + name + ' ' + JSON.stringify(data))
  return []
}

const mock = await startMockHa({ port, token, template: render, service, printAll: true, host })
// SLOW_TV=<ms>: the TV call answers this late (a test of "Bez odpovede").
if (process.env.SLOW_TV) {
  mock.override('/api/services/script/tv_mode', { status: 200, body: '[]', delayMs: Number(process.env.SLOW_TV) })
  console.log('TV call answers after ' + process.env.SLOW_TV + ' ms')
}
console.log('fake HA on ' + mock.url + ', token "' + token + '" (a test value, not the HA token)')
