# Development harness of HA Menu

The tools to build, test and review HA Menu (the `ha_menu` integration, its panel, and the watch app in [../watch-app/](../watch-app/)) on this machine, with no live HA. The full loop is the skill [developing-ha-menu](../.claude/skills/developing-ha-menu/SKILL.md).

Only code is here. The state goes to `$HA_MENU_DEV`, default `~/.cache/zepp-ha-menu/`: the venv, the test HA config and data, the tokens, the logs and the screenshots.

## Set up for development

### What the machine needs

- Linux with bash, git and curl.
- About 3 GB of free disk for the first `dev/setup.sh`. It uses about 2 GB: the venv about 1.2 GB in `$HA_MENU_DEV`, the uv cache and Python about 0.6 GB in `~/.cache/uv` and `~/.local/share/uv`, and the test HA data. When the disk of `$HA_MENU_DEV` has less free space and the venv has no HA yet, `dev/setup.sh` stops before it installs anything. A full disk stops uv with `No space left on device`.
- Node.js 24 or later, with npm.
- Python 3 for the tools of this repository (`dev/check_setup.py`, `watch-app/tools/`). The spec page also needs the Python modules `markdown` and `fontTools`. `dev/setup.sh` installs Python 3.14 for the test HA itself, with uv.
- [uv](https://docs.astral.sh/uv/getting-started/installation/). If it is not there, `dev/setup.sh` tries `pip install uv`.
- Google Chrome at `/usr/bin/google-chrome`, only for the panel parts: [e2e/panel.py](./e2e/panel.py), [panel-checks/](./panel-checks/) and [docs/panel_shots.py](./docs/panel_shots.py).
- For an install on a watch only: a Zepp developer account, the Zepp App with Developer Mode on, and a `zeus login` on this machine.

### Steps from a fresh clone

```sh
git clone https://github.com/mcsdodo/zepp-ha-menu.git
cd zepp-ha-menu
export HA_MENU_DEV=$HOME/.cache/zepp-ha-menu   # the state folder (this is the default)
python3 -I dev/check_setup.py              # what is missing, and the fix of each part
dev/setup.sh                               # the venv, the test HA, the node packages of the watch app
python3 -I dev/check_setup.py --task tests
python3 -I dev/check_setup.py --task test-ha
```

Then run the tests ("Test commands" below). For an install on a watch:

```sh
(cd watch-app/app && npx zeus login --no-browser)   # once; a Zepp developer account
python3 -I dev/check_setup.py --task watch --bridge
```

`zeus login --no-browser` prints a login URL. Open it in a browser on any device, log in, then paste the final callback URL into the terminal. On a machine with a browser, you can leave out `--no-browser`: then the CLI opens the browser.

The install steps are in the skill [deploying-ha-app](../.claude/skills/deploying-ha-app/SKILL.md).

### What each task needs

| Task | Command | Needs | Check |
|---|---|---|---|
| Backend tests | `"$HA_MENU_DEV/venv/bin/python" -m pytest -q tests` | The venv of `dev/setup.sh`: Python 3.14.2 or later, `homeassistant` and `pytest-homeassistant` of `HA_VERSION` | `--task tests` |
| Panel tests | `node --test tests_js/*.test.mjs` | Node.js 24 | `--task tests` |
| Watch app tests | `npm test` in `watch-app/app` | `npm ci` in `watch-app/app` | `--task tests` |
| Watch app build | `npx zeus build` in `watch-app/app` | `npm ci` in `watch-app/app`, network access (it gets the device list). No `zeus login` | `--task tests` |
| Test HA, end to end | `dev/hass.sh start`, `dev/e2e/all.sh` | `dev/setup.sh` done; Chrome for the panel part | `--task test-ha` |
| Pictures of the manual | `"$HA_MENU_DEV/venv/bin/python" dev/docs/panel_shots.py` | The test HA, Chrome | `--task test-ha` |
| Spec page | `python3 -I watch-app/tools/spec_page.py` | The Python modules `markdown` and `fontTools` | `--task spec` |
| Install on a watch | `python3 -I watch-app/tools/deploy.py` | `npm ci` in `watch-app/app`, `zeus login`, Bridge on in the Zepp App | `--task watch --bridge` |
| Publish the review pages | The skill [reviewing-ha-app-changes](../.claude/skills/reviewing-ha-app-changes/SKILL.md), [CLAUDE.md](../CLAUDE.md), "Design artefact" | Optional: `HA_MENU_SPEC_ARTIFACT`, `HA_MENU_DESIGN_ARTIFACT`, `HA_MENU_STORE_ARTIFACT`. Without them the pages stay local | all tasks |

Only the install on a watch needs a `zeus login`. The tests, the build, the test HA and the spec page work without it. `npx zeus build` prints a long license notice first.

The Python scripts that use Playwright need the venv of `dev/setup.sh`, not the system Python: [e2e/panel.py](./e2e/panel.py), [pw/](./pw/), [panel-checks/](./panel-checks/) and [docs/panel_shots.py](./docs/panel_shots.py). Run them with `"$HA_MENU_DEV/venv/bin/python"`. `dev/e2e/all.sh` does this.

Run times on a fresh machine (an empty uv cache): `dev/setup.sh` about 1.5 min, `dev/e2e/all.sh` about 4.5 min.

[check_setup.py](./check_setup.py) prints `[ok]`, `[missing] ... fix: ...`, `[optional]` and `[note]` lines. Its exit code is 0 when the task has no `[missing]` line. It changes nothing and never prints a token or a login. When the test HA runs, `--task test-ha` sends GET requests to it on `127.0.0.1`: it checks that the demo entities are there. Without `--bridge`, no request leaves this machine.

### Settings

| Variable | Default | What |
|---|---|---|
| `HA_MENU_DEV` | `~/.cache/zepp-ha-menu` | The state folder: the venv, the test HA, the tokens, the logs, the screenshots, `installed.rev`. An absolute path. |
| `HA_MENU_PORT` | `8123` | The port of the test HA. Another `HA_MENU_DEV` with another port is a second test HA next to the first one. |
| `HA_VERSION` | the value in [setup.sh](./setup.sh) | The HA version of the venv and the test HA. |
| `HA_MENU_MIN_FREE_GB` | `3` | The free disk (GB) that a first `dev/setup.sh` needs in `$HA_MENU_DEV`. `0`: no check, for example when the uv cache on the same disk already has the packages (uv then links them). |
| `HA_MENU_SPEC_ARTIFACT` | not set | The slug of the artefact of the spec page. Not set or empty: the page stays local. |
| `HA_MENU_DESIGN_ARTIFACT` | not set | The slug of the artefact of the design boards. Not set or empty: the boards stay in the repository. |
| `HA_MENU_STORE_ARTIFACT` | not set | The slug of the artefact of the store page, with a tab for each release. Not set or empty: the page stays local. |

For Claude Code, put them in `.claude/settings.local.json` (gitignored), key `env`. To start, copy [../.claude/settings.local.json.example](../.claude/settings.local.json.example) to that name. Then put your own absolute path into `HA_MENU_DEV`, or remove that line to use the default. Leave a slug empty if you have no artefact. A value there goes to the Claude Code sessions, not to your shell: export the same values in the shell, or run the scripts from a session.

### What setup.sh does

[setup.sh](./setup.sh) is idempotent: run it from zero, or to repair. Before a first setup (no venv with HA yet), it checks the free disk (`HA_MENU_MIN_FREE_GB`).

1. It installs uv and Python 3.14. HA 2026.11 needs Python 3.14.2 or later.
2. It makes the venv with `pytest-homeassistant==$HA_VERSION`, which pins `homeassistant` to the same version. It also installs the frontend, numpy (for the demo camera) and Playwright. Then it installs the requirements of the HA camera integration, at the version that this HA names: `PyTurboJPEG` for the demo camera. HA installs them itself when it starts, and can be too late: then the demo integration does not load, and the e2e checks fail with no demo entities.
3. It writes the test HA config from [hass-config/configuration.yaml](./hass-config/configuration.yaml), with the demo devices, a script and helpers. It links `ha_menu` from this repository, and marks the onboarding done except its user step.
4. It starts the test HA on `127.0.0.1:$HA_MENU_PORT`. The user step of the onboarding makes the user `admin` / `admin-test-pass` (display name `Admin`), and HA makes it the owner ("Make a watch token" needs an owner). It gets an admin token into `$HA_MENU_DEV/test-token`, and adds the `ha_menu` entry: the config flow and its empty form. Then it waits for `ha_menu` and for the demo entity `sensor.outside_temperature`. It stops with an error when a step fails.
5. It runs `npm ci` in `watch-app/app` when `node_modules` does not match `package.json`.

The HA log of the test HA has the error `Error loading libturbojpeg; Camera snapshot performance will be sub-optimal` when the OS library `libturbojpeg` is not there. This error does no harm: only the snapshots of the demo camera are slower. The test HA needs no OS package. An error `Error setting up entry Demo for demo` is a real problem: run `python3 -I dev/check_setup.py --task test-ha`.

The e2e checks read the display name of this user from the test HA, so an older state folder with the name `admin` also passes. A state folder of an older `setup.sh` has a user `admin` that is not the owner: `setup.sh` makes it the owner in `.storage/auth`, with one restart.

Keep `HA_VERSION` the same as the HA version that you test against. [tests.yaml](../.github/workflows/tests.yaml) has the same value, and [test_ci.py](../tests/test_ci.py) fails when they differ. The version of an HA is in `/config/.HA_VERSION` on the HA host.

## Files

| Path | What |
|---|---|
| [check_setup.py](./check_setup.py) | The setup check (above). |
| [setup.sh](./setup.sh) | Builds the environment (above). |
| [ha_setup.py](./ha_setup.py) | The HA steps of `setup.sh`: the owner through the onboarding, the guard (the HA on the port uses `$HA_MENU_DEV`), the owner repair, the `ha_menu` entry, the wait for `/api/ha_menu/info` and for the demo entities. |
| [hass.sh](./hass.sh) | `start`, `stop`, `restart`, `status` of the test HA on `127.0.0.1:$HA_MENU_PORT`. It has a PID file, and a PID counts only when its process is the test HA of `$HA_MENU_DEV` (a stale file can name another process). It refuses to start when another server uses the port. Do not use `pkill -f hass`: the pattern also matches the shell that runs it. |
| [http_port.py](./http_port.py) | Sets the port of a test HA in its `.storage/http`. `hass.sh` runs it before each start. |
| [test_token.py](./test_token.py) | Gets a long-lived admin token through the login flow. Each token gets a new name, because HA refuses a second token with the same name. |
| [hass-config/](./hass-config/) | The test HA config. It has no `http:` block: HA 2026.11 reverts an HTTP config change that nobody confirms within 5 min. The port goes into `.storage/http` (`HA_MENU_PORT`). |
| [e2e/all.sh](./e2e/all.sh) | The end-to-end run: the phone code against the real test HA, the panel in Chrome, the phone code again, and a scan of the HA log. Output goes to `$HA_MENU_DEV/e2e-out/`, screenshots to `$HA_MENU_DEV/shots/e2e/`. It stops at the start when the HA on `127.0.0.1:$HA_MENU_PORT` does not use `$HA_MENU_DEV/hass-config`, and when `/api/ha_menu/info` does not answer in 60 s. |
| [e2e/run.mjs](./e2e/run.mjs) | The phone part: the real Side Service handler of `watch-app/app` under node. It checks each endpoint, each item type, the errors, the replay and the guard. It prints a pass and fail table. |
| [e2e/panel.py](./e2e/panel.py) | The panel part: Playwright with `/usr/bin/google-chrome`, each tab, each item type, save, conflict, the import of a changed export file, "Import from a URL" (with `page.route`: the diff, HTTP 404, the refusal of another file), the import note for the removed field `emoji_marks`, the save warning `emoji` in the banner, token, no console errors. It makes the area `E2E panel room` and deletes it at the end. It also deletes the area that a stopped run left. |
| [e2e/menu_e2e.json](./e2e/menu_e2e.json) | A menu with every item type, on the demo entities. |
| [pw/](./pw/) | Playwright helpers (`halogin.py` logs in) and `mock_all.py`, the panel run on the mock page. All test HAs of `setup.sh` have the same login, so `halogin.py` first checks that the HA on `127.0.0.1:$HA_MENU_PORT` uses `$HA_MENU_DEV/hass-config`, and stops if not. `e2e/panel.py` and `panel-checks/` log in with it. |
| [mock/](./mock/) | The panel with a mocked `hass`, no HA needed: from the repository root, run `dev/mock/serve.sh`, then `"$HA_MENU_DEV/venv/bin/python" dev/pw/mock_all.py`. `mock/frontend` is a link to the panel files. |
| [docs/panel_shots.py](./docs/panel_shots.py) | The screenshots of the panel for the user manual, on the test HA with the sample menu [docs/menu_docs.json](./docs/menu_docs.json). It stops when the HA on `127.0.0.1:$HA_MENU_PORT` does not use `$HA_MENU_DEV/hass-config`. Output: `$HA_MENU_DEV/shots/docs/`; `--write` copies them to [../docs/images/](../docs/images/). Look at each picture before a commit. |
| [panel-checks/](./panel-checks/) | Extra panel checks on the test HA: contrast, drag order, keyboard, gaps, narrow width. |

## Test commands

Run them from the repository root, with `HA_MENU_DEV` set (default `~/.cache/zepp-ha-menu`), and `HA_MENU_PORT` if the test HA does not use 8123.

```sh
"$HA_MENU_DEV/venv/bin/python" -m pytest -q tests     # backend
node --test tests_js/*.test.mjs                         # panel units
(cd watch-app/app && npm test && npx zeus build)        # watch app
dev/e2e/all.sh                                          # end to end
```

## CI

GitHub Actions runs the tests with no test HA and no secret:

| Workflow | When | What |
|---|---|---|
| [tests.yaml](../.github/workflows/tests.yaml) | Each push to `main`, each pull request | The backend, panel and watch app suites, each in its own job, with fixed versions of HA, Python and Node.js |
| [ha-next.yaml](../.github/workflows/ha-next.yaml) | Monday and Thursday | The backend suite on the newest HA of PyPI, also a beta. A failure does not block anything. Look at the log, and correct the integration before that HA comes out |
| [validate.yaml](../.github/workflows/validate.yaml) | Each push, each pull request, each day | The HACS check and hassfest |

`npx zeus build` and `dev/e2e/all.sh` do not run in CI. Run them here before a release.

When you change `HA_VERSION` in [setup.sh](./setup.sh), change it in `tests.yaml` too. GitHub stops the two schedules of a public repository after 60 days with no activity. To start them again, open the workflow on the tab Actions and select **Enable workflow**.

## Release

A release is a GitHub release of an annotated tag `vX.Y.Z`. The Marketplace (HACS) of each user shows it as an update. The maintainer decides when to push and when to release.

1. Set the versions, and commit them as `chore: release X.Y.Z`:
   - The integration, each time: `version` in [../custom_components/ha_menu/manifest.json](../custom_components/ha_menu/manifest.json) and `INTEGRATION_VERSION` in [../custom_components/ha_menu/const.py](../custom_components/ha_menu/const.py), both `X.Y.Z`.
   - The watch app, when `git diff --stat <last release tag> -- watch-app/app` shows a change: in [../watch-app/app/app.json](../watch-app/app/app.json) `version.name` is `X.Y.Z` and `version.code` is the old code plus 1. `APP_VERSION` and `APP_BUILD` in [../watch-app/app/shared/ctx.js](../watch-app/app/shared/ctx.js) have the same 2 values. Also write what is new in the part "New in X.Y.Z" of [../watch-app/store/en-US.md](../watch-app/store/en-US.md) and [../watch-app/store/sk-SK.md](../watch-app/store/sk-SK.md): a test fails with the text of another version. With no change, leave all of these as they are.
2. Run all the tests ("Test commands" above).
3. Push `main`, then wait until the workflows Tests and Validate are green for this commit:
   ```sh
   git push origin main
   gh run list --commit "$(git rev-parse HEAD)"
   ```
   Then tag the commit, and push only that tag, by its name:
   ```sh
   git tag -a vX.Y.Z -m "HA Menu X.Y.Z"
   git push origin vX.Y.Z
   ```
   Never use `git push --tags` or `git push --follow-tags`: they also push the local tag `ha-app-approved`.
4. Make the GitHub release of the pushed tag. `--verify-tag` stops when the tag is not on GitHub, so the command never makes a new tag:
   ```sh
   gh release create vX.Y.Z --verify-tag --title "HA Menu X.Y.Z" --notes-file <notes file>
   ```
   If the watch app changed, the workflow "Store package" ([../.github/workflows/store.yaml](../.github/workflows/store.yaml)) then attaches 2 files to the release: `HA_Menu-X.Y.Z.zab`, and `HA_Menu-store-X.Y.Z.zip` with the files of the store form. It stops when `app.json` does not have the version of the tag. Upload them in the Zepp Console ([../watch-app/store/README.md](../watch-app/store/README.md)). A release of the integration only needs no store upload. To make the files again: `gh workflow run store.yaml -f tag=vX.Y.Z`.
5. If the watch app changed, add the tab of the release to the store page: [../watch-app/store/README.md](../watch-app/store/README.md), "The page of all releases".
6. If the spec of the release is the approved spec, move the local tag `ha-app-approved` to the release:
   ```sh
   git tag -f -a ha-app-approved -m "approved: the spec of release vX.Y.Z" "vX.Y.Z^{commit}"
   ```
   The tag stays local. A fresh clone does the same once, with the latest release.

A user gets the update in HA: Settings, Marketplace, HA Menu, the menu at the top right, Refresh, then the update. Then a restart of HA. The steps for users are in [../docs/03-install.md](../docs/03-install.md), "Update".
