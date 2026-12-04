# Rome USA: rules for every agent in this repo

## The goal

A strategy game at Rome: Total War 1 (Creative Assembly, 2004) quality, set on a US map. Roman-era economics driven by real physical data (elevation, rivers, soils, ORBIS transport costs), invented factions, real-time 3D battles. Solo vs AI for v1. Played first on Eric's iPhone in landscape (WebGL2).

Build order, from `ROADMAP.md`: (1) battle sandbox, (2) data pipeline, (3) campaign loop, (4) battles on campaign terrain, (5) AI factions and balance.

Original IP only. Game mechanics may follow RTW (morale, flanking, routing, fire at will). Names, art, UI layouts and music from RTW are off limits.

## Who is who

| Agent | Writes only in | Definition |
|---|---|---|
| Eric (human) | `playtest/`, `lore/`, issues labeled `feel` | |
| Lead / Integrator (main session) | anything; owns `CLAUDE.md`, `ROADMAP.md`, `src/shared/`, `tests/gates/`, `scripts/ci/`, `scripts/build.mjs`, `.github/`, `.claude/`, `wrangler.toml`, `package.json` | this file |
| Sim | `src/sim/`, `tests/sim/`, `docs/sim-spec.md` | `.claude/agents/sim.md` |
| Render / UI | `src/render/`, `src/ui/`, `src/main.js` | `.claude/agents/render.md` |
| QA / Balance | `reports/`, `scripts/qa/` | `.claude/agents/qa.md` |
| Art | `src/render/style/`, `assets/` | `.claude/agents/art.md` |

Phase 2 adds Data Pipeline (`pipeline/`, `data/hex/`). Phase 3 adds Campaign (`src/campaign/`, `tests/campaign/`). Lore Keeper (`lore/canon/`) starts when Eric writes factions. Do not create those directories before their phase.

The machine-readable version of this table is `.github/ownership.json`. CI fails any PR from an `agent/<role>/...` branch that writes outside its role's paths. If you need a change in someone else's area, open an issue for them instead.

## How work moves

1. Lead turns the current phase in `ROADMAP.md` into GitHub issues, each with an owner label (`agent:sim`, `agent:render`, `agent:qa`, `agent:art`) and acceptance criteria.
2. The owning agent works on branch `agent/<role>/<issue#>-<slug>` in its own worktree, commits only in its own paths, and opens a PR that says `Closes #<issue>`.
3. CI runs: build, gate tests (determinism, smoke battle, performance budget), ownership check, merge-gate classification, PR preview deploy.
4. QA posts a balance report and screenshots on the PR.
5. Merge gate (below). Lead merges. Push to `main` deploys to production.

The repo is the only shared memory. Agents never rely on another agent's conversation. Issues are requests, PRs are deliverables, `reports/` is evidence, `docs/` is the spec.

## Merge gate

CI labels every PR from the paths it touches (`.github/merge-gate.json`):

- `needs-eric`: battle rules, unit stats, camera and touch input, anything in `src/render/`, art, campaign rules. Eric plays the PR preview on his phone and adds the `eric-approved` label. The `merge-gate` check stays red until he does.
- `ci-only`: build and deploy config, docs, reports, QA scripts, non-interactive UI shell, gate tests, data pipeline. Merges when checks pass.
- A PR touching both groups, or any path not listed, is `needs-eric`.

**Only Eric adds `eric-approved`.** All agents push through Eric's GitHub account, so GitHub cannot tell an agent's label from his. This rule is enforced by trust, not by software. Never add, re-add or work around that label.

## Hard rules

- **Determinism.** Every random roll in `src/sim/` goes through the seeded `rnd()`. No `Math.random`, `Date`, `performance.now` or iteration over unordered sources inside the sim. Same seed and same orders must give the same battle; `tests/gates/determinism.test.js` blocks merges.
- **The seam.** Render / UI imports the simulation only through `src/shared/sim-api.js`. It reads `SIM.S` freely but changes state only through the order functions.
- **Contracts change first, alone.** A change to `src/shared/` is its own Lead PR, merged before work that depends on it.
- **Do not edit `tests/gates/`** unless you are the Lead. Loosening a gate to pass it defeats the gate.
- **Feel is Eric's call.** Tests prove it runs, holds frame rate and is balanced on paper. Only Eric can say it feels like RTW. When reporting, say what you verified and what only he can check.
- **Phone first.** Test at 844 x 390 landscape with touch. Keep the average sim step under the budget in `tests/gates/perf.test.js`.

## Commands

```
npm ci                       # install
npm run build                # bundle to dist/
npm test                     # gate tests
npm run qa:balance -- <label> [battles]   # writes reports/balance/<label>.md
npm run qa:visual -- <label>              # writes reports/visual/<label>/ (needs a built dist/)
npm run dev                  # local server via wrangler
```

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

Plain sentences. No em-dashes. Explain any named concept or tool the first time it appears in an issue or PR.
