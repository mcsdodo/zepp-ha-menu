# HA Menu -- specification

Status: each feature has one status. `planned`: approved, no code yet. `built`: in the code, the tests pass, on the watch, but the operator did not check it yet. `verified`: the operator saw it work on the watch. This file and [screens.json](./screens.json) are the source of truth. [tools/spec_page.py](../tools/spec_page.py) makes the artifact page from them. Do not edit the page by hand.

HA Menu is a Zepp OS mini app for the Amazfit T-Rex 3 Pro (48mm). It shows the Home Assistant (HA) menu of the Garmin watch, and it sends the same HA actions. Both watches read one menu file: `homeassistant/www/garmin/menu.json` in `HOME_CONFIG_REPO` ([menu.json](../../../HOME_CONFIG_REPO/homeassistant/www/garmin/menu.json)).

<!-- hero -->

## Goal

- One menu for two watches. A change to `menu.json` changes the Garmin watch and the Amazfit watch.
- Each action is fast: open the app, tap once (or twice for a door), see the result. From the shortcut card: one tap more, 2 taps (3 for a door).
- The state is always visible with its age. The app never shows an old state as if it is new.
- The look follows the watch face: black background, the accent color of the face (orange by default) for "on" and for focus.

Basics:

- **App name:** "HA Menu".
- **App ID:** `1139344`, registered by the operator on the Zepp Open Platform.
- **Watch text language:** Slovak, as in `menu.json`.
- **App icon:** the Home Assistant logo (the `home-assistant` glyph of Material Design Icons), white on a circle of `#18bcf2`, the Home Assistant blue, as AmazHA has it. [tools/make_app_icon.py](../tools/make_app_icon.py) makes it.

Platform facts: [platform.md](../platform.md).

## Use cases

Each feature that the operator sees has one row here.

| Id | The operator wants to | Menu item, HA call | Described in | Status |
|---|---|---|---|---|
| UC1 | See if the garage door is open, closed or stopped | Garáž (`template`), `POST /api/template` | "Menu file", screen "Home" | built |
| UC2 | Stop the garage door while it moves | Garáž, tap: `cover.stop_cover` | "Menu file", screen "Result" | built |
| UC3 | See if the car is locked, and lock or unlock it | Auto (`template`): `script.car_lock_toggle` with `lock_entity_id` | "Menu file", screen "Result" | built |
| UC4 | Open the front door, with a confirm step, and see if the door is open or closed | Front door (`template` of the entrance magnet `binary_sensor.front_door_contact`, `confirm`): `script.open_front_door` with `door_id: 1` | "Menu file", screen "Confirm" | built |
| UC5 | Turn off the TV | TV (`tap`): `script.tv_mode` with `mode: Off` | "Menu file", screen "Result" | built |
| UC6 | See and switch the 5 lights in the kids' room | Kids room (`group` of `toggle`): `light.toggle` | "Menu file", screen "Group" | built |
| UC7 | Change the menu for both watches | edit `menu.json`, deploy with `scripts/ha-static.py`: `GET /local/garmin/menu.json` | "Menu file", "Messages" (menu revision) | built |
| UC8 | Use the app when the phone has no connection to HA: the cached states with their age, and a red strip with the reason | all: no call | "States and errors", screen "Offline" | built |
| UC9 | See if the PC runs, and put it to sleep, with a confirm step | PC (`template`, `confirm`): `button.press` on `button.pc_sleep` | "Menu file", screen "Confirm" | built |
| UC10 | See the result of a tap in its row: "hotovo", or the error | all | "States and errors", screens "Result", "Error in a row" | built |
| UC11 | Know each row by its icon | all | "Row icons", screen "Row icons" | verified |
| UC12 | Act on an item from the card list of the watch | the first 3 items | "Shortcut card", screens "Shortcut card", "Card action, confirm", "Card action, result" | verified |
| UC13 | See on the card that its states are old, or that it has no data | the first 3 items | "Shortcut card", screens "Shortcut card, old states", "Shortcut card, no data" | built |
| UC14 | Use the keys: UP and DOWN move a focus ring, SELECT acts, SELECT held refreshes | all | "Keys and gestures" | built |
| UC15 | Start the app the first time, with no cache | `MENU` | "States and errors", screen "First start" | built |
| UC16 | Set the HA address, the token and the menu address on the phone, and test them | `MENU`, `POST /api/template` | "Settings (phone)", screen "Settings (phone)" | built |

**To check on the watch.** Each `built` row is a check for the operator. These checks have a fixed step:

- UC14: UP, DOWN, SELECT and SELECT held, on the home screen and the group screen.
- "Keys and gestures", the shortcut button: is HA Menu in Settings > Preferences > Shortcut Buttons? (open question 2)
- UC1, UC3, UC4, UC9: the state lines show no emoji and no empty box: the Side Service removes each emoji ("Menu file").
- UC2 to UC6, UC9: the time from a tap to "hotovo" in the row. On the card, the same check for the first 3 items.

## Menu file

The app reads the GarminHomeAssistant format, the same file that the Garmin watch reads. It does not add fields to the file. Supported item types: the 4 types that `menu.json` uses.

| Type | Row shows | Tap |
|---|---|---|
| `template` | `name`, and `content` rendered by HA as the state line | `tap_action` if it is present, else nothing |
| `tap` | `name`, and the hint "ťukni" ("ťukni 2x" if `confirm` is set) | `tap_action` |
| `toggle` | `name`, the state of `entity`, a toggle pill | `<domain>.toggle` on `entity` |
| `group` | `name`, "N z M zapnuté" for its toggles, and `>` | opens the group screen with `title` and `items` |

- An item of an other type shows as a grey row with "nepodporované". The app does not stop.
- `tap_action.confirm` turns on the second-tap confirm (screen "Confirm"). Its text is the question. The confirm stays in the row, under the finger: no dialog. The second tap counts only 0.6 s or more after the first. Why: a fast double tap must not open the door. From the shortcut card, each item needs one tap more: 2 taps, 3 with a confirm ("Shortcut card").
- The `content` templates contain emoji (🔒 🔓 ⏸️ 💤 🖥️). The watch font may not draw them. The Side Service removes each emoji from the text and maps it to an icon and a color: 🔒 to a green lock, 🔓 to a red open lock, ⏸️ to a grey pause. Other emoji are removed.
- A `template` row with `confirm` shows its state, not the hint "ťukni 2x". It still needs 2 taps.

### Row icons

Each row has an icon from Material Design Icons (MDI), the icon set of HA. The watch draws it as a glyph of an icon font, in the color of the row state. `menu.json` has no icon field, and the app does not add one. The Side Service chooses the icon of a row. The first source that gives an icon wins:

1. **HA.** The `icon` attribute of the `entity` of the item, for example `mdi:garage`. The operator sets it in HA (entity settings, Icon). An icon that is not in the font of the app counts as no icon. The template that reads the states also reads this attribute, so a changed icon shows at the next refresh.
2. **Rules.** The rules of the app, from the entity and the service of the item:

| Rule | MDI icon |
|---|---|
| entity or service domain `cover` | `garage` |
| entity domain `lock` | `car` |
| entity `camera`, service domain `dahua`, or the word `door` | `door` |
| entity or service domain `media_player`, or the word `tv` | `television` |
| the word `pc` | `desktop-tower` |
| entity or service domain `light` or `switch` | `lightbulb` |
| `group` | the icon of its first child that is not `circle-small` |
| all others | `circle-small` |

- **The font.** MDI 7.4.47 (Apache-2.0), only the icons with the MDI tag "Home Automation" (659 icons), and `car` and `circle-small`: 661 icons, 97 KiB. [tools/make_icon_font.py](../tools/make_icon_font.py) makes it from the MDI packages, with `--pua`. An icon outside the font needs a new build.
- **Code points U+E000 and up, not the MDI code points.** MDI puts its icons at U+F0001 and up. Why: on the watch, the system emoji font has its own glyphs there, and it wins over the font of the app. At the MDI code points the garage showed as a handshake emoji and the car as a wine glass (seen on the watch). So the font tool moves the glyphs to U+E000 and up, with a format 4 table. The watch draws them right (seen on the watch).
- **The look.** A 60 px grey circle with a 34 px MDI glyph. Colors: grey, green (ok), red (bad), the accent (on), black on a confirm row.
- The small lead icons (lock, open lock, pause), the toggle pills, `>`, the check, the x and the back button are images of the app, not MDI glyphs.

## Screens

The watch screen is round, 480 x 480 px. The pictures use the real items of `menu.json` and sample states. Watch text is Slovak, as in `menu.json`.

- **Row size.** A row is 94 px high and 400 px wide, and a new row starts each 106 px. About 3 rows show at a time. Rows, icons, texts, pills, checks and the countdown ring are 1.2 times the size of the first design. The row is 400 px wide, not 1.2 times: the round screen has no room for a wider row.

<!-- screens -->

## Shortcut card

A card of the app in the card list of the watch (Zepp OS `AppWidget`). It is a fast way into one item, with the last known state. The card of HA Menu shows on the T-Rex 3 Pro, and its taps work (seen on the watch).

- **Content.** 4 tiles: the first 3 items of `menu.json`, in file order, and a 4th tile "Ďalšie" (more), with "HA Menu" in its top line, that opens the home screen of the app. To change the 3 item tiles, change the order in `menu.json`. This also changes the Garmin menu. An item with no state shows only its icon and its name. A group shows "2 z 5".
- **Data.** The card draws only from the `localStorage` cache of the app. The card itself sends no message to the phone: the action screen sends the call ("Tap"). The Zepp docs say that cards "cannot display some real-time data through Bluetooth connection". AmazHA says that its card switches a light "without opening the app". Not verified on this watch.
- **Age.** The age of the states is always in the title line. At 10 min or more, the states are grey.
- **Tap.** A tap on a tile does the action of the item. The card cannot use Bluetooth, so the tap opens the action screen of the app (screens "Card action, confirm" and "Card action, result"). The action screen sends `CALL` with the `path` and the `rev` of the cache, shows the result, and goes back to the card. ZeppOS-zhue does its card tap the same way (a "quick-toggle" page).
  - **Taps.** From the card, an item needs one tap more than in the app: 2 taps with no confirm (Garáž, Auto, TV, a toggle), 3 taps with a confirm (Front door, PC). So a single tap on a tile never sends a call. In the app: 1 tap, 2 with a confirm.
  - **How.** The tile tap is tap 1. The action screen opens in the confirm state, "Ťukni ešte 1x" (no confirm) or "Ťukni ešte 2x" (confirm), with the `confirm` text or the item name, and a ring that counts down 3 s. Each tap on the screen (or SELECT) counts down by one and starts the 3 s again. The last tap sends the call. Each tap counts only 0.6 s or more after the tap before. At the end of the 3 s, the screen goes back to the card with no call.
  - **No `tap_action`** (a `template` item without it): the tap opens the app on the item.
  - **Group:** the tap opens the group screen. **Tile "Ďalšie" and title:** one tap opens the home screen. It sends no call, so it needs no second tap.
  - **Result.** "posielam..." with a spinner, then a check and "hotovo" with the new state for 1.5 s, then back to the card. An error shows a red x and the text of "States and errors" for 3 s, then back to the card. BACK goes back at once. The answer goes into the cache, so the tile shows the new state.
- **Size.** The docs allow a height of 20% to 60% of the screen (96 to 288 px). The card uses 264 px.

## Keys and gestures

| Input | Effect |
|---|---|
| Tap a row | the action of the row (see "Menu file") |
| Swipe up or down | scroll the list |
| UP or DOWN key | move a focus ring to the previous or next row, and scroll the list so that the row is visible. The first press puts the ring on the first row. Held: the ring moves fast. With touch only, no ring shows, except after a tap on the shortcut card. |
| Swipe right, BACK key | go back one screen; on the home screen, close the app |
| SELECT key | act on the row with the focus ring, the same as a tap on it. A `confirm` row needs 2 presses, 0.6 s or more apart, as for 2 taps. With no ring: nothing. |
| SELECT key, held | refresh the states now |
| Shortcut button (watch setting) | opens the app; set it in Settings > Preferences > Shortcut Buttons (to test: a third-party app may not be in the list) |

Why a focus ring, and SELECT held for the refresh: this is the Zepp OS practice, in the design guide and in the open-source apps ZeppOS-zhue and ZeppOS-HTTP-Buttons.

## Architecture

<!-- arch -->

- **Device App** (watch): the pages and the cache. It never talks to HA. It keeps the last menu and states in `localStorage`, so the home screen draws at once.
- **Side Service** (Zepp App on the phone): all HTTP calls, with `Authorization: Bearer <token>`. It sends the watch only what the screens show.
- **Settings App** (Zepp App on the phone): the HA address, the token and the menu address, in `settingsStorage`.
- Messages go over Bluetooth with the Zepp OS messaging API. Use `@zeppos/zml` (API_LEVEL 3.0 or higher). Target API_LEVEL 4.2.

### Messages

| Watch asks | Side Service does | Answer |
|---|---|---|
| `MENU` | `GET <menu address>`, then one `POST /api/template` for all states (below) | items with `name`, `type`, `state`, `icon` (the MDI name), `glyph` (its code point in the font), `color`, `path` |
| `CALL {path, rev, on}` | checks that `rev` is the revision of its own copy of the menu (else the error "Menu sa zmenilo" and no call), finds the item by `path`, `POST /api/services/<domain>/<service>` with `data`, then reads the state again. `on` (a toggle only) is the state that the watch shows. The Side Service reads the state of a toggle again every 0.5 s until it is not `on`, for at most 3 s. Why: HA answers the POST before a light reports its new state. With one read only, the light went on, but the row showed "nezmenené" (seen on the watch). | `{ok, item}` or `{error}` |
| `STATES {rev}` | one `POST /api/template` | states, and `icon` and `glyph` of each item whose entity has an `icon` attribute in the font |

- **One request for all states.** The Side Service builds one template that renders a JSON object: the `content` of each `template` item and the state of each `toggle` entity, keyed by item `path`. One HTTP call per refresh, not one per row. One call returns all values of `menu.json`, for example `{"0": "🔒 zatvorená", "1": "🔒 zamknuté", "4/0": "off", ...}` (seen with the live HA). The template uses `{% set v %}<content>{% endset %}` for each item and collects the values in a `namespace` dict, then `tojson`. For each item with an `entity`, it also collects `state_attr(<entity>, 'icon')` under the key `<path>#icon` ("Row icons"). If the template fails, the rows get the icons of the rules.
- **The watch sends no service names.** It sends only the `path` of the item (for example `4/2`). The Side Service takes the service and the data from `menu.json`. So a broken or old watch cache cannot call a wrong service.
- **Menu revision.** The `MENU` answer has `rev`, a hash of `menu.json`. The watch sends it back with `CALL` and `STATES`. If `menu.json` changed and the items moved, the same `path` can name another item: the Side Service then refuses the call, the row shows "Menu sa zmenilo", and the watch gets the new menu.
- The token must belong to an HA administrator, because `/api/template` needs it.

## Settings (phone)

| Field | Default | Note |
|---|---|---|
| HA address | `https://homeassistant.example.com` | Only on the home LAN: public DNS has no record for this name. |
| Second HA address | empty | Optional, for use away from home. Tried when the first address fails. |
| Token | empty | A long-lived access token of an HA administrator. |
| Menu address | `/local/garmin/menu.json` | Relative to the HA address. |
| Test | button | Shows "OK, N položiek" or the error. |

## States and errors

| Case | The watch shows |
|---|---|
| First start, no cache | "Načítavam..." with a spinner. After 10 s with no answer: the reason. |
| Cache present | the cached screen at once, with its age under the title ("pred 12 min"). The age goes away after the refresh. |
| No Bluetooth to the phone | a red strip "Telefón nedostupný". The rows stay visible, dimmed. A tap makes the strip blink. No call is sent. |
| Phone has no route to HA | a red strip "HA nedostupný". |
| HTTP 401 | a red strip "Zlý token", as for "HA nedostupný": every call fails, so it is not a row error. |
| Other HTTP error | the row shows "Chyba: HTTP <code>". |
| Call sent, no answer in 8 s | the row shows "Bez odpovede". HA can still do the call after this, so the row sends nothing for 10 s: a tap does nothing. The watch reads the states again at once. After the 10 s a tap works again. The text stays until the next refresh or tap. Why the 10 s: a second call can cancel the first on a toggle. |

The app does not vibrate: no buzz for a tap, a result or an error. The row shows each result.

## Not in scope

- Watch sensor data to HA (heart rate, steps). Other apps do this.
- Areas, rooms, the full entity list, media, cameras, energy.
- An editor for the menu on the watch or on the phone. `menu.json` is the only editor.

## Open questions

1. **Away from home.** `homeassistant.example.com` resolves only on the LAN. Is the app for home use only, or do we add a public name (Cloudflare Tunnel) or a phone VPN? How does the Garmin watch reach HA away from home now? Test: a Side Service fetch to the HA address on mobile data, and on the home Wi-Fi. Expected: it works only on the home Wi-Fi.
2. **Shortcut button.** Does the watch list a third-party app in Shortcut Buttons? Test: on the watch, open Settings > Preferences > Shortcut Buttons, and look for HA Menu in the list.
3. **Garage tap.** `menu.json` has only `cover.stop_cover`. Is a cover screen (up, stop, down) wanted, or is stop enough? The cover screen idea is in [IDEA_POOL.md](../IDEA_POOL.md), "Cover screen for the garage".
