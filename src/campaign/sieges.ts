// Sieges in the campaign (#373; Eric, Dec 26: "a season before the city to build"). Only a place with a wall of stone has a gate that
// is shut. An army camps beside it, builds a ram or a roof for sappers, and has it with it when it attacks that place from there the
// season after. Without one it has only axes. The battle itself is the Sim's (docs/sim-spec.md). What a siege battle that nobody plays
// comes to is in settle.ts. A place without such a wall is fought for as ever, with its gate open.
import { FACTION_NAMES, SIEGE_ENGINES, type CampaignArmy, type CampaignState, type CampaignUnit, type CampOffer, type PendingBattle, type SiegeEngine } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { neighbours, stepCost } from '../shared/march';
import { men, menOf, strongest, typeOf, whoMarches, withArmy } from './armies';
import { walled } from './built';
import type { Land, Place } from './land';
import type { News } from './news';
import { atPeace } from './peace';
import { garrisonOf, holderOf, withGarrison } from './places';
import { SIEGE } from './rules';

export type Shut = SiegeEngine | 'axes';
const CALLED: Readonly<Record<SiegeEngine, string>> = { ram: 'ram', roof: 'sappers’ roof' };

/** What an army has built before a place and can break in with now. */
export const engineAt = (s: CampaignState, a: CampaignArmy, p: Place): SiegeEngine | undefined => (a.camp?.place === p.id && a.camp.ready <= s.turn ? a.camp.builds : undefined);
/** The shut gate of a battle for a place, with what the attacker has built, or nothing where the gate stands open. */
export function siegeOf(s: CampaignState, a: CampaignArmy, p: Place | undefined): Pick<PendingBattle, 'siege'> {
  const engine = p && engineAt(s, a, p);
  return p && walled(s, p) ? { siege: { gate: SIEGE.gate, ...(engine === 'ram' && { ram: true }), ...(engine === 'roof' && { roof: true }) } } : {};
}
/** How the stewards reckon with a battle for a place: behind a wall of stone as one with a ram, because that is how they attack. */
export const gateOf = (s: CampaignState, p: Place): 'gate' | 'ram' => (walled(s, p) ? 'ram' : 'gate');

/** Whether an army can begin to build before a place, or why not. */
function canCamp(l: Land, s: CampaignState, a: CampaignArmy, p: Place, builds: SiegeEngine): true | string {
  const holder = holderOf(s, p);
  if (holder === a.faction) return `${p.name} is yours already.`;
  if (atPeace(s, a.faction, holder)) return `You are at peace with ${FACTION_NAMES[holder]}. Declare war first.`;
  if (!walled(s, p)) return `${p.name} has no wall of stone. Its gate stands open.`;
  if (!neighbours(p.hex).includes(a.hex) || !Number.isFinite(stepCost(l.map, a.hex, p.hex, whoMarches(s, a)))) return `The ${a.name} has to stand beside ${p.name} for that.`;
  if (a.camp?.place === p.id && a.camp.builds === builds) return a.camp.ready <= s.turn ? `The ${CALLED[builds]} before ${p.name} is ready.` : `The ${a.name} is building that already.`;
  if (!a.units.some(u => typeOf(u.t).cls === 'inf')) return `Only foot soldiers can do that work, and the ${a.name} has none.`;
  return a.left > 0 || `The ${a.name} has no march left. It can begin next turn.`;
}

/** The order `camp`, also for a steward. Words when refused. It takes what is left of the army's march. */
export function camp(l: Land, s: CampaignState, a: CampaignArmy, id: string, builds: SiegeEngine, news: News): CampaignState | string {
  const p = l.placeById.get(id);
  if (!p || (p.kind === 'town' && a.faction === s.player && !news.knew(p.hex))) return 'There is no such place.';
  if (!SIEGE_ENGINES.includes(builds)) return 'Nobody can build that.';
  const ok = canCamp(l, s, a, p, builds);
  if (ok !== true) return ok;
  const next = withArmy(s, a.id, { camp: { place: p.id, builds, ready: s.turn + SIEGE.turns[builds] }, left: 0, goal: null, joins: null });
  // Whoever holds the city hears of it, and what they build only when he can count them.
  const seen = holderOf(s, p) === s.player && a.faction !== s.player ? news.sees(s, [a.hex]) : null;
  if (seen) news.add({ kind: 'camp', hex: a.hex, army: a.id, place: p.id, faction: a.faction, text: `The ${a.name} camps before ${p.name}${seen === 'full' ? ` and builds a ${CALLED[builds]}` : ''}.` });
  return next;
}

/** What the player's army could build before a place. Null when it has no wall of stone or is his own. */
export function camps(l: Land, s: CampaignState, a: CampaignArmy, p: Place): readonly CampOffer[] | null {
  if (!walled(s, p) || holderOf(s, p) === a.faction) return null;
  const does = { ram: 'Breaks the gate much sooner than axes do.', roof: 'Sappers dig under it and bring down a piece of the wall.' };
  return SIEGE_ENGINES.map(builds => ({ builds, turns: SIEGE.turns[builds], does: does[builds], ok: canCamp(l, s, a, p, builds) }));
}

/** After every order and when a turn begins: no camp stays before a place that is no enemy's any more, or has no wall. The player hears what his armies have left behind since `before`. */
export function strike(l: Land, before: CampaignState, start: CampaignState, news: News): CampaignState {
  let s = start;
  for (const a of start.armies) if (a.camp) {
    const p = l.placeById.get(a.camp.place);
    if (!p || !walled(s, p) || holderOf(s, p) === a.faction || atPeace(s, a.faction, holderOf(s, p))) s = withArmy(s, a.id, { camp: null });
  }
  for (const was of before.armies) {
    const now = was.camp && was.faction === s.player ? s.armies.find(x => x.id === was.id) : undefined, p = now && !now.camp ? l.placeById.get(was.camp!.place) : undefined;
    if (now && p && holderOf(s, p) !== s.player) news.add({ kind: 'camp', hex: now.hex, army: now.id, place: p.id, text: `The ${now.name} leaves its ${CALLED[was.camp!.builds]} before ${p.name} behind.` });
  }
  return s;
}
/** What is left of units after a season without grain. Rounded to the nearest man, half up, for each unit, and nobody's last man. */
export const starved = (units: readonly CampaignUnit[]): CampaignUnit[] => units.map(u => ({ ...u, men: Math.max(1, u.men - Math.floor((u.men * SIEGE.hunger + 50) / 100)) }));
/** When a turn begins, before anybody marches: no grain gets into a city that an enemy is camped before, and everybody in it loses men, the garrison and its holder's armies, once however many camps there are. */
export function hunger(l: Land, start: CampaignState, news: News): CampaignState {
  let s = start;
  for (const p of start.armies.some(a => a.camp) ? l.places : []) {
    const by = start.armies.find(a => a.camp?.place === p.id && a.faction !== holderOf(s, p)), holder = holderOf(s, p), armies = s.armies.filter(a => a.hex === p.hex && a.faction === holder), inside = garrisonOf(s, p.id);
    if (!by || !walled(s, p) || (!armies.length && !inside.length)) continue;
    const had = menIn(s, p);
    s = withGarrison(s, p.id, starved(inside));
    for (const a of armies) s = withArmy(s, a.id, { units: starved(a.units) });
    if (holder === s.player || (by.faction === s.player && news.sees(s, [p.hex]) === 'full')) news.add({ kind: 'camp', hex: p.hex, place: p.id, text: `No grain gets into ${p.name}. Hunger costs those inside ${men(had - menIn(s, p))}.` });
  }
  return s;
}
const menIn = (s: CampaignState, p: Place): number => menOf({ units: garrisonOf(s, p.id) }) + s.armies.filter(a => a.hex === p.hex && a.faction === holderOf(s, p)).reduce((n, a) => n + menOf(a), 0);

/** When a turn begins: what is ready for the player's armies. */
export function built(l: Land, s: CampaignState, news: News): void {
  for (const a of s.armies) {
    const p = a.faction === s.player && a.camp?.ready === s.turn ? l.placeById.get(a.camp.place) : undefined;
    if (p) news.add({ kind: 'camp', hex: a.hex, army: a.id, place: p.id, text: `The ${CALLED[a.camp!.builds]} before ${p.name} is ready. The ${a.name} can attack with it.` });
  }
}

/** Somebody holds out behind a wall of stone, and this army has nothing ready to break in with. An empty city is simply taken. */
export function needsCamp(s: CampaignState, a: CampaignArmy, p: Place): boolean {
  const holder: FactionCode = holderOf(s, p);
  return holder !== a.faction && walled(s, p) && !engineAt(s, a, p) && (garrisonOf(s, p.id).length > 0 || !!strongest(s.armies.filter(x => x.hex === p.hex && x.faction === holder)));
}
