# HA Menu -- Home Assistant menu for the Amazfit T-Rex 3 Pro (48mm)

A Zepp OS mini app (`appType: app`). It shows a Home Assistant menu and sends its actions. The menu is in HA: the custom integration HA Menu ([../ha-integration/](../ha-integration/)) keeps it, renders its states and runs its actions. The operator edits it on the HA page "HA Menu". The contracts between the app and the integration are in [../ha-integration/DESIGN.md](../ha-integration/DESIGN.md).

**Status:** see the specification artefact (link in [CLAUDE.md](./CLAUDE.md)). Its source is [spec/SPEC.md](./spec/SPEC.md).

## Folder map

| Path | What |
|---|---|
| [spec/](./spec/) | **The specification**, and the only place for the status of a feature. [SPEC.md](./spec/SPEC.md): the text. [screens.json](./spec/screens.json): the screen mockups. [shots/](./spec/shots/): screenshots of screens. |
| [platform.md](./platform.md) | Facts about the watch, Zepp OS, the Zepp App and HA that the design and the code depend on, each with a source label. |
| [IDEA_POOL.md](./IDEA_POOL.md) | Parked ideas: not approved, not planned. |
| [app/](./app/) | **The app**: the Zeus project (Device App, Side Service, Settings App, shortcut card). Layout, build, test and simulator steps: [app/README.md](./app/README.md). |
| [tests/](./tests/) | Node tests, the doc rules test, the local mock of the integration, the fake HA for the simulator ([sim_mock.mjs](./tests/sim_mock.mjs)), and a smoke test that runs the real pages with stubs of the `@zos` modules ([pages.test.mjs](./tests/pages.test.mjs), [zos_stub/](./tests/zos_stub/)). |
| [tools/spec_page.py](./tools/spec_page.py) | Makes the specification page (the artefact) from the spec files. Draws each screen as a round 480 x 480 SVG. Needs the Python package `markdown`. |
| [tools/make_icons.py](./tools/make_icons.py) | Makes the icon PNGs of the app (rows, cover buttons, level keys, PIN delete key, select check) from the shapes of the spec page. |
| [tools/make_icon_font.py](./tools/make_icon_font.py) | Makes the row icon font of the app ([mdi.ttf](./app/assets/default.r/fonts/mdi.ttf)) from Material Design Icons (MDI), and [app/shared/mdi-glyphs.js](./app/shared/mdi-glyphs.js). Run it with `--pua`. License: [tools/MDI-LICENSE.txt](./tools/MDI-LICENSE.txt). |
| [tools/make_app_icon.py](./tools/make_app_icon.py) | Makes the app icon: the Home Assistant logo (MDI) on the HA blue. |

## Common jobs

- **Change the spec** (a screen, a row, a text, a key, a setting): use the skill [reviewing-ha-app-changes](../.claude/skills/reviewing-ha-app-changes/SKILL.md). The publish steps are in [CLAUDE.md](./CLAUDE.md).
- **Build, test, simulator**: [app/README.md](./app/README.md). The simulator and bridge setup is the same as for the face: [../watchface/03-dev-workflow.md](../watchface/03-dev-workflow.md).
- **Install on the watch**: use the skill [deploying-ha-app](../.claude/skills/deploying-ha-app/SKILL.md) (through the Developer Bridge).
