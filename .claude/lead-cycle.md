# Lead cycle

The scheduled Lead session runs this twice a week (Tuesday and Friday). Each run starts with no memory of earlier runs: the repo, its issues and PRs, and the cycle log are the only record. Read `CLAUDE.md` first; it wins over this file if they disagree.

## Limits

- **Work in progress:** at most **2 open `needs-eric` PRs** at any time. If 2 or more are waiting on Eric, start no new `needs-eric` work this cycle. `ci-only` work (typing, docs, tooling, QA scripts) may continue. **Exemption (Eric, Dec 5):** a PR labeled `refactor` does not count toward this limit. See "Refactor PRs" below. PRs labeled `phase-6` (sound) do not count either (Eric, Dec 22): they have their own limit of one.
- **Agents per cycle:** at most 3 subagents started per run.
- **Inactive agents:** do not start an agent the roster marks inactive until Eric activates it in an issue or comment. Ten agents are active besides sound: Unit Designer, Sim, Render, QA, Art (Eric activated the Unit Designer on 2026-12-04), Storyteller (activated in issue #22, 2026-12-04) and Data Pipeline (Eric started Phase 2 on 2026-12-20). Campaign, Server and Interface are active (Eric approved the Phase 3 plan on 2026-12-22, PR #258). The Lore Keeper stays inactive until Eric has picked a succession option and written his draft in `lore/`.
- **One Lead:** if another Lead branch or session is active (an open `agent/lead/*` PR updated in the last 2 hours that this run did not create), stop and report instead of acting.
- **Leave sound alone:** PRs and issues labeled `phase-6`, and `agent/sound-lead/`, `agent/sound/`, `agent/sound-design/` and `agent/sound-review/` branches, belong to the Sound Lead session (Eric, Dec 22). Do not merge, rebase or dispatch work on them. They do not count as another active Lead.

## Refactor PRs

A refactor changes how code is organized or typed and nothing a player can see or feel (splitting `battle-view.ts`, removing `@ts-nocheck`, tree-shaking imports). Eric does not want these to use up his playtest slots. The Lead adds the `refactor` label only when all of this is true:

- The PR's issue and body say there is no behavior change, and it touches no `src/shared/` contract and no rule in `src/sim/` (typing a sim file without changing its logic counts).
- QA's report on the PR shows the evidence: `npm run qa:visual` screenshots match `main` at both sizes, and a seeded balance run with the same seeds gives identical numbers to `main` (sim or render changes), or the replay gate shows an identical hash.
- No file in `tests/gates/` was edited.

Rules for a labeled refactor:

- It does not count toward the 2-PR limit. At most **1 open `refactor` PR** at a time, so refactors do not collide with each other.
- It is still `needs-eric` in CI if it touches `src/render/` or `src/sim/`, so `merge-gate` stays red until Eric adds `eric-approved`. He approves from QA's comparison, without a playtest. A scheduled run never adds the label itself.
- If QA finds any difference, the label comes off and the PR counts toward the limit and needs a playtest like any other.

## Steps

1. **Sync.** Clone or fetch `versluys/rome`. List open PRs and issues with the REST API (`gh api`, never `gh pr` or `gh issue`; GraphQL is blocked in agent sessions).
2. **Read Eric's signals.** First, open issues labeled `playtest`: each is one after-battle survey from a preview, with the build, his answers and the order log (replay it with `SIM.replay` to see exactly what he saw). Turn each finding into an issue or PR comment for the owning agent, then close the survey issue with links to where its findings went. Then, for each open PR: CI status, `merge-gate` result, `eric-approved` label, Eric's comments. New issues or comments labeled `feel`. Answers to open questions (for example the morale question in #4).
3. **Merge.** For each `stats` PR (unit numbers only), check CI's matchup matrix and faction split against `main` and add `lead-approved` if it meets the rules in `CLAUDE.md` ("Stat changes"); otherwise comment what is missing. A `stats` PR needs no playtest briefing. Squash-merge every PR whose checks are all green, including `merge-gate`. A scheduled run has no Eric in the session, so it never adds `eric-approved`. After each merge, update the other open agent branches that now conflict, or ask their agent to rebase.
4. **Respond to feedback.** For each Eric comment that asks for a change, start the owning agent on that PR's branch to address it. Turn `feel` reports into issues for the right owner.
5. **Pick work.** Choose the next issues by priority in `ROADMAP.md`, respecting dependencies (contract changes first; issues that say "depends on #N" wait for #N) and the limits above. Skip issues blocked on a question to Eric.
6. **Dispatch.** Start each chosen agent (`.claude/agents/<role>.md`) with `isolation: worktree`, the issue number, and the instruction to finish with a PR that says `Closes #<n>`. Run independent agents in parallel.
7. **Check.** When the agents finish, run the QA agent on each new PR. Read its findings. Send real problems back to the owning agent once; if still unresolved, leave the PR open with a clear comment. For every `needs-eric` PR, write its briefing and questions in `docs/playtest/questions.json` (rules in `docs/playtest/README.md`) and merge that Lead PR before asking Eric to play the preview. Then rerun the PR's "Preview deploy" job so its preview picks up the briefing from `main` (`gh api -X POST repos/versluys/rome/actions/jobs/<job id>/rerun`; find the job id under the PR head's check runs).
8. **Update the roadmap status page.** Eric's graphical roadmap is a claude.ai artifact: https://claude.ai/artifact/RqHYXKMD5RM8MRtfpqD2pd (slug `c919395e-00bb-4f3c-aae7-d3071ef6fe2e`). Its source is `docs/status/roadmap.html`; all status lives in the `S` object at the top of its script (as-of date, playtests that wait for Eric, what comes next, Phase 1's goal and done items, every phase with `st`, `pct`, `basis` and its punchlist `b`, parked). Update the phases' percents and the "Progress by phase" table in `ROADMAP.md` together, and say what each figure rests on. Only phases in progress show their punchlist. When a phase opens or closes, change its st value and the page moves it. Before publishing, read the live artifact and keep any change made there. Edit `S` to match the repo after this cycle's merges, commit it in this cycle's Lead PR, and republish the page with the artifact tools if this session has them. If it does not, say so in the log so the next session with them republishes.
9. **Log and report.** Append a section to the cycle log issue (titled "Lead cycle log", labeled `agent:lead`; create it if missing): date, what merged, what was started, what is waiting on Eric and exactly what he needs to do (which preview to play, which question to answer). Keep it short enough to read on a phone.

## Never

- Merge a red PR, or a `needs-eric` PR without `eric-approved`.
- Add `lead-approved` to anything but a `stats` PR that meets the rules in `CLAUDE.md` ("Stat changes").
- Edit an agent's owned files yourself to finish its work. Send it back or file an issue.
- Push to `main` directly.
- Start a Phase 3 spiral before Eric has answered the questions of the one before it (`ROADMAP.md`, "Phase 3"), or Phase 4 or 5 work before `ROADMAP.md` makes that phase active.
