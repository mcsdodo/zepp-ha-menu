# HA Menu integration -- the Home Assistant side of HA Menu

A Home Assistant custom integration, to install through HACS. It replaces the `menu.json` file of HA Menu ([../ha-app/](../ha-app/)) with a menu that HA stores, and gives HA a sidebar page to edit it.

What it is planned to do:

- Store the menu in HA. Import and export it as a file.
- Give a sidebar page with an item list, an item editor (entity picker, icon, template with a live preview, tap action, safety rule), the shortcut card tiles, and a watch preview.
- Render the templates inside HA, so the token of the phone does not have to belong to an administrator.
- Run an action by item id, with the safety rule checked inside HA.
- Keep the menu behind the HA login. Today `menu.json` is a public file under `/local/`.

**Status:** the design is under review. There is no code yet.

## Folder map

| Path | What |
|---|---|
| [CLAUDE.md](./CLAUDE.md) | The rules, the design artefact link and its publish steps. |
| [design/project/](./design/project/) | The source of the design artefact: [canvas.json](./design/project/canvas.json) (the board index) and one `*.dc.html` file for each board. |
