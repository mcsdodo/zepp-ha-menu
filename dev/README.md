# Development harness of HA Menu

The tools to build, test and review HA Menu (the `ha_menu` integration, its panel, and the watch app in [../../ha-app/](../../ha-app/)) on this machine, with no live HA. The full loop, deploy included, is the skill [developing-ha-menu](../../.claude/skills/developing-ha-menu/SKILL.md).

Only code is here. The state goes to `$HA_MENU_DEV`, default `~/.cache/ha-integration/`: the venv, the test HA config and data, the tokens, the logs and the screenshots.

## Start

```sh
ha-integration/dev/setup.sh          # from zero, or to repair; idempotent
```

[setup.sh](./setup.sh) does these steps:

1. It installs uv and Python 3.14. HA 2026.11 needs Python 3.14.2 or later.
2. It makes the venv with `pytest-homeassistant==$HA_VERSION`, which pins `homeassistant` to the same version. It also installs the frontend, numpy (for the demo camera) and Playwright.
3. It writes the test HA config from [hass-config/configuration.yaml](./hass-config/configuration.yaml), with the demo devices, a script and helpers. It marks the onboarding done, links `ha_menu` from this repository, and adds the user `admin` / `admin-test-pass`.
4. It starts the test HA on `127.0.0.1:8123`, gets an admin token into `$HA_MENU_DEV/test-token`, and adds the `ha_menu` entry.
5. It runs `npm install` in `ha-app/app`.

Keep `HA_VERSION` the same as the live HA. The live version is in `/config/.HA_VERSION` on the HA host.

## Files

| Path | What |
|---|---|
| [setup.sh](./setup.sh) | Builds the environment (above). |
| [hass.sh](./hass.sh) | `start`, `stop`, `restart`, `status` of the test HA. It has a PID file. Do not use `pkill -f hass`: the pattern also matches the shell that runs it. |
| [test_token.py](./test_token.py) | Gets a long-lived admin token through the login flow. Each token gets a new name, because HA refuses a second token with the same name. |
| [hass-config/](./hass-config/) | The test HA config. It has no `http:` block: HA 2026.11 reverts an HTTP config change that nobody confirms within 5 min. |
| [e2e/all.sh](./e2e/all.sh) | The end-to-end run: the phone code against the real test HA, the panel in Chrome, the phone code again, and a scan of the HA log. Output goes to `$HA_MENU_DEV/e2e-out/`, screenshots to `$HA_MENU_DEV/shots/e2e/`. |
| [e2e/run.mjs](./e2e/run.mjs) | The phone part: the real Side Service handler of `ha-app/app` under node. It checks each endpoint, each item type, the errors, the replay and the guard. It prints a pass and fail table. |
| [e2e/panel.py](./e2e/panel.py) | The panel part: Playwright with `/usr/bin/google-chrome`, each tab, each item type, save, conflict, import, token, no console errors. |
| [e2e/menu_e2e.json](./e2e/menu_e2e.json) | A menu with every item type, on the demo entities. |
| [e2e/private/](./e2e/private/) | The check of the operator's real `menu.json` import. It has private entity ids. It runs only when the file and the source menu exist. Remove it before a public release. |
| [pw/](./pw/) | Playwright helpers (`halogin.py` logs in) and `mock_all.py`, the panel run on the mock page. |
| [mock/](./mock/) | The panel with a mocked `hass`, no HA needed: run `mock/serve.sh`, then `pw/mock_all.py`. `mock/frontend` is a link to the panel files. |
| [panel-checks/](./panel-checks/) | Extra panel checks on the test HA: contrast, drag order, keyboard, gaps, narrow width. |
| [workflows/](./workflows/) | The 4 multi-agent workflow scripts of the first build (below). |

## Test commands

```sh
cd ha-integration && ~/.cache/ha-integration/venv/bin/python -m pytest -q tests   # backend
node --test ha-integration/tests_js/*.test.mjs                                         # panel units
cd ha-app/app && npm test && npx zeus build                                            # watch app
ha-integration/dev/e2e/all.sh                                                           # end to end
```

`tests/private/` and `dev/e2e/private/` read the operator's real `menu.json` from `HOME_CONFIG_REPO`. They read a local file only and never call the live HA.

## Workflows

The first build used 4 workflows of the Workflow tool, one per phase. The scripts are templates: copy one, change the task text, and run it with `Workflow({scriptPath})`. A workflow runs only when the operator asks for multi-agent work.

| Script | Phase | Agents |
|---|---|---|
| [1-research.js](./workflows/1-research.js) | Research: 5 parallel researchers (AmazHA, other watch HA apps, Zepp OS, HA integration patterns, the current app), a design agent, a critic. | 7 |
| [2-design-contract.js](./workflows/2-design-contract.js) | Design: DESIGN.md and the API contract, the HA Menu spec proposal, a review, the fixes. | 4 |
| [3-build.js](./workflows/3-build.js) | Build: 3 parallel tracks (backend in 2 steps, panel, watch app in 2 steps), e2e, 3 reviewers, 3 fixers, a final check. | 13 |
| [4-second-review.js](./workflows/4-second-review.js) | A second, independent review with another model, then the fixes and a full test run. | 7 |

What this taught:

- Give each parallel track its own folder (backend, panel, watch app). Then no worktrees are needed.
- The shared test HA needs one owner of restarts. In the build phase that owner was the panel builder. Fixers that run in parallel must not restart it.
- The contract (DESIGN.md sections 4 to 8) comes first. With it, the tracks did not need to talk to each other.
- Builders commit by path when their tests pass. Then each step is durable if a run stops.
- A run can stop at an account usage limit. Resume it with `resumeFromRunId`: finished agents come from the cache. An agent that was still running starts again from zero, and its uncommitted files stay in the tree.
- A running workflow does not read its script again. A model change for a later phase needs a stop and a resume, or a separate workflow.
- The Zepp simulator was not reachable from the cloud machine, so no agent took watch screenshots. Watch checks stay with the operator.
