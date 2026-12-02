# HA Menu -- Zeus project

The code of HA Menu, a Zepp OS mini app (`appType: app`) for the Amazfit T-Rex 3 Pro (48mm). The specification is [../spec/SPEC.md](../spec/SPEC.md). Milestone: M1 "Skeleton".

## Layout

| Path | Part | What |
|---|---|---|
| [app.json](./app.json) | all | App config: target `default`, platform `{"st": "r", "dw": 480}`, API `4.0` / `4.0` / minVersion `4.2`. appId `1139344` (registered by the operator). |
| [app.js](./app.js) | Device App | `App(BaseApp(...))`. zml needs it for messaging. |
| [page/home/index.page.js](./page/home/index.page.js) | Device App | Home screen: the menu title and the item names in a `SCROLL_LIST`. |
| [page/home/index.page.r.layout.js](./page/home/index.page.r.layout.js) | Device App | Positions, colors and the `SCROLL_LIST` row types for the round 480 x 480 screen. |
| [app-side/index.js](./app-side/index.js) | Side Service | Answers the watch requests. All HTTP calls to HA. |
| [setting/index.js](./setting/index.js) | Settings App | HA address, second HA address, token, menu address. |
| [shared/](./shared/) | all | Pure logic, plain ES modules, no `@zos` imports. Node tests run it. |
| [assets/default.r/icon.png](./assets/default.r/icon.png) | all | App icon. |

[shared/](./shared/):

| File | What |
|---|---|
| [menu.js](./shared/menu.js) | Parses `menu.json`, gives each item its path (`"0"`, `"4/2"`), finds an item by path, makes the `MENU` answer. |
| [url.js](./shared/url.js) | Joins the HA address and a path. The list of HA addresses to try. |
| [settings.js](./shared/settings.js) | Settings keys and defaults (SPEC.md, "Settings (phone)"). |
| [ha-client.js](./shared/ha-client.js) | HTTP calls to HA. Takes the fetch function as a parameter. |
| [side-handler.js](./shared/side-handler.js) | The request handler of the Side Service (method `MENU`). |
| [list-model.js](./shared/list-model.js) | The rows of one screen, and the `SCROLL_LIST` data for them. |
| [texts.js](./shared/texts.js) | Watch texts (Slovak) and the text for each error code. |
| [errors.js](./shared/errors.js) | Error codes. Errors are plain objects, so they survive JSON. |
| [messages.js](./shared/messages.js) | Message names and the request timeout. |

Messages: the watch sends `{ method: "MENU" }`. The Side Service answers `{ title, items: [{ path, name, type, title?, items? }] }`, or rejects with `{ code, message, status? }`. The watch never sends service names: later milestones send only the `path`.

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
- [mock_ha.mjs](../tests/mock_ha.mjs): a local mock of HA. It serves `fixtures/menu.json`, needs the token for `/api/*`, and records each call. Run it alone with `node ../tests/mock_ha.mjs [port] [token]`.
- [zepp_fetch.mjs](../tests/zepp_fetch.mjs): wraps the Node `fetch` in the shape of the Side Service `fetch` (`{ url, method, headers, body }` to `{ status, body }`).
- [fixtures/menu.json](../tests/fixtures/menu.json): a copy of the live `menu.json`.
- [live_menu_check.mjs](../tests/live_menu_check.mjs): a read-only check against the live HA (one GET of `menu.json`, no token). It is not part of `npm test`. Run it by hand: `node ../tests/live_menu_check.mjs`.

## Before an install on a watch

The appId in [app.json](./app.json) is `1139344`, registered by the operator. Only `zeus build` was run for M1. The simulator, the bridge and the watch are not tested.
