// Everything the player has under arms, in one list (#341): his armies, those aboard ship, his fleets and what is
// inside each of his cities. The armies window shows it. Only his own, so nothing here could tell of others.
import type { CampaignArmy, CampaignState, CampaignUnit, ForceView } from '../shared/campaign';
import { isGeneral } from './armies';
import { leaderOf } from './commanders';
import { atSea } from './fleets';
import type { Land } from './land';
import { News } from './news';
import { garrisonOf, holderOf } from './places';
import { roomOf, shipType } from './ships';

const generals = (units: readonly CampaignUnit[]): string[] => units.filter(isGeneral).map(u => u.name);
const men = (f: ForceView): number => f.units.reduce((n, u) => n + u.men, 0);
/** Under a general first, then the bigger one, then the older one. */
const byWeight = (a: ForceView, b: ForceView): number => b.generals.length - a.generals.length || men(b) - men(a) || (a.id ?? 0) - (b.id ?? 0);

export function forces(l: Land, s: CampaignState): readonly ForceView[] {
  const news = new News(l, s), fleets = (s.fleets ?? []).filter(f => f.faction === s.player), mine = s.armies.filter(a => a.faction === s.player);
  const goal = (hex: string | undefined): { going?: string } => (hex === undefined ? {} : { going: news.place(hex) });
  /** Whom an army is on its way to meet, before where it is going: that one moves too. */
  const bound = (a: CampaignArmy): { going?: string } => {
    const to = mine.find(x => x.id === a.joins)?.name ?? fleets.find(f => f.id === a.boards)?.name;
    return to === undefined ? goal(a.goal) : { going: `the ${to}` };
  };
  const army = (a: CampaignArmy, on?: { readonly hex: string; readonly name: string }): ForceView => ({
    kind: 'army', id: a.id, name: leaderOf(a), hex: on?.hex ?? a.hex, where: on ? `aboard the ${on.name}` : news.at(a.hex), generals: generals(a.units), units: a.units,
    ...(on ? { aboard: true as const } : { ...bound(a), left: Math.min(100, Math.round((a.left * 100) / l.full)), ...(a.stand && { stand: true as const }) }),
  });
  const inside = l.places.filter(p => holderOf(s, p) === s.player).map((p): ForceView => {
    const units = garrisonOf(s, p.id);
    return { kind: 'garrison', place: p.id, name: p.name, hex: p.hex, where: news.at(p.hex), generals: generals(units), units };
  });
  return [
    ...[...mine.map(a => army(a)), ...fleets.flatMap(f => (f.army ? [army(f.army, f)] : []))].sort(byWeight),
    ...fleets.map((f): ForceView => ({ kind: 'fleet', id: f.id, name: f.name, hex: f.hex, where: atSea(l, news, f.hex), generals: [], units: [], ships: f.ships.map(x => ({ ...x, label: shipType(x.t).label })), room: roomOf(f), ...(f.army && { carrying: f.army.id }), ...goal(f.goal), left: Math.min(100, Math.round((f.left * 100) / l.full)) })),
    // The strongest first, and the empty ones last: they are what he has to worry about.
    ...inside.sort(byWeight),
  ];
}
