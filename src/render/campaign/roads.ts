// The roads that are not dirt any more (#306), for the map: those that are paved, which everybody can see, and those he is having
// paved. All of it is what the engine says. That another faction paves a road he hears nothing of, so nothing shows it.
import { type CampaignApi, type CampaignEvent, type CampaignState, type RoadView, peopleOf } from '../../shared/campaign';
import type { Roads } from '../map';
import type { RoadLook } from '../map/layers/roads';

type Engine = Pick<CampaignApi, 'paved' | 'places' | 'city'>;

/** His own works, by road. `total`: the turns they take from the first to the last. */
function works(api: Engine, s: CampaignState): Map<string, { readonly left: number; readonly total: number }> {
  const out = new Map<string, { left: number; total: number }>();
  if (!s.paving) return out; // nobody paves, so no city is asked
  for (const p of api.places(s).values()) {
    if (p.faction !== s.player || p.kind !== 'capital') continue;
    for (const r of api.city(s, p.id)?.roads ?? []) if (r.turnsLeft !== undefined && !out.has(r.id)) out.set(r.id, { left: r.turnsLeft, total: Math.max(r.turnsLeft, whole(api, s, p.id, r.id)?.turns ?? 0) });
  }
  return out;
}
/** What a road costs that is being paved: the engine tells it only of one where nobody is at work, so it is asked about such a campaign. */
function whole(api: Pick<Engine, 'city'>, s: CampaignState, place: string, id: string): RoadView['next'] {
  const { [id]: _, ...paving } = s.paving ?? {};
  return api.city({ ...s, paving }, place)?.roads?.find(r => r.id === id)?.next ?? null;
}

export function roadsOf(api: Engine, s: CampaignState): Roads {
  const paved = api.paved?.(s) ?? new Set<string>(), list: RoadLook[] = [...paved].map(id => ({ id, paved: true as const }));
  for (const [id, { left, total }] of works(api, s)) if (!paved.has(id)) list.push({ id, works: { done: total ? (total - left) / total : 0, turns: left } });
  return { list: list.sort((a, b) => (a.id < b.id ? -1 : 1)), by: peopleOf(s.player) };
}

/** The road an event tells of, or undefined. `middles`: the hex in the middle of each road, where the news of a paved one is. */
export function roadTold(api: Pick<Engine, 'paved'>, s: CampaignState, e: CampaignEvent, roads: readonly { readonly id: string; readonly hexes: readonly string[] }[]): string | undefined {
  if (e.kind !== 'road' || !e.hex) return undefined;
  const paved = api.paved?.(s);
  return roads.find(r => paved?.has(r.id) && r.hexes[r.hexes.length >> 1] === e.hex)?.id;
}
