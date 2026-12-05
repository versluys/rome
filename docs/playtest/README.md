# Playtest survey (AAR)

An AAR (after-action report) is a short survey Eric answers on his phone right after a battle on a PR preview. Before the battle, a briefing card tells him what the build changed and what to watch. After the battle, the survey asks about exactly that. The answers become a GitHub issue labeled `playtest`, so Eric never relays them by hand. Decided by Eric on Dec 5, 2026 (issues #46, #47, #48).

The Lead owns this folder. Render reads it to draw the card and the survey (#48). The Worker route `POST /api/aar` turns a survey into an issue (#47).

## The rule

A PR that changes what Eric sees or how the game plays is not ready for a preview until it has an entry in `questions.json`. The Lead writes the entry, in a Lead PR or in the same PR, before asking Eric to play it. A build with no entry gets a card saying there is no player-visible change, then the fallback questions.

## `questions.json`

```jsonc
{
  "version": 1,
  "standing": Question,          // always asked last; free text, optional
  "fallback": [Question, ...],   // used when the build has no questions of its own
  "builds": {
    "<PR number>": {
      "changed": ["...", ...],   // "What changed": 1 to 3 lines, plain language
      "watch": ["...", ...],     // "Watch for": 1 to 2 lines, something Eric can see
      "questions": [Question, ...] // 0 to 4
    }
  }
}
```

A `Question`:

| Field | Type | Meaning |
|---|---|---|
| `id` | string | Unique within its list. Goes into the issue with the answer. |
| `type` | `"choice"`, `"scale"` or `"text"` | Single choice, anchored scale, or short free text. |
| `text` | string | The question, under about 100 characters. |
| `ref` | `"changed.N"` or `"watch.N"` | Build questions only: the briefing line it asks about (0-based). Required for build questions. |
| `options` | string[] | `choice` only: 2 to 5 options. |
| `low`, `high` | string | `scale` only: concrete descriptions of each end. The scale has 5 steps unless `steps` says otherwise. |
| `steps` | number | `scale` only, optional: 3 to 7. |
| `optional` | boolean | Optional; defaults to false. Eric can still skip the whole survey. |

`tests/gates/playtest.test.ts` checks this file on every PR.

**How the game gets it.** The build serves this file at `/playtest/questions.json`, and the game fetches it at runtime (it is not bundled into the code). When CI deploys a PR preview, it replaces that copy with the newest one on `main`, unless the PR edits the file itself. So the Lead can write a briefing on `main` after a PR opened, then rerun that PR's "Preview deploy" job (`gh api -X POST repos/versluys/rome/actions/jobs/<job id>/rerun`) and the preview shows it, with no new commit on the agent's branch. The game looks up `builds[VITE_PR]`.

## Writing questions (Lead)

- Three to five questions in total, about two minutes on a phone.
- No bare "rate the fun 1 to 5". With one tester, an unanchored number is noise. Describe both ends of every scale with something Eric can observe.
- Ask about the change in the briefing, compared with the last build or with Rome: Total War 1 ("Did charges feel heavier, lighter or the same as the last build?").
- Never ask what the game already records: result, length, casualties, seed and orders are captured automatically.
- No file names, issue numbers or code words on the card or in questions.

## Build info

CI builds the PR number and commit into every build, readable in the game as Vite environment variables:

| Variable | PR previews | Production (`main`) | Local `npm run dev` |
|---|---|---|---|
| `import.meta.env.VITE_PR` | the PR number, for example `"41"` | `""` | `undefined` |
| `import.meta.env.VITE_SHA` | the PR head commit | the `main` commit | `undefined` |

## Survey payload: `POST /api/aar`

The survey posts JSON to `/api/aar` on the same site it was loaded from (a PR preview posts to its own preview address). Body, at most 512 KB:

```jsonc
{
  "v": 1,
  "pr": 41,                       // number, or null on production or local builds
  "sha": "33d2f76...",            // VITE_SHA, or null
  "result": "win",                // "win", "loss" or "draw", from the player's side
  "playerSide": 0,                // 0 or 1
  "battle": {
    "seed": 12345,
    "ticks": 9000,                // sim ticks played (30 per second)
    "durationS": 300,
    "winner": 0,                  // 0, 1 or -1
    "armies": ["River Republic", "Highland Clans"],  // army names, or ArmySpec objects if the battle used custom armies
    "casualties": [               // one entry per side
      { "start": 560, "killed": 120, "fled": 30 },
      { "start": 600, "killed": 410, "fled": 90 }
    ],
    "orderLog": [ { "tick": 0, "kind": "start", "args": [] } ]  // S.orderLog, so SIM.replay reproduces the battle
  },
  "device": { "ua": "Mozilla/5.0 ...", "w": 844, "h": 390, "dpr": 3 },
  "briefing": { "changed": ["..."], "watch": ["..."] },  // what the card showed, or null
  "answers": [ { "id": "frontal", "q": "What happened when...", "a": "The riders stopped dead with no impact" } ],
  "skipped": false                // true if Eric skipped the questions; facts are still sent
}
```

`a` is the chosen option text for `choice`, the step number (1 = `low` end) for `scale`, and the typed text for `text`. Unanswered optional questions are left out.

Responses:

| Status | Meaning | What the survey does |
|---|---|---|
| 201 | Issue opened. Body: `{ "issue": <number>, "url": "<html url>" }` | Thank Eric, show the link. |
| 400 | Body failed validation. Body: `{ "error": "..." }` | Drop it (resending will not help) and say so. |
| 502 | GitHub refused the issue. | Keep it queued; retry on the next load. |
| 401 or 403, or a redirect to a Cloudflare sign-in page | Eric is not signed in, or is not the allowed account. | Keep the survey queued and offer a "Sign in" link to `GET /api/aar`, which signs him in and shows a short "You're signed in" page. |
| 503 | The Worker's secrets are not set yet. | Keep it queued. |
| network error | Offline. | Keep it queued; retry on the next load. |

Sign-in uses Cloudflare Access (Cloudflare's login gate) on the preview sites, limited to Eric's email. Send with `fetch(url, { method: "POST", credentials: "same-origin", redirect: "manual", ... })`: the Access cookie goes with the request, and a signed-out request comes back as `response.type === "opaqueredirect"` instead of a confusing network error. Treat that like 401.

## The Worker route

`worker/index.ts` (owned by the Lead) runs only for `/api/*`; everything else is served from `dist/` unchanged. It checks the Cloudflare Access token in the `Cf-Access-Jwt-Assertion` header: the signature against the team's published keys, expiry, issuer, the application audience when set, and that the email matches `AAR_EMAIL`. It never trusts a plain email header, because production (rome.versluys.us) is public and anyone could send one.

Worker secrets (set in the Cloudflare dashboard, never in the repo):

| Secret | Value |
|---|---|
| `GITHUB_TOKEN` | Fine-grained token for `versluys/rome`, Issues: read and write only |
| `AAR_EMAIL` | Eric's email |
| `ACCESS_TEAM_DOMAIN` | The Zero Trust team domain, for example `yourteam.cloudflareaccess.com` |
| `ACCESS_AUD` | Optional: the Access application's audience (AUD) tag |

The issue body links the PR (`PR #41`), so GitHub shows it on the PR's timeline. An order log too long for one issue body follows in comments; join the parts in order to rebuild the JSON.
