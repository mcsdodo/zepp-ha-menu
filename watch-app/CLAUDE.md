# HA Menu watch app

A Zepp OS mini app for 13 Amazfit watches with a round 480 x 480 screen, with the T-Rex 3 Pro (48mm) as the reference watch: a Home Assistant menu. The menu is in HA: the custom integration HA Menu ([../](../)) keeps it, renders its states and runs its actions. Read [README.md](./README.md) first. The status of each feature is in the spec, so on the spec page.

# Specification page

[tools/spec_page.py](./tools/spec_page.py) makes the specification page: use cases, screens, designs, architecture, open questions, and the status of each feature. The page is for showing only. The source of truth is in this repository:

- [spec/SPEC.md](./spec/SPEC.md): the text. The markers `<!-- hero -->`, `<!-- screens -->` and `<!-- arch -->` show where the script puts the pictures.
- [spec/screens.json](./spec/screens.json): the screen mockups (rows, states, texts).
- [tools/spec_page.py](./tools/spec_page.py): draws the screens in SVG and writes the page.

Do not edit the page by hand: the next build replaces it. A change goes through a review on the page before code: proposal, approval, code, status. Use the skill [reviewing-ha-app-changes](../.claude/skills/reviewing-ha-app-changes/SKILL.md). The local tag `ha-app-approved` marks the last approved spec; `--compare ha-app-approved` shows the rest as "Proposed changes". The tag stays local: never push it. A fresh clone does not have it: tag the commit of the latest release (the public `main` at the last release) with `git tag -a ha-app-approved -m "approved: the spec of release vX.Y.Z" "vX.Y.Z^{commit}"`. Without the tag, `--compare ha-app-approved` stops with a message, and the page with no `--compare` still works.

To make the page (run from the repository root): `python3 -I watch-app/tools/spec_page.py [--compare ha-app-approved] [OUT.html]`. The default OUT is `$HA_MENU_DEV/spec.html`. The page is published to an artefact only when `HA_MENU_SPEC_ARTIFACT` is set (the review skill has the steps).

To check the page at phone width, do not use `google-chrome --headless --window-size=400,...`: headless Chrome has a minimum viewport of 500 px and cuts the screenshot at 400. Load the page in a 400 px wide `<iframe>` instead.

# Doc rules

[tests/docs.test.mjs](./tests/docs.test.mjs) checks a part of these rules: no dates, no "changed from" notes, only the 3 status words in the spec, no broken relative links, and code comments that cite a heading of SPEC.md or platform.md that exists. It runs with `npm test` in [app/](./app/). Check the other rules yourself.

1. The status of a feature is only in [spec/](./spec/) (SPEC.md and screens.json), so only on the spec page. Other files link to the spec. They do not state a status or an install date.
2. A doc states the rule or the fact that is true now. Do not write dates (YYYY-MM-DD). Do not write history notes, for example "changed from X", "decided on a date", "checked on a date", "found on the watch on a date". Git history and tag messages keep the history. A source label without a date stays: "read", "summary", "inferred", "docs", "seen on the watch", "seen in the simulator".
3. When an open question has an answer, delete the question. Write the answer in the body of the spec as a fact.
4. The status words are:
   - `planned`: approved, no code yet.
   - `built`: in the code, the tests pass, on the watch. The maintainer did not check it yet.
   - `verified`: the maintainer saw it work on the watch.

   An idea that is not approved does not go on the spec.
5. A proposal on the spec page is for design and use cases only: the screens, and the SPEC.md sections that say what the operator sees or does. Documentation is never a proposal: the README, the manual in `docs/`, [platform.md](./platform.md), [DESIGN.md](../DESIGN.md), and the documentation sections of SPEC.md (the top text, "Goal", "Architecture", "Milestones", "Not in scope", "Open questions"). Commit a documentation edit directly. `tools/spec_page.py --compare` does not list a change in these sections (`DOC_SECTIONS`).

# Rules

- [platform.md](./platform.md) holds the facts about the watch, Zepp OS, the Zepp App and HA that the design and the code depend on. Each fact has a source label (defined at the top of the file) and no date.
- The contracts between the watch app, the Side Service and the integration (endpoints, fields, error codes, texts) are in [../DESIGN.md](../DESIGN.md), sections 4 to 8. If DESIGN.md and [spec/SPEC.md](./spec/SPEC.md) disagree, DESIGN.md wins.
- Never test against a live Home Assistant: the menu can open a door or move a garage. Tests use the local mocks of [tests/](./tests/) or the test HA of [../dev/](../dev/README.md). Never put a token in the repository, a log or the app source.
- In the simulator, use the fake HA ([tests/sim_mock.mjs](./tests/sim_mock.mjs)) on the LAN address of the machine that runs it, not `127.0.0.1`: the Side Service of the simulator cannot reach `127.0.0.1` of another computer. Run one `zeus dev` only. Steps and the facts seen in the simulator: [app/README.md](./app/README.md), "Simulator".
- The open-source apps ZeppOS-zhue and ZeppOS-HTTP-Buttons (giovaboy) have an MIT licence. Use them only as a pattern (the keys follow them), do not copy code.
