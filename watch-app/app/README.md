# HA Menu -- Zeus project

The code of HA Menu, a Zepp OS mini app (`appType: app`) for the Amazfit T-Rex 3 Pro (48mm). The specification is [../spec/SPEC.md](../spec/SPEC.md). Milestone: M3 "Actions" (built, not run in the simulator yet).

## Layout

| Path | Part | What |
|---|---|---|
| [app.json](./app.json) | all | App config: target `default`, platform `{"st": "r", "dw": 480}`, API `4.0` / `4.0` / minVersion `4.2`. appId `1139344` (registered by the operator). |
| [app.js](./app.js) | Device App | `App(BaseApp(...))`. zml needs it for messaging. |
| [page/home/index.page.js](./page/home/index.page.js) | Device App | Home screen (screens.json "home"). |
| [page/group/index.page.js](./page/group/index.page.js) | Device App | Group screen (screens.json "group"), with a back button in the title. The router params carry the group path. |
| [page/common/list-page.js](./page/common/list-page.js) | Device App | The page logic of both screens: MENU, STATES and CALL requests, the menu in `globalData`, a tap on a row, the buzz (`Vibrator`), the animation interval, errors on the screen. |
| [page/common/list-view.js](./page/common/list-view.js) | Device App | The widgets: title, note line, status text, a `VIEW_CONTAINER` with one `BUTTON` per row, the confirm fill (`FILL_RECT`) and the result border (`STROKE_RECT`) of each row, the spinner and the countdown ring (`ARC`), the focus ring (`STROKE_RECT`). |
| [page/common/keys.js](./page/common/keys.js) | Device App | `onKey`: maps the key constants to [shared/key-nav.js](./shared/key-nav.js). |
| [app-side/index.js](./app-side/index.js) | Side Service | Answers the watch requests. All HTTP calls to HA. |
| [setting/index.js](./setting/index.js) | Settings App | HA address, second HA address, token, menu address. |
| [shared/](./shared/) | all | Pure logic, plain ES modules, no `@zos` imports. Node tests run it. |
| [assets/default.r/icon.png](./assets/default.r/icon.png) | all | App icon. |
| [assets/default.r/icons/](./assets/default.r/icons/) | Device App | Row icons (also the black icons of a confirm row), lead icons, toggle pills, check and x, `>` and `<`. [../tools/make_icons.py](../tools/make_icons.py) makes them from the shapes of the spec page. Do not edit them by hand. |

[shared/](./shared/):

| File | What |
|---|---|
| [menu.js](./shared/menu.js) | Parses `menu.json`, gives each item its path (`"0"`, `"4/2"`), finds an item by path, makes the `MENU` answer. |
| [states.js](./shared/states.js) | The one-request state template (SPEC.md, "One request for all states"), its result, the state records. |
| [emoji.js](./shared/emoji.js) | Removes emoji from a state text; the lock, open lock and pause emoji give a lead icon and a color. |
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
| [messages.js](./shared/messages.js) | Message names, answer shapes and the request timeouts. |

Messages (details in [shared/messages.js](./shared/messages.js)):

- `{ method: "MENU" }`: one `GET` of `menu.json` and one `POST /api/template`. Answer: `{ title, items: [{ path, name, type, icon, state?, color?, lead?, on?, confirm?, title?, items? }], error? }`. `error` is set when the template failed: the rows come with no state.
- `{ method: "STATES" }`: one `POST /api/template`. Answer: `{ states: { <path>: { state, color?, lead?, on? } } }`.
- `{ method: "CALL", params: { path } }`: the Side Service finds the item by `path` in its own copy of `menu.json`, sends one `POST /api/services/<domain>/<service>` with the `data` of the item (a toggle: `<domain>.toggle` with `entity_id`), then reads the state of the item again with a template of this item only. Answer: `{ ok: true, item }` (`item` is `null` if the item has no state or the read failed). The service call goes to one HA address only: the address that answered last, else the first. It is never sent again to the second address.
- An error is a plain object `{ code, message, status? }`. The watch never sends service names: it sends only the `path`.
- The MENU items have `action: true` when a tap sends `CALL`, and `confirm` with the confirm text.

Keys (SPEC.md, "Keys and gestures"): UP and DOWN move the focus ring (the first press puts it on the first row; at an end it goes round; held, it moves fast and stops at the end). SELECT acts on the row with the ring as a tap. SELECT held sends `STATES`. BACK keeps the system default. A tap and SELECT act the same (shared/row-actions.js):

- Each tap buzzes. A group row opens the group screen. A row with no action does nothing more.
- A `confirm` row (the door): the first tap fills the row with the accent, shows "Ťukni znova", the confirm text and a 3 s countdown ring. A second tap 0.6 s to 3 s later sends `CALL`. A tap on another row, a scroll of more than 12 px, a key move of the ring or the end of the 3 s cancels with no call. A tap before 0.6 s is ignored.
- Other rows: a spinner and "posielam..." (a toggle moves its pill at once), then a check, a green border and "hotovo" for 2 s with a short buzz, then the new state. An error ("Chyba: HTTP 500", "Bez odpovede" after 8 s, ...) has a red border and a long buzz, and stays until the next refresh or tap. A toggle that comes back with its old state shows "nezmenené" in the same way.
- Rows work in parallel. A row that is sending ignores a new tap.
- A touch tap less than 0.3 s after a drag of the list is ignored.
- After the page is destroyed, no answer and no timer acts.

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
- [mock_ha.mjs](../tests/mock_ha.mjs): a local mock of HA. It serves `fixtures/menu.json`, needs the token for `/api/*`, records each call, and answers `/api/services/*` from a test function. Every test of a service call uses it, never the live HA. Run it alone with `node ../tests/mock_ha.mjs [port] [token]`.
- [zepp_fetch.mjs](../tests/zepp_fetch.mjs): wraps the Node `fetch` in the shape of the Side Service `fetch` (`{ url, method, headers, body }` to `{ status, body }`).
- [fixtures/menu.json](../tests/fixtures/menu.json): a copy of the live `menu.json`.
- [live_menu_check.mjs](../tests/live_menu_check.mjs): a read-only check against the live HA (one GET of `menu.json`, no token). It is not part of `npm test`. Run it by hand: `node ../tests/live_menu_check.mjs`.
- [live_states_check.mjs](../tests/live_states_check.mjs): a read-only check of the state template against the live HA (one GET of `menu.json`, one `POST /api/template`; any other request is blocked). It reads the token from the environment only: `node --env-file=<file with HA_TOKEN> ../tests/live_states_check.mjs`. Not part of `npm test`.

## Before an install on a watch

The appId in [app.json](./app.json) is `1139344`, registered by the operator. Only `zeus build` was run for M1, M2 and M3. The simulator, the bridge and the watch are not tested. The state template was run once against the live HA (2026-12-02): 7 values, valid JSON.
