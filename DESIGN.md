# HA Menu integration -- design

This file is the binding design of HA Menu release 1. It is the contract between 3 parts: the Home Assistant integration `ha_menu`, the HA page (the panel), and the watch app with its Side Service. Three builders work in parallel from this file only. If this file and a design canvas board disagree, this file wins (section 16).

**Labels.** A claim about HA, HACS or Zepp OS has a label and a source:

- "read": the source file or the doc was read. HA source paths are in the installed `homeassistant` 2026.11.2 package of the test venv, `$HA_MENU_DEV/venv/lib/python3.14/site-packages/homeassistant/`, written below as `ha/...`.
- "summary": a research report summarized the source. The reports: `ha-integration.md`, `zeppos.md`, `current.md`, `amazha.md`, `other-apps.md`, the proposal `design.md` and its review `critique.md`. These reports are not in the repository.
- "inferred": a conclusion. A builder checks it with a test.

**Status words** (ha-app doc rules): planned, built, verified. Each feature in this file is planned.

**Rules for all builders.**

- Never call the live HA. Use the test HA on `127.0.0.1` (port 8123, section 15.4) (start and stop: `dev/hass.sh`, only by the orchestrator, section 15.4; admin token in `$HA_MENU_DEV/test-token`).
- The watch sends only an item id. The integration takes the action and its data from the stored menu.
- The phone endpoints never accept template text.
- Each name in section 2 means one thing. Use it in code, in tests and in texts.

---

## 1. Scope

Release 1 has all features below. Part: I = integration backend (builder 1), P = HA panel (builder 2), W = watch app, S = Side Service and Settings App (builder 3).

### 1.1 Foundation

| Id | Feature | Part | Where |
|---|---|---|---|
| F1 | The menu is stored in HA, with import and export as a JSON file. | I, P | 6, 5.2, 6.9 |
| F2 | 5 phone HTTP endpoints with a Bearer token. The public `/local/garmin/menu.json` goes away. | I, S | 4 |
| F3 | HA renders each template of each item alone. One bad template breaks one row. | I | 7 |
| F4 | An action runs by item id. HA checks the item, the confirm rule and the PIN, then calls the action with the context of the phone user. | I, S | 4.6 |
| F5 | The HA page: item list, item editor with pickers and live preview, watch preview. | P | 11 |
| F6 | Config flow (one entry), options, diagnostics. | I | 5.2, 13, 15.1 |
| F7 | Packaging (HACS layout, brand, translations) and tests on HA 2026.11.2. | I, P | 15 |

### 1.2 Easy wins

| Id | Feature | Part | Where |
|---|---|---|---|
| E1 | Timed refresh: `STATES` 8 s after each answer while a list shows. It stops after 401, 403, 404 and an API error. | W | 8.4 |
| E2 | Clear setup errors: not set up, wrong address, integration missing, update needed, bad token, user not allowed. Empty default address. | S, W | 8.3, 8.6 |
| E3 | The user picks the 3 card tiles on the HA page. | I, P, W | 6.2, 8.7 |
| E4 | Confirm only when a template is true. Confirm also works on a toggle. | I, P, W | 6.4, 4.6 |
| E5 | Hidden items: the integration does not send them. | I, P | 7.3 |
| E6 | Info rows, and a state line on every row type. | I, W | 6.3, 7.1 |
| E7 | Go to the watch face after a good result (`exit`). | I, P, W | 8.5 |
| E8 | The event `ha_menu_action` after each call. | I | 4.6 |
| E9 | API version check between the integration and the app. | I, S | 14 |
| E10 | Haptics option, off by default, a buzz only on the result. | S, W | 8.8 |
| E11 | Screen-on option, off by default. | S, W | 8.8 |
| E12 | Support text: in the HA diagnostics, on the Watches tab, and as a text field in the Settings App. | I, P, S | 13, 12, 8.3 |
| E13 | "Add from an area": a dialog that makes a group from the entities of an area. | I, P | 5.3, 11.6 |

### 1.3 Template features

| Id | Feature | Part | Where |
|---|---|---|---|
| T1 | State line from any template. | I | 7 |
| T2 | Color and mark from a `states` map or a `color` template. There is no emoji rule: an emoji in a text gives the save warning `emoji` (6.4). | I | 7.2 |
| T3 | Confirm condition as a template (`confirm.when`). | I, P | 6.4 |
| T4 | Action data as templates, rendered at call time. | I | 4.6 |
| T5 | Up to 3 home chips from templates, on the watch home screen. | I, P, W | 6.2, 8.5 |
| T6 | Card title from a template, shown with its age. | I, P, W | 6.2, 8.7 |
| T7 | `visible` template: the watch hides the row while it is false. | I, W | 7.3 |
| T8 | Icon from a template. Only names in the app font. | I, P | 7.4 |

### 1.4 Medium features

| Id | Feature | Part | Where |
|---|---|---|---|
| M1 | English and Slovak texts on the watch, in the Settings App, in the panel and in the integration. | all | 8.9, 11.1, 15.1 |
| M2 | Demo mode, only by an explicit action. | S, W | 8.10 |
| M3 | Cover screen: open, stop, close. | I, W | 6.3, 8.5 |
| M4 | Level screen (type `level`): UP and DOWN change the value, SELECT sends it. | I, W | 6.3, 8.5 |
| M5 | Select list (type `select`). | I, W | 6.3, 8.5 |
| M6 | Sensor history: 6 h of bars for an info item with `history: true`. | I, S, W | 4.7, 8.5 |
| M7 | Open a watch app (type `app`). | I, P, W | 6.3, 8.5 |
| M8 | PIN per item. Mode `check` (HA Menu checks the PIN) and mode `code` (the code goes to the action, for an alarm panel). | I, P, W | 6.5, 4.6 |

**Not in scope:** M9 (a second card), and all of design.md section 2.5 (L1 to L9: 1-tap card send, watch sensors, notifications, camera, live area groups, OAuth, face states, more watch models, hold action). Voice input is not in scope.

### 1.5 Critique fixes

Each fix of the review `critique.md` (a research report, not in the repository) and the section that applies it.

| Fix | What this design does | Section |
|---|---|---|
| I1 | `app.json` `platforms` lists the `deviceSource` values of the 13 round 480 x 480 watches, each with `st` and `dw`. `apiVersion` agrees with `minVersion`. | 8.11 |
| I2 | No demo by itself. "Not set up" screen with "Try the demo". A demo line on every screen and on the card. An address turns demo off. | 8.10 |
| I3 | The watch keeps its no-call hold. The integration adds a per-item in-flight guard (taken before any await, with a maximum life; a cover `stop` has its own guard) and `request_id` replay. | 4.6, 8.5 |
| I4 | Background read: no clear of results, no cancel of a confirm, a strip only after 2 failures, next read 8 s after the answer, a CALL answer wins over an older STATES answer, stop on 401, 403, 404. | 8.4 |
| I5 | The watch uses the new type names directly. No mapping layer. | 6.3, 8 |
| I6 | A per-domain toggle table. A separate `level` type. | 6.6 |
| I7 | "Make a watch token" button. Exact HA auth calls. | 9.3 |
| I8 | A spike of `ha-selector` in the panel first. A defined plain-field fallback. | 11.2 |
| I9 | The release cut: section 1. | 1 |
| I10 | `api` and `api_min`. The Side Service sends its API version and the watch model in headers. Integration first. | 14 |
| I11 | Retry with the same `request_id`; Reset cache; build id check on the card; token character check; Test shows both addresses; alarm code through the PIN pad (only a wrong-code error counts for the lockout). | 8.3, 8.6, 8.7, 6.5 |
| I12 | Template time check on save. A shared cache of rendered records for 2 s. | 7.5 |
| N1 | Rendered states can show more than `/api/states` only with a custom policy. An empty allowed list means no phone access. | 9.1, 9.2 |
| N2 | Tile ids: refuse hidden and missing ids, allow a child, draw a `visible: false` tile grey. | 6.2, 8.7 |
| N3 | `CALL` compares the action hash of the item (`arev`), not the menu `rev`. | 2, 4.6 |
| N4 | Device model and watch key in headers, with a format check. The privacy text names them. | 4.1, 14.3 |
| N5 | Row limits: a warning at 30 rows in one list, a refusal at 40. | 6.7 |
| N6 | Voice is not in scope (it is not documented for this watch). | 1.4 |
| N7 | `exit` is tested from the list and from the card. | 8.5 |
| N8 | Store formats: 360 x 360 PNG screenshots from the demo, 240 x 240 icon, privacy text. | 14.3 |
| N9 | `manifest.json` has `integration_type`. | 15.1 |
| N10 | The HACS action checks the core domain clash and `brand/`. | 14.3 |
| N11 | A 428 on the card asks for one more tap. | 8.7 |
| N12 | No clipboard: the support text is in HA and in a multiline text field. | 8.3, 13 |
| N13 | The watch preview and the card tab are in F5 and in scope. | 11 |
| N14 | The token button replaces the manual login steps. | 9.3 |
| N15 | The Settings App follows the phone language. | 8.9 |
| N16 | `/call` has a time budget and a `pending` answer. | 4.6 |

---

## 2. Names

One word, one meaning. These names are the same in the JSON, in the code and in the tests.

| Name | Meaning |
|---|---|
| menu | The stored JSON object of section 6. One menu for each HA. |
| item | One entry of `items` (top level or inside a group). |
| `id` | The id of an item or a chip. 6 characters `[a-z0-9]`, made by the panel, by "Add from an area", or by the import for a duplicate id, never changed. The watch, the cache, the card and `CALL` use it. The wire field `path` goes away. |
| `rev` | The menu revision: the first 12 hex characters of SHA-256 over the canonical JSON of the menu (section 6.8). A new save gives a new `rev`. `STATES` compares it. |
| `arev` | The action revision of one item: the first 8 hex characters of HMAC-SHA256, with the key of the installation, over the canonical JSON of the action fields of the item (section 6.8). `CALL` compares it. A change of a name or a template does not change it. |
| record | The rendered state of one item (section 7.6). |
| phone user | The HA user of the Bearer token of the phone. |
| allowed users | The list of HA user ids that may use the phone endpoints (option `allowed_users`). |
| watch key | 8 hex characters: FNV-1a 32 bit of `getDeviceInfo().uuid`, made on the watch. It separates 2 watches of one user. It is not the uuid. |
| `request_id` | The id of one user action on the watch (section 4.6). A retry sends the same id. |
| hold | The time after "no answer" in which the watch sends no new call of the same item. Option `hold_s`, default 10 s, sent to the watch in `opts.hold_ms`. |
| in-flight guard | The integration refuses a second call of an item while a call of it runs, for at most the deadline of that call plus 30 s. A cover call with `button: "stop"` has its own guard (section 4.6 step 8). |
| toggle wait | After the action of a toggle, the integration waits for the entity to leave its old state. Option `toggle_wait_s`, default 2 s. |
| budget | The time that `/call` may use, sent by the Side Service in `budget_ms`. |
| demo | A sample home that the Side Service answers from. No call leaves the phone. |
| Side Service | The phone part of the app (`watch-app/app/app-side/`). |
| Settings App | The settings page of the app in the Zepp phone app (`watch-app/app/setting/`). |
| panel | The HA sidebar page "HA Menu". |

---

## 3. Architecture

```
Watch app  --BLE (zml)-->  Side Service (Zepp phone app)  --HTTPS fetch-->  HA: ha_menu integration
pages, cache, card         2 addresses, timeouts,                          store, render, actions,
keys, i18n                 glyph map, demo data                            phone views, websocket, panel
                           Settings App: addresses, token, options
```

### 3.1 Parts and builders

| Part | Builder | Does | Does not |
|---|---|---|---|
| Integration backend (`custom_components/ha_menu/`, Python) | 1 | Stores and validates the menu. Renders each item. Runs the action by id with the checks of section 4.6. Serves the phone views (section 4), the websocket commands (section 5), the panel files, the config flow, the options, the diagnostics, the import and export file, the token button, the Watches records, the PIN store. | Draw anything. Accept template text from the phone. |
| Panel (`custom_components/ha_menu/frontend/`, plain JS ES modules, no build step) | 2 | The 4 tabs of section 11. It talks only to the websocket commands of section 5 and to the core command `render_template`. | Call the phone views. Hold menu logic that the backend does not check again. |
| Side Service and Settings App ([app-side/](watch-app/app/app-side/), [setting/](watch-app/app/setting/), [shared/](watch-app/app/shared/)) | 3 | Calls the phone views on 1 of 2 addresses with the timeouts of section 4.2. Adds the glyph code point to each icon name. Answers from the demo data in demo mode. Gives the phone options to the watch. | Parse a menu, render templates, apply emoji or icon rules. These files go away: `shared/menu.js` (parse), `shared/states.js`, `shared/emoji.js`, `shared/actions.js`, the rules of `shared/icons.js`. |
| Watch app ([page/](watch-app/app/page/), [app-widget/](watch-app/app/app-widget/), [shared/](watch-app/app/shared/)) | 3 | Draws the rows, chips, the card and the new screens. Keeps the cache. Timed refresh. Confirm, hold, PIN pad, level, select, cover, history, app launch. | Talk to HA. |

### 3.2 The contracts between builders

| Contract | Between | Section |
|---|---|---|
| Phone HTTP API | 1 and 3 | 4 |
| Websocket API | 1 and 2 | 5 |
| Stored menu schema | 1, 2 (and the import file) | 6 |
| Record and MENU answer | 1, 2 (preview), 3 | 7.6, 8.1 |
| Watch messages (zml) | inside 3 | 8.2 |

Each builder makes the JSON examples of this file into test fixtures of its own. A builder does not wait for another builder: the examples are the contract.

### 3.3 Data flow

1. The watch opens a page. The first page of an app session sends `MENU`. Later pages, SELECT held and the timed refresh send `STATES`.
2. The Side Service calls `GET /api/ha_menu/menu` or `GET /api/ha_menu/states`.
3. The integration renders the records (from its 2 s cache, section 7.5) and answers.
4. The Side Service adds `glyph` to each icon and the `phone` block (section 8.1), and answers the watch.
5. A tap sends `CALL`. The Side Service calls `POST /api/ha_menu/call`. The integration checks, runs, waits for a toggle, and answers with the new record.

---

## 4. Phone HTTP API

### 4.1 Common rules

- **Base path:** `/api/ha_menu/`. Views are `HomeAssistantView` with `requires_auth = True` (default) (read, `ha/helpers/http.py` lines 136 and 137).
- **Auth:** `Authorization: Bearer <token>`. HA itself answers 401 before the view runs when the token is missing or bad (read, `ha/helpers/http.py` lines 62 to 73: `if view.requires_auth and not authenticated` raises `HTTPUnauthorized`). That 401 has no JSON body of HA Menu. The Side Service classifies 401 by status only.
- **Not installed:** if the integration is not installed, HA has no route and answers 404 (inferred). aiohttp cannot remove a route: after an unload, an old view stays and still answers, and a second `register_view` adds a second resource with the same path behind the first (read, `aiohttp/web_urldispatcher.py` lines 1143 to 1155: `add_resource` reuses only the last resource). So:
  - `async_setup_entry` registers the 5 views and the websocket commands once per HA run, with the guard flag `hass.data[DOMAIN]["registered"]`.
  - Each request reads the current runtime data (the loaded entry in `hass.data[DOMAIN]`), not data held by the view object.
  - If no entry is loaded, each view answers 404 `{"code": "not_installed"}`, and each websocket command sends the error `not_found` with the message "not_installed".
  - The Side Service classifies any 404 on `/api/ha_menu/*` by status only as `NO_INTEGRATION`. A view of HA Menu answers 404 only as `not_installed`. An unknown or hidden item gets 410.
- **Allowed users:** each view except `info` answers 403 `not_allowed` when the phone user is not in the allowed users (section 9.2).
- **Request headers** (the Side Service sends them on every request; the integration accepts a request without them, as `api` 1 and an unknown watch):

| Header | Value | Example |
|---|---|---|
| `X-HA-Menu-Api` | The API version of the app, an integer | `1` |
| `X-HA-Menu-App` | The app version name | `1.0.0` |
| `X-HA-Menu-Device` | The watch `deviceSource`, an integer (from `getDeviceInfo()`) | `10551552` |
| `X-HA-Menu-Watch` | The watch key (section 2) | `9f03a1c2` |
| `Content-Type` | `application/json` on `POST` | |

  The header values come from the watch: each watch request carries `ctx` (section 8.2). The Side Service keeps the last `ctx` in memory for the Settings Test.

  **Format check.** The integration accepts `X-HA-Menu-Api` and `X-HA-Menu-Device` only as decimal integers (`^[0-9]{1,10}$`), `X-HA-Menu-Watch` only as `^[0-9a-f]{8}$`, and `X-HA-Menu-App` only as `^[0-9A-Za-z.+-]{1,24}$`. Any other value counts as a missing header: `api` 1, and `unknown` in the Watches record (section 12). The request is not refused for a bad header.
- **Answer:** JSON, built with `self.json(data, status)` (read, `ha/helpers/http.py` line 150). The Side Service accepts a body that is a string or an object (Zepp `fetch`: "`res.body` on some models is a string of JSON", summary, `zeppos.md`).
- **Error body:** the shape of HA `json_message`, `{"message": "...", "code": "..."}` (read, `ha/helpers/http.py` line 177), plus the extra fields of the code. `message` is English, for logs only. The watch shows a text from `code`, never `message`.
- **Unknown fields** in a request or an answer are ignored on both sides. An API version changes only by addition (section 14).
- **API check:** if `X-HA-Menu-Api` is lower than `api_min`, each view except `info` answers 426 `app_too_old` with `{"api": 1, "api_min": 2}`.

### 4.2 Time budgets

The watch and Side Service timeouts of [messages.js](watch-app/app/shared/messages.js) stay (read):

| Constant | Value | Use |
|---|---|---|
| `READ_FETCH_MS` | 4000 | one read fetch of the Side Service |
| `READ_BUDGET_MS` | 9000 | all reads of one watch request (2 addresses) |
| `REASON_MS` | 10000 | the watch shows the reason |
| `READ_TIMEOUT_MS` | 15000 | the zml timeout of `MENU`, `STATES`, `HISTORY` |
| `CALL_TIMEOUT_MS` | 8000 | the watch call timer, from the tap |
| `CALL_SEND_LIMIT_MS` | 2000 | the Side Service starts the `POST /call` by this time after the request came |
| `CALL_PROBE_FETCH_MS` | 1000 | one fetch of the `GET /info` that picks the address of a `CALL` (8.2); that `GET /info` ends `CALL_PROBE_MARGIN_MS` (100) before `CALL_SEND_LIMIT_MS` |
| `SERVICE_FETCH_MS` | 7000 | the fetch timer of `POST /call` |
| `CALL_ANSWER_MARGIN_MS` | 1500 | the answer must leave the phone this long before the 8 s end |

`TOGGLE_POLL_MS` and `TOGGLE_SETTLE_MS` go away: the integration waits for the toggle.

The integration must answer:

| View | Target | Hard rule |
|---|---|---|
| `info` | under 100 ms | no render |
| `menu`, `states` | under 1 s | renders from the 2 s cache; the template time check on save keeps renders short (section 7.5) |
| `call` | by `budget_ms` | section 4.6 |
| `history` | under 3 s | `asyncio.timeout(3)`, else 503 `history_slow` |

The `call` budget: the Side Service sends `budget_ms = start + CALL_TIMEOUT_MS - CALL_ANSWER_MARGIN_MS - now()`, clamped to 1000 to 6500. `start` is the time the watch request came to the Side Service. The integration clamps a missing or out-of-range value to 1000 to 6500 (default 6000).

### 4.3 Endpoint list

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/ha_menu/info` | versions, menu `rev`, is the phone user allowed |
| GET | `/api/ha_menu/menu` | the full watch menu with all records |
| GET | `/api/ha_menu/states?rev=<rev>` | the records only |
| POST | `/api/ha_menu/call` | run the action of one item |
| GET | `/api/ha_menu/history?id=<id>` | 6 h of bars for one info item |

### 4.4 `GET /api/ha_menu/info`

No allowed-user check and no API check, so the Settings Test can name the problem.

Answer 200:

```json
{
  "integration": "1.0.0",
  "api": 1,
  "api_min": 1,
  "rev": "3f9c0a1b77e2",
  "allowed": true,
  "user": "Watch"
}
```

| Field | Type | Meaning |
|---|---|---|
| `integration` | string | the integration version (manifest `version`) |
| `api` | integer | the API version that the integration serves |
| `api_min` | integer | the oldest app API that the integration still serves |
| `rev` | string | the menu `rev` |
| `allowed` | boolean | the phone user is in the allowed users |
| `user` | string | the name of the phone user (the user sees his own name only) |

### 4.5 `GET /api/ha_menu/menu` and `GET /api/ha_menu/states`

`menu` answer 200 (the full shape and all fields are in section 7.7):

```json
{
  "api": 1,
  "api_min": 1,
  "integration": "1.0.0",
  "rev": "3f9c0a1b77e2",
  "title": "Home",
  "opts": {"hold_ms": 10000},
  "chips": [{"id": "c1a2b3", "icon": "lightbulb-group", "text": "1 on", "color": "on"}],
  "card": {"tiles": ["k3f9aa", "m2x1bb", "q8w2cc"], "title": "Alarm disarmed", "select": "k3f9aa"},
  "items": []
}
```

`states?rev=<rev>` answer 200:

```json
{
  "rev": "3f9c0a1b77e2",
  "chips": [{"id": "c1a2b3", "icon": "lightbulb-group", "text": "1 on", "color": "on"}],
  "card": {"title": "Alarm disarmed"},
  "records": {"k3f9aa": {"state": "", "raw": "closed", "color": "ok", "mark": "", "icon": "garage", "confirm": "", "position": null}}
}
```

- `states` with no `rev` or an old `rev`: 409 `stale_menu` with `{"rev": "<current>"}`. No render. The watch then sends `MENU`.
- `records` has one entry for each item that the watch gets (all levels), keyed by `id`. A group has a record too.

### 4.6 `POST /api/ha_menu/call`

Request body (a toggle):

```json
{
  "id": "m2x1bb",
  "arev": "a1b2c3d4",
  "request_id": "9f03a1c2-lq3x9k2-4fz81a",
  "budget_ms": 6300,
  "on": true,
  "confirmed": true
}
```

Other types add their own field: `"value": 60` (`level`), `"option": "light_speed"` (`select`), `"button": "stop"` (`cover`), `"pin": "1234"` (an item with a PIN).

| Field | Type | Required | Meaning |
|---|---|---|---|
| `id` | string | yes | the item id |
| `arev` | string | yes | the `arev` of the item in the watch menu |
| `request_id` | string, `^[A-Za-z0-9_-]{8,48}$` | yes | made by the watch (section 8.5). A retry sends the same value. |
| `budget_ms` | integer | no | section 4.2 |
| `on` | boolean | no | toggle only: the `on` that the watch shows |
| `confirmed` | boolean | no | the user gave the confirm taps |
| `pin` | string, 4 to 8 digits | no | items with a PIN |
| `value` | number | `level` only | the new value |
| `option` | string | `select` only | the chosen option |
| `button` | `open`, `stop` or `close` | `cover` only | the pressed button |

**Steps, in this order.** The first failed step gives the answer of the table below.

1. Parse the body. Bad JSON, or a missing or wrong `id`, `arev` or `request_id`: 400 `bad_request`. A `budget_ms` of a wrong type is clamped as in 4.2. The fields of a type are checked at step 7.
2. The phone user is in the allowed users, else 403 `not_allowed`.
3. API check (section 4.1), else 426.
4. **Replay.** The key is `(phone user id, request_id)`. If the key is in the replay table (lifetime 120 s from the first request):
   - the stored `id` differs from the `id` of this request: 400 `bad_request`.
   - the first call is done: answer its stored answer again (same status, same body), with `"replay": true`. Do not run the action again.
   - the first call still runs: wait for it until the budget of this request ends, then answer its final answer, or the `pending` answer (step 12) made with the record now.
   - When the task of the first call ends, its final answer (status, and a fresh record of the item) replaces a stored `pending` answer. So a retry after a `pending` answer gets the final result. The final answer of a toggle with a late state (step 14) has `pending: true` too; the watch then reads `STATES`.
5. The item exists, is not hidden, and is not inside a hidden group, else 410 `unknown_item`.
6. `arev` equals the current `arev` of the item, else 409 `stale_item` with `{"rev": "<current menu rev>"}`.
7. The type can run: `action`, `toggle`, `cover`, `level`, `select`. `info`, `group`, `app`: 400 `no_action`. The field of the type (`value` for `level`, `option` for `select`, `button` for `cover`) must be present and right (in the range of 6.6, in the options, in `buttons`), else 422 `bad_value`. A field of another type is ignored (4.1, "Unknown fields").
8. **In-flight guard.** The guard key is the item id; a cover call with `button: "stop"` uses the key `<item id>:stop`, so a running `open` or `close` does not block `stop`. If the key is in the guard (any user, another `request_id`), and its entry is younger than its maximum life: 429 `busy` with `{"retry_after_ms": <time until that call's deadline, at least 500>}`. Else take the key now, before any `await`. In the same synchronous block as the check, put a placeholder entry (a new `asyncio.Future`, the start time, and the maximum life `budget_ms + 30 s`) into the guard dict, and put the replay key of step 4 into the replay table with the same future. So a retry with the same `request_id` waits at step 4 and does not run twice. A refusal in steps 9 to 11 removes both entries before it answers. An entry older than its maximum life does not refuse a call: the new call replaces it, and the integration logs a warning with the item id ("call of <id> still runs after <n> s").
9. **Confirm.** Render `confirm.when` now (section 6.4), with the truth rule of 7.2 step 2. If the item needs a confirm now and `confirmed` is not `true`: 428 `confirm_required` with `{"confirm": "<text>"}`. A `when` that fails to render counts as true (safe side).
10. **PIN** (section 6.5). Mode `check`: no PIN set: 412 `pin_not_set`. Locked: 423 `pin_locked` with `{"retry_after_s": n}`. No `pin` or a wrong one: 406 `pin_wrong` with `{"tries_left": n}`. The PBKDF2 hash runs in an executor (`await hass.async_add_executor_job(...)`), so the guard of step 8 must be taken before this step. The fifth wrong PIN in a row locks the item for 300 s. Mode `code`: locked: 423 as above; no `pin`: 406 `pin_wrong`; else the code goes into the action data (step 12).
11. **Resolve the action.** Section 6.6 gives the service of each type. Render the string values of `tap.target` and `tap.data` (section 7.2). A render error: 422 `template_error`. `hass.services.has_service(domain, service)` false: 422 `no_service`. The phone gets a fixed `message` ("Template error", "No such action"): the error text and the action name go to the HA log, not to the phone. `ha_menu/test_call` (admin) gets them in `detail`.
12. **Run.** Start the call as a task: `hass.services.async_call(domain, service, data, blocking=True, context=Context(user_id=<phone user id>), target=target)`, inside `asyncio.shield`, as the core REST view does (summary, `ha-integration.md` 5.1: the core service view shields the call "so a dropped connection does not cancel it"). Put the task in the replay table, and into the guard entry of step 8, at once. Wait for the task until `deadline = received + budget_ms - 250 ms`.
    - The task raised `ServiceValidationError`, `HomeAssistantError` or `Unauthorized`: 502 `action_failed` with `{"detail": "<HA text, max 80 characters>"}`. One exception: the next bullet.
    - The task raised another exception: 502 `action_failed` with the class name of the exception in `detail` (for example `ConnectionError`). A `vol.Invalid` (the schema check of the service data) gives its text, as an HA error does. Its text can hold a host address, so it goes to the HA log, not to the phone. `ha_menu/test_call` (admin) gets the text.
    - PIN mode `code`, and the exception is a wrong-code error: 406 `pin_wrong` with `tries_left`, not 502. It counts for the lockout. A wrong-code error is a `HomeAssistantError` (or subclass) whose `translation_key` is `invalid_code` (any `translation_domain`; read, `ha/components/manual/alarm_control_panel.py` lines 433 to 436: the manual alarm, raises `ServiceValidationError(translation_domain="manual", translation_key="invalid_code")`; the demo alarm is a `ManualAlarm`, read, `ha/components/demo/alarm_control_panel.py` line 6), or whose `translation_domain` is `alarm_control_panel` or `lock` and whose `translation_key` starts with `code` or is `add_default_code` (read: `ha/components/alarm_control_panel/entity.py` line 99 `code_arm_required`, `ha/components/lock/entity.py` line 75 `add_default_code`). Any other failure is 502 `action_failed` and does not count. An integration that reports a wrong code with another exception gives 502 (inferred: the lockout then does not apply to it).
    - The task is not done at the deadline: 200 `{"ok": true, "pending": true, "item": <record now>}`. The task goes on in HA.
13. **Toggle wait** (toggle only). Wait until the `on` of the entity (6.6) differs from the `on` that the watch sent (with no `on`: the `on` before step 12), for at most `min(toggle_wait_s, deadline - now)`. If it differs already, do not wait. Use an `async_track_state_change_event` listener on the entity (read: `ha/helpers/event.py` line 198) and an `asyncio.Event`, not a poll.
14. Render the record of the item again (no cache) and answer 200 `{"ok": true, "item": <record>}`. **Late state:** a toggle of `lock`, `cover` or `valve` whose `on` is still the `on` of step 13 answers 200 `{"ok": true, "pending": true, "item": <record>}`, because a motor can need more time than the wait. This applies to the states `locked`, `locking`, `unlocked`, `unlocking`, `open`, `opening`, `closed` and `closing` of these domains. `jammed`, `unavailable` and `unknown` are a known result: no `pending`. The other toggle domains never get this `pending`. Why: "unchanged" on a slow lock leads to a second tap, and that tap unlocks the door.
15. Fire the event `ha_menu_action` (below), with the context of the phone user. When the task ends (also after a `pending` answer), remove its guard entry (only if the entry is still its own) and set the final answer in the replay table (step 4).

**Answers:**

| Status | `code` | Extra fields | Watch error code |
|---|---|---|---|
| 200 | (none) | `ok: true`, `item` (record), `pending?: true`, `replay?: true` | (good) |
| 400 | `bad_request` | | `BAD_REQUEST` |
| 400 | `no_action` | | `BAD_ITEM` |
| 403 | `not_allowed` | | `NOT_ALLOWED` |
| 409 | `stale_item` | `rev` | `STALE_MENU` |
| 410 | `unknown_item` | | `BAD_ITEM` |
| 406 | `pin_wrong` | `tries_left` | `PIN_WRONG` |
| 412 | `pin_not_set` | | `PIN_NOT_SET` |
| 422 | `bad_value`, `template_error`, `no_service` | | `BAD_VALUE`, `BAD_ITEM`, `BAD_ITEM` |
| 423 | `pin_locked` | `retry_after_s` | `PIN_LOCKED` |
| 426 | `app_too_old` | `api`, `api_min` | `UPDATE_APP` |
| 428 | `confirm_required` | `confirm` | `CONFIRM` |
| 429 | `busy` | `retry_after_ms` | `BUSY` |
| 502 | `action_failed` | `detail` | `ACTION_FAILED` |
| 503 | `not_ready` | | `HTTP` (status 503) |

`not_ready`: the store is not loaded yet (HA start). Any view can answer it.

**Mapping.** The Side Service maps an answer by its `code` when it can read the body. That the Zepp `fetch` gives the body of a 4xx answer is inferred: [ha-client.js](watch-app/app/shared/ha-client.js) reads `res.status` and `res.body` of any answer (read), but no 4xx body was seen on the phone. Some statuses have more than one `code` (400, 422, 503), so with no body the Side Service uses this fallback for each status:

| Status, no body | `CALL` | `MENU`, `STATES` | `HISTORY` |
|---|---|---|---|
| 400 | `BAD_REQUEST` | `BAD_REQUEST` | `BAD_REQUEST` |
| 404 | `NO_INTEGRATION` | `NO_INTEGRATION` | `NO_INTEGRATION` |
| 406 | `PIN_WRONG` with no `tries_left` | | |
| 409 | `STALE_MENU` | `STALE_MENU` | |
| 410 | `BAD_ITEM` | | `NO_HISTORY` |
| 422 | `BAD_VALUE` | | `NO_HISTORY` |
| 428 | `CONFIRM`, with the record `confirm` of the cache (else "`<name>?`") | | |
| 503 | `HTTP` (status 503) | `HTTP` (status 503) | `NO_HISTORY` |
| 401, 403, 426 | `AUTH`, `NOT_ALLOWED`, `UPDATE_APP` | the same | the same |
| any other | the watch code of the answers table (these statuses have one `code` each), else `HTTP` | `HTTP` | `HTTP` |

HA itself can answer 403 for a banned address (inferred); the watch then shows "User not allowed" and stops the refresh, which is the safe side.

**Replay table rule.** Step 8 reserves the replay key, and a refusal in steps 9 to 11 removes it, so only a call that reached step 12 stays in the replay table. A refusal in steps 1 to 11 (for example `busy`, `confirm_required`, `pin_wrong` in mode `check`) is not stored. A retry with the same `request_id` then runs the checks again.

**Toggle service.** The service follows the `on` that the watch sent: `on: true` means "turn off", `on: false` means "turn on". With no `on` (the watch did not know the state), the integration uses the state of the entity now. So a tap does what the row showed, also when the entity changed in between.

**Event `ha_menu_action`** (E8). Fired with `hass.bus.async_fire("ha_menu_action", data, context=<phone context>)` once per call that ran (not for a replay, not for a refused call). Data:

```json
{"item_id": "m2x1bb", "name": "Front door", "type": "toggle", "user_id": "<phone user id>", "request_id": "9f03a1c2-lq3x9k2-4fz81a", "result": "ok"}
```

`result` is `ok`, `pending` or `failed`. `pending` is also the result of a toggle with a late state (step 14).

### 4.7 `GET /api/ha_menu/history?id=<id>` (M6)

Answers that are not 200:

| Status | `code` | When | Watch code |
|---|---|---|---|
| 410 | `unknown_item` | no such item, or a hidden item | `NO_HISTORY` |
| 422 | `no_history` | the item is not an `info` item with `history: true` and a numeric entity, or the recorder is not loaded | `NO_HISTORY` |
| 503 | `history_slow` | the 3 s limit | `NO_HISTORY` |
| 503 | `not_ready` | the store is not loaded yet | `NO_HISTORY` |

The 401, 403, 404 and 426 rules of 4.1 also apply.

Answer 200:

```json
{
  "id": "s4t1dd",
  "unit": "°C",
  "now": "21.5",
  "from": 1765000000,
  "to": 1765021600,
  "step_s": 900,
  "bars": [20.1, 20.3, null, 20.8],
  "min": 20.1,
  "max": 21.5
}
```

- `bars` has 24 entries: 6 h in steps of 15 min, the oldest first. Each entry is the last numeric state in that step, carried forward from the step before, or `null` before the first state.
- Read with `get_significant_states(hass, start_time, end_time, entity_ids=[entity], significant_changes_only=False, minimal_response=False, no_attributes=True)` (read, `ha/components/recorder/history/__init__.py` line 146: it opens its own database session). Use `minimal_response=False`: with `True`, only the first and the last entry are `State` objects, and the others are plain dicts with the state and the time (read, same file, lines 920 to 975). 24 bars need few rows, so the full objects are cheap. Run it in the recorder executor with `get_instance(hass).async_add_executor_job(...)` (inferred, the pattern of core). Add `recorder` to `after_dependencies`.
- `unit` and `now` come from `hass.states.get(entity)`: the attribute `unit_of_measurement` and the state. `now`, `min` and `max` have the display precision of HA (7.1), because the watch shows them as text. `bars` keep the full numbers. The watch scales the bars from `min` to `max`, so a bar can be cut by less than one step of the precision, and when `min` and `max` are equal after the round, the bars are flat. `min` and `max` are JSON numbers: they have no zero at the end (79, next to a `now` of "79.0").
- Cache the answer for 60 s per item. 3 s limit: 503 `history_slow`.
- The `from` and `to` values are Unix seconds. (The JSON example above shows sample numbers.)

---

## 5. Websocket API (panel)

### 5.1 Common rules

- Register each command with `websocket_api.async_register_command(hass, handler)`; the handler has `@websocket_api.websocket_command({...})`, `@websocket_api.require_admin` and, if it awaits, `@websocket_api.async_response` (summary, `ha-integration.md` 2.1; read, `ha/components/websocket_api/decorators.py` lines 54 to 65: `require_admin` raises `Unauthorized` when the user is not admin). **Every command of HA Menu is admin-only.**
- The panel calls `this.hass.callWS({type: "ha_menu/...", ...})`.
- Errors: `connection.send_error(msg["id"], code, message)`. Codes of HA Menu: `invalid` (validation, with the list in the message as JSON text, see below), `conflict`, `not_found`, `not_allowed`, `failed`. The panel shows `message`.
- A validation failure of `ha_menu/menu/save` and `ha_menu/menu/validate` is not an error. It is a result: `{"ok": false, "errors": [...]}`. An error entry: `{"path": "items[2].items[0].name", "code": "too_long", "message": "Name is longer than 32 characters"}`. A warning entry has the same shape.

### 5.2 Command list

| Type | Params | Result |
|---|---|---|
| `ha_menu/info` | none | `{integration, api, api_min, rev, saved_at, entry_id, toggle_domains, level_domains, select_domains, cover_domains, system_apps, limits}` (sections 6.6, 6.7; the shape is below the table) |
| `ha_menu/menu/get` | none | `{menu, rev, saved_at, saved_by, load_errors, stored_menu, load_warnings}`. `saved_by` is a user name or `null`. `load_errors`, `stored_menu` and `load_warnings`: 6.1. |
| `ha_menu/menu/validate` | `menu` | `{ok, errors, warnings}`. Includes the template time check (7.5). |
| `ha_menu/menu/save` | `menu`, `base_rev`, `replace_failed?` | `{ok: true, rev, warnings}` or `{ok: false, errors, warnings}`. If `base_rev` is not the current `rev`: error `conflict`. If the stored menu failed on load and `replace_failed` is not `true`: error `conflict`, and nothing changes (6.1). |
| `ha_menu/subscribe` | none | A subscription. Sends events `{"event": "saved", "rev": "..."}` after a save, and `{"event": "watch", "key": "<user id>:<watch key>"}` after a watch row changes. |
| `ha_menu/preview` | `menu` (a draft, not saved) | `{ok: true, records, chips, card, errors, timings_ms}`. `records` keyed by id (section 7.6), `errors` keyed by id (the template error text), `timings_ms` keyed by id. The preview renders hidden items too (and the children of a hidden group): their records have `"hidden": true`. The draft is validated first; an invalid draft gives `{ok: false, errors}`. |
| `ha_menu/test_call` | `item` (a draft item), `value?`, `option?`, `button?`, `pin?` | `{ok, item, duration_ms, pending}` or `{ok: false, code, detail}`. Runs steps 7 and 11 to 14 of 4.6 with the context of the admin. No confirm check (the panel asks first). No replay. Fires `ha_menu_action` with `"test": true`. |
| `ha_menu/import` | `data` (the parsed file), `format`: `auto` or `ha_menu` (both take only the own file of 6.9) | `{menu, format, notes, diff, warnings}`. Does not save. `notes`: list of `{path, text}`. `diff`: `{added: [ids], changed: [ids], removed: [ids]}` against the saved menu, or the stored menu that failed on load. `warnings`: list of `{path, code, message}`, the warnings of the validation and of the template time check (6.9, 7.5). |
| `ha_menu/export` | none | `{file_name: "ha-menu.json", data: {...}}` (section 6.9). A stored menu that failed on load goes into the file with its errors. |
| `ha_menu/area/suggest` | `area_id` | `{group, skipped}`: a draft group item (E13, 5.3), `skipped` the count of entities with no row type. |
| `ha_menu/entity/suggest` | `entity_ids` (1 to 40 entity ids) | `{items}`: one draft item for each entity, in the given order (5.3). Does not save. |
| `ha_menu/check_template` | `template` | `{result, error, slow}`. `slow` is true if `async_render_will_timeout(template_limit_s)` is true. |
| `ha_menu/pin/set` | `item_id`, `pin` (4 to 8 digits) or `null` to remove | `{ok: true}`. The item must have `pin.mode` `check` in the saved menu. |
| `ha_menu/pin/status` | none | `{items: {<item id>: {set: bool, locked_until: <unix s or null>}}}` |
| `ha_menu/pin/unlock` | `item_id` | `{ok: true}`. Clears the lockout. |
| `ha_menu/users/list` | none | `{users: [{id, name, is_admin, is_active, allowed, watch_user}]}`. Only users with `system_generated` false. |
| `ha_menu/users/set_allowed` | `user_ids` | `{ok: true, allowed_users}`. Writes the option `allowed_users`. Unknown ids: error `invalid`. |
| `ha_menu/token/create` | `name` (default `"Watch"`) | `{token, user_id, user_name, created_user}` (section 9.3) |
| `ha_menu/options/get` | none | `{hold_s, toggle_wait_s, template_limit_s, allowed_users}` |
| `ha_menu/options/set` | any of `hold_s` (3 to 60), `toggle_wait_s` (0 to 5), `template_limit_s` (0.2 to 3) | `{ok: true, options}`. Writes the config entry options. |
| `ha_menu/watches/list` | none | `{watches: [...]}` (section 12) |
| `ha_menu/watches/forget` | `key` (the string `"<user id>:<watch key>"`, section 12) | `{ok: true}` |
| `ha_menu/diagnostics` | none | the same JSON as the HA diagnostics download (section 13) |

**Options writes do not reload the entry.** `users/set_allowed`, `options/set`, `token/create` and the options flow write the entry with `hass.config_entries.async_update_entry`. The integration has no update listener that reloads, and the options flow does not use `OptionsFlowWithReload`. The code reads the options at each request. So a write does not reload the views, the panel or the store.

`ha_menu/info` result (the values of release 1; the panel reads the tables from here, not from its own copy):

```json
{
  "integration": "1.0.0",
  "api": 1,
  "api_min": 1,
  "rev": "3f9c0a1b77e2",
  "saved_at": 1765021600,
  "entry_id": "01JEXAMPLE0000000000000000",
  "toggle_domains": {
    "light": {"on_states": ["on"], "turn_on": "light.turn_on", "turn_off": "light.turn_off"},
    "lock": {"on_states": ["locked"], "turn_on": "lock.lock", "turn_off": "lock.unlock"}
  },
  "level_domains": {
    "light": {"min": 0, "max": 100, "step": 10, "unit": "%", "service": "light.turn_on"},
    "climate": {"min": null, "max": null, "step": 0.5, "unit": null, "service": "climate.set_temperature"}
  },
  "select_domains": {
    "select": {"service": "select.select_option"},
    "input_select": {"service": "input_select.select_option"},
    "fan": {
      "service": "fan.set_preset_mode",
      "modes": {"preset_mode": {"service": "fan.set_preset_mode", "options": "preset_modes", "value": "preset_mode"}}
    }
  },
  "cover_domains": {
    "cover": {"open": "cover.open_cover", "stop": "cover.stop_cover", "close": "cover.close_cover"}
  },
  "system_apps": ["music", "find_phone", "countdown", "alarm", "calendar", "todo"],
  "limits": {
    "items_per_list": 40, "warn_rows": 30, "list_levels": 3, "items_total": 200, "chips": 3,
    "tiles": 3, "name": 32, "title": 24, "template": 2000, "states_keys": 12, "menu_bytes": 262144,
    "state_text": 64, "select_options": 20, "chip_text": 12, "card_title": 200, "group_title": 32,
    "confirm_text": 40, "tap_bytes": 2048
  }
}
```

The example shows 2 entries of `toggle_domains` and `level_domains`, and 3 of `select_domains`; the result has each domain of 6.6. In `level_domains`, `null` means "from the entity attribute" (6.6). In `select_domains`, `modes` is the table of 6.6, with the default mode first: `options` and `value` are the attribute names, and a `value` of `null` means the entity state. A domain with no `modes` uses the attribute `options` and the state.

The template field preview uses the core command `render_template` with `report_errors: true` and `timeout: 3` (read, `ha/components/websocket_api/commands.py` line 806: params `template`, `entity_ids`, `variables`, `timeout`, `strict`, `report_errors`). It is a subscription: the panel unsubscribes when the field changes or closes.

### 5.3 `ha_menu/area/suggest` (E13) and `ha_menu/entity/suggest` rules

- Entities of the area: entities whose `area_id` is the area, and entities of devices in the area with no own area (inferred, the usual HA rule; builder 1 uses `entity_registry` and `device_registry`).
- One row for each entity, by domain: the toggle domains: `toggle`; `lock`: `toggle` with `confirm.when` "locked" (`{{ is_state('<entity>', 'locked') }}`); `cover`: `cover`; `climate`, `input_number`, `number`, `media_player`: `level`; `select`, `input_select`: `select`; `sensor`, `binary_sensor`: `info`; `scene`, `script`, `button`, `input_button`: `action`, with the service of the domain (`scene.turn_on`, `script.turn_on`, `button.press`, `input_button.press`) and the entity as `tap.target`. Other domains: skipped.
- Entities with `entity_category` `config` or `diagnostic` come last, with `"hidden": true` (the panel shows them under a fold).
- Max 30 rows. More: the first 30 by domain order above, `skipped` counts the rest.
- Names: the friendly name, cut to 32 characters. Ids: new ids.
- `ha_menu/entity/suggest` uses the same rows, names and ids for the entities that the user picked. 4 differences: the order is the order of `entity_ids` (a double counts once); another domain gives an `info` item, so no entity is skipped; a `config` or `diagnostic` entity is not hidden; an entity with no registry entry, or that does not exist now, also gets an item.

---

## 6. The menu schema (stored JSON)

### 6.1 Storage

| Store key | File | Content | Private |
|---|---|---|---|
| `ha_menu.menu` | `<config>/.storage/ha_menu.menu` | `{"menu": {...}, "rev": "...", "saved_at": <unix s>, "saved_by": "<user id or null>", "slow_templates": ["<template text>", ...]}` | no |
| `ha_menu.secrets` | `<config>/.storage/ha_menu.secrets` | the PIN hashes and the lockouts (6.5), the `arev` key (6.8) | yes (`private=True`) |
| `ha_menu.watches` | `<config>/.storage/ha_menu.watches` | the Watches records (section 12) | no |

- Use a `helpers.storage.Store` subclass, version 1, minor version 2, with `_async_migrate_func` (summary, `ha-integration.md` 4.1, read there: `Store(hass, version, key, private=False, *, atomic_writes=False, encoder=None, max_readable_version=None, minor_version=1, ...)`).
- Migration 1.1 to 1.2: the menu store removes the field `emoji_marks` of each item (the emoji rule is removed) and sets `rev` again. The other 2 stores do not change. `MenuStore.async_load` also removes the field before it validates, so a load never fails for it.
- Validate on load and on save (summary, `ha-integration.md` 4.1: since 2026.9 integrations that validated only on write broke). A menu that fails on load: keep the file, log an error, serve an empty menu to the phone, and show the errors in the panel (`ha_menu/menu/get` adds `load_errors`).
- **Repair of a menu that fails on load.** `ha_menu/menu/get` gives the failed menu in `stored_menu`, and the panel opens it as the draft (11.3). `menu` and `rev` stay those of the empty menu: the phone never gets the failed menu. `stored_menu` is `null` when the menu did not fail, and when the panel cannot draw it: an error with the code `bad_type`, `bad_id` or `duplicate_id`, `required` for `items`, an `id` or a `type`, or `bad_value` for `version` (the panel has no control for it). Then the way out is the file: `ha_menu/export` gives the failed menu with its errors, the user corrects it and imports it. A save replaces a failed menu only with `replace_failed: true`. Without it, the menu file and the PIN data (6.5) do not change. So an old page or a script cannot drop them. The icon changes of the next list item apply to a failed menu too, with the same `load_warnings`. The `slow_templates` of a failed menu stay in use, so the preview does not render them (7.5).
- A static icon that the font does not have never makes the load fail. Before it validates, `MenuStore.async_load` changes it in memory (`fix_icons` of `schema.py`): a removed brand glyph gets its new name (7.4), and any other unknown name gets `""` (automatic). Each change is a warning `icon_replaced` or `icon_unknown`. The panel shows them in a warning banner until the next save (`ha_menu/menu/get` adds `load_warnings`), and the log has one warning line. The file does not change until a save. `rev` is computed over the changed menu.
- Import `probatio` directly for the schema (summary, `ha-integration.md` 4.2: HA 2026.11.2 pins `probatio==0.13.0`). Rules that a schema cannot say (unique ids, tile ids, depth, row counts, template syntax) are a second pass in `schema.py`.
- `slow_templates`: the texts of the templates that failed the template time check of the last save (7.5). A save writes the list again. A file with no list (an older version) loads with an empty list. The list is not part of `rev`.
- A new install starts with an empty menu: `{"version": 1, "title": "Home", "chips": [], "card": {"tiles": [], "title": ""}, "items": []}`.

### 6.2 Top level

| Field | Type | Template | Rule |
|---|---|---|---|
| `version` | integer | no | `1` |
| `title` | string | no | 0 to 24 characters. The title of the home screen. |
| `chips` | list of chip | | 0 to 3 |
| `chips[].id` | string | no | an id (section 2) |
| `chips[].icon` | string | yes | `mdi:<name>` of the font list, or a template that gives one, or `""` |
| `chips[].text` | string | yes | required. The watch shows up to 12 characters. |
| `chips[].color` | string | yes | result `ok`, `bad`, `on`, `muted`; `""` = `muted` |
| `card.tiles` | list of item ids | no | 0 to 3. Each id exists, is not hidden, is not inside a hidden group. A child of a group is allowed. |
| `card.title` | string | yes | 0 to 200 characters of template text. Empty: the card shows "HA Menu". |
| `card.select` | item id or `""` | no | The item of the SELECT key on the card (8.7). Optional; absent or `""`: SELECT opens the app. An id exists, is not hidden, is not inside a hidden group. A child of a group is allowed. The item does not have to be a tile. |
| `items` | list of item | | 0 to 40 |

### 6.3 Item types

| Type | Row on the watch | Tap or SELECT | Needs |
|---|---|---|---|
| `action` | name, state line (or the tap hint) | runs `tap` | `tap` |
| `toggle` | name, state line, the on/off pill | turns `entity` on or off (6.6) | `entity` of a toggle domain |
| `info` | name, state line | nothing; with `history: true` opens the history screen | |
| `group` | name, state line (default "N of M on"), chevron | opens the list of `items` | `items` |
| `cover` | name, state line, chevron | opens the cover screen: open, stop, close | `entity` of domain `cover` |
| `level` | name, value with unit, chevron | opens the level screen | `entity` of a level domain |
| `select` | name, current option, chevron | opens the option list | `entity` of a select domain |
| `app` | name, chevron | opens a watch app with `launchApp` | `app.target` |

### 6.4 Item fields

"Types" names the types that may have the field. A field on another type is the error `not_allowed_here`.

| Field | Types | JSON type | Template | Rule |
|---|---|---|---|---|
| `id` | all | string | no | required, `^[a-z0-9]{6}$`, unique in the menu (items and chips) |
| `type` | all | string | no | required, one of the 8 types |
| `name` | all | string | no | required, 1 to 32 characters |
| `icon` | all | string | yes | `""` = automatic (7.4). A static value is `mdi:<name>` of the font list, else error `bad_icon` on save. The load and the import change an unknown static icon instead (6.1, 6.9). |
| `hidden` | all | boolean | no | default `false`. The integration never sends a hidden item or the children of a hidden group. |
| `visible` | all | string | yes | `""` = always. A result that is false by the truth rule of 7.2 step 2 hides the row on the watch. |
| `entity` | toggle, cover, level, select: required; action, info: optional | string | no | an entity id `^[a-z0-9_]+\.[a-z0-9_]+$`. It need not exist now (warning `entity_missing`). Its domain must fit the type (6.6). |
| `state` | action, toggle, info, group, cover, level, select | string | yes | `""` = default state line (7.1) |
| `states` | action, toggle, info, cover, select | object | no (applied to the result) | 0 to 12 keys. Key: an exact result text, or `"*"` for any other. Value: `{"text"?: string 0 to 32, "color"?: color, "mark"?: mark}`. |
| `color` | action, toggle, info, group, cover, level, select | string | yes | result `ok`, `bad`, `on`, `muted`. It wins over `states`. |
| `confirm` | action, toggle, cover | object | `when`: yes | absent = no confirm. `{"text"?: string 0 to 40, "when"?: template}`. No `when`: always. No `text`: "`<name>?`". |
| `pin` | action, toggle, cover | object | no | absent = no PIN. `{"mode": "check"}` or `{"mode": "code", "field": "code"}` (6.5). Mode `code` only on an `action` item, or on a `toggle` item of domain `lock`; else error `not_allowed_here`. |
| `exit` | action, toggle, cover, level, select | boolean | no | default `false`. After a good result the watch goes to the watch face (E7). |
| `tap` | action | object | values: yes | required. `{"action": "<domain>.<service>", "target"?: object, "data"?: object}`. `action` matches `^[a-z0-9_]+\.[a-z0-9_]+$`. `target` keys: `entity_id`, `device_id`, `area_id`, `floor_id`, `label_id`. Each string value (also inside lists, max depth 3) may be a template. Size of `target` plus `data` as JSON: max 2048 bytes. |
| `history` | info | boolean | no | default `false`. Needs a numeric entity (sensor, input_number, number). |
| `items` | group | list of item | | required, 0 to 40. A group may hold groups, max 3 list levels (home, group, group). |
| `title` | group | string | no | 0 to 32 characters. The title of the group screen. Empty: `name`. |
| `buttons` | cover | list | no | a non-empty subset of `["open", "stop", "close"]`, in this order. Default all 3. |
| `level` | level | object | no | optional overrides `{"min"?, "max"?, "step"?, "unit"?}`. Defaults: 6.6. `min < max`, `step > 0`. |
| `mode` | select | string | no | optional. What the item chooses: a `mode` of the domain of `entity` in 6.6, else error `bad_value`. Absent: the default mode of the domain. Not for `select` and `input_select`. |
| `app` | app | object | no | required. `{"target": <one of 6.6 system apps>}` |

**Colors:** `ok` (green), `bad` (red), `on` (orange), `muted` (grey). **Marks:** `lock`, `lock-open`, `pause`, `""`. These are the tones and the lead icons that the watch has now ([list-model.js](watch-app/app/shared/list-model.js), [assets.js](watch-app/app/shared/assets.js), read).

**Confirm rule (E4, T3).** An item needs a confirm now when it has `confirm` and `when` is empty or renders true (the truth rule of 7.2 step 2: any result except `false`, `0`, `no`, `off`, `none` and `""`). The integration renders `when` for each record (`confirm` field of the record) and again at call time (4.6 step 9). On the card, a 428 asks for one more tap (8.7).

### 6.5 PIN (M8)

- **Mode `check`.** The admin sets the PIN on the panel (`ha_menu/pin/set`). The integration stores `{"salt": <16 bytes hex>, "hash": <hex>, "algo": "pbkdf2_sha256", "iter": 100000}` in `ha_menu.secrets`, from `hashlib.pbkdf2_hmac("sha256", pin, salt, 100000)`. The hash runs in an executor with `await hass.async_add_executor_job(...)`, for the check and for `pin/set`, so it does not block the event loop. The check uses `hmac.compare_digest`. The PIN is never in the menu, the export, the diagnostics or a log.
- **Mode `code`** (alarm panel, lock). Only on an `action` item, or a `toggle` item of domain `lock` (6.4). The integration does not store or check a code. The entered digits go into the service data under `field` (default `code`): for example `alarm_control_panel.alarm_disarm` with `{"code": "1234"}`. The device checks the code, not HA Menu. HA core checks only the format of the code, and only when the entity has `code_format`. Only a wrong-code error (4.6 step 12) counts as a wrong PIN. Another failure (for example an unavailable alarm) is 502 `action_failed` and does not count. A toggle of a lock, or an action on one lock or alarm panel, whose entity has no `code_format` gets the save warning `code_not_checked`, with the message `This lock has no code format, so HA may not check the code: any digits can unlock it, and the 5-try lockout does not start. Use the mode "HA Menu checks the PIN".` For an alarm panel: `This alarm panel has no code format, so HA may not check the code: any digits can disarm it, and the 5-try lockout does not start. Use the mode "HA Menu checks the PIN".` HA then does not check the code, any digits work, and the lockout does not start. The check needs the entity: a missing entity, a template target or more than one entity gets no check. The warning is at `items[n].pin.mode`. The save is still allowed.
- **Lockout.** 5 wrong PINs in a row (any user) lock the item for 300 s. A good PIN sets the count to 0. One check of an item runs at a time (an `asyncio.Lock` per item id around the lock check, the hash and the count), so 2 calls at once (a cover `open` and `stop` have 2 guard keys) cannot give a sixth guess. The count and the lock end are in `ha_menu.secrets`, so a restart keeps them. The panel shows a lock and an "Unlock" button (`ha_menu/pin/unlock`).
- **Record.** The record has `pin: true` (the watch shows the PIN pad before the call) and, when locked, `pin_locked: <seconds left>`.
- A wrong PIN in mode `check` is refused before step 12, so it is not in the replay table (4.6). In mode `code` the call reached step 12 and its answer (also a 406 for a wrong code) is stored. So the watch makes a new `request_id` for each PIN entry.
- Export keeps `pin.mode`, not the PIN. After an import, a `check` item answers 412 `pin_not_set` until the admin sets a PIN. The panel shows a warning on that item.
- **Save.** A menu save removes the PIN hash of each item that has no `pin.mode: check` now (no `pin`, mode `code`, or not in the menu), and the lockout of each item that has no `pin` now. So `pin/status` shows no PIN for an item without `pin`, and an item that gets `check` again starts with `pin_not_set`, not with an old PIN.

### 6.6 Domain tables

**Toggle domains** (I6). The record field `on` is true when the state is in "on states". The service follows section 4.6, "Toggle service".

| Domain | On states | Turn on | Turn off |
|---|---|---|---|
| `light` | `on` | `light.turn_on` | `light.turn_off` |
| `switch` | `on` | `switch.turn_on` | `switch.turn_off` |
| `fan` | `on` | `fan.turn_on` | `fan.turn_off` |
| `input_boolean` | `on` | `input_boolean.turn_on` | `input_boolean.turn_off` |
| `automation` | `on` | `automation.turn_on` | `automation.turn_off` |
| `siren` | `on` | `siren.turn_on` | `siren.turn_off` |
| `humidifier` | `on` | `humidifier.turn_on` | `humidifier.turn_off` |
| `remote` | `on` | `remote.turn_on` | `remote.turn_off` |
| `script` | `on` | `script.turn_on` | `script.turn_off` |
| `media_player` | `on`, `playing`, `paused`, `idle`, `buffering` | `media_player.turn_on` | `media_player.turn_off` |
| `lock` | `locked` | `lock.lock` | `lock.unlock` |
| `cover` | `open`, `opening` | `cover.open_cover` | `cover.close_cover` |
| `valve` | `open`, `opening` | `valve.open_valve` | `valve.close_valve` |

All service calls send `{"entity_id": "<entity>"}` as `target`. A toggle on another domain is the error `bad_domain`. `climate` is not a toggle: use `level`.

**Level domains** (M4).

| Domain | Value | Default min, max, step, unit | Service and data | Current value |
|---|---|---|---|---|
| `light` | brightness in % | 0, 100, 10, `%` | `light.turn_on` `{"brightness_pct": v}`; `v = 0`: `light.turn_off` | `round(brightness * 100 / 255)`, 0 when off |
| `fan` | speed in % | 0, 100, one speed of the fan ("Fan steps" below) or 10, `%` | `fan.set_percentage` `{"percentage": v}` | attribute `percentage`, 0 when off |
| `cover` | position | 0, 100, 10, `%` | `cover.set_cover_position` `{"position": v}` | attribute `current_position` |
| `valve` | position | 0, 100, 10, `%` | `valve.set_valve_position` `{"position": v}` | attribute `current_position` |
| `climate` | target temperature | attributes `min_temp`, `max_temp`, `target_temp_step` or 0.5, unit of HA | `climate.set_temperature` `{"temperature": v}` | attribute `temperature` |
| `input_number` | value | attributes `min`, `max`, `step`, `unit_of_measurement` | `input_number.set_value` `{"value": v}` | state |
| `number` | value | attributes `min`, `max`, `step`, `unit_of_measurement` | `number.set_value` `{"value": v}` | state |
| `media_player` | volume in % | 0, 100, 5, `%` | `media_player.volume_set` `{"volume_level": v / 100}` | `round(volume_level * 100)` |
| `humidifier` | target humidity in % | attributes `min_humidity`, `max_humidity`, `target_humidity_step` or 5, `%` | `humidifier.set_humidity` `{"humidity": v}` | attribute `humidity` |
| `water_heater` | target temperature | attributes `min_temp` (up to a multiple of the step), `max_temp` (down to it), `target_temp_step` or 1, unit of HA | `water_heater.set_temperature` `{"temperature": v}` | attribute `temperature` |

The watch rounds a value to the decimals of the step. HA gives a water heater the default minimum 43.3 °C, so with a step of 1 the limits must be on the step: 43.3 gives 44. `level` overrides in the item win over the defaults. The call checks `min <= value <= max`, and that `(value - min) / step` is a whole number (tolerance 1e-6) or that `value == max` (so `max` is reachable when it is not on the step grid, for example min 5, max 100, step 10). Else 422 `bad_value`.

**Fan steps.** HA gives `percentage_step` = 100 / speeds, for example 33.333333 (read, `ha/components/fan/entity.py`), and `fan.set_percentage` cuts the decimals of its value (read, `ha/components/fan/services.py`: `Coerce(int)`). The watch rounds a value to the decimals of the step, at most 4. So the integration does not send `percentage_step` as it is:

- `step` is 100 / speeds, rounded up to the fewest decimals with which HA gets its own percentage of speed k from `k * step`: 33.4 for 3 speeds, 16.7 for 6, 12.5 for 8. 4 decimals work for 1 to 100 speeds. More than 100 speeds: step 1.
- `level.value` of the record moves onto this step when the percentage of HA is less than 1 from it (33 gives 33.4). Else the first UP changes nothing. The state line of the row keeps the percentage of HA ("33 %").
- A `percentage_step` that is not 100 / a whole number stays as it is. A `step` override gives the value and the step as they are. A `min` override that is not 0 gives the value as it is.

`tests/test_fan_steps.py` runs the step code of the watch for 1 to 100 speeds: each press is one speed, and the call takes each value.

**Select domains** (M5). The options come from an attribute of the entity (max 20 sent to the watch; more is a warning on save). `mode` is the item field of 6.4. It is also the data field of the service.

| Domain | `mode` | Options | Current option | Service and data |
|---|---|---|---|---|
| `select`, `input_select` | none | attribute `options` | state | `select.select_option`, `input_select.select_option` `{"option": o}` |
| `climate` | `hvac_mode` (default) | attribute `hvac_modes` | state | `climate.set_hvac_mode` `{"hvac_mode": o}` |
| `climate` | `preset_mode` | attribute `preset_modes` | attribute `preset_mode` | `climate.set_preset_mode` `{"preset_mode": o}` |
| `climate` | `fan_mode` | attribute `fan_modes` | attribute `fan_mode` | `climate.set_fan_mode` `{"fan_mode": o}` |
| `fan` | `preset_mode` (default) | attribute `preset_modes` | attribute `preset_mode` | `fan.set_preset_mode` `{"preset_mode": o}` |
| `humidifier` | `mode` (default) | attribute `available_modes` | attribute `mode` | `humidifier.set_mode` `{"mode": o}` |
| `water_heater` | `operation_mode` (default) | attribute `operation_list` | attribute `operation_mode` | `water_heater.set_operation_mode` `{"operation_mode": o}` |

An option that is not in the list now: 422 `bad_value`. An entity that does not support the mode has no attribute with the list: `options` is `[]`, and each call gets 422 `bad_value` before HA. The options go to the watch as HA has them, for example `fan_only`. A select has no confirm and no PIN (6.4), also when the option is `off`.

**Cover** (M3): `cover.open_cover`, `cover.stop_cover`, `cover.close_cover`, target the entity. A button that is not in `buttons`: 422 `bad_value`.

**System apps** (M7). `app.target` and the Zepp OS constant (summary, `zeppos.md`, "Router": system app ids of API 3.0):

| `target` | Zepp OS constant |
|---|---|
| `music` | `SYSTEM_APP_MUSIC` |
| `find_phone` | `SYSTEM_APP_FINE_PHONE` |
| `countdown` | `SYSTEM_APP_COUNTDOWN` |
| `alarm` | `SYSTEM_APP_ALARM` |
| `calendar` | `SYSTEM_APP_CALENDAR` |
| `todo` | `SYSTEM_APP_TODO_LIST` |

### 6.7 Limits

| Limit | Value | On break |
|---|---|---|
| items in one list | warning at 30, max 40 | warning `many_rows`; error `too_many` (critique N5; the limit of 40 is inferred: builder 3 checks a list of 40 rows on the watch in the simulator) |
| list levels | 3 (home, group, group) | `too_deep` |
| all items | 200 | `too_many` (inferred: builder 3 checks a menu of 200 items in the simulator: the MENU time, the cache write and the memory. If it fails, the limit goes down to the size that passes.) |
| chips | 3 | `too_many` |
| card tiles | 3 | `too_many` |
| name | 32 characters | `too_long` |
| menu title | 24 characters | `too_long` |
| one template field | 2000 characters | `too_long` |
| `states` keys | 12 | `too_many` |
| stored menu as JSON | 256 KiB | `too_large` |
| rendered state text | cut to 64 characters by the integration | (no error) |
| select options sent | 20 | warning `many_options` |

Other validation codes: `required`, `bad_type` (a JSON type), `bad_id`, `duplicate_id`, `bad_entity`, `bad_domain`, `bad_action`, `bad_icon`, `bad_tile` (also for `card.select`), `not_allowed_here`, `template_syntax` (from `Template(text, hass).ensure_valid()`, read: `ha/helpers/template/__init__.py` line 409), `slow_template` (warning, 7.5), `entity_missing` (warning), `pin_not_set` (warning), `code_not_checked` (warning, 6.5), `emoji` (warning, "The watch cannot draw emoji": the watch font has no emoji. A name, a `state` template, a `states` text, a chip text, the card title or a confirm text holds a code point of U+2300 to U+23FF, U+2600 to U+27BF, U+2B00 to U+2BFF, U+1F000 to U+1FAFF, or U+FE0F. The save is still allowed.).

### 6.8 `rev` and `arev`

- Canonical JSON: `json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")`.
- `rev = sha256(canonical(menu)).hexdigest()[:12]`.
- `arev = hmac.new(arev_key, canonical(action_fields), sha256).hexdigest()[:8]`. `action_fields` is the object of the item fields `type`, `entity`, `mode`, `tap`, `buttons`, `level`, `app`, and `pin` (only `mode` and `field`), with absent fields left out.
- `arev_key` is 32 random bytes of the installation. The first load of `ha_menu.secrets` makes it and saves it there (hex, field `arev_key`). It never leaves HA: not in an answer, the export, the diagnostics or a log. Why a key: `tap.data` can hold a short secret, for example a fixed alarm code. A plain hash of it goes to each phone in the `MENU` answer, and a phone could test all 10000 codes of 4 digits against it. With the key it cannot. The watch only compares the value, so the format stays 8 hex characters. A new install has a new key, so each `arev` changes once and the watch reads `MENU` again after a `stale_item`.
- The panel does not compute them. Only the backend does.

### 6.9 Export and import file

Export file `ha-menu.json`:

```json
{"format": "ha_menu", "version": 1, "integration": "1.0.0", "menu": {"version": 1, "title": "Home", "chips": [], "card": {"tiles": [], "title": ""}, "items": []}}
```

Import (`ha_menu/import`):

- `format` `auto` or `ha_menu`: the file must be an object with `"format": "ha_menu"` and a `menu` object. Any other file gets the error `invalid`. There is no Garmin import (section 10). The value `garmin` gets `invalid_format` from the command schema.
- Own format: validate the menu. Duplicate ids in the file: the second one gets a new id (a note). An item with the removed field `emoji_marks` (a file of an older version): the import removes the field and adds the note "The emoji rule is removed: the field emoji_marks is dropped". The import never fails for it. A static icon that the font does not have gets the same change as on load (6.1), with the warning text as a note, for example "The watch font has no icon mdi:zigbee now. HA Menu uses mdi:home-automation".
- The import also runs the template time check of 7.5, when the menu has no errors, and returns `warnings`: the warnings of `validate()` and `slow_template`. The check renders in a thread, and HA stops the thread at the limit, so the import does not block the event loop. The texts of the slow templates stay in memory: the preview of a draft does not render them (7.5). The panel shows the warnings before Save. With a `slow_template` warning, Save needs a tick of the check box "I checked the templates. Save them anyway."
- The panel shows the diff with one line for each added or changed item (name, type, what a tap does) and the marks of the safety changes (11.8). Save needs a confirm: "Review and save", then "Replace the menu". The import then replaces the whole menu. An item whose id is in the saved menu keeps its id, so the card and the watch caches keep it.

### 6.10 Full example

Entities of the test HA demo (public example). Checked with `python3 -I -m json.tool`; the templates were rendered on the test HA (section 15.4 lists how).

```json
{
  "version": 1,
  "title": "Home",
  "chips": [
    {
      "id": "c1a2b3",
      "icon": "mdi:lightbulb-group",
      "text": "{{ states.light | selectattr('state', 'eq', 'on') | list | count }} on",
      "color": "{{ 'on' if states.light | selectattr('state', 'eq', 'on') | list | count > 0 else 'muted' }}"
    },
    {
      "id": "c4d5e6",
      "icon": "mdi:shield-home",
      "text": "{{ states('alarm_control_panel.security') }}",
      "color": "{{ 'muted' if is_state('alarm_control_panel.security', 'disarmed') else 'ok' }}"
    }
  ],
  "card": {
    "tiles": ["k3f9aa", "m2x1bb", "q8w2cc"],
    "title": "Alarm {{ states('alarm_control_panel.security') }}",
    "select": "k3f9aa"
  },
  "items": [
    {
      "id": "k3f9aa",
      "type": "cover",
      "name": "Garage",
      "icon": "{{ 'mdi:garage-open' if is_state('cover.garage_door', 'open') else 'mdi:garage' }}",
      "entity": "cover.garage_door",
      "states": {
        "closed": {"color": "ok"},
        "open": {"color": "bad"},
        "*": {"color": "on"}
      },
      "buttons": ["open", "stop", "close"]
    },
    {
      "id": "m2x1bb",
      "type": "toggle",
      "name": "Front door",
      "icon": "mdi:door",
      "entity": "lock.front_door",
      "states": {
        "locked": {"color": "ok", "mark": "lock"},
        "unlocked": {"color": "bad", "mark": "lock-open"}
      },
      "confirm": {
        "text": "Unlock?",
        "when": "{{ is_state('lock.front_door', 'locked') }}"
      },
      "exit": true
    },
    {
      "id": "q8w2cc",
      "type": "action",
      "name": "Goodnight",
      "icon": "mdi:bed",
      "tap": {
        "action": "script.goodnight",
        "data": {
          "mode": "{{ 'away' if is_state('input_boolean.guest_mode', 'off') else 'home' }}"
        }
      },
      "confirm": {"text": "Goodnight?"}
    },
    {
      "id": "s4t1dd",
      "type": "info",
      "name": "Outside",
      "icon": "mdi:thermometer",
      "entity": "sensor.outside_temperature",
      "state": "{{ states('sensor.outside_temperature') | round(1) }} °C",
      "color": "{{ 'bad' if states('sensor.outside_temperature') | float(0) > 30 else 'muted' }}",
      "history": true
    },
    {
      "id": "b8c2ee",
      "type": "level",
      "name": "Kitchen light",
      "icon": "mdi:lightbulb",
      "entity": "light.kitchen_lights",
      "level": {"min": 0, "max": 100, "step": 10}
    },
    {
      "id": "x7y8ff",
      "type": "select",
      "name": "Speed",
      "entity": "select.speed"
    },
    {
      "id": "a9l1gg",
      "type": "action",
      "name": "Disarm alarm",
      "icon": "mdi:shield-home",
      "entity": "alarm_control_panel.security",
      "state": "{{ states('alarm_control_panel.security') }}",
      "states": {
        "disarmed": {"color": "muted"},
        "*": {"color": "ok", "mark": "lock"}
      },
      "tap": {
        "action": "alarm_control_panel.alarm_disarm",
        "target": {"entity_id": "alarm_control_panel.security"}
      },
      "pin": {"mode": "code", "field": "code"}
    },
    {
      "id": "g5h7hh",
      "type": "group",
      "name": "Kitchen",
      "title": "Kitchen",
      "icon": "mdi:home-lightbulb",
      "items": [
        {"id": "a1z9ii", "type": "toggle", "name": "Ceiling", "entity": "light.kitchen_lights"},
        {"id": "a2z9jj", "type": "toggle", "name": "Decoration", "entity": "switch.decorative_lights"},
        {"id": "a3z9kk", "type": "level", "name": "Air conditioner", "entity": "climate.hvac"},
        {
          "id": "a4z9ll",
          "type": "action",
          "name": "Close the window",
          "icon": "mdi:window-shutter",
          "visible": "{{ not is_state('cover.kitchen_window', 'closed') }}",
          "tap": {"action": "cover.close_cover", "target": {"entity_id": "cover.kitchen_window"}}
        }
      ]
    },
    {
      "id": "m5u5mm",
      "type": "app",
      "name": "Music",
      "icon": "mdi:play",
      "app": {"target": "music"}
    },
    {
      "id": "h0d3nn",
      "type": "toggle",
      "name": "Guest mode",
      "entity": "input_boolean.guest_mode",
      "hidden": true
    }
  ]
}
```

The rendered results on the test HA: chip 1 `5 on`, `on`; chip 2 `disarmed`, `muted`; card title `Alarm disarmed`; garage icon `mdi:garage`; front door `confirm.when` `True`; goodnight `mode` `away`; outside `15.6 °C`, `muted`; window `visible` `False`.

---

## 7. Rendering

### 7.1 Default state line

When `state` is `""`, the record gets:

| Type | `state` | `raw` |
|---|---|---|
| `action` | `""` (the watch shows the tap hint) | the entity state, or `""` |
| `toggle` | `""` (the watch translates `raw`), or the word of HA (below) | the entity state |
| `info` | a numeric entity state with its unit: `"21.5 °C"`; else `""`, or the word of HA (below). A `sensor` number has the display precision of HA (below). | the entity state, never rounded |
| `group` | `""` (the watch counts the toggle children: "N of M on") | `""` |
| `cover` | `""`, or the word of HA (below) | the entity state |
| `level` | the current value and the unit: `"60 %"`; unavailable: `""` | the entity state |
| `select` | the current option (6.6), `""` when the entity has none | the current option; unavailable: the entity state |
| `app` | `""` | `""` |

The watch shows `state` when it is not empty. Else it shows its own text for a known `raw` value (`on`, `off`, `unavailable`, `unknown`, `locked`, `unlocked`, `locking`, `unlocking`, `open`, `closed`, `opening`, `closing`, `jammed`), else `raw` as it is (8.9).

**The word of HA.** For a state that the watch does not know, the integration sends the word of HA in `state`, for example `armed_away` as "Armed away". Only for `toggle`, `info` and `cover`, only when `state` is still `""` after step 10 of 7.2, and only when no template of the item failed (else the watch could not show "template error"). `raw` does not change.

- The order is the order of `async_translate_state` of HA (read, `ha/helpers/translation.py` line 516): the text of the entity (platform and `translation_key` of the entity registry), then the text of the device class, then the text of the domain. With no word, or with a word equal to `raw`, `state` stays `""`.
- The language is the language of the HA system (`hass.config.language`). The watch sends no language, and all watches share one cache of records (7.5).
- The known states above stay with the watch, in the watch language. One exception: `on` and `off` of a `binary_sensor` whose entity or device class has its own word (a door: "Open"), and of an `update` entity ("Update available").
- The integration reads only the translation cache of HA, so a render reads no file and does not wait. While HA has no texts in the cache, `state` stays `""`.
- The integration has no state words of its own: all words come from HA.

**Display precision.** The default line of an `info` item with a `sensor` entity uses `async_rounded_state` of HA (read, `ha/components/sensor/__init__.py` line 148): the precision that the user set on the entity, else the precision that the integration gives. With no precision in the entity registry, the number stays as it is. The decimal mark is a point. Only a text to read is rounded: `raw`, the key of the `states` map, a template and the `level` value keep the full number.

### 7.2 Render order of one item

The integration renders the items of the menu in menu order, parents before children. For one item:

1. `hidden` is true, or a parent group is hidden: for the phone (`menu`, `states`, `call`), no record and no children. Only `ha_menu/preview` renders them, with `hidden: true` (5.2).
2. `visible`. A result that is false gives the record `{"visible": false, "icon": "<icon of step 8>"}` and nothing else (the card draws a grey tile with the icon, 8.7). **Truth rule** (the one rule for `visible` and `confirm.when`): the result is stripped and lowercased. `false`, `0`, `no`, `off`, `none` and `""` are false. All other results are true (for example `locked` and `unknown`). A render error counts as true (the row shows, with the error; a confirm is asked).
3. `state` (or the default of 7.1). Cut to 64 characters.
4. Removed (it was the emoji rule of `emoji_marks`). The state text stays as it is: an emoji in it gives no mark and no color. The other steps keep their numbers.
5. `states` map. The key is the result of `state` when `state` is a template, else `raw`. An exact key match, else `"*"`, else no match. A match gives `text` (replaces the state text when present), `color` and `mark`.
6. `color` template. Its result wins when it is one of the 4 colors. Another result is ignored.
7. Default color, when steps 5 and 6 gave none: the domain defaults below, then `on` for a toggle that is on, then, for a group with `state` `""` and `color` `""`, `on` if one of its toggle children (not hidden, record without `visible: false`) is on; else `muted`. The integration sets this group color after the records of the children. Such a group gets the record field `count: true` (8.5: the watch counts the children, as [list-model.js](watch-app/app/shared/list-model.js) `groupSub` does now, read).
8. `icon` (7.4).
9. `confirm.when`, with the truth rule of step 2. The record `confirm` is the confirm text when a confirm is needed now, else `""`.
10. Type fields: `on` (toggle), `level`, `options` and `option` (select), `position` (cover), `pin` and `pin_locked`, `count` (group).
11. The word of HA (7.1), cut to 64 characters. It comes last, so it changes only the text: the key of the `states` map, the color, the mark, `on` and `confirm.when` use the raw state.

Default colors and marks of 2 domains (only when the item has no `states` map and no `color`):

| Domain | State | Color | Mark |
|---|---|---|---|
| `lock` | `locked` | `ok` | `lock` |
| `lock` | `unlocked`, `open`, `jammed` | `bad` | `lock-open` |
| `cover` | `closed` | `ok` | |
| `cover` | `open` | `bad` | |
| `cover` | `opening`, `closing` | `on` | |

**Render calls.** State lines, colors, icons, `visible` and `confirm.when`: `Template(text, hass).async_render(parse_result=False)`, in the event loop (read, `ha/helpers/template/__init__.py` line 454: `async_render(variables=None, parse_result=True, limited=False, strict=False, log_fn=None, **kwargs)`). Action `target` and `data` values at call time: `async_render(variables, parse_result=True)`, so a template result `"1"` becomes the number 1. A value that is not a template (no `{{` and no `{%`) is sent as it is, so `"door_id": 1` stays a number. Variables at call time: `item_id`, `user_id`, `user_name`.

**Compile once.** Keep one `Template` object for each template field of each item. Make them again after each save (summary, `ha-integration.md` 3: core caches `Template` objects with `lru_cache`).

**Errors.** Each item renders in its own `try` / `except TemplateError` (and `except Exception` as a last guard). A failed field gives the record `error: "template"` and the default of that field. The other items are not touched. The panel preview gets the error text (`ha_menu/preview` `errors`). The phone gets only `error: "template"`.

### 7.3 Hidden and visible

- `hidden: true` items never go to the phone: not in `menu`, not in `states`, not callable (410). Only the admin panel sees them (`ha_menu/preview`).
- `visible` goes into the record. The item stays in the `menu` item list. The watch hides a row whose record has `visible: false`, and shows it again when a later record has no `visible: false`. A hidden row keeps its place in the cache, so `rev` does not change when `visible` changes.

### 7.4 Icons

The record field `icon` is a font name without `mdi:`. The first of these that is in the font list wins:

1. The `icon` field: the static value, or the result of its template (`mdi:<name>`).
2. The `icon` attribute of the entity (`mdi:<name>`).
3. The domain default of the entity: `light` `lightbulb`, `switch` `power-socket-eu`, `fan` `fan`, `lock` `lock`, `cover` `garage`, `valve` `valve`, `climate` `thermostat`, `media_player` `television`, `alarm_control_panel` `shield-home`, `sensor` `gauge`, `input_number` `gauge`, `number` `gauge`, `input_boolean` `toggle-switch-variant`, `script` `play`, `button` `power`.
4. The type default: `action` `play`, `toggle` `power`, `info` `gauge`, `group` `folder-home`, `cover` `garage`, `level` `gauge`, `select` `home-switch`, `app` `home-automation`.

All names above are in the font (read: [mdi-glyphs.js](watch-app/app/shared/mdi-glyphs.js)). The font list is the 657 names of `mdi-glyphs.js` (summary, `current.md` 2.6). The tool `tools/make_icons_json.py` writes them to `custom_components/ha_menu/frontend/icons.json` (a JSON list of names). The backend and the panel read that file. Builder 1 owns the tool and the file: it makes and commits `icons.json` as its first task, before builder 2 needs it. Builder 2 only reads it. A group with no icon of its own and no entity uses the icon of its first child whose icon is not a type default, else `folder-home` (the group rule of [icons.js](watch-app/app/shared/icons.js), read).

**Removed glyphs.** The font has no brand glyphs. 4 names left it: `home-assistant`, `z-wave`, `zigbee` and `dolby`. `REMOVED_ICONS` of `icons.py` gives the new name of each: `home-automation` for the first 3, `speaker` for `dolby`. The load and the import use the new name (6.1, 6.9). A test checks that each new name is in the font.

### 7.5 Time limits and the cache

- **On save** (and in `ha_menu/import`, `ha_menu/menu/validate` and `ha_menu/check_template`): for each template field, `await Template(text, hass).async_render_will_timeout(template_limit_s)` (read, `ha/helpers/template/__init__.py` line 500: it renders in a thread, "intended to check for expensive templates that will make the system unstable"). A slow template is the warning `slow_template`. The save is still allowed. In save and validate, a `tap.target` or `tap.data` template gets the call variables of 7.2 (`item_id`, and `user_id` and `user_name` empty), so `{{ user_name }}` writes no "undefined" warning to the HA log. `ha_menu/check_template` gets only the text, not the field, so it renders with no variables. The import does the same check (6.9).
- **At run time** `async_render` has no timeout (read, the signature above), so HA Menu does not render a template that failed the time check. The menu store keeps the texts of the slow templates of the last save (`slow_templates`, 6.1). The runtime keeps the texts of the slow templates of the last import, in memory only. The renderer of the phone records skips the texts of the last save. The renderer of `ha_menu/preview` skips the texts of the last save and of the last import. A skipped template counts as a template error (7.2): the record gets `error: "template"` and the default of that field, a `confirm.when` counts as true, and a `tap.target` or `tap.data` value at call time gives 422 `template_error`. The key is the template text, not the path, so a skipped template stays skipped when its item moves in the draft. A save with no slow template clears the list.
- The integration measures each item and keeps the maximum time of each item for the diagnostics and the panel.
- **Shared cache.** The records of the whole menu, the chips and the card title are kept for 2 s, keyed by `rev`. All watches share them. A `menu` or `states` request in the 2 s gets the cached records. A save clears the cache. `call` renders its item again, with no cache, and puts the new record into the cache.

### 7.6 The record

A record is a JSON object. The fields `state`, `raw`, `color`, `mark` and `icon` are always present. The other fields are present only when they apply (the Types column). One exception: a `visible: false` record has only `visible` and `icon` (7.2 step 2). **A new record replaces the old record of the item whole.** The watch does not merge field by field: a field that is not in the new record (for example `visible`, `pin_locked`, `error`) is gone. The static fields of 7.7 stay.

| Field | Type | Types | Meaning |
|---|---|---|---|
| `state` | string | all | the state text, max 64 characters, may be `""` |
| `raw` | string | all | the HA state of the entity; `""` when the item has no entity. A select: the current option (7.1) |
| `color` | string | all | `ok`, `bad`, `on`, `muted` |
| `mark` | string | all | `lock`, `lock-open`, `pause`, `""` |
| `icon` | string | all | a font name |
| `visible` | `false` | all | only when the row is hidden now |
| `on` | boolean | toggle | the state is an on state (6.6) |
| `confirm` | string | action, toggle, cover | the confirm text when a confirm is needed now, else `""` |
| `pin` | `true` | action, toggle, cover | the item needs a PIN |
| `pin_locked` | integer | action, toggle, cover | seconds until the PIN lock ends |
| `level` | object | level | `{"value": 60, "min": 0, "max": 100, "step": 10, "unit": "%"}`; `value` is `null` when not known. A fan: the value is on the step (6.6, "Fan steps") |
| `options` | list of strings | select | max 20 |
| `option` | string | select | the current option |
| `position` | integer or null | cover | `current_position`, when the entity has it |
| `count` | `true` | group | the item has no `state` and no `color`: the watch takes the tone from the count of the toggle children (7.2 step 7, 8.5) |
| `hidden` | `true` | all | only in `ha_menu/preview` (5.2): the item is hidden. Never sent to the phone. |
| `error` | `"template"` | all | a template of this item failed |

### 7.7 The MENU answer

`GET /api/ha_menu/menu` gives the top level of 4.5 and an item list. Each item is its static fields plus its record:

| Static field | Types | Meaning |
|---|---|---|
| `id`, `type`, `name` | all | from the menu |
| `arev` | action, toggle, cover, level, select | 6.8 |
| `exit` | action, toggle, cover, level, select | only when true |
| `title`, `items` | group | the screen title (or `name`) and the children (not hidden) |
| `buttons` | cover | 6.4 |
| `app` | app | `{"target": "music"}` |
| `history` | info | only when true |

`opts.hold_ms` is `hold_s * 1000`. `chips` is a list of `{id, icon, text, color}` (rendered, chip text cut to 12 characters). A chip whose template fails gets `text: ""`, `color: "muted"` and `error: "template"`; the watch does not draw a chip with an empty text. A card title whose template fails is `""` (the card shows "HA Menu"). `card` is `{tiles, title, select}`; `tiles` lists only ids that the answer has; `select` is the id of `card.select` when the answer has it, else `""`.

The answer for the example of 6.10 (some items left out):

```json
{
  "api": 1,
  "api_min": 1,
  "integration": "1.0.0",
  "rev": "3f9c0a1b77e2",
  "title": "Home",
  "opts": {"hold_ms": 10000},
  "chips": [
    {"id": "c1a2b3", "icon": "lightbulb-group", "text": "5 on", "color": "on"},
    {"id": "c4d5e6", "icon": "shield-home", "text": "disarmed", "color": "muted"}
  ],
  "card": {"tiles": ["k3f9aa", "m2x1bb", "q8w2cc"], "title": "Alarm disarmed", "select": "k3f9aa"},
  "items": [
    {"id": "k3f9aa", "type": "cover", "name": "Garage", "arev": "0c1d2e3f", "buttons": ["open", "stop", "close"],
     "state": "", "raw": "closed", "color": "ok", "mark": "", "icon": "garage", "confirm": "", "position": null},
    {"id": "m2x1bb", "type": "toggle", "name": "Front door", "arev": "a1b2c3d4", "exit": true,
     "state": "", "raw": "locked", "color": "ok", "mark": "lock", "icon": "door", "on": true, "confirm": "Unlock?"},
    {"id": "q8w2cc", "type": "action", "name": "Goodnight", "arev": "5e6f7a8b",
     "state": "", "raw": "", "color": "muted", "mark": "", "icon": "bed", "confirm": "Goodnight?"},
    {"id": "s4t1dd", "type": "info", "name": "Outside", "history": true,
     "state": "15.6 °C", "raw": "15.6", "color": "muted", "mark": "", "icon": "thermometer"},
    {"id": "b8c2ee", "type": "level", "name": "Kitchen light", "arev": "9c0d1e2f",
     "state": "100 %", "raw": "on", "color": "muted", "mark": "", "icon": "lightbulb",
     "level": {"value": 100, "min": 0, "max": 100, "step": 10, "unit": "%"}},
    {"id": "x7y8ff", "type": "select", "name": "Speed", "arev": "3a4b5c6d",
     "state": "ridiculous_speed", "raw": "ridiculous_speed", "color": "muted", "mark": "", "icon": "home-switch",
     "options": ["light_speed", "ridiculous_speed", "ludicrous_speed"], "option": "ridiculous_speed"},
    {"id": "a9l1gg", "type": "action", "name": "Disarm alarm", "arev": "7e8f9a0b",
     "state": "disarmed", "raw": "disarmed", "color": "muted", "mark": "", "icon": "shield-home", "confirm": "", "pin": true},
    {"id": "g5h7hh", "type": "group", "name": "Kitchen", "title": "Kitchen",
     "state": "", "raw": "", "color": "on", "mark": "", "icon": "home-lightbulb", "count": true,
     "items": [
       {"id": "a1z9ii", "type": "toggle", "name": "Ceiling", "arev": "1f2e3d4c",
        "state": "", "raw": "on", "color": "on", "mark": "", "icon": "lightbulb", "on": true, "confirm": ""},
       {"id": "a4z9ll", "type": "action", "name": "Close the window", "arev": "6b5a4c3d",
        "visible": false, "icon": "window-shutter"}
     ]},
    {"id": "m5u5mm", "type": "app", "name": "Music", "app": {"target": "music"},
     "state": "", "raw": "", "color": "muted", "mark": "", "icon": "play"}
  ]
}
```

The `rev` and `arev` values above are samples. The hidden item `h0d3nn` is not in the answer.

---

## 8. Watch app and Side Service

Builder 3 changes [watch-app/app/](watch-app/app/). The watch uses the new type names and `id` directly (critique I5): no mapping layer. The changes that the operator sees also go on the watch app spec page as a proposal before the build (skill `reviewing-ha-app-changes`, root `CLAUDE.md`).

### 8.1 What the Side Service passes to the watch

- **MENU answer to the watch** = the integration `menu` answer (7.7), plus:
  - `glyph` (integer) next to each `icon` of each item and each chip: the code point from `MDI_GLYPHS` of [mdi-glyphs.js](watch-app/app/shared/mdi-glyphs.js). A name that is not in the map gets no `glyph` (the watch then draws `circle-small`, as [assets.js](watch-app/app/shared/assets.js) `glyphFor` does now).
  - `phone`: `{"demo": false, "haptics": false, "screen_on": false, "reset": "<id or ''>"}` from the settings (8.3). In demo mode `phone.demo` is `true`. The answer has no other demo field.
- **STATES answer to the watch** = `{rev, chips, card, records, phone}`, with `glyph` added to each record icon and chip icon (also the icon of a `visible: false` record). The watch replaces the record fields of each item whole (7.6): it keeps only the static fields (`id`, `type`, `name`, `arev`, `exit`, `title`, `items`, `buttons`, `app`, `history`) and puts the new record over them. `applyStates` of [list-model.js](watch-app/app/shared/list-model.js) merges with `Object.assign` now (read), so it changes. The same rule applies to the `item` of a CALL answer.
- **CALL answer** = `{ok, item, pending?}` with `glyph` added to `item`.
- **HISTORY answer** = the integration answer of 4.7 as it is.
- The Side Service keeps no menu copy. It keeps only `goodBase` (the address that answered last) and the last `ctx`. After a request that no address answers, the next `CALL` checks the addresses again (8.2), if no other request found a new `goodBase` meanwhile.

### 8.2 Watch messages (zml)

The watch sends `{method, params}`. Every request has `params.ctx = {"src": <deviceSource>, "wid": "<watch key>", "app": "<version name>", "build": <version code>}`. The Side Service makes the 4.1 headers from it.

| Method | Params | Side Service does | Answer |
|---|---|---|---|
| `MENU` | `ctx` | `GET /menu` | MENU answer (8.1) |
| `STATES` | `rev`, `ctx` | `GET /states?rev=` | STATES answer (8.1) |
| `CALL` | `id`, `arev`, `request_id`, `on?`, `confirmed?`, `pin?`, `value?`, `option?`, `button?`, `ctx` | `POST /call` with `budget_ms` (4.2), on one address only: `goodBase`, else address 1. With no `goodBase` and 2 addresses, a `GET /info` on the addresses in order picks the address first (an HTTP answer counts); no answer in time gives `NETWORK` and no POST. A `CALL` that gets no answer is not sent to the other address. The next `CALL` picks the address again with the same `GET /info`. If no address answers it in time, the `POST` goes to `goodBase`, because that address can be slow | `{ok, item, pending?}` |
| `HISTORY` | `id`, `ctx` | `GET /history?id=` | 4.7 |
| `DEMO` | `on` (boolean) | writes the setting `demo` | `{ok: true}`. The watch then sends `MENU` at once. |

Errors are plain objects `{code, message, status?, demo}` (`demo`: the demo setting now, 8.7 "Demo switch") plus the extra fields of 4.6 (`confirm`, `tries_left`, `retry_after_s`, `retry_after_ms`, `api`, `api_min`). `toPlainError` of [errors.js](watch-app/app/shared/errors.js) must keep these fields.

Before any fetch, the Side Service checks the settings: demo on: answer from the demo (8.10). No address or no token: `NOT_SET_UP` (the code `NO_ADDRESS` of [errors.js](watch-app/app/shared/errors.js) goes away: it becomes `NOT_SET_UP`). No address that is `http(s)://host[:port]` with an optional `/` at the end: `BAD_ADDRESS`. If one address is valid and the other one is not, the Side Service uses only the valid one, and the other one gets no request. A token that fails the character check (8.3): `BAD_TOKEN`. These send nothing to HA. The Side Service reads the settings at each request, so after a change of `demo`, an address or the token, the next request gets the demo, `NOT_SET_UP` or the real HA at once.

### 8.3 Settings App

Labels follow the phone language (critique N15; inferred: the Settings App reads `setting/i18n/<lang>.po`, summary, `zeppos.md` "i18n").

| Key | Control | Default | Rule |
|---|---|---|---|
| `haUrl` | TextInput "HA address" | `""` (placeholder `https://homeassistant.local:8123`) | The private default goes away (E2). A new non-empty value writes `demo` = `"0"` (critique I2). |
| `haUrl2` | TextInput "Second address" | `""` | optional. `haUrl` and `haUrl2`: a value that is not `http(s)://host[:port]` shows a red line "This address is not used. Write it as http(s)://host[:port], with no path." (sk-SK "Táto adresa sa nepoužíva. Napíš ju ako http(s)://host[:port], bez cesty.") under its field. |
| `token` | TextInput "Token" | `""` | Never shown, as now ([settings.js](watch-app/app/shared/settings.js) `tokenPlaceholder`). Character check: `^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$` (a JWT, 3 parts). A failed check shows a red line "The token is not complete or has a wrong character. Copy it again." under the field. |
| `demo` | Toggle "Demo mode" | `"0"` | 8.10 |
| `haptics` | Toggle "Buzz on the result" | `"0"` | 8.8 |
| `screenOn` | Toggle "Screen stays on" | `"0"` | 8.8 |
| `tokenRemove` | Button "Remove token", shows only when a token is set | | The first tap writes `"1"`: the page shows the buttons "Yes, remove" and "Cancel". "Yes, remove" writes `token` = `""`. Each of the two, and a new token, writes `tokenRemove` = `""`. The token stays valid in HA. |
| `resetCache` | Button "Reset cache" | | writes a new id (as `testRequest` does now). The id starts with the time of the press in ms, `<ms>-<number>`: the page shows that time for 24 h. The Side Service clears its memory and sends the id in `phone.reset`. The watch clears its cache when the id is new, then reads `MENU`. |
| `testRequest`, `testResult` | Button "Test" and its result | | below |
| `supportText` | TextInput, multiline, "Support text" | | written by the Side Service; the user copies it by hand (critique N12: no clipboard API is documented) |

The key `menuPath` goes away. The Side Service ignores it.

**Order.** A status line, then 3 sections: "Home Assistant" (HA address, token, second address, demo, Test), "Watch options" (haptics, screen on), "Troubleshooting" (Reset cache, support text, Remove token).

**Look.** The dark page of the spec picture. A box shows the value of its field, the hidden token, or "(empty)". The on/off rows are `View`s with a tap, because `Toggle` has no style prop.

**Status line.** The first rule that is true gives the text: the demo is on; a settings error of 8.2; the Test runs; no Test; the last line of the Test result ("Test OK, 9 items" or the error).

**Edit.** A changed address, a new or removed token and a changed demo option write `testRequest` = `""` before the new value, so an old result never shows for new values. The `DEMO` request of the watch does the same.

**Test** (critique I11 #29). For each address that is set, in order: `GET /info`. Then, on the first address that answered with `allowed: true`: `GET /menu`. The result has one line for each address and a last line:

```
Address 1: OK, HA Menu 1.0.0, user Watch
Address 2: HA unreachable
OK, 9 items
```

When no address is good, there is no last line: the status line has the error. A failed line has its fix under it for `BAD_ADDRESS`, `BAD_TOKEN`, `AUTH`, `NETWORK`, `TIMEOUT`, `NO_INTEGRATION` and `NOT_ALLOWED`. While the Test runs, a hint says to tap Test again after 30 s: a new id starts the Side Service again.

The text of a failed line comes from the error code (8.6). `allowed: false` gives "User Watch is not allowed in HA Menu". `api` below the app minimum gives "Update the HA Menu integration". `api_min` above the app API gives "Update the HA Menu app". In demo mode the Test sends nothing: the stored result has `demo: true`, and it answers from the demo menu with no address line, only "Demo: nothing is sent" and "OK, N items" (N: the items of the demo home screen), and the support text does not change.

**Support text** (E12). Written after each Test and after each watch request that failed. No address, no token, no names:

```
HA Menu app 1.0.0 (API 1), watch 10551552
Integration 1.0.0 (API 1, min 1)
Last error: NOT_ALLOWED (HTTP 403)
Test: address 1 OK, address 2 NETWORK
```

### 8.4 Timed refresh (E1, critique I4)

- While the home list or a group list shows, the page sends `STATES` 8 s after the answer (good or bad) of the last read. Not on a fixed interval. Not while a read waits ([reader.js](watch-app/app/shared/reader.js) `start()` already refuses a second read).
- A timed read is a **background read**:
  - It does not call `clearResults()`: an error or "unchanged" text stays until the next foreground read or tap. One exception: the text of a toggle goes away when its new record has another `on` than the call sent. Else the text hides the new state, and the next tap undoes the action. A row in its hold (8.5) keeps its text until the hold ends.
  - It does not cancel a confirm.
  - Its error shows a strip only after 2 background failures in a row. A good answer ends the count and the strip.
- **A CALL answer wins.** The page keeps, for each id, the time of its last CALL answer. When a STATES answer comes, it drops the record of each id whose CALL answer came after that STATES request started.
- **Stop** after `AUTH`, `NOT_ALLOWED`, `NO_INTEGRATION`, `UPDATE_APP`, `UPDATE_INTEGRATION`, `NOT_SET_UP`, `BAD_ADDRESS`, `BAD_TOKEN`, and when Bluetooth is lost. HA can ban an address after failed logins (thread report, summary, `amazha.md` #20; the ban rule is inferred). **Start again** after SELECT held, a new page, a good foreground read, or Bluetooth back.
- A `STATES` 409 (`STALE_MENU`) reads `MENU` at once, as now.
- The cover, level, select, PIN and history screens do not run the timed refresh.

### 8.5 Rows and screens

**Rows.** `list-model.js` `rowFor` reads the new fields:

| Type | `kind` | State line | Right part | Tap |
|---|---|---|---|---|
| `action` | item | `state`, else the tap hint ("tap", or "tap 2x" when `confirm` is not empty) | none | call |
| `toggle` | item | `state`, else the text of `raw` | the pill from `on` | call |
| `info` | item | `state`, else the text of `raw` | chevron if `history` | history screen, or none |
| `group` | group | `state`, else "N of M on" from the toggle children | chevron | open the group |
| `cover` | item | `state`, else the text of `raw` | chevron | cover screen |
| `level` | item | `state` | chevron | level screen |
| `select` | item | `state` | chevron | select screen |
| `app` | item | `""` | chevron | `launchApp` |
| other | unsupported | "not supported" | none | none |

Tone and lead come from the record `color` and `mark`. A record with `visible: false` hides the row. A record with `error: "template"` and an empty state shows "template error" in grey.

**Group count.** The watch counts the toggle children of a group whose record has no `visible: false`: M is their number, N the number with `on: true`, as [list-model.js](watch-app/app/shared/list-model.js) `groupSub` does now (read, line 77). When the group record `state` is `""`, the state line is `groupCountOn` ("N of M on"); a group with no toggle child has no state line. When the group record has `count: true` (no `state` and no `color` in the item, 7.2 step 7), the tone is also from the count: `on` when N > 0, else `muted`. Else the tone is the record `color`. The watch counts again after each new record of a child (STATES or a CALL answer), so a CALL answer of a child updates the group row at once.

**request_id.** The watch makes one for each user action: `<wid>-<Date.now() base 36>-<random base 36, 6 characters>`. It does not use `getRandomValues` (API 5.0, summary, `zeppos.md`). The row keeps it until the result shows. Retry on the card sends the same id. A new tap sends a new id.

**Confirm.** As now: 3 s, the second tap 0.6 s or more after the first. CALL sends `confirmed: true` after the confirm taps. A 428 `CONFIRM` answer puts the row into the confirm state with the text of the error (`confirm`), as if the first tap had armed it. The row then needs one more tap.

**Hold** (critique I3). After "no answer" the row sends nothing for `opts.hold_ms` (default 10000; `NO_ANSWER_HOLD_MS` of [row-actions.js](watch-app/app/shared/row-actions.js) becomes this value).

**Results.** `ok` with `pending: true`: the row shows "sent" for `DONE_MS`, then the page reads `STATES` at once. A `toggle`, 200, not `pending`, and the record `on` equals the `on` that the watch sent: the row shows "unchanged", as now (read, [row-actions.js](watch-app/app/shared/row-actions.js) lines 216 to 218). A `pending` answer never gives "unchanged", so a slow lock, cover or valve shows "sent" and then its real state (4.6 step 14). `BUSY`: the row shows "still running", no hold. Other errors: 8.6.

**Exit (E7).** After a good result (not `pending`) of an item with `exit: true`: show "done" for 1 s, then `home()` of `@zos/router` (summary, `zeppos.md`; `home.mdx` exists, critique). Test on the watch from a list and from the card (critique N7: AmazHA had a blank home screen on this path).

**PIN pad (M8).** An item with `pin: true`: the tap (after the confirm, if any) opens the PIN screen. 12 keys: 1 to 9, delete, 0, OK (text `pinOk`). UP and DOWN move the focus ring over the keys, SELECT presses. 4 to 8 digits. OK sends CALL with `pin` and a new `request_id`. `PIN_WRONG`: "Wrong PIN, N left", the digits clear, the screen stays. `PIN_LOCKED`: "Locked for N min", back to the list. Another error (for example `ACTION_FAILED` when the alarm is unavailable): its text of 8.6 for 3 s, then back to the list. The digits are never stored or logged. `pin_locked` in the record: the row shows "locked" and the tap opens nothing.

**Cover screen (M3).** The state in large type (the text of `state` or `raw`, and `position` when known). Buttons from `buttons`, in this order. UP and DOWN move the ring, SELECT or a tap presses: CALL with `button`. Confirm and PIN apply before the press. The screen stays open and shows the new state from the answer.

**Level screen (M4).** The value in large type with the unit, and a bar. UP and DOWN (and + and - buttons for touch) change a local value by `step` between `min` and `max`. A step that passes `max` stops at `max` (when `max` is not on the step grid). SELECT or the OK button sends CALL with `value`. BACK leaves with no call. The screen shows the new value from the answer. If `level.value` is `null`, the screen shows `levelUnknown` ("--") and the local value starts at `min`; SELECT sends only after UP or DOWN changed the value. `level.value` is the real value (a fan: the value on its step, 6.6, "Fan steps") and can be off the step grid (a light at brightness 110 of 255 is 43 %). The call refuses such a value (6.6), so SELECT sends a value with no change only when it is on the step grid or `max`; else SELECT sends only after UP or DOWN.

**Select screen (M5).** A list of `options` with a check mark on `option`. A tap or SELECT sends CALL with `option`. The mark moves after the answer.

**History screen (M6).** `HISTORY` request. The value `now` and the unit in large type, 24 bars (`HISTOGRAM`, API 2.0, summary, `zeppos.md`), `null` bars empty, the texts `historySpan`, `historyMin` and `historyMax` under it. No refresh. `NO_HISTORY` (4.7): the screen shows `historyNone`.

**App row (M7).** Call `launchApp({ appId: <constant of 6.6>, native: true })` of `@zos/router` in `try` / `catch` (summary, `zeppos.md`: `launchApp({ appId, url, native, params })`). The doc gives `checkSystemApp(option): void`, with no return value (read, `router/checkSystemApp.mdx`, "Type"). So use the result of `checkSystemApp(appId)` only if the simulator shows a return value. If an exception occurs, or nothing opens: "not available on this watch" (`notAvailable`). Builder 3 tests each target in the simulator and records the result in [platform.md](watch-app/platform.md).

**Chips (T5).** Home screen only: one line of up to 3 chips above the list: the glyph and the text in the chip color. No tap. The watch draws the chips in order and stops at the first chip that does not fit whole on the line. The panel preview shows the same cut and a warning.

### 8.6 Error codes, strips and texts

| HTTP from HA Menu | Watch code | Read (MENU, STATES): strip or note | CALL: strip or row |
|---|---|---|---|
| (settings) | `NOT_SET_UP` | no cache: the "Not set up" screen (8.10); with a cache: strip "Not set up" (`notSetUp`) | strip |
| (settings) | `BAD_ADDRESS` | strip "Wrong address" | strip |
| (settings) | `BAD_TOKEN` | strip "Check the token" | strip |
| fetch fails | `NETWORK` | strip "HA unreachable" | strip |
| no answer | `TIMEOUT` | strip "HA unreachable" | row "No answer", hold |
| 401 | `AUTH` | strip "Check the token" | strip |
| 403 | `NOT_ALLOWED` | strip "User not allowed" | strip |
| 404 (any) | `NO_INTEGRATION` | strip "Install HA Menu in HA" | strip |
| 426, or `api_min` above the app API | `UPDATE_APP` | strip "Update the app" | strip |
| `api` below the app minimum | `UPDATE_INTEGRATION` | strip "Update HA Menu in HA" | strip |
| 409 | `STALE_MENU` | MENU again, no text | row "Menu changed", then MENU |
| 400 `no_action`, 410, 422 `template_error`, 422 `no_service` | `BAD_ITEM` | | row "Bad item" (with no body: 400 and 422 give `BAD_REQUEST` and `BAD_VALUE`) |
| 400 `bad_request` | `BAD_REQUEST` | note "Error" | row "Error" |
| 422 `bad_value` | `BAD_VALUE` | | row or screen "Bad value" |
| 428 | `CONFIRM` | | confirm state (8.5) |
| 429 | `BUSY` | | row "Still running" |
| 406 | `PIN_WRONG` | | PIN screen "Wrong PIN, N left" (no N when there is no body) |
| 423 | `PIN_LOCKED` | | "Locked for N min" |
| 412 | `PIN_NOT_SET` | | row "Set the PIN in HA" |
| 502 | `ACTION_FAILED` | | row "Action failed" |
| `HISTORY`: 410, 422, 503 (4.7) | `NO_HISTORY` | history screen "No history" (`historyNone`) | |
| other non-2xx | `HTTP` | note "Error: HTTP <code>" | row "Error: HTTP <code>" |
| body not JSON | `BAD_BODY` | note "Bad answer" | row "Bad answer" |
| a bug in the Side Service | `INTERNAL` | note "Error" (`error`) | row "Error" |
| no Bluetooth to the phone (watch side) | (no code) | strip "Phone unreachable" (`phoneUnavailable`), as now | strip, as now |

The zml codes keep their meaning ([texts.js](watch-app/app/shared/texts.js) `errorText`, read). `BAD_MENU`, `UNKNOWN_METHOD` and `INTERNAL` stay. `NO_ADDRESS` becomes `NOT_SET_UP` (8.2). The 400 `no_action` row and the 422 `bad_value` row use the body; the no-body fallback is the table of 4.6, "Mapping". The Side Service reads `api` and `api_min` of each `menu` answer: `api < APP_API_MIN` gives `UPDATE_INTEGRATION`, `api_min > APP_API` gives `UPDATE_APP`. Release 1: `APP_API = 1`, `APP_API_MIN = 1`.

### 8.7 Shortcut card

- **Tiles (E3, critique N2).** The ids of `card.tiles`, looked up in the cached menu at all levels. An id that is not in the cache is skipped. An empty `card.tiles` gives the first 3 top-level items. Then the tile "More" (opens the home screen), as now.
- A tile whose record has `visible: false` is grey, with its name and the icon of the record. Its tap opens the app on the item.
- **Open the app on the item.** For a top-level item: `push({url: "page/home/index.page", params: JSON.stringify({focus: <id>})})`. For a child: `push({url: "page/group/index.page", params: JSON.stringify({id: <group id>, focus: <id>})})`, as the card opens a page now (read, [app-widget/index.js](watch-app/app/app-widget/index.js) line 36). The page puts the focus ring on the row of `focus` and scrolls to it. A row with `visible: false` is not drawn, so the ring goes to the first row.
- **Title (T6).** `card.title` from the cache, else "HA Menu", with the age of the states ("2 min ago"), as now. The title is as old as the last read of the app (critique: "the card cannot use Bluetooth").
- **Taps.** `action` and `toggle` tiles: 2 taps, 3 when `confirm` is not empty (as now: `CARD_TAPS`, `CARD_TAPS_CONFIRM` of [card-action.js](watch-app/app/shared/card-action.js)). A 428 on the card: the screen goes to the confirm state and asks for one more tap (critique N11). A tile of an item with `pin: true` opens the PIN screen. `group` opens the group screen. `cover`, `level`, `select`, `info` with history, `app`: open the screen of the item. `info` with no history: opens the app on the item (above).
- **Retry** (critique I11 #24). The error screen of the card action shows "Retry" for `TIMEOUT`, `NETWORK`, `BUSY` and zml timeouts, for 5 s. A tap sends CALL with the same `request_id`.
- **Build id** (critique I11 #34). The cache holds `build` (the app version code of the page that wrote it). The card compares it with its own code constant. A difference shows "Restart the watch" under the title.
- **Demo.** In demo mode (`phone.demo` of the cache is `true`) the card shows the line "Demo" (`cardDemo`) (critique I2).
- **SELECT key.** The card registers `onKey` of `@zos/interaction` in `onResume` and keeps a focus flag (true in `onResume`, false in `onPause` and `onDestroy`). It does not call `offKey`: `onKey` has one registration, and an `offKey` could remove the keys of the page that the card opened. With the focus, a SELECT click does the tap of a tile for the item of `card.select` (the item is looked up in the cached menu at all levels, as a tile; the press is tap 1, see "Taps"). An empty `card.select`, an id that is not in the cache, or no cache: the home screen. Every other key, and SELECT with no focus, returns false (the system action).

**Cache v2.** Key `ha-menu.cache`, value `{v: 2, at, build, reset, menu}`. `menu` is the MENU answer with the records merged by `id`, with `phone`. `CACHE_VERSION` becomes 2, so an old cache is not read ([cache.js](watch-app/app/shared/cache.js), read). `validItems` checks a string `id` and a string `type`.

**Demo switch.** The Side Service puts `demo` (the setting now, a boolean) into each answer: `phone.demo` in MENU and STATES answers, and the field `demo` in each error object (8.2). When this value differs from the `phone.demo` of the cache, the watch clears the cache, then handles the answer as with no cache: a MENU answer is drawn, a STATES answer is dropped and the watch sends `MENU`, an error shows its screen or strip (for example `NOT_SET_UP` gives the "Not set up" screen). So a demo menu does not stay in the cache or on the card after the demo ends. A CALL sent before the first answer after the switch can carry a demo id; HA answers 410 `unknown_item`, and the error carries `demo`, so the cache is cleared.

### 8.8 Haptics and screen-on (E10, E11)

- **Haptics.** `phone.haptics` true: the page gives `buzz` to [row-actions.js](watch-app/app/shared/row-actions.js) (the optional hook exists, read) and to the card action. It buzzes only for `ok` and `error`, never for `tap`. `ok`: `VIBRATOR_SCENE_SHORT_MIDDLE`; `error`: `VIBRATOR_SCENE_DURATION` (summary, `zeppos.md` "Vibration": modes of `Vibrator.start`, API 2.0).
- **Screen-on.** `phone.screen_on` true: each page of the app calls `setPageBrightTime({ brightTime: 300000 })` and `pauseDropWristScreenOff({ duration: 300000 })` at build, and again after a key or a tap (at most once each 60 s). The system resets them when the page closes (summary, `zeppos.md` "Screen and dialogs").
- Both are off by default. SPEC.md now says "The app does not vibrate": the spec proposal changes this to "The app vibrates only when the option is on".

### 8.9 Texts (M1)

- Watch: `page/i18n/en-US.po` and `page/i18n/sk-SK.po`, read with `getText` of `@zos/i18n` (summary, `zeppos.md` "i18n"). The watch language decides. Other languages use `en-US` (`defaultLanguage`).
- The card: the same keys. That `app-widget` can use `getText` is inferred: builder 3 checks it in the simulator; else the card imports a small JS table chosen by `getLanguage()`.
- Settings App: `setting/i18n/en-US.po`, `setting/i18n/sk-SK.po`. The phone language decides.
- Shared modules do not import `@zos/i18n`. They get a function `t(key, vars)`. Node tests give a `t` made from the `.po` files. The texts with numbers use variables, not string joins, so each language has its own word order (summary, `current.md` 5.1). The card group text is its own key, not a string replace.
- `app.json` `i18n` has `en-US` and `sk-SK`, `appName` "HA Menu" in both.

| Key | en-US | sk-SK |
|---|---|---|
| `loading` | Loading... | Načítavam... |
| `unsupported` | not supported | nepodporované |
| `phoneUnavailable` | Phone unreachable | Telefón nedostupný |
| `haUnavailable` | HA unreachable | HA nedostupný |
| `badToken` | Check the token | Zlý token |
| `notAllowed` | User not allowed | Používateľ nemá prístup |
| `noIntegration` | Install HA Menu in HA | Nainštaluj HA Menu v HA |
| `updateApp` | Update the app | Aktualizuj aplikáciu |
| `updateIntegration` | Update HA Menu in HA | Aktualizuj HA Menu v HA |
| `badAddress` | Wrong address | Zlá adresa |
| `noAnswer` | No answer | Bez odpovede |
| `httpError` | Error: HTTP {code} | Chyba: HTTP {code} |
| `badAnswer` | Bad answer | Chybná odpoveď |
| `tapHint` | tap | ťukni |
| `tapHintConfirm` | tap 2x | ťukni 2x |
| `stateOn` | on | zapnuté |
| `stateOff` | off | vypnuté |
| `stateUnavailable` | unavailable | nedostupné |
| `stateUnknown` | unknown | neznáme |
| `stateLocked` | locked | zamknuté |
| `stateUnlocked` | unlocked | odomknuté |
| `stateOpen` | open | otvorené |
| `stateClosed` | closed | zatvorené |
| `stateOpening` | opening | otvára sa |
| `stateClosing` | closing | zatvára sa |
| `stateJammed` | jammed | zaseknuté |
| `stateLocking` | locking | zamyká sa |
| `stateUnlocking` | unlocking | odomyká sa |
| `tapAgain` | Tap again | Ťukni znova |
| `tapMore` | Tap {n}x more | Ťukni ešte {n}x |
| `sending` | sending... | posielam... |
| `done` | done | hotovo |
| `sent` | sent | odoslané |
| `unchanged` | unchanged | nezmenené |
| `stillRunning` | still running | ešte beží |
| `badItem` | Bad item | Chybná položka |
| `badValue` | Bad value | Chybná hodnota |
| `actionFailed` | Action failed | Akcia zlyhala |
| `menuChanged` | Menu changed | Menu sa zmenilo |
| `templateError` | template error | chyba šablóny |
| `groupCountOn` | {on} of {all} on | {on} z {all} zapnuté |
| `groupCount` | {on} of {all} | {on} z {all} |
| `emptyMenu` | The menu is empty | Menu je prázdne |
| `error` | Error | Chyba |
| `ageNow` | just now | pred chvíľou |
| `ageMin` | {n} min ago | pred {n} min |
| `ageHour` | {n} h ago | pred {n} h |
| `ageDay` | {n} d ago | pred {n} d |
| `cardEmpty` | No data yet | Zatiaľ bez údajov |
| `cardEmptyHint` | Tap to open HA Menu | Ťukni a otvor HA Menu |
| `cardMore` | More | Ďalšie |
| `restartWatch` | Restart the watch | Reštartuj hodinky |
| `retry` | Retry | Skúsiť znova |
| `demo` | Demo: nothing is sent | Demo: nič sa neposiela |
| `cardDemo` | Demo | Demo |
| `notSetUp` | Not set up | Nie je nastavené |
| `notSetUpHint` | Zepp app: your watch, HA Menu, Settings. Add the HA address and the token. | Aplikácia Zepp: hodinky, HA Menu, Nastavenia. Zadaj adresu HA a token. |
| `tryDemo` | Try the demo | Vyskúšať demo |
| `pinTitle` | Enter the PIN | Zadaj PIN |
| `pinWrong` | Wrong PIN, {n} left | Zlý PIN, ostáva {n} |
| `pinLocked` | Locked for {n} min | Zamknuté na {n} min |
| `pinNotSet` | Set the PIN in HA | Nastav PIN v HA |
| `pinOk` | OK | OK |
| `levelUnknown` | -- | -- |
| `historySpan` | last 6 h | posledných 6 h |
| `historyMin` | min {v} | min {v} |
| `historyMax` | max {v} | max {v} |
| `historyNone` | No history | Bez histórie |
| `locked` | locked | zamknuté |
| `notAvailable` | not available on this watch | na týchto hodinkách nie je |
| `open` | Open | Otvoriť |
| `stop` | Stop | Stop |
| `close` | Close | Zatvoriť |

The Settings App keys (`haAddress`, `secondAddress`, `addressNotUsed`, `token`, `tokenHidden`, `tokenBadChars`, `test`, `testRunning`, `testOk` "OK, {n} items" / "OK, {n} položiek" with the Slovak plural of [texts.js](watch-app/app/shared/texts.js) `itemsWord`, `addressLine`, `demoMode`, `haptics`, `screenOn`, `resetCache`, `supportText`, `removeToken`, the `status`, `fix` and hint texts, and the 8.3 result texts) follow the same rules. Builder 3 writes them.

### 8.10 Demo mode (M2, critique I2)

- The demo starts only by an explicit action: the Settings toggle "Demo mode", or the row "Try the demo" on the "Not set up" screen (the watch sends `DEMO {on: true}`).
- "Not set up" screen: shown when a read gets `NOT_SET_UP` and there is no cache. It has the title, the hint text (8.9) and one row "Try the demo". With a cache, `NOT_SET_UP` shows the cached screen and the strip "Not set up" (8.6).
- After `DEMO {on: true}` the watch sends `MENU` at once. The answer has `phone.demo: true`, so the cache rule of 8.7 ("Demo switch") applies.
- In demo mode the Side Service answers `MENU`, `STATES`, `CALL` and `HISTORY` from `shared/demo.js`: a sample home with generic names and ids, in the shape of 7.7 (at least one item of each of the 8 types, a group, 2 chips, a card title, a PIN item with the PIN `1234`). `CALL` changes the demo state in memory and answers after 600 ms. No request leaves the phone.
- Every screen shows the line "Demo: nothing is sent" (`demo`). The card shows "Demo" (`cardDemo`).
- A new HA address in the Settings App turns the demo off. Builder 3 makes the store screenshots from the demo (critique N8).

### 8.11 `app.json` (critique I1)

- `targets.default.platforms`: the `deviceSource` values of the 13 round 480 x 480 watches with API_LEVEL 3.0 or higher, from the device data of the Zeus CLI ([platform.md](watch-app/platform.md), "Watches"). The T-Rex 3 Pro 48mm is first. Each entry has a `name` for the model, and the `st` and `dw` of the first single entry `{"st": "r", "dw": 480}`:

  | `name` | Model | `deviceSource` |
  |---|---|---|
  | `trex3pro48` | T-Rex 3 Pro 48mm | `10551552`, `10551553`, `10551555` |
  | `trex3` | T-Rex 3 | `8716544`, `8716545`, `8716547` |
  | `trexultra2` | T-Rex Ultra 2 | `10879232`, `10879233`, `10879235` |
  | `cheetahpro` | Cheetah Pro | `8126720`, `8126721` |
  | `cheetahprokk` | Cheetah Pro Kelvin Kiptum | `8126727` |
  | `cheetah2ultra` | Cheetah 2 Ultra | `9978112`, `9978113` |
  | `balance` | Balance | `8519936`, `8519937`, `8519939` |
  | `balance2` | Balance 2 | `9568512`, `9568513`, `9568515` |
  | `balance2xt` | Balance 2 XT | `10486016`, `10486017`, `10486019` |
  | `balance3` | Balance 3 | `11141376`, `11141377`, `11141379` |
  | `balance3ti` | Balance 3 Ti | `11145472`, `11145473`, `11145475` |
  | `balanceultra` | Balance Ultra | `11075840`, `11075841`, `11092224`, `11092225` |
  | `activemax` | Active Max | `10813697`, `10813699` |

  `deviceSource` and `st` are allowed in v3 (read, `app-json.mdx` lines 291 to 293). The assets are in [assets/default.r/](watch-app/app/assets/default.r/), and the screen qualifier `r` selects that folder (read, `screen-adaption.md` lines 79 to 93). `dw` is not in the platforms table of `app-json.mdx`; it stays because the build uses it. That the list limits the store is inferred: check the device list after the first upload. `tests/test_watches.py` checks that `MODELS` of `const.py` has the same codes.
- **Check after the change:** run `zeus build`. Then confirm that the build output holds `fonts/mdi.ttf` and the row icons, and that the simulator draws the glyphs.
- `runtime.apiVersion`: `compatible` `3.0`, `target` `3.0`, `minVersion` `3.0`, so the 3 values agree (critique I1; inferred that a review can stop on a mismatch). 3.0 is the highest API_LEVEL that the app needs ([platform.md](watch-app/platform.md), "Watches").
- New pages: `page/setup/index.page`, `page/cover/index.page`, `page/level/index.page`, `page/select/index.page`, `page/pin/index.page`, `page/history/index.page`.
- `description`: generic English text, no "Private use.". `appId` `1139344` (registered for this app) and `vender` `mcsdodo`.

### 8.12 Watch and phone files

| File | Change |
|---|---|
| `shared/messages.js` | methods `HISTORY`, `DEMO`; params of 8.2; `TOGGLE_POLL_MS` and `TOGGLE_SETTLE_MS` go; new `REFRESH_MS = 8000` |
| `shared/errors.js` | the codes of 8.6; `toPlainError` keeps the extra fields |
| `shared/ha-client.js` | the 5 endpoints, the headers, the status mapping of 8.6; one address for `POST /call`; no template |
| `shared/side-handler.js` | the methods of 8.2, demo, glyph map, `phone` block, support text |
| `shared/settings.js`, `shared/settings-test.js`, `setting/index.js` | 8.3 |
| `shared/demo.js` | new, 8.10 |
| `shared/menu.js`, `shared/states.js`, `shared/emoji.js`, `shared/actions.js` | deleted. `shared/icons.js` keeps only `glyphOf` (or the Side Service imports `MDI_GLYPHS` directly). |
| `shared/cache.js` | v2, `id`, `build`, `reset` |
| `shared/list-model.js`, `shared/card-model.js`, `shared/card-action.js`, `shared/row-actions.js`, `shared/link.js`, `shared/texts.js` | `id`, the 8 types, records, the texts of 8.9 through `t()`, the codes of 8.6, `request_id`, hold from `opts`, background read |
| `page/common/list-page.js` | timed refresh, chips, demo line, haptics, screen-on, the `focus` param of the card (8.7) |
| `page/setup`, `page/cover`, `page/level`, `page/select`, `page/pin`, `page/history` | new screens |
| `app-widget/index.js` | tiles, title, build check, demo line |
| `app.json` | 8.11 |
| `tests/*.test.mjs` | follow the changes; fixtures from the JSON of sections 4 to 7 with generic ids |

---

## 9. Auth

### 9.1 The phone user

- The phone uses a long-lived token of a normal (not admin) HA user. Any active user can have a long-lived token (summary, `ha-integration.md` 2.2; read, `ha/components/auth/__init__.py` line 645: `auth/long_lived_access_token` has `ws_require_user()` and no admin check).
- The phone views render the templates. `Template.async_render` has no user check (summary, `ha-integration.md` 3). So the token needs no admin, and `/api/template` (admin only) is not used.
- **Limit.** A non-admin token does not confine the phone to the menu: `POST /api/services/...` has no admin gate, and the default "Users" policy allows all entities (summary, `ha-integration.md` 5.2). The panel and the README say this.
- **Rendered states and policies** (critique N1). With the default "Users" policy, the records show nothing that `/api/states` does not show to the same user. With a custom or read-only policy, a template can show states that the user cannot read through `/api/states` (inferred). The admin chooses the templates, so this is the admin's choice. The README says it.
- The action runs with `Context(user_id=<phone user id>)`. For an entity service, HA checks `POLICY_CONTROL` for a non-admin user (summary, `ha-integration.md` 5.2). The logbook names the user, for example "Watch" (inferred).

### 9.2 Allowed users

- Option `allowed_users`: a list of HA user ids. **An empty list means no phone access** (critique N1): `menu`, `states`, `call` and `history` answer 403 `not_allowed`; `info` answers `allowed: false`.
- The panel (Settings tab) and the options flow edit the list. The token button adds its user. An admin user may be in the list; the panel shows a warning next to it.
- HA has no user selector (read: `ha/helpers/selector.py` has no `UserSelector` class). The options flow field is `SelectSelector(SelectSelectorConfig(options=[...], multiple=True))`, with the options from `await hass.auth.async_get_users()`: users with `system_generated` false and `is_active` true, value the user id, label the user name. The form suggests only the ids of the list that are in these options. The HA form sends the suggested values back, and the select refuses an id that is not an option (an inactive or deleted user) before the step runs. So such an id leaves the list at the next save of the form.
- A deactivated user cannot use a token: HA refuses it before the view (read, `ha/components/http/auth_util.py` line 19: `if not user.is_active: return "User is not active"`).

### 9.3 "Make a watch token" (critique I7, N14)

`ha_menu/token/create` (admin only). All calls were read in `ha/auth/__init__.py` (line numbers of 2026.11.2):

1. `owner = await hass.auth.async_get_owner()` (line 246). If `None`: error `failed`, "Finish the HA onboarding first". Reason: `async_create_user` makes the new user the owner when HA has no owner yet (line 301: `if await self._user_should_be_owner():` sets `is_owner`).
2. The user: `entry.data["watch_user_id"]` and `await hass.auth.async_get_user(user_id)` (line 242). If there is none, or it is not active, or it is `system_generated`: `user = await hass.auth.async_create_user(name, group_ids=[GROUP_ID_USER], local_only=False)` (line 286; `GROUP_ID_USER = "system-users"`, read, `ha/auth/const.py` line 10). Store `user.id` in `entry.data["watch_user_id"]` with `hass.config_entries.async_update_entry`. Do not look the user up by name.
3. Remove the old token of HA Menu: for each `rt` in `list(user.refresh_tokens.values())` with `rt.token_type == TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN` and `rt.client_name == "HA Menu"`: `hass.auth.async_remove_refresh_token(rt)` (line 559). Reason: a second long-lived token with the same `client_name` raises `ValueError(f"{client_name} already exists")` (read, line 533).
4. `rt = await hass.auth.async_create_refresh_token(user, client_name="HA Menu", token_type=TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN, access_token_expiration=timedelta(days=3650))` (line 480; `TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN` in `ha/auth/models.py` line 23). Core makes a long-lived token with the same call (read, `ha/components/auth/__init__.py` lines 651 to 657). A `system_generated` user cannot have this token type (read, line 513: "System generated users can only have system type refresh tokens"), so step 2 uses `async_create_user`, not `async_create_system_user`.
5. `token = hass.auth.async_create_access_token(rt)` (line 626).
6. Add `user.id` to `allowed_users`.
7. Answer `{token, user_id, user_name, created_user}`. The integration does not store or log the token. The panel shows it once, with a copy button.

Notes:

- The new user has no credentials, so nobody can log in to the HA UI as it (inferred: it has no auth provider credentials; `async_validate_refresh_token` checks a provider only when the token has a credential, read, line 677).
- `local_only=False`, because HA refuses a local-only user from a remote address (read, `ha/components/http/auth_util.py` lines 15 to 43: "User cannot authenticate remotely"). The second address can be remote.
- "Make a new token" replaces the old one (step 3), so the old phone stops at once (401). To stop all phones, the admin deletes the user in HA, Settings, People, Users.

### 9.4 Remove the entry

`async_remove_entry(hass, entry)` in `__init__.py`. HA unloads the entry first, so it reads only `entry.data`, not the runtime.

1. The user of `entry.data["watch_user_id"]`, if HA still has it: remove each refresh token with `token_type == TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN` and `client_name == "HA Menu"` (`hass.auth.async_remove_refresh_token`). The phone then gets 401. Other tokens of that user stay.
2. The user stays. Reason: the admin can have given it other uses, and `created_user` is not stored. The README tells the admin to delete it in HA, Settings, People, Users.
3. Remove the 3 stores (6.1) with `Store.async_remove()`: `ha_menu.menu`, `ha_menu.secrets`, `ha_menu.watches`. This also stops a delayed write. The unload before it closes the 3 stores of the old runtime, before its first `await`. A call or a save that is still in flight keeps the old runtime, but it writes no store after that: no Watches record, no fail count, no menu (`ha_menu/menu/save` then gives `not_found` `not_installed`). This also protects the files of a new runtime after a reload. An error on one store goes to the log, and the other stores are still removed. A new entry starts with an empty menu. The README tells the admin to export the menu first.

---

## 10. No GarminHomeAssistant import

HA Menu has no import of a GarminHomeAssistant `menu.json` (operator decision). The import takes only the own export file (6.9). On a first install, the operator makes the menu on the HA page, or restores an exported `ha-menu.json`.

---

## 11. The panel (F5)

### 11.1 Registration

- `panel_custom.async_register_panel(hass, frontend_url_path="ha-menu", webcomponent_name="ha-menu-panel", sidebar_title="HA Menu", sidebar_icon="mdi:watch", module_url=f"/ha_menu_static/{version}-{hash}/ha-menu-panel.js", require_admin=True, config={}, config_panel_domain=DOMAIN)` (read, `ha/components/panel_custom/__init__.py` line 80, `config_panel_domain` at line 103; the Alarmo pattern, summary, `ha-integration.md` 1.2). `version` is the manifest `version`. `hash` is 8 hex characters of SHA-256 over the paths and bytes of the files in `frontend/`, read once at import: a deploy that changes a panel file but not the version still gives a new URL. With the version only, the HA app on the phone kept the old card tab after a deploy (seen on the phone).
- Static files: `await hass.http.async_register_static_paths([StaticPathConfig(f"/ha_menu_static/{version}-{hash}", <frontend dir>, cache_headers=False)])` (read, `ha/components/http/server.py` line 78: `StaticPathConfig(url_path, path, cache_headers=True)`, and line 434). The version and the hash are in the path, not in a query: the relative ES module imports (`./api.js` and the others) then also get a new URL after an update. A query on the panel module does not reach them, and `cache_headers=False` serves a plain `web.StaticResource` with no `Cache-Control` (read, `ha/components/http/server.py` lines 86 to 88 and 426 to 431), so a browser can keep an old sub-module (inferred). Register the path once per HA run, with the guard of 4.1, and catch `RuntimeError` when the path is already registered (summary, `ha-integration.md` 1.3, the Browser Mod guard).
- On unload: `frontend.async_remove_panel(hass, "ha-menu", warn_if_unknown=False)` (read, `ha/components/frontend/__init__.py` line 287).
- Plain JS ES modules, no build step, no bundler, no TypeScript, no npm packages at run time. ES5 custom elements do not work in panels (summary, `ha-integration.md` 1.1). The panel element gets `hass`, `narrow` and `panel` (summary, same).
- The panel follows `hass.language`: `sk` gives Slovak, else English (`frontend/i18n/en.json`, `frontend/i18n/sk.json`). Every text of the panel is a key there, also "Simple fields" (11.2).

### 11.2 The spike and the fallback (critique I8)

The `ha-*` elements are not a public API for panels, and HA loads them only on demand (summary, `ha-integration.md` 1.5). **Builder 2 does the spike first**, on the test HA, with a `panel_custom:` entry and a module under `hass-config/www/` (15.4, shared test HA rule 3), so it does not wait for builder 1:

1. `load-ha-elements.js` runs the load trick of Alarmo and the Scheduler card (summary, `ha-integration.md` 1.5): `partial-panel-resolver`, `_updateRoutes()`, `routerOptions.routes.tmp.load()`, then `ha-panel-config` and its `automation` route.
2. It waits up to 10 s for `customElements.whenDefined` of `ha-selector`, `ha-code-editor`, `ha-icon`, `ha-switch`, `ha-button`, `ha-dialog`, `ha-sortable`.
3. A spike page shows `ha-selector` with the selectors `entity`, `template`, `action`, `area`, `select`, `number`, `boolean`, `text`, and logs the value of each `value-changed` event.

**Pass:** each of the 8 selectors draws and gives its value on the test HA 2026.11.2. Then the editor uses `ha-selector`.

**Fallback** (the spike fails for a selector, or an element is not defined after 10 s at run time). The module `fields.js` gives one function for each field kind. Each one makes the `ha-selector` when it is defined, else a plain element:

| Field kind | With HA elements | Fallback |
|---|---|---|
| entity | `ha-selector` `entity` | `<input list>` with a `<datalist>` of `hass.states` ids and friendly names |
| entities ("Add item", 11.6) | `ha-selector` `entity` with `multiple: true` | the same input, and one button for each picked entity, which removes it |
| template | `ha-selector` `template` | `<textarea>` with a monospace font |
| action (`tap`) | `ha-selector` `action` (one action only; the mapping rule is below the table) | `<input list>` of `hass.services` names, and a `<textarea>` for `target` and `data` as JSON; it writes the same `tap` shape |
| area | `ha-selector` `area` | `<select>` of `hass.areas` |
| icon | `<input list>` of `icons.json` with an `ha-icon` preview (always: the HA icon picker offers icons that the font does not have, summary, `ha-integration.md` 5.8) | the same, with no preview when `ha-icon` is missing |
| text, number, select, boolean | `ha-selector` | `<input>`, `<input type=number>`, `<select>`, `<input type=checkbox>` |
| sort | `ha-sortable` | up and down buttons (always shown, for the keyboard) |

**Action selector to `tap`.** The `action` selector gives a list of steps. A step can be a non-service step (for example `delay`, `choose`) and can have `metadata` (inferred, the HA script syntax). The panel takes the first element only if it has the key `action`. It copies `action`, `target` and `data` into `tap`, and drops `metadata` and other keys. A list with more than one element, or a first element with no `action`, gives the field error "Only one action is allowed here" and does not change `tap`.

The live template preview uses the core `render_template` subscription in both cases. The page shows a grey line "Simple fields" when it uses a fallback. `localStorage["ha-menu-simple"] = "1"` forces the fallback (for tests).

**Spike result** (builder 2, on the test HA 2026.11.2 with the frontend `20261028.6`, Chrome through Playwright; a throwaway `panel_custom:` entry with a module in `hass-config/www/`, removed after the spike). Each line is "read": the element was drawn in the custom panel, driven with the mouse and the keyboard, and its `value-changed` detail was logged.

- The load trick of step 1 works: it took about 0.1 s. After it, these are defined: `ha-selector`, `ha-entity-picker`, `ha-code-editor`, `ha-icon-picker`, `ha-icon`, `ha-sortable`, `ha-dialog`, `ha-switch`, `ha-button`, `ha-yaml-editor`, `ha-input`. `ha-textfield` is not defined in this HA version.
- `ha-selector` passes for all 8 selectors of step 3. Values: `entity` gives the entity id (`"input_boolean.guest_mode"`); `template` gives the text on each key (the editor adds the closing brackets); `area` gives the area id (`"kitchen"`); `number` gives a number (`7`); `boolean` gives `true`; `select` gives the option; `text` gives the text. The `icon` selector gives `"mdi:<name>"`.
- `action` gives a list of steps. A service step picked in the "Add action" dialog is `[{"action": "light.turn_on", "metadata": {}}]`. The mapping rule above (first element, keys `action`, `target`, `data`; drop `metadata`) fits this shape.
- `ha-selector` is a controlled element: the page must set `value` again after each `value-changed`. Else the action editor stays empty after a pick.
- The "Add action" dialog and the action editor show empty labels until the page calls `hass.loadFragmentTranslation("config")`. With that call, all labels show. So [load-ha-elements.js](./custom_components/ha_menu/frontend/load-ha-elements.js) makes this call.
- `ha-entity-picker` gives the entity id. `ha-code-editor` (`mode: "jinja2"`) gives the text. `ha-icon-picker` gives `"mdi:<name>"` from the full MDI list, so the icon field stays the `<input list>` of [icons.json](./custom_components/ha_menu/frontend/icons.json) (table above). `ha-switch` fires `change` with `checked`. `ha-button` fires `click`. `ha-dialog` opens with `open = true`, shows `headerTitle`, closes on Escape and fires `closed`. `ha-sortable` (with `handleSelector`) fires `item-moved` with `{oldIndex, newIndex}` after a drag.
- The HA elements need the lit contexts of the `home-assistant` element (texts, registries). A real panel is inside that tree. A test page that puts the panel on `document.body` breaks the area picker: it draws with height 0 and logs "Cannot read properties of undefined (reading 'localize')". In the tree of `home-assistant`, the area picker, the action editor and `ha-dialog` work (read, Playwright on the test HA).

### 11.3 Header

The tabs Menu, Shortcut card, Watches, Settings. The buttons "Import file" and "Export file" (as on the Main board). "Save" and "Discard" show when the draft differs from the saved menu. A save sends `ha_menu/menu/save` with `base_rev`. A `conflict` error shows "The menu was saved in another window. Load it again?". The panel subscribes with `ha_menu/subscribe` and shows the same text when another window saves.

**The stored menu has errors** (`load_errors`, 6.1). A red banner says it: "The stored menu has errors. The watch gets an empty menu until you save a good one."

- With `stored_menu`: the draft is the stored menu, and "Discard" goes back to it. "Save" shows also with no change. The banner lists the errors of the last preview: a click on an error opens its item. An error `not_allowed_here` (an unknown field, for example of a newer version, or a field that the type does not have) has the button "Remove the field", but not for a `pin.mode`: the editor corrects it. The Settings tab lists the PINs of the stored menu. With no errors left, the banner says "No errors are left. Save the menu to send it to the watch."
- Without `stored_menu`: the draft is an empty menu. The banner says to export the file, correct it and import it, and has the button "Export file". "Save" asks "Replace the stored menu?" first, with the line that the PINs of items that are not in the new menu go away.
- Both send `replace_failed: true` with the save. The import replaces the menu after its own question (11.8).

### 11.4 Menu tab (board `Main.dc.html`)

Three columns.

- **Left: item list.** One row for each item: the icon in a colored circle, the name, the live state line (from `ha_menu/preview`, also for a hidden item: its record has `hidden: true`), a type chip, a pin mark when the item is a card tile, an eye-off mark when hidden. A group opens its children in place, indented. Drag or up and down buttons sort the rows. A row can move into or out of a group. Under the list: "Add item" and "Add from an area" (11.6), and the count line "7 items, drag to sort". A warning at 30 rows in one list.
- **Home chips** under the list: up to 3 chips, each with icon, text template and color template, each with its live result.
- **Middle: item editor.** Top: the icon, the name, and the type as a segmented control with 8 segments (Action, Toggle, Info, Group, Cover, Level, Select, App). A type change keeps the fields that the new type allows and drops the rest (with an undo). Blocks:
  1. **Basics:** "Name on the watch" with the counter "4 of 32", "Icon (names in the watch font)", "Entity" (the type decides the domains it offers, 6.6).
  2. **State line:** a switch "From the state" or "Template". "From the state" shows a table of the states of the entity, each with text, color and mark (the `states` map, with a row "any other" for `"*"`). "Template" shows the template field with its live preview: the result, its color, and an error in red. A "Color" template field under it.
  3. **Tap:** Action: the action field (action, target, data; "Data (values take templates)"). Toggle: the line "Turns <entity> on or off" with the 2 services of 6.6. Cover: 3 checkboxes Open, Stop, Close. Level: min, max, step, unit with the defaults of 6.6 as placeholders. Select: "What to choose" when the domain has more than one mode (6.6; the default mode is not stored), the line "A tap on an option sets it at once, with no confirm." for a domain with modes, and the options of the entity, read only. A new entity drops a `mode` that its domain does not have. App: a select of the 6 targets. Info: "Show 6 h history". The button "Test now..." asks for a confirm, then runs `ha_menu/test_call`, and shows the result.
  4. **Safety** (action, toggle, cover): None, "Confirm with 2 taps", "Confirm only when..." (template field with a live true or false), "PIN". PIN shows the mode (HA Menu checks the PIN; or the code goes to the action as `code`, offered only for an action item or a toggle of domain `lock`, 6.4), and in mode `check` the field "Set PIN" (`ha_menu/pin/set`), the state (set, not set, locked) and "Unlock". In mode `code`, under the mode select: the warning `code_not_checked` of 6.5 when `ha_menu/menu/validate` of the draft gives it for the item (the block calls it when it draws, and 1 s after each change of the draft), and for a lock toggle the line "For a lock, the mode "HA Menu checks the PIN" is safer." Under the data field: "The digits go to the action in this data field. The device checks the code, not HA Menu. If the device does not check it, any digits work."
  5. **More:** "Show only when..." (template), "Hidden", "Go to the watch face after" (types of 6.4), "Card tile": none, 1, 2 or 3. "Copy item" puts a copy directly under the item and selects it. The copy, and each item in a copied group, gets a new id. The copy is not a card tile. Its PIN of the mode `check` is not set: the PIN belongs to the id (6.5), so a call answers `pin_not_set` until the admin sets it. The button is off when the list is full (6.7).
- **Right: watch preview.** A round 480 px frame at 60 % scale: the title, the chips, and the rows of the home screen or of the open group, from `ha_menu/preview` of the draft. The focus ring is on the item in the editor. The icons use `ha-icon` with `mdi:<name>`. A row with `visible: false` shows grey and struck. Under it: "Live preview, rendered by HA now." The preview runs again 1 s after the last edit, and every 10 s.
- The line under the editor: "The watch sends only the item id. HA checks the safety rule, then runs the action."

### 11.5 Shortcut card tab (board `Card.dc.html`)

- A drawing of the card at 400 x 264 px: the title line with the age, 3 item tiles and the tile "More" ("Ďalšie"/"More", fixed).
- The tile slots: Tile 1, Tile 2, Tile 3, each a select of the items (all levels, not hidden), or a drop target for a row dragged from a side list. Tile 4: "More: opens the app (fixed)".
- "Card title": a template field with the live preview. Empty: "HA Menu".
- "SELECT on the card": a select with "Open the app" (empty `card.select`, the default) and the items (all levels, not hidden), with the same labels as the tile slots. The note under it: "SELECT acts as a tap on the tile of the item: 2 presses, 3 with a confirm." An item that becomes hidden, or is removed, leaves `card.select`, as it leaves `card.tiles`.
- The notes of the board: the card cannot use Bluetooth; it shows the states and the title from the last time the app read them, with their age; from the card an item needs one tap more than in the app: 2 taps, 3 with a confirm.

### 11.6 The dialogs "Add item" and "Add from an area" (E13)

**"Add item".** An entity picker that takes more than one entity. After each change, `ha_menu/entity/suggest` gives the draft items, and the dialog shows the name and the type of each one, and "confirm to unlock" for a lock. A line shows the count and the list that gets the rows. "Add to the menu" puts the items at the end of the open list and selects the first one. "Empty item" adds one `info` item with the name "New item" and no entity, for a template row, a group or an app. When the list has no room for the picked entities (6.7), the dialog shows the free rows, and "Add to the menu" stays off. With the fallback field (11.2) the field has the focus when the dialog opens. After the dialog closes, the focus is on the first new row, or on the button "Add item" when nothing was added.

**"Add from an area".**

A select of the areas. Then `ha_menu/area/suggest`: a list of the proposed rows with checkboxes, grouped by domain, and the `config` and `diagnostic` entities under a fold. A preview of the group. "Add group" puts the group at the end of the open list. A line shows `skipped` when it is not 0.

### 11.7 Watches tab (board `Watches.dc.html`)

A table from `ha_menu/watches/list`: HA user, Watch (model name), App version (with the API), Menu (the short `rev` and "current" or "old"), Last call (age), Last error. The line: "Each phone that called HA Menu. A saved change reaches a watch at its next refresh: every 8 s while a list shows." A "Forget" button on each row. "Download diagnostics" (`ha_menu/diagnostics`, saved as `ha-menu-diagnostics.json` by the browser) with the line "No address, no token and no names in the file. Attach it to a GitHub issue."

### 11.8 Settings tab (board `Settings.dc.html`)

- **Phone access.** The text of the board. "Make a watch token": a dialog that runs `ha_menu/token/create` and shows the token once, with "Copy" and the steps: "Zepp app: your watch, HA Menu, Settings. Paste the token." "Users that may use HA Menu": the allowed users, with "Add user" (a select of `ha_menu/users/list`) and a remove button. A warning next to an admin user. The text: "This token can still call any HA action directly, not only the menu items. Keep the phone locked. An empty list means: no phone gets access."
- **Calls.** 3 number fields (`ha_menu/options/set`): "Wait after No answer" (`hold_s`, "The watch sends no new call of that item"), "Wait for a toggle" (`toggle_wait_s`, "HA waits for the new state before it answers"), "Template time limit" (`template_limit_s`, "A slower template gets a warning on save. HA Menu saves it, but does not render it on the watch.").
- **Import.** "Restore a menu from an HA Menu export file (ha-menu.json). The import replaces the whole menu." "Choose ha-menu.json..." (a file input). "Import from a URL": **the browser** fetches the URL with `fetch()` (CORS can block it; then the page says so). The integration never fetches a URL. A file that is not an object with `"format": "ha_menu"` gets the panel text "The file is not an HA Menu export file (ha-menu.json). Export the menu from this page to get one." and no call to HA. The other files go to `ha_menu/import`. The dialog then shows:
  - The format, and the diff ("Added: 6, changed: 0, removed: 0").
  - The line "A menu file can call any Home Assistant action. Check each line before you save. Import only a file that you trust.", always.
  - The lists "Added", "Changed" and "Removed", open. Each added or changed item has one line: the name, the type, and what a tap does. The panel makes the line from the imported item and the tables of `ha_menu/info`: an action gives "<action> on <target>" (the target is `entity_id`, else `device_id`, `area_id`, `floor_id` or `label_id`; no target: the action only), a toggle the line of the Tap block ("Turns <entity> on or off: <on>, <off>."), a cover, level or select "<services> on <entity>" with the services of 6.6, an app "opens the watch app <app>", an info or group item "no action".
  - The marks of a changed item, from a compare with the saved item: "PIN removed", "PIN mode changed", "Confirm removed", "Confirm changed", "Action changed" (a change of `type`, `tap`, `buttons`, `level` or `app`), "Entity changed". "PIN removed", "Confirm removed", "Action changed" and "Entity changed" show in the warning color. An added item shows "PIN" or "Confirm" when it has one; an added action item with neither shows "no PIN, no confirm" in the warning color.
  - The notes, the item count, and the warning of a draft that is not saved.
  - The warnings of the import (6.9), in a box "Warnings" above the buttons: the message and the path of each. With a `slow_template` warning, the box starts with "This file has slow templates." and "A slow template can make Home Assistant stop for a while each time it renders. HA Menu saves it, but does not render it in the preview or on the watch: the item shows a template error until you fix the template. Import only a file that you trust.", and has the check box "I checked the templates. Save them anyway."
  - The buttons Cancel and "Review and save". "Review and save" stays disabled until the tick of the check box, when there is one. It opens a second view in the same dialog: "Replace the whole menu?", "Added: N, changed: N, removed: N. The watch gets the new menu at its next refresh.", and the buttons "Back" (to the lists) and "Replace the menu". Only "Replace the menu" puts the menu into the draft and saves it, so no preview of the imported menu runs before it.
- **Integration.** Version, Watch API ("1, oldest that works 1"), Menu `rev` (short) and the time of the last save, links "Documentation" and "Report a problem".

### 11.9 Panel files and tests

| File | Content |
|---|---|
| `frontend/ha-menu-panel.js` | the element `ha-menu-panel`, the tabs, the draft state |
| `frontend/load-ha-elements.js` | the load trick (11.2) |
| `frontend/fields.js` | the field functions with the fallback |
| `frontend/api.js` | one function for each websocket command of section 5 |
| `frontend/model.js` | pure functions: new id, add, copy, the free rows of a list, move, delete, type change, draft diff, tile slots, the list of a select item (6.6), the removal of an unknown field, the export file check of the import, the line and the marks of an imported item (11.8). No DOM, no `hass`. |
| `frontend/tabs/menu-tab.js`, `card-tab.js`, `watches-tab.js`, `settings-tab.js` | the tabs |
| `frontend/components/item-list.js`, `item-editor.js`, `watch-preview.js`, `import-dialog.js`, `area-dialog.js`, `entity-dialog.js`, `token-dialog.js` | the parts |
| `frontend/components/template-field.js`, `pin-control.js`, `row-text.js` | a template field with its live preview; the PIN state and buttons; the state line and the tone of a row as the watch shows them (8.5) |
| `frontend/store.js` | the saved menu, the draft, the selection, the preview, the save with `base_rev`, the events of `ha_menu/subscribe` |
| `frontend/dom.js`, `frontend/styles.js` | small DOM helpers (with `focusKey` and `restoreFocus`: the keyboard focus stays on the same control when a part draws itself again); the CSS with the HA theme variables |
| `frontend/i18n.js`, `frontend/i18n/en.json`, `frontend/i18n/sk.json` | the panel texts |
| `frontend/icons.json` | the font names (7.4) |
| `tests_js/model.test.mjs` | `node --test` for `model.js` |
| `tests_js/i18n.test.mjs` | each text key of the code is in both languages; no typographic characters in the panel files |
| `tests_js/api.test.mjs`, `store.test.mjs` | the error text of 5.1; the save with `base_rev` and the `saved` events against a mock `callWS` |
| `tests_js/styles.test.mjs` | the text colors of the panel have a contrast of 4.5:1 or more in the light and the dark theme |

Run: `node --test tests_js/*.test.mjs` (Node 24 does not take a folder name).

The panel never computes `rev`, `arev` or records. The backend validates each save again.

---

## 12. Watches tab data

- **Key:** the string `"<phone user id>:<watch key>"`, for example `"9b2c...e1:9f03a1c2"`. A request with no valid `X-HA-Menu-Watch` (the format check of 4.1) uses the watch key `unknown`. The `watch` event, `ha_menu/watches/list` (field `key`) and `ha_menu/watches/forget` use this string.
- Header values that fail the format check of 4.1 are stored as unknown: `device_source` and `api` `null`, `app` `""`.
- **Record:** `user_id`, `device_source` (integer), `model` (the name of the model from `MODELS` of `const.py`, the table of 8.11, for example "T-Rex 3 Pro 48mm" or "Balance 2"; else "Zepp OS watch <number>"), `app`, `api`, `rev_seen` (the `rev` of the last `menu` or the `rev` param of the last `states`; a `rev` param that is not 12 hex characters does not change it), `first_seen`, `last_seen`, `last_call` (Unix seconds), `last_error` (`{code, at}`, the HA Menu error code of the last refused request, or `null`), `counts` (`calls`, `errors`).
- The user name is read from `hass.auth` when the list is read. It is not stored.
- **Not recorded:** the IP address, the HA address, the token, the uuid of the watch, item names, PIN digits.
- **Store:** in memory, and in `ha_menu.watches` with `Store.async_delay_save` (60 s). Max 20 records; the oldest `last_seen` goes first. A user that is not in the allowed users keeps at most 3 records: when it gets a new one, its own oldest record goes first. So a user that sends many watch keys to `info` cannot push the records of the real watches out of the 20. Its records stay, because `last_error` `not_allowed` helps the admin. A record with no request for 90 days is removed. A removed record also leaves the table of the last event times (the 10 s limit below), so that table has no more than 20 keys.
- The panel gets a `watch` event on `ha_menu/subscribe` when a record changes (at most once each 10 s for each key).

---

## 13. Diagnostics (F6, E12)

`diagnostics.py`, `async_get_config_entry_diagnostics(hass, entry)` (summary, `ha-integration.md` 4.4), and the same content from `ha_menu/diagnostics`. Content:

- versions: integration, `api`, `api_min`, HA version.
- options: `hold_s`, `toggle_wait_s`, `template_limit_s`, the count of allowed users, and if any allowed user is an admin (boolean).
- menu stats: the count of items by type, groups, list levels, hidden items, items with a confirm, a `when`, a PIN (by mode), a `visible`; the count of chips and tiles; the count of template fields; the `rev`; load errors and load warnings (codes only).
- render stats: for each item id: the type, the last render error class (for example `TemplateError`, no text), the maximum render time in ms.
- PIN: for each PIN item id: set or not, locked or not. Never a hash or a salt.
- calls: counts by answer code since the start of HA.
- watches: for each record: the model, `app`, `api`, if `rev_seen` is current, the age of `last_seen` in hours, `last_error.code`, counts. No user id, no watch key.
- An entry that did not load (for example `setup_error`, a store file that cannot be read) has no runtime data. Its download has only the versions, `entry_state` and `"loaded": false`, not an error.

**Not in the file:** addresses, tokens, user names and ids, item names, entity ids, template texts, action names and data, PIN data. The menu itself is not in the file: the user exports it on purpose when needed.

---

## 14. Versioning and release order

### 14.1 Versions

| Version | Where | Rule |
|---|---|---|
| integration version | `manifest.json` `version`, semver | `1.0.0` for release 1 |
| `api` | `const.py` | integer, `1` for release 1. A change that is not an addition gives a new `api`. |
| `api_min` | `const.py` | the oldest app API that the integration serves. The integration keeps each API for at least 2 watch app releases (critique I10). |
| `APP_API`, `APP_API_MIN` | watch `shared/messages.js` | `1`, `1` |
| store version | `ha_menu.menu` | version 1, minor 2 (1.2 removes `emoji_marks`, 6.1). A new field with a default, or a removed field, is a minor version. |
| cache version | watch `cache.js` | 2 |

Inside one API version, both sides change only by addition and ignore unknown fields.

### 14.2 Release order

0. **Before the build.** Publish the watch app spec page with `--compare ha-app-approved`: the proposals for the changes that the operator sees (skill `reviewing-ha-app-changes`, root `CLAUDE.md`: "Wait for the approval, then build"). The orchestrator records in the plan what the operator approved, and how. Builder 3 does not change watch code before this step.
1. The integration 1.0.0 on the test HA: all pytest tests pass, the panel spike result is known, the smoke test of 15.4 passes.
2. The watch app with API 1 in the simulator against the test HA (the Side Service in the simulator reaches the test HA on the LAN address of the VM, not `127.0.0.1`: [watch-app/CLAUDE.md](watch-app/CLAUDE.md), Rules).
3. The watch app spec page shows the built state of each feature (statuses), and is published again.
4. The integration goes to the HA of the user (copy, restart, config flow). Then the menu: the user makes it on the HA page, or restores an exported `ha-menu.json`. Then the token button, the token into the Zepp app.
5. Then the watch app goes to the watch.
6. Later, for the public release: a public repository with `custom_components/ha_menu/` and `hacs.json` at the root (section 15), the store upload of the watch app after the integration is on the Marketplace (critique I10).

### 14.3 Public release checks (from design.md section 7, with the critique)

- The HACS action checks the domain against HA core and the `brand/` folder with at least `icon.png` (read in the critique, N10). The catalog name clash and the HA brand rule for the "HA" prefix stay open.
- Store: screenshots 360 x 360 PNG with a transparent background, 3 or more, made from the demo; icon 240 x 240 PNG, round, transparent; a privacy text; the permissions; name and text for each language (read in the critique, N8). The answers, the texts and the steps are in [watch-app/store/README.md](watch-app/store/README.md), and `watch-app/tools/store_kit.py` makes the files.
- The privacy text names what the app sends (critique N4): the watch model number (`deviceSource`), the watch key (an 8-character hash of the watch uuid, not the uuid), and the app version and API version. The app sends them only to the user's own HA. HA Menu keeps them in the Watches records (section 12) for 90 days after the last request of the watch, and never sends them to a third party.
- No private data in the public repository (design.md 7, "Private data out").

---

## 15. File layout and tests

### 15.1 Layout

The repository root:

```
zepp-ha-menu/
  DESIGN.md  README.md  CLAUDE.md  hacs.json  pyproject.toml
  custom_components/ha_menu/
    __init__.py         setup and unload of the entry: store, panel; views, websocket and static path once per HA run (4.1); removal (9.4)
    manifest.json
    const.py            DOMAIN, versions, option names and defaults, limits
    config_flow.py      one entry; options flow: allowed users (SelectSelector, 9.2), hold, toggle wait, template limit; no reload
    store.py            the 3 stores, load, migration
    schema.py           probatio schema and the second pass (6.7)
    render.py           records, chips, card title, 2 s cache, timing
    icons.py            font list from frontend/icons.json, domain and type defaults
    domains.py          the tables of 6.6
    words.py            the word of HA for a state (7.1)
    actions.py          the steps of 4.6: replay, guard, confirm, PIN, run, toggle wait, event
    pin.py              PIN hash, check, lockout
    http_api.py         the 5 views
    websocket_api.py    the commands of section 5
    backup.py           section 6.9: the import and the export file
    token.py            section 9.3
    watches.py          section 12
    history.py          section 4.7
    diagnostics.py      section 13
    panel.py            section 11.1
    translations/en.json  translations/sk.json
    brand/icon.png  brand/icon@2x.png
    frontend/           section 11.9
  tests/                pytest
  tests_js/             node --test for frontend/model.js
  tools/make_icons_json.py   builder 1, first task (7.4)
```

`manifest.json`:

```json
{
  "domain": "ha_menu",
  "name": "HA Menu",
  "after_dependencies": ["recorder"],
  "categories": ["other_ecosystems"],
  "codeowners": ["@mcsdodo"],
  "config_flow": true,
  "dependencies": ["http", "frontend", "panel_custom", "websocket_api"],
  "documentation": "https://github.com/mcsdodo/zepp-ha-menu",
  "integration_type": "service",
  "iot_class": "calculated",
  "issue_tracker": "https://github.com/mcsdodo/zepp-ha-menu/issues",
  "requirements": [],
  "single_config_entry": true,
  "version": "1.0.0"
}
```

- `integration_type` `service` (critique N9; the choice is inferred: one service, no devices). `iot_class` `calculated` (inferred: the integration reads HA states only). `single_config_entry` (summary, `ha-integration.md` 4.3). `after_dependencies` waits for the recorder when it is configured (read, `research/src/devdocs/creating_integration_manifest.md` line 105). `categories` `other_ecosystems`: the watch is not an HA device.
- Key order: `domain`, `name`, then the other keys in alphabetical order. hassfest refuses another order, also for a custom integration (summary of `script/hassfest/manifest.py`, `sort_manifest`, from the code review; hassfest was not run here).
- `hacs.json`: `{"name": "HA Menu", "homeassistant": "2026.11.0"}` (summary, `ha-integration.md` 6.4). HACS ignores other keys, so there is no `render_readme`.
- `translations/en.json` and `sk.json`: the config flow (one step "user" with the text "Add HA Menu. Then open HA Menu in the sidebar."), the options flow (4 fields), the abort `single_instance_allowed`.
- Config flow: `async_step_user` shows the text and creates the entry with `data: {}` and `options: {"allowed_users": [], "hold_s": 10, "toggle_wait_s": 2, "template_limit_s": 1}`. The options flow is a plain `OptionsFlow` (not `OptionsFlowWithReload`), and the entry has no update listener that reloads (5.2, "Options writes do not reload the entry").
- `brand/`: the art of the app icon on a square with round corners. [watch-app/tools/make_app_icon.py](watch-app/tools/make_app_icon.py) draws both. No dark images: the HA `brands` view serves `icon.png` and `icon@2x.png` for `dark_icon.png` and `dark_icon@2x.png` (read, `ha/components/brands/const.py`, `IMAGE_FALLBACKS`).

### 15.2 Backend tests (pytest)

Run, from the repository root: `"$HA_MENU_DEV/venv/bin/python" -m pytest tests`. The venv has `pytest_homeassistant` 2026.11.2 (read: `pytest_homeassistant-2026.11.2.dist-info` in the venv). `pyproject.toml` (summary, `ha-integration.md` 7): `asyncio_mode = "auto"`, `asyncio_default_fixture_loop_scope = "function"`, `addopts = "-p no:respx"`, `pythonpath = ["."]`, `testpaths = ["tests"]`. Helpers from `pytest_homeassistant.common` (for example `MockConfigEntry`).

| File | Covers |
|---|---|
| `tests/conftest.py` | an autouse fixture that requests `enable_custom_integrations` (read: `pytest_homeassistant/plugins.py` line 1599; without it the test HA does not load a custom integration, inferred); an entry with options, the example menu of 6.10 saved, demo-like states set with `hass.states.async_set`, a non-admin user with a token, an admin |
| `tests/test_init.py` | setup and unload; views, commands and panel registered once; the static path guard; unload removes the panel; after an unload `GET /api/ha_menu/info` gives 404 `not_installed`; unload, then setup again: the views answer with the new entry data; the manifest key order; removal of the entry (9.4): the "HA Menu" token stops, another token of the user works, the user stays, the 3 stores are gone and no delayed write brings one back; an error on the menu store does not keep the other 2 |
| `tests/test_config_flow.py` | one entry only; the options flow |
| `tests/test_store.py` | save, load, the empty start, validate on load, a broken file, the migration hook; 2 saves with one `base_rev` and a slow write: one saves, one gets the conflict |
| `tests/test_schema.py` | every rule and limit of 6.4 and 6.7, every error code, `rev` and `arev` (a name change keeps `arev`); each format check refuses a value with a final newline |
| `tests/test_render.py` | the order of 7.2, the truth rule (one rule for `visible` and `confirm.when`; a `when` that gives `locked` needs a confirm), the group `count` and its color from the toggle children, the `visible: false` record with `icon`, the `states` map with `"*"`, `color` precedence, the domain defaults, the icon order of 7.4, one bad template breaks one item, a template that failed the time check is not rendered (7.5: the save keeps the list, a restart keeps it, the preview skips the list of the last import), `hidden` and `visible`, the 2 s cache and its clear on save, the default state lines of 7.1 |
| `tests/test_http.py` | each view: 200 shapes equal the examples of sections 4 and 7 (keys and types), 401 with no token, 403 `not_allowed` with an empty list, `info` with `allowed: false`, 409 `stale_menu`, 426, 503 `not_ready`, the headers recorded in the Watches data, a bad header value stored as unknown |
| `tests/test_call.py` | each status and `code` of 4.6; a field of another type is ignored; a refusal is not in the replay table; replay of a done call and of a running call; a retry after a `pending` answer gets the final answer; a retry with the same `request_id` and another `id` gets 400; the in-flight guard; 2 concurrent calls of one PIN item with different `request_id`s: one runs, one gets 429; the guard ends after its maximum life (with a log warning); a cover `stop` while `open` runs; the confirm `when` at call time; PIN mode `code`: `invalid_code` gives 406 and counts, another failure gives 502 and does not count; mode `code` on a cover is `not_allowed_here`; `value == max` off the step grid; the toggle service from `on`; the toggle wait with a state change and with none; the budget `pending` answer with a slow service; the shield (the task goes on after the answer); data templates with `parse_result` (`door_id: 1` stays a number); the context user id; the event `ha_menu_action`; `template_error` and `no_service` give the phone a fixed `message` |
| `tests/test_domains.py` | the toggle, level, select and cover tables; range and step checks |
| `tests/test_pin.py` | set, check, wrong, lockout after 5, unlock, restart keeps the lock, mode `code` puts the digits into the data, PIN not in export or diagnostics; a cover `open` and `stop` with a wrong PIN at once after 4 wrong PINs: both get 423 |
| `tests/test_history.py` | uses the `recorder_mock` fixture (read: `pytest_homeassistant/plugins.py` line 2072); the 24 bars, carry forward, `null` before the first state, the cache, 422 `no_history` without the recorder and for an item with no history, 410 for an unknown item |
| `tests/test_websocket.py` | each command of section 5; admin only (a non-admin gets `unauthorized`); `save` conflict; `preview` of a draft (`ok: true`, hidden items with `hidden: true`); `info` shape of 5.2; options writes do not reload the entry; `watches/forget` with the key string; `test_call`; `import` diff, a Garmin file refused; `export` shape; `area/suggest`; `entity/suggest` |
| `tests/test_token.py` | the user is created once, not admin, in `system-users`, not local only; a second press replaces the token (the old one gets 401 on `/api/ha_menu/info`, the new one 200); the user is added to the allowed users; no owner: error |
| `tests/test_backup.py` | the import of 6.9: a duplicate id gets a new id (a note), the diff, a group changes only with its own fields, a file of another format is refused; export then import gives the same menu; the `warnings` of the validation; a slow template gives `slow_template`, and the import answers in less than 2 s |
| `tests/test_emoji_removed.py` | the removed emoji rule: a stored menu of minor version 1 with `emoji_marks` loads with no load error, migrates to 1.2 (the field is gone) and renders the state as plain text; a file of minor version 2 with the field loads too; the import removes the field with a note; the warning `emoji` on each text field, and no warning for `°`, `%` and Slovak letters |
| `tests/test_watches.py` | the record, the 20 limit, the 90 day removal, no IP and no token stored; the table of event times has only the keys of the records; `rev_seen` stores only a rev |
| `tests/test_diagnostics.py` | the content of 13; a check that no entity id, name, template or token of the fixture is in the JSON text |

### 15.3 Panel and watch tests

- Panel: `node --test tests_js/*.test.mjs` for `model.js` (Node 24 does not take a folder name, 11.9). The panel itself: by hand on the test HA, with and without `ha-menu-simple`, at desktop width and at 400 px width.
- Watch and Side Service: `npm test` in [watch-app/app/](watch-app/app/) (the existing `node --test` suite). New tests: `ha-client` (headers, status mapping of 8.6, one address for `call`), `side-handler` (each method of 8.2, demo, `phone` block, glyph map), `settings-test` (both addresses, the 3 lines), `list-model` (the 8 types, records, `visible`; a new record without `visible` shows a row that was hidden; the group `count` rule and its update after a CALL answer of a child), `row-actions` (428, 429, `pending`, "unchanged" only when not `pending`, hold from `opts`, `request_id` kept for a retry), the demo switch and `NOT_SET_UP` with and without a cache (8.7, 8.10), the level screen with a `null` value and an off-grid `max`, the no-body mapping of 4.6, `card-model` and `card-action` (tiles from `card.tiles`, title, build check, retry), the background read rules of 8.4, `cache` v2, the i18n table complete in both languages. Mock HA answers come from the JSON examples of this file.
- Simulator checks (builder 3): a list of 40 rows (6.7), and a menu of 200 items: the MENU time, the cache write and the memory (6.7). Each `app.target` (8.5). The `app.json` check of 8.11.

### 15.4 Smoke test on the test HA

1. Builder 1 copies or links `custom_components/ha_menu/` into `$HA_MENU_DEV/hass-config/custom_components/`. The orchestrator restarts the test HA (the shared test HA rules below).
2. Add the integration with the config flow (websocket or REST `config/config_entries/flow`), as the admin of `$HA_MENU_DEV/test-token`.
3. Save the example menu of 6.10 with `ha_menu/menu/save`.
4. Make a watch token with `ha_menu/token/create`. With that token: `GET /api/ha_menu/info`, `/menu`, `/states`, `POST /call` for each type, `/history`.
5. Check that the answers match sections 4 and 7.

**Port of the test HA.** The test HA uses `127.0.0.1:$HA_MENU_PORT`, default 8123. Its `configuration.yaml` has no `http:` block, because HA 2026.11 reverts an HTTP config change that nobody confirms within 5 min (read, the HA log: "Pending HTTP config was not confirmed within 0:05:00"). HA keeps the port in `.storage/http`: `hass.sh` starts HA with `SETUP_PORT` (the port of a new config folder) and sets the stored port with `http_port.py`. `hass.sh` refuses a port that another server uses, and waits for the port.

**Shared test HA rules** (3 builders use one test HA):

1. **The port is fixed:** one `HA_MENU_PORT` (default 8123) for all builders.
2. **One owner of the restarts:** the orchestrator. A builder that needs a restart asks the orchestrator. No builder runs `hass.sh restart` or `stop`.
3. **Panel spike (builder 2)** does not need builder 1 code: a `panel_custom:` entry in `hass-config/configuration.yaml` and a module under `hass-config/www/` (served as `/local/`). The orchestrator adds the entry and restarts once.
4. **`hass-config/custom_components/ha_menu/`**: only builder 1 copies or links files there, and only when its pytest suite passes. After the copy, the orchestrator restarts. Builder 2 and builder 3 use the integration that builder 1 installed; they do not copy files there.

---

## 16. Differences from the design boards

The boards in [design/project/](./design/project/) were drawn before the decisions. This file wins. Builder 2 follows this file; the boards are updated after the build.

| Board | Board shows | This design |
|---|---|---|
| Main | Type control: Action, Toggle, Info, Group, Cover, Select | 8 types: also Level and App (6.3) |
| Main | Safety: "PIN (later)", disabled | PIN is in release 1 (M8), with 2 modes (6.5) |
| Settings | "Wait after Bez odpovede" as an HA setting | The value is stored in HA (`hold_s`) and the watch applies it (`opts.hold_ms`). HA does not hold calls. |
| Settings | "Wait for a toggle: 2 s" | Same: `toggle_wait_s` default 2 s, capped by the call budget (4.6) |
| Settings | "Import from a URL" | The browser fetches the URL; the integration never fetches a URL (11.8) |
| Card | 3 tiles from the menu items | Same; an empty `card.tiles` gives the first 3 items (8.7) |
| WatchScreens | Home chips, cover screen, "Not set up", demo | Same, plus the level, select, PIN and history screens (8.5) |

---

## 17. Open points

These are not decided. They do not block the build of release 1 on the test HA.

1. Decided: the public repository is `mcsdodo/zepp-ha-menu` (`manifest.json` `documentation`, `issue_tracker`, `codeowners` `@mcsdodo`).
2. The brand images and the store icon.
3. The HA brand rule for the "HA" prefix in the name (critique N10: the HACS action does not check it).
4. Decided: `appId` `1139344` and `vender` `mcsdodo` of the watch app.
5. The row limit of 40 for one list: to confirm on the watch (6.7).
6. That `platforms` with `deviceSource` limits the store list: to confirm at the first upload (8.11).
7. That `getText` works in the card (`app-widget`): to confirm in the simulator (8.9).
8. That the selectors of 11.2 work in a custom panel: the spike decides.
9. That the Zepp `fetch` gives the body of a 4xx answer (4.6, "Mapping": the no-body fallback works without it). Builder 3 checks it in the simulator.
10. The fix of the test HA port, the owner of the restarts, and the record of the operator's approval of the spec proposal: orchestrator decisions before the parallel start (15.4, 14.2 step 0).
11. The 200-item limit: to confirm in the simulator (6.7).
12. The return value of `checkSystemApp` on the watch: to confirm in the simulator (8.5).
13. The Watches records (12) also keep requests of users who are not in the allowed users, and `info` requests. Such a user can push the real watches out of the 20 records. To keep or to limit: not decided. The records help the admin find a watch that gets 403.
