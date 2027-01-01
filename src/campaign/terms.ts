// What is in an offer (#378): coin, passage for ships and a truce, what each is worth to them, how it is said, and what
// happens when both agree. What they think of the player himself is in envoys.ts.
import { FACTION_NAMES, sidesOf, type CampaignState, type Pact, type Reason, type Term, type SideId } from '../shared/campaign';
import { goalOf } from './aims';
import { books, change, held, pay } from './economy';
import { hasForge, needsBronze, promised, sells } from './caravans';
import type { Land } from './land';
import { METALS, mined } from './metal';
import type { News } from './news';
import { trades } from './partners';
import { allied, relationOf, stanceOf, truce, withRelation } from './peace';
import { garrisonOf, holderOf } from './places';
import { INTEL, THRONE, TREATY } from './rules';
import { holds, passes, type Passage } from './water';
import { startedWith, purseOf, seatOf } from './sides';
import { strength } from './settle';
import { mayYield, throneWords } from './throne';

type Of<K extends Term['t']> = Extract<Term, { t: K }>;
export const termOf = <K extends Term['t']>(terms: readonly Term[], t: K): Of<K> | undefined => terms.find((x): x is Of<K> => x.t === t);
export const mouthOf = (l: Land, harbor: string): Passage | undefined => l.water.passages.find(p => p.port.id === harbor);
const turnsWords = (n: number): string => (n === 1 ? '1 turn' : `${n} turns`), digits = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, ',');
/** "1,200 coin", the same in every browser. */
export const coinWords = (n: number): string => `${digits(n)} coin`;

// ---- In words ----

/** One thing in an offer, as the player reads it: "You pay 300 coin." */
export function termWords(l: Land, s: CampaignState, x: Term): string {
  const mine = 'by' in x && x.by === s.player, who = mine ? 'You' : 'They';
  if (x.t === 'truce') return `A truce of ${turnsWords(x.turns)}`;
  if (x.t === 'throne') return throneWords(s, x);
  if (x.t === 'coin') return `${who} pay ${coinWords(x.coin)}${x.turns ? ` a turn, for ${turnsWords(x.turns)}` : ''}`;
  if (x.t === 'passage') return `${mine ? 'Their' : 'Your'} ships may pass ${mouthOf(l, x.harbor)?.name ?? 'the mouth'} for ${turnsWords(x.turns)}`;
  const long = turnsWords(x.turns);
  if (x.t === 'intel') return `${who} share what ${mine ? 'you see with them' : 'they see with you'} for ${long}`;
  return x.not ? `${who} sell ${FACTION_NAMES[x.not]} no metal for ${long}` : `${who} sell ${mine ? 'them' : 'you'} metal for ${long}`;
}
/** How long an offer runs when it has one length for all that lasts, or nothing when only one thing in it does, or an old save has several lengths. */
const turnsIn = (x: Term): number | undefined => ('turns' in x ? x.turns : undefined);
const oneLength = (terms: readonly Term[]): number | undefined => { const all = terms.flatMap(x => turnsIn(x) ?? []); return all.length > 1 && all.every(n => n === all[0]) ? all[0] : undefined; };
/** All of it, with its length said once (Eric, Dec 31, #427): "For 8 turns: a truce and you pay 100 coin a turn." */
export function offerWords(l: Land, s: CampaignState, terms: readonly Term[]): string {
  const crown = termOf(terms, 'throne'), rest = terms.filter(x => x !== crown);
  if (crown) return `${termWords(l, s, crown)}.${rest.length ? ` ${offerWords(l, s, rest)}` : ''}`;
  const n = oneLength(terms);
  if (n === undefined) return sentence(l, s, terms);
  const said = turnsWords(n), low = (t: string): string => t.charAt(0).toLowerCase() + t.slice(1), lasts = terms.filter(turnsIn).map(x => low(termWords(l, s, x).replace(new RegExp(`(,? for| of) ${said}$`), ''))), once = terms.filter(x => !turnsIn(x));
  return `For ${said}: ${lasts.slice(0, -1).join(', ')} and ${lasts.at(-1)}.${once.length ? ` ${once.map(x => termWords(l, s, x)).join('. ')} at once.` : ''}`;
}
const sentence = (l: Land, s: CampaignState, terms: readonly Term[]): string => { const all = terms.map(x => termWords(l, s, x)).map((t, i) => (i ? t.charAt(0).toLowerCase() + t.slice(1) : t)); return `${all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0]}.`; };

/** A promise that runs, without its turns: "They sell you metal". */
export function pactWords(l: Land, s: CampaignState, p: Pact): string {
  const mine = p.by === s.player, who = mine ? 'You' : 'They';
  if (p.intel) return 'They share what they see with you';
  if (p.metal) return p.not ? `${who} sell ${FACTION_NAMES[p.not]} no metal` : `${who} sell ${mine ? 'them' : 'you'} metal`;
  return p.coin ? `${who} pay ${coinWords(p.coin)} a turn` : `${mine ? 'Their' : 'Your'} ships may pass ${mouthOf(l, p.harbor!)?.name}`;
}

// ---- Whether it can be offered ----

/** Why these terms between the player and `f` make no offer. */
export function sound(l: Land, s: CampaignState, f: SideId, terms: readonly Term[]): true | string {
  const me = s.player, name = FACTION_NAMES[f], long = (n: number): boolean => Number.isInteger(n) && n >= TREATY.least && n <= TREATY.most;
  if (!terms.length) return 'There is nothing in this offer.';
  if (terms.some((x, i) => terms.findIndex(y => y.t === x.t && ('by' in y ? y.by : '') === ('by' in x ? x.by : '') && ('not' in y ? y.not : '') === ('not' in x ? x.not : '')) !== i)) return 'The same thing is in this offer twice.';
  const crown = termOf(terms, 'throne');
  if (terms.filter(x => x.t === 'throne').length > 1) return 'One of you has to keep the claim.';
  for (const x of terms) {
    if (x.t === 'truce') {
      if (crown) return 'Allies need no truce. Leave it out.';
      if (allied(s, me, f)) return `${name} is your ally. That needs no truce.`;
      if (!long(x.turns)) return `A truce is for ${TREATY.least} to ${TREATY.most} turns.`;
      const r = relationOf(s, me, f);
      if (stanceOf(s, me, f) === 'truce' && r?.war === undefined && r!.until! >= s.turn + x.turns - 1) return `Your truce with ${name} holds longer than that already.`;
      continue;
    }
    if (x.by !== me && x.by !== f) return 'Only the two of you can be in this offer.';
    if (x.t === 'throne') {
      const ok = mayYield(s, x.by, x.by === me ? f : me);
      if (ok !== true) return ok;
      continue;
    }
    if (x.t === 'coin') {
      if (!Number.isInteger(x.coin) || x.coin < 1) return 'Say how much coin.';
      if (x.turns !== undefined && !long(x.turns)) return `Coin every turn is for ${TREATY.least} to ${TREATY.most} turns.`;
      if (x.by === me && purseOf(s, me).coin < x.coin) return `You do not have ${coinWords(x.coin)}.`;
      continue;
    }
    if (x.t === 'metal') {
      const to = x.by === me ? f : me, them = x.not ? FACTION_NAMES[x.not] : to === me ? 'you' : name, now = promised(s, x.by, x.not ?? to, !!x.not);
      if (!long(x.turns)) return `Metal is for ${TREATY.least} to ${TREATY.most} turns.`;
      if (x.not && (x.not === me || x.not === f || !sidesOf(s).includes(x.not))) return 'Pick one of the other factions.';
      if (x.not && s.out?.[x.not] !== undefined) return `${FACTION_NAMES[x.not]} is eliminated. Nobody there trades any more.`;
      if (!digsAny(l, s, x.by)) return `${x.by === me ? 'You have' : `${name} has`} no mines to sell metal from.`;
      if (now && now.to === to && now.until >= s.turn + x.turns - 1) return `${x.by === me ? 'You' : name} promised to sell ${them} ${x.not ? 'none' : 'metal'} for longer than that already.`;
      if (!x.not && promised(s, x.by, to, true)) return `${x.by === me ? 'You' : name} promised somebody else to sell ${them} none.`;
      if (x.not && promised(s, x.by, x.not)) return `${x.by === me ? 'You' : name} promised ${them} metal by a treaty.`;
      continue;
    }
    if (x.t === 'intel') {
      if (!long(x.turns)) return `Intel is for ${TREATY.least} to ${TREATY.most} turns.`;
      if (x.by === me) return `${name} knows what you could tell it.`;
      if (s.pacts?.some(y => y.intel && y.by === f && y.to === me && y.until >= s.turn + x.turns - 1)) return `${name} shares what it sees with you for longer than that already.`;
      continue;
    }
    const p = mouthOf(l, x.harbor);
    if (!long(x.turns)) return `Passage is for ${TREATY.least} to ${TREATY.most} turns.`;
    if (!p || holds(s, p.port) !== x.by) return `${x.by === me ? 'You do' : `${name} does`} not hold ${p?.name ?? 'that mouth'}.`;
    const to = x.by === me ? f : me;
    if (passes(s, p.port, to) && s.pacts!.some(y => y.harbor === x.harbor && y.by === x.by && y.to === to && y.until >= s.turn + x.turns - 1)) return `${to === me ? 'You may' : `${name} may`} pass for longer than that already.`;
  }
  if (terms.filter(x => x.t === 'coin').length > 1) return 'Coin goes one way only.';
  const war = stanceOf(s, me, f) === 'war' || relationOf(s, me, f)?.war !== undefined;
  return war && !crown && !termOf(terms, 'truce') ? 'You are at war. A truce has to be part of the offer.' : true;
}

// ---- What it is worth to them ----

/** Coin that moves a faction by one: a share of what it takes in, so a rich one is not bought for little. */
export const unitOf = (l: Land, s: CampaignState, f: SideId): number => Math.max(TREATY.unit, Math.floor(books(l, s, f).coin / 4));
/** It has a mine of any metal. */
export const digsAny = (l: Land, s: CampaignState, f: SideId): boolean => held(l, s, f).some(p => [...METALS, 'iron' as const].some(m => mined(l, s, p, m) > 0));
/** It sends for metal of some kind. */
const uses = (l: Land, s: CampaignState, f: SideId): boolean => needsBronze(l, s, f) || hasForge(l, s, f);
/** All the men of a side, in the field and behind walls, as settling counts them. */
export const forceOf = (l: Land, s: CampaignState, f: SideId): number => strength([...s.armies.filter(a => a.faction === f).flatMap(a => a.units), ...l.places.filter(p => holderOf(s, p) === f).flatMap(p => garrisonOf(s, p.id))]);
const distrusts = (s: CampaignState): boolean => (s.broken ?? []).some(b => b.by === s.player && s.turn - b.turn < TREATY.remembers);
/** A harbor of its own lies behind the mouth, so its ships gain by it. */
export const wantsMouth = (l: Land, s: CampaignState, f: SideId, p: Passage): boolean => holds(s, p.port) !== f && l.water.ports.some(x => p.inside.has(x.hex) && holds(s, x) === f);

/** The reason every heir has against giving up the throne. */
export const WANTS = 'They want the throne for themselves.';
/** What the terms alone, without the truce, weigh for `f`. Coin counts only up to a point: not everything can be bought. */
export function worthOf(l: Land, s: CampaignState, f: SideId, terms: readonly Term[]): Reason[] {
  const out: Reason[] = [], unit = unitOf(l, s, f), coin = termOf(terms, 'coin');
  if (coin) {
    const all = coin.turns ? Math.floor((coin.coin * coin.turns * 4) / 5) : coin.coin;
    if (coin.by === f) out.push({ leans: -Math.ceil(all / unit), text: 'You ask for their coin.' });
    else if (coin.turns && distrusts(s)) out.push({ leans: -1, text: 'They do not trust you to go on paying.' });
    else out.push({ leans: Math.min(TREATY.bought, Math.floor(all / unit)), text: 'Your coin is welcome.' });
  }
  const crown = termOf(terms, 'throne');
  if (crown?.by === f) {
    const seat = seatOf(l, s, f);
    out.push({ leans: THRONE.gives, text: WANTS });
    if (forceOf(l, s, s.player) * 100 >= forceOf(l, s, f) * THRONE.strong) out.push({ leans: THRONE.leans, text: 'They could hardly beat you.' });
    if (seat && holderOf(s, seat) !== f) out.push({ leans: THRONE.seatless, text: 'They have lost their seat.' });
  } else if (crown) out.push(distrusts(s) ? { leans: -THRONE.gets, text: 'They do not believe you would stand by it.' } : { leans: THRONE.gets, text: 'The throne would be theirs alone.' });
  const intel = termOf(terms, 'intel');
  if (intel) {
    const foe = sidesOf(s).some(x => x !== f && x !== s.player && s.out?.[x] === undefined && stanceOf(s, f, x) === 'war' && stanceOf(s, s.player, x) === 'war'), lasts = Math.ceil(intel.turns / 4);
    if (allied(s, f, s.player)) out.push({ leans: 1, text: 'They hide nothing from an ally.' });
    else if (crown) out.push({ leans: -1, text: 'They would show you where their armies stand.' });
    else out.push(foe ? { leans: -INTEL.foe - lasts, text: 'They would show you where their armies stand, but you have an enemy in common.' } : { leans: -INTEL.costs - lasts, text: 'They would show you where their armies stand.' });
  }
  for (const x of terms) if (x.t === 'passage') {
    const p = mouthOf(l, x.harbor)!;
    // For whoever wants the mouth itself, as Tallas wants the Columbia, they ask twice as much.
    if (x.by === f) out.push({ leans: -(goalOf(l, s, s.player) === p.port ? 5 + Math.ceil(x.turns / 2) : 3 + Math.ceil(x.turns / 4)), text: `They do not like to open ${p.name}.` });
    else out.push({ leans: wantsMouth(l, s, f, p) ? 3 + Math.ceil(x.turns / 4) : 1, text: `Their ships could pass ${p.name}.` });
  }
  for (const x of terms) if (x.t === 'metal') {
    const long = Math.ceil(x.turns / 4), me = s.player, third = x.not && FACTION_NAMES[x.not];
    if (!x.not && x.by === me) {
      if (sells(l, s, me, f)) { if (uses(l, s, f)) out.push({ leans: 1, text: 'They could count on your metal.' }); }
      else if (uses(l, s, f)) out.push({ leans: (trades(l, s, f, me) ? 3 : 2) + long, text: 'They need metal, and you sell them none now.' });
    } else if (!x.not) {
      const lost = l.places.filter(p => startedWith(s, p) === f && holderOf(s, p) === me).length;
      out.push(sells(l, s, f, me) ? { leans: -1, text: 'They do not like to be bound to one buyer.' } : { leans: -(3 + Math.min(4, lost)), text: 'You hold places of theirs, and they would arm you.' });
    } else if (x.by === me) {
      if (uses(l, s, x.not) && sells(l, s, me, x.not)) out.push(stanceOf(s, f, x.not) === 'war' ? { leans: 2 + long, text: `Your metal would no longer arm ${third}.` } : { leans: 1, text: `${third} would have less metal.` });
    } else if (trades(l, s, x.not, f) || trades(l, s, f, x.not)) out.push({ leans: -20, text: `They live by their trade with ${third}.` });
    else out.push(stanceOf(s, f, x.not) === 'war' ? { leans: -1, text: `They would lose what ${third} pays them.` } : { leans: -(2 + long), text: `They do not want to wrong ${third}.` });
  }
  return out;
}

// ---- When both agree ----

/** Both have said yes. Coin that is paid at once changes hands, and what runs for some turns is written down. */
export function agree(l: Land, start: CampaignState, f: SideId, terms: readonly Term[]): CampaignState {
  const me = start.player;
  let s = start;
  const other = (by: SideId): SideId => (by === me ? f : me), add = (p: Pact): void => { s = { ...s, pacts: [...(s.pacts ?? []).filter(x => !((p.harbor ?? p.metal ?? p.intel) && x.intel === p.intel && x.harbor === p.harbor && x.metal === p.metal && x.not === p.not && x.by === p.by && x.to === p.to)), p] }; };
  for (const x of terms) {
    if (x.t === 'truce') s = truce(s, me, f, x.turns);
    else if (x.t === 'throne') {
      s = { ...withRelation(s, me, f, { stance: 'peace', since: s.turn }), yielded: { ...s.yielded, [x.by]: other(x.by) } };
      // Two who stand by the same heir end their own war too.
      for (const y of sidesOf(s)) if (y !== me && y !== f && allied(s, y, x.by)) s = withRelation(s, y, x.by, { stance: 'peace', since: s.turn });
    }
    else if (x.t === 'coin' && !x.turns) s = pay(pay(s, x.by, -x.coin, 0), other(x.by), x.coin, 0);
    else if (x.t === 'coin') add({ by: x.by, to: other(x.by), coin: x.coin, until: s.turn + x.turns! - 1 });
    else if (x.t === 'metal') {
      const to = other(x.by), shut = s.economy!.shut ?? {};
      if (!x.not && shut[x.by]?.includes(to)) s = change(s, { shut: { ...shut, [x.by]: shut[x.by]!.filter(q => q !== to) } });
      add({ by: x.by, to, metal: true, ...(x.not && { not: x.not }), until: s.turn + x.turns - 1 });
    } else if (x.t === 'intel') add({ by: x.by, to: other(x.by), intel: true, until: s.turn + x.turns - 1 });
    else if (x.t === 'passage') add({ by: x.by, to: other(x.by), harbor: x.harbor, until: s.turn + x.turns - 1 });
  }
  return s;
}

const withPacts = (s: CampaignState, all: readonly Pact[]): CampaignState => { const { pacts: _, ...rest } = s; return all.length ? { ...rest, pacts: all } : rest; };
/** Somebody goes back on a promise. Everybody remembers it, and a truce between the two is over with that turn. */
export function breakWord(start: CampaignState, p: Pact, turn: number): CampaignState {
  const s = withPacts({ ...start, broken: [...(start.broken ?? []), { by: p.by, to: p.to, turn }] }, start.pacts!.filter(x => x !== p)), r = relationOf(s, p.by, p.to);
  return r?.stance === 'truce' ? withRelation(s, p.by, p.to, { ...r, until: Math.min(r.until!, turn) }) : s;
}
/** At the end of a turn, after the books: coin that is due every turn. Who cannot pay has broken his word, and a truce he paid for is over. */
export function payDues(start: CampaignState, turn: number, news: News): CampaignState {
  let s = start;
  for (const p of start.pacts ?? []) {
    if (!p.coin || p.until < turn) continue;
    if (purseOf(s, p.by).coin >= p.coin) { s = pay(pay(s, p.by, -p.coin, 0), p.to, p.coin, 0); continue; }
    const mine = p.by === s.player, f = mine ? p.to : p.by;
    s = breakWord(s, p, turn);
    news.add({ kind: 'treaty', treaty: 'unpaid', faction: p.by, on: p.to, text: mine ? `You cannot pay ${FACTION_NAMES[f]} the ${coinWords(p.coin)} you promised. You have broken your word, and the treaty is over.` : `${FACTION_NAMES[f]} cannot pay you the ${coinWords(p.coin)} it promised. The treaty is over.` });
  }
  return s;
}

/** When a turn begins: what has run out, or ends because of a war, a mouth that has changed hands or a faction that is out. Passage stays written down a little longer: ships that are inside may still leave. */
export function pactsOver(l: Land, start: CampaignState, news: News): CampaignState {
  if (!start.pacts) return start;
  const s = start, keep: Pact[] = [];
  for (const p of start.pacts) {
    const mine = p.by === s.player, f = mine ? p.to : p.by, mouth = p.harbor ? mouthOf(l, p.harbor) : undefined;
    if (stanceOf(s, p.by, p.to) === 'war' || (mouth && holds(s, mouth.port) !== p.by) || (p.harbor && !mouth)) continue; // the war or the fall of the place is news enough
    const last = p.until + (mouth ? TREATY.leave : 0);
    if (p.until === s.turn - 1) news.add({ kind: 'treaty', treaty: 'over', faction: f, on: s.player, ...(mouth && { hex: mouth.hex }), text: mouth ? `${mine ? `The ships of ${FACTION_NAMES[f]}` : 'Your ships'} may no longer pass ${mouth.name}. Those inside have ${turnsWords(TREATY.leave)} to leave.` : p.intel ? `${FACTION_NAMES[f]} no longer shares what it sees with you.` : p.metal ? `${mine ? `Your promise to ${FACTION_NAMES[f]}` : `The promise of ${FACTION_NAMES[f]}`} to sell ${p.not ? `${FACTION_NAMES[p.not]} no` : mine ? 'them' : 'you'} metal is over.` : mine ? `You have paid ${FACTION_NAMES[f]} all you promised.` : `${FACTION_NAMES[f]} has paid you all it promised.` });
    if (last >= s.turn) keep.push(p);
  }
  return keep.length === start.pacts.length ? s : withPacts(s, keep);
}
