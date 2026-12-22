// What the hex card says about rivers (issue #204): which ones block or slow an army leaving the hex,
// where it can cross, and whether boats reach it.
import type { BoatRoute, RiverCrossing, RiverHexesFile } from '../../shared/hexmap';

export interface RiverPlace { blocked: string[]; slow: string[]; crossings: RiverCrossing[]; boats: BoatRoute[]; water: number }

export function riverPlaces(f: RiverHexesFile): Map<string, RiverPlace> {
  const out = new Map<string, RiverPlace>();
  const at = (id: string): RiverPlace => { let p = out.get(id); if (!p) out.set(id, p = { blocked: [], slow: [], crossings: [], boats: [], water: 0 }); return p; };
  const put = <T>(list: T[], v: T) => { if (!list.includes(v)) list.push(v); };
  for (const s of f.blocked) for (const h of [s.a, s.b]) put(at(h).blocked, s.river);
  for (const s of f.slow) for (const h of [s.a, s.b]) put(at(h).slow, s.river);
  for (const c of f.crossings) for (const h of c.steps.flat()) put(at(h).crossings, c);
  for (const b of f.navigable) for (const h of b.hexes) put(at(h).boats, b);
  for (const w of f.water) at(w.id).water = w.near;
  return out;
}

/** The card's lines, as label and text. */
export function riverRows(p?: RiverPlace): [string, string][] {
  if (!p) return [];
  const short = (n: string) => n.replace(/ River$/, ''), rows: [string, string][] = [];
  const blocked = p.blocked.filter(n => !p.crossings.some(c => c.river === n)), slow = p.slow.filter(n => !p.blocked.includes(n));
  if (blocked.length) rows.push(['Cannot cross', blocked.map(short).join(', ')]);
  for (const c of p.crossings) rows.push(['Crossing', `${short(c.river)} ${c.kind}`]);
  if (slow.length) rows.push(['Slow to cross', slow.map(short).join(', ')]);
  for (const b of p.boats) rows.push(['Boats', b.landlocked ? 'lake only, not the sea' : `sea to ${b.head.name}`]);
  rows.push(['Near water', `${Math.round(p.water * 100)}% of land`]);
  return rows;
}
