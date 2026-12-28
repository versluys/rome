// The card before a sea battle of the player's (#379): who has met whom, as far as he can see, what settling brings, and whether
// he can fight it himself. The twin of fight.ts. What he does not see of the enemy is not here either: the setup for the battle knows
// it all, and only the names, the colors and the place are read from it.
import { FACTION_NAMES, type CampaignState, type SeaApi, type SeaSettleOffer, type SettleLoss, type ShipView } from '../../shared/campaign';
import type { FactionCode } from '../../shared/hexmap';
import { MOST_SQUADRONS } from '../../shared/naval';
import type { Side } from '../../shared/battle';
import { h } from '../../ui/aar/dom';
import { joinTips, term } from '../../ui/tip';
import type { Navy } from '../../naval';
import { sign } from '../naval/signs';
import { NO_RETREAT, SETTLED } from './fight';
import { upper } from './roster';
import { lookFleets, ratings, sizeOf, squadrons, type SeenFleet, type SeenShip } from './sea';
import { called, count, menOf } from './seen';

type Seas = Pick<SeaApi, 'fleets' | 'battle' | 'ships'>;
/** One side: the fleets that fight as one, the one that leads first. */
export interface SeaParty { readonly faction: FactionCode; readonly fleets: readonly SeenFleet[] }
export interface SeaMeeting {
  /** Side 0 sailed at the other. */ readonly sides: readonly [SeaParty, SeaParty]; readonly me: Side;
  /** "off the Willapa region". */ readonly where: string;
  readonly types: ReadonlyMap<string, ShipView>;
  /** Why he cannot fight it himself. */ readonly no?: string;
}
/** The two sides of the pending sea battle, as the player sees them, and the one he commands. */
export function seaMeeting(sea: Seas, s: CampaignState): SeaMeeting | null {
  const b = s.seaBattle, setup = b && sea.battle?.(s);
  if (!b || !setup) return null;
  const seen = new Map(lookFleets(sea, s).map(f => [f.id, f]));
  const side = (k: Side, ids: readonly number[]): SeaParty => {
    const { faction, name } = setup.sides[k];
    return { faction, fleets: ids.map((id, i) => seen.get(id) ?? { id, faction, name: i ? `fleet of ${FACTION_NAMES[faction]}` : name, hex: b.hex, size: '', detail: 'rough', mine: false }) };
  };
  return { sides: [side(0, [b.attacker]), side(1, b.defenders)], me: setup.player, where: setup.where, types: new Map(sea.ships().map(t => [t.t, t])), ...(setup.sides.some(x => x.squadrons.length > MOST_SQUADRONS) && { no: TOO_MANY }) };
}
export const TOO_MANY = `A battle you fight yourself takes at most ${MOST_SQUADRONS} squadrons a side.`;

/** "Sea battle off the Willapa region". */
export const seaTitle = (where: string): string => `Sea battle ${where}`;
/** The squadrons of a side that he can count, each kind together. */
export function kindsOf(p: SeaParty): ReadonlyMap<string, readonly SeenShip[]> {
  const out = new Map<string, SeenShip[]>();
  for (const x of p.fleets.flatMap(f => (f.detail === 'full' ? f.ships : []))) out.set(x.t, [...(out.get(x.t) ?? []), x]);
  return out;
}
/** What he is about to lose with his ships. That is a warning, so it stands on the screen. */
export const atRisk = (m: SeaMeeting): string => m.sides[m.me].fleets.flatMap(f => (f.mine && f.army ? [`${upper(called(f.army.name))} is aboard with ${count(menOf(f.army), 'man', 'men')}. They drown with their ships.`] : [])).join(' ');

// ---- what settling brings ----

const times = (tens: number): string => (tens === 10 ? 'once' : `${tens / 10} times`);
const oddsWords = (o: SeaSettleOffer, me: Side): string => {
  const won = o.odds[me], lost = o.odds[me ? 0 : 1], draws = 100 - won - lost;
  if (draws === 100) return 'nobody can win it';
  if (won === 100 || lost === 100) return `you are sure to ${won ? 'win' : 'lose'} the battle`;
  return `${won ? `you win ${times(won)} in 10` : 'you cannot win'}${draws ? `, and ${times(draws)}${won ? '' : ' in 10'} nobody does` : ''}`;
};
const range = (l: SettleLoss): string => (!l.most ? 'no squadron' : l.least === l.most ? squadrons(l.most) : l.least ? `${l.least} to ${squadrons(l.most)}` : `up to ${squadrons(l.most)}`);
/** What settling brings, a line each: how often he wins, and the squadrons it costs each side, apart for winning and losing when both can happen. */
export function seaSettleWords(o: SeaSettleOffer, me: Side): readonly string[] {
  const ways = ([[me, 'win'], [me ? 0 : 1, 'lose']] as const).flatMap(([side, how]) => { const l = o.byWinner[side]; return l ? [{ how, text: `you lose ${range(l[me])}, they lose ${range(l[me ? 0 : 1])}` }] : []; });
  // With only one way to end there is nothing to tell apart, but a draw is no win.
  return [`If settled: ${oddsWords(o, me)}`, ...ways.map(w => (ways.length === 1 && o.odds.includes(100) ? upper(w.text) : `If you ${w.how}: ${w.text}`))];
}
/** What Settle does, for a tooltip. */
export const seaSettleTip = (o: SeaSettleOffer): string => `Ends the battle without playing it${o.odds.includes(100) ? '' : '. Either side can come out ahead'}. ${SETTLED} The odds come from many battles between these same fleets, settled in the same way. A battle you fight can cost more or less.`;
export const SEA_LOSS = 'A squadron is lost when it sinks or is taken. The winner keeps those he has taken.';
/** Behind the mark of the card. */
export const seaHelp = (m: SeaMeeting, o: SeaSettleOffer | null): string => joinTips(m.no ? undefined : `Fight\t${NO_RETREAT}`, o && `Settle\t${seaSettleTip(o)}`, `Losses\t${SEA_LOSS}`,
  // A finger cannot ask a ship what is left of it.
  'Ships\tA number under a ship is what is left of its hull, out of 100. A damaged one sinks sooner.');

// ---- on the page ----

const mark = (x: SeenShip, f: FactionCode): HTMLElement => {
  const hurt = x.hull < 100, tip = `${x.name}\t${hurt ? `${x.hull} of 100 left of its hull.` : 'Whole.'}`, el = h('li', { class: hurt ? (x.hull <= 50 ? 'hurt bad' : 'hurt') : '', 'data-tip': tip, 'aria-label': tip.replace('\t', ': ') }, sign(x.t as Navy, f), hurt && h('u', { 'aria-hidden': 'true' }), hurt && h('small', { text: `${x.hull}%` }));
  el.style.setProperty('--h', `${x.hull}%`);
  return el;
};
/** One side on the card: who, how many, and a small ship for every squadron he can count. */
export function sideOnCard(m: SeaMeeting, k: Side): readonly Node[] {
  const p = m.sides[k], known = p.fleets.flatMap(f => (f.detail === 'full' ? f.ships : [])), carries = p.fleets.some(f => !f.mine && f.detail === 'full' && f.carries);
  // Of those he cannot count he has the engine's words, a line for each fleet.
  const rough = p.fleets.filter(f => f.detail !== 'full'), [lead, ...others] = p.fleets, helpers = others.length ? h('span', { class: 'helps', text: `with ${others.map(f => `the ${f.name}`).join(' and ')}` }) : null;
  return [h('strong', { text: upper(lead!.name) }), ...(helpers ? [helpers] : []),
    h('span', { class: 'mans' }, ...(known.length ? [h('b', { text: String(known.length) }), known.length === 1 ? ' squadron' : ' squadrons', ...(rough.length ? [', '] : [])] : []), rough.map(sizeOf).join(', ').replace(/^./, c => (known.length ? c : c.toUpperCase())), `. ${k ? 'Defends' : 'Attacks'}${k === m.me ? '. Yours.' : '.'}`),
    ...(known.length ? [h('div', { class: 'navies' }, ...[...kindsOf(p)].map(([t, ships]) => { const type = m.types.get(t); return h('div', { class: 'navy' }, h('span', {}, type ? term(type.label, ratings(type), true) : t, `, ${ships.length}`), h('ul', {}, ...ships.map(x => mark(x, p.faction)))); }))] : []),
    ...(carries ? [h('span', { class: 'cargo', text: 'An army aboard' })] : [])];
}

export const MEET_CSS = `
#mapRoot.play .meet.sea{width:min(760px,calc(100% - 32px))}
#mapRoot.play .meet.sea .side>div{flex:1;min-width:0;display:grid;gap:2px;align-content:start}
#mapRoot.play .meet .helps{color:var(--quiet)}
#mapRoot.play .meet .navies{display:flex;flex-wrap:wrap;gap:8px 20px;margin-top:8px}
#mapRoot.play .meet .navy ul{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 0;padding:0;list-style:none}
#mapRoot.play .meet .navy li{position:relative;width:58px;cursor:help}
#mapRoot.play .meet .side i.sign{display:block;box-sizing:border-box;width:58px;height:32px;border:1px solid #0E1016;border-radius:3px;background:linear-gradient(90deg,var(--lead) 88%,var(--trim) 88%);box-shadow:0 1px 0 rgb(255 245 224/.1),0 2px 4px rgb(0 0 0/.35)}
#mapRoot.play .meet i.sign b{display:block;width:24px;height:12px;margin:5px 0 0 4px;transform:scale(1.75);transform-origin:0 0}
#mapRoot.play .meet .navy u{display:block;height:5px;margin-top:3px;border-radius:2px;background:linear-gradient(90deg,var(--gold) var(--h),#101218 var(--h));box-shadow:0 0 0 1px #4A526A}
#mapRoot.play .meet .navy .bad u{background:linear-gradient(90deg,var(--ember) var(--h),#101218 var(--h))}
#mapRoot.play .meet .navy small{display:block;font-size:14px;line-height:1.15;text-align:center;color:var(--text)}
#mapRoot.play .meet .navy .bad small{color:var(--warn);font-weight:700}
#mapRoot.play .meet .row{align-items:center}
#mapRoot.play .meet .cannot{flex:1;min-width:0;line-height:1.25}
@media (max-height:500px){
  #mapRoot.play .meet.sea{padding:8px 14px;gap:6px}
  #mapRoot.play .meet.sea .mid{gap:5px;line-height:1.22}
  #mapRoot.play .meet.sea .side{padding:6px 10px;gap:10px}
  #mapRoot.play .meet .navies{gap:3px 14px;margin-top:2px}
  #mapRoot.play .meet .navy ul{gap:3px;margin-top:2px}
  #mapRoot.play .meet .navy li,#mapRoot.play .meet .side i.sign{width:38px}
  #mapRoot.play .meet .side i.sign{height:21px}
  #mapRoot.play .meet i.sign b{margin:3px 0 0 3px;transform:scale(1.15)}
  /* The number says it, and every row counts. */
  #mapRoot.play .meet .navy u{display:none}
  #mapRoot.play .meet .navy small{line-height:1}
  #mapRoot.play .meet .navy .hurt i.sign{box-shadow:inset 0 -3px 0 var(--ember)}
  #mapRoot.play .meet.sea .loss{padding:2px 10px}
  #mapRoot.play .meet .cannot{font-size:14px;line-height:1.15}
}
`;
