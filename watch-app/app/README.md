# HA Menu -- Zeus project

The code of HA Menu, a Zepp OS mini app (`appType: app`) for the Amazfit T-Rex 3 Pro (48mm). This file tells how the code is built. What the app does, and the status of each feature, is in the specification: [../spec/SPEC.md](../spec/SPEC.md).

## Layout

| Path | Part | What |
|---|---|---|
| [app.json](./app.json) | all | App config: the pages, the Side Service, the Settings App and the app widget (the shortcut card). Target `default`, platform `{"st": "r", "dw": 480}`, API `4.0` / `4.0` / minVersion `4.2`. appId `1139344`, registered by the operator. |
| [app.js](./app.js) | Device App | `App(BaseApp(...))`. zml needs it for messaging. |
| [page/home/](./page/home/) | Device App | The home screen (screens.json "home"). It calls `listPage` of [page/common/](./page/common/). |
| [page/group/](./page/group/) | Device App | The group screen (screens.json "group"). The router params carry the group path. It calls `listPage` of [page/common/](./page/common/). |
| [page/action/](./page/action/) | Device App | The action screen of a card tile (screens.json "card-confirm", "card-done"). The router params carry the item path. The logic is in [shared/card-action.js](./shared/card-action.js). |
| [page/common/](./page/common/) | Device App | The code of the list screens that uses `@zos`: the page logic ([list-page.js](./page/common/list-page.js): requests, cache, Bluetooth, taps, the 5 s clock), the widgets ([list-view.js](./page/common/list-view.js)), `LocalStorage` and `connectStatus()` ([cache-store.js](./page/common/cache-store.js)), and the key handler ([keys.js](./page/common/keys.js)). |
| [app-widget/](./app-widget/) | Device App | The shortcut card (`AppWidget`). It reads the cache of the app and sends nothing. The logic is in [shared/card-model.js](./shared/card-model.js). |
| [app-side/](./app-side/) | Side Service | Answers the watch requests, runs the Test of the Settings App. All HTTP calls to HA. The logic is in [shared/side-handler.js](./shared/side-handler.js). |
| [setting/](./setting/) | Settings App | The settings fields (screens.json "settings") and the Test button. The token field never shows the token: its value is empty, and the placeholder shows the first 10 characters and "... (skrytý)". An empty field keeps the stored token. |
| [shared/](./shared/) | all | The logic: plain ES modules, no `@zos` imports. Node tests run it. Each file starts with a comment that tells what it does. |
| [assets/default.r/](./assets/default.r/) | all | The app icon [icon.png](./assets/default.r/icon.png) ([../tools/make_app_icon.py](../tools/make_app_icon.py)), the row icon font [fonts/mdi.ttf](./assets/default.r/fonts/mdi.ttf) ([../tools/make_icon_font.py](../tools/make_icon_font.py)), and the PNGs in [icons/](./assets/default.r/icons/) ([../tools/make_icons.py](../tools/make_icons.py)). The scripts make them. Do not edit them by hand. |

## Behaviour

The spec holds the behaviour. The code cites the spec sections by name.

- Messages between the watch and the Side Service: [SPEC.md](../spec/SPEC.md), "Messages".
- Keys and the focus ring: [SPEC.md](../spec/SPEC.md), "Keys and gestures".
- Row actions, confirm and results: [SPEC.md](../spec/SPEC.md), "Menu file", and screens.json "confirm", "done", "error".
- Cache, age, strips and errors: [SPEC.md](../spec/SPEC.md), "States and errors".
- The card and the action screen: [SPEC.md](../spec/SPEC.md), "Shortcut card".

## Implementation notes

The facts below are in the code, not in the spec.

- **Message shapes** ([shared/messages.js](./shared/messages.js) explains most fields; [shared/menu.js](./shared/menu.js) and [shared/states.js](./shared/states.js) add `glyph`):
  - `{ method: "MENU" }` answers `{ title, rev, items: [...], error? }`. An item is `{ path, name, type, icon, glyph, state?, color?, lead?, on?, action?, confirm?, title?, items? }`. `glyph` is the code point of `icon` in the app font. `rev` is a hash of `menu.json` (`menuRev` in [shared/menu.js](./shared/menu.js)). The watch keeps it with the menu, also in the cache. `error` is set when the menu came but the state template failed: the rows then have no state.
  - `{ method: "STATES", params: { rev } }` answers `{ states: { <path>: { state, color?, lead?, on?, icon?, glyph? } } }`. `icon` and `glyph` come only when the entity has an MDI icon of the app font in HA.
  - `{ method: "CALL", params: { path, rev, on? } }` answers `{ ok: true, item }`. `item` is `null` if the item has no state or the read failed.
  - An error is a plain object `{ code, message, status? }` ([shared/errors.js](./shared/errors.js)), because an `Error` instance becomes `{}` in JSON.
- **Menu revision** (the rule: [SPEC.md](../spec/SPEC.md), "Menu revision"). The error code is `STALE_MENU`. STATES with no `rev` or an old `rev` also fails with it, not only CALL. The copy of the Side Service changes at the Test button and at a restart of the Side Service, and an old watch cache has an old `rev`.
- **One address for the service POST.** The service POST goes to one HA address only: the address that answered last, else the first. It is never sent again to the second address.
- **Toggle settle.** `TOGGLE_POLL_MS` (0.5 s) and `TOGGLE_SETTLE_MS` (3 s) in [shared/messages.js](./shared/messages.js) are the times of the `CALL` row of [SPEC.md](../spec/SPEC.md), "Messages".
- **zml codes** ([shared/link.js](./shared/link.js)): 1 (shake timeout), 2 (Bluetooth closed) and 3 (app closed) give the strip "Telefón nedostupný". 4 (request timeout) gives "Bez odpovede", or "Telefón nedostupný" with no Bluetooth.
- **Error to strip.** `AUTH` (HTTP 401) gives "Zlý token", `NO_ADDRESS` gives "Chýba adresa HA", `NETWORK` gives "HA nedostupný". A read `TIMEOUT` also gives "HA nedostupný". "Zlý token" comes from the state template: the menu GET needs no token. A CALL with one of these errors, or with zml code 1, 2 or 3, is not a row error: the row goes back to its state, the strip blinks, and a read starts. A CALL `TIMEOUT` stays in its row, so a slow script does not block all rows.
- **Keys** ([shared/key-nav.js](./shared/key-nav.js)). At an end, a click of UP or DOWN takes the focus ring round to the other end. A held UP or DOWN moves the ring each `FAST_MS` (150 ms) and stops at an end. A move of the ring cancels a confirm ([page/common/list-page.js](./page/common/list-page.js), `onFocus`).
- **Row constants** ([shared/row-actions.js](./shared/row-actions.js)): `CONFIRM_MS` (3 s), `DRAG_PX` (a scroll of more than 12 px cancels a confirm), `DRAG_TAP_GUARD_MS` (a touch tap less than 0.3 s after a drag is ignored), `NO_ANSWER_HOLD_MS` (10 s). After the page is destroyed, no answer and no timer acts on the screen. Only the new state of a CALL that was still sending goes into the menu and the cache.
- **Cache.** One `localStorage` key, `ha-menu.cache`, holds `{ v, at, menu }` as one JSON string ([shared/cache.js](./shared/cache.js)). A broken or old cache is no cache. Each full good MENU or STATES answer, and each CALL result, writes it. `at` is the time of the last full good answer: a CALL result keeps `at`, and sets it only if there is no `at` yet. The first page of an app session draws the cache and sends `MENU`. Later pages and SELECT held send `STATES`.
- **Strip and note** ([shared/link.js](./shared/link.js)). The age shows while the states come from the cache, or when they are `AGE_SHOW_MS` (1 min) old or more. The texts ([shared/texts.js](./shared/texts.js), `ageText`): "pred chvíľou" under 1 min, then "pred N min", "pred N h" and "pred N d". With a strip, a group row still opens (it sends nothing), and the strip cancels a confirm. SELECT held, or Bluetooth back (`onBleChanged(true)` or the 5 s clock), reads again. A good answer ends the strip. Other read errors ("Chyba: HTTP 500", "Chybné menu") show in red in the note line, after the age, and do not dim the rows.
- **Page errors.** An error in the page code shows in red in the note line. If the view cannot be made, `showFatal()` of [page/common/list-view.js](./page/common/list-view.js) writes the error in the middle of the screen, so the screen is not black.
- **Test button.** The Settings App writes a new id to `testRequest` in `settingsStorage`. The Side Service (`onSettingsChange`, also at its start) runs the test once per id: one GET of the menu, one `POST /api/template`. It writes `testResult` = `{ id, ok, text }`. The Settings App shows "Testujem..." until the ids match. The result never holds the token. Code: [shared/settings-test.js](./shared/settings-test.js).

### Timeouts

The names are in [shared/messages.js](./shared/messages.js) and [shared/ha-client.js](./shared/ha-client.js).

| Where | Time | What happens |
|---|---|---|
| Side Service, one read fetch | 4 s | No answer: the next HA address. The client has its own timer and also passes `timeout` to `fetch` (not verified that the phone uses it). |
| Side Service, all reads of one request | 9 s | MENU and STATES answer before 9 s, also with both addresses dead (test [timeouts.test.mjs](../tests/timeouts.test.mjs)). After one failover, reads try the address that answered first. |
| Watch, MENU or STATES | 10 s | The reason shows (SPEC.md: 10 s). |
| Watch, MENU or STATES (zml timeout) | 15 s | The read ends with zml code 4. |
| Watch, CALL | 8 s | "Bez odpovede" (SPEC.md). |
| Side Service, latest start of the service POST | 2 s after the CALL came | 8 s minus the zml shake (5 s, zml 0.0.38) minus 1 s for Bluetooth (an assumption). Later (a slow menu GET after a restart): no service POST, error `TIMEOUT`. |
| Side Service, the state read after the service POST | ends 6.5 s after the CALL came | No time left: no read, the answer has no item. A failed read is not an error. |
| Side Service, the service POST | 7 s | Error `TIMEOUT` ("Bez odpovede"), never `NETWORK`, and never the second address. HA can still run the service. The `timeout` field of this fetch is 7 s + 3 s (`SERVICE_FETCH_EXTRA_MS`): the simulator fetch rejects at its `timeout`, a little before the client timer, and a rejection reads as `NETWORK` (seen in the simulator). |

## Build

```sh
cd ha-app/app
npm install          # once, and after a change to package.json
npx zeus build       # writes dist/<appId>-HA_Menu-<version>-<time>.zab
```

`zeus build` needs network access (it gets the device list). The `.zab` holds `.ip-package`, a zip of all source files here. Never put a token into a source file.

Do not run `zeus dev` with logs or scratch files in this folder: it rebuilds on each file change. Put them in `~/.cache/ha-app/`.

## Test

```sh
cd ha-app/app
npm test             # node --test ../tests/*.test.mjs
```

The tests are in [../tests/](../tests/), outside the Zeus project:

- [*.test.mjs](../tests/): Node built-in test runner. They use only the local mock, never the live HA.
- [docs.test.mjs](../tests/docs.test.mjs): checks the doc rules of [../CLAUDE.md](../CLAUDE.md), "Doc rules", and the spec citations in the code.
- [fake_clock.mjs](../tests/fake_clock.mjs): a fake clock (`setTimeout`, `clearTimeout`, `now`) for the timeout tests.
- [mock_ha.mjs](../tests/mock_ha.mjs): a local mock of HA. It serves [fixtures/menu.json](../tests/fixtures/menu.json), needs the token for `/api/*`, records each call, and answers `/api/services/*` from a test function. Every test of a service call uses it, never the live HA. Run it alone with `node ../tests/mock_ha.mjs [port] [token]`.
- [zepp_fetch.mjs](../tests/zepp_fetch.mjs): wraps the Node `fetch` in the shape of the Side Service `fetch` (`{ url, method, headers, body }` to `{ status, body }`).
- [fixtures/menu.json](../tests/fixtures/menu.json): an older copy of the live `menu.json`. It has no PC item, and its door item is a `tap`, not a `template`. The tests depend on its content.
- [live_menu_check.mjs](../tests/live_menu_check.mjs): a read-only check against the live HA (one GET of `menu.json`, no token). It is not part of `npm test`. Run it by hand: `node ../tests/live_menu_check.mjs`.
- [live_states_check.mjs](../tests/live_states_check.mjs): a read-only check of the state template against the live HA (one GET of `menu.json`, one `POST /api/template`; any other request is blocked). It reads the token from the environment only: `node --env-file=<file with HA_TOKEN> ../tests/live_states_check.mjs`. Not part of `npm test`.

## Simulator

The general setup (the Zepp OS Simulator on the Windows PC 192.0.2.10, the SSH reverse tunnel on port 7650) is in [../../watchface/03-dev-workflow.md](../../watchface/03-dev-workflow.md).

1. Start the fake HA ([sim_mock.mjs](../tests/sim_mock.mjs)). Never point the simulator at the live HA: a tap in the simulator would open the door.
   ```sh
   HOST=0.0.0.0 node ha-app/tests/sim_mock.mjs 8123     # from the repository root
   ```
   `SLOW_TV=12000` makes it answer the TV call after 12 s (a test of "Bez odpovede"). It prints each request with its time: that is the only log of the Side Service on the VM.
2. Open port 8123 for the Windows PC only: `ufw allow from 192.0.2.10 to any port 8123 proto tcp`. Remove the rule after the test: `ufw delete allow from 192.0.2.10 to any port 8123 proto tcp`.
3. Start one `zeus dev` (from `ha-app/app`, log outside the project):
   ```sh
   script -qfc './node_modules/.bin/zeus dev -t "Amazfit T-Rex 3 Pro (48mm)"' ~/.cache/ha-app/zeus-dev.log
   ```
4. In the Settings App of the simulator: HA adresa `http://192.0.2.20:8123` (the LAN address of the VM), token `sim-token`.

Facts seen in the simulator:

- The Side Service of the simulator cannot reach `127.0.0.1` of the Windows PC. Its fetch hangs with no error, and the watch shows "Telefón nedostupný" or "Bez odpovede". An SSH `-L 8123:...` forward does not help. Use the LAN address of the VM (step 1 to 4).
- Run one `zeus dev` only. Before you start one, check with `ps -eo pid,cmd | grep bin/zeus`. Two of them rebuild into the same `dist/` at each change, and one build fails with `ENOENT`.
- `zeus dev` stops when the simulator disconnects (for example, when the operator restarts the SSH session). Then start it again.
- If the fake HA gets no request at all after the app starts (the Side Service hangs), only a full restart of the simulator helps.
- The simulator Console log does not reach the VM. The operator copies the lines (`ha-menu` is the log tag).
- Do not stop processes with `pkill -f <pattern>` from the agent shell: the pattern also matches the shell itself, and the shell dies (exit code 144). Use the PID.
