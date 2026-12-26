// The player list and the sign-ins, in SQL. Every rule that two requests could break by arriving
// together (last admin, waiting list size, first admin) is one SQL statement, which the database runs
// whole before it starts the next.
import type { CampaignSummary, PlayerRow, PlayerStatus } from '../src/shared/campaign';
import type { Identity } from './google';
import type { Db } from './setup';
import { cookie, randomToken, sha256 } from './http';

export interface Player { readonly id: string; readonly email: string; readonly name: string | null; readonly status: PlayerStatus }

export const SESSION_COOKIE = '__Host-rome';
export const SESSION_S = 30 * 24 * 3600;
/** Browsers signed in at once per person. The oldest is signed out first. */
export const MAX_SESSIONS = 10;
/** People waiting at once. Past this a stranger is told so and nothing about him is stored. */
export const MAX_WAITING = 50;
export const WAITING_S = 30 * 24 * 3600;

const COLS = 'p.id, p.email, p.name, p.status';

/**
 * Who is asking. The only way any route learns it: the cookie is looked up with the player's status as
 * it is now, so a removal counts from the very next request.
 */
export async function whoIsAsking(req: Request, db: Db, nowS: number): Promise<Player | null> {
  const token = cookie(req, SESSION_COOKIE);
  if (!token) return null;
  return db.prepare(`SELECT ${COLS} FROM sessions s JOIN players p ON p.id = s.player_id WHERE s.token_hash = ?1 AND s.expires_at > ?2`)
    .bind(await sha256(token), nowS).first<Player>();
}

/** Finds or records the person Google vouched for. Null when the waiting list is full. */
export async function recordSignIn(db: Db, id: Identity, adminEmail: string, nowS: number): Promise<Player | null> {
  const bySub = () => db.prepare(`SELECT ${COLS} FROM players p WHERE google_sub = ?1`).bind(id.sub).first<Player>();
  // First admin: only for a mailbox Google itself runs, and only while there is no admin at all.
  const mayBeFirstAdmin = id.email === adminEmail && id.googleHosted;

  if (await bySub()) {
    await db.batch([
      db.prepare('UPDATE players SET email = ?2, name = ?3 WHERE google_sub = ?1').bind(id.sub, id.email, id.name),
      // He was waiting and an admin has since let in the address he now has.
      db.prepare(`UPDATE players SET status = 'player' WHERE google_sub = ?1 AND status = 'waiting'
                  AND EXISTS (SELECT 1 FROM players WHERE google_sub IS NULL AND email = ?2)`).bind(id.sub, id.email),
      db.prepare(`DELETE FROM players WHERE google_sub IS NULL AND email = ?2
                  AND EXISTS (SELECT 1 FROM players WHERE google_sub = ?1 AND status IN ('player', 'admin'))`).bind(id.sub, id.email),
    ]);
  } else {
    // An invitation for this address becomes his. An address already tied to another Google account
    // does not: Google says addresses can change hands, and that account's saves are not his.
    const invited = await db.prepare('UPDATE players SET google_sub = ?1, name = ?3 WHERE google_sub IS NULL AND email = ?2 RETURNING id')
      .bind(id.sub, id.email, id.name).first();
    if (!invited) {
      await db.batch([
        db.prepare("DELETE FROM players WHERE status = 'waiting' AND created_at < ?1").bind(nowS - WAITING_S),
        db.prepare(`INSERT INTO players (id, google_sub, email, name, status, created_at)
                    SELECT ?1, ?2, ?3, ?4, 'waiting', ?5
                    WHERE ?6 = 1 OR (SELECT COUNT(*) FROM players WHERE status = 'waiting') < ?7
                    ON CONFLICT DO NOTHING`)
          .bind(crypto.randomUUID(), id.sub, id.email, id.name, nowS, mayBeFirstAdmin ? 1 : 0, MAX_WAITING),
      ]);
    }
  }
  if (mayBeFirstAdmin) {
    await db.prepare("UPDATE players SET status = 'admin' WHERE google_sub = ?1 AND NOT EXISTS (SELECT 1 FROM players WHERE status = 'admin')")
      .bind(id.sub).run();
  }
  return bySub();
}

/** Starts a sign-in and returns the cookie value. Only its hash is stored. */
export async function startSession(db: Db, playerId: string, nowS: number): Promise<string> {
  const token = randomToken();
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?1').bind(nowS),
    db.prepare('INSERT INTO sessions (token_hash, player_id, expires_at) VALUES (?1, ?2, ?3)').bind(await sha256(token), playerId, nowS + SESSION_S),
    db.prepare(`DELETE FROM sessions WHERE player_id = ?1 AND token_hash NOT IN
                (SELECT token_hash FROM sessions WHERE player_id = ?1 ORDER BY expires_at DESC, rowid DESC LIMIT ?2)`).bind(playerId, MAX_SESSIONS),
  ]);
  return token;
}

/** Ends the sign-in on the server, so a copied cookie stops working too. */
export async function endSession(req: Request, db: Db): Promise<void> {
  const token = cookie(req, SESSION_COOKIE);
  if (token) await db.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(await sha256(token)).run();
}

// ---- Admin ----

interface Listed extends Player { readonly stored_at?: number | null; readonly summary?: string | null }
/** With the last save's time and summary. The copy from the start of a turn is sent after the newer one, so it counts only when it is all there is. The save itself is never read here. */
const LISTED = `SELECT ${COLS}, s.stored_at, s.summary FROM players p LEFT JOIN saves s ON s.player_id = p.id
  AND s.id = (SELECT id FROM saves WHERE player_id = p.id ORDER BY kind = 'auto' AND name IS NOT NULL, stored_at DESC, rowid DESC LIMIT 1)`;

const row = (p: Listed): PlayerRow => ({
  id: p.id, email: p.email, status: p.status, ...(p.name ? { name: p.name } : {}),
  ...(p.stored_at && p.summary ? { lastPlayed: new Date(p.stored_at).toISOString(), summary: JSON.parse(p.summary) as CampaignSummary } : {}),
});

export async function listPlayers(db: Db): Promise<PlayerRow[]> {
  const { results } = await db.prepare(
    `${LISTED} ORDER BY CASE p.status WHEN 'waiting' THEN 0 WHEN 'admin' THEN 1 WHEN 'player' THEN 2 ELSE 3 END, p.email, p.id`).all<Listed>();
  return results.map(row);
}

/** Lets an address in, whether or not its owner has signed in yet. */
export async function letIn(db: Db, email: string, nowS: number): Promise<PlayerRow | null> {
  const find = () => db.prepare(`SELECT ${COLS} FROM players p WHERE email = ?1 ORDER BY google_sub IS NULL, created_at DESC, id LIMIT 1`).bind(email).first<Player>();
  if (!(await find())) {
    await db.prepare("INSERT INTO players (id, google_sub, email, name, status, created_at) VALUES (?1, NULL, ?2, NULL, 'player', ?3) ON CONFLICT DO NOTHING")
      .bind(crypto.randomUUID(), email, nowS).run();
  }
  const p = await find();
  if (!p) return null;
  await db.prepare("UPDATE players SET status = 'player' WHERE id = ?1 AND status IN ('waiting', 'removed')").bind(p.id).run();
  const after = await playerById(db, p.id);
  return after && row(after);
}

const playerById = (db: Db, id: string) => db.prepare(`${LISTED} WHERE p.id = ?1`).bind(id).first<Listed>();

export type StatusChange = { ok: true; row: PlayerRow } | { ok: false; status: 404 | 409; error: string };

export async function setStatus(db: Db, id: string, status: 'player' | 'admin' | 'removed'): Promise<StatusChange> {
  if (status === 'removed') {
    // An invitation nobody has used is simply dropped, so a mistyped address is not kept.
    const gone = await db.prepare('DELETE FROM players WHERE id = ?1 AND google_sub IS NULL RETURNING id, email, name, status').bind(id).first<Player>();
    if (gone) return { ok: true, row: row({ ...gone, status: 'removed' }) };
  }
  const done = await db.prepare(
    `UPDATE players SET status = ?2 WHERE id = ?1
       AND (?2 = 'admin' OR status <> 'admin' OR (SELECT COUNT(*) FROM players WHERE status = 'admin') > 1)
       AND (?2 <> 'admin' OR google_sub IS NOT NULL)
     RETURNING id, email, name, status`).bind(id, status).first<Player>();
  const now = await playerById(db, id);
  if (done) return { ok: true, row: row(now ?? done) };
  if (!now) return { ok: false, status: 404, error: 'No such player.' };
  return { ok: false, status: 409, error: status === 'admin' ? 'He has to sign in once before he can be an admin.' : 'He is the last admin. Make somebody else an admin first.' };
}
