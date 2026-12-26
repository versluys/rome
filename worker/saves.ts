// The saves, in SQL. Every function takes the player that whoIsAsking found, and every statement names him,
// so somebody else's save looks exactly like one that does not exist.
import { FACTIONS, HEIR_NAMES, type CampaignSummary, type SaveConflict } from '../src/shared/campaign';
import { PLAYER_HEADER, SAVES_MAX, SAVE_BYTES_MAX, START_OF_TURN, type SentFile, type SentMeta } from '../src/saves/wire';
import { empty, json, readText } from './http';
import type { Player } from './players';
import type { Db } from './setup';

interface Row { id: string; campaign: string; kind: SentMeta['kind']; name: string | null; format: number; rev: number; saved_at: string; summary: string; stamp: string | null }
const COLS = 'id, campaign, kind, name, format, rev, saved_at, summary, stamp';

const metaOf = (r: Row): SentMeta => ({
  id: r.id, campaign: r.campaign, kind: r.kind, ...(r.name !== null && { name: r.name }), format: r.format, rev: r.rev, savedAt: r.saved_at,
  summary: JSON.parse(r.summary) as CampaignSummary, ...(r.stamp !== null && { stamp: r.stamp }),
});

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const whole = (v: unknown, from: number, to: number): v is number => Number.isInteger(v) && (v as number) >= from && (v as number) <= to;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Only the fields of the contract, each checked: this is what the admin's page shows. */
function readSummary(v: unknown): CampaignSummary | null {
  if (!isObject(v)) return null;
  const { faction, heir, turn, regions, won, lost, ended } = v;
  if (!FACTIONS.includes(faction as never) || (heir !== undefined && !Object.hasOwn(HEIR_NAMES, String(heir)))) return null;
  if (!whole(turn, 1, 1e6) || !whole(regions, 0, 1e4) || !whole(won, 0, 1e6) || !whole(lost, 0, 1e6)) return null;
  if (ended !== undefined && ended !== 'won' && ended !== 'lost') return null;
  return { faction, ...(heir !== undefined && { heir }), turn, regions, won, lost, ...(ended !== undefined && { ended }) } as CampaignSummary;
}

/** The body of a PUT, or what is wrong with it. The state is only known to be an object: its rules are the engine's. */
function readFile(text: string, id: string, nowMs: number): SentFile | string {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return 'That is not a save.'; }
  if (!isObject(v)) return 'That is not a save.';
  const { campaign, kind, name, format, rev, savedAt, stamp, state } = v, summary = readSummary(v.summary), at = typeof savedAt === 'string' ? Date.parse(savedAt) : NaN;
  if (v.id !== id) return 'The save and its address do not match.';
  if (typeof campaign !== 'string' || !ID.test(campaign)) return 'The save does not name its campaign.';
  if (kind !== 'auto' && kind !== 'battle' && kind !== 'named') return 'The save has a kind that is not known.';
  if (kind === 'named' ? typeof name !== 'string' || !name || name.length > 200 : name !== undefined && !(kind === 'auto' && name === START_OF_TURN)) return 'The name of the save is missing or too long.';
  if (!whole(format, 1, 9999) || !whole(rev, 0, 1e9) || !Number.isFinite(at)) return 'The save has a number or a date that is not possible.';
  if (stamp !== undefined && (typeof stamp !== 'string' || !ID.test(stamp))) return 'The save has a stamp that is not possible.';
  if (!summary) return 'The summary of the save is not complete.';
  if (!isObject(state)) return 'The save holds no campaign.';
  // Saves are listed by this date. One from a browser whose clock runs ahead would stay on top for good.
  return { id, campaign, kind, ...(name !== undefined && { name: name as string }), format, rev, savedAt: new Date(Math.min(at, nowMs)).toISOString(), summary, ...(stamp !== undefined && { stamp }), state: state as never };
}

/** The page says whose saves it holds. If somebody else has signed in on this browser since, nothing passes. */
export function wrongPlayer(req: Request, p: Player): Response | null {
  const meant = req.headers.get(PLAYER_HEADER);
  return meant === null || meant === p.id ? null : json(403, { error: 'Somebody else is signed in on this browser now.' });
}

export async function listSaves(db: Db, p: Player): Promise<Response> {
  const { results } = await db.prepare(`SELECT ${COLS} FROM saves WHERE player_id = ?1 ORDER BY saved_at DESC, id`).bind(p.id).all<Row>();
  return json(200, results.map(metaOf));
}

const notThere = () => json(404, { error: 'There is no such save.' });
const one = (db: Db, p: Player, id: string) => db.prepare(`SELECT ${COLS} FROM saves WHERE player_id = ?1 AND id = ?2`).bind(p.id, id).first<Row>();

export async function loadSave(db: Db, p: Player, id: string): Promise<Response> {
  const r = await db.prepare(`SELECT ${COLS}, state FROM saves WHERE player_id = ?1 AND id = ?2`).bind(p.id, id).first<Row & { state: string }>();
  return r ? json(200, { ...metaOf(r), state: JSON.parse(r.state) } satisfies SentFile) : notThere();
}

/** Still let in when the write itself happens: a removal, or the deletion of his saves, may have come in between. */
const STILL_IN = "EXISTS (SELECT 1 FROM players WHERE id = ?1 AND status IN ('player', 'admin'))";

/**
 * Stores a save. Comparing `rev` and raising it is one statement, which the database runs whole, so of two
 * devices that send at the same moment one is told about the other.
 */
export async function storeSave(req: Request, db: Db, p: Player, id: string, nowMs: number): Promise<Response> {
  const text = await readText(req, SAVE_BYTES_MAX);
  if (text === null) return json(413, { error: `This save is too large for the server, which takes ${SAVE_BYTES_MAX / 1024} KB at most.` });
  const f = readFile(text, id, nowMs);
  if (typeof f === 'string') return json(400, { error: f });
  const values = [p.id, id, f.campaign, f.kind, f.name ?? null, f.format, f.savedAt, nowMs, JSON.stringify(f.summary), f.stamp ?? null, JSON.stringify(f.state)];
  const done = f.rev === 0
    ? await db.prepare(`INSERT INTO saves (player_id, id, campaign, kind, name, format, rev, saved_at, stored_at, summary, stamp, state)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?8, ?9, ?10, ?11 WHERE ${STILL_IN} AND (SELECT COUNT(*) FROM saves WHERE player_id = ?1) < ?12
        ON CONFLICT DO NOTHING RETURNING ${COLS}`).bind(...values, SAVES_MAX).first<Row>()
    : await db.prepare(`UPDATE saves SET campaign = ?3, kind = ?4, name = ?5, format = ?6, rev = rev + 1, saved_at = ?7, stored_at = ?8, summary = ?9, stamp = ?10, state = ?11
        WHERE player_id = ?1 AND id = ?2 AND rev = ?12 AND ${STILL_IN} RETURNING ${COLS}`).bind(...values, f.rev).first<Row>();
  if (done) return json(200, metaOf(done));

  const current = await one(db, p, id);
  // The same write once more: it arrived before, and the answer was lost on the way back.
  if (current?.stamp && current.stamp === f.stamp) return json(200, metaOf(current));
  if (current) return json(409, { current: metaOf(current) } satisfies SaveConflict);
  if (f.rev > 0) return json(410, { error: 'This save was deleted on another device.' });
  const still = await db.prepare(`SELECT 1 AS yes WHERE ${STILL_IN}`).bind(p.id).first();
  return still ? json(422, { error: `You have ${SAVES_MAX} saves on the server, which is as many as it keeps. Delete an old one.` }) : json(403, { error: 'Your account may not do this.' });
}

/** With `rev`, only the copy the player was looking at is deleted, not one that another device has sent since. */
export async function deleteSave(db: Db, p: Player, id: string, revText: string | null): Promise<Response> {
  if (revText !== null && !/^\d{1,10}$/.test(revText)) return json(400, { error: 'rev must be a number.' });
  const gone = await db.prepare('DELETE FROM saves WHERE player_id = ?1 AND id = ?2 AND (?3 IS NULL OR rev = ?3) RETURNING id')
    .bind(p.id, id, revText === null ? null : Number(revText)).first();
  if (gone) return empty();
  const current = await one(db, p, id);
  return current ? json(409, { current: metaOf(current) } satisfies SaveConflict) : notThere();
}

/** For the admin, and only once the player is removed. */
export async function deleteAllSaves(db: Db, playerId: string): Promise<Response> {
  await db.prepare("DELETE FROM saves WHERE player_id = ?1 AND EXISTS (SELECT 1 FROM players WHERE id = ?1 AND status = 'removed')").bind(playerId).run();
  const p = await db.prepare('SELECT status FROM players WHERE id = ?1').bind(playerId).first<{ status: string }>();
  if (!p) return json(404, { error: 'No such player.' });
  return p.status === 'removed' ? empty() : json(409, { error: 'Remove the player first. Then the saves can be deleted.' });
}
