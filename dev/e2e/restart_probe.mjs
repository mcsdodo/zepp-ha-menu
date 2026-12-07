// Polls /api/ha_menu/menu with the watch token while the test HA restarts.
// Prints the status sequence with times. Needs $HA_MENU_DEV/e2e-out/watch-token.
import { readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const DEV = process.env.HA_MENU_DEV || join(homedir(), '.cache', 'zepp-ha-menu')
const U = 'http://127.0.0.1:' + (process.env.HA_MENU_PORT || '8123')
const TOK = readFileSync(join(DEV, 'e2e-out', 'watch-token'), 'utf8').trim()
const seq = []
let last = null
const t0 = Date.now()
const child = spawn(fileURLToPath(new URL('../hass.sh', import.meta.url)), ['restart'], { stdio: 'ignore', env: { ...process.env, HA_MENU_DEV: DEV } })
let done = false
child.on('exit', () => { setTimeout(() => (done = true), 4000) })
while (!done) {
  let s
  try {
    const r = await fetch(U + '/api/ha_menu/menu', { headers: { Authorization: 'Bearer ' + TOK }, signal: AbortSignal.timeout(1500) })
    const b = await r.text()
    let code = ''
    try { code = JSON.parse(b).code || '' } catch (e) { code = b.slice(0, 20) }
    s = r.status + ' ' + code
  } catch (e) { s = 'ERR ' + (e.cause && e.cause.code || e.name) }
  if (s !== last) { seq.push(((Date.now() - t0) / 1000).toFixed(2) + 's ' + s); last = s }
  await new Promise((r) => setTimeout(r, 50))
}
console.log(seq.join('\n'))
