---
name: deploying-ha-app
description: Use when the maintainer asks to install, deploy, push or "put on the watch" the HA Menu watch app (watch-app/app), asks for a watch screenshot or the watch log of HA Menu, or asks if the phone bridge is up. Also use when zeus bridge says "No connectable online App or Simulator.". Not for the integration on a Home Assistant: see developing-ha-menu.
---

# Deploying the HA Menu watch app

[watch-app/tools/deploy.py](../../../watch-app/tools/deploy.py) does the checks, the install through the Developer Bridge of the Zeus CLI, the watch screenshot and the watch log. Do not drive `zeus bridge` by hand: it is an interactive shell and fails without a terminal. The bridge code is in [bridge.py](../../../watch-app/tools/bridge.py).

If `CLAUDE.local.md` exists, read it first: it has the maintainer's own facts (the account, the phone client, the state folder). They do not go into this repository.

**The bridge is not a network link between this machine and the phone.** The CLI, the Zepp App and the simulator each connect out to a Zepp cloud relay. The relay puts the clients of one Zepp account in one room. "No connectable online App or Simulator." means: the room has no phone app and no simulator. It is not a network fault.

## Steps

Run all commands from the repository root.

1. Check the setup with [dev/check_setup.py](../../../dev/check_setup.py):
   ```sh
   python3 -I dev/check_setup.py --task watch
   ```
   If it prints a `[missing]` line, stop. Give the maintainer the line and its fix. A `zeus login` is for the maintainer to do (`cd watch-app/app && npx zeus login --no-browser`; on a machine with a browser, without `--no-browser`): never ask for the password.
2. Check the bridge room. This installs nothing:
   ```sh
   python3 -I watch-app/tools/deploy.py --check
   ```
3. Read each `[FAIL]` line, and do what the table below says. Stop at a failed check.
4. Install:
   ```sh
   python3 -I watch-app/tools/deploy.py
   ```
   It installs to the one phone app in the room. A `simulator` client is not chosen. With more than one phone in the room, add `--client NAME` (a name from step 2).
5. If the script wrote a watch screenshot, look at it with the Read tool. After an install the watch often shows the watch face, not the app. To get a screenshot of the app, ask the maintainer to open HA Menu, then take a screenshot only (no install):
   ```sh
   python3 -I watch-app/tools/deploy.py --screenshot
   ```

## Options

| Option | What |
|---|---|
| `--check` | The checks and the bridge room only. No install. |
| `--client NAME` | Install to this client of the room. |
| `--allow-dirty` | Also install uncommitted changes in `watch-app/app/`. Use it only when the maintainer asks: another session can have work in progress there. |
| `--screenshot` | A watch screenshot only, no install. |
| `--as ID` | Also copy the screenshot to `watch-app/spec/shots/ID.png`, the picture of screen ID on the spec page. ID must be in [screens.json](../../../watch-app/spec/screens.json). It works with `--screenshot` and with an install, not with `--check`. |
| `--log SECONDS` | Install, then keep the bridge session open for SECONDS and record the watch log. While it runs, `touch "${HA_MENU_DEV:-$HOME/.cache/zepp-ha-menu}/shot-now"` takes a screenshot. |
| `--device NAME` | The device name of the Zeus CLI. Default: `Amazfit T-Rex 3 Pro (48mm)`. |

Exit codes: 0 installed (or `--check` passed), 1 a check failed or a wrong option, 2 the bridge failed.

## The watch log

The bridge shows the watch log (the `console.log` lines of the app and its errors) only for an app that the same bridge session installed. A session that only connects shows pings. So, to read the log:

1. Run `python3 -I watch-app/tools/deploy.py --log 300` in the background.
2. Ask the maintainer to use the app on the watch, and to keep the Zepp App open on the phone.
3. For a screenshot of a short screen (for example a confirm), run `touch "${HA_MENU_DEV:-$HOME/.cache/zepp-ha-menu}/shot-now"` while the session is open. A `--screenshot` run comes too late: it connects first.
4. Read `$HA_MENU_DEV/watchlog-<time>.txt`: the terminal, then the relay messages.

The session ends with the bridge command `exit`, never with a kill. After a kill, the phone app can leave the room until Bridge is turned off and on. Do not stop the script with `kill -9`. A plain `kill` (SIGTERM), a closed terminal (SIGHUP) or Ctrl-C ends it with `exit`.

## What the output means

| Line | Meaning | Do |
|---|---|---|
| `[FAIL] no zeus in .../node_modules` | No `npm ci` in `watch-app/app` | `cd watch-app/app && npm ci` |
| `[FAIL] zeus is not logged in` | No CLI login | The maintainer runs `cd watch-app/app && npx zeus login --no-browser` (it prints a login URL; on a machine with a browser, without `--no-browser`) |
| `[FAIL] uncommitted changes in watch-app/app/` | The build uses the working tree | Do not install. Ask the maintainer: commit, or `--allow-dirty` |
| `[note] zeus dev rewrites watch-app/app/.gitignore` after that line | `zeus dev` rewrites `.gitignore` with its default list, which ignores the tracked `package-lock.json` | Do not commit it. Restore it: `git checkout -- watch-app/app/.gitignore`. Each start of `zeus dev` writes it again |
| `[FAIL] a JWT-like string ... is in the source` | A token in the app source | Remove it. The HA token goes into the Settings App on the phone only |
| `[info] no client in the room of ..., next relay address` | Normal. Each address of the relay host has its own room, and DNS gives a random one | Nothing |
| Only `name='CLI' ... (this CLI)`, then `[FAIL] no phone app and no simulator in the room` | The phone app is not in the room of this login | Ask the maintainer to compare the account ID in the Zepp App (Profile) with the `userID` of the first line. Different: log in the CLI again with the account of the app. Same: Zepp App, Profile, the watch, Developer Mode, turn Bridge off and on. Then run `--check` again |
| `name='simulator' type=debug` | The simulator is in the room | The script does not choose it unless `--client simulator` |
| `[FAIL] cannot choose a client` | More than one phone in the room | Run again with `--client NAME` |
| `[FAIL] connect: 1006: Client already bound` | Another bridge session holds the phone | Wait until it ends, then run again |
| `[ok] installed on the watch through ...` | The relay reported success | Look at the screenshot |
| `[FAIL] install: ...` | No success in 300 s, or an error | Give the maintainer the `[relay]` lines and the log paths |
| `[FAIL] install: the bridge session ended`, `[FAIL] no screenshot: the bridge session ended`, `[FAIL] the bridge session ended after N of M s` | `zeus bridge` ended in the middle. With `--log`, the watch log has only the part before the end, and the exit code is 2 | Read the `bridge-*.log` that the line names. Run `--check`, then run again |
| `[note] zeus bridge (pid N) did not end in 20 s after exit` | The CLI did not end | If the phone app leaves the room, turn Bridge off and on |

## Files

All in `$HA_MENU_DEV` (default `~/.cache/zepp-ha-menu`), never in `watch-app/app/` (`zeus dev` rebuilds on each file there):

- `bridge-<time>.log`: the terminal. `bridge-ws-<time>.log`: the relay messages.
- `watch-<time>.png`: the screenshots. `watchlog-<time>.txt`: the `--log` record.
- `installed.rev`: the commit on the watch (`<commit>[+dirty] <time>`), written after each install that the relay confirmed.

## Rules

- After the install, the app on the watch uses the HA that the maintainer set in the Settings App: often a real home. Agents never test taps on a real HA: a tap can open a door. The maintainer tests the taps.
- The watch shows the real menu and its states. Check each screenshot for personal data before you commit it (`--as` writes into the repository).
- Never put a token in the repository, a log or the app source. Never print a token.
