# HA Menu -- Home Assistant menu for the Amazfit T-Rex 3 Pro (48mm)

A Zepp OS mini app (`appType: app`). It shows the Home Assistant menu of the Garmin watch and sends the same actions. Both watches read one file: [menu.json](../../HOME_CONFIG_REPO/homeassistant/www/garmin/menu.json) in `HOME_CONFIG_REPO`.

**Status (2026-12-02): M1 to M4 are written. M1 to M3 run in the Zepp OS Simulator. Nothing is on the watch yet (M5).**

## Files

| File | What | Edit by hand? |
|---|---|---|
| [spec/SPEC.md](./spec/SPEC.md) | **The specification**: goal, use cases, menu format, screens, keys, architecture, messages, settings, errors, milestones, open questions. | Yes |
| [spec/screens.json](./spec/screens.json) | The screen mockups of the spec: rows, states and texts of each screen. | Yes |
| [tools/spec_page.py](./tools/spec_page.py) | Makes the specification page (the artefact, link in [CLAUDE.md](./CLAUDE.md)) from the two spec files. Draws each screen as a round 480 x 480 SVG. | Yes |
| [research.md](./research.md) | The research: Zepp OS limits, the ready-made HA apps, the design ideas from AmazHA. | Yes |
| [IDEA_POOL.md](./IDEA_POOL.md) | Parked ideas: not approved, not planned. | Yes |
| [app/](./app/) | **The app**: the Zeus project (Device App, Side Service, Settings App). Layout, messages, timeouts, build, test and simulator steps: [app/README.md](./app/README.md). | Yes |
| [tests/](./tests/) | Node tests, the local mock of HA, and the fake HA for the simulator (`sim_mock.mjs`). | Yes |
| [tools/make_icons.py](./tools/make_icons.py) | Makes the icon PNGs of the app from the shapes of the spec page. | Yes |
| [tools/make_app_icon.py](./tools/make_app_icon.py) | Makes the app icon: the Home Assistant logo (Material Design Icons) on the HA blue. | Yes |

## Common jobs

All commands run from the repository root (`REPO`).

**Change the spec**: edit [spec/SPEC.md](./spec/SPEC.md) or [spec/screens.json](./spec/screens.json), then make the page and publish it as [CLAUDE.md](./CLAUDE.md) describes:

```sh
python3 -I ha-app/tools/spec_page.py
```

The page goes to `~/.cache/ha-app/spec.html`. The script needs the Python package `markdown`.

**Build, test, simulator**: [app/README.md](./app/README.md). The simulator and bridge setup is the same as for the face: [../watchface/03-dev-workflow.md](../watchface/03-dev-workflow.md).

**Install on the watch**: the skill [deploying-ha-app](../.claude/skills/deploying-ha-app/SKILL.md) (through the Developer Bridge). First install 2026-12-02.
