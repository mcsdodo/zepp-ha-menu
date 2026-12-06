# HA Menu integration -- the Home Assistant side of HA Menu

A Home Assistant custom integration, to install through HACS. It replaces the `menu.json` file of HA Menu ([../ha-app/](../ha-app/)) with a menu that HA stores, and gives HA a sidebar page to edit it.

What it does (the full list is in [DESIGN.md](./DESIGN.md), section 1):

- Store the menu in HA. Export it as a file (`ha-menu.json`), and import that file to restore the menu. There is no import of a GarminHomeAssistant `menu.json`.
- Give a sidebar page with an item list, an item editor (entity picker, icon, template with a live preview, tap action, confirm rule, PIN), the shortcut card tiles, the Watches list and a watch preview.
- Render the templates inside HA, so the token of the phone does not have to belong to an administrator. A button makes the user "Watch" and its token.
- Run an action by item id, with the confirm rule and the PIN checked inside HA.
- Keep the menu behind the HA login. Today `menu.json` is a public file under `/local/`.

**Status:** the code is written and passes all tests and the end-to-end test on the local test HA. It is not on the live HA yet. The status of each feature goes into DESIGN.md with the words planned, built, verified.

## Folder map

| Path | What |
|---|---|
| [DESIGN.md](./DESIGN.md) | The binding design: scope, the phone HTTP API, the websocket API, the menu schema, rendering, auth, the panel, tests. |
| [CLAUDE.md](./CLAUDE.md) | The rules, the design artefact link and its publish steps. |
| [design/project/](./design/project/) | The source of the design artefact: [canvas.json](./design/project/canvas.json) (the board index) and one `*.dc.html` file for each board. DESIGN.md section 16 lists where it differs from the boards. |
| [custom_components/ha_menu/](./custom_components/ha_menu/) | The integration: backend Python and the panel in `frontend/`. DESIGN.md section 15.1. |
| [tests/](./tests/), [tests_js/](./tests_js/) | The backend tests (pytest) and the panel unit tests (node). DESIGN.md sections 15.2 and 15.3. |
| [dev/](./dev/README.md) | The development harness: environment setup, the local test HA, the end-to-end test, the workflow templates. |

## Remove HA Menu

When you delete the HA Menu entry in HA, Settings, Devices and services:

- The "HA Menu" token of the watch user stops. The phone gets 401.
- HA Menu deletes its stored data: the menu, the PINs and the Watches records. Export the menu first if you want to keep it.
- The watch user (default name "Watch") stays. If it has no other use, delete it in HA, Settings, People, Users.

DESIGN.md section 9.4 has the details.
