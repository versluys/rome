// The news of the whole campaign (Eric, Dec 26, #382): what the player was told, kept in the state so that every save has it.
// It is made from the events he hears, after the fog of war has been over them, so nothing gets in that he did not know.
// Who walked or ran where, who came into sight and what he ordered himself is not news a season later, and is left out.
import type { CampaignEvent, CampaignState, LogLine } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import type { Land } from './land';
import { holderOf } from './places';
import { LOG_MOST } from './rules';

const ABOUT: Partial<Record<CampaignEvent['kind'], LogLine['about']>> = {
  battle: 'war', seaBattle: 'war', taken: 'war', end: 'war', general: 'war',
  treaty: 'treaty', caravan: 'trade', trained: 'realm', works: 'realm', town: 'realm', ships: 'realm', hungry: 'realm', snow: 'realm',
};

/** Whom a line is about: whoever the event names, whoever holds the place now, or whose army or fleet it is. Else the player. */
function by(l: Land, was: CampaignState, s: CampaignState, e: CampaignEvent): FactionCode {
  if (e.faction) return e.faction;
  const army = e.army === undefined ? undefined : (s.armies.find(a => a.id === e.army) ?? was.armies.find(a => a.id === e.army))?.faction;
  if (army && e.kind !== 'taken') return army;
  const p = e.place === undefined ? undefined : l.placeById.get(e.place);
  if (p) return holderOf(s, p);
  return (e.fleet === undefined ? undefined : (s.fleets?.find(f => f.id === e.fleet) ?? was.fleets?.find(f => f.id === e.fleet))?.faction) ?? s.player;
}

/** The log with what an order brought. What came before the new turn was told belongs to the old one. The same line is not said twice in a turn. */
export function logged(l: Land, was: CampaignState, s: CampaignState, events: readonly CampaignEvent[]): CampaignState {
  const begins = events.findIndex(e => e.kind === 'turn'), log = [...(s.log ?? [])], had = new Set(log.filter(x => x.turn >= was.turn).map(x => `${x.turn} ${x.text}`));
  let more = false;
  events.forEach((e, i) => {
    // A general falls in a battle, or comes of age in a city.
    const about = e.kind === 'general' && e.place ? 'realm' : ABOUT[e.kind], turn = i < begins ? was.turn : s.turn, key = `${turn} ${e.text}`;
    if (!about || !e.text || had.has(key)) return;
    had.add(key); more = true;
    log.push({ turn, about, by: by(l, was, s, e), text: e.text, ...(e.hex && { hex: e.hex }) });
  });
  if (!more) return s;
  // A save has only so much room. What was trained and traded long ago goes first, then the oldest of the rest.
  for (let over = log.length - LOG_MOST; over > 0; over--) { const i = log.findIndex(x => x.about === 'realm' || x.about === 'trade'); log.splice(i < 0 || i > LOG_MOST / 2 ? 0 : i, 1); }
  return { ...s, log };
}
