# HA Menu -- specification

Status: draft, 2026-12-02. M1 to M3 run in the Zepp OS Simulator, with a fake HA (`tests/sim_mock.mjs`). The app is on the watch (installed through the bridge, 2026-12-02); the tests of M5 are open. Each use case, screen and milestone has a status: planned, later, built, verified (checked on the watch). This file and [screens.json](./screens.json) are the source of truth. [tools/spec_page.py](../tools/spec_page.py) makes the artifact page from them. Do not edit the page by hand.

HA Menu is a Zepp OS mini app for the Amazfit T-Rex 3 Pro (48mm). It shows a menu of Home Assistant (HA) items and sends their HA actions. The menu is one file, `homeassistant/www/ha-menu/menu.json` in `HOME_CONFIG_REPO`, in the format of this app ("Menu file").

<!-- hero -->

## Goal

- One small menu file that is easy to edit. A change to `menu.json` changes the watch, with no new build.
- Each action is fast: open the app, tap once (or twice for a door), see the result.
- The state is always visible with its age. The app never shows an old state as if it is new.
- The look follows the watch face: black background, the accent color of the face (orange by default) for "on" and for focus.

Research and the reasons for this design: [research.md](../research.md).

## Use cases

| Id | The operator wants to | Menu item | HA call | Status |
|---|---|---|---|---|
| UC1 | See if the garage door is open, closed or stopped | Garáž (`states`) | `POST /api/template` | built |
| UC2 | Stop the garage door while it moves | Garáž, tap | `cover.stop_cover` | planned |
| UC3 | See if the car is locked, and lock or unlock it | Auto (`states`) | `script.car_lock_toggle` with `lock_entity_id` | built |
| UC4 | Open the front door, with a confirm step, and see if the door is open or closed | Front door (`states` of the entrance magnet `binary_sensor.front_door_contact`, `confirm`) | `script.open_front_door` with `door_id: 1` | built |
| UC5 | Turn off the TV | TV | `script.tv_mode` with `mode: Off` | planned |
| UC6 | See and switch the 5 lights in the kids' room | Kids room (`items` with `toggle`) | `light.toggle` | built |
| UC7 | Change the menu | edit `menu.json`, deploy with `scripts/ha-static.py` | `GET /local/ha-menu/menu.json` | planned |
| UC8 | Use the app when the phone has no connection to HA | all | none: the cached state with its age, and the reason | planned |
| UC9 | See if the PC runs, and put it to sleep, with a confirm step | PC (`states`, `confirm`) | `button.press` on `button.pc_sleep` | planned |

## Menu file

The file has the format of this app. It is not the GarminHomeAssistant format. The Garmin watch keeps its own file, `www/garmin/menu.json`, and this app does not read it.

```json
{
  "title": "Home",
  "items": [
    {
      "name": "Garáž",
      "icon": "garage",
      "entity": "cover.garage_door",
      "states": {
        "open": { "text": "otvorená", "color": "bad", "mark": "lock-open" },
        "closed": { "text": "zatvorená", "color": "ok", "mark": "lock" },
        "*": { "mark": "pause" }
      },
      "action": "cover.stop_cover"
    },
    {
      "name": "Auto",
      "icon": "car",
      "entity": "lock.car_lock",
      "states": {
        "locked": { "text": "zamknuté", "color": "ok", "mark": "lock" },
        "*": { "text": "odomknuté", "color": "bad", "mark": "lock-open" }
      },
      "action": "script.car_lock_toggle",
      "data": { "lock_entity_id": "lock.car_lock" }
    },
    {
      "name": "Front door",
      "icon": "door",
      "entity": "binary_sensor.front_door_contact",
      "states": { "on": { "text": "otvorené" }, "off": { "text": "zatvorené" } },
      "action": "script.open_front_door",
      "data": { "door_id": 1 },
      "confirm": true
    },
    {
      "name": "TV",
      "icon": "television",
      "action": "script.tv_mode",
      "data": { "mode": "Off" }
    },
    {
      "name": "PC",
      "icon": "desktop-tower",
      "entity": "button.pc_sleep",
      "states": { "unavailable": { "text": "spí" }, "*": { "text": "beží" } },
      "action": "button.press",
      "confirm": true
    },
    {
      "name": "Kids room",
      "icon": "lightbulb",
      "items": [
        { "name": "fairy lights", "entity": "light.plug_3", "action": "toggle" },
        { "name": "left door", "entity": "light.kids_room_door_left", "action": "toggle" },
        { "name": "left wall", "entity": "light.kids_room_wall_left", "action": "toggle" },
        { "name": "right door", "entity": "light.kids_room_door_right", "action": "toggle" },
        { "name": "right wall", "entity": "light.kids_room_wall_right", "action": "toggle" }
      ]
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `name` | The text of the row. The only field that each item must have. |
| `icon` | An MDI name ("Row icons"). Optional. |
| `entity` | The entity whose state the row shows. Optional. |
| `states` | For each HA state: `text`, `color` (`ok`, `bad`, `on`, `muted`) and `mark` (the small icon `lock`, `lock-open`, `pause`). All three are optional. `*` is for all other states. With no `text`, the row shows the HA state. |
| `action` | `toggle` (the row gets a toggle pill), or an HA action such as `cover.stop_cover`. With no `action`, a tap does nothing. |
| `data` | The data of the action. With no `data`, the app sends `entity_id` with the `entity` of the item. |
| `confirm` | `true`: the item needs a second tap. It works for each `action`, also for `toggle`. Any value other than `false` counts as `true`. |
| `items` | The item is a group. The row shows "N z M zapnuté" for its toggles and `>`, and a tap opens the group screen. |

- There is no `type` field. The other fields say what the row is.
- A row with an `action` and no `entity` shows the hint "ťukni", or "ťukni 2x" with `confirm`.
- An item with no `name` or with an `action` that is not valid shows as a grey row with "nepodporované". The app does not stop.
- The second tap of a `confirm` row counts only 0.6 s or more after the first, so a fast double tap cannot open the door (decided 2026-12-02, see "Decisions").
- The file has no templates and no emoji.

### Row icons

Each row has an icon from Material Design Icons (MDI), the icon set of HA. The watch draws it as a glyph of an icon font, in the color of the row state. The first source that gives an icon wins:

1. The `icon` field of the item in `menu.json`, for example `garage`.
2. The `icon` attribute of the `entity` in HA, for example `mdi:light-recessed`.
3. `lightbulb` for a `toggle`, `circle-small` for all others.

An icon that is not in the font of the app counts as no icon. The app does not guess an icon from the words in an entity name.

- **The font.** MDI 7.4.47 (Apache-2.0), only the icons with the MDI tag "Home Automation" (659 icons), and `car` and `circle-small`: 661 icons, 97 KiB. [tools/make_icon_font.py](../tools/make_icon_font.py) makes it from the MDI packages, with `--pua`. An icon outside the font needs a new build.
- **Code points U+E000 and up, not the MDI code points.** MDI puts its icons at U+F0001 and up. On the watch, the system emoji font has its own glyphs there, and it wins over the font of the app: the first install showed a handshake emoji for the garage and a wine glass for the car (found on the watch 2026-12-02). So the font tool moves the glyphs to U+E000 and up, with a format 4 table. The watch draws them right (checked on the watch 2026-12-02).
- **The look.** The same 60 px grey circle as now, with a 34 px MDI glyph. Colors as now: grey, green (ok), red (bad), the accent (on), black on a confirm row. The 5 icons of today (garage, car, door, TV, bulb) change to their MDI shapes.
- The small lead icons (lock, open lock, pause), the toggle pills, `>`, the check, the x and the back button stay as they are.

## Screens

The watch screen is round, 480 x 480 px. The pictures use the real items of `menu.json` and sample states. Watch text is Slovak, as in `menu.json`.

<!-- screens -->

## Shortcut card

A card of the app in the card list of the watch (Zepp OS `AppWidget`). It is a fast way into one item, with the last known state.

- **Content.** The first 4 items of `menu.json`, in file order. To change the tiles, change the order in `menu.json`. An item with no state shows only its icon and its name. A group shows "2 z 5".
- **Data.** The card reads only the `localStorage` cache of the app. It sends no message to the phone. The Zepp docs say that cards "cannot display some real-time data through Bluetooth connection". AmazHA says that its card switches a light "without opening the app". Not verified on this watch.
- **Age.** The age of the states is always in the title line. At 10 min or more, the states are grey.
- **Tap.** A tile opens the app with the list at that item and the focus ring on it. The app then reads the new states. SELECT or a tap on the row sends the call, with the confirm step if the item has one.
- **Size.** The docs allow a height of 20% to 60% of the screen (96 to 288 px). The card uses 264 px.
- **First step of the build.** A test card on the watch, because it is not known if this watch shows third-party cards (open question 3). The test also checks the cache, the icon font and a tap on one tile.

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

## Architecture

<!-- arch -->

- **Device App** (watch): the pages and the cache. It never talks to HA. It keeps the last menu and states in `localStorage`, so the home screen draws at once.
- **Side Service** (Zepp App on the phone): all HTTP calls, with `Authorization: Bearer <token>`. It sends the watch only what the screens show.
- **Settings App** (Zepp App on the phone): the HA address, the token and the menu address, in `settingsStorage`.
- Messages go over Bluetooth with the Zepp OS messaging API. Use `@zeppos/zml` (API_LEVEL 3.0 or higher). Target API_LEVEL 4.2.

### Messages

| Watch asks | Side Service does | Answer |
|---|---|---|
| `MENU` | `GET <menu address>`, then one `POST /api/template` for all states (below) | items with `name`, the kind of the row, `state`, `icon` (the MDI name), `glyph` (its code point in the font), `color`, `path` |
| `CALL {path, rev, on}` | checks that `rev` is the revision of its own copy of the menu (else the error "Menu sa zmenilo" and no call), finds the item by `path`, `POST /api/services/<domain>/<service>` with `data`, then reads the state again. `on` (a toggle only) is the state that the watch shows. HA answers the POST before a light reports its new state, so the Side Service reads the state of a toggle again every 0.5 s until it is not `on`, for at most 3 s (found on the watch 2026-12-02: the light went on, but the row showed "nezmenené") | `{ok, item}` or `{error}` |
| `STATES {rev}` | one `POST /api/template` | states, and `icon` and `glyph` of each item that has no `icon` in `menu.json` and whose entity has an `icon` attribute in the font |

- **One request for all states.** The Side Service builds one template that renders a JSON object: the state and the `icon` attribute of each `entity`, keyed by item `path`. One HTTP call per refresh, not one per row. The Side Service then finds the text, the color and the mark in `states`.
- **The watch sends no service names.** It sends only the `path` of the item (for example `4/2`). The Side Service takes the service and the data from `menu.json`. So a broken or old watch cache cannot call a wrong service.
- **Menu revision.** The `MENU` answer has `rev`, a hash of `menu.json`. The watch sends it back with `CALL` and `STATES`. If `menu.json` changed and the items moved, the same `path` can name another item: the Side Service then refuses the call, the row shows "Menu sa zmenilo", and the watch gets the new menu.
- The token must belong to an HA administrator, because `/api/template` needs it.

## Settings (phone)

| Field | Default | Note |
|---|---|---|
| HA address | `https://homeassistant.example.com` | Only on the home LAN now: public DNS has no record for this name (checked 2026-12-02). |
| Second HA address | empty | Optional, for use away from home. Tried when the first address fails. |
| Token | empty | A long-lived access token of an HA administrator. |
| Menu address | `/local/ha-menu/menu.json` | Relative to the HA address. |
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
| Call sent, no answer in 8 s | the row shows "Bez odpovede". HA can still do the call after this, so the row sends nothing for 10 s: a tap does nothing. The watch reads the states again at once. After the 10 s a tap works again. The text stays until the next refresh or tap. (Decided 2026-12-02: a second call can cancel the first on a toggle. Changed 2026-12-02 from "until a new state comes": TV and the door have no state, and in the simulator the state read came 0.2 s later, while the first call still ran.) |

The app does not vibrate: no buzz for a tap, a result or an error (decided by the operator 2026-12-02, at the first test on the watch). The row shows each result.

## Not in scope

- Watch sensor data to HA (heart rate, steps). Other apps do this.
- Areas, rooms, the full entity list, media, cameras, energy.
- An editor for the menu on the watch or on the phone. `menu.json` is the only editor.

## Milestones

| Milestone | Content | Status |
|---|---|---|
| M1 Skeleton | App in the simulator. Settings App with address and token. Side Service gets `menu.json` and shows the names. | built |
| M2 States | The one-request template. Emoji to icons. The group screen. | built |
| M3 Actions | `CALL` by `path`, second-tap confirm, row results. | built |
| M4 Cache and errors | `localStorage` cache with its age, the strips, the timeouts. | planned |
| M5 On the watch | Install through the bridge. Test the shortcut button, the keys (UP, DOWN, SELECT, SELECT held), the emoji in the font, and the time from tap to result. | planned |
| Icons | Row icons from MDI: the icon font, the `icon` attribute of HA, the rules ("Row icons"). | verified |
| Menu format | The format of "Menu file", in its own file. First the new file in HA, then the app. If the phone has a saved menu address, change it to the new one. | planned |
| Card | The shortcut card ("Shortcut card"). First a test card on the watch. | planned |
| Later, if wanted | A cover screen for the garage (up, stop, down). A tap area on the face that opens the app. | later |

## Open questions

1. **Away from home.** `homeassistant.example.com` resolves only on the LAN. Is the app for home use only, or do we add a public name (Cloudflare Tunnel) or a phone VPN? How does the Garmin watch reach HA away from home now?
2. **Shortcut button.** Does the watch list a third-party app in Shortcut Buttons? Test on the watch.
3. **Shortcut card.** The T-Rex 3 Pro row in the Zepp device list says SecondaryWidget "NO". Does a shortcut card (`AppWidget`) of a third-party app show on this watch? AmazHA says its card works "on the watch's shortcut cards", but it does not name the T-Rex. The docs have no list of watches for shortcut cards. Test on the watch before the build of the card.
4. **Garage tap.** `menu.json` has only `cover.stop_cover`. Is a cover screen (up, stop, down) wanted, or is stop enough?

## Decisions

The operator decided these on 2026-12-02:

| Decision | Value |
|---|---|
| App name | "HA Menu" |
| Watch text language | Slovak, as in `menu.json` |
| Keys | UP and DOWN move a focus ring, SELECT acts on the focused row, SELECT held refreshes the states (changed 2026-12-02 from "SELECT = refresh", to follow the Zepp OS practice: the design guide and the open-source apps ZeppOS-zhue and ZeppOS-HTTP-Buttons) |
| Confirm | in the row (screen "Confirm"), no dialog |
| Gap between the two door taps | 0.6 s or more |
| App ID | `1139344`, registered by the operator on the Zepp Open Platform |
| Row size | 1.2 times the first design: row height 94 px (was 78), a new row each 106 px, icons, texts, pills, checks and the countdown ring all 1.2 times. The row is 400 px wide (was 376): the round screen has no room for 1.2 times. About 3 rows show at a time (decided by the operator 2026-12-02, at the first test on the watch) |
| App icon | the Home Assistant logo (the `home-assistant` glyph of Material Design Icons), white on a circle of `#18bcf2`, the Home Assistant blue, as AmazHA has it. [tools/make_app_icon.py](../tools/make_app_icon.py) makes it (decided by the operator 2026-12-02, at the first test on the watch) |
| Code location | `ha-app/app/`, a Zeus project |
