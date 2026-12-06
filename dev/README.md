# Development harness of HA Menu

The tools to build, test and review HA Menu (the `ha_menu` integration, its panel, and the watch app in [../watch-app/](../watch-app/)) on this machine, with no live HA. The full loop is the skill [developing-ha-menu](../.claude/skills/developing-ha-menu/SKILL.md).

Only code is here. The state goes to `$HA_MENU_DEV`, default `~/.cache/zepp-ha-menu/`: the venv, the test HA config and data, the tokens, the logs and the screenshots.

## Start

```sh
dev/setup.sh          # from zero, or to repair; idempotent
```

[setup.sh](./setup.sh) does these steps:

1. It installs uv and Python 3.14. HA 2026.11 needs Python 3.14.2 or later.
2. It makes the venv with `pytest-homeassistant==$HA_VERSION`, which pins `homeassistant` to the same version. It also installs the frontend, numpy (for the demo camera) and Playwright.
3. It writes the test HA config from [hass-config/configuration.yaml](./hass-config/configuration.yaml), with the demo devices, a script and helpers. It marks the onboarding done, links `ha_menu` from this repository, and adds the user `admin` / `admin-test-pass`.
4. It starts the test HA on `127.0.0.1:8123`, gets an admin token into `$HA_MENU_DEV/test-token`, and adds the `ha_menu` entry.
5. It runs `npm install` in `watch-app/app`.

Keep `HA_VERSION` the same as the HA version that you test against. The version of an HA is in `/config/.HA_VERSION` on the HA host.

## Files

| Path | What |
|---|---|
| [setup.sh](./setup.sh) | Builds the environment (above). |
| [hass.sh](./hass.sh) | `start`, `stop`, `restart`, `status` of the test HA. It has a PID file. Do not use `pkill -f hass`: the pattern also matches the shell that runs it. |
| [test_token.py](./test_token.py) | Gets a long-lived admin token through the login flow. Each token gets a new name, because HA refuses a second token with the same name. |
| [hass-config/](./hass-config/) | The test HA config. It has no `http:` block: HA 2026.11 reverts an HTTP config change that nobody confirms within 5 min. |
| [e2e/all.sh](./e2e/all.sh) | The end-to-end run: the phone code against the real test HA, the panel in Chrome, the phone code again, and a scan of the HA log. Output goes to `$HA_MENU_DEV/e2e-out/`, screenshots to `$HA_MENU_DEV/shots/e2e/`. |
| [e2e/run.mjs](./e2e/run.mjs) | The phone part: the real Side Service handler of `watch-app/app` under node. It checks each endpoint, each item type, the errors, the replay and the guard. It prints a pass and fail table. |
| [e2e/panel.py](./e2e/panel.py) | The panel part: Playwright with `/usr/bin/google-chrome`, each tab, each item type, save, conflict, the import of a changed export file, "Import from a URL" (with `page.route`: the diff, HTTP 404, the refusal of another file), the import note for the removed field `emoji_marks`, the save warning `emoji` in the banner, token, no console errors. |
| [e2e/menu_e2e.json](./e2e/menu_e2e.json) | A menu with every item type, on the demo entities. |
| [pw/](./pw/) | Playwright helpers (`halogin.py` logs in) and `mock_all.py`, the panel run on the mock page. |
| [mock/](./mock/) | The panel with a mocked `hass`, no HA needed: run `mock/serve.sh`, then `pw/mock_all.py`. `mock/frontend` is a link to the panel files. |
| [docs/panel_shots.py](./docs/panel_shots.py) | The screenshots of the panel for the user manual, on the test HA with the sample menu [docs/menu_docs.json](./docs/menu_docs.json). It stops when the HA on `127.0.0.1:8123` does not use `$HA_MENU_DEV/hass-config`. Output: `$HA_MENU_DEV/shots/docs/`; `--write` copies them to [../docs/images/](../docs/images/). Look at each picture before a commit. |
| [panel-checks/](./panel-checks/) | Extra panel checks on the test HA: contrast, drag order, keyboard, gaps, narrow width. |

## Test commands

Run them from the repository root, with `HA_MENU_DEV` set (default `~/.cache/zepp-ha-menu`).

```sh
"$HA_MENU_DEV/venv/bin/python" -m pytest -q tests     # backend
node --test tests_js/*.test.mjs                         # panel units
(cd watch-app/app && npm test && npx zeus build)        # watch app
dev/e2e/all.sh                                          # end to end
```
