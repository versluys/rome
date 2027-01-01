// The news of the whole campaign (Eric, Dec 26, #382): every line the player was told, kept in the state so that every save has it.
// It is made from the events he hears, after the fog of war has been over them, so nothing gets in that he did not know.
// Nothing the game tells him is left out (Eric, Dec 27, #389: "Keep it all in there"): his own marches and orders, the line of a new season, and why an order was refused.
import type { CampaignEvent, CampaignOrder, CampaignState, LogLine, SeaOrder, SideId } from '../shared/campaign';
import type { Land } from './land';
import { holderOf } from './places';
import { LOG_MOST } from './rules';

/** Every kind has its place here, so that a new one cannot be forgotten. */
const ABOUT: Readonly<Record<CampaignEvent['kind'], LogLine['about']>> = {
  turn: 'season',
  battle: 'war', seaBattle: 'war', met: 'war', slipped: 'war', sheltered: 'war', taken: 'war', end: 'war', general: 'war',
  marched: 'move', spotted: 'move', sailed: 'move', ranks: 'move',
  treaty: 'treaty', caravan: 'trade', trained: 'realm', works: 'realm', town: 'realm', ships: 'realm', hungry: 'realm', snow: 'realm', road: 'realm', renamed: 'realm', camp: 'war',
};
function aboutOf(e: CampaignEvent, by: SideId, me: SideId): LogLine['about'] {
  // A general falls in a battle, or comes of age in a city.
  if (e.kind === 'general' && e.place) return 'realm';
  // Men who join or leave the ranks in a city, and not an army that is split or joined.
  if (e.kind === 'ranks' && e.army === undefined) return 'realm';
  // A strange fleet comes into sight. His own ships are built, or lost in a storm.
  if (e.kind === 'ships' && e.fleet !== undefined && by !== me) return 'move';
  return ABOUT[e.kind];
}

/** Whom a line is about: whoever the event names, whoever holds the place now, or whose army or fleet it is. Else the player. */
function by(l: Land, was: CampaignState, s: CampaignState, e: CampaignEvent): SideId {
  if (e.faction) return e.faction;
  const army = e.army === undefined ? undefined : (s.armies.find(a => a.id === e.army) ?? was.armies.find(a => a.id === e.army))?.faction;
  if (army && e.kind !== 'taken') return army;
  const p = e.place === undefined ? undefined : l.placeById.get(e.place);
  if (p) return holderOf(s, p);
  return (e.fleet === undefined ? undefined : (s.fleets?.find(f => f.id === e.fleet) ?? was.fleets?.find(f => f.id === e.fleet))?.faction) ?? s.player;
}

/** The log with what an order brought. What came before the new turn was told belongs to the old one. The same line is not said twice in a turn: it leads to where that was last. */
export function logged(l: Land, was: CampaignState, s: CampaignState, events: readonly CampaignEvent[]): CampaignState {
  const begins = events.findIndex(e => e.kind === 'turn'), log = [...(s.log ?? [])], had = new Map<string, number>();
  log.forEach((x, i) => { if (x.turn >= was.turn) had.set(`${x.turn} ${x.text}`, i); });
  let more = false;
  events.forEach((e, i) => {
    const who = by(l, was, s, e), about = aboutOf(e, who, s.player), turn = i < begins ? was.turn : s.turn, key = `${turn} ${e.text}`, old = had.get(key);
    if (!e.text) return;
    if (old !== undefined) { if (e.hex && log[old]!.hex !== e.hex) { log[old] = { ...log[old]!, hex: e.hex }; more = true; } return; }
    had.set(key, log.length); more = true;
    log.push({ turn, about, by: who, text: e.text, ...(e.hex && { hex: e.hex }) });
  });
  return more ? { ...s, log: fitting(log) } : s;
}

/** Where the reason for a refused order stands: with the news that kind of order brings. */
const ASKED: Readonly<Record<(CampaignOrder | SeaOrder)['kind'], LogLine['about']>> = {
  march: 'move', halt: 'move', split: 'move', stand: 'move', join: 'move', garrison: 'move', gather: 'move', sail: 'move', embark: 'move', land: 'move', detach: 'move', endTurn: 'move',
  muster: 'realm', tax: 'realm', recruit: 'realm', equip: 'realm', cancel: 'realm', refill: 'realm', disband: 'realm', erect: 'realm', abandon: 'realm', grow: 'realm', buyGrain: 'realm', found: 'realm', build: 'realm', pave: 'realm', camp: 'war',
  parley: 'treaty', honor: 'treaty', declare: 'treaty', envoy: 'treaty', recall: 'treaty', offer: 'treaty', answer: 'treaty', call: 'treaty', trade: 'trade', battle: 'war', withdraw: 'war', seaBattle: 'war',
};
/** The log with the reason why an order was refused, once a turn, and where the army, the fleet or the place it was for is. */
export function refused(l: Land, s: CampaignState, o: CampaignOrder | SeaOrder, reason: string): CampaignState {
  if (!reason || s.log?.some(x => x.turn === s.turn && x.text === reason)) return s;
  const hex = o.kind === 'pave' ? l.roads.find(r => r.id === o.road)?.hexes[0] : 'army' in o ? s.armies.find(a => a.id === o.army)?.hex : 'fleet' in o ? s.fleets?.find(f => f.id === o.fleet)?.hex : 'place' in o && o.place ? l.placeById.get(o.place)?.hex : undefined;
  return { ...s, log: fitting([...(s.log ?? []), { turn: s.turn, about: ASKED[o.kind], refused: true, by: s.player, text: reason, ...(hex && { hex }) }]) };
}

/** A save has only so much room. The marches of long ago go first, then what was trained and traded, then the oldest of the rest. */
function fitting(log: LogLine[]): LogLine[] {
  const first = (part: number, ...about: LogLine['about'][]): number => { const i = log.findIndex(x => about.includes(x.about)); return i < LOG_MOST * part ? i : -1; };
  while (log.length > LOG_MOST) { const move = first(0.75, 'move'), i = move < 0 ? first(0.5, 'realm', 'trade') : move; log.splice(Math.max(i, 0), 1); }
  return log;
}
