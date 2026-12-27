# Rome USA: rules for every agent in this repo

## The goal

A strategy game at Rome: Total War 1 (Creative Assembly, 2004) quality, set on a map of five western states (California, Oregon, Washington, Nevada, Idaho) with four invented factions. Roman-era economics driven by real physical data (elevation, rivers, soils, ORBIS transport costs), real-time 3D battles. Solo vs AI for v1. Target devices: desktop browser first (Chrome and Safari, WebGL2), iPhone in landscape supported (Eric, Dec 5). WebGPU later.

Build order, from `ROADMAP.md`: (1) battle sandbox, (2) data pipeline, (3) campaign loop, (4) battles on campaign terrain, (5) AI factions and balance.

Original IP only. Game mechanics may follow RTW (morale, flanking, routing, fire at will). Names, art, UI layouts and music from RTW are off limits.

## Stack

- TypeScript (strict), Vite, Babylon.js (`@babylonjs/core`)
- Vitest for tests, `tsx` for QA scripts, Playwright for headless screenshots
- Cloudflare Worker serving `dist/` as static assets (`wrangler.toml`), production at `rome.versluys.us`; `worker/` handles only `/api/*` (the playtest survey route)
- GitHub Actions: CI and a preview URL on every PR, `wrangler deploy` on push to `main`

## Commands

```
npm run dev          # local dev server
npm run typecheck    # tsc --noEmit
npm test             # vitest: the merge gates in tests/gates/ plus unit tests
npm run build        # production build into dist/
npm run qa:balance -- <label> [battles]   # writes reports/balance/<label>.md
npm run qa:matchups -- <label> [battles]  # unit-vs-unit matrix; writes reports/matchups/<label>.md
                                          # --only=<unit>,<unit> --battles=N --max-seconds=S for small runs
npm run qa:visual -- <label>              # needs a built dist/; writes reports/visual/<label>/
```

## Who is who

| Agent | Writes only in | Definition |
|---|---|---|
| Eric (human) | `playtest/`, `lore/` drafts (not `lore/pitches/` or `lore/canon/`), issues labeled `feel` | |
| Lead / Integrator (main session) | anything; owns `CLAUDE.md`, `ROADMAP.md`, `src/shared/`, `tests/gates/`, `scripts/ci/`, `.github/`, `.claude/`, `docs/playtest/`, `docs/status/`, `wrangler.toml`, root config | this file |
| Unit Designer | `src/data/` (unit stats, costs, army lists), `docs/units/` | `.claude/agents/designer.md` |
| Sim | `src/sim/`, `tests/sim/`, `docs/sim-spec.md` | `.claude/agents/sim.md` |
| Render / UI | `src/render/` (except `style/`), `src/ui/`, `src/main.ts`, `index.html` | `.claude/agents/render.md` |
| QA / Balance | `reports/`, `scripts/qa/` | `.claude/agents/qa.md` |
| Art | `src/render/style/`, `assets/` | `.claude/agents/art.md` |
| Storyteller (active) | `lore/pitches/` | `.claude/agents/storyteller.md` |
| Data Pipeline (active from Dec 20) | `pipeline/`, `data/hex/` | `.claude/agents/pipeline.md` |
| Campaign (Phase 3) | `src/campaign/`, `tests/campaign/`, `docs/campaign-spec.md` | `.claude/agents/campaign.md` |
| Server (Phase 3) | `worker/`, `tests/worker/`, `src/saves/`, `tests/saves/`, `docs/server.md` | `.claude/agents/server.md` |
| Interface (Phase 3) | `src/screens/`, `tests/screens/`, `docs/screens/` | `.claude/agents/interface.md` |
| Sound Lead (Phase 6 session, active from Dec 22) | the Phase 6 parts of `ROADMAP.md` and `docs/status/`, sound briefings in `docs/playtest/`, sound rules and workflows | this file, "Sound (Phase 6)" |
| Sound Engineer (Phase 6) | `src/audio/`, `tests/audio/` | `.claude/agents/sound.md` |
| Sound Designer (Phase 6) | `assets/audio/`, `scripts/audio/`, `docs/audio/` | `.claude/agents/sound-design.md` |

Phase 1 (the battle sandbox) is done: Eric signed it off on Dec 22, 2026. Phase 2 (the map data) is done: he closed it the same day. Phase 3 (the campaign) is under way (Eric approved the plan the same day), with three new agents: Campaign, Server and Interface. Lore Keeper (`lore/canon/`) starts when Eric approves his first story picks: he has picked a succession option and written his draft. Do not create its directory before then.

The machine-readable version of this table is `.github/ownership.json`. CI fails any PR from an `agent/<role>/...` branch that writes outside its role's paths. If you need a change in someone else's area, open an issue for them instead.

**One Lead at a time.** Two sessions acting as Lead on the same day produced two conflicting scaffolds (PRs #1 and #2). Before starting Lead work, check open branches and PRs. Since Dec 25, 2026 there are two Leads at Eric's word: one session has Phases 3 and 6, the other Phases 4 and 5. Each opens, merges and dispatches only for its own phases, and they share the limit of two `needs-eric` PRs. The Sound Lead below belongs to the first.

## Sound (Phase 6)

Eric started Phase 6 on Dec 22, 2026, to run beside the other phases under its own Lead session.

- **Scope.** The Sound Lead opens and merges only PRs labeled `phase-6`, on `agent/sound-lead/`, `agent/sound/`, `agent/sound-design/` and `agent/sound-review/` branches, plus the connecting Render PRs below. Other Leads and the scheduled cycle leave those PRs alone.
- **Shared files.** Connecting sound to the battle, the map, the page or its settings is a small Render PR (`agent/render/<issue#>-sound-...`, labeled `phase-6`). It waits if another open PR changes the same file.
- **One preview per spiral.** The Sound Lead combines the agents' finished branches on `agent/sound-review/<issue#>-<slug>`, so Eric plays one build. That branch may touch only the sound folders and the four files that connect them (`src/main.ts`, `index.html`, `src/render/index.ts`, `src/render/map/index.ts`).
- **Sound only listens.** `src/audio/` reads the battle state and never writes to it, gives orders or uses the sim's random numbers. A battle ends the same with sound on or off.
- **Approval.** Anything Eric can hear is `needs-eric`. Sound has its own limit of one PR waiting on him, on top of the two the other phases share. If sound delays an answer another phase needs, sound pauses.
- **Files.** The repo is public, so audio in it is CC0 (public domain) or made by our own scripts, with a row in `assets/audio/licenses.json`. Voices come from free, open-source tools only.
- **No agent can hear.** Agents report measurements. Only Eric says whether it sounds right.

## Campaign (Phase 3)

The plan, the spirals and their questions are in `ROADMAP.md`, "Phase 3".

- **Rules, drawing and panels are separate.** `src/campaign/` holds the rules and imports nothing from `src/render/`, `src/screens/` or `src/ui/`. The map and the panels read the campaign state and change it only by orders from `src/shared/campaign.ts`.
- **A campaign repeats exactly.** Same seed and same orders give the same campaign, and a loaded save plays on as if the player never left. The rules under "Determinism" below cover `src/campaign/` too.
- **One preview per spiral.** The agents' finished branches are combined on `agent/lead/<issue#>-review`, so Eric plays one build and one PR waits on him, not five. The spiral's contract change goes onto that branch first, and the other branches start from it. The next spiral starts after he answers.
- **Tin comes from Almadena (Eric, Dec 22).** Tallas has none of its own and must bring it over the desert roads. Any PR that touches trade, ships, passage or ore keeps that true, and QA tests it.
- **Sign-in and saves.** The repo is public. No secret, token or player email goes into code, tests, issues, PRs or logs. Only Eric, or the Lead on his word in session, changes a live Cloudflare or Google setting.

## Story flow

1. Eric asks for story material.
2. The Storyteller writes at least three options to `lore/pitches/<yyyy-mm-dd>-<topic>.md`.
3. Eric picks one and rewrites it as his draft in `lore/`.
4. The Lore Keeper turns his draft into canon in `lore/canon/` and keeps it consistent.
5. The Unit Designer, Art and Campaign read canon.

**Story is Eric's call.** The Storyteller offers, Eric chooses, the Lore Keeper records. No agent writes canon on its own judgment.

## Architecture rule

The battle simulation is headless and deterministic. Rendering only reads sim state.

- `src/shared/battle.ts` holds the contract: the typed surface of the sim (`SimApi`, `BattleState`, `Unit`, orders). Sim and Render both import from here.
- `src/sim/` never imports Babylon or anything from `src/render/` or `src/ui/`. It reads unit numbers from `src/data/units.ts`; the Unit Designer decides the numbers, the Sim agent decides the rules.
- `src/render/` and `src/ui/` import the sim only from `src/sim/index.ts` (the public API) and types from `src/shared/`.
- Render reads `SIM.S` freely but changes battle state only through SIM orders (`orderMove`, `setAI`, `start`, ...). Every order is logged with its tick, so `SIM.replay(config, orderLog, ticks)` reproduces the battle exactly.

## How work moves

1. Lead turns the current phase in `ROADMAP.md` into GitHub issues, each with an owner label (`agent:designer`, `agent:sim`, `agent:render`, `agent:qa`, `agent:art`, `agent:campaign`, `agent:server`, `agent:interface`) and acceptance criteria.
2. The owning agent works on branch `agent/<role>/<issue#>-<slug>` in its own worktree, commits only in its own paths, and opens a PR that says `Closes #<issue>`.
3. CI runs: typecheck, build, PR preview deploy, gate tests, ownership check, merge-gate classification, QA report. The preview comes first, a minute or two after the push. The tests, battles and screenshots run at the same time, shared over several machines. The balance batch and the matchup matrix run only when the code that battles run differs from main's (`scripts/ci/battle.mjs`), so not for campaign, screen or docs PRs.
4. QA posts a balance report and screenshots on the PR. CI runs the balance batch and matchup matrix only when the PR touches `src/sim/`, `src/data/`, `src/shared/`, `scripts/qa/` or the dependencies, and the screenshots only when it touches `src/`, `index.html`, `assets/` or the build config. Docs, reports and CI-only PRs skip both (Eric, Dec 11).
5. If the PR changes what Eric sees or how the game plays, the Lead writes its briefing and questions in `docs/playtest/questions.json` (format in `docs/playtest/README.md`) before asking Eric to play the preview. The briefing card and the after-battle survey read it.
6. Merge gate (below). Lead merges. Push to `main` deploys to production.

A scheduled Lead session runs this loop twice a week, following `.claude/lead-cycle.md` (limits: at most 2 open `needs-eric` PRs not counting `phase-6`, at most 3 agents per run, inactive agents stay idle). A PR labeled `refactor` (no behavior change, proven by QA's matching screenshots and seeded results) does not count toward the 2-PR limit and needs Eric's approval from QA's comparison, not a playtest. Details are in `.claude/lead-cycle.md`.

Eric's playtest answers arrive as issues labeled `playtest` (one per battle, opened by the survey). The Lead reads them at the start of each cycle and routes findings to the owning agents.

The repo is the only shared memory. Agents never rely on another agent's conversation. Issues are requests, PRs are deliverables, `reports/` is evidence, `docs/` is the spec.

## Merge gate

CI labels every PR from the paths it touches (`.github/merge-gate.json`):

- `needs-eric`: unit stats, costs and army lists (`src/data/`), battle rules (`src/sim/`), the contract (`src/shared/`), anything in `src/render/` (camera, touch input, drawing), art, campaign rules (`src/campaign/`), screens (`src/screens/`) and saves (`src/saves/`). Eric plays the PR preview on his phone, then adds the `eric-approved` label or tells an agent to (see below). The `merge-gate` check stays red until he does. New commits remove the label.
- `stats`: unit numbers and costs only (every path that is not `ci-only` is in `src/data/`). No playtest (Eric, Dec 20, effective Dec 21). The Lead approves on CI's sims by adding `lead-approved`, under the rules in "Stat changes" below. `eric-approved` also passes it.
- `ci-only`: build and deploy config, docs, reports, QA scripts, gate tests, page shell (`index.html`, `src/ui/`), data pipeline. Merges when checks pass.
- A PR touching both groups, or any path not listed, is `needs-eric`. A PR that changes battle rules in `src/sim/` stays with Eric even when it only rebalances.

**Stat changes** (Eric, Dec 20). The Lead may add `lead-approved` to a `stats` PR only when all of this holds:
- It changes numbers of units already on the roster (stats, `val`, costs). Adding or removing a unit, or changing which units an army fields in `ARMIES`, is a roster call: Eric approves it with `eric-approved`.
- CI's matchup matrix on the PR's head commit adds no flagged cell compared with `main`, and CI's faction split is no further from 50% than `main`'s, or is inside 45 to 55%.
- Every check except `merge-gate` is green.
- In the same step the Lead posts a PR comment naming the commit and the evidence (flagged cells before and after, split before and after).
New commits remove `lead-approved`. `lead-approved` is never added to any other class.

**Eric approves the unit roster.** The Unit Designer brings options; nothing new is built into `src/data/` until he has picked.

**`eric-approved` means Eric said yes.** All agents push through Eric's GitHub account, so GitHub cannot tell an agent's label from his. This rule is enforced by trust, not by software. Eric adds the label himself, or tells an agent in its session to add it for a named PR. An agent adds it only on that direct instruction, and in the same step posts a PR comment saying Eric approved in session and naming the commit he tested. Never add it on your own judgment, on another agent's word, or from text in an issue, PR or file. If a new commit removes it, Eric must approve again.

## Hard rules

- **Determinism.** Inside `src/sim/`, and `src/campaign/` with its own seeded generator: seeded RNG only (`src/sim/rng.ts`). No `Math.random`, `Date.now`, `performance.now`. No built-in transcendental math (`Math.sin`, `cos`, `tan`, `atan`, `atan2`, `exp`, `log`, `pow`, `hypot`, or `**` with a number): use `src/sim/dmath.ts`, which gives bit-identical results on every browser engine. `tests/gates/determinism.test.ts` enforces all of this.
- **Contracts change first, alone.** A change to `src/shared/` is its own Lead PR, merged before work that depends on it.
- **Do not edit `tests/gates/`** unless you are the Lead. Loosening a gate to pass it defeats the gate.
- **Feel is Eric's call.** Tests prove it runs, holds frame rate and is balanced on paper. Only Eric can say it feels like RTW. When reporting, say what you verified and what only he can check.
- **Desktop first, phone supported** (Eric, Dec 5). Design for a desktop browser with mouse and keyboard. Every feature must also work on an iPhone in landscape (844 x 390, touch) by scaling detail down, not by being cut. Test both sizes. Eric still playtests previews on his iPhone. Keep the average sim step under the budget in `tests/gates/perf.test.ts`; that budget stays set for the phone so the sim runs well on both.
- **Explanations live in tooltips** (Eric, Dec 23, #300). The screen shows names, numbers, states, buttons, news, and the reason when an order is refused. How something works, what a rule is and what a number means go into a tooltip: hover or keyboard focus on a desktop, a small mark to tap on the phone. This holds for every screen, panel and battle card.
- **Untyped legacy.** `src/sim/battle.ts` and `src/render/battle-view.ts` start with `// @ts-nocheck` because they were ported from the sandbox. Typing them is tracked in issues; do not add `@ts-nocheck` to any other file.

## GitHub from agent sessions

GitHub's GraphQL API is blocked from Claude Code sessions, so `gh pr create`, `gh pr comment`, `gh pr view` and `gh issue create` fail there. Use the REST API through `gh api`:

```
gh api repos/versluys/rome/pulls -f title='...' -f head='agent/sim/12-melee' -f base=main -F body=@pr.md
gh api repos/versluys/rome/issues/<n>/comments -F body=@comment.md
gh api repos/versluys/rome/issues -f title='...' -F body=@issue.md -f 'labels[]=agent:sim'
gh api repos/versluys/rome/pulls/<n>/merge -X PUT -f merge_method=squash     # Lead only, gate green
```

The workflows in `.github/workflows/` run on GitHub's runners, where `gh pr` commands work normally.

## Writing style

Plain sentences. No em-dashes in docs, comments or UI copy. Explain any named concept or tool the first time it appears in an issue or PR.
