// Envoys (Eric, Dec 26, #378): somebody walks to a foreign city, makes an offer there and goes home. They walk anywhere,
// also through closed land. An army at war with them sends them home, unless it belongs to those they are sent to.
import { FACTION_NAMES, peopleOf, sidesOf, seasonOf, type CampaignState, type Envoy, type EnvoyView, type MetalView, type MouthView, type PlaceId, type Reason, type RelationView, type Term, type SideId } from '../shared/campaign';
import { findPath, reach, turnStops, type Path } from '../shared/march';
import { nearWin, targetsOf, withAim } from './aims';
import { sells } from './caravans';
import { isSibling, sharedFoe, toneOf, toneReason } from './grudges';
import { apart, type Land, type Place } from './land';
import type { News } from './news';
import { trades } from './partners';
import { allied, atPeace, bound, mayDeclare, relationOf, stanceOf, warsOf } from './peace';
import { holderOf } from './places';
import { roll } from './rng';
import { SIBLINGS, THRONE, TREATY } from './rules';
import { between } from './siblings';
import { eyes } from './sight';
import { agree, digsAny, forceOf, offerWords, pactWords, sound, termOf, unitOf, wantsMouth, worthOf } from './terms';
import { claimAt, mayCall, mayYield } from './throne';
import { beforePaying, noLoad } from './trade';
import { holds, passes } from './water';
import { startedWith, purseOf } from './sides';

const withEnvoys = (s: CampaignState, envoys: readonly Envoy[]): CampaignState => { const { envoys: _, ...rest } = s; return envoys.length ? { ...rest, envoys } : rest; };
const changed = (s: CampaignState, e: Envoy): CampaignState => withEnvoys(s, s.envoys!.map(x => (x.id === e.id ? e : x)));
const without = (s: CampaignState, id: number): CampaignState => withEnvoys(s, s.envoys!.filter(x => x.id !== id));
const turnsOf = (l: Land, path: Path): number => turnStops(path, l.map.rules.allowance, l.map.rules.allowance).length;
const wayOf = (l: Land, s: CampaignState, f: SideId, from: string, to: string): string[] | null => findPath(l.map, from, to, { season: seasonOf(s.turn), faction: peopleOf(f) })?.hexes ?? null;

/** He turns round and walks to the nearest capital of his own. With none left he is gone. */
function home(l: Land, s: CampaignState, e: Envoy): CampaignState {
  const { brings: _, there: __, asks: ___, ...bare } = e;
  const cost = reach(l.map, e.hex, Infinity, { season: seasonOf(s.turn), faction: peopleOf(e.faction) });
  const best = l.places.filter(p => p.kind === 'capital' && holderOf(s, p) === e.faction && cost.has(p.hex)).reduce<Place | undefined>((x, y) => (x && cost.get(x.hex)! <= cost.get(y.hex)! ? x : y), undefined);
  return best && best.hex !== e.hex ? changed(s, { ...bare, goal: best.id, way: wayOf(l, s, e.faction, e.hex, best.hex)!.slice(1), home: true }) : without(s, e.id);
}

/** The player's order to send one. */
export function send(l: Land, s: CampaignState, from: PlaceId, to: PlaceId, news: News): CampaignState | string {
  const a = l.placeById.get(from), b = l.placeById.get(to), me = s.player;
  if (!s.relations) return 'There are no treaties in a campaign that began before envoys did.';
  if (!a || a.kind !== 'capital' || holderOf(s, a) !== me) return 'An envoy sets out from one of your capitals.';
  if (!b || b.kind !== 'capital') return 'An envoy goes to a capital.';
  const g = holderOf(s, b), name = FACTION_NAMES[g];
  if (g === me) return `${b.name} is yours.`;
  if (s.out?.[g] !== undefined) return `${name} is eliminated. Nobody there can make a treaty.`;
  if (s.envoys?.some(e => e.faction === me && e.to === g && !e.home)) return `You have sent an envoy to ${name} already.`;
  const way = wayOf(l, s, me, a.hex, b.hex);
  if (!way) return `There is no way to ${b.name} by land${seasonOf(s.turn) === 'winter' ? ' in winter' : ''}.`;
  const e: Envoy = { id: s.nextId, faction: me, name: `envoy to ${name}`, hex: a.hex, goal: b.id, to: g, way: way.slice(1) };
  news.add({ kind: 'treaty', treaty: 'envoy', envoy: e.id, on: g, hex: a.hex, text: `An envoy sets out from ${a.name} to ${b.name}.` });
  return { ...withEnvoys(s, [...(s.envoys ?? []), e]), nextId: s.nextId + 1 };
}

const mine = (s: CampaignState, id: number): Envoy | string => s.envoys?.find(e => e.id === id && e.faction === s.player) ?? 'That envoy is no more.';
export function recall(l: Land, s: CampaignState, id: number): CampaignState | string {
  const e = mine(s, id);
  return typeof e === 'string' ? e : e.home ? `The ${e.name} is on the way home already.` : home(l, s, e);
}

/** At the start of a turn every envoy walks as far as an army could. */
export function travel(l: Land, start: CampaignState, news: News): CampaignState {
  let s = start;
  for (const was of start.envoys ?? []) {
    const own = was.faction === s.player, goal = l.placeById.get(was.goal)!, tell = (hex: string, text: string): void => { if (own) news.add({ kind: 'treaty', treaty: 'envoy', envoy: was.id, on: was.to, hex, text }); };
    if (!was.home && holderOf(s, goal) !== was.to) { tell(was.hex, `${goal.name} is no longer held by ${FACTION_NAMES[was.to]}. The ${was.name} turns back.`); s = home(l, s, was); continue; }
    if (was.home && holderOf(s, goal) !== was.faction) { s = home(l, s, was); continue; }
    if (!was.way.length) {
      // One who brings an offer waits for some turns. When war has come meanwhile, or nobody answers, he goes.
      if (was.brings && s.turn - was.there! >= TREATY.waits) {
        news.add({ kind: 'treaty', treaty: 'envoy', envoy: was.id, faction: was.faction, on: was.to, hex: was.hex, text: `The envoy of ${FACTION_NAMES[was.faction]} leaves ${goal.name} without an answer.` });
        s = home(l, s, was);
      }
      continue;
    }
    // Snow may have closed the way since, or opened a shorter one.
    const who = { season: seasonOf(s.turn), faction: peopleOf(was.faction) }, path = findPath(l.map, was.hex, goal.hex, who);
    if (!path) continue;
    const foe = (h: string) => s.armies.find(a => a.hex === h && a.faction !== was.faction && a.faction !== was.to && !atPeace(s, a.faction, was.faction));
    let end = turnStops(path, l.map.rules.allowance, l.map.rules.allowance)[0]!;
    const met = was.home ? -1 : path.hexes.findIndex((h, i) => i > 0 && i <= end && foe(h));
    if (met > 0) {
      const a = foe(path.hexes[met]!)!;
      tell(path.hexes[met - 1]!, `The ${was.name} is stopped by the ${a.name} and sent home.`);
      s = home(l, changed(s, { ...was, hex: path.hexes[met - 1]! }), { ...was, hex: path.hexes[met - 1]! });
      continue;
    }
    end = Math.max(1, end);
    const e: Envoy = { ...was, hex: path.hexes[end]!, way: path.hexes.slice(end + 1) };
    if (e.way.length) { s = changed(s, e); continue; }
    if (was.home) { s = without(s, was.id); continue; }
    if (was.brings) {
      // Much may have happened on his way. What can no longer be offered he does not offer.
      if (sound(l, s, was.faction, was.brings) !== true) { s = home(l, changed(s, e), e); continue; }
      news.add({ kind: 'treaty', treaty: 'offer', envoy: was.id, faction: was.faction, on: was.to, hex: goal.hex, text: `An envoy of ${FACTION_NAMES[was.faction]} is in ${goal.name} with an offer. ${offerWords(l, s, was.brings)}` });
      s = changed(s, { ...e, there: s.turn });
      continue;
    }
    if (own && isSibling(s, was.to) && toneOf(s, was.to) === 'silent') { tell(goal.hex, `${FACTION_NAMES[was.to]} does not receive your envoy and sends him home from ${goal.name}.`); s = home(l, changed(s, e), e); continue; }
    tell(goal.hex, `The ${was.name} is in ${goal.name} and waits for your offer.`);
    s = changed(s, e);
  }
  return s;
}

// ---- What they think of it ----

/** Cities `f` had at the start that `by` holds now. */
const taken = (l: Land, s: CampaignState, f: SideId, by: SideId): number => l.places.filter(p => p.kind === 'capital' && startedWith(s, p) === f && holderOf(s, p) === by).length;

/** Why a faction leans to a truce with the player, or with `me` where that is another heir (siblings.ts), or against one, the heaviest first. It is the whole of what decides, and a war it plans is not in it: nobody is told of that. */
export function mood(l: Land, s: CampaignState, f: SideId, me: SideId = s.player): Reason[] {
  const own = me === s.player, r = relationOf(s, f, me), war = stanceOf(s, f, me) === 'war' || r?.war !== undefined, out: Reason[] = [], say = (leans: number, text: string): void => { if (leans) out.push({ text, leans }); };
  const his = forceOf(l, s, me), theirs = forceOf(l, s, f), wars = warsOf(s, f).filter(x => x !== me), lost = taken(l, s, f, me), won = taken(l, s, me, f);
  if (own && nearWin(l, s)) say(-20, 'You are close to winning.');
  const word = (s.broken ?? []).filter(b => b.by === me && s.turn - b.turn < TREATY.remembers).at(-1);
  if (word) say(-6, `You broke your word to ${word.to === f ? 'them' : FACTION_NAMES[word.to]}.`);
  const alone = own ? s.slighted?.[f] : undefined;
  if (alone !== undefined && s.turn - alone < TREATY.remembers) say(THRONE.slight, 'You stayed away when they asked for help.');
  const set = own ? s.goaded?.[f] : undefined;
  if (set !== undefined && s.turn - set < TREATY.remembers) say(THRONE.goaded, 'You set your ally on them.');
  const letters = own ? toneReason(s, f) : undefined, foe = sharedFoe(s, f, me);
  if (letters) say(letters.leans, letters.text);
  if (foe) say(SIBLINGS.foe, `${FACTION_NAMES[foe]} is ahead of you both.`);
  if (war) {
    const long = stanceOf(s, f, me) === 'war' ? s.turn - r!.since : 0;
    if (his * 100 >= theirs * TREATY.stronger) say(3, 'You are stronger than they are.');
    else if (theirs * 100 >= his * TREATY.stronger) say(-2, 'They are stronger than you.');
    if (lost) say(-1, `You hold ${lost === 1 ? 'a city' : `${lost} cities`} of theirs.`);
    if (won) say(1, `They hold ${won === 1 ? 'a city' : `${won} cities`} of yours.`);
    say(long >= TREATY.long ? 2 : long < TREATY.fresh ? -2 : 0, long >= TREATY.long ? 'They are tired of this war.' : 'The war has only just begun.');
    say(-1, 'They hope to gain from this war.');
  } else say(1, allied(s, f, me) ? 'They are your ally.' : 'They have no war with you.');
  // Whoever has peace on his other borders has his armies free for this one.
  const calm = sidesOf(s).filter(x => x !== me && x !== f && s.out?.[x] === undefined && stanceOf(s, me, x) === 'truce');
  if (calm.length) say(-calm.length, `Your truce with ${calm.map(x => FACTION_NAMES[x]).join(' and ')} leaves your armies free for them.`);
  if (wars.length) say(2 * wars.length, `They are at war with ${wars.map(x => FACTION_NAMES[x]).join(' and ')} too.`);
  if (trades(l, s, f, me)) say(2, 'They need your metal.');
  return out.sort((a, b) => Math.abs(b.leans) - Math.abs(a.leans));
}

/** Whether these terms can be offered here and now. */
export function canOffer(l: Land, s: CampaignState, id: number, terms: readonly Term[]): true | string {
  const e = mine(s, id);
  if (typeof e === 'string') return e;
  if (e.home) return `The ${e.name} is on the way home.`;
  if (e.way.length) return `The ${e.name} is still on the way.`;
  return sound(l, s, e.to, terms);
}

/** Every reason for and against these terms. Without a truce in them it does not matter how they think of one: only his word counts, and that he is close to winning. */
export function weigh(l: Land, s: CampaignState, f: SideId, terms: readonly Term[]): Reason[] {
  // An heir who is to give up the throne looks at all of it, as for a truce.
  const t = termOf(terms, 'truce'), yields = termOf(terms, 'throne')?.by === f, longer = t ? Math.floor(Math.max(0, t.turns - TREATY.usual) / 4) : 0, all = mood(l, s, f);
  return [...(t || yields ? all : all.filter(x => x.leans <= -6)), ...(longer ? [{ leans: -longer, text: 'That is too long for them.' }] : []), ...worthOf(l, s, f, terms)].sort((a, b) => Math.abs(b.leans) - Math.abs(a.leans));
}
const sum = (all: readonly Reason[]): number => all.reduce((n, x) => n + x.leans, 0);

/** What they would agree to in place of terms they refuse: the same without the coin he asks for, or with so much coin of his. Nothing when no coin would do. */
function counter(l: Land, s: CampaignState, f: SideId, terms: readonly Term[]): readonly Term[] | undefined {
  const rest = terms.filter(x => x.t !== 'coin'), base = sum(weigh(l, s, f, rest));
  if (!rest.length || sound(l, s, f, rest) !== true) return undefined;
  if (base > 0) return rest;
  const coin = Math.ceil(((1 - base) * unitOf(l, s, f)) / 50) * 50, more: Term[] = [...rest, { t: 'coin', by: s.player, coin }];
  return sum(weigh(l, s, f, more)) > 0 ? more : undefined;
}

/** Both have said yes to an offer. */
export function sealed(l: Land, s: CampaignState, f: SideId, terms: readonly Term[]): CampaignState {
  const next = agree(l, s, f, terms), aim = next.aims?.[f], p = aim && l.placeById.get(aim.place);
  return p && holderOf(next, p) === s.player && bound(next, f, s.player) ? withAim(next, f, undefined) : next;
}

/** They take it or they do not, and say why. When coin would change their mind they name a price once, and the envoy waits for one more offer. Else he goes home. */
export function offer(l: Land, s: CampaignState, id: number, terms: readonly Term[], news: News): CampaignState | string {
  const ok = canOffer(l, s, id, terms);
  if (ok !== true) return ok;
  const e = mine(s, id) as Envoy, name = FACTION_NAMES[e.to], why = weigh(l, s, e.to, terms), at = { hex: e.hex, faction: e.to, on: s.player, envoy: e.id }, only = terms.length === 1 ? termOf(terms, 'truce') : undefined;
  if (sum(why) > 0) {
    news.add({ kind: 'treaty', treaty: 'yes', ...at, text: `${name} agrees${only ? ` to a truce of ${only.turns} turns` : ''}. ${only ? why.find(x => x.leans > 0)!.text : offerWords(l, s, terms)}` });
    return home(l, sealed(l, s, e.to, terms), e);
  }
  const asks = e.asks ? undefined : counter(l, s, e.to, terms);
  news.add({ kind: 'treaty', treaty: 'no', ...at, text: `${name} refuses${only ? ' the truce' : ''}. ${why.find(x => x.leans < 0)?.text ?? 'There is nothing in it for them.'}${asks ? ` They would agree to this: ${offerWords(l, s, asks)}` : ''}` });
  return asks ? changed(s, { ...e, asks }) : home(l, s, e);
}

// ---- Those who come to him ----

/** What a faction would like from the player now, or nothing: an end to a war that goes badly or beside another one, quiet at his border, or a way past a mouth he holds. */
function wish(l: Land, s: CampaignState, f: SideId): readonly Term[] | undefined {
  const me = s.player, war = stanceOf(s, f, me) === 'war', wars = warsOf(s, f).filter(x => x !== me).length, unit = unitOf(l, s, f), purse = Math.floor((purseOf(s, f).coin * TREATY.purse) / 100), round = (n: number): number => Math.floor(n / 50) * 50;
  const truce: Term = { t: 'truce', turns: TREATY.usual }, likes = sum(mood(l, s, f)), worse = taken(l, s, f, me) > 0 || forceOf(l, s, me) * 100 >= forceOf(l, s, f) * TREATY.stronger;
  if (mayYield(s, f, me) === true) {
    // An heir who sees no way to win offers the claim. One who is far ahead would rather buy the player's.
    const gives: Term[] = [{ t: 'throne', by: f }], ahead = forceOf(l, s, f) * 100 >= forceOf(l, s, me) * THRONE.strong;
    if (sum(weigh(l, s, f, gives)) > 0) return gives;
    if (ahead && round(purse) >= THRONE.asks) return [{ t: 'throne', by: me }, { t: 'coin', by: f, coin: round(purse) }];
  }
  if (war) {
    if (likes <= 0 || !(worse || wars)) return undefined;
    const coin = worse ? round(Math.min(purse, (likes - 1) * unit)) : 0;
    return coin >= 100 ? [truce, { t: 'coin', by: f, coin }] : [truce];
  }
  const mouth = l.water.passages.find(p => holds(s, p.port) === me && wantsMouth(l, s, f, p) && !passes(s, p.port, f)), each = round(Math.min(purse, Math.floor((4 * unit) / TREATY.usual)));
  if (mouth && each >= 50) return [{ t: 'passage', by: me, harbor: mouth.port.id, turns: TREATY.usual }, { t: 'coin', by: f, coin: each, turns: TREATY.usual }];
  if (trades(l, s, f, me) && !sells(l, s, me, f) && each >= 50) return [{ t: 'metal', by: me, turns: TREATY.usual }, { t: 'coin', by: f, coin: each, turns: TREATY.usual }];
  if (stanceOf(s, f, me) === 'truce' || allied(s, f, me) || likes <= 0) return undefined;
  return wars || trades(l, s, f, me) ? [truce] : undefined;
}

/** When a turn begins: who wants something from the player sends him an envoy, but not every season, and not while he is after a place of his. */
export function approach(l: Land, start: CampaignState): CampaignState {
  let s = start;
  if (!s.relations || nearWin(l, s)) return s;
  for (const f of sidesOf(s)) {
    if (f === s.player || s.out?.[f] !== undefined || s.turn - (s.approached?.[f] ?? 1 - TREATY.again) < TREATY.again || relationOf(s, f, s.player)?.war !== undefined) continue;
    if (s.envoys?.some(e => (e.faction === f && !e.home) || (e.faction === s.player && e.to === f && !e.home))) continue;
    const aim = s.aims?.[f], p = aim && l.placeById.get(aim.place);
    const plans = !!p && holderOf(s, p) === s.player && stanceOf(s, f, s.player) !== 'war', terms = wish(l, s, f);
    // Who is after a place of his asks for no truce. But for a way past his mouth it would rather pay than fight, and when he agrees it drops the plan.
    if (!terms || (plans && (aim.stage === 'attack' || !termOf(terms, 'passage'))) || sound(l, s, f, terms) !== true || sum(weigh(l, s, f, terms)) <= 0) continue;
    const luck = roll(s.rng);
    s = { ...s, rng: luck.rng };
    if (luck.value % 100 >= TREATY.sends) continue;
    const way = nearest(l, s, f, s.player);
    if (!way) continue;
    const from = l.placeById.get(way.from)!, to = l.placeById.get(way.to)!, e: Envoy = { id: s.nextId, faction: f, name: `envoy of ${FACTION_NAMES[f]}`, hex: from.hex, goal: to.id, to: s.player, way: wayOf(l, s, f, from.hex, to.hex)!.slice(1), brings: terms };
    s = { ...withEnvoys(s, [...(s.envoys ?? []), e]), nextId: s.nextId + 1, approached: { ...s.approached, [f]: s.turn } };
  }
  return s;
}

/** Whether the player can say yes to an envoy who waits for him. */
const mayAgree = (l: Land, s: CampaignState, e: Envoy): true | string => {
  const coin = termOf(e.brings!, 'coin');
  return coin && coin.by === e.faction && purseOf(s, e.faction).coin < coin.coin ? `${FACTION_NAMES[e.faction]} no longer has the coin.` : sound(l, s, e.faction, e.brings!);
};
/** The player's yes or no to an envoy who has come to him. */
export function answer(l: Land, s: CampaignState, id: number, yes: boolean, news: News): CampaignState | string {
  const e = s.envoys?.find(x => x.id === id && x.to === s.player && x.faction !== s.player);
  if (!e?.brings || e.there === undefined) return 'That envoy is no longer here.';
  const ok = yes ? mayAgree(l, s, e) : true, name = FACTION_NAMES[e.faction];
  if (ok !== true) return ok;
  news.add({ kind: 'treaty', treaty: yes ? 'yes' : 'no', envoy: e.id, faction: e.faction, on: s.player, hex: e.hex, text: yes ? `You agree with ${name}. ${offerWords(l, s, e.brings)}` : `You refuse the offer of ${name}.` });
  return home(l, yes ? sealed(l, s, e.faction, e.brings) : s, e);
}

// ---- What the player sees ----

/** What an ally has been asked for and what has come of it, and which cities the player can ask for. */
function oath(l: Land, s: CampaignState, f: SideId): RelationView['ally'] {
  if (!allied(s, f, s.player)) return undefined;
  const they = s.yielded![f] === s.player, y = they ? f : s.player, c = s.called?.[y], p = c && l.placeById.get(c.place), aim = they ? s.aims?.[f] : undefined, on = aim?.place === p?.id ? aim : undefined, name = p && p.name;
  const words = !they ? `They asked you to come to ${name}. ${c?.came ? 'You came.' : `They wait ${Math.max(1, THRONE.waits - (s.turn - (c?.since ?? 0)))} more turns for you.`}` : on?.stage === 'attack' ? `Their army marches on ${name}.` : on ? (s.turn - on.since > 2 ? `Their armies have gathered to take ${name}, and wait until they expect to win.` : `Their armies gather to take ${name}.`) : c?.since === s.turn ? `Their generals look at ${name} when the turn ends.` : seasonOf(s.turn) === 'winter' ? `They wait for spring to go for ${name}.` : `Their generals do not expect to win at ${name} yet. They wait.`;
  const g = p && holderOf(s, p), first = !they || !g || !atPeace(s, f, g) || relationOf(s, f, g)?.war !== undefined ? '' : bound(s, f, g) ? ` They will break their word to ${FACTION_NAMES[g]} for it.` : ` They will declare war on ${FACTION_NAMES[g]} first.`;
  return {
    yields: they ? 'they' : 'you', ...(!they && (claim => claim && { claim })(claimAt(l, s))),
    ...(c && p && { call: { place: p.id, name: p.name, hex: p.hex, holder: holderOf(s, p), words: words + first } }),
    ...(they && { targets: targetsOf(l, s, f).filter(x => mayCall(l, s, f, s.player, x.p) === true).map(({ p: x, hard }) => { const h = holderOf(s, x); return { place: x.id, name: x.name, holder: h, ...(hard && { hard: true as const }), ...(atPeace(s, f, h) && { costs: bound(s, f, h) ? 'word' as const : 'war' as const }) }; }) }),
  };
}

/** What runs between them, what could be offered, and what an envoy of theirs has brought. */
function more(l: Land, s: CampaignState, f: SideId): Pick<RelationView, 'pacts' | 'mouths' | 'metal' | 'brings'> {
  const me = s.player, pacts = (s.pacts ?? []).filter(p => p.until >= s.turn && ((p.by === me && p.to === f) || (p.by === f && p.to === me))).sort((a, b) => a.until - b.until);
  const mouths = l.water.passages.flatMap((p): MouthView[] => { const by = holds(s, p.port); return by === me || by === f ? [{ harbor: p.port.id, name: p.name, mine: by === me }] : []; });
  // Only while an envoy of his is there to ask for it: it has to look for ways.
  const note = s.envoys?.some(x => x.faction === me && x.to === f && !x.home && !x.way.length) && digsAny(l, s, f) ? beforePaying(l, s, f) : undefined;
  const thirds = sidesOf(s).filter(x => x !== me && x !== f && s.out?.[x] === undefined), metal = [f, me].filter(by => digsAny(l, s, by)).flatMap((by): MetalView[] => [{ mine: by === me, ...(note && by === f && { note }) }, ...thirds.map(not => ({ mine: by === me, not }))]);
  const e = s.envoys?.find(x => x.faction === f && x.brings && x.there !== undefined && !x.home);
  return {
    ...(pacts.length && { pacts: pacts.map(p => { const turns = p.until - s.turn + 1; const note = p.metal && !p.not && p.by === f ? noLoad(l, s, f) : undefined; return { mine: p.by === me, turns, words: pactWords(l, s, p), ...(note && { note }) }; }) }),
    ...(mouths.length && { mouths }),
    ...(metal.length && { metal }),
    ...(e && { brings: { envoy: e.id, at: e.goal, hex: e.hex, words: [offerWords(l, s, e.brings!)], turns: Math.max(1, TREATY.waits - (s.turn - e.there!)), may: mayAgree(l, s, e) } }),
  };
}

export function relations(l: Land, s: CampaignState): RelationView[] {
  if (!s.relations) return [];
  return sidesOf(s).filter(f => f !== s.player && s.out?.[f] === undefined).map(faction => {
    const r = relationOf(s, s.player, faction)!, stance = stanceOf(s, s.player, faction);
    return { faction, stance, ...(stance === 'truce' && { turns: r.until! - s.turn + 1 }), ...(stance !== 'war' && r.war !== undefined && { war: true as const }), wars: warsOf(s, faction).filter(f => f !== s.player), mood: mood(l, s, faction), bound: bound(s, s.player, faction), mayDeclare: mayDeclare(l, s, faction), ...more(l, s, faction), ...between(l, s, faction), ...((x => x && { ally: x })(oath(l, s, faction))), ...((mayYield(s, faction, s.player) === true || mayYield(s, s.player, faction) === true) && { throne: true as const }) };
  });
}

export function envoyViews(l: Land, s: CampaignState): Map<number, EnvoyView> {
  const out = new Map<number, EnvoyView>(), see = s.envoys?.length ? eyes(l, s) : null;
  for (const e of s.envoys ?? []) {
    const own = e.faction === s.player;
    const waits = !own && e.to === s.player && e.there !== undefined && !e.home;
    if (!own && !waits && !see!(e.hex)) continue;
    const goal = l.placeById.get(e.goal)!, path = own && e.way.length ? findPath(l.map, e.hex, goal.hex, { season: seasonOf(s.turn), faction: peopleOf(e.faction) }) : null;
    out.set(e.id, { id: e.id, faction: e.faction, name: e.name, hex: e.hex, mine: own, ...(waits && { waits: true as const, goal: e.goal }), ...(own && { to: e.to, goal: e.goal, way: e.way, turns: e.way.length ? (path ? turnsOf(l, path) : e.way.length) : 0, ...(e.home && { home: true as const }), ...(e.asks && { asks: { terms: e.asks, words: offerWords(l, s, e.asks) } }) }) });
  }
  return out;
}
/** The shortest way for an envoy to a capital of that faction. The nearest pairs of cities as the crow flies are looked at first; when snow shuts all of those, every city he can walk to from the first of them. */
export const route = (l: Land, s: CampaignState, to: SideId): ReturnType<typeof nearest> => (!s.relations || to === s.player || s.out?.[to] !== undefined ? null : nearest(l, s, s.player, to));
function nearest(l: Land, s: CampaignState, by: SideId, to: SideId): { from: PlaceId; to: PlaceId; turns: number } | null {
  const who = { season: seasonOf(s.turn), faction: peopleOf(by) }, held = (f: SideId): Place[] => l.places.filter(p => p.kind === 'capital' && holderOf(s, p) === f), mine = held(by), theirs = held(to);
  const pairs = mine.flatMap(a => theirs.map(b => ({ a, b, far: apart(a.hex, b.hex) }))).sort((x, y) => x.far - y.far || (x.a.id + x.b.id < y.a.id + y.b.id ? -1 : 1));
  let best: { from: PlaceId; to: PlaceId; turns: number; cost: number } | null = null;
  const look = (a: Place, b: Place): void => { const path = findPath(l.map, a.hex, b.hex, who); if (path && (!best || path.total < best.cost)) best = { from: a.id, to: b.id, turns: turnsOf(l, path), cost: path.total }; };
  for (const { a, b } of pairs.slice(0, 5)) look(a, b);
  if (!best && pairs.length) for (const a of [...new Set(pairs.map(x => x.a))].slice(0, 3)) {
    const cost = reach(l.map, a.hex, Infinity, who), near = theirs.filter(b => cost.has(b.hex)).sort((x, y) => cost.get(x.hex)! - cost.get(y.hex)!)[0];
    if (near) { look(a, near); break; }
  }
  if (!best) return null;
  const { from, to: goal, turns } = best as { from: PlaceId; to: PlaceId; turns: number };
  return { from, to: goal, turns };
}
