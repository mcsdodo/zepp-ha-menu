# HA Menu

A Home Assistant menu on your Amazfit watch with a round 480 x 480 screen, tested on the T-Rex 3 Pro (48mm). You make and edit the menu in Home Assistant. The watch shows it and runs its actions.

<!-- ha-marketplace:exclude-start -->
[![Latest release](https://img.shields.io/github/release/mcsdodo/zepp-ha-menu.svg)](https://github.com/mcsdodo/zepp-ha-menu/releases)
[![Validate](https://github.com/mcsdodo/zepp-ha-menu/actions/workflows/validate.yaml/badge.svg)](https://github.com/mcsdodo/zepp-ha-menu/actions/workflows/validate.yaml)
<!-- ha-marketplace:exclude-end -->
[![Home Assistant 2026.11 or newer](https://img.shields.io/badge/Home%20Assistant-2026.11%2B-41bdf5.svg)](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/02-requirements.md)

![The HA Menu page in Home Assistant, with the item list, the editor of the item Front door and the live preview of the watch. Beside it, the real watch shows the group Kitchen: Ceiling on, Coffee maker off, Close the window.](https://raw.githubusercontent.com/mcsdodo/zepp-ha-menu/main/docs/images/hero.png)

<table>
<tr>
<td align="center"><img src="https://raw.githubusercontent.com/mcsdodo/zepp-ha-menu/main/docs/images/watch-demo.png" width="160" alt="The home screen: two chips, and the rows Garage closed, Front door locked and Goodnight."><br>Home</td>
<td align="center"><img src="https://raw.githubusercontent.com/mcsdodo/zepp-ha-menu/main/docs/images/watch-group.png" width="160" alt="The group Kitchen: Ceiling on, Coffee maker off, and Close the window."><br>Group</td>
<td align="center"><img src="https://raw.githubusercontent.com/mcsdodo/zepp-ha-menu/main/docs/images/watch-cover.png" width="160" alt="The cover screen of Garage: closed, with Open, Stop and Close."><br>Cover</td>
<td align="center"><img src="https://raw.githubusercontent.com/mcsdodo/zepp-ha-menu/main/docs/images/watch-level.png" width="160" alt="The level screen of Lamp: 60 %, a bar, and minus, OK and plus."><br>Level</td>
</tr>
<tr>
<td align="center"><img src="https://raw.githubusercontent.com/mcsdodo/zepp-ha-menu/main/docs/images/watch-select.png" width="160" alt="The select screen of Fan speed: low, medium with a check, and high."><br>Select</td>
<td align="center"><img src="https://raw.githubusercontent.com/mcsdodo/zepp-ha-menu/main/docs/images/watch-history.png" width="160" alt="The history of Outside: 15.6 degrees, the bars of the last 6 hours, min and max."><br>History</td>
<td align="center"><img src="https://raw.githubusercontent.com/mcsdodo/zepp-ha-menu/main/docs/images/watch-card-demo.png" width="160" alt="The shortcut card: the tiles Garage, Front door, Goodnight and More."><br>Shortcut card</td>
<td align="center"><img src="https://raw.githubusercontent.com/mcsdodo/zepp-ha-menu/main/docs/images/watch-card-confirm.png" width="160" alt="The action screen of the tile Front door: Tap 2x more, Unlock?, with a countdown ring."><br>Card action</td>
</tr>
</table>

The watch pictures show the demo mode, with the sample home. More pictures and every step are in the [user manual](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/README.md).

HA Menu has two parts:

- **The integration** `ha_menu`: a Home Assistant custom integration. It keeps the menu inside HA and adds the page "HA Menu" to the HA sidebar to edit it. It renders the states and runs the actions.
- **The watch app**: a Zepp OS app for 13 Amazfit watches with a round 480 x 480 screen, with a shortcut card. Its phone part (the Side Service in the Zepp App) talks to HA.

## What it does

- One menu, kept in HA. A saved change reaches the watch at its next refresh, with no new install.
- An HA page to edit the menu: the item list, an editor with an entity picker, icons, templates with a live preview, tap actions, confirm rules and PINs, and a live preview of the watch.
- 8 item types: action, toggle, info (with a 6 h history), group, cover, level, select and app.
- Up to 3 chips on the home screen, and a shortcut card with 3 tiles.
- The watch sends only the id of an item. HA checks the confirm rule and the PIN, then runs the action.
- The phone token belongs to a normal HA user, not an administrator. One button makes the user "Watch" and its token.
- Export the menu as a file (`ha-menu.json`), and import it again.
- Watch texts in English and Slovak, and a demo mode with no HA.

## Screenshots

![The Shortcut card tab: a drawing of the card with the tiles Garage, Front door, Goodnight and More, the tile choice, the card title template and the action of the SELECT key.](https://raw.githubusercontent.com/mcsdodo/zepp-ha-menu/main/docs/images/panel-card-tab.png)

![The Safety block of an item: "Confirm only when..." with the question "Unlock?" and a template that is true now.](https://raw.githubusercontent.com/mcsdodo/zepp-ha-menu/main/docs/images/panel-safety-when.png)

![The Settings tab: the button "Make a watch token", the users that may use HA Menu, the call times and the import.](https://raw.githubusercontent.com/mcsdodo/zepp-ha-menu/main/docs/images/panel-settings-tab.png)

## Requirements

- Home Assistant 2026.11.0 or newer.
- An Amazfit T-Rex 3 Pro (48mm), paired with the Zepp App on the phone. The app also installs on 12 other watches with the same screen, not tested yet: T-Rex 3, T-Rex Ultra 2, Cheetah Pro, Cheetah Pro Kelvin Kiptum, Cheetah 2 Ultra, Balance, Balance 2, Balance 2 XT, Balance 3, Balance 3 Ti, Balance Ultra and Active Max. If you own one, please report if it works.
- The phone must reach the HA address.

More: [Requirements](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/02-requirements.md).

## Install

<!-- ha-marketplace:exclude-start -->
[![Open your Home Assistant instance and open a repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=mcsdodo&repository=zepp-ha-menu&category=integration)
<!-- ha-marketplace:exclude-end -->

The integration:

1. Add this repository in the Marketplace (HACS): Settings, Marketplace, **Add from link**, enter `mcsdodo/zepp-ha-menu`, then install HA Menu. HA Menu is not in the catalog yet ([the steps](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/03-install.md#from-the-marketplace-hacs)). Or copy `custom_components/ha_menu/` to `/config/custom_components/ha_menu/`.
2. Restart Home Assistant.
3. Add the integration: Settings, Devices and services, Add integration, "HA Menu". Then open "HA Menu" in the sidebar.

The watch app is not in the Zepp store. Install it as a developer with the Zeus CLI and a QR code in the Developer Mode of the Zepp App.

More: [Install](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/03-install.md).

## Set up

1. On the HA page "HA Menu", tab "Settings": select "Make a watch token". HA Menu makes the user "Watch" (no administrator rights) and a token. The token shows only once.
2. In the Zepp App: your watch, HA Menu, Settings. Enter the HA address and the token, then select "Test".
3. Make the menu on the tab "Menu" of the HA page, and save it. The watch reads it at its next refresh.

More: [Set up](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/04-set-up.md).

## Security

- The phone keeps the token. The watch gets only names, states, icons and item ids.
- The token can still call other HA actions directly, not only the menu items. Keep the phone locked.
- HA Menu answers only the users in its list of allowed users. An empty list means: no phone gets access.

More: [Privacy and security](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/09-privacy-and-security.md).

## Documentation

The user manual:

1. [What HA Menu is](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/01-what-it-is.md)
2. [Requirements](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/02-requirements.md)
3. [Install](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/03-install.md)
4. [Set up](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/04-set-up.md)
5. [Build the menu in the panel](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/05-build-the-menu.md)
6. [Use it on the watch](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/06-use-on-the-watch.md)
7. [Demo mode](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/07-demo-mode.md)
8. [Troubleshooting](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/08-troubleshooting.md)
9. [Privacy and security](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/09-privacy-and-security.md)
10. [Remove HA Menu](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/10-remove.md)

## Remove HA Menu

When you delete the HA Menu entry in HA, Settings, Devices and services:

- The "HA Menu" token of the watch user stops. The phone gets HTTP 401.
- HA Menu deletes its stored data: the menu, the PINs and the Watches records. Export the menu first if you want to keep it.
- The watch user (default name "Watch") stays. If it has no other use, delete it in HA, Settings, People, Users.

More: [Remove HA Menu](https://github.com/mcsdodo/zepp-ha-menu/blob/main/docs/10-remove.md).

## Support

Open an issue on [GitHub](https://github.com/mcsdodo/zepp-ha-menu/issues). Attach the diagnostics file (HA page "HA Menu", tab "Watches", "Download diagnostics") and the support text of the Settings App on the phone. Both have no address, no token and no names.

<!-- ha-marketplace:exclude-start -->
## Development

To set up a clone for development, follow [dev/README.md](./dev/README.md#set-up-for-development), "Set up for development". `python3 -I dev/check_setup.py` tells what is missing.

| Path | What |
|---|---|
| [DESIGN.md](./DESIGN.md) | The binding design: scope, the phone HTTP API, the websocket API, the menu schema, rendering, auth, the panel, tests. |
| [CLAUDE.md](./CLAUDE.md) | The rules for work on this repository. |
| [custom_components/ha_menu/](./custom_components/ha_menu/) | The integration: backend Python and the panel in `frontend/`. |
| [tests/](./tests/), [tests_js/](./tests_js/) | The backend tests (pytest) and the panel unit tests (node). |
| [design/project/](./design/project/) | The design boards of the panel. |
| [dev/](./dev/README.md) | The development harness: environment setup, the local test HA, the end-to-end test, the screenshots of the manual. |
| [watch-app/](./watch-app/) | The watch app: the Zeus project, its spec and its tests. |
| [docs/](./docs/README.md) | The user manual and its pictures. |
<!-- ha-marketplace:exclude-end -->

## License and credits

- The code: MIT, see [LICENSE](https://github.com/mcsdodo/zepp-ha-menu/blob/main/LICENSE).
- Icons: Material Design Icons by Pictogrammers, Apache-2.0. The watch app uses `@zeppos/zml` by Zepp Health, Apache-2.0. See [THIRD_PARTY_NOTICES.md](https://github.com/mcsdodo/zepp-ha-menu/blob/main/THIRD_PARTY_NOTICES.md).
- HA Menu is not an official Home Assistant project.
