# HA Menu -- Zeus project

The code of HA Menu, a Zepp OS mini app (`appType: app`) for 13 Amazfit watches with a round 480 x 480 screen (DESIGN.md 8.11). The reference watch is the T-Rex 3 Pro (48mm). This file tells how the code is built. What the app does, and the status of each feature, is in the specification: [../spec/SPEC.md](../spec/SPEC.md).

## Layout

| Path | Part | What |
|---|---|---|
| [app.json](./app.json) | all | App config: the 9 pages, the Side Service, the Settings App and the app widget (the shortcut card). One target, `default.r`, with the `deviceSource` values of the 13 round 480 x 480 watches (DESIGN.md 8.11), each with `st` `r` and `dw` 480. API `3.0` / `3.0` / minVersion `3.0`. `i18n`: `en-US` and `sk-SK`. appId `1139344`, registered by the maintainer on the Zepp Open Platform. |
| [app.js](./app.js) | Device App | `App(BaseApp(...))`. zml needs it for messaging. |
| [page/home/](./page/home/) | Device App | The home screen, with the chips. It calls `listPage` of [page/common/](./page/common/). |
| [page/group/](./page/group/) | Device App | The group screen. It calls `listPage` of [page/common/](./page/common/). |
| [page/action/](./page/action/) | Device App | The action screen of a card tile, with Retry. The logic is in [shared/card-action.js](./shared/card-action.js). |
| [page/setup/](./page/setup/) | Device App | The "Not set up" screen with the row "Try the demo". |
| [page/cover/](./page/cover/), [page/level/](./page/level/), [page/select/](./page/select/), [page/pin/](./page/pin/) | Device App | The item screens: cover buttons, level, select list, PIN pad. The logic is in [shared/item-screen.js](./shared/item-screen.js). |
| [page/history/](./page/history/) | Device App | The history screen of an `info` item: the value now and 24 bars. |
| [page/common/](./page/common/) | Device App | The code of the pages that uses `@zos`: the list page ([list-page.js](./page/common/list-page.js)) and its widgets ([list-view.js](./page/common/list-view.js)), the widgets of the item screens ([item-view.js](./page/common/item-view.js)), the session parts of all pages ([app-session.js](./page/common/app-session.js): texts, ctx, request ids, buzz, screen-on, the watch face), `LocalStorage` and `connectStatus()` ([cache-store.js](./page/common/cache-store.js)), and the key handler ([keys.js](./page/common/keys.js)). |
| [page/i18n/](./page/i18n/) | Device App | The watch texts, `en-US.po` and `sk-SK.po`, read with `getText` of `@zos/i18n`. The card uses the same keys. |
| [app-widget/](./app-widget/) | Device App | The shortcut card (`AppWidget`). It reads the cache of the app and sends nothing. The logic is in [shared/card-model.js](./shared/card-model.js); the fallback texts in [shared/card-texts.js](./shared/card-texts.js). |
| [app-side/](./app-side/) | Side Service | Answers the watch requests, runs the Test of the Settings App. All HTTP calls to the HA Menu integration. The logic is in [shared/side-handler.js](./shared/side-handler.js). |
| [setting/](./setting/) | Settings App | A status line, the 2 addresses, the token, the demo, Test, the options (buzz, screen on), Reset cache, the support text, and Remove token. The texts are in [setting/i18n/](./setting/i18n/), read with `gettext` of `i18n`. The token field never shows the token: its value is empty, and the placeholder shows the first 10 characters and "... (hidden)". An empty field keeps the stored token. |
| [shared/](./shared/) | all | The logic: plain ES modules, no `@zos` imports. Node tests run it. Each file starts with a comment that tells what it does. The watch modules do not import [icons.js](./shared/icons.js) (the full `MDI_GLYPHS` table), [demo.js](./shared/demo.js) or [ha-client.js](./shared/ha-client.js) ([../tests/assets.test.mjs](../tests/assets.test.mjs) checks it). |
| [assets/default.r/](./assets/default.r/) | all | The app icon [icon.png](./assets/default.r/icon.png) ([../tools/make_app_icon.py](../tools/make_app_icon.py)), the row icon font [fonts/mdi.ttf](./assets/default.r/fonts/mdi.ttf) ([../tools/make_icon_font.py](../tools/make_icon_font.py)), and the PNGs in [icons/](./assets/default.r/icons/) ([../tools/make_icons.py](../tools/make_icons.py)). The scripts make them. Do not edit them by hand. |

## Behaviour

The spec holds the behaviour, and [DESIGN.md](../../DESIGN.md) holds the contracts (sections 4, 7 and 8). The code cites them by name.

- Messages between the watch and the Side Service: [SPEC.md](../spec/SPEC.md), "Messages"; DESIGN.md 8.1 and 8.2.
- Keys and the focus ring: [SPEC.md](../spec/SPEC.md), "Keys and gestures".
- Rows, confirm, PIN and results: [SPEC.md](../spec/SPEC.md), "Menu file", "Item screens"; DESIGN.md 8.5.
- Cache, age, strips, errors and the timed refresh: [SPEC.md](../spec/SPEC.md), "States and errors"; DESIGN.md 8.4 and 8.6.
- The card and the action screen: [SPEC.md](../spec/SPEC.md), "Shortcut card"; DESIGN.md 8.7.
- Setup and demo: [SPEC.md](../spec/SPEC.md), "Setup and demo"; DESIGN.md 8.10.

## Implementation notes

The facts below are in the code, not in the spec.

- **Message shapes** ([shared/messages.js](./shared/messages.js)). Every request has `params.ctx` = `{ src, wid, app, build }` ([shared/ctx.js](./shared/ctx.js)). The Side Service makes the headers `X-HA-Menu-Api`, `X-HA-Menu-App`, `X-HA-Menu-Device` and `X-HA-Menu-Watch` from it. A value that fails the format check of the integration is not sent.
  - `MENU` answers the integration `menu` answer, with `glyph` next to each icon and the `phone` block.
  - `STATES { rev }` answers `{ rev, chips, card, records, phone }`. A record replaces the old record of its item whole ([shared/list-model.js](./shared/list-model.js) `applyStates`).
  - `CALL { id, arev, request_id, on?, confirmed?, pin?, value?, option?, button? }` answers `{ ok, item, pending? }`.
  - `HISTORY { id }` answers the integration answer as it is. `DEMO { on }` writes the demo setting.
  - An error is a plain object `{ code, message, status?, demo }` with the extra fields of the code ([shared/errors.js](./shared/errors.js)), because an `Error` instance becomes `{}` in JSON.
- **Error mapping** ([shared/ha-client.js](./shared/ha-client.js) `errorOfAnswer`). 401 and 404 by the status only. Else the `code` of the body. Else the no-body table of DESIGN.md 4.6, "Mapping", for each kind of request. `BAD_BODY` only for a 2xx body that is not JSON.
- **Settings checks** ([shared/settings.js](./shared/settings.js) `settingsError`). Before a request goes to HA: no address or no token gives `NOT_SET_UP`, no address that is `http(s)://host[:port]` gives `BAD_ADDRESS` (if only one of the 2 addresses is valid, the app uses that one, and the Settings App shows a red line under the other one), and a token that is not a JWT of 3 parts gives `BAD_TOKEN`. The demo comes before these checks, so "Try the demo" works with no setup.
- **One address for the call.** `POST /call` goes to one HA address only: the address that answered last, else the first. The phone part never sends it again to the second address by itself. After a request that no address answers, the next `CALL` (also Retry on the card, with the same `request_id`) picks the address again with `GET /info`. If no address answers that in time, the call goes to the address that answered last. `budget_ms` is the rest of the 8 s of the watch, minus 1.5 s, from 1 s to 6.5 s.
- **Demo** ([shared/demo.js](./shared/demo.js)). A sample home in memory of the Side Service, with all 8 item types and the PIN `1234`. A call answers after 0.6 s. [../tests/sim_mock.mjs](../tests/sim_mock.mjs) serves the same home over HTTP for the simulator.
- **Reset cache.** The Settings App writes a new id to `resetCache`. The Side Service clears its memory (the good address, the demo state) and sends the id in `phone.reset`. The watch clears its cache for a new id ([shared/cache.js](./shared/cache.js) `switchOf`).
- **Support text** ([shared/support.js](./shared/support.js)). The Side Service writes it after each Test and each failed request. It is in English in all languages, and has no address, no token and no names.
- **Texts** ([shared/i18n.js](./shared/i18n.js)). The shared modules get a text function `t(key, vars)`. A text with a number has a variable in braces, for example `{n}`. `makeT` fills it in, because `getText` and `gettext` do not. [../tests/i18n.test.mjs](../tests/i18n.test.mjs) checks the keys and the texts of DESIGN.md 8.9 in both languages.
- **zml codes** ([shared/link.js](./shared/link.js)): 1 (shake timeout), 2 (Bluetooth closed) and 3 (app closed) give the strip "Phone unreachable". 4 (request timeout) gives "No answer", or "Phone unreachable" with no Bluetooth. If `connectStatus()` says true at a code 1, 2 or 3, the list page reads again at its next Bluetooth check (each 5 s), in the background: the strip stays until the answer.
- **Error to strip** ([shared/link.js](./shared/link.js)). `NETWORK` and a read `TIMEOUT` give "HA unreachable". `AUTH` and `BAD_TOKEN` give "Check the token". `NOT_SET_UP`, `BAD_ADDRESS`, `NOT_ALLOWED`, `NO_INTEGRATION`, `UPDATE_APP` and `UPDATE_INTEGRATION` have a strip each. A CALL with one of these errors, or with zml code 1, 2 or 3, is not a row error. A CALL `TIMEOUT` stays in its row, so a slow script does not block all rows.
- **Timed refresh** ([shared/refresh.js](./shared/refresh.js), [shared/list-controller.js](./shared/list-controller.js)). A background read shows its error only after 2 failures in a row. Two exceptions show at once: `STALE_MENU`, and an error that stops the refresh (no later read would show it). A background read shows no "Loading..." and no slow note. A foreground read asked while a background read waits makes that read a foreground read. Each good read writes the cache, so the card shows the new age.
- **Session** ([shared/session.js](./shared/session.js)). The menu, the link state and the clock of the CALL answers are in the app `globalData`, so all pages share them. The first page of an app session (also a page that the card opened) boots them from the cache. A CALL answer of any page goes into the menu and the cache.
- **List pages** ([shared/list-controller.js](./shared/list-controller.js)). The first read of an app session is `MENU`, later reads are `STATES`. `NOT_SET_UP` with no cache replaces the list page with the "Not set up" page (`replace`, so BACK closes the app). The ring stays on its item when the rows are built again (a row above it hides or shows). An `app` row calls `launchApp` in `try` / `catch`; a failure shows "not available on this watch" for 3 s in the note line. `checkSystemApp` is not used: its return value is not known.
- **Home chips** ([shared/list-geometry.js](./shared/list-geometry.js) `layoutChips`). A chip is its text width plus 50 px; the line is 400 px; the first chip that does not fit ends the line. The panel preview of the integration uses the same numbers, and [../tests/key-nav.test.mjs](../tests/key-nav.test.mjs) checks the same cut. The watch measures the text with `getTextLayout`, the panel estimates it, so a chip near the end of the line can differ.
- **Item screens** ([shared/item-screen.js](./shared/item-screen.js)). Each press is a row of [shared/row-actions.js](./shared/row-actions.js), so the confirm, the PIN, the hold, 428, 429, pending and exit work as on a list row. A row carries its field (`button`, `value`, `option`, `pin`) in `params`. Each cover button has its own key (`<id>:<button>`), so a confirm armed on "open" is not the second tap of "close", and the hold is for each button. After `STALE_MENU` an item screen and the card action screen read `MENU` once. After a `pending` answer, the cover, level and select screens read `STATES` once when "sent" ends; the PIN pad does not, because it goes back and the list reads. The PIN pad ages a cached `pin_locked` by the age of the states (`link.at`), because the card opens it with no read. The level screen sends only a known or a changed value. The history bars are `FILL_RECT` widgets: `HISTOGRAM` takes a number for each column, so it cannot leave a `null` step empty.
- **PIN pad**. The router params are `{ id, key, button, confirmed }` (`pinPageOf`). A wrong PIN clears the digits and the screen stays; a lock, another error, or "unchanged" shows its text for 3 s, then the screen goes back; a good result shows "done", then goes back (with `exit`: the watch face). Each OK sends a new `request_id`. A PIN tile of the card opens the pad with `confirmed: false`; a 428 then asks for one more OK.
- **Card texts** ([shared/card-texts.js](./shared/card-texts.js)). The card uses `getText`, with a table for the language of `getLanguage()` (2 en-US, 32 sk-SK) when `getText` gives nothing. [../tests/card-texts.test.mjs](../tests/card-texts.test.mjs) checks that the table equals the `.po` files.
- **Haptics and screen-on** ([page/common/app-session.js](./page/common/app-session.js)). The buzz is `VIBRATOR_SCENE_SHORT_MIDDLE` for a good result and `VIBRATOR_SCENE_DURATION` for an error, only with the phone option on. With the screen-on option, each page calls `setPageBrightTime` and `pauseDropWristScreenOff` (5 min) at build and after a key or a tap, at most once each 60 s. A redraw with no key and no tap applies them only when the option became true (the first answer), so the screen turns off 5 min after the last key or tap. The doc pages of these APIs name no permission code, so `app.json` has none for them.
- **Keys** ([shared/key-nav.js](./shared/key-nav.js)). At an end, a click of UP or DOWN takes the focus ring round to the other end. A held UP or DOWN moves the ring each `FAST_MS` (150 ms) and stops at an end.
- **Row constants** ([shared/row-actions.js](./shared/row-actions.js)): `CONFIRM_MS` (3 s), `DRAG_PX` (a scroll of more than 12 px cancels a confirm), `DRAG_TAP_GUARD_MS` (a touch tap less than 0.3 s after a drag is ignored), `NO_ANSWER_HOLD_MS` (10 s, the default of `opts.hold_ms`), `EXIT_MS` (1 s). The app session keeps the hold of each row (`st.holds`: the times and the error, no call params), so a new page shows the row as "No answer" and sends nothing until the hold ends. After the page is destroyed, no answer and no timer acts on the screen. Only the new record of a CALL that was still sending goes into the menu and the cache.
- **Cache** ([shared/cache.js](./shared/cache.js)). One `localStorage` key, `ha-menu.cache`, holds `{ v: 2, at, build, reset, menu }` as one JSON string. A broken or old cache is no cache. `at` is the time of the last full good answer: a CALL result keeps `at`.
- **Test button** ([shared/settings-test.js](./shared/settings-test.js)). The Settings App writes a new id to `testRequest`. The Side Service (`onSettingsChange`, also at its start) runs the test once per id and writes `testResult` = `{ id, ok, result }`. `result` is data (codes and values), and the Settings App makes the text in the language of the phone. An edit of an address, the token or the demo option sets `testRequest` to empty, so the page does not show the old result. `statusView` gives the status line at the top of the page.
- **app.json target.** The target is named `default.r`. With `deviceSource` entries, `zeus build` reads the assets from `assets/<target name>/` and does not add the `.r` of `st` (seen in the build: it looked for `assets/default/icon.png`). It also copies a folder `assets/default/` a second time into the package. So the target name is the folder name `default.r`.

### Timeouts

The names are in [shared/messages.js](./shared/messages.js) and [shared/ha-client.js](./shared/ha-client.js).

| Where | Time | What happens |
|---|---|---|
| Side Service, one read fetch | 4 s | No answer: the next HA address. The client has its own timer and also passes `timeout` to `fetch` (not verified that the phone uses it). |
| Side Service, all reads of one request | 9 s | MENU and STATES answer before 9 s, also with both addresses dead ([timeouts.test.mjs](../tests/timeouts.test.mjs)). After one failover, reads try the address that answered first. |
| Watch, MENU or STATES | 10 s | The reason shows. |
| Watch, MENU, STATES or HISTORY (zml timeout) | 15 s | The read ends with zml code 4. |
| Watch, CALL | 8 s | "No answer". |
| Side Service, latest start of `POST /call` | 2 s after the CALL came | 8 s minus the zml shake (5 s, zml 0.0.38) minus 1 s for Bluetooth (an assumption). Later: no POST, error `TIMEOUT`. |
| Side Service, `POST /call` | 7 s | Error `TIMEOUT` ("No answer"), never `NETWORK`, and never the second address. HA answers by `budget_ms` (at most 6.5 s), with `pending` if the action still runs. The `timeout` field of this fetch is 7 s + 3 s (`SERVICE_FETCH_EXTRA_MS`): the simulator fetch rejects at its `timeout`, a little before the client timer, and a rejection reads as `NETWORK` (seen in the simulator). |
| Watch, timed refresh | 8 s after the answer of the last read | `REFRESH_MS`. |

## Build

```sh
cd watch-app/app
npm install          # once, and after a change to package.json
npx zeus build       # writes dist/<appId>-HA_Menu-<version>-<time>.zab
```

`zeus build` needs network access (it gets the device list). The `.zab` holds `.ip-package`, a zip of all source files here. Never put a token into a source file.

Do not run `zeus dev` with logs or scratch files in this folder: it rebuilds on each file change. Put them in a folder outside the repository, for example `$HA_MENU_DEV`.

## Test

```sh
cd watch-app/app
npm test             # node --test ../tests/*.test.mjs
```

The tests are in [../tests/](../tests/), outside the Zeus project:

- [*.test.mjs](../tests/): Node built-in test runner. They use only local mocks, never a real HA.
- [docs.test.mjs](../tests/docs.test.mjs): checks the doc rules of [../CLAUDE.md](../CLAUDE.md), "Doc rules", and the spec citations in the code.
- [fixtures/answers.mjs](../tests/fixtures/answers.mjs): the JSON examples of DESIGN.md sections 4 and 7 (info, menu, states, call, history). They are the contract with the integration.
- [fake_clock.mjs](../tests/fake_clock.mjs): a fake clock (`setTimeout`, `clearTimeout`, `now`) for the timeout tests.
- [po.mjs](../tests/po.mjs): the text function `t` made from the `.po` files.
- [mock_ha.mjs](../tests/mock_ha.mjs): a local mock of the 5 endpoints of the integration. It needs the token, records each request with its headers, and answers from the fixtures or from test functions. Run it alone with `node ../tests/mock_ha.mjs [port] [token]`.
- [zepp_fetch.mjs](../tests/zepp_fetch.mjs): wraps the Node `fetch` in the shape of the Side Service `fetch` (`{ url, method, headers, body }` to `{ status, body }`).
- [pages.test.mjs](../tests/pages.test.mjs): a smoke test of the real page files and the card. [zos_stub/](../tests/zos_stub/) gives stubs of the `@zos` modules and of `BasePage` (module hooks); the requests go to the Side Service handler in demo mode. It finds bad imports and broken wiring. It does not check the look: the simulator and the watch do that.
- [setting-page.test.mjs](../tests/setting-page.test.mjs): the real page of the Settings App, with stubs of its page functions. It checks the red line under a bad address.

## Simulator

The general setup: the Zepp OS Simulator runs on a PC (`<pc-address>`), and `zeus dev` runs on a machine on the same LAN (`<vm-address>`), with the code and the `zeus login`. See the Zepp OS docs for the simulator and the Developer Bridge.

The link between them is the direct port 7650 of the simulator, carried by an SSH reverse tunnel. On the PC, keep this session open while you work:

```sh
ssh -R 7650:127.0.0.1:7650 <user>@<vm-address>
```

`zeus dev` then reaches the simulator on `127.0.0.1:7650` of `<vm-address>`. The Developer Bridge did not reach the simulator in this setup (seen in the simulator).

1. Start the fake HA ([sim_mock.mjs](../tests/sim_mock.mjs)). Never point the simulator at a real HA: a tap in the simulator can open a door.
   ```sh
   HOST=0.0.0.0 node watch-app/tests/sim_mock.mjs 8123     # from the repository root
   ```
   If the test HA of [../../dev/](../../dev/README.md) also uses port 8123 on that machine, stop it first (`dev/hass.sh stop`), or give `sim_mock.mjs` another port and use that port in steps 2 and 4.
   It answers from the demo home of [shared/demo.js](./shared/demo.js). `SLOW_CALL=12000` makes it answer each call after 12 s (a test of "No answer"). It prints each request with its time: that is the only log of the Side Service on the VM.
2. Open port 8123 for the Windows PC only: `ufw allow from <pc-address> to any port 8123 proto tcp`. Remove the rule after the test: `ufw delete allow from <pc-address> to any port 8123 proto tcp`.
3. Start one `zeus dev` (from `watch-app/app`, log outside the project):
   ```sh
   script -qfc './node_modules/.bin/zeus dev -t "Amazfit T-Rex 3 Pro (48mm)"' "$HA_MENU_DEV/zeus-dev.log"
   ```
4. In the Settings App of the simulator: the HA address `http://<vm-address>:8123` (the LAN address of the machine that runs the fake HA), and the test token `TEST_TOKEN` of [fixtures/answers.mjs](../tests/fixtures/answers.mjs).

Facts seen in the simulator:

- The Side Service of the simulator cannot reach `127.0.0.1` of the Windows PC. Its fetch hangs with no error, and the watch shows "Telefón nedostupný" or "Bez odpovede". An SSH `-L 8123:...` forward does not help. Use the LAN address of the VM (step 1 to 4).
- Run one `zeus dev` only. Before you start one, check with `ps -eo pid,cmd | grep bin/zeus`. Two of them rebuild into the same `dist/` at each change, and one build fails with `ENOENT`.
- `zeus dev` stops when the simulator disconnects (for example, when the operator restarts the SSH session). Then start it again.
- Each start of `zeus dev` rewrites `.gitignore` in this folder with its default list. That list ignores the tracked `package-lock.json`, and `deploy.py` then refuses to install (`uncommitted changes`). Do not commit the change. Restore the file: `git checkout -- watch-app/app/.gitignore`. `zeus dev` does not watch `.gitignore`, so a restore does not start a rebuild.
- If the fake HA gets no request at all after the app starts (the Side Service hangs), only a full restart of the simulator helps.
- The simulator Console log does not reach the VM. The operator copies the lines (`ha-menu` is the log tag).
- Do not stop processes with `pkill -f <pattern>` from the agent shell: the pattern also matches the shell itself, and the shell dies (exit code 144). Use the PID.
