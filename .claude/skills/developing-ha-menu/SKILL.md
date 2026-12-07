---
name: developing-ha-menu
description: Use when you build, test or review the HA Menu integration (custom_components/ha_menu, the Home Assistant custom integration and its panel) together with the HA Menu watch app (watch-app/), or when the maintainer asks to "set up the dev environment", "run the e2e", "run the tests", "start the test HA", or to run a multi-agent workflow for HA Menu. For a spec change use reviewing-ha-app-changes.
---

# Developing HA Menu

HA Menu has 2 parts that change together: the `ha_menu` integration in [custom_components/ha_menu/](../../../custom_components/ha_menu/) (backend and panel) and the watch app in [watch-app/](../../../watch-app/). The binding design is [DESIGN.md](../../../DESIGN.md). The watch spec is [watch-app/spec/SPEC.md](../../../watch-app/spec/SPEC.md). The harness is [dev/](../../../dev/README.md).

Run all commands from the repository root. The state folder is `$HA_MENU_DEV` (default `~/.cache/zepp-ha-menu`): the venv, the test HA config and data, the tokens, the logs and the screenshots. Never put them in the repository.

## The loop

0. **Setup check.** Run [dev/check_setup.py](../../../dev/check_setup.py): `python3 -I dev/check_setup.py --task tests`. For the test HA and the end to end, run it again with `--task test-ha`. If it prints a `[missing]` line, stop and give the maintainer the line and its fix. A fresh clone runs `dev/setup.sh` first ([dev/README.md](../../../dev/README.md), "Set up for development").
1. **Proposal first.** If the maintainer sees the change or a behavior changes, update DESIGN.md and SPEC.md, and show the spec page with `--compare ha-app-approved` (skill [reviewing-ha-app-changes](../reviewing-ha-app-changes/SKILL.md)). The tag is local, so a fresh clone does not have it: tag the commit of the latest release (the public `main` at the last release) as `ha-app-approved`. That skill has the command. A request that names the change and says "build it" approves that change, not your own choices: list them.
2. **Environment.** Run `dev/setup.sh`. It is idempotent. The test HA is on `127.0.0.1:$HA_MENU_PORT` (default 8123), and its state is in `$HA_MENU_DEV`. Start and stop it with `dev/hass.sh start|stop|status`. For a second test HA next to the first one, give it another `HA_MENU_DEV` and another `HA_MENU_PORT`.
3. **Build with tests.** Run the 4 suites of [dev/README.md](../../../dev/README.md), "Test commands". All must pass before a commit. Commit by path.
4. **End to end.** Run `dev/e2e/all.sh`. It needs the test HA running.
5. **Big work.** Run a multi-agent workflow only when the maintainer asks for one. Keep these rules: a separate folder for each parallel track, one owner of the test HA restarts, commit by path, never a live HA.
6. **Install.** Integration first, then the watch app. The steps for a user are in [README.md](../../../README.md), "Install". The watch app goes on a watch with the skill [deploying-ha-app](../deploying-ha-app/SKILL.md). An install on a real HA is not part of this skill. If `CLAUDE.local.md` names a deploy procedure, follow it. Each step that writes to a real HA needs the explicit yes of its owner.
7. **Status.** After the maintainer checks it on the watch, set `built` or `verified` in the spec, and publish the spec page (skill reviewing-ha-app-changes).

## Rules

- Never run a test against a live HA. Tests use the test HA of [dev/](../../../dev/README.md) or the mocks of the tests. A tap on a real HA can open a door or move a garage.
- In the simulator, use the fake HA [watch-app/tests/sim_mock.mjs](../../../watch-app/tests/sim_mock.mjs), never a real HA ([watch-app/app/README.md](../../../watch-app/app/README.md), "Simulator").
- Never put a token in the repository, a log or the app source. Never print a token.
- Agent logs, research output and screenshots go to `$HA_MENU_DEV`, not into the repository.

## Red flags

| Thought | Do instead |
|---|---|
| "A quick check of a tap on a real HA" | Never. Use the test HA or the fake HA. |
| "Restart the real HA, it is only a minute" | Not in this skill. Ask the owner of that HA first. |
| "pkill -f hass" | `dev/hass.sh stop`: the pattern also matches your own shell. |
| "Put the harness output next to the scripts" | Output goes to `$HA_MENU_DEV`. |
| "A new test HA port in configuration.yaml" | No `http:` block: HA 2026.11 reverts it after 5 min. Set `HA_MENU_PORT`: `dev/hass.sh` puts the port in `.storage/http`. |
| "The test HA on 8123 is busy, so I use it" | It can be another session's test HA. Use your own `HA_MENU_DEV` and `HA_MENU_PORT`. `dev/hass.sh start` refuses a port in use. |
