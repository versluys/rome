// The five smaller pieces of news on the campaign map (#406): an envoy waits for him, an elite unit is ready, a town of
// his stands, his smiths, his buildings. Here is which of them an order brings and which of those are heard. The queue
// they wait in, behind a battle and good and bad news, is in map-listener.ts.
//
// Calm first: at most two of them in one turn, each at most once, in the order of MINOR. Each is decided from the kind of
// the event and from the campaign's state, never from its words, and only about what is his.
import type { CampaignEvent, CampaignState } from '../shared/campaign';
import type { TYPES } from '../data/units';
import { BUILT, ELITE, ENVOY, MINOR, SMITHS, STANDS } from './map-cues';

/** What of the campaign's state they are decided from. */
export type NewsBooks = Pick<CampaignState, 'turn' | 'player' | 'regions' | 'towns' | 'economy' | 'envoys'>;
/** Which of them a turn has brought already. Kept with the good and bad news, so it outlives the map too. */
export interface MinorHeard { turn: string; cues: string[] }

/** So many of the five in one turn. */
export const MINOR_MOST = 2;
/** Seconds before the next big sound may begin after one of these, and how long one waits for its turn: a season, a battle, good and bad news may all come first. */
export const MINOR_ROOM = 2.2, MINOR_WAITS = 12;

type Types = typeof TYPES;
/** The types of unit marked `elite` in src/data/units.ts. Sound takes only types from there, so they are named here, and the typecheck fails when this list and that file differ. */
const ELITES: Readonly<Record<{ [K in keyof Types]: Types[K] extends { readonly elite: true } ? K : never }[keyof Types], true>> = { rr_bolts: true, ta_whistle: true, al_sealed: true, hc_mourned: true };
/** The place is his now. */
const his = (s: NewsBooks, place: string | undefined): boolean => { const id = place?.slice(place.indexOf(':') + 1) ?? ''; return !!place && (place.startsWith('capital:') ? s.regions[id] : s.towns[id]) === s.player; };

/** Which of the five an event is, or none. `was` and `now`: the campaign before and after the order that brought it. */
export function minorOf(e: CampaignEvent, was: NewsBooks, now: NewsBooks): string | null {
  switch (e.kind) {
    // The event does not say which unit it was. The state before does: who was in training there, and is due by now.
    case 'trained': return his(now, e.place) && was.economy?.training.some(t => t.place === e.place && t.ready <= now.turn && t.t in ELITES && !now.economy?.training.some(x => x.id === t.id)) ? ELITE : null;
    case 'treaty': return e.treaty === 'offer' && now.envoys?.some(x => x.id === e.envoy && x.faction !== now.player && x.to === now.player && x.brings && x.there !== undefined && !x.home) ? ENVOY : null;
    case 'town': return e.town === 'stands' && his(now, e.place) ? STANDS : null;
    case 'works':
      if (!his(now, e.place)) return null;
      if (e.works === 'first') return SMITHS;
      if (e.works === 'stands') return e.building === 'foundry' || e.building === 'forge' ? SMITHS : BUILT;
      return e.works === 'grown' ? BUILT : null;
    default: return null;
  }
}

export class MinorNews {
  private was: NewsBooks | null = null; private now: NewsBooks | null = null;
  private turn = '';
  /** Of the last order: all it brings, what of it he has been told, and the bigger news he has yet to be told. */
  private all = new Set<string>(); private told = new Set<string>(); private ahead = new Set<CampaignEvent>();

  /** `silent`: there is no file for a cue, so another may have its place. */
  constructor(private readonly heard: MinorHeard, private readonly silent: (cue: string) => boolean) {}

  /** An order was carried out. `turn`: the turn its news belongs to. `big`: it makes one of the bigger sounds when he is told. */
  ordered(events: readonly CampaignEvent[], was: NewsBooks, now: NewsBooks, turn: string, big: (e: CampaignEvent) => boolean): void {
    this.was = was; this.now = now; this.turn = turn; this.told = new Set(); this.ahead = new Set(events.filter(big));
    this.all = new Set(events.flatMap(e => minorOf(e, was, now) ?? []));
  }
  /** The player is told of this now. `covered`: the map is silent, so it makes no sound, now or later. */
  tell(e: CampaignEvent, covered: boolean): void {
    this.ahead.delete(e);
    const cue = this.was && this.now && minorOf(e, this.was, this.now);
    if (!cue) return;
    if (covered) this.all.delete(cue); else this.told.add(cue);
  }
  /** Something covers the map: what was not heard yet is let go. */
  drop(): void { for (const cue of this.told) this.all.delete(cue); this.told.clear(); }

  /**
   * What is to be heard now, in its order. It waits until he has been told of all bigger news of this order and of those
   * that will be heard, or until everything has been shown (`over`).
   */
  take(over: boolean): string[] {
    if (!this.told.size) return [];
    const { heard, told, turn } = this;
    if (heard.turn !== turn) { heard.turn = turn; heard.cues = []; }
    const pick = (from: ReadonlySet<string>): string[] => MINOR.filter(c => from.has(c) && !heard.cues.includes(c) && !this.silent(c)).slice(0, Math.max(0, MINOR_MOST - heard.cues.length));
    if (!over && (this.ahead.size || pick(this.all).some(c => !told.has(c)))) return [];
    const out = pick(told);
    told.clear(); heard.cues.push(...out);
    return out;
  }
}
