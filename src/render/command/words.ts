// What the generals say, and the words on their cards (#369). The Sim says what has happened as data; the sentences are
// written here. Short and plain. What an order means in full is in ORDER_TIPS, for a tooltip.
import type { ArmyOrder, ArmyReport, CommandView, OrderPreview } from '../../shared/battle';

/** Names of the player's generals and of the enemy's, from the west to the east. */
export interface Names { readonly own: readonly string[]; readonly foe: readonly string[] }
export type OrderKind = ArmyOrder['kind'];

/** 0.5 is "½", 1 is "1", 3.5 is "3½". */
const halves = (n: number): string => `${Math.floor(n) || ''}${n % 1 ? '\u00bd' : ''}`;
const minutes = (s: number): number => Math.round(s / 30) / 2;
/** "in a moment", "in half a minute", "in a minute", "in 3½ minutes". */
export function inTime(s: number): string { const m = minutes(s); return s < 20 ? 'in a moment' : m <= 0.5 ? 'in half a minute' : m === 1 ? 'in a minute' : `in ${halves(m)} minutes`; }
/** The same in the room a phone has. */
export function inShort(s: number): string { const m = minutes(s); return s < 20 ? 'in a moment' : `in ${halves(m || 0.5)} min`; }
/** "Nearly there", "A minute to go", "2½ minutes to go". */
export function toGo(s: number): string { const m = minutes(s); return s < 20 ? 'Nearly there' : m <= 0.5 ? 'Half a minute to go' : m === 1 ? 'A minute to go' : `${halves(m)} minutes to go`; }
export function goShort(s: number): string { return s < 20 ? 'Nearly there' : `${halves(minutes(s) || 0.5)} min to go`; }

/** For one who goes to an enemy, who moves as well: "In about 3 minutes". */
export function inAbout(s: number, short: boolean): string { return s < 20 ? 'Nearly there' : (short ? inShort : inTime)(s).replace(/^in /, 'In about '); }

/** The order as a card says it. */
export function orderWords(o: ArmyOrder, n: Names): string {
  switch (o.kind) {
    case 'advance': return 'Take the ground ahead';
    case 'hold': return 'Hold the ground';
    case 'fallBack': return 'Fall back';
    case 'attack': return `Attack ${n.foe[o.foe]}`;
    case 'round': return `Go round ${n.foe[o.foe]}`;
    case 'support': return `Support ${n.own[o.friend]}`;
  }
}
/** After a general's name and a colon: "Octavio: round Hakon". */
export function orderHead(o: ArmyOrder, n: Names): string { return o.kind === 'advance' ? 'take ground' : o.kind === 'round' ? `round ${n.foe[o.foe]}` : o.kind === 'hold' ? 'hold' : orderWords(o, n).replace(/^./, c => c.toLowerCase()); }

/** An enemy moves too, so the time to him is a guess. */
const about = (at: string): string => at.trim().replace(/^in (?!a moment)/, 'in about ');

/** Who does what, and when: the line under an order that was given, or that he is about to give. */
export function promise(o: ArmyOrder, eta: number | null, n: Names, short: boolean, foe?: CommandView, self?: CommandView): string {
  const at = eta === null ? '' : ' ' + (short ? inShort : inTime)(eta);
  switch (o.kind) {
    case 'advance': return at ? `He is there${at}` : 'He marches in battle order';
    case 'hold': return 'He holds, and nobody chases';
    case 'fallBack': return at ? `He is back${at}` : 'He goes back in steps';
    case 'attack': return (short ? at ? `Charges ${about(at)}` : `Goes for ${n.foe[o.foe]}` : at ? `He charges ${n.foe[o.foe]} ${about(at)}` : `He goes for ${n.foe[o.foe]}`) + (foe?.set ? '. That line is set' : '');
    case 'round': return (at ? short ? `Strikes ${about(at)}` : `He strikes the flank ${about(at)}` : 'He strikes the flank') + (self && mood(self) !== 'quiet' ? '. But he is in a fight' : foe ? `. ${heldBy(foe, n)}` : '');
    case 'support': return short ? `Goes in when ${n.own[o.friend]} wavers` : `He goes in when ${n.own[o.friend]} wavers`;
  }
}
/** Who keeps that enemy busy: only one who has somebody to fight is shaken by a blow into his side. */
export const held = (foe: CommandView): boolean => mood(foe) !== 'quiet' && foe.state !== 'broken' && foe.foe !== null;
export const heldBy = (foe: CommandView, n: Names): string => (held(foe) ? `${n.own[foe.foe!]} holds him` : 'Nobody holds him yet');
/** Why he cannot. */
export const REFUSED: Readonly<Record<NonNullable<OrderPreview['refused']>, string>> = { closed: 'No way there', busy: 'He is in the middle of a fight', broken: 'His army is broken', itself: 'He cannot do that' };

export const ORDER_TIPS: Readonly<Record<OrderKind, string>> = {
  advance: 'Take ground\tHe marches there in battle order, horse on both sides, and fights what stands in the way. Then he holds it.',
  hold: 'Hold\tHe takes the best ground close by. His horse strikes what comes round the side, and nobody chases. Once he has stood there for a while his foot is set, and much harder to break.',
  attack: 'Attack\tJavelins first, then foot. His second line relieves tired units and then joins in, until that army is broken.',
  round: 'Go round\tHe goes wide, out of bowshot, and strikes the side. After that it is an attack.\nWhen to do it\tFirst let another of your armies hold that enemy in a fight. Then the blow shakes his men, and many of them run. An enemy who fights nobody only turns and meets him.\nLeft or right is missing\tAnother army closes that way, or he is in the middle of a fight.',
  support: 'Support\tHe stands behind that army, relieves its tired units, and goes in when it wavers or cannot win. With him behind them its men are harder to break. This is your reserve.',
  fallBack: 'Fall back\tHe goes back in steps, one line facing the enemy while the other walks. Then he holds there. A general who has lost half his men does this by himself, once.',
};

/** How he is doing, on his card. */
export function stateWords(c: CommandView, n: Names, short: boolean): string {
  if (shaken(c)) return short ? 'Hit in the flank' : 'Hit in the flank. Men waver';
  const foe = c.foe === null ? '' : n.foe[c.foe]!;
  switch (c.state) {
    case 'waiting': return c.order.kind === 'support' ? short ? 'Waiting' : 'Close behind, waiting' : 'Waiting';
    case 'marching': return c.eta === null ? 'On his way' : c.order.kind === 'attack' || c.order.kind === 'round' ? inAbout(c.eta, short) : (short ? goShort : toGo)(c.eta);
    case 'inPlace': return c.order.kind === 'support' ? short ? 'Waiting' : `Behind ${n.own[c.order.friend]}` : 'In place';
    case 'even': return short || !foe ? 'Fighting, even' : `Fighting ${foe}, even`;
    case 'winning': return short || !foe ? 'Winning' : `Winning against ${foe}`;
    case 'losing': return short || !foe ? 'Losing' : `Losing against ${foe}`;
    case 'help': return short ? 'Asks for help' : 'Losing. Asks for help';
    case 'broken': return 'Broken';
  }
}

/** The blow into his side is fresh and still costs him: about half a minute. */
export const shaken = (c: Pick<CommandView, 'state' | 'struck'>): boolean => c.struck > 0.5 && c.state !== 'broken';
/** Quiet, fighting or in trouble: which look his card and his standard take. */
export const mood = (c: Pick<CommandView, 'state'>): 'quiet' | 'hot' | 'bad' => c.state === 'help' || c.state === 'broken' ? 'bad' : c.state === 'even' || c.state === 'winning' || c.state === 'losing' ? 'hot' : 'quiet';

/** Has he gone over from one order to the next by himself: done with it, or it came to nothing? */
export const wentOver = (from: ArmyOrder, to: ArmyOrder): boolean => (from.kind !== to.kind && (to.kind === 'hold' || to.kind === 'fallBack')) || (from.kind === 'round' && to.kind === 'attack');

/** What he says. `asked`: the order he was given; `now`: the one he has gone over to by himself, or the same. */
export function saying(r: Pick<ArmyReport, 'kind' | 'other'>, asked: ArmyOrder, now: ArmyOrder, foeNow: number | null, n: Names): string {
  const at = r.other ?? foeNow, foe = at === null ? undefined : n.foe[at];
  switch (r.kind) {
    case 'met': return foe ? `I have met ${foe}.` : 'I have met the enemy.';
    case 'inPlace': return asked.kind === 'support' ? `I stand behind ${n.own[asked.friend]}.` : 'I am in place.';
    case 'done': switch (asked.kind) {
      case 'round': return `I am in ${n.foe[asked.foe]}'s flank.`;
      case 'attack': return `${n.foe[asked.foe]} is broken.`;
      case 'fallBack': return 'We are back, and the line stands.';
      case 'advance': return 'The ground is ours.';
      default: return 'It is done.';
    }
    case 'cannot': switch (asked.kind) {
      case 'round': return now.kind === 'attack' ? `I cannot get round ${n.foe[asked.foe]}. I attack his front.` : `The way round ${n.foe[asked.foe]} is closed. I stop here.`;
      case 'fallBack': return 'They are too close to go back. I stand and fight.';
      case 'support': return `I can do no more for ${n.own[asked.friend]}. I hold here.`;
      default: return 'I cannot get through. I hold here.';
    }
    case 'relieves': return `I go in for ${n.own[r.other ?? -1] ?? 'him'}.`;
    case 'winning': return foe ? `${foe} gives way.` : 'They give way.';
    case 'losing': return foe ? `${foe} pushes me back.` : 'They push me back.';
    case 'help': return foe ? `${foe} is too strong for me.` : 'I cannot hold alone.';
    case 'broken': return 'My army is broken. It will not come back.';
    case 'fellBack': return 'Half my men are gone. I am going back.';
    case 'struck': return `${n.foe[r.other ?? -1] ?? 'The enemy'} is in my flank. The men waver.`;
    case 'free': return `${foe ?? 'The enemy'} is broken. I am free.`;
    case 'asksBack': return 'The enemy is close. Let me have your units back.';
  }
}

/** The order in a word or two, for a card on a phone before the battle. */
export function orderShort(o: ArmyOrder): string { return { advance: 'Take ground', hold: 'Hold', fallBack: 'Fall back', attack: 'Attack', round: 'Go round', support: 'Support' }[o.kind]; }
/** Before the battle: when it will come to that. */
export function willBe(o: ArmyOrder, eta: number | null): string {
  if (o.kind === 'support') return 'Your reserve';
  if (eta === null) return 'Waiting';
  return o.kind === 'attack' || o.kind === 'round' ? inAbout(eta, false) : `There ${inTime(eta)}`;
}
/** What a tap on the field would mean, on the target itself. */
export function targetWords(o: ArmyOrder, n: Names, short: boolean): string {
  switch (o.kind) {
    case 'advance': return 'Take ground';
    case 'hold': return 'Hold';
    case 'fallBack': return 'Fall back';
    case 'attack': return short ? n.foe[o.foe]! : `Attack ${n.foe[o.foe]}`;
    case 'round': return o.hand === 'left' ? 'Left' : 'Right';
    case 'support': return short ? n.own[o.friend]! : `Support ${n.own[o.friend]}`;
  }
}

/** What makes his men stand, on his card. */
export const FIRM = { set: ['Set', 'Set\tHis foot has stood in its place for a while. It is much harder to break there. A new order ends it.'], backed: ['Backed', 'Backed\tA friend stands close behind in support. His men are harder to break.'] } as const;
const SHOCK = 'Hit in the flank\tAn enemy came into his side while he fought another. His men waver, and the shock wears off within a minute.';
/** What his card explains about how firm his men stand. */
export const firmTips = (c: CommandView): string[] => [...(c.struck > 0 && c.state !== 'broken' ? [SHOCK] : []), ...(c.set ? [FIRM.set[1]] : []), ...(c.backed ? [FIRM.backed[1]] : [])];

/** Over the place of a blow. `by`: who struck, `army`: who was struck. `ours`: one of his generals struck. */
export function blowWords(by: number | null, army: number, ours: boolean, n: Names, short: boolean): string {
  const who = by === null ? undefined : (ours ? n.own : n.foe)[by], whom = (ours ? n.foe : n.own)[army]!;
  return who ? short ? `${who} hits ${whom}'s flank` : `${who} breaks into ${whom}'s flank` : `${whom} is hit in the flank`;
}
/** And what came of it so far. */
export const runWords = (units: number, own: boolean): string => (units ? `${units} ${own ? 'of your units' : units === 1 ? 'unit' : 'units'} ${units === 1 ? 'runs' : 'run'}` : '');
