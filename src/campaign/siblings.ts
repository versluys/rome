// Between the heirs (Phase 7, #420; lore/2026-12-28-chapter-one.md, "Politics between the siblings"): what the player does that they hold against
// him, what he can say to one he has beaten, what he promises and keeps, and what the two the computer leads agree on against whoever is ahead.
// How they write to him, and the number behind it, is in grudges.ts.
import { FACTION_NAMES, VOW_OF, type CampaignOrder, type CampaignState, type HeirId, type LetterAbout, type Parley, type PlaceId, type Promised, type PromiseView, type RelationView, type SeaOrder, type SideId, type Vow } from '../shared/campaign';
import { withAim } from './aims';
import { goneIn, inOrder, withoutArmy } from './armies';
import { fighters } from './battles';
import { isHeirself } from './commanders';
import { mood, sealed, weigh } from './envoys';
import { shelter } from './flight';
import { isSibling, leader, lettersOf, moved, sharedFoe, siblings, toneOf, turned, write } from './grudges';
import type { Land, Place } from './land';
import type { News } from './news';
import { allied, parted, relationOf, stanceOf, truce } from './peace';
import { garrisonOf, holderOf, withGarrison } from './places';
import { roll } from './rng';
import { GRUDGE, PARLEY, PROMISE, SIBLINGS, TREATY } from './rules';
import { seatOf, startedWith } from './sides';
import { COUNCIL, HEIR_STARTS } from './story';
import { WANTS } from './terms';
import { mayYield } from './throne';

const sum = (all: readonly { readonly leans: number }[]): number => all.reduce((n, x) => n + x.leans, 0);

// ---- Promises ----

/** The last promise to an heir, with its place in the list. */
const promiseTo = (s: CampaignState, h: HeirId): Promised | undefined => s.promised?.filter(p => p.to === h).at(-1);
const open = (p: Promised | undefined): p is Promised => !!p && p.kept === undefined && p.broken === undefined;
const marked = (s: CampaignState, p: Promised, c: Pick<Promised, 'kept' | 'broken'>): CampaignState => ({ ...s, promised: s.promised!.map(x => (x === p ? { ...x, ...c } : x)) });
const backerOf = (vow: Vow): SideId => (Object.entries(VOW_OF) as [HeirId, Vow][]).filter(([, v]) => v === vow).map(([h]) => HEIR_STARTS[h].backer)[0]!;

/** Whether the player can keep a promise now, or what it still takes. The ruling and Boran are in Gabriel. A treaty takes one. */
function mayKeep(l: Land, s: CampaignState, vow: Vow): true | string {
  if (vow === 'treaty') {
    const f = backerOf(vow), name = FACTION_NAMES[f];
    return s.out?.[f] !== undefined ? `${name} is eliminated. Nobody there can make a treaty.` : stanceOf(s, s.player, f) === 'truce' || `You have no treaty with ${name}. Agree on a truce with them first.`;
  }
  const gabriel = l.placeById.get(`capital:${COUNCIL.seat}`)!;
  return holderOf(s, gabriel) === s.player || (vow === 'ruling' ? `The ruling can only be struck in ${gabriel.name}, and you do not hold the city.` : `Boran is in ${gabriel.name}, and you do not hold the city.`);
}
/** The turn from which the time for a promise counts: when it was made, or since the heir last wrote that it can be kept. */
const countsFrom = (s: CampaignState, p: Promised): number => Math.max(p.made, lettersOf(s, p.to).filter(x => x.about === 'waiting').at(-1)?.turn ?? 0);

function promiseView(l: Land, s: CampaignState, p: Promised): PromiseView {
  const may = mayKeep(l, s, p.vow);
  return { vow: p.vow, state: p.broken !== undefined ? 'broken' : p.kept !== undefined ? 'kept' : 'open', may, ...(open(p) && may === true && { turns: Math.max(1, PROMISE.turns - (s.turn - countsFrom(s, p))) }) };
}

const KEPT: Readonly<Record<Vow, string>> = { ruling: 'The ruling that erased Cassor is struck down.', boran: 'Boran is free and goes home to Tallas.', treaty: 'Almadena has its treaty.' };
/** The player's order to keep what he has promised. */
export function honor(l: Land, s: CampaignState, h: HeirId, news: News): CampaignState | string {
  const p = isSibling(s, h) ? promiseTo(s, h) : undefined, name = FACTION_NAMES[h];
  if (!p) return `You have promised ${name ?? 'them'} nothing.`;
  if (p.broken !== undefined) return `You have broken your promise to ${name}.`;
  if (p.kept !== undefined) return `You have kept your promise to ${name} already.`;
  const may = mayKeep(l, s, p.vow);
  if (may !== true) return may;
  news.add({ kind: 'treaty', treaty: 'yes', faction: h, on: s.player, text: `You keep your promise to ${name}. ${KEPT[p.vow]}` });
  return write(moved(marked(s, p, { kept: s.turn }), h, GRUDGE.kept), h, 'kept', { vow: p.vow });
}

/** He has gone back on it. Everybody remembers a broken word, and who gave up the throne for the promise claims it again. */
function forsake(s: CampaignState, p: Promised, news: News): CampaignState {
  const me = s.player, h = p.to, name = FACTION_NAMES[h], ally = s.yielded?.[h] === me, told = s.broken?.some(b => b.by === me && b.to === h && b.turn === s.turn);
  news.add({ kind: 'treaty', treaty: 'broken', faction: h, on: me, text: `You have broken your promise to ${name}.${ally ? ` ${name} is no longer your ally and claims the throne again.` : ''}` });
  return { ...parted(marked(s, p, { broken: s.turn }), me, h), ...(!told && { broken: [...(s.broken ?? []), { by: me, to: h, turn: s.turn }] }) };
}

// ---- After a battle ----

const parleyWith = (s: CampaignState, h: HeirId): Parley | undefined => (isSibling(s, h) && !allied(s, s.player, h) ? s.parleys?.find(p => p.heir === h && p.until >= s.turn) : undefined);
function withParleys(s: CampaignState, all: readonly Parley[]): CampaignState { const { parleys: _, ...rest } = s; return all.length ? { ...rest, parleys: all } : rest; }

/** Whether the beaten heir would give up the throne for the promise: all that weighs for it in a treaty, and the promise and the lost battle beside it. */
function wouldJoin(l: Land, s: CampaignState, h: HeirId): true | string {
  const name = FACTION_NAMES[h], had = promiseTo(s, h), may = mayYield(s, h, s.player);
  if (may !== true) return may;
  if (had?.broken !== undefined) return `You broke your last promise to ${name}, who takes no other.`;
  if (had) return `You have nothing left to promise ${name}.`;
  const why = weigh(l, s, h, [{ t: 'throne', by: h }]);
  // That an heir wants the throne is no news. What else speaks against it is what the player can do something about.
  return sum(why) + PARLEY.vow + PARLEY.beaten > 0 || `${name} refuses. ${why.find(x => x.leans < 0 && x.text !== WANTS)?.text ?? WANTS}`;
}

/** The army a beaten heir leads goes home, when it is not there already. */
function homeward(l: Land, s: CampaignState, h: HeirId): CampaignState | undefined {
  const a = s.armies.find(x => x.faction === h && x.units.some(u => isHeirself(s, h, u)));
  if (!a || s.regions[l.regionOf.get(a.hex) ?? ''] === h) return undefined;
  const to = shelter(l, s, a, new Set())?.place;
  return to && withGarrison(withoutArmy(s, a.id), to.id, inOrder([...garrisonOf(s, to.id), ...goneIn(a.units, s.turn)]));
}

/** The player's word to an heir he has beaten. */
export function parley(l: Land, s: CampaignState, h: HeirId, say: 'spare' | 'join', news: News): CampaignState | string {
  const p = parleyWith(s, h), me = s.player, name = FACTION_NAMES[h];
  if (!p) return `${name ?? 'Nobody'} is not here to speak to you.`;
  const done = withParleys(s, s.parleys!.filter(x => x !== p)), at = { kind: 'treaty', faction: h, on: me, hex: p.hex } as const;
  if (say === 'spare') {
    const home = homeward(l, done, h);
    news.add({ ...at, treaty: 'yes', text: `You let ${name} go, and the men who are left.` });
    return write(moved(home ?? done, h, GRUDGE.spared + (home ? GRUDGE.home : 0)), h, 'spared');
  }
  const ok = wouldJoin(l, s, h), vow = VOW_OF[h];
  if (ok !== true) return ok;
  news.add({ ...at, treaty: 'yes', text: `${name} gives up the throne and becomes your ally, against your promise${vow === 'ruling' ? ' to strike the ruling' : vow === 'boran' ? ' to free Boran' : ' of a treaty with Almadena'}.` });
  return write(moved({ ...sealed(l, done, h, [{ t: 'throne', by: h }]), promised: [...(s.promised ?? []), { to: h, vow, made: s.turn }] }, h, GRUDGE.joined), h, 'joined', { vow });
}

// ---- What an order has done to them ----

/** The seat, a city or a town of an heir, or a city of the people behind him, that the player has taken: what it weighs. */
function sackOf(l: Land, was: CampaignState, h: HeirId, p: Place): number {
  const from = holderOf(was, p), { backer } = HEIR_STARTS[h];
  if (from !== startedWith(was, p)) return 0;
  return from === h ? (p === seatOf(l, was, h) ? GRUDGE.sacked.seat : p.kind === 'capital' ? GRUDGE.sacked.city : GRUDGE.sacked.town) : from === backer && p.kind === 'capital' ? GRUDGE.sacked.backer : 0;
}

/**
 * After every order of the player, once all of it is done: what the other two heirs make of it. `was` is the state before it. Each writes one letter
 * at most, about the gravest thing, and one more when a promise can now be kept. Who has fallen silent writes only that.
 */
export function stirred(l: Land, was: CampaignState, start: CampaignState, o: CampaignOrder | SeaOrder, news: News): CampaignState {
  const me = start.player, begins = start.turn > was.turn;
  let s = start;
  for (const h of siblings(start)) {
    let about: { readonly about: LetterAbout; readonly place?: PlaceId; readonly vow?: Vow } | undefined;
    const before = promiseTo(was, h);
    // Beaten in the field, or the heir in person behind a wall. With the heir there the two can speak. What the fall of a city weighs comes below.
    const met = o.kind === 'battle' && o.winner !== -1 ? fighters(l, was) : null, mine = met ? met.findIndex(side => side[0]!.faction === me) : -1;
    if (met && mine >= 0 && o.kind === 'battle' && o.winner === mine && met[1 - mine]![0]!.faction === h) {
      const his = met[1 - mine]!, person = his.some(x => x.units.some(u => isHeirself(was, h, u))), b = was.battle!;
      s = moved(s, h, person ? GRUDGE.beaten : his.some(x => x.id) ? GRUDGE.skirmish : 0);
      if (person) {
        about = { about: 'beaten', ...(b.place && { place: b.place }) };
        if (!allied(s, me, h)) s = withParleys(s, [...(s.parleys ?? []).filter(p => p.heir !== h), { heir: h, hex: b.hex, since: s.turn, until: s.turn + PARLEY.turns - 1 }].sort((a, c) => (a.heir < c.heir ? -1 : 1)));
      }
    }
    // Land they care about. A town that falls with its capital is not counted again.
    const won = l.places.filter(p => holderOf(was, p) !== me && holderOf(s, p) === me), fell = won.filter(p => p.kind === 'capital' || !won.some(c => c.kind === 'capital' && c.region === p.region)).map(p => ({ p, n: sackOf(l, was, h, p) })).filter(x => x.n).sort((a, b) => b.n - a.n);
    if (fell.length) {
      s = moved(s, h, sum(fell.map(x => ({ leans: x.n }))));
      const his = fell.find(x => holderOf(was, x.p) === h);
      if (his) about = { about: 'sacked', place: his.p.id };
    }
    // A word he gave them, in a treaty or on the field.
    const words = (s.broken ?? []).slice((was.broken ?? []).length).some(b => b.by === me && b.to === h), p = promiseTo(s, h), conquers = p?.vow === 'treaty' && p.broken === undefined && ((o.kind === 'declare' && o.on === backerOf('treaty')) || won.some(x => startedWith(was, x) === backerOf('treaty') && holderOf(was, x) === backerOf('treaty')));
    const late = begins && open(p) && mayKeep(l, s, p.vow) === true && mayKeep(l, was, p.vow) === true && s.turn - countsFrom(s, p) >= PROMISE.turns;
    if (words || conquers || late) {
      const gone = p && (conquers || late || open(p)) ? p : undefined; // one that was kept stays kept when another word is broken
      if (gone) s = forsake(s, gone, news);
      s = moved(s, h, GRUDGE.broken);
      about = { about: 'broken', ...(gone && { vow: gone.vow }) };
    }
    // A truce that ran to its end, and nobody broke it.
    else if (begins && stanceOf(was, me, h) === 'truce' && stanceOf(s, me, h) === 'peace' && relationOf(s, me, h)?.war === undefined && !allied(s, me, h)) s = moved(s, h, GRUDGE.truce);
    const now = promiseTo(s, h);
    if (begins && open(now) && !about && mayKeep(l, s, now.vow) !== true && s.turn - now.made === PROMISE.reminds) about = { about: 'promised', vow: now.vow };
    if (toneOf(s, h) === 'silent') about = turned(s, h) ? { about: 'turned' } : undefined;
    else if (!about && turned(s, h) && !(o.kind === 'parley' || o.kind === 'honor')) about = { about: 'turned' };
    if (about) { const { about: what, ...more } = about; s = write(s, h, what, more); }
    if (open(now) && before && before.made === now.made && mayKeep(l, was, now.vow) !== true && mayKeep(l, s, now.vow) === true) s = write(s, h, 'waiting', { vow: now.vow });
    const fresh = lettersOf(s, h).filter(x => x.id > (was.letters?.at(-1)?.id ?? 0));
    if (fresh.length) news.add({ kind: 'treaty', treaty: 'envoy', faction: h, on: me, text: toneOf(s, h) === 'silent' && !fresh.some(x => x.about === 'waiting') ? `${FACTION_NAMES[h]} no longer answers your letters.` : `A letter from ${FACTION_NAMES[h]} has come.` });
  }
  if (s.parleys?.some(p => !parleyWith(s, p.heir))) s = withParleys(s, s.parleys.filter(p => parleyWith(s, p.heir)));
  return s;
}

// ---- What the two others agree on ----

/** When a turn begins: two heirs the computer leads stop fighting each other when the third is well ahead of both, and both lean to a truce by the same reasons as toward the player. */
export function deals(l: Land, start: CampaignState, news: News): CampaignState {
  const [a, b] = siblings(start);
  if (!a || !b || sharedFoe(start, a, b) === undefined || stanceOf(start, a, b) !== 'war' || sum(mood(l, start, a, b)) <= 0 || sum(mood(l, start, b, a)) <= 0) return start;
  const luck = roll(start.rng);
  let s: CampaignState = { ...start, rng: luck.rng };
  if (luck.value % 100 >= SIBLINGS.sends) return s;
  s = truce(s, a, b, TREATY.usual);
  for (const [x, y] of [[a, b], [b, a]] as const) { const aim = s.aims?.[x], p = aim && l.placeById.get(aim.place); if (p && holderOf(s, p) === y) s = withAim(s, x, undefined); }
  const x = leader(s)!;
  news.add({ kind: 'treaty', treaty: 'yes', faction: a, on: b, text: `${FACTION_NAMES[a]} and ${FACTION_NAMES[b]} make a truce against ${x === s.player ? 'you' : FACTION_NAMES[x]}.` });
  return s;
}

// ---- What the player sees ----

/** How an heir writes to him, what he can say to one he has beaten, and what he has promised. */
export function between(l: Land, s: CampaignState, f: SideId): Pick<RelationView, 'tone' | 'letters' | 'parley' | 'promise'> {
  if (!isSibling(s, f)) return {};
  const all = lettersOf(s, f).reverse(), p = parleyWith(s, f), promise = promiseTo(s, f);
  return { tone: toneOf(s, f), ...(all.length && { letters: all }), ...(p && { parley: { hex: p.hex, turns: p.until - s.turn + 1, vow: VOW_OF[f], join: wouldJoin(l, s, f) } }), ...(promise && { promise: promiseView(l, s, promise) }) };
}
