// The window with the other factions (#378): how he stands with each, what they think of a truce, his envoy to them, and
// the way to war. Every number and reason is the engine's.
import { FACTION_COLORS } from '../render/style/palettes';
import { FACTION_NAMES, type CampaignEvent, type CampaignView, type EnvoyView, type HouseOrder, type PlaceId, type PlaceView, type RelationView } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { h } from '../ui/aar/dom';
import { heading, many } from './household';
import { button, explained, keyed, type Page } from './page';
import { listed } from './smiths';

export type Treaties = NonNullable<CampaignView['books']['diplomacy']>;
export interface TreatiesInput {
  readonly player: FactionCode;
  readonly book: Treaties;
  readonly places: ReadonlyMap<PlaceId, PlaceView>;
  /** What they answered to the last offer. */
  readonly answer: CampaignEvent | null;
  readonly wrong: string;
  order(o: HouseOrder): void;
  /** Asks first. */
  war(r: RelationView): void;
  /** Close the window and show it on the map. Missing when the map cannot. */
  readonly show?: (hex: string) => void;
}

/** How long a truce he can offer with one press, in turns: from one year to three. */
export const TRUCES = [4, 8, 12] as const;

const TIP = [
  'Peace\tYour armies may not enter their land, and theirs may not enter yours. One that is there when peace comes walks out by itself.',
  'War\tYou declare it, and it begins next turn. You cannot declare it while an army of yours stands in their land.',
  'Truce\tNo war for so many turns. Whoever declares war all the same breaks his word, and everybody remembers it for three years.',
  'Envoy\tTakes your offer to one of their cities. An army of somebody you are at war with, that he meets on the way, sends him home.',
].join('\n');

/** "Truce, 6 turns left". */
export function stanceWords(r: RelationView): string {
  if (r.stance === 'war') return 'War';
  if (r.war) return 'War begins next turn';
  return r.stance === 'truce' ? `Truce, ${many(r.turns ?? 1, 'turn')} left` : 'Peace';
}

export function treatiesPage(i: TreatiesInput): Page {
  const { book } = i, all = book.relations(), mine = [...book.envoys().values()].filter(e => e.mine);
  const name = (p: PlaceId): string => i.places.get(p)?.name ?? 'their city';
  const line = (text: string, cls = ''): HTMLElement => h('p', { class: cls, text });

  const envoy = (r: RelationView, e: EnvoyView | undefined): (Node | false)[] => {
    const f = r.faction, on = i.show && e && keyed(button('Show on the map', () => i.show!(e.hex)), `show:${f}`);
    if (!e) {
      const way = book.route(f);
      if (!way) return [line(`No way leads to a city of ${FACTION_NAMES[f]} now.`, 'quiet')];
      const send = keyed(button('', () => i.order({ kind: 'envoy', from: way.from, to: way.to })), `envoy:${f}`);
      send.append('Send an envoy', h('small', { text: `to ${name(way.to)}, ${many(way.turns, 'turn')}` }));
      return [h('div', { class: 'acts' }, send)];
    }
    const back = keyed(button('Call him back', () => i.order({ kind: 'recall', envoy: e.id })), `recall:${f}`);
    if (e.turns) return [line(`Your envoy is ${many(e.turns, 'turn')} from ${name(e.goal!)}.`), h('div', { class: 'acts' }, on, back)];
    const offers = TRUCES.map(turns => {
      const ok = book.canOffer(e.id, [{ t: 'truce', turns }]), b = keyed(button(many(turns, 'turn'), () => i.order({ kind: 'offer', envoy: e.id, terms: [{ t: 'truce', turns }] }), 'main'), `offer:${f}:${turns}`);
      if (ok !== true) { b.disabled = true; b.title = ok; }
      return b;
    });
    return [line(`Your envoy is in ${name(e.goal!)}. Offer a truce of`), h('div', { class: 'acts' }, ...offers), h('div', { class: 'acts' }, on, back)];
  };

  const card = (r: RelationView): HTMLElement => {
    const f = r.faction, own = mine.filter(e => e.to === f), e = own.find(x => !x.home), said = i.answer?.faction === f ? i.answer : null, c = FACTION_COLORS[f];
    const war = r.mayDeclare === true && keyed(button('Declare war', () => i.war(r), 'danger'), `war:${f}`);
    return h('section', { class: `panel power ${r.war ? 'war' : r.stance}`, style: `--lead:${c.lead};--trim:${c.trim}` },
      h('div', { class: 'headline' }, h('i', { class: 'swatch', 'aria-hidden': 'true' }), heading(FACTION_NAMES[f], f), h('b', { class: 'stance', text: stanceWords(r) })),
      said && h('p', { class: said.treaty === 'yes' ? 'said good' : 'said no', role: 'status', text: said.text }),
      r.wars.length > 0 && line(`At war with ${listed(r.wars.map(x => FACTION_NAMES[x]))}`, 'quiet'),
      h('div', { class: 'mood' }, h('h3', { text: 'What they think of a truce' }), h('ul', {}, ...r.mood.map(m => h('li', { class: m.leans > 0 ? 'for' : 'against' }, h('i', { role: 'img', 'aria-label': m.leans > 0 ? 'for it' : 'against it' }), m.text)))),
      ...envoy(r, e),
      own.some(x => x.home) && !e && line('Your last envoy is on the way home.', 'quiet'),
      typeof r.mayDeclare === 'string' && r.stance !== 'war' && !r.war && line(r.mayDeclare, 'quiet'),
      war && h('div', { class: 'acts end' }, war));
  };

  return {
    title: 'Treaties', backLabel: 'Back to map', cls: 'house', wrong: i.wrong, tools: [explained(h('span', { class: 'quiet', text: 'How it works' }), TIP, 'howto')],
    body: [h('div', { class: 'powers' }, ...all.map(card))],
  };
}
