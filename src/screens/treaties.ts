// The window with the other factions (#378): how he stands with each, what they think of a truce, his envoy to them, and
// the way to war. Every number and reason is the engine's.
import { colorsOf } from '../render/style/palettes';
import { FACTION_NAMES, type CampaignEvent, type CampaignView, type EnvoyView, type HouseOrder, type MetalView, type PlaceId, type PlaceView, type HeirId, type RelationView, type Term, type SideId } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { heading, many, num } from './household';
import { LEADERS } from './leader-pictures';
import { button, explained, keyed, type Page } from './page';
import { isHeir, SIBLING_TIP, siblingNodes } from './siblings';
import { listed } from './smiths';

export type Treaties = NonNullable<CampaignView['books']['diplomacy']>;
export interface TreatiesInput {
  readonly player: SideId;
  readonly book: Treaties;
  readonly places: ReadonlyMap<PlaceId, PlaceView>;
  /** What they answered to the last offer. */
  readonly answer: CampaignEvent | null;
  readonly wrong: string;
  /** The offer he is putting together for a faction. */
  draft(f: SideId): Draft;
  change(f: SideId, d: Draft, see: string): void;
  order(o: HouseOrder): void;
  /** Asks first. */
  war(r: RelationView): void;
  /** Close the window and show it on the map. Missing when the map cannot. */
  readonly show?: (hex: string) => void;
  /** Whose earlier letters he has unfolded (#420), and the press that does it. */
  readonly earlier?: ReadonlySet<SideId>;
  fold?(f: SideId): void;
  /** The face of an heir beside their newest letter. */
  readonly face?: (who: HeirId) => Node | null;
}

/** How long what he offers can run, in turns: from one year to three. One length holds for all of it (Eric, Dec 31, #427). */
export const LENGTHS = [4, 8, 12] as const;
/** Coin he can put on the table. */
export const COINS = [100, 250, 500, 1000, 2000, 4000] as const;
/** An offer he puts together. `turns`: how long everything in it runs that is not done at once. `coin`: above 0 he pays, below 0 they do. `open`: the mouths that are in it (`MouthView.harbor`). `metal`: the promises on metal that are (`metalKey`). */
export interface Draft { readonly turns: number; readonly truce: boolean; readonly coin: number; readonly every: boolean; readonly open: readonly string[]; readonly metal: readonly string[]; /** Who gives up the throne in it. */ readonly throne?: 'they' | 'you'; /** They share what they see. */ readonly intel?: boolean }
export const EMPTY: Draft = { turns: 8, truce: true, coin: 0, every: false, open: [], metal: [] };
export const metalKey = (m: MetalView): string => `${m.mine ? 'mine' : 'theirs'}-${m.not ?? 'open'}`;
/** What the engine is asked for. */
export function termsOf(d: Draft, me: SideId, r: RelationView): Term[] {
  const open = (r.mouths ?? []).filter(m => d.open.includes(m.harbor));
  return [
    // Allies need no truce.
    ...(r.throne && d.throne ? [{ t: 'throne' as const, by: d.throne === 'you' ? me : r.faction }] : d.truce && !r.ally ? [{ t: 'truce' as const, turns: d.turns }] : []),
    ...(d.intel ? [{ t: 'intel' as const, by: r.faction, turns: d.turns }] : []),
    ...open.map(m => ({ t: 'passage' as const, by: m.mine ? me : r.faction, harbor: m.harbor, turns: d.turns })),
    ...(r.metal ?? []).filter(m => d.metal.includes(metalKey(m))).map(m => ({ t: 'metal' as const, by: m.mine ? me : r.faction, turns: d.turns, ...(m.not && { not: m.not }) })),
    ...(d.coin ? [{ t: 'coin' as const, by: d.coin > 0 ? me : r.faction, coin: Math.abs(d.coin), ...(d.every && { turns: d.turns }) }] : []),
  ];
}

const TIP = [
  'Peace\tYour armies may not enter their land, and theirs may not enter yours. One that is there when peace comes walks out by itself.',
  'War\tYou declare it, and it begins next turn. You cannot declare it while an army of yours stands in their land.',
  'Truce\tNo war for so many turns. Whoever declares war all the same breaks his word, and everybody remembers it for three years.',
  'Turns\tEverything in the treaty that is not done at once runs for so many turns. The longer it is, the more each part weighs with them.',
  'Coin\tPaid at once, or every turn while the treaty runs. Whoever cannot pay what was promised has broken his word.',
  'Passage\tWhoever holds the mouth of a river or a bay decides whose ships pass. When the time is over, ships inside have two turns to leave.',
  'Metal\tA promise to sell is no delivery. Your cities still send for a load when they run short, pay for it, and take the cheapest. Who promises to sell you metal does so even while you hold places of theirs. Who promises to sell a third none keeps metal from him. You can go back on your promise under Trade, and everybody remembers it for three years.',
  'Intel\tThey show you what they see: their own armies and garrisons, and everybody near their land, armies and fleets. It ends with the treaty, or at once with a war.',
  'Throne\tOnly between heirs. Whoever gives it up becomes the ally of the other. Allies may cross each other\'s land. Yours joins your wars, and you name the city it goes for, but its own generals decide when they are strong enough. It can be anybody\'s city: your ally declares war for it, and breaks its own word if it has to. Your word stays whole, but those you set it on hold it against you for three years. Its regions count for your victory. If you give up yours you cannot win until you claim it again. You do that under Treaties, or by taking the city of the council. That is war, and a broken word.',
  'Refused\tWhen coin would change their mind they name a price. Take it, or make one more offer. After that your envoy goes home.',
  'Envoy\tTakes your offer to one of their cities. An army of somebody you are at war with, that he meets on the way, sends him home.',
].join('\n');

/** "Truce, 6 turns left". */
export function stanceWords(r: RelationView): string {
  if (r.stance === 'war') return 'War';
  if (r.war) return 'War begins next turn';
  if (r.ally) return 'Ally';
  return r.stance === 'truce' ? `Truce, ${many(r.turns ?? 1, 'turn')} left` : 'Peace';
}

/** What runs between them, by how long it still does, so that no length stands there twice. `turns` is missing where the headline has said it with the truce. */
export function running(r: RelationView): { readonly turns?: number; readonly pacts: NonNullable<RelationView['pacts']> }[] {
  const all = r.pacts ?? [], said = r.stance === 'truce' && !r.war ? r.turns : undefined;
  return [...new Set(all.map(p => p.turns))].map(n => ({ ...(n !== said && { turns: n }), pacts: all.filter(p => p.turns === n) }));
}

export function treatiesPage(i: TreatiesInput): Page {
  const { book } = i, all = book.relations(), mine = [...book.envoys().values()].filter(e => e.mine);
  const name = (p: PlaceId): string => i.places.get(p)?.name ?? 'their city';
  const line = (text: string, cls = ''): HTMLElement => h('p', { class: cls, text });
  const { player } = i, siblings = (r: RelationView): (Node | false)[] => (isHeir(player) ? siblingNodes(r, { to: player, order: i.order, place: p => i.places.get(p)?.name, earlier: !!i.earlier?.has(r.faction), fold: () => i.fold?.(r.faction), ...(i.show && { show: i.show }), ...(i.face && { face: i.face }) }) : []);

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
        row('Turns', ...LENGTHS.map(n => chip(`turns${n}`, num(n), d.turns === n, { turns: n }))),
        !!r.throne && row('Throne', chip('throne0', 'None', !d.throne, { throne: undefined }), chip('throneThey', 'They yield', d.throne === 'they', { throne: 'they' }), chip('throneYou', 'You yield', d.throne === 'you', { throne: 'you' })),
        !r.ally && !(r.throne && d.throne) && row('Truce', chip('truce0', 'None', !d.truce, { truce: false }), chip('truce', 'Truce', d.truce, { truce: true })),
        row('Coin', chip('none', 'None', !d.coin, { coin: 0 }), chip('pay', 'You pay', d.coin > 0, { coin: much || COINS[2] }), chip('get', 'They pay', d.coin < 0, { coin: -(much || COINS[2]) })),
        d.coin !== 0 && h('div', { class: 'chips sub sums' }, ...COINS.map(n => chip(`coin${n}`, num(n), much === n, { coin: side * n }))),
        d.coin !== 0 && h('div', { class: 'chips sub' }, chip('once', 'At once', !d.every, { every: false }), chip('every', 'Every turn', d.every, { every: true })),
        row('Intel', chip('intel0', 'None', !d.intel, { intel: false }), chip('intel', 'They share', !!d.intel, { intel: true })),
        !!r.mouths?.length && row('Passage', ...r.mouths.map(m => { const on = d.open.includes(m.harbor); return chip(`open-${m.harbor}`, `${m.mine ? 'Their' : 'Your'} ships through ${m.name}`, on, { open: on ? d.open.filter(x => x !== m.harbor) : [...d.open, m.harbor] }); })),
        ...[false, true].map(mine => { const all = (r.metal ?? []).filter(m => m.mine === mine); return all.length > 0 && row(mine ? 'You sell' : 'They sell', ...all.map(m => { const k = metalKey(m), on = d.metal.includes(k); return chip(`metal-${k}`, m.not ? `None to ${FACTION_NAMES[m.not]}` : `Metal to ${mine ? 'them' : 'you'}`, on, { metal: on ? d.metal.filter(x => x !== k) : [...d.metal, k] }); })); }),
        ...(r.metal ?? []).flatMap(m => (m.note && d.metal.includes(metalKey(m)) ? [line(m.note)] : [])),
        ok !== true && line(ok, 'quiet')),
      h('div', { class: 'acts' }, make), h('div', { class: 'acts' }, on, back)];
  };

  /** What an ally does for him, and which city he can name to it. */
  const oath = (r: RelationView, a: NonNullable<RelationView['ally']>): (Node | false)[] => {
    const f = r.faction, c = a.call, on = c && i.show && keyed(button('Show on the map', () => i.show!(c.hex)), `target:${f}`);
    if (a.yields === 'you') return [line(`You gave up the throne for them. You cannot win until you claim it again, here${a.claim ? ` or by taking ${a.claim.name}` : ''}.`), !!c && line(c.words), !!on && h('div', { class: 'acts' }, on)];
    const stop = c && keyed(button('Name no city', () => i.order({ kind: 'call', ally: f, place: null })), `uncall:${f}`);
    const pick = (t: NonNullable<typeof a.targets>[number]): HTMLElement => { const b = keyed(button(t.name, () => i.order({ kind: 'call', ally: f, place: t.place }), c?.place === t.place ? 'on' : ''), `call:${t.place}`); if (t.hard) b.append(h('small', { text: 'too strong now' })); b.setAttribute('aria-pressed', String(c?.place === t.place)); return b; };
    // By who holds them: those it is at war with first, then who would be a new enemy, then those it has given its word.
    const all = a.targets ?? [], price = (t: (typeof all)[number]): number => (t.costs === 'word' ? 2 : t.costs === 'war' ? 1 : 0), holders = [...new Set([...all].sort((x, y) => price(x) - price(y)).map(t => t.holder))];
    const group = (g: SideId): (Node | false)[] => {
      const those = all.filter(t => t.holder === g), costs = those[0]!.costs;
      return [h('div', { class: 'row', role: 'group', 'aria-label': `Cities of ${FACTION_NAMES[g]}` }, h('h3', { text: FACTION_NAMES[g] }), h('div', { class: 'chips' }, ...those.map(pick))), !!costs && line(costs === 'word' ? `They would break their word to ${FACTION_NAMES[g]}.` : `They would declare war on ${FACTION_NAMES[g]}.`, 'quiet')];
    };
    return [
      line('They gave up the throne for you.'),
      h('div', { class: 'draft' }, h('h3', { text: 'City to take' }), ...(all.length ? holders.flatMap(group) : [line('Their armies cannot get to any city now.', 'quiet')])),
      !!c && line(c.words), !!c && h('div', { class: 'acts' }, on || false, stop || false),
    ];
  };

  const card = (r: RelationView): HTMLElement => {
    const f = r.faction, own = mine.filter(e => e.to === f), e = own.find(x => !x.home), said = i.answer?.faction === f ? i.answer : null, c = colorsOf(f);
    const war = r.mayDeclare === true && keyed(button(r.ally?.yields === 'you' ? 'Claim the throne again' : r.ally ? 'End the alliance' : 'Declare war', () => i.war(r), 'danger'), `war:${f}`);
    return h('section', { class: `panel power ${r.war ? 'war' : r.stance}`, style: `--lead:${c.lead};--trim:${c.trim}` },
      h('div', { class: 'headline' }, h('i', { class: 'swatch', 'aria-hidden': 'true' }), !!LEADERS[f] && h('img', { class: 'leader', src: LEADERS[f], alt: '' }), heading(FACTION_NAMES[f], f), h('b', { class: 'stance', text: stanceWords(r) })),
      said && h('p', { class: said.treaty === 'yes' ? 'said good' : 'said no', role: 'status', text: said.text }),
      ...siblings(r),
      r.brings && h('div', { class: 'brings' }, h('h3', { text: `Their envoy is in ${name(r.brings.at)}` }), h('ul', {}, ...r.brings.words.map(text => h('li', { text }))),
        h('div', { class: 'acts' }, (() => { const { envoy: id, may } = r.brings!, b = keyed(button('Agree', () => i.order({ kind: 'answer', envoy: id, yes: true }), 'main'), `agree:${f}`); if (may !== true) { b.disabled = true; b.append(h('small', { text: may })); } return b; })(), keyed(button('Refuse', () => i.order({ kind: 'answer', envoy: r.brings!.envoy, yes: false })), `refuse:${f}`)),
        line(r.brings.turns === 1 ? 'He leaves at the end of this turn.' : `He waits ${many(r.brings.turns, 'turn')}.`, 'quiet')),
      ...(r.ally ? oath(r, r.ally) : []),
      ...running(r).flatMap(({ turns, pacts }) => [turns !== undefined && line(`For ${many(turns, 'more turn')}`, 'quiet'), h('ul', { class: 'pacts' }, ...pacts.map(p => h('li', {}, p.words, !!p.note && line(`No load is on the way. ${p.note}`, 'quiet'))))]),
      r.wars.length > 0 && line(`At war with ${listed(r.wars.map(x => FACTION_NAMES[x]))}`, 'quiet'),
      !r.ally && h('div', { class: 'mood' }, h('h3', { text: 'What they think of a truce' }), h('ul', {}, ...r.mood.map(m => h('li', { class: m.leans > 0 ? 'for' : 'against' }, h('i', { role: 'img', 'aria-label': m.leans > 0 ? 'for it' : 'against it' }), m.text)))),
      ...envoy(r, e),
      own.some(x => x.home) && !e && line('Your last envoy is on the way home.', 'quiet'),
      typeof r.mayDeclare === 'string' && r.stance !== 'war' && !r.war && line(r.mayDeclare, 'quiet'),
      war && h('div', { class: 'acts end' }, war));
  };

  return {
    title: 'Treaties', backLabel: 'Back to map', cls: 'house', wrong: i.wrong, tools: [explained(h('span', { class: 'quiet', text: 'How it works' }), all.some(r => r.parley || r.promise) ? `${TIP}\n${SIBLING_TIP}` : TIP, 'howto')],
    body: [h('div', { class: 'powers' }, ...all.map(card))],
  };
}
