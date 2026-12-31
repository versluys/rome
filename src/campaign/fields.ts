// The ground a battle is fought on (#229, Phase 4). A hex with a real battlefield in it is fought over there. Any other
// takes one of the average battle maps of its kind of country (Eric, Dec 10: "a fixed set of average maps, a few per hex").
import type { BattleSite, CampaignState, CampaignWorld } from '../shared/campaign';
import { NARROW_PASSES, type BattleMap, type BattleSquare } from '../shared/hexmap';
import { armyById } from './armies';
import { hashState } from './hash';

/** Of ten ways into a hex, how many lead to its first map, the likeliest one. The others share the rest. */
const FIRST = 6;

/** The made ground of the Narrow Pass. Whoever holds it stands on side 0 there, and on side 1 in the campaign, so it is turned round. */
const NARROW: BattleSquare = { field: 'narrow-pass', box: { x: 0, y: 0, sizeM: 1500, facing: 180 } };
/** Is the pending battle for a narrow pass? */
export const inNarrows = (s: CampaignState): boolean => !!s.battle && s.battle.place === undefined && s.battle.hex in NARROW_PASSES;

/** What the rules call a piece of ground: "wrightwood@-300,0,330". */
export const siteKey = ({ field, box: { x, y, facing } }: BattleSquare): string => `${field}@${x},${y},${facing}`;

/** A number from 0 to n - 1 that is always the same for the same words. */
const pick = (n: number, ...words: string[]): number => parseInt(hashState(words).slice(0, 8), 16) % n;

/**
 * Where the pending battle is fought. The step that led to it decides, from the attacker's hex to the hex he enters, and
 * not the seed: so the same attack always meets the same ground. A pass is always a pass, from wherever he comes.
 */
export function battleSite(w: Pick<CampaignWorld, 'tags' | 'fields'>, s: CampaignState): BattleSite | null {
  const b = s.battle, from = b && armyById(s, b.attacker)?.hex;
  if (!b || from === undefined || b.place !== undefined || !w.tags || !w.fields) return null;
  if (inNarrows(s)) return { ...NARROW, map: 'mountain-pass', name: `${NARROW_PASSES[b.hex]!} Pass`, made: true };
  const tag = w.tags.hexes.find(h => h.id === b.hex), field = w.fields.fields.find(f => f.hex === b.hex);
  if (!tag?.maps.length) return null;
  if (field) return { field: field.id, box: field.box, map: tag.maps[0]!, name: field.name };
  const squares = (m: BattleMap) => w.fields!.averages?.[m] ?? [], maps = tag.maps.filter(m => squares(m).length);
  if (!maps.length) return null;
  const rest = maps.slice(1), first = maps[0] === 'mountain-pass' || !rest.length || pick(10, 'map', from, b.hex) < FIRST;
  const map = first ? maps[0]! : rest[pick(rest.length, 'other', from, b.hex)]!, all = squares(map);
  return { ...all[pick(all.length, 'square', from, b.hex)]!, map };
}
