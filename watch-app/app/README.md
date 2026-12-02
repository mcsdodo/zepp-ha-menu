# HA Menu -- Zeus project

The code of HA Menu, a Zepp OS mini app (`appType: app`) for the Amazfit T-Rex 3 Pro (48mm). The specification is [../spec/SPEC.md](../spec/SPEC.md). Milestones M1 to M4 are written. M1 to M3 run in the Zepp OS Simulator (2026-12-02, with the fake HA, see "Simulator" below). The cache age of M4 is not tested in the simulator yet. Nothing is on the watch yet.

## Layout

| Path | Part | What |
|---|---|---|
| [app.json](./app.json) | all | App config: target `default`, platform `{"st": "r", "dw": 480}`, API `4.0` / `4.0` / minVersion `4.2`. appId `1139344` (registered by the operator). |
| [app.js](./app.js) | Device App | `App(BaseApp(...))`. zml needs it for messaging. |
| [page/home/index.page.js](./page/home/index.page.js) | Device App | Home screen (screens.json "home"). |
| [page/group/index.page.js](./page/group/index.page.js) | Device App | Group screen (screens.json "group"), with a back button in the title. The router params carry the group path. |
| [page/common/list-page.js](./page/common/list-page.js) | Device App | The page logic of both screens: MENU, STATES and CALL requests, the menu and the connection state in `globalData`, the cache, Bluetooth (`onBleChanged` and `connectStatus()`), a tap on a row, the animation interval, the 5 s clock (age, Bluetooth), errors on the screen. |
| [page/common/list-view.js](./page/common/list-view.js) | Device App | The widgets: title, red strip, note line, status text, the first start spinner, a `VIEW_CONTAINER` with one `BUTTON` per row, the confirm fill (`FILL_RECT`) and the result border (`STROKE_RECT`) of each row, the dim cover (`FILL_RECT` with `alpha`), the spinner and the countdown ring (`ARC`), the focus ring (`STROKE_RECT`). If the view cannot be made, `showFatal()` writes the error in the middle of the screen. |
| [page/common/cache-store.js](./page/common/cache-store.js) | Device App | `LocalStorage` of `@zos/storage` for the cache, and `connectStatus()` of `@zos/ble`. |
| [page/common/keys.js](./page/common/keys.js) | Device App | `onKey`: maps the key constants to [shared/key-nav.js](./shared/key-nav.js). |
| [app-side/index.js](./app-side/index.js) | Side Service | Answers the watch requests. All HTTP calls to HA. |
| [setting/index.js](./setting/index.js) | Settings App | HA address, second HA address, token, menu address (labels of screens.json "settings"), the Test button and its result. The token field never shows the token: its value is empty and the placeholder shows the first 10 characters and "... (skrytý)". An empty field keeps the stored token. |
| [shared/](./shared/) | all | Pure logic, plain ES modules, no `@zos` imports. Node tests run it. |
| [assets/default.r/icon.png](./assets/default.r/icon.png) | all | App icon: the Home Assistant logo, white on `#18bcf2`. [../tools/make_app_icon.py](../tools/make_app_icon.py) makes it. Do not edit it by hand. |
| [assets/default.r/icons/](./assets/default.r/icons/) | Device App | Row icons (also the black icons of a confirm row), lead icons, toggle pills, check and x, `>` and `<`. [../tools/make_icons.py](../tools/make_icons.py) makes them from the shapes of the spec page. Do not edit them by hand. |

[shared/](./shared/):

| File | What |
|---|---|
| [menu.js](./shared/menu.js) | Parses `menu.json`, gives each item its path (`"0"`, `"4/2"`), finds an item by path, makes the `MENU` answer. |
| [states.js](./shared/states.js) | The one-request state template (SPEC.md, "One request for all states"), its result, the state records. |
| [emoji.js](./shared/emoji.js) | Removes emoji from a state text (also a character with U+FE0F or a keycap after it, arrows and geometric shapes); the lock, open lock and pause emoji give a lead icon and a color. |
| [icons.js](./shared/icons.js) | The rule that chooses the row icon from the entity and the service. |
| [actions.js](./shared/actions.js) | The HA service of an item (`tap_action`, or `<domain>.toggle` for a toggle), and its confirm text. Side Service only. |
| [assets.js](./shared/assets.js) | The image paths. |
| [url.js](./shared/url.js) | Joins the HA address and a path. The list of HA addresses to try. |
| [settings.js](./shared/settings.js) | Settings keys and defaults (SPEC.md, "Settings (phone)"). |
| [ha-client.js](./shared/ha-client.js) | HTTP calls to HA (`GET` of the menu, `POST /api/template`, `POST /api/services/<domain>/<service>`). Takes the fetch function as a parameter. |
| [side-handler.js](./shared/side-handler.js) | The request handler of the Side Service (methods `MENU`, `STATES`, `CALL`). |
| [list-model.js](./shared/list-model.js) | The rows of one screen: state line, tone, icons, right part, "N z M zapnuté", the action of the row. |
| [row-actions.js](./shared/row-actions.js) | The row actions: second-tap confirm, CALL, the 8 s timeout, done, error, "nezmenené", the toggle pill that moves at once; the row to draw for each state. Injected timers. |
| [list-geometry.js](./shared/list-geometry.js) | Positions of the title, the rows and their parts (from `tools/spec_page.py`), and the scroll offset for a row. |
| [key-nav.js](./shared/key-nav.js) | The keys: focus ring, SELECT, SELECT held, fast move. |
| [texts.js](./shared/texts.js) | Watch texts (Slovak) and the text for each error code. |
| [errors.js](./shared/errors.js) | Error codes. Errors are plain objects, so they survive JSON. |
| [messages.js](./shared/messages.js) | Message names, answer shapes and all timeouts (see "Timeouts" below). |
| [cache.js](./shared/cache.js) | The `localStorage` cache: `{ v, at, menu }` as one JSON string. A broken or old cache is no cache. |
| [link.js](./shared/link.js) | The connection state (age, strip, note) and the head of a screen: the strip, the note line, the dim rows, the first start spinner, the blink. Error classes: which error gives which strip. |
| [reader.js](./shared/reader.js) | MENU and STATES of a page: one at a time, the reason after 10 s, `abandon()` when Bluetooth goes away. |
| [settings-test.js](./shared/settings-test.js) | The Test button: the test, its text, and the request and result keys in `settingsStorage`. |

Messages (details in [shared/messages.js](./shared/messages.js)):

- `{ method: "MENU" }`: one `GET` of `menu.json` and one `POST /api/template`. Answer: `{ title, rev, items: [{ path, name, type, icon, state?, color?, lead?, on?, confirm?, title?, items? }], error? }`. `error` is set when the template failed: the rows come with no state. `rev` is the revision of `menu.json` (a hash of the file, `menu.js` `menuRev`). The watch keeps it with the menu, also in the cache.
- `{ method: "STATES", params: { rev } }`: one `POST /api/template`. Answer: `{ states: { <path>: { state, color?, lead?, on? } } }`.
- `{ method: "CALL", params: { path, rev } }`: the Side Service finds the item by `path` in its own copy of `menu.json`, sends one `POST /api/services/<domain>/<service>` with the `data` of the item (a toggle: `<domain>.toggle` with `entity_id`), then reads the state of the item again with a template of this item only. Answer: `{ ok: true, item }` (`item` is `null` if the item has no state or the read failed). The service call goes to one HA address only: the address that answered last, else the first. It is never sent again to the second address.
- An error is a plain object `{ code, message, status? }`. The watch never sends service names: it sends only the `path` and the `rev`.
- **Menu revision.** STATES and CALL with no `rev`, or with a `rev` that is not the one of the menu copy of the Side Service, fail with `STALE_MENU` and send nothing to HA. So a `menu.json` that changed (the Test button, a restart of the Side Service, an old watch cache) cannot make a path run another item, also one with a confirm. The watch then reads `MENU` again; the CALL row shows "Menu sa zmenilo".
- The MENU items have `action: true` when a tap sends `CALL`, and `confirm` with the confirm text.

Keys (SPEC.md, "Keys and gestures"): UP and DOWN move the focus ring (the first press puts it on the first row; at an end it goes round; held, it moves fast and stops at the end). SELECT acts on the row with the ring as a tap. SELECT held sends `STATES`. BACK keeps the system default. A tap and SELECT act the same (shared/row-actions.js):

- The app does not vibrate (SPEC.md, decided by the operator 2026-12-02). A group row opens the group screen. A row with no action does nothing more.
- A `confirm` row (the door): the first tap fills the row with the accent, shows "Ťukni znova", the confirm text and a 3 s countdown ring. A second tap 0.6 s to 3 s later sends `CALL`. A tap on another row, a scroll of more than 12 px, a key move of the ring or the end of the 3 s cancels with no call. A tap before 0.6 s is ignored.
- Other rows: a spinner and "posielam..." (a toggle moves its pill at once), then a check, a green border and "hotovo" for 2 s, then the new state. A toggle sends `on`, the state that it shows, with its CALL: the Side Service reads the new state every 0.5 s until it is not `on`, for at most 3 s (`TOGGLE_POLL_MS`, `TOGGLE_SETTLE_MS`). HA answers the service POST before a light reports its new state (found on the watch 2026-12-02: a light went on, but the row showed "nezmenené"). An error ("Chyba: HTTP 500", "Bez odpovede" after 8 s, ...) has a red border, and stays until the next refresh or tap.
- "Bez odpovede" (no answer: the 8 s timer, zml code 4, or `TIMEOUT` of the Side Service): HA can still run the call. For 10 s (`NO_ANSWER_HOLD_MS`) the row sends nothing (a tap does nothing), and a refresh does not clear it. The page reads the states at once. Then the text stays until the next refresh or tap. (Changed 2026-12-02 from "until a new state comes": in the simulator that read answered in 0.2 s, while the first call still ran. TV and the door have no state to show that a call ran.)
- Rows work in parallel. A row that is sending ignores a new tap.
- A touch tap less than 0.3 s after a drag of the list is ignored.
- After the page is destroyed, no answer and no timer acts on the screen. Only the new state of a CALL that was still sending goes into the menu and the cache (shared/row-actions.js).

## Cache and errors (M4)

SPEC.md, "States and errors"; screens.json "offline" and "loading".

- **Cache.** Each full good MENU or STATES answer, and each CALL result, writes the menu with its states to `localStorage` (key `ha-menu.cache`). `at` is the time of the last full good answer. A CALL result changes one item but not `at`. At the first page of an app session, the cached menu draws at once, with its age under the title ("pred 12 min"), and the page sends `MENU` (menu.json can have changed). Later pages and SELECT held send `STATES`.
- **Age.** It shows while the states come from the cache, and when they are 1 min old or more. A good answer of this session ends it. Texts: "pred chvíľou" (under 1 min), "pred N min", "pred N h", "pred N d". The 5 s clock of the page updates it.
- **First start, no cache.** The title "HA Menu", a turning arc and "Načítavam...". An error shows its reason in the red strip at once. With no answer after 10 s: "Telefón nedostupný" with no Bluetooth, else "Bez odpovede". The read still waits until 15 s, so a late answer draws the menu.
- **Strips.** "Telefón nedostupný" (no Bluetooth: `connectStatus()`, `onBleChanged`, zml codes 1, 2, 3, or a 10 s silence with no Bluetooth), "HA nedostupný" (`NETWORK` or `TIMEOUT` of the Side Service: no route, no answer from both addresses), "Zlý token" (HTTP 401; the menu GET needs no token, so this comes from the state template), "Chýba adresa HA" (no valid address). With a strip, the list moves down, the rows are dimmed, a tap or SELECT sends nothing: the strip blinks. A group row still opens (that sends nothing). A strip cancels a confirm.
- **CALL errors.** A CALL that gets HTTP 401 (`AUTH`), `NO_ADDRESS`, `NETWORK` (no route to HA) or zml codes 1, 2, 3 (no Bluetooth) raises the strip. It is not a row error (SPEC.md): the row goes back to its state, the strip blinks, and a read starts (a good answer ends the strip). A CALL with `TIMEOUT` shows only in its row, so a slow script does not block all rows. If the CALL answer comes after its page closed (BACK at once), its new state still goes into the menu and the cache. A CALL result keeps `at` (the other states are as old as before); with no `at` yet, it sets one.
- **The way out of a strip.** SELECT held reads again. Bluetooth back (`onBleChanged(true)` or the 5 s clock) reads again. A good answer ends the strip.
- **Other read errors** ("Chyba: HTTP 500", "Chybné menu") show in red in the note line, after the age. They do not dim the rows.
- **Errors in the page code** show in red in the note line. If the view itself cannot be made, a red text shows in the middle of the screen, not a black screen.
- **Test button (Settings App).** It writes a new id to `testRequest`. The Side Service (`onSettingsChange`, also at its start) runs the test once per id: one GET of the menu, one `POST /api/template`. It writes `testResult` = `{ id, ok, text }`: "OK, N položiek" (N: the items of the top level) or the error text. The Settings App shows "Testujem..." until the ids match. The result never holds the token.

### Timeouts

| Where | Time | What happens |
|---|---|---|
| Side Service, one read fetch | 4 s | No answer: the next HA address. The client has its own timer and also passes `timeout` to `fetch` (not verified that the phone uses it). |
| Side Service, all reads of one request | 9 s | MENU and STATES answer before 9 s, also with both addresses dead (test `timeouts.test.mjs`). After one failover, reads try the address that answered first. |
| Watch, MENU or STATES | 10 s | The reason shows (SPEC.md: 10 s). |
| Watch, MENU or STATES (zml timeout) | 15 s | The read ends with zml code 4. |
| Watch, CALL | 8 s | "Bez odpovede" (SPEC.md). |
| Side Service, latest start of the service POST | 2 s after the CALL came | 8 s minus the zml shake (5 s, zml 0.0.38) minus 1 s for Bluetooth (an assumption). Later (a slow menu GET after a restart): no service POST, error `TIMEOUT`. |
| Side Service, the state read after the service POST | ends 6.5 s after the CALL came | No time left: no read, the answer has no item. A failed read is not an error. |
| Side Service, the service POST | 7 s | Error `TIMEOUT` ("Bez odpovede"), never `NETWORK`, and never the second address. HA can still run the service. The `timeout` field of this fetch is 7 s + 3 s (`SERVICE_FETCH_EXTRA_MS`): the simulator fetch rejects at its `timeout`, a little before the client timer, and a rejection reads as `NETWORK` (found 2026-12-02). |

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
- [fake_clock.mjs](../tests/fake_clock.mjs): a fake clock (`setTimeout`, `clearTimeout`, `now`) for the timeout tests.
- [mock_ha.mjs](../tests/mock_ha.mjs): a local mock of HA. It serves `fixtures/menu.json`, needs the token for `/api/*`, records each call, and answers `/api/services/*` from a test function. Every test of a service call uses it, never the live HA. Run it alone with `node ../tests/mock_ha.mjs [port] [token]`.
- [zepp_fetch.mjs](../tests/zepp_fetch.mjs): wraps the Node `fetch` in the shape of the Side Service `fetch` (`{ url, method, headers, body }` to `{ status, body }`).
- [fixtures/menu.json](../tests/fixtures/menu.json): a copy of the live `menu.json`.
- [live_menu_check.mjs](../tests/live_menu_check.mjs): a read-only check against the live HA (one GET of `menu.json`, no token). It is not part of `npm test`. Run it by hand: `node ../tests/live_menu_check.mjs`.
- [live_states_check.mjs](../tests/live_states_check.mjs): a read-only check of the state template against the live HA (one GET of `menu.json`, one `POST /api/template`; any other request is blocked). It reads the token from the environment only: `node --env-file=<file with HA_TOKEN> ../tests/live_states_check.mjs`. Not part of `npm test`.

## Simulator

Tested 2026-12-02. The general setup (the Zepp OS Simulator on the Windows PC 192.0.2.10, the SSH reverse tunnel on port 7650) is in [../../watchface/03-dev-workflow.md](../../watchface/03-dev-workflow.md).

1. Start the fake HA. Never point the simulator at the live HA: a tap in the simulator would open the door.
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

Found facts:

- The Side Service of the simulator cannot reach `127.0.0.1` of the Windows PC. Its fetch hangs with no error, and the watch shows "Telefón nedostupný" or "Bez odpovede". An SSH `-L 8123:...` forward does not help. Use the LAN address of the VM (step 1 to 4).
- Run one `zeus dev` only. Before you start one, check with `ps -eo pid,cmd | grep bin/zeus`. Two of them rebuild into the same `dist/` at each change, and one build fails with `ENOENT`.
- `zeus dev` stops when the simulator disconnects (for example, when the operator restarts the SSH session). Then start it again.
- If the fake HA gets no request at all after the app starts (the Side Service hangs), only a full restart of the simulator helps.
- The simulator Console log does not reach the VM. The operator copies the lines (`ha-menu` is the log tag).
- Do not stop processes with `pkill -f <pattern>` from the agent shell: the pattern also matches the shell itself, and the shell dies (exit code 144). Use the PID.

## Before an install on a watch

The appId in [app.json](./app.json) is `1139344`, registered by the operator. The operator says that the watch runs Zepp OS 6.x (research.md has 5.0 from the device list). M1 to M3 run in the simulator. The bridge and the watch are not tested. The state template was run once against the live HA (2026-12-02): 7 values, valid JSON. The live HA is read-only for agents: only `GET /local/garmin/menu.json` and `POST /api/template`, never `/api/services/*`.
