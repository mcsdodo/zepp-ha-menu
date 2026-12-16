# Pictures of the user manual

The pictures show the sample home of the demo (Garage, Front door, Goodnight, Outside, Lamp, Fan speed, Disarm alarm, Kitchen, Music). They show no real home, no address and no token.

## Panel pictures

[dev/docs/panel_shots.py](../../dev/docs/panel_shots.py) makes them on the local test HA of the development harness, with the sample menu [dev/docs/menu_docs.json](../../dev/docs/menu_docs.json). The size is 1 browser pixel for 1 picture pixel, in a window 1440 px wide. The token in `panel-token-dialog.png` is masked. Look at each picture before a commit.

| File | What it shows |
|---|---|
| `ha-add-integration.png` | The HA dialog "HA Menu" of Add integration. |
| `panel-menu-tab.png` | The Menu tab: the item list, the editor of Front door, the watch preview. |
| `panel-item-action.png` to `panel-item-app.png` | The editor of each of the 8 item types. |
| `panel-state-table.png` | The block "State line", "From the state": the table of the states. |
| `panel-template.png` | The block "State line", "Template", with the live result. |
| `panel-safety-when.png` | The block "Safety", "Confirm only when...". |
| `panel-safety-pin.png` | The block "Safety" with "PIN": the code goes to the action. |
| `panel-more.png` | The block "More". |
| `panel-chips.png` | The home screen title and the chips. |
| `panel-test-dialog.png` | The dialog "Test now..." after a test. |
| `panel-area-dialog.png` | The dialog "Add from an area". |
| `panel-import-dialog.png` | The dialog of an import, with the changes. |
| `panel-conflict.png` | The banner after a save in another window. |
| `panel-card-tab.png` | The Shortcut card tab. |
| `panel-watches-tab.png` | The Watches tab with one watch. |
| `panel-settings-tab.png` | The Settings tab. |
| `panel-token-dialog.png` | The dialog "Make a watch token", token masked. |
| `panel-narrow.png` | The panel at the width of a phone. |
| `parts.svg` | The parts of HA Menu. Drawn by hand. |

## Watch pictures

These pictures come from the real watch in demo mode, with the watch language English. Each picture is a 480 x 480 PNG of the watch screen. The file name is `watch-<screen id>.png`, with the screen id of [watch-app/spec/screens.json](../../watch-app/spec/screens.json). Each screen shows the demo line "Demo: nothing is sent".

| File | Screen | How |
|---|---|---|
| `watch-demo.png` | Home in demo mode: "Demo home", the demo line, 2 chips, Garage "closed", Front door "locked", Goodnight | Tap "Try the demo". |
| `watch-group.png` | Kitchen: Ceiling, Coffee maker, Close the window | Tap Kitchen. |
| `watch-cover.png` | Garage: "closed", Open, Stop, Close | Tap Garage. |
| `watch-select.png` | Fan speed with the check on the current option | Tap Fan speed. |
| `watch-level.png` | Lamp with the value and the bar | Tap Lamp. |
| `watch-history.png` | Outside: the value, 24 bars, min and max | Tap Outside. |
| `watch-card-demo.png` | The shortcut card with "Demo" | Demo mode on. Open the card list. |
| `watch-card-confirm.png` | The action screen of the tile Front door: "Tap 2x more", "Unlock?" | Tap the tile Front door while it is locked. |

`watch-demo.png` stands in for `watch-home.png` until a picture without the demo line is taken.

## Other pictures

| File | What it shows | How it is made |
|---|---|---|
| `hero.png` | The Menu tab of the panel and the watch with the group Kitchen, side by side (README front page) | [dev/docs/make_hero.py](../../dev/docs/make_hero.py), from `panel-menu-tab.png` and `watch-group.png` |

## Watch and phone pictures to take

These pictures need a person at the Zepp OS Simulator or at the watch, with the watch language English. The manual does not show them yet. Use the fake HA [sim_mock.mjs](../../watch-app/tests/sim_mock.mjs) (the same sample home), or the demo mode. Never use a real HA. Each picture is a 480 x 480 PNG of the watch screen. The file name is `watch-<screen id>.png`, with the screen id of [watch-app/spec/screens.json](../../watch-app/spec/screens.json).

| File | Screen | How |
|---|---|---|
| `watch-home.png` | Home: 2 chips, Garage "closed", Front door "locked", Goodnight, with no demo line | Open the app with the fake HA. Until then, `watch-demo.png` stands in for it. |
| `watch-home-focus.png` | Home with the focus ring on row 2 | Press DOWN 2 times. |
| `watch-confirm.png` | Front door in the confirm state, "Unlock?" | Tap Front door while it is locked. |
| `watch-confirm-goodnight.png` | Goodnight in the confirm state, "Goodnight?" | Tap Goodnight. |
| `watch-done.png` | A row with "done" | Tap Coffee maker in Kitchen, or confirm Goodnight. |
| `watch-rows-new.png` | The rows Outside (info) and Music (app) | Scroll down on Home. |
| `watch-pin.png` | The PIN pad of Disarm alarm | Tap Disarm alarm. |
| `watch-pin-wrong.png` | "Wrong PIN, 4 left" | Enter a wrong PIN once. The demo PIN is 1234. |
| `watch-loading.png` | "Loading..." with the spinner | Reset cache on the phone, then open the app. The screen shows only until the first answer: start `sim_mock.mjs` after the app. |
| `watch-offline.png` | The strip "HA unreachable", the rows with their age | Stop `sim_mock.mjs`, then hold SELECT. |
| `watch-error.png` | A row with "Action failed" | Needs an HTTP 502 answer to a call. `sim_mock.mjs` has no switch for it yet. |
| `watch-setup.png` | "Not set up" and "Try the demo" | No HA address and no cache. |
| `watch-setup-error.png` | The strip "Check the token" | A wrong token in the Settings App. |
| `watch-card.png` | The shortcut card: Garage, Front door, Goodnight, More | Open the card list. |
| `watch-card-title.png` | The card title from HA ("Alarm disarmed") | Open the card list. |
| `watch-card-done.png` | The action screen with "done" | Tap the tile again within 3 s. |
| `watch-card-retry.png` | "No answer" with "Retry" | Run `sim_mock.mjs` with `SLOW_CALL=12000`, then tap a tile 2 times. |
| `watch-card-old.png` | The grey tiles with their age | Wait 10 min with the app closed. |
| `watch-card-empty.png` | The card with no data | A new install, before the app opens. |
| `phone-settings.png` | The Settings App in the Zepp App | Use the demo, or the address of `sim_mock.mjs` and its test token. Check that no real address or token shows. |

The Zepp store needs 360 x 360 PNG copies of the watch pictures. [store_kit.py](../../watch-app/tools/store_kit.py) makes them. Keep the store copies outside the repository.
