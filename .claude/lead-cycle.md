# Lead cycle

The scheduled Lead session runs this twice a week (Tuesday and Friday). Each run starts with no memory of earlier runs: the repo, its issues and PRs, and the cycle log are the only record. Read `CLAUDE.md` first; it wins over this file if they disagree.

## Limits

- **Work in progress:** at most **2 open `needs-eric` PRs** at any time. If 2 or more are waiting on Eric, start no new `needs-eric` work this cycle. `ci-only` work (typing, docs, tooling, QA scripts) may continue.
- **Agents per cycle:** at most 3 subagents started per run.
- **Inactive agents:** do not start an agent the roster marks inactive until Eric activates it in an issue or comment. Six agents are active: Unit Designer, Sim, Render, QA, Art (Eric activated the Unit Designer on 2026-12-04) and Storyteller (activated in issue #22, 2026-12-04). The Lore Keeper stays inactive until Eric has picked a succession option and written his draft in `lore/`.
- **One Lead:** if another Lead branch or session is active (an open `agent/lead/*` PR updated in the last 2 hours that this run did not create), stop and report instead of acting.

## Steps

1. **Sync.** Clone or fetch `versluys/rome`. List open PRs and issues with the REST API (`gh api`, never `gh pr` or `gh issue`; GraphQL is blocked in agent sessions).
2. **Read Eric's signals.** First, open issues labeled `playtest`: each is one after-battle survey from a preview, with the build, his answers and the order log (replay it with `SIM.replay` to see exactly what he saw). Turn each finding into an issue or PR comment for the owning agent, then close the survey issue with links to where its findings went. Then, for each open PR: CI status, `merge-gate` result, `eric-approved` label, Eric's comments. New issues or comments labeled `feel`. Answers to open questions (for example the morale question in #4).
3. **Merge.** Squash-merge every PR whose checks are all green, including `merge-gate`. A scheduled run has no Eric in the session, so it never adds `eric-approved`. After each merge, update the other open agent branches that now conflict, or ask their agent to rebase.
4. **Respond to feedback.** For each Eric comment that asks for a change, start the owning agent on that PR's branch to address it. Turn `feel` reports into issues for the right owner.
5. **Pick work.** Choose the next issues by priority in `ROADMAP.md`, respecting dependencies (contract changes first; issues that say "depends on #N" wait for #N) and the limits above. Skip issues blocked on a question to Eric.
6. **Dispatch.** Start each chosen agent (`.claude/agents/<role>.md`) with `isolation: worktree`, the issue number, and the instruction to finish with a PR that says `Closes #<n>`. Run independent agents in parallel.
7. **Check.** When the agents finish, run the QA agent on each new PR. Read its findings. Send real problems back to the owning agent once; if still unresolved, leave the PR open with a clear comment. For every `needs-eric` PR, write its briefing and questions in `docs/playtest/questions.json` (rules in `docs/playtest/README.md`) and merge that Lead PR before asking Eric to play the preview. Then rerun the PR's "Preview deploy" job so its preview picks up the briefing from `main` (`gh api -X POST repos/versluys/rome/actions/jobs/<job id>/rerun`; find the job id under the PR head's check runs).
8. **Update the roadmap status page.** Eric's graphical roadmap is a claude.ai artifact: https://claude.ai/artifact/RqHYXKMD5RM8MRtfpqD2pd (slug `c919395e-00bb-4f3c-aae7-d3071ef6fe2e`). Its source is `docs/status/roadmap.html`; all status lives in the `S` object at the top of its script (as-of date, done items, open items with owner, dependencies, gate and status, waiting on Eric, phases, parked). Edit `S` to match the repo after this cycle's merges, commit it in this cycle's Lead PR, and republish the page with the artifact tools if this session has them. If it does not, say so in the log so the next session with them republishes.
9. **Log and report.** Append a section to the cycle log issue (titled "Lead cycle log", labeled `agent:lead`; create it if missing): date, what merged, what was started, what is waiting on Eric and exactly what he needs to do (which preview to play, which question to answer). Keep it short enough to read on a phone.

## Never

- Merge a red PR, or a `needs-eric` PR without `eric-approved`.
- Edit an agent's owned files yourself to finish its work. Send it back or file an issue.
- Push to `main` directly.
- Start work in Phase 2 or later directories before `ROADMAP.md` makes that phase active.
