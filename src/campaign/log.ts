// The news of the whole campaign (Eric, Dec 26, #382): every line the player was told, kept in the state so that every save has it.
// It is made from the events he hears, after the fog of war has been over them, so nothing gets in that he did not know.
// Every notice of the map is in it, his own marches and orders too (Eric, Dec 27, #389). Only the line of a new season is not: the log is laid out by seasons.
import type { CampaignEvent, CampaignState, LogLine } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import type { Land } from './land';
import { holderOf } from './places';
import { LOG_MOST } from './rules';

/** Every kind has its place here, so that a new one cannot be forgotten. */
const ABOUT: Readonly<Record<Exclude<CampaignEvent['kind'], 'turn'>, LogLine['about']>> = {
  battle: 'war', seaBattle: 'war', met: 'war', slipped: 'war', sheltered: 'war', taken: 'war', end: 'war', general: 'war',
  marched: 'move', spotted: 'move', sailed: 'move', ranks: 'move',
  treaty: 'treaty', caravan: 'trade', trained: 'realm', works: 'realm', town: 'realm', ships: 'realm', hungry: 'realm', snow: 'realm',
};
function aboutOf(e: CampaignEvent, by: FactionCode, me: FactionCode): LogLine['about'] | undefined {
  if (e.kind === 'turn') return undefined;
  // A general falls in a battle, or comes of age in a city.
  if (e.kind === 'general' && e.place) return 'realm';
  // Men who join or leave the ranks in a city, and not an army that is split or joined.
  if (e.kind === 'ranks' && e.army === undefined) return 'realm';
  // A strange fleet comes into sight. His own ships are built, or lost in a storm.
  if (e.kind === 'ships' && e.fleet !== undefined && by !== me) return 'move';
  return ABOUT[e.kind];
}

/** Whom a line is about: whoever the event names, whoever holds the place now, or whose army or fleet it is. Else the player. */
function by(l: Land, was: CampaignState, s: CampaignState, e: CampaignEvent): FactionCode {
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
    if (!about || !e.text) return;
    if (old !== undefined) { if (e.hex && log[old]!.hex !== e.hex) { log[old] = { ...log[old]!, hex: e.hex }; more = true; } return; }
    had.set(key, log.length); more = true;
    log.push({ turn, about, by: who, text: e.text, ...(e.hex && { hex: e.hex }) });
  });
  return more ? { ...s, log: fitting(log) } : s;
}

/** A save has only so much room. The marches of long ago go first, then what was trained and traded, then the oldest of the rest. */
function fitting(log: LogLine[]): LogLine[] {
  const first = (part: number, ...about: LogLine['about'][]): number => { const i = log.findIndex(x => about.includes(x.about)); return i < LOG_MOST * part ? i : -1; };
  while (log.length > LOG_MOST) { const move = first(0.75, 'move'), i = move < 0 ? first(0.5, 'realm', 'trade') : move; log.splice(Math.max(i, 0), 1); }
  return log;
}
