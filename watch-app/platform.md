# HA Menu -- platform facts

The facts about the T-Rex 3 Pro, Zepp OS, the Zepp phone app, the menu format and Home Assistant (HA) that the design and the code depend on. The status of each feature is in the spec ([spec/SPEC.md](./spec/SPEC.md)), not here.

Each fact has a source label:

- **read** -- I read the page, file or command output myself.
- **summary** -- a fetch agent summarized the page. Verify before you rely on it.
- **inferred** -- my conclusion, not stated by a source.
- **docs** -- the Zepp OS docs say it. Not tested on this watch.
- **seen on the watch** -- the operator or I saw it on the T-Rex 3 Pro.
- **seen in the simulator** -- I saw it in the Zepp OS Simulator.

## The watch

- T-Rex 3 Pro (48mm): API_LEVEL 4.2, Zepp OS 5.0, 4 physical keys, a round 480 x 480 screen, SecondaryWidget support "NO" (read, [Zepp device list](https://docs.zepp.com/docs/reference/related-resources/device-list/)). The operator says that the watch runs Zepp OS 6.x.
- The watch has no crown. UP and DOWN must do the job of a crown (inferred).
- Shortcut buttons (read, [T-Rex 3 Pro user manual](https://support.amazfit.com/us/amazfit_t-rex_3_pro/files/user-manual.pdf.pdf)): "You can go to Watch > Settings > Preferences >Shortcut Buttons and select the app to be quickly launched". Triggers: long press SEL, press SEL, long press UP, long press DOWN, double press BACK. The manual does not say if a third-party mini app is in that list. See [spec/SPEC.md](./spec/SPEC.md), "Open questions".
- Shortcut cards: swipe up on the watch face (read, manual). The device list has no column for shortcut cards. Third-party shortcut cards show on the T-Rex 3 Pro, and their taps work, although the SecondaryWidget column says "NO" (seen on the watch: the card of HA Menu).
- A watch face cannot call HA itself: the watch face docs describe no fetch and no messaging (summary).
- The text renderer ignores the left side bearing of a glyph of an app font: it draws the left ink edge at the pen position, but it centers a text by the advance width (seen on the watch: with the MDI metrics, each row icon sat left of the center of its circle by its own left bearing, the garage 7 px, the door 8.5 px). So [tools/make_icon_font.py](./tools/make_icon_font.py) gives each icon glyph x = 0 and an advance of its ink width.

## Watches

- **The source of the `deviceSource` values is the device data of the Zeus CLI**, not the device list of the docs. `zeus build` reads this data, and it keeps only the `platforms` entries whose `deviceSource` it knows. It drops an unknown code with no warning (seen in the build: the 2 codes of the Cheetah 2 Ultra in the docs). Zeus keeps a copy of the data in `~/.zepp/.zeus_devices` (JSON: `devices[]`, each with `deviceSource`, `productName`, `value.screen.size`, `value.os.apiLevel`, `value.chip.type`). The copy expires after about a day, and Zeus then loads it again.
- The docs list (read, [Zepp device list](https://docs.zepp.com/docs/reference/related-resources/device-list/)) differs from the Zeus data (read, data version 1.10.3): the Cheetah 2 Ultra is `9961728`, `9961729` in the docs and `9978112`, `9978113` in Zeus; the Balance Ultra has 2 more codes in Zeus (`11092224`, `11092225`); the Balance 2 XT, the Balance 3 Ti and the Cheetah Pro Kelvin Kiptum are only in Zeus. In the docs list, a code with `*` is the Mainland China version.
- **API_LEVEL.** The app needs 3.0: `@zeppos/zml` and `LocalStorage` need 3.0. The other APIs of the app need 2.0 (`@zos/router`, `@zos/ui` and its widgets, `onKey`, `Vibrator`, `getDeviceInfo`, `getLanguage`, `px`, `setPageBrightTime`, `connectStatus`, the app widget) or 2.1 (`pauseDropWristScreenOff`) (read, the `Start from API_LEVEL` line of each API doc).
- **The 13 watches of `app.json`:** all round 480 x 480 watches in the Zeus data with API_LEVEL 3.0 or higher. Not in it: the GTR 3 Pro and the "GTR 4 new" (480 x 480, API_LEVEL 1.0), the round 466 and 454 px watches (T-Rex 3 Pro 44mm, GTR 4, Cheetah 2 Pro, T-Rex Ultra, Cheetah Round), and the square watches.
- `zeus build` puts the watches into 2 packages (`.zpk`) in one `.zab`: one for the Balance, the Cheetah Pro and the Cheetah Pro Kelvin Kiptum (API_LEVEL 3.7 in the Zeus data), one for the others (seen in the `manifest.json` of the `.zab`).
- **Keys.** The Balance, Balance 2, Cheetah Pro and Active Max have 2 keys, the Balance 3 and Balance Ultra 5 (read, docs list). `onKey` gives `KEY_UP` and `KEY_DOWN` only on a watch that has them; touch works on all.
- The card reads its width, margin and radius from `getAppWidgetSize()` (`app-widget/index.js`), with 400 px, 40 and 36 as the fallback. A card of fixed width 400 px left the right part of the system card empty on the T-Rex 3 Pro (seen on the watch, December 2026): `getAppWidgetSize()` gave `w 436 h 264 margin 22 radius 36` (seen in the watch log, firmware of December 2026; earlier the card measured w 400, margin 40). The card logs the values once (`card size:`).

## Zepp OS mini app parts

- A Zepp OS mini app has 3 parts (summary, [architecture page](https://docs.zepp.com/docs/guides/architecture/arc/)): the Device App on the watch, the Side Service in the Zepp App on the phone, and the Settings App on the phone. "BLE is used for communication between Device App and Side Service." Only the Side Service has `fetch`.
- So every HA call goes watch -> BLE -> Zepp App on the phone -> HTTPS -> HA. The phone must be near the watch and must have a network connection (inferred).
- Side Service `fetch` supports only `url`, `method`, `headers` and `body` (summary, [fetch](https://docs.zepp.com/docs/reference/side-service-api/fetch/)). ha-zepp sends `Authorization: Bearer <token>` with it, so the header works (read by a fetch agent from `app-side/index.js` of [ha-zepp](https://github.com/ga2mer/ha-zepp)).
- The Settings App stores its values in `settingsStorage` (summary, [settingsStorage](https://docs.zepp.com/docs/reference/side-service-api/settings-storage/)).
- `@zeppos/zml` needs API_LEVEL 3.0 or higher (summary).

## Shortcut cards

Source: the Zepp docs, read by a subagent (summary). The cards are Zepp OS `AppWidget`.

- "It can not respond to swipe, gesture events, key events, only respond to click events". `SCROLL_LIST`, `VIEW_CONTAINER` and `GROUP` are not available ([guide](https://docs.zepp.com/docs/guides/framework/device/secondary-widget/)).
- "At present, the Widget and Shortcut cards cannot display some real-time data through Bluetooth connection". Data comes from `localStorage` or `@zos/fs` (same page). So the card sends no message to the phone.
- The height is 50% of the screen by default, and 20% to 60% with `setAppWidgetSize({ h })`. `getAppWidgetSize()` gives `w`, `h`, `margin` and `radius`. The docs give no numbers for a 480 px round screen.
- "A safety margin (16px) should be maintained between the card content and the card edges" ([design guide](https://docs.zepp.com/docs/designs/customization/shortcut-cards/)).
- A click can open a page of the app with parameters (`@zos/router` `push`).
- On the T-Rex 3 Pro, a third-party card shows and its taps work (seen on the watch).
- In a card list, SELECT does "Go to next level/interact with focused item" (read, [physical buttons](https://docs.zepp.com/docs/designs/interaction/physical-buttons/), column "Majority of other interfaces"). The HA Menu card with no key code: SELECT does nothing (seen on the watch). A JS card that registers `onKey` in `onResume` gets SELECT while it has the focus, although the guide line above says that a card gets no key events (seen on the watch: the card of HA Menu).
- AmazHA 1.0.0 says of its card (read, [amazha.app](https://amazha.app/)): "Up to four devices on the watch's shortcut cards, one tap away without opening the app: a light turns on, a scene runs, a lock opens its screen." Its mockup is a 2 x 2 grid of tiles (icon, state, name) with the header "AmazHA · 12 min ago": the cached states with their age. It is not known if the AmazHA card sends a call itself.

## zml messaging

The watch and the Side Service talk through `@zeppos/zml`. I read the git source 0.0.41 ([zml](https://github.com/zepp-health/zml)), and the minified npm 0.0.43 only by grep (read). The app uses zml 0.0.38 ([app/package.json](./app/package.json)). Its installed build has the same Bluetooth loop and the same error texts (read, grep of `app/node_modules/@zeppos/zml/dist`).

- The error codes of a request (`MessageErrorCode`, read): 1 `SHAKE_TIME_OUT`, 2 `BLE_CLOSE`, 3 `APP_CLOSE`, 4 `REQUEST_TIME_OUT`.
- Each request first sends a "shake". If the Side Service does not answer it in 5 s: code 1, "shake timeout". If the Side Service does not run: code 3, "side service is not running" (read).
- If the phone is not connected when the request starts, the request fails at once with code 2, "ble disconnect" (read).
- If the phone goes away while a request waits, zml does not fail the request. Its Bluetooth handler runs `Object.entries` over `this.handlers`, which is a `Map`, so the loop fails nothing, and then `clear()` drops the handlers. The request fails only at its own timeout, with code 4 (read; the result is inferred). The same loop is in 0.0.43 (read). So the app must not wait for zml to report a lost phone.
- `request(data, { timeout })` sets the timeout of one request (read, the page plugin). The default is 60 s.
- A timeout on the watch does not stop the work on the phone: nothing sends a cancel to the Side Service (inferred). So an HA service can run after the watch shows "Bez odpovede".

## The Settings App and settingsStorage

- The Settings App cannot talk to the Device App: "Direct communication between "Device App" and "Settings App" is not possible and requires a "Side Service"." (read, [architecture page](https://docs.zepp.com/docs/guides/architecture/arc/)).
- "Both the "Side Service" and the "Settings App" can access the data stored via `settingsStorage`." The values are strings (read, [settingsStorage](https://docs.zepp.com/docs/reference/side-service-api/settings-storage/)).
- The Settings App runs its `build` again at each change of `settingsStorage` (read, docs). zml gives the Side Service the hook `onSettingsChange`. zml also calls it when a settings change starts the Side Service, with no check, so a Side Service must always define it (read, zml source).
- The components of the Settings App have a light look: a light page and black texts. A TextInput with no input focus shows its `label` and its `value` as 2 lines of text, with no box. It does not show its `placeholder`, and it joins the lines of a `value` (seen on an Android phone). Its `labelStyle` and `subStyle` style the 2 texts. `Toggle` has no style prop (read, docs).
- So a Test button goes through `settingsStorage`: the Settings App writes a request key, the Side Service sees the change, runs the test and writes a result key, and the Settings App shows it. The Zepp sample `post-health-data` uses this pattern (read).

## Zepp OS problems that AmazHA fixed

AmazHA is a closed-source HA app for Zepp OS. Its [changelog](https://amazha.app/changelog/) lists these fixes (read). HA Menu has the same platform, so it must guard against the same problems (inferred):

- "After each update, restart your watch once."
- 0.12.5: "Running a scene or script and going straight back could leave the home screen blank, or drawn on top of itself."
- 0.12.5: "The sliders ... no longer pile up leftovers while you drag them: smoother, and lighter on memory".
- 0.12.7: "A screen that fails to open now says so, instead of going black".
- 0.12.15: "Fixed: sensors stopping after a restart".

## Home Assistant

- HA serves a file in `/config/www/` without a login at `/local/...`, for example the GarminHomeAssistant `menu.json` at `/local/garmin/menu.json` (HTTP 200, read).
- `POST /api/template` with a long-lived token returned `closed` for `cover.garage_door` (read). So a Side Service can show the state lines of the menu.
- `/api/template` needs the token of an HA administrator (summary, from the AmazHA docs).
- An HA address that resolves only on the home LAN (no public DNS record) works for a Side Service `fetch` only while the phone is on the home Wi-Fi (inferred). See [spec/SPEC.md](./spec/SPEC.md), "Open questions".

## The menu format

`menu.json` uses the schema of the GarminHomeAssistant project, so the app reads that format. No other app needs the file now.

Checked against `config.schema.json` and the source of GarminHomeAssistant, commit `5392e4d` (read).

- **`confirm`** can be `true` or a text (schema, read). With `true`, HA Menu shows "<name>?" (read, probe). For the PC row that is "PC?", not "Sleep the PC?".
- **Deprecated in the schema** (read): the type `template` (now `tap` with `content`, or `info`) and `tap_action.service` (now `tap_action.action`).
- **New fields**: the schema refuses a new key on an item or at the root, but permits one in `tap_action` (read, validator).

What HA Menu does with valid fields that `menu.json` does not use now (read, probe of `parseMenu` and `buildScreen`):

| Field | HA Menu now |
|---|---|
| `tap_action.pin: true` | ignored: one tap sends the call |
| `tap_action.confirm` on a `toggle` | ignored: one tap sends the call |
| `enabled: false` | ignored: the row shows and a tap sends the call |
| `content` on `tap`, `toggle`, `group` | ignored: no state text from it |
| type `info` | "nepodporované" |
| `tap_action.action` | the call works, but the icon rules read only `service` (the TV row gets a dot) |

So do not move `menu.json` to the new names before the app supports them: 4 rows lose their state text.

## Background work and notifications

The HA companion app sends notifications to the phone, and Zepp mirrors them to the watch without the action buttons. A mini app can show a watch notification with buttons, but there is no push path from HA or from the phone to the watch: the watch must poll. Nothing in this section is tested on the T-Rex 3 Pro. Notifications with buttons are not planned.

### What Zepp OS gives (docs)

- `@zos/notification` `notify({ title, content, actions, vibrate })`, API_LEVEL 3.0, permission `device:os.notification`. Each action is `{ text, file, param }`, and `file` is "The App Service file to be started". The docs example also uses a page (`file: "pages/index"`). `notify()` returns `0` on failure, else the notification ID. The docs give no limit for the number of buttons or the text length.
- An App Service has no UI. "The system limits the execution time for a single execution of the "App Service" to 600ms." Timers (`setTimeout`) are "NO". `@zos/ble` is "YES" ([App Service](https://docs.zepp.com/docs/guides/framework/device/app-service/)).
- A single-execution App Service starts from `@zos/alarm`, from a notification button, or from a system event. The Side Service is not on that list: the phone cannot wake the watch.
- A continuous App Service needs `device:os.bg_service` and a user permission (`queryPermission`). Only one continuous App Service runs at a time.
- The docs do not say when the Side Service starts or stops on the phone, or if it runs while the watch app is closed.

### What other apps found (READMEs and source, not tested here)

- [zepp-notifier](https://github.com/schraderjp/zepp-notifier) (Active 2, API_LEVEL 4.2) does this. A repeating alarm (`REPEAT_MINUTE`, every 60 s) wakes a one-shot App Service. The App Service polls the Side Service over BLE (`MessageBuilder` from `@zos/ble`), calls `notify()`, then `appService.exit()`. The Side Service keeps an inbox and refreshes it from a relay every 8 s.
  - They give "20 s cadence verified at ~13 s queue-to-render" and "tap-to-ack ~1 s".
  - "Buttons target the PAGE, not the service": a button that started the App Service gave "no telemetry, no ack".
  - "a long-lived BLE session dies silently once the mini app leaves the foreground". This is the reason for one-shot wakes.
  - "alarm delivery can stop entirely - measured at 5.2 h". A wake that does not call `appService.exit()` can hold the only background slot.
  - Their code cuts the title to 40, the content to 160 and a button text to 18 characters (their choice, not a documented limit).
- [hass-sync](https://github.com/MaximeBranger/hass-sync) uses the same alarm pattern (watch to HA only). On the GTR 4 "automatic sends can stop or arrive irregularly".
- [sh-sante-ha-zepp](https://github.com/mzramna/sh-sante-ha-zepp) sends HA notifications through the phone mirror (no buttons).

## Other HA apps for Zepp OS

[AmazHA](https://community.home-assistant.io/t/amazha-a-native-amazfit-zepp-os-companion-app-for-home-assistant/1014421) ([amazha.app](https://amazha.app/)), [Widgets for Home Assistant](https://github.com/michalowskil/widgets-for-home-assistant) and [ha-zepp](https://github.com/ga2mer/ha-zepp) exist (summary). None of them loads a menu from a URL, and none of them reads `menu.json`. So HA Menu is its own app. The ha-zepp code is a pattern for messaging and fetch, but it uses the API 1.0, not `@zos/*`. The full comparison of these apps, and the screens of AmazHA that the first design used, are in the old research file: `git show 8f2f433:ha-app/research.md`.

## Sources

- https://docs.zepp.com/docs/guides/architecture/arc/
- https://docs.zepp.com/docs/reference/side-service-api/fetch/
- https://docs.zepp.com/docs/reference/side-service-api/settings-storage/
- https://docs.zepp.com/docs/reference/device-app-api/newAPI/router/launchApp/
- https://docs.zepp.com/docs/guides/framework/device/secondary-widget/
- https://docs.zepp.com/docs/designs/customization/shortcut-cards/
- https://docs.zepp.com/docs/guides/framework/device/app-service/
- https://docs.zepp.com/docs/reference/related-resources/device-list/
- https://support.amazfit.com/us/amazfit_t-rex_3_pro/files/user-manual.pdf.pdf
- https://amazha.app/
- https://amazha.app/changelog/
- https://github.com/zepp-health/zml
- https://github.com/ga2mer/ha-zepp
- https://community.home-assistant.io/t/amazha-a-native-amazfit-zepp-os-companion-app-for-home-assistant/1014421
- https://github.com/michalowskil/widgets-for-home-assistant
- https://www.notebookcheck.net/Amazfit-smartwatch-users-get-new-Home-Assistant-related-Mini-Apps.1289529.0.html
- https://github.com/schraderjp/zepp-notifier
- https://github.com/MaximeBranger/hass-sync
- https://github.com/mzramna/sh-sante-ha-zepp
