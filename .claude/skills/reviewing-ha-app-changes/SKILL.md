---
name: reviewing-ha-app-changes
description: Use when the maintainer asks for anything new or different in HA Menu (the watch app or the HA page) - a screen, a row, a confirm, a text, a key, a setting - or says "build it", "implement it", "put it on the watch", "ok", "approved", "wrap it up", or when HA Menu code is built or installed and the spec page must show it. Also use for a change request with a deadline ("before I leave").
---

# Reviewing a change to HA Menu

## Overview

The spec in [watch-app/spec/](../../../watch-app/spec/) is the plan, and the spec page shows it to the maintainer. The maintainer approves a change from the page, not from code. Every change goes in this order:

**spec, then page, then approval, then code, then status, then page again.**

The tag `ha-app-approved` marks the last spec that the maintainer approved. The tag moves only at an approval. `--compare ha-app-approved` shows what is not approved yet. It does not show a status change or a new screenshot. The tag is local: never push it. Push release tags by name only.

**A fresh clone has no `ha-app-approved`.** `spec_page.py --compare ha-app-approved` then stops with a message. Tag the commit of the latest release (the public `main` at the last release): `git tag -a ha-app-approved -m "approved: the spec of release vX.Y.Z" "vX.Y.Z^{commit}"`. Without the tag, `spec_page.py` with no `--compare` still makes the page.

**Statuses:** `planned` (approved, no code yet), `built` (in the code, the tests pass, on the watch, the maintainer did not check it yet), `verified` (the maintainer saw it work on the watch). Code that runs only in the simulator is not `built`. An idea that the maintainer did not approve does not go into the spec.

## Setup check

Run [dev/check_setup.py](../../../dev/check_setup.py) first: `python3 -I dev/check_setup.py --task spec`, and `--task tests` before the code. If it prints a `[missing]` line, stop and give the maintainer the line and its fix. The `[optional]` lines of the artefacts tell if the page is published or stays local.

## The spec page

Run all commands from the repository root. [spec_page.py](../../../watch-app/tools/spec_page.py) writes the page to `$HA_MENU_DEV/spec.html` (default `~/.cache/zepp-ha-menu/spec.html`). `--out <dir>` also writes `<dir>/index.html`: use the session scratchpad, because `publish_files` attaches only files from folders that the session can read.

The slug of the spec artefact is in the env variable `HA_MENU_SPEC_ARTIFACT` (set it in `.claude/settings.local.json`, key `env`). Check it with `echo "$HA_MENU_SPEC_ARTIFACT"`.

**To publish**, when `HA_MENU_SPEC_ARTIFACT` is set:

1. `python3 -I watch-app/tools/spec_page.py [--compare ha-app-approved] --out <scratchpad dir>`.
2. Call `get_artifact` with the slug in `$HA_MENU_SPEC_ARTIFACT` (the UUID, not the short id of the URL). It gives `base_version`.
3. Call `publish_files` with `as: index.html`, the path of `<scratchpad dir>/index.html`, the slug and `base_version`.

**If `HA_MENU_SPEC_ARTIFACT` is not set or empty**, do not publish:

1. Build the page as in step 1. It goes to `$HA_MENU_DEV/spec.html` and to `<scratchpad dir>/index.html`.
2. Do not call `get_artifact` or `publish_files`. Do not make a new artefact.
3. Tell the maintainer the path of the page, and that the review page is local only. If they have an artefact, they set its slug in `.claude/settings.local.json`.
4. Continue the loop. The approval comes from the maintainer who reads the local page.

In the steps below, "publish" means these steps: the publish when the slug is set, else the local page.

## Steps

1. **Propose.** Edit [SPEC.md](../../../watch-app/spec/SPEC.md) and [screens.json](../../../watch-app/spec/screens.json): the text, the rules and the picture of each screen that changes. If [spec_page.py](../../../watch-app/tools/spec_page.py) cannot draw the new design, add the drawing first. A screen whose picture shows the old design is a wrong spec. Doc rules ([watch-app/CLAUDE.md](../../../watch-app/CLAUDE.md), "Doc rules"):
   - Write the rule that is true now. Do not write dates, notes of the form "changed from X", or "decided by the maintainer" with a date. History goes into the commit message and the tag message.
   - If an open question has an answer, delete the question. Write the answer into the body as a fact.
2. **Test and commit by path.** Run `npm test --prefix watch-app/app`: [docs.test.mjs](../../../watch-app/tests/docs.test.mjs) checks the doc rules. Read `git status` first: another session can work in this tree. Write `PROPOSED, not approved by the maintainer yet.` in the commit body.
3. **Show.** Build with the compare section, look at it, publish it:
   ```sh
   python3 -I watch-app/tools/spec_page.py --compare ha-app-approved --out <scratchpad dir>
   ```
   - The section "Proposed changes" must show your change. A mockup shows only rows 1 to 4: put a changed row in the first 4, or the picture does not show it.
4. **Stop.** Send the link with `#proposed-changes` (or the path of the local page), the changes in one list, and the choices that you made and the maintainer did not name (times, positions, texts) in a second list. Do not write code.

**Only design and use cases are proposals.** The section "Proposed changes" shows the screens, and the SPEC.md sections that say what the operator sees or does. Documentation never goes there: the README, the manual, platform.md, DESIGN.md, and the documentation sections of SPEC.md (the top text, "Goal", "Architecture", "Milestones", "Not in scope", "Open questions"). `spec_page.py --compare` does not list those sections ([watch-app/CLAUDE.md](../../../watch-app/CLAUDE.md), "Doc rules", rule 5). A change that has a design part and a documentation part is a proposal for the design part only; commit the documentation part directly, and do not list it in your report as a proposed change.

**Only product changes are proposals.** The spec page is about the product, not about the work. A spec edit that does not change what the app does or how it looks (wording, structure, a moved section, a doc rule) is not a proposal. Do not show it under "Proposed changes". Run the tests, commit it by path, move the tag (`-m "editorial YYYY-MM-DD: <change>"`), and publish without `--compare`. If a product proposal is open at the same time, commit the editorial edit, but do not move the tag until the maintainer answers the proposal.

**One open proposal at a time.** The compare shows everything since the tag, and one "ok" approves all of it. If a second request that is not related comes while a proposal is open, finish the first. Or add the second to the page and tell the maintainer that one "ok" approves both.

## When the maintainer answers

| Answer | Do |
|---|---|
| Approved ("ok", "approved", "go ahead") | `git diff ha-app-approved HEAD -- watch-app/spec/`: it must hold only what the page showed, plus status changes, screenshots in `shots/` and edits of the documentation sections (the page does not show them, and they need no approval). Then `git tag -f -a ha-app-approved -m "approved YYYY-MM-DD: <change>"`. Publish without `--compare`. Then implement. |
| A new change ("also X", "a bit more") | Steps 1 to 4 again. The tag stays: the maintainer approved nothing yet. |
| Rejected | `git revert` the proposal commits. Publish without `--compare`. |

## Implement and update

1. Write only what the approved spec says. App code is in [watch-app/app/](../../../watch-app/app/). The integration is in [custom_components/ha_menu/](../../../custom_components/ha_menu/), and a change of a contract goes into [DESIGN.md](../../../DESIGN.md) first. Run the tests ([dev/README.md](../../../dev/README.md), "Test commands"), and commit the code by path.
2. Install the app on a watch with the skill [deploying-ha-app](../deploying-ha-app/SKILL.md), or in the simulator ([watch-app/app/README.md](../../../watch-app/app/README.md)). If `CLAUDE.local.md` names a deploy procedure, use it too.
3. When the code is on the watch, set `built` in SPEC.md and screens.json. Set `verified` only when the maintainer says that it works on the watch.
4. Ask the maintainer to open each built screen, and take its screenshot: a 480 x 480 PNG named `<screen id>.png` in `watch-app/spec/shots/`. `watch-app/tools/deploy.py --screenshot --as <screen id>` writes it. A simulator screenshot is OK.
5. Run `npm test --prefix watch-app/app`, commit by path, publish without `--compare`. A status change and a screenshot need no approval, and the tag does not move.
6. In the report, list the new `built` items: these are the things for the maintainer to check on the watch.

## A request with "build it" or a deadline

If the maintainer names the change and also asks to build or install it ("change X and put it on the watch, I leave at 19:00"), the request approves the change that it names. It does not approve your own choices. Do it in this order:

1. Steps 1 to 3 above: spec, commit, publish with `--compare`. This takes about 2 minutes. Do it before the code.
2. Write the code, build, install.
3. Send the link with `#proposed-changes`, and your own choices in a list. The tag stays until the maintainer answers. Then follow the table above.

## Red flags

| Thought | Do instead |
|---|---|
| "I publish the page after the install / if time permits / tomorrow" | Publish before the code. A session that ends takes the promise with it. |
| "The maintainer said no back-and-forth" | The page needs no answer before the build. Publish it and continue. |
| "spec_page.py cannot draw it, keep the old picture for now" | Change the drawing first. The page is the spec. |
| "Set it to built, the mockup follows later" | The status and the mockup in screens.json change in the same commit. A screenshot in `shots/` can follow. |
| "The maintainer approved, so my extra choices are approved too" | Only what the maintainer saw or named is approved. List your choices. |
| "No time to commit the proposal separately" | One `git commit` by path. The compare needs it. |
| "No artefact slug, so I make a new artefact" | Never. Build the page locally and give the path. |

## Common mistakes

- `--compare HEAD`: shows nothing. Always compare against `ha-app-approved`.
- A tag that also approves later work: check `git diff ha-app-approved HEAD -- watch-app/spec/` before you move it. Status changes and `shots/` in that diff are not a problem.
- A publish without `get_artifact` first: another session can publish too, and `base_version` then conflicts.
- A screenshot under the wrong name: the file name is the screen `id` in screens.json (`home.png`, not `sim-home.png`).
- `git push --tags` or `git push --follow-tags`: it pushes `ha-app-approved`. Push each release tag by name.
