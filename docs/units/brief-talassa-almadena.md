# Brief: the full troop rosters for Talassa and Almadena

For the Unit Designer working on this branch, `agent/designer/256-talassa-almadena-rosters` (issue #256). Eric asked for it on Dec 22, 2026, as separate work that runs beside the rest of Phase 3. Everything needed to start is here or named here. Delete this file in the last PR.

## The job

Aquilar and Morivik each have an army of six unit types. Talassa and Almadena have none, and borrow theirs in the campaign (`START_LIST` in `src/campaign/rules.ts` on the review branch). Give each a full army of its own that plays differently from the other three.

| Code | Name | Culture | Strongest at | Colors, emblem |
|---|---|---|---|---|
| `basin` | Talassa | Mongol, Greek city-states, Macedonian, Native peoples of the interior | Cavalry and phalanx | Obsidian black with turquoise; horse |
| `southland` | Almadena | Persian, Arabian, Spanish | Armor, the best in the West | Linen white with sun yellow; sun |

## Already decided by Eric. Do not reopen

- **Ward Shields** (`cl_ward`) and **Cornel Lances** (`cl_lance`): approved on Dec 4 (PR #16, decisions 9 to 11) for "a later city-league faction". Their design, with Sim rules R10 (phalanx, a toggle like the shield wall) and R11 (heavy against light cavalry), is in `roster-options.md`. That faction is now Talassa, so start from them. Ask him to confirm the move, not to pick again.
- **Bronze** (Dec 22): Talassa's best troops, the phalanx and the heavy horse, need bronze to recruit and to replace losses. Its light horse and levies do not. Bronze takes tin, which comes only from Almadena, and copper, which Almadena lacks.
- The general's guard is free with a general. Horsemen cost 3 manpower a man, nobles 2.
- Unit names are original. Nothing from Rome: Total War's rosters, and no real Native nation's name, sacred word or ceremony.

## Step 1: options, then stop

Write `docs/units/roster-options-talassa-almadena.md`. Eric should be able to read it on a phone in about five minutes and pick by letter.

- For each faction, two or three whole armies that differ in kind. At least six unit types each: heavy foot, light foot, missile, skirmisher, cavalry, general's guard, or a reason to break that pattern. Say what a seventh or eighth type would add and cost, since he asked for the full roster.
- For each unit: role, the history it draws on with a source, what it beats and what beats it, whether it needs bronze, and which figure or animation it can reuse.
- For each army: what Sim, Render and Art must build (use the tiers T0 to T3), and how it meets the other three armies.
- One recommendation for each faction, with its weakness.
- How bronze enters the price: propose the contract field. The Lead adds it to `src/shared/battle.ts`.
- At most four questions for him.

Open a PR to `main` that says "Part of #256". It touches only `docs/units/`, so it merges on green checks. **Then stop and wait for his picks.** Nothing goes into `src/data/` before that.

## Step 2: build what he picked

On a new branch from `main`, after his answer:

- `docs/units/roster.md`, `counters.json` and `costs.md` updated, then the numbers in `src/data/units.ts`.
- Issues for Sim (R10, R11 and any other rule), Render and Art (figures), and the Lead (contract field), each with what it blocks. A unit that needs a missing rule waits for it.
- Matchups of every new unit against all the others, and each new army against the other three. Aim for 45 to 55% between any two armies, with the margin of error stated.
- New units are a roster change, so the PR needs Eric's `eric-approved`. The Lead cannot approve it on the sims alone.

## Read first

`CLAUDE.md`, `.claude/agents/designer.md`, `docs/units/` (all of it), `docs/sim-spec.md`, `src/data/units.ts`, and "The tin road" in `ROADMAP.md`.

## Rules for running beside other agents

- Use your own clone or session. The Lead's session is using its checkout.
- Write only in `docs/units/` and `src/data/`. You are not the Lead: do not merge, and do not touch `agent/lead/236-review`.
- Armies in `src/data/units.ts` are read by the campaign and the battle. Do not rename or remove a key that is there.
