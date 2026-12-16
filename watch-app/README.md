# HA Menu -- Home Assistant menu for Amazfit watches with a round 480 x 480 screen

A Zepp OS mini app (`appType: app`). It shows a Home Assistant menu and sends its actions. The menu is in HA: the custom integration HA Menu ([../](../)) keeps it, renders its states and runs its actions. The user edits it on the HA page "HA Menu". The contracts between the app and the integration are in [../DESIGN.md](../DESIGN.md).

**Status:** see the specification page ([tools/spec_page.py](./tools/spec_page.py) makes it, [CLAUDE.md](./CLAUDE.md) tells how). Its source is [spec/SPEC.md](./spec/SPEC.md).

## Folder map

| Path | What |
|---|---|
| [spec/](./spec/) | **The specification**, and the only place for the status of a feature. [SPEC.md](./spec/SPEC.md): the text. [screens.json](./spec/screens.json): the screen mockups. `shots/`: optional screenshots of screens (`<screen id>.png`). |
| [store/](./store/) | The release form of the Zepp store: the answers, the texts in English and Slovak, and the steps of a submission ([store/README.md](./store/README.md)). |
| [platform.md](./platform.md) | Facts about the watch, Zepp OS, the Zepp App and HA that the design and the code depend on, each with a source label. |
| [app/](./app/) | **The app**: the Zeus project (Device App, Side Service, Settings App, shortcut card). Layout, build, test and simulator steps: [app/README.md](./app/README.md). |
| [tests/](./tests/) | Node tests, the doc rules test, the local mock of the integration, the fake HA for the simulator ([sim_mock.mjs](./tests/sim_mock.mjs)), and a smoke test that runs the real pages with stubs of the `@zos` modules ([pages.test.mjs](./tests/pages.test.mjs), [zos_stub/](./tests/zos_stub/)). |
| [tools/deploy.py](./tools/deploy.py) | Installs the app on a watch through the Developer Bridge of the Zeus CLI, takes watch screenshots, records the watch log (`--log`). [bridge.py](./tools/bridge.py) has the bridge session, [wshook.js](./tools/wshook.js) logs the relay messages. The steps: the skill [deploying-ha-app](../.claude/skills/deploying-ha-app/SKILL.md). |
| [tools/spec_page.py](./tools/spec_page.py) | Makes the specification page (the artefact) from the spec files. Draws each screen as a round 480 x 480 SVG. Needs the Python package `markdown`. |
| [tools/make_icons.py](./tools/make_icons.py) | Makes the icon PNGs of the app (rows, cover buttons, level keys, PIN delete key, select check) from the shapes of the spec page. |
| [tools/make_icon_font.py](./tools/make_icon_font.py) | Makes the row icon font of the app ([mdi.ttf](./app/assets/default.r/fonts/mdi.ttf)) from Material Design Icons (MDI), and [app/shared/mdi-glyphs.js](./app/shared/mdi-glyphs.js). Run it with `--pua`. License: [tools/MDI-LICENSE.txt](./tools/MDI-LICENSE.txt). |
| [tools/make_app_icon.py](./tools/make_app_icon.py) | Draws the app icon and the brand images of the integration: a list glyph on the orange accent. |
| [tools/store_kit.py](./tools/store_kit.py) | Makes the files of the Zepp store form (icon, screenshots, texts) outside the repository, and checks the package. |

## Common jobs

- **Change the spec** (a screen, a row, a text, a key, a setting): use the skill [reviewing-ha-app-changes](../.claude/skills/reviewing-ha-app-changes/SKILL.md). The page steps are in [CLAUDE.md](./CLAUDE.md).
- **Build, test, simulator**: [app/README.md](./app/README.md).
- **Submit to the Zepp store**: [store/README.md](./store/README.md). Only the maintainer submits.
- **Install on the watch**: the Developer Bridge with [tools/deploy.py](./tools/deploy.py) (the skill [deploying-ha-app](../.claude/skills/deploying-ha-app/SKILL.md)), or `npx zeus preview` in [app/](./app/) (a QR code for the Zepp App in developer mode).
