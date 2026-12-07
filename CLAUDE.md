# HA Menu

HA Menu has two parts in this repository:

- The Home Assistant custom integration `ha_menu`, to install through HACS: [custom_components/ha_menu/](./custom_components/ha_menu/). It keeps the watch menu inside HA, gives HA a page (the panel) to edit it, renders the templates and runs the actions.
- The Zepp OS watch app for 13 Amazfit watches with a round 480 x 480 screen (reference watch: the T-Rex 3 Pro (48mm)): [watch-app/](./watch-app/). Read [watch-app/CLAUDE.md](./watch-app/CLAUDE.md) before you work on it.

Read [README.md](./README.md) first.

[DESIGN.md](./DESIGN.md) is the binding design of release 1: the scope, the contracts between the integration, the panel and the watch app, and the tests. Code follows DESIGN.md. A change of a contract (an endpoint, a field, a code) goes into DESIGN.md first. If DESIGN.md and a design board disagree, DESIGN.md wins (its section 16).

- Set up: [dev/README.md](./dev/README.md), "Set up for development". Check it with [dev/check_setup.py](./dev/check_setup.py): `python3 -I dev/check_setup.py [--task tests|test-ha|spec|watch]`: it prints the fix of each gap. Run it first in a new clone or a new session.
- Code: `custom_components/ha_menu/`. The panel is plain JS ES modules in `custom_components/ha_menu/frontend/`, with no build step.
- State folder: `$HA_MENU_DEV`, default `~/.cache/zepp-ha-menu`. It holds the venv, the test HA config and data, the tokens, the logs and the screenshots. Never put them in the repository.
- Tests, from the repository root: `"$HA_MENU_DEV/venv/bin/python" -m pytest tests` (Python 3.14, `pytest-homeassistant` 2026.11.2), `node --test tests_js/*.test.mjs`, and `npm test` in `watch-app/app`. [dev/README.md](./dev/README.md) has all the commands.
- Test HA: `dev/hass.sh start|stop|status`, on `127.0.0.1:$HA_MENU_PORT` (default 8123), admin token in `$HA_MENU_DEV/test-token`. [dev/setup.sh](./dev/setup.sh) builds it from zero, with an owner and the `ha_menu` entry. Its config has no `http:` block: HA 2026.11 reverts an HTTP config change that nobody confirms within 5 min. `hass.sh` puts the port into `.storage/http`. A second test HA needs its own `HA_MENU_DEV` and `HA_MENU_PORT`.
- Install on a watch: the skill [deploying-ha-app](./.claude/skills/deploying-ha-app/SKILL.md) ([watch-app/tools/deploy.py](./watch-app/tools/deploy.py)).

# Design artefact

The design boards of the panel are in [design/project/](./design/project/). [canvas.json](./design/project/canvas.json) is the index of the boards, and each `*.dc.html` file is one board. The boards are the source: edit the files here, then publish them to a design canvas. [design/README.md](./design/README.md): the boards render only in the claude.ai design canvas, which gives `support.js`, and [DESIGN.md](./DESIGN.md) is the binding design.

To publish (run from the repository root):

1. If `HA_MENU_DESIGN_ARTIFACT` is not set or empty, do not publish. The boards stay in the repository only.
2. Call `get_artifact` with the slug in `$HA_MENU_DESIGN_ARTIFACT`. It gives `base_version`.
3. Call `publish_files` with the slug, `base_version`, `mode: "patch"`, and one entry for each changed file: `as` is `project/<file>`, `path` is the absolute path of `design/project/<file>`. Send [canvas.json](./design/project/canvas.json) only when the boards change (a new board, a new size, a note).

Format rules of a board (the canvas reads them, and a break fails with no error):

- Keep the line `<script src="./support.js"></script>` in `<head>`. The canvas gives `support.js`. It is not in the repository, so a board does not render from a clone alone.
- `{{ name }}` in the markup is a placeholder of the canvas. Jinja text such as `{{ states('x') }}` must come from the script of the board (`renderVals()`), not from the markup.
- Colors go inline in `style`. Icons are inline stroke SVG, never emoji.

# Rules

- Never test against a live Home Assistant. Use the test HA of [dev/](./dev/README.md) or the mocks of the tests. An action on a real HA can open a door or move a garage.
- A change that the user sees, or a change of what the app does (a screen, a row, a tap, a setting), goes on the spec page as a proposal first. Wait for the approval, then build. The skill [reviewing-ha-app-changes](./.claude/skills/reviewing-ha-app-changes/SKILL.md) has the steps.
- HACS reads an integration only from `custom_components/<domain>/` at the root of a public GitHub repository, with `hacs.json` at the root. Keep this layout.
- The watch sends only the id of an item. The integration takes the action and its data from the stored menu ([watch-app/spec/SPEC.md](./watch-app/spec/SPEC.md), "The watch sends no service names").
- An `action` item sends only `tap.target`. Its `entity` gives the state line, not the target ([DESIGN.md](./DESIGN.md) 6.4, `resolve` in [actions.py](./custom_components/ha_menu/actions.py)). An entity service (for example `lock.unlock`, `button.press`) with no `tap.target` fails: HA 2026.11 refuses it with "at least one of ['entity_id', 'device_id', 'area_id', 'floor_id', 'label_id'] is required". The watch shows "action failed", the diagnostics count `call:action_failed`, and the HA log has no line, because `_execute` does not log a `vol.Invalid`. A GarminHomeAssistant `menu.json` puts the entity only in `entity`, so an item copied from it needs a `target`.
- Keep agent logs and research output outside the repository, in `$HA_MENU_DEV`.
- Personal files are not committed: `CLAUDE.local.md` and `.claude/settings.local.json`. [.claude/settings.local.json.example](./.claude/settings.local.json.example) shows the env keys; [dev/README.md](./dev/README.md), "Settings", explains them. The facts of a maintainer (an account, a device, a host, a path) go into `CLAUDE.local.md`, never into a committed file.
- Push and tags: the maintainer decides when to push. Push release tags by name only (`git push origin vX.Y.Z`). Never `git push --tags` or `--follow-tags`: they push the local tag `ha-app-approved`, which stays local. Do not run `gh release create` or `gh repo edit` without the maintainer's yes. The release steps: [dev/README.md](./dev/README.md), "Release".

# Development harness

The harness is in [dev/](./dev/README.md): [dev/setup.sh](./dev/setup.sh) builds the test environment from zero, and [dev/e2e/all.sh](./dev/e2e/all.sh) runs the end-to-end test on the local test HA. The user manual is in [docs/](./docs/README.md). [dev/docs/panel_shots.py](./dev/docs/panel_shots.py) makes its panel pictures on the test HA; look at each picture before a commit. The loop (proposal, tests, end to end) is the skill [developing-ha-menu](./.claude/skills/developing-ha-menu/SKILL.md).
