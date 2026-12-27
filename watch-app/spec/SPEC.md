# HA Menu -- specification

Status: each feature has one status. `planned`: approved, no code yet. `built`: in the code, the tests pass, on the watch, but the operator did not check it yet. `verified`: the operator saw it work on the watch. This file and [screens.json](./screens.json) are the source of truth. [tools/spec_page.py](../tools/spec_page.py) makes the artifact page from them. Do not edit the page by hand.

HA Menu is a Zepp OS mini app for Amazfit watches with a round 480 x 480 screen. The reference watch is the T-Rex 3 Pro (48mm). It shows a Home Assistant (HA) menu and sends its HA actions. The menu is in HA: the custom integration HA Menu (domain `ha_menu`) keeps it, renders its states and runs its actions. The operator edits the menu on the HA page "HA Menu". The integration is in [the repository root](../../). Its binding design, with all endpoints, fields and codes, is [DESIGN.md](../../DESIGN.md).

<!-- hero -->

## Goal

- One menu, kept in HA. A saved change on the HA page reaches the watch at its next refresh, with no new install.
- Each action is fast: open the app, tap once (or twice for a door), see the result. From the shortcut card: one tap more, 2 taps (3 for a door).
- The state is always visible with its age. The app never shows an old state as if it is new.
- The look follows the watch face: black background, the accent color of the face (orange by default) for "on" and for focus.
- Other HA users can use the app: no private data in the app, English and Slovak texts, clear setup errors, and a demo.

Basics:

- **App name:** "HA Menu".
- **App ID:** `1139344`, registered by the maintainer on the Zepp Open Platform.
- **Watches:** the round 480 x 480 Amazfit watches with API_LEVEL 3.0 or higher, 13 models: T-Rex 3 Pro 48mm, T-Rex 3, T-Rex Ultra 2, Cheetah Pro, Cheetah Pro Kelvin Kiptum, Cheetah 2 Ultra, Balance, Balance 2, Balance 2 XT, Balance 3, Balance 3 Ti, Balance Ultra and Active Max. [app.json](../app/app.json) lists the `deviceSource` values of each model from the device data of the Zeus CLI ("Watches" in [platform.md](../platform.md)). The T-Rex 3 Pro 48mm is the reference watch: each check runs on it. The other 12 models have the same screen and API_LEVEL 3.0 or higher, so the app installs and draws the same screens. Their owners confirm in reports that the app works; the docs name them as not tested until a report comes.
- **Watch text language:** English and Slovak. The language of the watch decides; other languages get English. The pictures show the Slovak watch texts.
- **App icon:** a black house on a circle in the orange accent of the app (`#ff9933`), with a list of 3 rows (a dot and a bar each) cut out of it. It is not the Home Assistant logo. [tools/make_app_icon.py](../tools/make_app_icon.py) draws it, and also the brand images of the integration.

Platform facts: [platform.md](../platform.md).

## Use cases

Each feature that the operator sees has one row here.

| Id | The operator wants to | Menu item | Described in | Status |
|---|---|---|---|---|
| UC1 | See if the garage door is open, closed or stopped | Garage (`cover`, the state of `cover.garage_door`) | "Menu file", screen "Home" | built |
| UC2 | Stop the garage door while it moves | Garage, on the cover screen: `cover.stop_cover` | "Menu file", screen "Cover screen" | built |
| UC3 | See if the front door is locked, and lock or unlock it | Front door (`toggle` on `lock.front_door`): `lock.lock`, `lock.unlock` | "Menu file", screen "Result" | built |
| UC4 | Run a script with a confirm step | Goodnight (`action`, `confirm`): `script.goodnight` | "Menu file", screen "Confirm" | built |
| UC5 | Turn a switch on or off with one tap | Coffee maker (`toggle` on `switch.coffee_maker`): `switch.turn_on`, `switch.turn_off` | "Menu file", screen "Result" | built |
| UC6 | See and switch the lights and switches of a room | Kitchen (`group` of `toggle`): `turn_on`, `turn_off` of each entity | "Menu file", screen "Group" | built |
| UC7 | Change the menu on the HA page, with pickers and a live preview, and import or export it as a file | the HA page "HA Menu" | "Menu file" | built |
| UC8 | Use the app when the phone has no connection to HA: the cached states with their age, and a red strip with the reason | all: no call | "States and errors", screen "Offline" | built |
| UC9 | Unlock the front door, with a confirm step | Front door (`toggle`, `confirm` "Unlock?" only while it is locked): `lock.unlock` on `lock.front_door` | "Menu file", screen "Confirm" | built |
| UC10 | See the result of a tap in its row: "hotovo", or the error | all | "States and errors", screens "Result", "Error in a row" | built |
| UC11 | Know each row by its icon | all | "Row icons", screen "Row icons" | built |
| UC12 | Act on an item from the card list of the watch | the 3 card tiles | "Shortcut card", screens "Shortcut card", "Card action, confirm", "Card action, result" | built |
| UC13 | See on the card that its states are old, or that it has no data | the 3 card tiles | "Shortcut card", screens "Shortcut card, old states", "Shortcut card, no data" | built |
| UC14 | Use the keys: UP and DOWN move a focus ring, SELECT acts, SELECT held refreshes | all | "Keys and gestures" | built |
| UC15 | Start the app the first time, with no cache | `MENU` | "States and errors", screen "First start" | built |
| UC16 | Set the HA addresses, the token and the options on the phone, and test them | `GET /api/ha_menu/info`, `GET /api/ha_menu/menu` | "Settings (phone)", screen "Settings (phone)" | built |
| UC17 | Choose the 3 card tiles and a card title on the HA page | `card.tiles`, `card.title` | "Shortcut card", screen "Shortcut card, title and tiles from HA" | built |
| UC18 | See up to 3 home chips with counts or states | `chips` | "Home chips", screen "Home chips" | built |
| UC19 | Open, stop or close a cover from its own screen | type `cover` | "Item screens", screen "Cover screen" | built |
| UC20 | Set a level: a brightness, a temperature, a volume, a position | type `level` | "Item screens", screen "Level screen" | built |
| UC21 | Choose an option of a select entity | type `select` | "Item screens", screen "Select list" | built |
| UC22 | Open a watch app from a row, for example the music player | type `app` | "Item screens", screen "New row types" | built |
| UC23 | Enter a PIN before an action, and disarm the alarm with its code | `pin` | "Item screens", screens "PIN pad", "PIN pad, wrong PIN" | built |
| UC24 | See a value with no action, and 6 h of its history | type `info`, `history` | "Item screens", screens "New row types", "Sensor history" | built |
| UC25 | Confirm an action only when a condition is true, for example only when the door is locked | `confirm.when` | "Menu file", screen "Confirm" | built |
| UC26 | Show a row only when a condition is true, and hide an item from the watch | `visible`, `hidden` | "Menu file", screen "New row types" | built |
| UC27 | See new states while a list shows, with no key press | `STATES` each 8 s | "States and errors", "Timed refresh" | built |
| UC28 | Go to the watch face after an action | `exit` | "Menu file", screen "Result" | built |
| UC29 | Read the watch texts in English or in Slovak | all | "Texts and language" | built |
| UC30 | Feel a buzz on the result of an action (an option) | all | "Settings (phone)", screen "Result" | built |
| UC31 | Keep the screen on while the app is open (an option) | all | "Settings (phone)" | built |
| UC32 | See what is wrong in the setup: not set up, wrong address, no integration, a bad token, a user that is not allowed, an old app or integration | all | "Setup and demo", screens "Not set up", "Setup error" | built |
| UC33 | Try the app with a demo, with no HA | demo | "Setup and demo", screens "Demo", "Shortcut card, demo" | built |
| UC34 | Send a card action again after no answer | the card | "Shortcut card", screen "Card action, Retry" | built |
| UC35 | Clear the watch cache from the phone | `resetCache` | "Settings (phone)" | built |
| UC36 | Make a token for the watch on the HA page, and choose the HA users that may use HA Menu | the HA page | "Messages", "Settings (phone)" | built |
| UC37 | See on the card that the app changed after the card started | the card | "Shortcut card", screen "Shortcut card, restart" | built |
| UC38 | Open the app from the card with the SELECT key | the card | "Shortcut card", "Keys and gestures" | verified |
| UC39 | Choose on the HA page what SELECT on the card does: open the app, or act on an item | `card.select` | "Shortcut card", "Keys and gestures" | built |
| UC40 | Use HA Menu on another round 480 x 480 Amazfit watch, and see its model name on the Watches tab | all | "Goal" (Watches), "Keys and gestures" | planned |
| UC41 | Set the humidity of a humidifier, and the temperature of a water heater | type `level` | "Item screens", screen "Level screen" | planned |
| UC42 | Choose a mode of a thermostat, a fan, a humidifier or a water heater | type `select` | "Item screens", screen "Select list" | planned |
| UC43 | See on the phone if the setup works, and how to fix each error | `GET /api/ha_menu/info`, `GET /api/ha_menu/menu` | "Settings (phone)", screens "Settings (phone)", "Settings (phone), error" | verified |
| UC44 | Remove the token from the phone | no call | "Settings (phone)" | verified |

**To check on the watch.** Each `built` row is a check for the operator. These checks have a fixed step:

- UC14: UP, DOWN, SELECT and SELECT held, on the home screen and the group screen, with the menu from the integration.
- UC15: the first start with no cache, with the menu from the integration.
- UC39: open HA Menu once, so the app reads the menu with "SELECT on the card". First, after the HA Menu card was in view: SELECT on the card above it and on the card below it does their own action, and SELECT on the watch face does its normal action; none of them opens a screen of HA Menu. Set an `action` item with no confirm as "SELECT on the card". Then move the focus to the HA Menu card and press SELECT: the action screen of that item opens with "Ťukni ešte 1x". The 2nd press, 0.6 s or more later, sends its tap. Press SELECT 1 time only: after 3 s the screen goes back to the card with no call.
- "Keys and gestures", the shortcut button: is HA Menu in Settings > Preferences > Shortcut Buttons? (open question 2)
- UC1, UC3, UC4 and UC9: the state lines show no emoji and no empty box. The state texts come from the state table or a plain template ("Menu file").
- UC2 to UC6 and UC9: the time from a tap to "hotovo" in the row. On the card, the same check for the 3 tiles.

## Menu file

The integration keeps the menu in HA (`.storage/ha_menu.menu`). The operator edits it on the HA page "HA Menu": a list of the items, an editor with pickers and a live preview of each template, and a preview of the watch. The HA page exports the menu as the file `ha-menu.json` and imports it again. The watch and the phone never parse a menu file.

**No import of other formats.** The HA page imports only its own file `ha-menu.json`. It does not import a GarminHomeAssistant `menu.json`. The menu is in the integration. The Garmin watch is not a goal: the app does not use `menu.json` or the public address `/local/garmin/menu.json`.

Item types:

| Type | Row shows | Tap or SELECT |
|---|---|---|
| `action` | `name`, the state line, else the hint "ťukni" ("ťukni 2x" with a confirm) | runs the action of the item |
| `toggle` | `name`, the state of `entity`, a toggle pill | turns `entity` on or off |
| `info` | `name`, the state line; `>` with history | opens the history screen, or nothing |
| `group` | `name`, "N z M zapnuté" for its toggles (in the accent color when one is on), and `>` | opens the group screen with `title` and its items |
| `cover` | `name`, the state, `>` | opens the cover screen |
| `level` | `name`, the value and its unit, `>` | opens the level screen |
| `select` | `name`, the current option, `>` | opens the select list |
| `app` | `name`, `>` | opens a watch app |

- An item of a type that the app does not know shows as a grey row with "nepodporované". The app does not stop.
- **States and colors.** HA renders the state line of each item, and gives each row its color (green `ok`, red `bad`, the accent `on`, grey `muted`) and its lead mark (a lock, an open lock, a pause). A row with a failed template shows "chyba šablóny" in grey. One bad template breaks only its own row. The number of a sensor has the decimals that HA shows (the display precision of the entity), on an info row and on the history screen.
- **No emoji.** The watch font cannot draw emoji. A state text, a mark and a color come from the state table or from a template with plain text. The HA page warns on save when a name or a text holds an emoji.
- **Confirm.** An item with `confirm` needs the second tap (screen "Confirm"). Its text is the question. The confirm stays in the row, under the finger: no dialog. The second tap counts only 0.6 s or more after the first. Why: a fast double tap must not open the door. A confirm can have a condition (`confirm.when`): then it asks only while the condition is true. A `toggle` can have a confirm too. From the shortcut card, each item needs one tap more: 2 taps, 3 with a confirm ("Shortcut card").
- An `action` row with `confirm` and a state shows its state, not the hint "ťukni 2x". It still needs 2 taps.
- **PIN.** An item with a PIN opens the PIN pad before the call ("Item screens").
- **Go to the watch face after.** After a good result of an item with this option, the row shows "hotovo" for 1 s, then the watch shows the watch face. It works from a list and from the card.
- **Hidden and visible.** A hidden item does not leave HA. A row with a "Show only when" condition is not drawn while the condition is false. It keeps its place, and comes back when the condition is true.

### Row icons

Each row has an icon from Material Design Icons (MDI), the icon set of HA. The watch draws it as a glyph of an icon font, in the color of the row state. The integration chooses the icon of a row. The first source that gives an icon of the app font wins:

1. **The item.** The icon of the item on the HA page, or the result of its icon template.
2. **The entity.** The `icon` attribute of the entity of the item, for example `mdi:garage`. A changed attribute shows at the next refresh.
3. **The domain.** The icon of the entity domain, for example `lock` gives `lock`, `cover` gives `garage`, `light` gives `lightbulb`.
4. **The type.** The icon of the item type, for example `action` gives `play`, `group` gives `folder-home`.

- A group with no icon of its own and no entity uses the icon of its first child whose icon is not a type icon.
- The app and the integration have no house rules: an item gets the icon from the HA page, else the `icon` attribute of its entity, else the default of its type. For example, the item Goodnight has the icon `bed` set on the HA page, and the item Garage takes the `icon` attribute of its entity (`garage`).
- **The font.** MDI 7.4.47 (Apache-2.0), only the icons with the MDI tag "Home Automation" (659 icons), and `car` and `circle-small`, but not the 4 icons with the MDI tag "Brand / Logo" (`dolby`, `home-assistant`, `z-wave`, `zigbee`): 657 icons, 97 KiB. The code points of the 4 brand icons stay free, so the other icons keep their code points. [tools/make_icon_font.py](../tools/make_icon_font.py) makes it from the MDI packages, with `--pua`. An icon outside the font needs a new build. The HA page offers only the names of the font.
- **Code points U+E000 and up, not the MDI code points.** MDI puts its icons at U+F0001 and up. Why: on the watch, the system emoji font has its own glyphs there, and it wins over the font of the app. At the MDI code points the garage showed as a handshake emoji and the car as a wine glass (seen on the watch). So the font tool moves the glyphs to U+E000 and up, with a format 4 table. The watch draws them right (seen on the watch).
- **The look.** A 60 px grey circle with a 34 px MDI glyph. Colors: grey, green (ok), red (bad), the accent (on), black on a confirm row.
- The small lead icons (lock, open lock, pause), the toggle pills, `>`, the check, the x and the back button are images of the app, not MDI glyphs.

### Home chips

Up to 3 chips on the home screen, above the list. Each chip is an icon and a short text in its color, from templates on the HA page, for example the count of the lights that are on. The watch shows up to 12 characters of a chip text. A chip has no tap. A chip whose template fails is not drawn. The watch draws the chips in order and stops at the first chip that does not fit whole on the line. The HA page shows the same cut in its preview, with a warning.

## Item screens

- **Cover screen.** A `cover` row opens it. The state in large type, and the position when the cover has one. The buttons of the item, in this order: Otvoriť, Stop, Zatvoriť (all 3 by default). UP and DOWN move the focus ring, SELECT or a tap presses. The confirm and the PIN of the item come before the call. The screen stays open and shows the new state from the answer.
- **Level screen.** A `level` row opens it. The value in large type with its unit, and a bar from the minimum to the maximum. UP and DOWN (or - and + for touch) change the value by one step, on the watch only. SELECT or OK sends the value. BACK goes back with no call. The screen shows the new value from the answer. The last step stops at the maximum, also when the maximum is not on a step. An unknown value (for example a thermostat that is off) shows "--"; the value starts at the minimum, and SELECT sends only after UP or DOWN. A value off the step grid (for example a light at 43 % with a step of 10) also sends only after UP or DOWN. A fan changes by one speed for each press: a fan with 3 speeds shows 33.4 %, 66.8 % and 100.0 %. Entities: a light (brightness in %), a fan (speed in %), a cover or a valve (position), a thermostat or a water heater (target temperature), a humidifier (target humidity in %), a number, a media player (volume in %).
- **Select list.** A `select` row opens it: the options of the entity (up to 20), with a check on the current option. A tap or SELECT sends the option. The check moves after the answer. Entities: a select, a thermostat (mode, preset or fan mode), a fan (preset), a humidifier (mode), a water heater (mode). An item has one of these lists; for two lists, add two items. The options show as HA has them, for example "fan_only". A select asks for no confirm, also for the option "off".
- **PIN pad.** An item with a PIN opens it after the tap, and after the confirm if the item has one. 12 keys: 1 to 9, delete, 0, OK. UP and DOWN move the focus ring over the keys, SELECT presses. A PIN has 4 to 8 digits. OK sends the call with the PIN. HA checks the PIN, or gives it to the action as the code of an alarm panel. A wrong PIN: "Zlý PIN, ostáva N", the digits clear, the screen stays. After 5 wrong PINs in a row HA locks the item for 5 min: "Zamknuté na N min", and the screen goes back to the list. Only a wrong PIN or a wrong alarm code counts. Another failure (for example an alarm that is not available) shows "Akcia zlyhala" and does not count. The row then shows "zamknuté" and a tap opens nothing. The watch never stores or logs the digits.
- **History screen.** An `info` row with history opens it: the value now in large type, 24 bars of 15 min for the last 6 h, the minimum and the maximum. The screen reads the history once, when it opens. An item with no history in HA, or a slow answer, shows "Bez histórie".
- **App row.** A tap opens the watch app of the item: music, find phone, countdown, alarm, calendar or to-do. If the watch does not have it: "na týchto hodinkách nie je".
- The item screens have no timed refresh.

## Screens

The watch screen is round, 480 x 480 px. The pictures use the items of the sample home of the demo, and sample states. Watch text is Slovak.

- **Row size.** A row is 94 px high and 400 px wide, and a new row starts each 106 px. About 3 rows show at a time. Rows, icons, texts, pills, checks and the countdown ring are 1.2 times the size of the first design. The row is 400 px wide, not 1.2 times: the round screen has no room for a wider row.

<!-- screens -->

## Shortcut card

A card of the app in the card list of the watch (Zepp OS `AppWidget`). It is a fast way into one item, with the last known state. The card of HA Menu shows on the T-Rex 3 Pro, and its taps work (seen on the watch).

- **Content.** 4 tiles: the 3 item tiles that the operator picks on the HA page (from all levels of the menu), and a 4th tile "Ďalšie" (more), with "HA Menu" in its top line, that opens the home screen of the app. With no tiles picked: the first 3 items of the menu. The tiles of the sample home are Garage, Front door and Goodnight. An item with no state shows only its icon and its name. A group shows "2 z 5". A tile whose row is not shown now is grey, and its tap opens the app on the item.
- **Title.** The card title comes from a template on the HA page, for example "Garage closed". An empty title, or a template that fails, shows "HA Menu".
- **Data.** The card draws only from the `localStorage` cache of the app. The card itself sends no message to the phone: the action screen sends the call ("Tap"). The Zepp docs say that cards "cannot display some real-time data through Bluetooth connection". AmazHA says that its card switches a light "without opening the app". Not verified on this watch.
- **Age.** The age of the states is always in the title line. The title is as old as the states. At 10 min or more, the states are grey.
- **Restart.** The cache holds the build of the app that wrote it. If it is not the build of the card, the title line shows "Reštartuj hodinky" in red.
- **Demo.** In demo mode the title line shows "Demo".
- **Tap.** A tap on a tile does the action of the item. The card cannot use Bluetooth, so the tap opens the action screen of the app (screens "Card action, confirm" and "Card action, result"). The action screen sends `CALL` with the item `id` and its `arev` from the cache, shows the result, and goes back to the card. ZeppOS-zhue does its card tap the same way (a "quick-toggle" page).
  - **Taps.** From the card, an `action` or `toggle` item needs one tap more than in the app: 2 taps with no confirm (Coffee maker, a toggle), 3 taps with a confirm (Goodnight). So a single tap on a tile never sends a call. In the app: 1 tap, 2 with a confirm.
  - **How.** The tile tap is tap 1. The action screen opens in the confirm state, "Ťukni ešte 1x" (no confirm) or "Ťukni ešte 2x" (confirm), with the `confirm` text or the item name, and a ring that counts down 3 s. Each tap on the screen (or SELECT) counts down by one and starts the 3 s again. The last tap sends the call. Each tap counts only 0.6 s or more after the tap before. At the end of the 3 s, the screen goes back to the card with no call. If HA asks for a confirm that the card did not show, the screen goes into the confirm state and needs one more tap.
  - **Other types.** A `group` tile opens the group screen. A `cover`, `level`, `select` or `app` tile, and an `info` tile with history, open the screen of the item. A tile of an item with a PIN opens the PIN pad. An `info` tile with no history opens the app on the item.
  - **Tile "Ďalšie" and title:** one tap opens the home screen. It sends no call, so it needs no second tap.
  - **SELECT key.** When the card has the focus in the card list, SELECT does what the HA page sets in "SELECT on the card" (`card.select`). UP, DOWN and BACK keep their system actions. A card and key events: [platform.md](../platform.md), "Shortcut cards".
    - "Open the app" (the default, an empty `card.select`): SELECT opens the home screen, the same as a tap on the title.
    - An item (any item of the menu, from all levels, not hidden): SELECT does the same as a tap on the tile of that item, and the press is tap 1. So an `action` or `toggle` needs 2 presses with no confirm, 3 with a confirm. The next presses are SELECT presses or taps on the action screen ("How"), each 0.6 s or more after the one before, in the 3 s of the ring. A PIN item opens the PIN pad, and the other types open their screen ("Other types"). The item does not have to be a tile.
    - An item that is not in the cache opens the home screen.
  - **Result.** "posielam..." with a spinner, then a check and "hotovo" with the new state for 1.5 s, then back to the card. An error shows a red x and the text of "States and errors" for 3 s, then back to the card. BACK goes back at once. The answer goes into the cache, so the tile shows the new state.
  - **Retry.** After "Bez odpovede", "HA nedostupný", "Telefón nedostupný" or "ešte beží", the screen shows the button "Skúsiť znova" for 5 s. It sends the call again with the same request id. If HA already did the first call, HA does not do it again and answers with its result.
- **Size.** The docs allow a height of 20% to 60% of the screen (96 to 288 px). The card uses 264 px.

## Keys and gestures

| Input | Effect |
|---|---|
| Tap a row | the action of the row (see "Menu file") |
| Swipe up or down | scroll the list |
| UP or DOWN key | move a focus ring to the previous or next row, and scroll the list so that the row is visible. The first press puts the ring on the first row. Held: the ring moves fast. With touch only, no ring shows, except after a tap on the shortcut card. On the level screen: change the value. On the cover screen, the select list and the PIN pad: move the ring. |
| Swipe right, BACK key | go back one screen; on the home screen, close the app |
| SELECT key | act on the row with the focus ring, the same as a tap on it. A `confirm` row needs 2 presses, 0.6 s or more apart, as for 2 taps. With no ring: nothing. On the level screen: send the value. On the shortcut card in the card list: the item of "SELECT on the card" as tap 1, or the home screen ("Shortcut card"). |
| SELECT key, held | read the states now, on the home screen and the group screen. It also starts the timed refresh again after a stop. A row has no hold action. |
| Shortcut button (watch setting) | opens the app; set it in Settings > Preferences > Shortcut Buttons (to test: a third-party app may not be in the list) |

A watch with fewer keys (2 on the Balance, Balance 2, Cheetah Pro and Active Max) works with touch. A key that the watch does not have does nothing. The extra keys of a watch with 5 keys (Balance 3, Balance Ultra) have their system action.

Why a focus ring, and SELECT held for the refresh: this is the Zepp OS practice, in the design guide and in the open-source apps ZeppOS-zhue and ZeppOS-HTTP-Buttons.

## Architecture

<!-- arch -->

- **Device App** (watch): the pages and the cache. It never talks to HA. It keeps the last menu and states in `localStorage` (cache version 2), so the home screen draws at once.
- **Side Service** (Zepp App on the phone): all HTTP calls to the integration, with `Authorization: Bearer <token>`, on the first or the second address. It adds the glyph of each icon, and the phone options. It keeps no copy of the menu. In demo mode it answers from the demo data and sends nothing.
- **Settings App** (Zepp App on the phone): the 2 addresses, the token and the options, in `settingsStorage`.
- **HA Menu integration** (in HA): stores the menu, renders the states, checks each call and runs the action. The HA page "HA Menu" is its editor (admin users only).
- Messages go over Bluetooth with the Zepp OS messaging API. Use `@zeppos/zml` (API_LEVEL 3.0 or higher).
- **API_LEVEL 3.0.** The app needs 3.0: `@zeppos/zml` and `LocalStorage` need 3.0, each other API of the app needs 2.0 or 2.1. [app.json](../app/app.json) sets `compatible`, `target` and `minVersion` to 3.0.

### Messages

| Watch asks | Side Service does | Answer |
|---|---|---|
| (Settings Test) | `GET /api/ha_menu/info` on each address, then `GET /api/ha_menu/menu` | the integration version, the API versions, the menu `rev`, the user of the token and if the user is allowed |
| `MENU` | `GET /api/ha_menu/menu` | the menu: `rev`, `title`, chips, card tiles and title, options, and each item with its static fields (`id`, `type`, `name`, `arev`, ...) and its rendered record (`state`, `raw`, `color`, `mark`, `icon`, `glyph`, ...) |
| `STATES {rev}` | `GET /api/ha_menu/states?rev=<rev>` | the records of all items, the chips and the card title |
| `CALL {id, arev, request_id, on?, confirmed?, pin?, value?, option?, button?}` | `POST /api/ha_menu/call` on one address, with the time budget of the call | `{ok, item}` with the new record of the item, or an error |
| `HISTORY {id}` | `GET /api/ha_menu/history?id=<id>` | 24 values of 15 min, the unit, the minimum and the maximum |
| `DEMO {on}` | writes the phone option "Demo režim" | `{ok}` |

- **The watch sends no service names.** It sends only the `id` of the item. The integration takes the action and its data from the stored menu, and checks the item, its confirm rule and its PIN before it runs the action. So a broken or old watch cache cannot call a wrong service. The phone never sends template text.
- **Menu revision.** The `MENU` answer has `rev`, a hash of the menu. `STATES` sends it back: if the menu changed, HA answers "stale" and the watch reads `MENU` again. Each action item has `arev`, a hash of its action fields. `CALL` sends it back: if the action of the item changed, HA refuses the call, the row shows "Menu sa zmenilo", and the watch reads the new menu. A new name or a new template does not change `arev`.
- **Records.** A record from `STATES` or from a `CALL` answer replaces the old record of the item whole. The static fields of the item stay.
- **Request id.** The watch makes a new request id for each tap. A retry from the card sends the same id. HA keeps the answer of each id for 120 s and does not run the action twice. HA refuses a second call of an item while its first call runs ("ešte beží"), for at most the time of the call plus 30 s. "Stop" on a cover is never refused because of a running "Otvoriť" or "Zatvoriť".
- **No answer.** The watch waits 8 s from the tap. The Side Service gives HA the rest of that time as the budget of the call. If the action takes longer, HA answers that it still runs ("odoslané"), and the action goes on in HA.
- **Toggle.** The watch sends the `on` that the row shows. HA turns the entity off when `on` is true, and on when it is false. Then HA waits up to 2 s for the new state, and answers with it. A lock, a cover or a valve can need more time. If its state did not change in the wait, HA answers "odoslané", and the watch reads the states at once. A jammed lock and an entity that is not available do not get this answer.
- **Versions.** Each request has the API version and the version name of the app, the model of the watch (`deviceSource`) and a short key of the watch, in headers. HA answers with its API version and the oldest app API that it serves. If one side is too old, the watch shows "Aktualizuj aplikáciu" or "Aktualizuj HA Menu v HA".
- **Token.** The token belongs to a normal HA user, not an administrator. The button "Make a watch token" on the HA page makes the user "Watch" and its long-lived token, and shows the token once. HA Menu answers only users in its list of allowed users; an empty list means no phone has access. The token can still call other HA actions directly, so keep the phone locked.

## Settings (phone)

The page has a line at the top and 3 parts, in this order:

1. **Home Assistant:** HA adresa, Token, Druhá adresa, Demo režim, Test.
2. **Možnosti hodiniek:** Vibrovať pri výsledku, Displej ostane zapnutý.
3. **Riešenie problémov:** Vymazať cache, Text pre podporu, Odstrániť token.

**The line at the top.** It shows the first of these that is true:

| State | Text | Color |
|---|---|---|
| The demo is on | "Demo: nič sa neposiela" | orange |
| No address or no token | "Nie je nastavené" | grey |
| No right address, or a token that is not complete | "Zlá adresa", "Zlý token" | red |
| The Test runs | "Testujem..." | grey |
| No Test since the last edit | "Neotestované" | grey |
| The last Test read the menu | "Test OK, N položiek" | green |
| The last Test failed | the error | red |

An edit of an address, of the token or of the demo option removes the result of the last Test, so an old "OK" never stands for new values.

| Field | Default | Note |
|---|---|---|
| HA adresa | empty | `http(s)://host[:port]`. The placeholder is `https://homeassistant.local:8123`. A new address turns the demo off. An address that is not right gets the red line "Táto adresa sa nepoužíva. Napíš ju ako http(s)://host[:port], bez cesty." under the field. |
| Token | empty | The long-lived token of the HA user "Watch", from the button "Make a watch token" on the HA page. Never shown. A token that is not complete or has a wrong character gets the red line "The token is not complete or has a wrong character. Copy it again." under the field. Under the field: "V HA: HA Menu, Nastavenia, Vytvoriť token pre hodinky." |
| Druhá adresa | empty | Optional, for use away from home. It gets the same red line. If one address is right and the other one is not, the app uses the right one. Tried when the first address fails. One tap goes to one address only. After a tap with no answer, the next tap looks for the address that answers. |
| Demo režim | off | "Setup and demo" |
| Test | button | One line for each address (the HA Menu version and the user, or the error), then "OK, N položiek", or the error of the menu read. If no address works, there is no last line: the line at the top has the error. A line with an error has its fix under it ("Fixes"). While the Test runs: "Testujem..." and "Ak to trvá viac ako 30 s, ťukni na Test znova." In demo mode: "Demo: nič sa neposiela", then "OK, N položiek". |
| Vibrovať pri výsledku | off | A short buzz for a good result, a longer buzz for an error. No buzz for a tap. |
| Displej ostane zapnutý | off | While the app is open, the screen stays on until 5 min after the last key or tap. |
| Vymazať cache | button | The watch clears its cache at its next read, then reads the menu again. After a press, the page shows the time of the press for 24 h: "Naposledy vyžiadané: 14:32." |
| Text pre podporu | text, written by the phone | The app and integration versions, the watch model, the last error, the last test. No address, no token, no names. Copy it by hand. |
| Odstrániť token | button | Shows only when a token is set. A tap shows 2 buttons: "Áno, odstrániť" and "Zrušiť". The phone then forgets the token. The token stays valid in HA. An empty token field does not remove the token. |

**Fixes.** The text under a Test line with an error:

| Error | Fix |
|---|---|
| Zlá adresa | "Napíš ju ako http(s)://host[:port], bez cesty." |
| Zlý token | "Skopíruj token znova. Ak treba, vytvor v HA nový. Nový token zruší starý." |
| HA nedostupný, Bez odpovede | "Skontroluj, či sa telefón v tejto sieti dostane k HA." |
| Nainštaluj HA Menu v HA | "Nainštaluj integráciu HA Menu a pridaj ju v HA." |
| Používateľ nemá prístup | "V HA: HA Menu, Nastavenia. Pridaj ho medzi používateľov, ktorí môžu použiť HA Menu." |
| Aktualizuj aplikáciu, Aktualizuj HA Menu v HA | no fix: the error says what to do |

The texts of the Settings App follow the language of the phone. The tables show the Slovak texts.

## Texts and language

- The watch texts are in English and Slovak. The language of the watch decides. Other languages get English. The card uses the same texts.
- The Settings App texts follow the language of the phone. The HA page follows the language of the HA user.
- The names, the state texts from templates and the chip texts come from HA as the operator wrote them. The watch translates the plain HA states (`on`, `off`, `locked`, `open`, `closed`, ...), for example `locked` to "zamknuté". For another state of HA, the row shows the word of HA in the language of the HA system, for example `armed_away` as "Armed away". A door sensor shows "Open", not "on". A state with no word in HA shows as it is.
- All watch texts and their Slovak words: [DESIGN.md](../../DESIGN.md), section 8.9.

## Setup and demo

- **Not set up.** With no HA address or no token, and no cache, the app shows "Nie je nastavené", the hint "Aplikácia Zepp: hodinky, HA Menu, Nastavenia. Zadaj adresu HA a token." and one row "Vyskúšať demo".
- **Setup errors.** A red strip names the cause: "Zlá adresa", "Zlý token", "Nainštaluj HA Menu v HA", "Používateľ nemá prístup", "Aktualizuj aplikáciu", "Aktualizuj HA Menu v HA". The Side Service finds 3 setup errors itself, with no call to HA: no address or no token (the screen "Not set up" when there is no cache), no address that is `http(s)://host[:port]` ("Zlá adresa"), and a token that is not complete or has a wrong character ("Zlý token"). The other errors come from HA.
- **Demo.** A sample home that the phone answers from: at least one item of each type, a group, 2 chips, a card title and a PIN item with the PIN 1234. No request leaves the phone. An action changes the demo state and answers after 0.6 s. Each screen shows "Demo: nič sa neposiela", and the card shows "Demo".
- The demo starts only from the row "Vyskúšať demo" or the phone option "Demo režim". It never starts by itself. A new HA address turns it off.
- When the demo starts or ends, the watch clears its cache and reads the menu again. So the demo items never stay on the screen or on the card after the demo.

## States and errors

| Case | The watch shows |
|---|---|
| First start, no cache | "Načítavam..." with a spinner. After 10 s with no answer: the reason. |
| Not set up, no cache | the screen "Not set up" ("Setup and demo"). |
| Not set up, cache present | the cached screen and a red strip "Nie je nastavené". |
| Cache present | the cached screen at once, with its age under the title ("pred 12 min"). The age goes away after the refresh. |
| No Bluetooth to the phone | a red strip "Telefón nedostupný". The rows stay visible, dimmed. A tap makes the strip blink. No call is sent. |
| Phone has no route to HA | a red strip "HA nedostupný". |
| HTTP 401 | a red strip "Zlý token", as for "HA nedostupný": every call fails, so it is not a row error. |
| HTTP 403 | a red strip "Používateľ nemá prístup". |
| HTTP 404 | a red strip "Nainštaluj HA Menu v HA". |
| App or integration too old | a red strip "Aktualizuj aplikáciu" or "Aktualizuj HA Menu v HA". |
| The action failed in HA | the row shows "Akcia zlyhala". |
| A call of the item still runs | the row shows "ešte beží". No 10 s wait. |
| HA has the action, but it is not done in the time of the call, or a lock, a cover or a valve did not change its state yet | the row shows "odoslané", then the watch reads the states at once. |
| The item or its value is not right | the row shows "Chybná položka" or "Chybná hodnota". |
| A PIN item with no PIN set in HA | the row shows "Nastav PIN v HA". |
| Other HTTP error | the row shows "Chyba: HTTP <code>". |
| Call sent, no answer in 8 s | the row shows "Bez odpovede". HA can still do the call after this, so the row sends nothing for 10 s (the HA page can change this time): a tap does nothing. The watch reads the states again at once. After the 10 s a tap works again. The text stays until the next refresh or tap. Why the 10 s: a second call can cancel the first on a toggle. |

**Timed refresh.** While the home screen or a group screen shows, the watch reads the states 8 s after the answer of the last read. A timed read does not clear a row result and does not cancel a confirm. One exception: a result text of a toggle goes away when the toggle has a new on or off state, so the row shows that state. Its error shows a strip only after 2 failed timed reads in a row. A `CALL` answer wins over an older `STATES` answer. The timed refresh stops after "Zlý token", "Používateľ nemá prístup", "Nainštaluj HA Menu v HA", an update text, a setup error and a lost Bluetooth connection, so that HA does not block the phone after failed logins. It starts again after SELECT held, a new screen, a good read, or Bluetooth back.

**Buzz and screen.** The app vibrates only when the phone option "Vibrovať pri výsledku" is on, and only for a result: a short buzz for "hotovo", a longer buzz for an error. The screen stays on only when the phone option "Displej ostane zapnutý" is on.

## Milestones

| Step | Work | Status |
|---|---|---|
| 1 | The integration on the test HA: the stored menu, the phone endpoints, the render of the states, the call checks, the token button, the HA page. All tests pass. | built |
| 2 | The Side Service and the Settings App on the new endpoints: 2 addresses, headers, error codes, demo, support text, the new options. | built |
| 3 | The watch on the new menu: the 8 item types, records, request ids, cache version 2, English and Slovak texts, the timed refresh, the buzz and screen options, "Go to the watch face after", and `app.json`. | built |
| 4 | The new watch screens: home chips, cover screen, level screen, select list, PIN pad, history screen, app rows, "Not set up", the demo line. | built |
| 5 | The card: tiles and title from HA, Retry, the build check, the demo line. | built |
| 6 | All of steps 2 to 5 in the simulator, against the test HA. | planned |
| 7 | The integration on a real HA, a menu in the integration, the token of the user "Watch" in the Zepp app, then the app on the watch. | built |
| 8 | The other 12 watches: their `deviceSource` values and API_LEVEL 3.0 in `app.json`, their model names on the Watches tab, and the docs that name them as not tested. Tested on the T-Rex 3 Pro 48mm; the other models are confirmed by user reports. | planned |

## Not in scope

- Watch sensor data to HA (heart rate, steps). Other apps do this.
- The full entity list, media control, cameras, energy, notifications.
- An editor for the menu on the watch or on the phone. The HA page is the only editor.
- A second card, a card tile that sends a call with one tap, a hold action on a row, voice input, watches with a square screen or a round screen that is not 480 x 480.

## Open questions

1. **Away from home.** An HA address that resolves only on the home LAN works only there. Is the app for home use only, or do we add a public name (Cloudflare Tunnel) or a phone VPN? Test: a Side Service fetch to the HA address on mobile data, and on the home Wi-Fi. Expected: it works only on the home Wi-Fi.
2. **Shortcut button.** Does the watch list a third-party app in Shortcut Buttons? Test: on the watch, open Settings > Preferences > Shortcut Buttons, and look for HA Menu in the list.
