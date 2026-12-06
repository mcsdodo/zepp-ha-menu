// A fake HA Menu integration for a test of HA Menu in the Zepp OS Simulator.
// No call goes to a real HA, so a tap in the simulator opens no door.
//
//   node watch-app/tests/sim_mock.mjs [port] [token]
//
// The Side Service of the simulator cannot reach the Windows PC at
// 127.0.0.1 (seen in the simulator: its fetch hangs, so MENU gets no answer and
// the watch shows "No answer" or "Phone unreachable"). So listen on the
// LAN address of the VM:
//   HOST=0.0.0.0 node watch-app/tests/sim_mock.mjs 8123
// open the port for the Windows PC only (remove the rule after the test):
//   ufw allow from <pc-address> to any port 8123 proto tcp
// and set the HA address in the Settings App Simulator to
// http://<vm-address>:8123, and the token to the one given here (default:
// the test token of fixtures/answers.mjs). Each request is printed, so the
// VM sees what the Side Service does.
//
// It answers the 5 endpoints of DESIGN.md 4 from the sample home of
// app/shared/demo.js (generic names and ids), and changes its states on a
// call, as the integration would. A refused call gets the status and the
// code of DESIGN.md 4.6.

import { startMockHa } from './mock_ha.mjs'
import { createDemo } from '../app/shared/demo.js'
import { TEST_TOKEN } from './fixtures/answers.mjs'

const port = Number(process.argv[2] || 8123)
const token = process.argv[3] || TEST_TOKEN
// HOST=0.0.0.0 also listens on the LAN address of the VM.
const host = process.env.HOST || '127.0.0.1'

// The integration code of each watch code of demo.js.
const CODES = {
  BAD_REQUEST: 'bad_request',
  BAD_ITEM: 'unknown_item',
  STALE_MENU: 'stale_item',
  CONFIRM: 'confirm_required',
  PIN_WRONG: 'pin_wrong',
  PIN_LOCKED: 'pin_locked',
  BAD_VALUE: 'bad_value',
  NO_HISTORY: 'no_history'
}

const demo = createDemo()

function asAnswer(fn) {
  try {
    return { status: 200, body: fn() }
  } catch (err) {
    const body = { message: err.code, code: CODES[err.code] || 'bad_request' }
    for (const f of ['confirm', 'tries_left', 'retry_after_s']) if (err[f] !== undefined) body[f] = err[f]
    console.log(new Date().toISOString() + ' REFUSED ' + body.code)
    return { status: err.status || 400, body }
  }
}

const mock = await startMockHa({
  port,
  token,
  host,
  printAll: true,
  info: () => ({ integration: '1.0.0', api: 1, api_min: 1, rev: demo.menu().rev, allowed: true, user: 'Watch' }),
  menu: () => demo.menu(),
  states: (rev) => asAnswer(() => demo.states(rev)),
  history: (id) => asAnswer(() => demo.history(id)),
  call: (body) => {
    console.log(new Date().toISOString() + ' CALL ' + JSON.stringify({ id: body.id, request_id: body.request_id }))
    return asAnswer(() => demo.call(body))
  }
})
// SLOW_CALL=<ms>: each call answers this late (a test of "No answer").
if (process.env.SLOW_CALL) {
  mock.override('/api/ha_menu/call', { status: 200, body: { ok: true, pending: true, item: null }, delayMs: Number(process.env.SLOW_CALL) })
  console.log('each call answers after ' + process.env.SLOW_CALL + ' ms')
}
console.log('fake HA Menu on ' + mock.url + ' (a test token, not an HA token)')
