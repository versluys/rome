// The window with the other factions (#378): how he stands with each, what they think of a truce, his envoy to them, and
// the way to war. Every number and reason is the engine's.
import { FACTION_COLORS } from '../render/style/palettes';
import { FACTION_NAMES, type CampaignEvent, type CampaignView, type EnvoyView, type HouseOrder, type MetalView, type PlaceId, type PlaceView, type RelationView, type Term } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { h } from '../ui/aar/dom';
import { heading, many, num } from './household';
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
  /** The offer he is putting together for a faction. */
  draft(f: FactionCode): Draft;
  change(f: FactionCode, d: Draft, see: string): void;
  order(o: HouseOrder): void;
  /** Asks first. */
  war(r: RelationView): void;
  /** Close the window and show it on the map. Missing when the map cannot. */
  readonly show?: (hex: string) => void;
}

/** How long a truce he can offer, in turns: from one year to three. */
export const TRUCES = [4, 8, 12] as const;
/** Coin he can put on the table, and for how many turns when it is paid every turn. Passage is for as long. */
export const COINS = [100, 250, 500, 1000, 2000, 4000] as const, FOR_TURNS = 8;
/** An offer he puts together. `coin`: above 0 he pays, below 0 they do. `open`: the mouths that are in it (`MouthView.harbor`). `metal`: the promises on metal that are (`metalKey`). */
export interface Draft { readonly truce: number; readonly coin: number; readonly every: boolean; readonly open: readonly string[]; readonly metal: readonly string[] }
export const EMPTY: Draft = { truce: 8, coin: 0, every: false, open: [], metal: [] };
export const metalKey = (m: MetalView): string => `${m.mine ? 'mine' : 'theirs'}-${m.not ?? 'open'}`;
/** What the engine is asked for. */
export function termsOf(d: Draft, me: FactionCode, r: RelationView): Term[] {
  const open = (r.mouths ?? []).filter(m => d.open.includes(m.harbor));
  return [
    ...(d.truce ? [{ t: 'truce' as const, turns: d.truce }] : []),
    ...open.map(m => ({ t: 'passage' as const, by: m.mine ? me : r.faction, harbor: m.harbor, turns: FOR_TURNS })),
    ...(r.metal ?? []).filter(m => d.metal.includes(metalKey(m))).map(m => ({ t: 'metal' as const, by: m.mine ? me : r.faction, turns: FOR_TURNS, ...(m.not && { not: m.not }) })),
    ...(d.coin ? [{ t: 'coin' as const, by: d.coin > 0 ? me : r.faction, coin: Math.abs(d.coin), ...(d.every && { turns: FOR_TURNS }) }] : []),
  ];
}

const TIP = [
  'Peace\tYour armies may not enter their land, and theirs may not enter yours. One that is there when peace comes walks out by itself.',
  'War\tYou declare it, and it begins next turn. You cannot declare it while an army of yours stands in their land.',
  'Truce\tNo war for so many turns. Whoever declares war all the same breaks his word, and everybody remembers it for three years.',
  'Coin\tPaid at once, or every turn for eight turns. Whoever cannot pay what was promised has broken his word.',
  'Passage\tWhoever holds the mouth of a river or a bay decides whose ships pass. When the time is over, ships inside have two turns to leave.',
  'Metal\tA promise to sell is no delivery. Your cities still send for a load when they run short, pay for it, and take the cheapest. Who promises to sell you metal does so even while you hold places of theirs. Who promises to sell a third none keeps metal from him. You can go back on your promise under Trade, and everybody remembers it for three years.',
  'Refused\tWhen coin would change their mind they name a price. Take it, or make one more offer. After that your envoy goes home.',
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
    const d = i.draft(f), terms = termsOf(d, i.player, r), ok = book.canOffer(e.id, terms);
    const chip = (key: string, text: string, on: boolean, next: Partial<Draft>): HTMLElement => { const b = keyed(button(text, () => i.change(f, { ...d, ...next }, `${key}:${f}`), on ? 'on' : ''), `${key}:${f}`); b.setAttribute('aria-pressed', String(on)); return b; };
    const row = (title: string, ...chips: (Node | false)[]): HTMLElement => h('div', { class: 'row', role: 'group', 'aria-label': title }, h('h3', { text: title }), h('div', { class: 'chips' }, ...chips));
    const much = Math.abs(d.coin), side = d.coin < 0 ? -1 : 1, make = keyed(button('Make this offer', () => i.order({ kind: 'offer', envoy: e.id, terms }), 'main'), `offer:${f}`);
    if (ok !== true) make.disabled = true;
    return [
      line(`Your envoy is in ${name(e.goal!)}.`),
      !!e.asks && h('div', { class: 'asks' }, line(e.asks.words), h('div', { class: 'acts' }, (() => { const b = keyed(button('Agree to that', () => i.order({ kind: 'offer', envoy: e.id, terms: e.asks!.terms }), 'main'), `asks:${f}`), can = book.canOffer(e.id, e.asks!.terms); if (can !== true) { b.disabled = true; b.append(h('small', { text: can })); } return b; })())),
      h('div', { class: 'draft' },
        row('Truce', chip('truce0', 'None', !d.truce, { truce: 0 }), ...TRUCES.map(n => chip(`truce${n}`, many(n, 'turn'), d.truce === n, { truce: n }))),
        row('Coin', chip('none', 'None', !d.coin, { coin: 0 }), chip('pay', 'You pay', d.coin > 0, { coin: much || COINS[2] }), chip('get', 'They pay', d.coin < 0, { coin: -(much || COINS[2]) })),
        d.coin !== 0 && h('div', { class: 'chips sub sums' }, ...COINS.map(n => chip(`coin${n}`, num(n), much === n, { coin: side * n }))),
        d.coin !== 0 && h('div', { class: 'chips sub' }, chip('once', 'At once', !d.every, { every: false }), chip('every', `Every turn, for ${many(FOR_TURNS, 'turn')}`, d.every, { every: true })),
        !!r.mouths?.length && row('Passage', ...r.mouths.map(m => { const on = d.open.includes(m.harbor); return chip(`open-${m.harbor}`, `${m.mine ? 'Their' : 'Your'} ships through ${m.name}, ${many(FOR_TURNS, 'turn')}`, on, { open: on ? d.open.filter(x => x !== m.harbor) : [...d.open, m.harbor] }); })),
        ...[false, true].map(mine => { const all = (r.metal ?? []).filter(m => m.mine === mine); return all.length > 0 && row(mine ? 'You sell' : 'They sell', ...all.map(m => { const k = metalKey(m), on = d.metal.includes(k); return chip(`metal-${k}`, m.not ? `None to ${FACTION_NAMES[m.not]}` : `Metal to ${mine ? 'them' : 'you'}`, on, { metal: on ? d.metal.filter(x => x !== k) : [...d.metal, k] }); })); }),
        d.metal.length > 0 && line(`What is promised about metal holds for ${many(FOR_TURNS, 'turn')}.`, 'quiet'),
        ...(r.metal ?? []).flatMap(m => (m.note && d.metal.includes(metalKey(m)) ? [line(m.note)] : [])),
        ok !== true && line(ok, 'quiet')),
      h('div', { class: 'acts' }, make), h('div', { class: 'acts' }, on, back)];
  };

  const card = (r: RelationView): HTMLElement => {
    const f = r.faction, own = mine.filter(e => e.to === f), e = own.find(x => !x.home), said = i.answer?.faction === f ? i.answer : null, c = FACTION_COLORS[f];
    const war = r.mayDeclare === true && keyed(button('Declare war', () => i.war(r), 'danger'), `war:${f}`);
    return h('section', { class: `panel power ${r.war ? 'war' : r.stance}`, style: `--lead:${c.lead};--trim:${c.trim}` },
      h('div', { class: 'headline' }, h('i', { class: 'swatch', 'aria-hidden': 'true' }), heading(FACTION_NAMES[f], f), h('b', { class: 'stance', text: stanceWords(r) })),
      said && h('p', { class: said.treaty === 'yes' ? 'said good' : 'said no', role: 'status', text: said.text }),
      r.brings && h('div', { class: 'brings' }, h('h3', { text: `Their envoy is in ${name(r.brings.at)}` }), h('ul', {}, ...r.brings.words.map(text => h('li', { text }))),
        h('div', { class: 'acts' }, (() => { const { envoy: id, may } = r.brings!, b = keyed(button('Agree', () => i.order({ kind: 'answer', envoy: id, yes: true }), 'main'), `agree:${f}`); if (may !== true) { b.disabled = true; b.append(h('small', { text: may })); } return b; })(), keyed(button('Refuse', () => i.order({ kind: 'answer', envoy: r.brings!.envoy, yes: false })), `refuse:${f}`)),
        line(r.brings.turns === 1 ? 'He leaves at the end of this turn.' : `He waits ${many(r.brings.turns, 'turn')}.`, 'quiet')),
      !!r.pacts?.length && h('ul', { class: 'pacts' }, ...r.pacts.map(p => h('li', {}, `${p.words}, ${many(p.turns, 'turn')} left`, !!p.note && line(`No load is on the way. ${p.note}`, 'quiet')))),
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
