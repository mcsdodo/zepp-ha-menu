# HA Menu

A Home Assistant menu on your Amazfit T-Rex 3 Pro (48mm) watch. You make the menu in Home Assistant, and the watch shows it and runs its actions.

HA Menu has two parts:

- **The integration** (`ha_menu`): a Home Assistant custom integration. It keeps the menu inside HA and gives HA a sidebar page "HA Menu" to edit it. It renders the states and runs the actions.
- **The watch app**: a Zepp OS app for the T-Rex 3 Pro (48mm), with a shortcut card. The phone part of the app (the Side Service in the Zepp App) talks to HA. Source: [watch-app/](./watch-app/).

## What it does

- Store the menu in HA. Edit it on the HA page: an item list, an item editor (entity picker, icon, template with a live preview, tap action, confirm rule, PIN), the shortcut card tiles, the Watches list and a watch preview.
- Export the menu as a file (`ha-menu.json`), and import that file to restore the menu.
- Render the templates inside HA, so the phone token does not have to belong to an administrator. A button makes the user "Watch" and its token.
- Run an action by item id. The watch sends only the id. HA checks the confirm rule and the PIN.
- Keep the menu behind the HA login.
- On the watch: items of the types action, toggle, info (with history), group, cover, level, select and app; up to 3 chips; a shortcut card; English and Slovak texts; a demo mode with no HA.

## Requirements

- Home Assistant 2026.11.0 or newer.
- An Amazfit T-Rex 3 Pro (48mm) and the Zepp App on the phone.
- The phone must reach the HA address.

## Install

<!-- ha-marketplace:exclude-start -->
[![Open your Home Assistant instance and open a repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=mcsdodo&repository=zepp-ha-menu&category=integration)
<!-- ha-marketplace:exclude-end -->

The integration:

1. Add this repository to HACS (the Marketplace) as a custom repository of the type "Integration", and install HA Menu. Or copy [custom_components/ha_menu/](./custom_components/ha_menu/) to `/config/custom_components/ha_menu/`.
2. Restart Home Assistant.
3. Add the integration: Settings, Devices and services, Add integration, "HA Menu". Then open "HA Menu" in the sidebar.

The watch app is not in the Zepp store. Install it as a developer: see [watch-app/app/README.md](./watch-app/app/README.md), "Build".

## Set up

1. On the HA page "HA Menu", tab "Settings": push "Make a watch token". HA Menu makes the user "Watch" (no admin rights) and a token. The token shows only once.
2. In the Zepp App: your watch, HA Menu, Settings. Enter the HA address and the token, then push "Test".
3. Make the menu on the tab "Menu" of the HA page, and save it. The watch reads it at its next refresh.

The phone keeps the token. The watch gets only names, states, icons and item ids.

## Remove HA Menu

When you delete the HA Menu entry in HA, Settings, Devices and services:

- The "HA Menu" token of the watch user stops. The phone gets 401.
- HA Menu deletes its stored data: the menu, the PINs and the Watches records. Export the menu first if you want to keep it.
- The watch user (default name "Watch") stays. If it has no other use, delete it in HA, Settings, People, Users.

[DESIGN.md](./DESIGN.md) section 9.4 has the details.

<!-- ha-marketplace:exclude-start -->
## Development

| Path | What |
|---|---|
| [DESIGN.md](./DESIGN.md) | The binding design: scope, the phone HTTP API, the websocket API, the menu schema, rendering, auth, the panel, tests. |
| [CLAUDE.md](./CLAUDE.md) | The rules for work on this repository. |
| [custom_components/ha_menu/](./custom_components/ha_menu/) | The integration: backend Python and the panel in `frontend/`. |
| [tests/](./tests/), [tests_js/](./tests_js/) | The backend tests (pytest) and the panel unit tests (node). |
| [design/project/](./design/project/) | The design boards of the panel. |
| [dev/](./dev/README.md) | The development harness: environment setup, the local test HA, the end-to-end test. |
| [watch-app/](./watch-app/) | The watch app: the Zeus project, its spec and its tests. |
<!-- ha-marketplace:exclude-end -->

## License and credits

- The code: MIT, see [LICENSE](./LICENSE).
- Icons: Material Design Icons by Pictogrammers, Apache-2.0. The watch app uses `@zeppos/zml` by Zepp Health, Apache-2.0. See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
- HA Menu is not an official Home Assistant project.
