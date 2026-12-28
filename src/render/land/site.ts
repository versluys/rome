// Fetches and cuts the ground a battle is fought on (#229). Nothing is fetched before a battle there opens. The last
// ground is kept, so a second battle there, a new try and the replay use the same one.
import { cutGround, SIM } from '../../sim';
import type { Ground } from '../../shared/battle';
import type { BattleSite } from '../../shared/campaign';
import type { BattleMap, BattlefieldRecord, BattlefieldsFile, FieldCover } from '../../shared/hexmap';
import { loadFieldGround, loadFields } from '../field/files';
import type { FieldGround } from '../field/ground';
import { madeGround, NARROW_PASS } from './made';
import { kindOf } from './words';

/** A site with everything needed to fight on it and to draw it. */
export interface LandGround {
  readonly site: BattleSite;
  readonly field: FieldGround; readonly covers: readonly FieldCover[]; readonly fords: NonNullable<BattlefieldRecord['fords']>;
  /** What the sim and the replay get. The same object every time. */ readonly ground: Ground;
}
export interface Files { fields(): Promise<BattlefieldsFile>; ground(f: BattlefieldRecord, codeStep: number): Promise<FieldGround> }
const FILES: Files = { fields: loadFields, ground: loadFieldGround };

const keyOf = ({ field, box: { x, y, sizeM, facing } }: BattleSite): string => [field, x, y, sizeM, facing].join('|');
let kept: { key: string; land: LandGround } | null = null;

/** The ground of a site, or null when it cannot be had. Then the battle is fought on the open field. */
export async function openGround(site: BattleSite, files: Files = FILES): Promise<LandGround | null> {
  const key = keyOf(site);
  if (kept?.key === key) return kept.land.site === site ? kept.land : { ...kept.land, site };
  try {
    const list = await files.fields(), made = site.field === NARROW_PASS.id, f = made ? NARROW_PASS : list.fields.find(x => x.id === site.field);
    if (!f) throw new Error(`no field ${site.field}`);
    const field = made ? madeGround(list.meta.cover) : await files.ground(f, list.meta.codeStep);
    const ground = cutGround({ id: f.id, n: field.n, cellM: field.cell, heightStepM: field.step, height: field.raw, cover: field.cover, ...(f.fords && { fords: f.fords }) }, site.box, SIM.HALF);
    kept = { key, land: { site, field, covers: list.meta.cover, fords: f.fords ?? [], ground } };
    return kept.land;
  } catch (e) { console.warn('the ground of this battle did not load', e); return null; }
}

export const siteOfField = (f: BattlefieldRecord): BattleSite => ({ field: f.id, box: f.box, map: kindOf(f.id), name: f.name });

/** What `?field=<id>` or `?map=<kind>&n=<k>` (from 1) asks for, or null for the open field. */
export function siteFromUrl(q: URLSearchParams, list: BattlefieldsFile): BattleSite | null {
  const f = list.fields.find(x => x.id === q.get('field')), map = q.get('map') as BattleMap | null;
  if (f) return siteOfField(f);
  const all = (map && list.averages?.[map]) || [], n = Math.floor(Number(q.get('n') ?? 1)) || 1;
  return map && all.length ? { ...all[(((n - 1) % all.length) + all.length) % all.length]!, map } : null;
}
