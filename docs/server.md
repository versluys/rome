# The server: sign-in, players and admin

The Server agent owns this file, `worker/` and `src/saves/`. The routes and their shapes are in `src/shared/campaign.ts`, "Server routes".

A Worker is a small program that runs on Cloudflare for each request. Ours runs only for addresses that start with `/api/`. Everything else (the sandbox battle, the battlefield viewer, the map) is served as plain files without touching it, so those pages need no sign-in.

## Who may call what

Every route is one line in the `ROUTES` table in `worker/index.ts`, and a line cannot be written without saying who may call it. One function, `whoIsAsking` in `worker/players.ts`, looks up the cookie and the player's status in the database on every request. The check runs before the route's own code.

| Route | Who | Signed out | Waiting or removed | Player | Another admin |
|---|---|---|---|---|---|
| `GET /api/me` | anyone | `out` | his status | his status | his status |
| `GET /api/signin?back=<path>` | anyone | goes to Google | same | same | same |
| `GET /api/signin/callback` | anyone, with the cookie from the step before | 400 without it | same | same | same |
| `POST /api/signout` | anyone | 204 | 204 | 204 | 204 |
| `GET /api/saves` | player or admin, his own | 401 | 403 | 200 | 200 |
| `GET /api/saves/<id>` | same | 401 | 403 | 404 if not his | 404 if not his |
| `PUT /api/saves/<id>` | same | 401 | 403 | makes one of his own | same |
| `DELETE /api/saves/<id>` | same | 401 | 403 | 404 if not his | 404 if not his |
| `GET /api/admin/players` | admin | 401 | 403 | 403 | 200 |
| `POST /api/admin/players` | admin | 401 | 403 | 403 | 200 |
| `PUT /api/admin/players/<id>` | admin | 401 | 403 | 403 | 200 |
| `DELETE /api/admin/players/<id>/saves` | admin | 401 | 403 | 403 | 204, or 409 if the player is not removed |
| `POST /api/aar` | the admin whose email is `ADMIN_EMAIL` | 401 | 403 | 403 | 403 |
| `GET /api/aar` | same | goes to the sign-in | 403 | 403 | 403 |

`tests/worker/access.test.ts` holds this table, runs every cell, and fails if a route is missing from it. The tests use Cloudflare's own database engine, run locally by wrangler (Cloudflare's command-line tool), with the real migrations.

Other answers: 404 no such route or player, 405 wrong method, 400 bad input, 409 not possible now (last admin) or another copy is there (saves), 410 the save was deleted on another device, 413 save too large, 422 too many saves, 500 a fault, 503 not set up. The sign-in addresses and `GET /api/aar` are opened by a person, so their refusals are plain pages. All others are JSON.

**For the screens.** Names and emails in the admin list come from strangers: show them as text, never as HTML. `GET /api/me` answers 503 until sign-in is set up: treat it as "sign-in is not available yet". The page before the sign-in must tell players that the admin sees their summary.

## How sign-in works

OpenID Connect, the standard behind "Sign in with Google", in its server flow. Pages followed, open on Dec 22, 2026:

- https://developers.google.com/identity/openid-connect/openid-connect (the flow and the checks)
- https://developers.google.com/identity/openid-connect/reference (fields)
- https://developers.google.com/identity/gsi/web/guides/verify-google-id-token (checking a token, and when Google vouches for an email)
- https://developers.google.com/accounts/docs/OAuth2InstalledApp (how to make the PKCE values)
- https://support.google.com/cloud/answer/15549257 and https://support.google.com/cloud/answer/15549945 (the client, and publishing)

1. `/api/signin` makes four random values and keeps them in a ten-minute cookie: `state` (this browser started this sign-in), `nonce` (this token was made for it), a PKCE secret (a stolen code is useless without it) and the way back. Nothing is written to the database, so strangers cannot fill it this way.
2. Google sends the browser to `/api/signin/callback` with a one-time code. The Worker swaps it for an ID token directly with Google.
3. It checks the signature against Google's published keys (RS256 only), issuer, audience, expiry, nonce, and that the email is verified. Any failure signs nobody in.
4. It sets the session cookie and returns to the way back.

**No library.** Google advises one. The check is about 40 lines on the platform's own cryptography, as the survey route did before, and a library would be the Worker's only dependency. `tests/worker/signin.test.ts` tries 19 bad answers from Google.

**PKCE** is documented by Google for installed apps. For web apps it is only listed as supported. The first real sign-in will confirm it. If Google objects, removing `code_challenge`, `code_challenge_method` and `code_verifier` in `worker/google.ts` leaves a flow that still meets Google's web page.

**Sessions.** 256 random bits in a cookie named `__Host-rome` (`HttpOnly`, `Secure`, `SameSite=Lax`). The database holds only its SHA-256 hash. It ends after 30 days, on sign-out, or when the same person has ten newer ones.

**Forged requests from other sites.** A request that changes something must carry an `Origin` header equal to this site. Browsers add that header themselves and a page cannot fake it. `SameSite=Lax` also keeps the cookie off such requests.

**The way back** is worked out with the browser's own address rules and written out as a full address on this site. Anything else becomes the front page.

## Players

- A person is recognised by Google's account number, not by email, because Google says an email can change hands. A new account that turns up with a known player's address starts as waiting and gets none of his saves.
- **The first admin** is `ADMIN_EMAIL`, at his first sign-in, and only while there is no admin. It has to be a Gmail or Google Workspace address, because those are the only ones Google fully vouches for.
- **The last admin** cannot be removed or demoted. The check and the change are one database statement, so two requests at once cannot both pass.
- **An email added ahead of time** is an invitation. It becomes the player's record at his first sign-in. Removing an unused one deletes it, so a mistyped address is not kept.
- **Strangers cannot fill the list.** Each waiting row costs a real Google account, at most 50 wait at once, and a wait ends after 30 days. When it is full, a stranger is told so and nothing about him is stored. Eric and anyone he has invited still get in.
- **Kept about a person:** name, email, Google's account number, status, and when the record was made. The Worker writes no names, emails or tokens to its logs.

If Eric ever loses his Google account, the Lead, on his word, runs this in the database's Console tab after Eric has signed in once with the new one: `UPDATE players SET status = 'admin' WHERE id = '<the new record's id>'`.

## Live, preview or off

`worker/setup.ts` decides, and it fails closed:

- **Live** needs all of `DB`, `SITE_ORIGIN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `ADMIN_EMAIL`. If one is missing, every `/api/` route answers 503 and names it. Live answers only at `SITE_ORIGIN`.
- **Test** needs `ROME_MODE = "test"`, a `workers.dev` or local address, and none of the live settings. With any live setting present it answers 503. So a missing setting cannot turn the live site into a test site, and neither can a stray `ROME_MODE`.
- In test mode `/api/me` answers `test`, `/api/signin` returns to the page, the survey route answers 503 (the browser keeps the survey), and the rest answers 403.

**Are previews kept from the real database? Not by today's CI.** It uploads each PR as a version of the live Worker. Cloudflare says such a version runs with the production resources (https://developers.cloudflare.com/workers/previews/compare-workflows/ and https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/). The check above is code, and a PR can change code. So previews must be a different Worker, `rome-preview`, whose settings name no database and which holds no secrets. Then there is nothing to reach. The lines are below, and a test fails if the database is added to `wrangler.toml` while CI still uploads previews to the live Worker.

What remains: a PR from this repository can edit CI itself, and CI holds a Cloudflare token. Only Eric and his agents can push such a branch. PRs from forks get no secrets.

Cloudflare's newer Worker Previews (`wrangler preview`) also separate settings, but are in open beta. A second Worker uses only settled features.

## Lines the Lead must add

**1. New file `wrangler.preview.toml`:**

```toml
# PR previews. A separate Worker from the live one, with no database and no secrets, on purpose.
# Never add either here: see docs/server.md, "Live, preview or off".
name = "rome-preview"
compatibility_date = "2026-12-01"
main = "worker/index.ts"
workers_dev = true
preview_urls = true

[vars]
ROME_MODE = "test"

[assets]
directory = "./dist"
binding = "ASSETS"
run_worker_first = ["/api/*"]
not_found_handling = "single-page-application"
```

**2. `.github/workflows/ci.yml`, "Upload preview version".** Replace the `npx wrangler versions upload ...` line. The second part creates the `rome-preview` Worker the first time, because wrangler cannot upload a version of a Worker that does not exist. That is a live Cloudflare change, so the Lead gets Eric's yes before pushing this line:

```bash
            upload() { npx wrangler versions upload -c wrangler.preview.toml --preview-alias pr-$PR --message "PR #$PR" 2>&1 | tee wrangler.log || true; }
            upload
            if grep -q "does not yet exist" wrangler.log; then npx wrangler deploy -c wrangler.preview.toml || true; upload; fi
```

The line that finds the link needs no change. Links become `pr-<n>-rome-preview.<account>.workers.dev`.

**3. `wrangler.toml`.** Change two lines, because the live Worker needs no second address:

```toml
workers_dev = false
preview_urls = false
```

Add at the end, with the ID from Eric's step 1. The ID is not a secret:

```toml
[vars]
SITE_ORIGIN = "https://rome.versluys.us"

[[d1_databases]]
binding = "DB"
database_name = "rome-players"
database_id = "<the ID from Eric's step 1>"
migrations_dir = "worker/migrations"
```

**4. `.github/workflows/deploy.yml`, "Deploy to rome.versluys.us".** Before `npx wrangler deploy`:

```bash
          npx wrangler d1 migrations apply rome-players --remote
```

It runs only migrations that have not run yet, and in CI it does not stop to ask.

**5. `vite.config.ts`,** so `npm run dev` and `vite preview` answer like a preview:

```ts
import { devApi } from "./worker/dev";
// ...
  plugins: [playtestQuestions(), devApi()],
```

**6. `docs/playtest/README.md`** still describes the Cloudflare Access login, `AAR_EMAIL` and `ACCESS_TEAM_DOMAIN`. All three are gone. A signed-out POST now gets a plain 401.

**Order.** Lines 1, 2 and 5 can go in now. Lines 3 and 4 go in after Eric's steps 1 and 2, together with or after line 2, never before it. Eric adds the secrets (step 4) after that has deployed.

## Steps for Eric

About five short visits to web pages. Button names may differ a little from these. Never paste a secret into GitHub, an issue or a chat: only into the Cloudflare box named here.

**1. Make the database (Cloudflare).**
1. Open the Cloudflare dashboard and find "D1 SQL database" (search for D1).
2. Choose Create Database, name it `rome-players`, and choose Create.
3. You should see a page for `rome-players` with no tables. Copy its Database ID, a long code with dashes, and send it to the Lead. It is not a secret.

**2. Let the deploy robot use it (Cloudflare).**
1. In the dashboard open your API tokens and find the token this project uses for its GitHub deploys. Edit it.
2. Add one permission: Account, D1, Edit. Leave the others as they are. Save.
3. You should see D1 in that token's list. The token itself does not change, so there is nothing to copy.

Then tell the Lead, who merges the lines above. Wait until he says the deploy went through. `rome.versluys.us/api/me` should then say "Sign-in is not set up yet" and name three missing settings.

**3. Make the Google sign-in (Google Cloud console).**
1. Open console.cloud.google.com, make a new project named `Rome USA`, and check that it is the selected one.
2. Open "Google Auth Platform" and choose Get started. App name `Rome USA`, your email for support, audience External, your email for contact. Finish.
3. Open Audience and choose Publish app. The status should read "In production". We ask only for name and email.
4. Open Clients and choose Create client. Type: Web application. Name: `Rome USA live`.
5. Under Authorized redirect URIs add exactly `https://rome.versluys.us/api/signin/callback`. Leave JavaScript origins empty. Create.
6. You should see a client ID and a client secret. **Google shows the secret only once,** so keep the window open for the next step. If you lose it, make a new secret on the same page.

**4. Give them to the game (Cloudflare).**
1. Open Workers & Pages, then `rome` (not `rome-preview`), then Settings, then Variables and Secrets.
2. Add three, each with type **Secret**, not Text, because the next deploy deletes Text ones:
   - `GOOGLE_CLIENT_ID`: the client ID
   - `GOOGLE_CLIENT_SECRET`: the client secret
   - `ADMIN_EMAIL`: your address, the one you will sign in with. It must be Gmail or Google Workspace.
3. Choose Deploy. You should see three names with hidden values.
4. Open `rome.versluys.us/api/me`. You should see `{"status":"out"}`.

**5. Sign in first.**
1. Open `rome.versluys.us/api/signin` and pick your account. Google may show `versluys.us` instead of the game's name.
2. You should land on the game. Open `rome.versluys.us/api/me` again. It should say `"status":"admin"`.
3. If Google says `redirect_uri_mismatch`, compare the address in step 3.5 letter by letter. Google says a change can take from five minutes to a few hours.
4. If it says `waiting`, the address in `ADMIN_EMAIL` is not the one you signed in with, or is not Gmail or Workspace. Correct it and sign in again.

**6. Surveys (when you want them).**
1. On github.com open Settings, Developer settings, Personal access tokens, Fine-grained tokens, Generate new token. Only the repository `versluys/rome`, only the permission Issues: Read and write.
2. Add it in the same place as step 4, type Secret, name `GITHUB_TOKEN`.
3. Open `rome.versluys.us/api/aar`. You should see "You're signed in".

## A test address for the sign-in

Previews have no sign-in, so "does a campaign started on the laptop open on the iPhone" can be tried only on the live site, or on one fixed test address with its own Google client, as #236 planned. If Eric wants to try it before approving, the Lead adds `wrangler.signin.toml`: the same as `wrangler.preview.toml`, but with `name = "rome-signin"`, `preview_urls = false`, no `ROME_MODE`, `SITE_ORIGIN = "https://rome-signin.<account>.workers.dev"`, and a `[[d1_databases]]` block for a second database, `rome-signin-test`. Eric repeats steps 1, 3 and 4 with a second Google project and those names. It shares nothing with the live site.

## The saves on the server

Table `saves`, in `worker/migrations/0002_saves.sql`. The code is `worker/saves.ts`.

- **Whose.** The key is the player and the save's id together. The player always comes from the sign-in and no address names one, so somebody else's save looks exactly like one that does not exist.
- **Which copy.** Each save has a number, `rev`, that goes up by one at every write. A write names the number it was based on. Comparing and raising it is one database statement, so of two devices that send at the same moment one is told about the other (409, with what is there now). Nothing is overwritten without naming it.
- **The same write twice.** Every write carries a random `stamp`. If a phone goes to sleep after sending and before the answer, it sends again and gets the first answer.
- **Deleting** names a `rev` too (`?rev=`), so a copy that another device sent since is not deleted. A save that was deleted is not made again under its old id (410).
- **A page that is still open when somebody else signs in.** Each request says whose saves the page holds (`X-Rome-Player`, his number in our list). If the sign-in is somebody else's by now, the answer is 403.
- **The admin** gets the time and the summary of the save that arrived last, by the server's clock. The summary is stored on its own and checked field by field. The save and its name are never read for him. He can delete a player's saves only once the player is removed.
- **Removed while a save is on its way:** the write checks the player list once more, inside the statement.

**Size.** Measured on Dec 23, 2026, as JSON:

| Campaign | Size |
|---|---|
| New, any faction | about 13 KB, with a garrison in every capital (spiral 1) |
| Whole map explored | about 14 KB |
| Whole map explored, 40 armies of 20 units | 71 KB |
| The worst that can be made up: every other hex explored, 80 armies of 20 units | 183 KB |

The server refuses more than 512 KB. One database row holds 2,000,000 bytes (https://developers.cloudflare.com/d1/platform/limits/). A player can have 200 saves. `tests/saves/format.test.ts` fails if a new campaign passes 20 KB, or the worst case 256 KB.

## The browser side

`src/saves/`, and `tests/saves/`, where two browsers with their own storage and signal play against the real Worker and database engine.

**Where.** `localStorage`, the browser's small store for a site, about 5 MB. One key for each save, `sierra.save.<player>.<id>`, written whole or not at all. A save is there before `save` returns. Then it is sent.

**Which automatic saves a campaign has.**

| Save | Kind and name in the table | What is in it | Written |
|---|---|---|---|
| Automatic save, your last orders | `auto`, no name | What Continue opens | At the end of a turn, after a battle, 3 seconds after his last order (every 20 seconds while he gives one after the other), when a page such as the menu opens over the map, and at once when the page is hidden or closed |
| Automatic save, start of the turn | `auto`, named `Start of the turn` | The turn before his first order in it, with the battles that came with it already fought | Once a turn, together with his first order |
| Just before a battle | `battle`, no name | | When a battle opens or is settled |

- The name is fixed (`START_OF_TURN` in `src/saves/wire.ts`). The server takes no other name on an automatic save. The table needed no change.
- A turn without orders has no save of its start: the automatic save is that. So a campaign from before this gets its second save with its first order.
- A campaign takes up to three of a player's 200 saves. When there is no room, his orders are still sent and only the start of the turn waits, with the reason in the list.
- Nothing is kept during a battle. The save just before it has his orders.
- Loading the start of the turn changes nothing yet. With the first order after it, that line takes the place of the orders he took back.

**When it is sent.** The end of a turn, a battle, a save under a name and the first order of a turn go at once. More orders in the same turn wait up to a minute (`SOON_MS`), and go at once when the page is hidden or closed, when he opens the list of saves, or with anything else that is sent. Measured on Dec 26, 2026, in Chrome against the Worker on the same machine: 30 orders in 58 seconds were 4 saves of his orders in the browser and 2 requests, and one more for the end of the turn. A turn of five minutes sends about five more. One save is 15 KB in a new campaign and 23 KB after 40 turns, and takes under 1 ms of the page's time, under 3 ms with the processor slowed down six times.

| What happens | What the store does |
|---|---|
| No signal, or the server is in trouble | Keeps the save as waiting. Tries again after 10 seconds, then less often, up to every 5 minutes, and at once when the signal or the page comes back. |
| Phone put to sleep in the middle of sending | The stamp shows whether it arrived. No question to the player. |
| Two devices moved on separately | Fetches the other copy first, then asks. Until he answers both stay as they are. "Keep both" sends the other copy as a save named "From the other device" before this one takes its place. |
| Two devices went on from the same turn | One question, about his orders. The start of the turn is the same on both and is one save. If the starts differ, both stay, and nobody is asked. |
| Deleted on one device, played on at the other | What was played becomes a save of its own. |
| Two windows with the same campaign | The second one to save gets a save of its own. No question. |
| An older save is loaded and played on | The newer automatic save stays. The older line gets its own automatic save. |
| Loaded and played on from the same turn or a later one | The automatic save is replaced, as it always is. Refighting a battle from the save just before it replaces the save made after it. |
| His orders cannot be kept | He is told once, not again with every order. Each new order tries again. |
| The store is full | Copies the server already has make room, oldest first. Never one that waits, and never in a preview. |
| The browser refuses storage | The save counts only once the server has it. If neither has it, the player is told, and the page holds it while it is open. |
| Somebody else signs in on this browser | He sees and sends only his own. The first player's waiting saves stay until he signs in here again. |
| Signed out | Nothing is shown, with or without a signal. What waits is sent at his next sign-in here. |
| Removed | Nothing is sent. What is here stays, and is sent if he is let in again. |
| Save from a newer version of the game | Listed, not opened, not changed. The player is told to reload the page. |
| PR preview, or sign-in not set up | Everything stays in the browser and nothing is sent. |

**Limits.**
- A signed-out player's saves can be read by someone who knows how to look into the browser's storage on that device. They hold no personal data.
- Safari deletes a site's stored data after seven days of Safari use in which the player did not touch the site (https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/). A save that has not been sent by then is lost. One that was sent is on the server.
- Private windows forget their saves when closed. Sent ones are on the server.
- The list is sorted by the browser's clock. The server brings a date in the future back to its own time.

**Saves from before this store.** Until #250 every save of a browser was in one key, `sierra.standin.saves`. When the title screen opens, each one is written in its new place, and only then taken from the old one. In a preview they stay in that browser. On the live site they go to the first player who may play in that browser and are sent. The same goes for saves made while sign-in was not set up. Storage belongs to one web address, so saves from one preview are not on another.

## Save formats

`SAVE_FORMAT` is 1. A new optional field in the state needs no new format: the server stores the state as it came, and the engine fills in what is missing. When a field changes meaning or goes away, the Lead raises `SAVE_FORMAT` from n to n + 1, and the Server agent:

1. adds `UPGRADES[n]` in `src/saves/format.ts`,
2. keeps a save of the new format as `tests/saves/old/format-<n+1>.json`, and never changes an older one.

`tests/saves/format.test.ts` fails until both are there. Saves are upgraded when loaded. The stored one changes only when the campaign saves again.

## Playing with no signal

- **A campaign that is open** goes on and saves in the browser. What can fail is opening a battle: its code and pictures are fetched when it opens. Then the player is told, and the campaign stands safely at the battle.
- **The title screen of an open page** still offers the campaign to whoever was signed in last, with the saves in this browser.
- **Opening the page with no signal at all** shows the browser's own error page. No code of ours runs, so nothing in `src/saves/` can help.

To make the last one work the site needs a service worker, a script that the browser keeps and asks before the network. It would keep `index.html`, the code, the fonts, the map files and the battle's pictures. The whole build is 51 MB, so it needs a list of what a campaign uses, and a rule for replacing it when a new version is out. Safari's seven days hold for it too, unless the game is on the home screen. It is one issue of its own, for the Lead and Render, and it changes nothing here.

A smaller step helps with the battle: Cloudflare tells browsers to ask again before they reuse any file (https://developers.cloudflare.com/workers/static-assets/headers/). The files in `assets/` have a new name whenever they change, so a file `public/_headers` with these lines lets browsers reuse what they have, also without a signal:

```
/assets/*
  Cache-Control: public, max-age=31556952, immutable
```
