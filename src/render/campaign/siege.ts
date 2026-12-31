// Breaking into a walled city (#373): what the panels say of a shut gate, the three ways in that he picks from, the camp and what
// is left to build in it, and who lies before his own cities. What can be built, how long it takes and why not are the engine's
// answers (`camps`), and so is what a battle there begins with (`PendingBattle.siege`). Strings and orders only, no 3D and no page.
import type { SiegeSpec } from '../../shared/battle';
import { type CampaignApi, type CampaignOrder, type CampaignState, type CampOffer, type PlaceId, type SiegeEngine, peopleOf } from '../../shared/campaign';
import { FACTION_NAMES } from '../../shared/campaign';
import { joinTips, tipAttr } from '../../ui/tip';
import type { PanelAct, PanelFact, PanelState } from '../map/army/panel';
import type { MapCamp } from '../map/settlements/camp';
import { shortName, upper } from './roster';
import { called, count, type OwnArmy, type SeenArmy, type SeenPlace } from './seen';

export type CampOrder = Extract<CampaignOrder, { kind: 'camp' }>;
export const SIEGE_ACT = 'siege', LEAVE_SIEGE = 'unsiege', CAMP_ACT = 'camp:';

const turns = (n: number): string => count(n, 'turn');
/** What each is called: to order it, on a card, and when it stands. */
const ENGINE: Readonly<Record<SiegeEngine, { readonly order: string; readonly name: string; readonly doing: string; readonly ready: string; readonly attack: string; readonly tip: string }>> = {
  ram: { order: 'Build a ram', name: 'the ram', doing: 'Builds a ram', ready: 'The ram is ready', attack: 'Attack with the ram', tip: 'A trunk with a bronze head under a roof of hides. In the battle a unit of foot pushes it to the gate and breaks it down, much faster than axes do.' },
  roof: { order: 'Dig under the wall', name: 'the sappers’ roof', doing: 'Builds a sappers’ roof', ready: 'The sappers’ roof is ready', attack: 'Attack and dig', tip: 'A roof of hides on wheels. In the battle a unit of foot digs under the wall below it, until a piece of the wall falls and your men can go in there.' },
};
/** What a camp does to the city by itself (`SIEGE.hunger` in the rules). */
export const STARVES = 'No grain gets into the city while an army is camped before it. Each season about one man in ten in there is lost.';
const STAY = 'The army has to stay where it is. If it marches away or fights, or the city changes hands, what it built is left behind.';
const AXES = 'Your foot cuts at the gate with axes, a unit at a time, while the men above throw what they have at them. It costs no time before the battle, and many men in it.';
export const SHUT = 'A wall of stone goes round the city and its gate is shut. Your men have to break in: with axes, with a ram, or by digging under the wall.';

/** What this army could build before a city, or null when the city has no stone wall or is no enemy's. */
export const campsAt = (api: Pick<CampaignApi, 'camps'>, s: CampaignState, army: number, place: SeenPlace | undefined): readonly CampOffer[] | null => (place?.walled && !place.mine ? api.camps?.(s, army, place.id) ?? null : null);

/** The engine that stands ready before this city, if the army has one. */
export const readyAt = (a: SeenArmy, place: PlaceId): SiegeEngine | undefined => (a.camp?.place === place && a.camp.works?.turns === 0 ? a.camp.works.builds : undefined);

/** Beside the name of an army that lies before a city. */
export function campState(a: SeenArmy, name: (id: PlaceId) => string): PanelFact | undefined {
  const w = a.camp?.works;
  if (!a.camp) return undefined;
  if (!w) return { text: `Camps before ${name(a.camp.place)}`, tip: 'You cannot make out from here what they build.' };
  const e = ENGINE[w.builds];
  return { text: w.turns ? `${e.doing}, ${turns(w.turns)}` : e.ready, ...(!w.turns && a.mine && { hot: true as const }), tip: joinTips(`It is camped before ${name(a.camp.place)}.`, e.tip, a.mine && STAY) };
}
/** He looks at a way that would take the army out of its camp. */
export const leaves = (a: OwnArmy, to: PlaceId | undefined): PanelFact[] => (a.camp?.works && a.camp.place !== to ? [{ text: `Leaves ${ENGINE[a.camp.works.builds].name} behind`, tip: STAY, bad: true }] : []);

// ---- who lies before his cities ----

/** The armies of others that he sees camped before a place. */
export const before = (seen: readonly SeenArmy[], place: PlaceId): readonly SeenArmy[] => seen.filter(a => !a.mine && a.camp?.place === place);
/** On the panel of a city of his. */
export const threats = (seen: readonly SeenArmy[], p: SeenPlace): PanelFact[] => (!p.mine ? [] : before(seen, p.id).map((a): PanelFact => {
  const w = a.camp!.works, who = upper(called(a.name));
  return { text: !w ? `${who} camps before the gate` : `${FACTION_NAMES[a.faction]}: ${w.builds === 'ram' ? 'a ram' : 'a sappers’ roof'}, ${w.turns ? turns(w.turns) : 'ready'}`, bad: true, tip: joinTips(`${who} is camped before ${p.name}${w ? ` and ${w.turns ? 'builds what it will break in with' : 'can break in now'}` : ''}.`, STARVES, 'Attack the army in its camp, and what it built is lost. Or put more men into the city.') };
}));
/** What the map draws. */
export const campsOf = (seen: readonly SeenArmy[]): readonly MapCamp[] => seen.flatMap((a): MapCamp[] => (a.camp ? [{ id: a.id, hex: a.hex, by: peopleOf(a.faction), place: a.camp.place, ...(a.camp.works && { works: a.camp.works }) }] : [])).sort((a, b) => a.id - b.id);

// ---- how he breaks in ----

export interface SiegeAsk {
  readonly army: OwnArmy; readonly place: SeenPlace;
  readonly camps: readonly CampOffer[];
  /** The hex of the city, where an attack goes. */ readonly hex: string;
  /** Turns until a march at the city is there, 1 for now. Missing when it cannot be attacked, and then `why`. */ readonly turns?: number; readonly why?: string;
  /** The hex beside the city where the march at it ends first, when he does not stand there yet. */ readonly beside?: string;
  /** Who stands inside, and against how many, as for any other attack. */ readonly facts: readonly PanelFact[];
}
interface Card { readonly act?: string; readonly pic: 'ram' | 'roof' | 'axes'; readonly name: string; readonly does: string; readonly when: string; readonly look: 'warm' | 'hot' | 'busy' | 'off'; readonly why?: string; readonly tip: string }

function cardsOf(q: SiegeAsk): Card[] {
  const { army, place, camps } = q, camp = army.camp?.place === place.id ? army.camp.works : undefined, ready = readyAt(army, place.id), go = q.turns === undefined ? undefined : `go:${q.hex}`;
  const engines = camps.map((o): Card => {
    const e = ENGINE[o.builds], mine = camp?.builds === o.builds;
    if (mine && !camp!.turns) return { ...(go && { act: go }), pic: o.builds, name: e.attack, does: o.does, when: 'Ready', look: go ? 'hot' : 'off', ...(q.why && { why: q.why }), tip: e.tip };
    if (mine) return { pic: o.builds, name: e.doing, does: o.does, when: `${turns(camp!.turns)} to go`, look: 'busy', tip: joinTips(e.tip, STARVES, STAY) };
    const can = o.ok === true;
    return { ...(can && { act: `${CAMP_ACT}${o.builds}` }), pic: o.builds, name: e.order, does: o.does, when: turns(o.turns), look: can ? 'warm' : 'off', ...(o.ok !== true && { why: o.ok }), tip: joinTips(e.tip, STARVES, STAY, !!camp && `Now\t${camp.turns ? `${upper(ENGINE[camp.builds].name)} is half built and would be given up.` : `${upper(ENGINE[camp.builds].name)} would be given up.`}`) };
  });
  // With an engine ready every attack brings it, so there is no other way to storm.
  const storm: Card[] = ready ? [] : [{ ...(go && { act: go }), pic: 'axes', name: 'Storm it with axes', does: 'Your foot cuts at the gate under fire.', when: q.turns === undefined || q.turns === 1 ? 'Now' : `In ${turns(q.turns)}`, look: go ? 'warm' : 'off', ...(q.why && { why: q.why }), tip: joinTips(AXES, !!camp?.turns && `Now\t${upper(ENGINE[camp.builds].name)} is not ready and would be left behind.`) }];
  return [...engines.sort((a, b) => Number(b.look === 'hot') - Number(a.look === 'hot')), ...storm];
}

const esc = (t: string): string => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const PIC: Readonly<Record<Card['pic'], string>> = {
  // A ram with curled horns, at a gate.
  ram: '<path d="M8 24 24 11 40 24V28H8Z" class="b"/><path d="M12 28V36M24 28V36M36 28V36" class="l"/><path d="M4 31H38" class="t"/><path d="M38 25H46Q53 26 53 31T46 37H38Z" class="g"/><path d="M42 26C40 17 52 15 52 22 52 26 47 26 47 23" class="h"/><circle cx="14" cy="40" r="5" class="w"/><circle cx="34" cy="40" r="5" class="w"/><path d="M58 8V48" class="t"/>',
  // The roof under the wall, and the props below it.
  roof: '<path d="M30 4H38V9H42V4H50V9H54V4H60V28H30Z" class="s"/><path d="M4 24 16 14 28 24V28H4Z" class="b"/><path d="M4 32H20Q30 34 34 42H60" class="l"/><path d="M36 28V42M45 28V42M54 28V42" class="p"/><path d="M12 48 24 36M21 33 27 39" class="g2"/>',
  axes: '<path d="M14 50 44 12M50 50 20 12" class="t"/><path d="M38 6C46 4 54 9 56 18 50 20 45 20 41 17L36 13Z" class="g"/><path d="M26 6C18 4 10 9 8 18 14 20 19 20 23 17L28 13Z" class="g"/>',
};
export function waysHtml(q: SiegeAsk): string {
  return `<div class="ways">${cardsOf(q).map(c => `<button type="button" class="way ${c.look}"${c.act ? ` data-act="${esc(c.act)}"` : ' aria-disabled="true"'}${tipAttr(c.tip)}><svg viewBox="0 0 64 54" aria-hidden="true">${PIC[c.pic]}</svg><b>${esc(c.name)}</b><span class="does">${esc(c.why ?? c.does)}</span><span class="when">${esc(c.when)}</span></button>`).join('')}</div>`;
}
/** The panel while he picks how to break in. */
export function siegeWords(q: SiegeAsk, touch: boolean): PanelState {
  const near = !q.beside, ready = readyAt(q.army, q.place.id), march: PanelAct[] = q.beside ? [{ id: `go:${q.beside}`, label: 'March up to it', main: true, small: true, tip: 'The army marches to the ground beside the city and stops there. Next turn it can begin to build.' }] : [];
  return {
    name: shortName(q.army), title: `${ready ? 'Attack' : 'Break into'} ${q.place.name}`, asks: true, lines: [], roster: waysHtml(q),
    facts: [{ text: 'The gate is shut', tip: SHUT }, ...q.facts],
    help: joinTips(SHUT, near ? undefined : 'An army has to stand beside the city before it can build anything there.', touch && cardsOf(q).map(c => `${c.name}\t${c.tip.replace(/\n/g, ' ')}`).join('\n')),
    acts: [...march, { id: LEAVE_SIEGE, label: 'Cancel', small: true }],
  };
}

// ---- the battle ----

/** On the card before the battle: that the gate is shut, and what the attacker brings. `mine`: he is the attacker. */
export function gateWords(g: SiegeSpec, mine: boolean): { readonly text: string; readonly tip: string } {
  const has = [g.ram && 'a ram', g.roof && 'a sappers’ roof'].filter(Boolean).join(' and '), who = mine ? 'You bring' : 'They bring';
  return { text: `${mine ? 'The gate is shut.' : 'Your gate is shut.'} ${has ? `${who} ${has}.` : `${mine ? 'You have' : 'They have'} only axes.`}`, tip: joinTips(mine ? SHUT : 'They have to break in, while your men on the wall shoot at them.', g.ram && `The ram\t${ENGINE.ram.tip}`, g.roof && `The sappers’ roof\t${ENGINE.roof.tip}`, !has && `Axes\t${mine ? AXES : 'Their foot cuts at the gate, a unit at a time.'}`) };
}
/** The same under the attacker's name on the first card of the battle. */
export const armedWith = (g: SiegeSpec): string => (g.ram ? 'Brings a ram.' : g.roof ? 'Brings a sappers’ roof.' : 'Has only axes.');
/** The picture beside it. */
export const gatePic = (g: SiegeSpec): string => `<svg viewBox="0 0 64 54" aria-hidden="true">${PIC[g.ram ? 'ram' : g.roof ? 'roof' : 'axes']}</svg>`;

const ART = '.b{fill:#a9693f;stroke:#d9a05f;stroke-width:1.6}.l{fill:none;stroke:currentColor;stroke-width:3;stroke-linecap:round}.t{fill:none;stroke:#8b5e36;stroke-width:5;stroke-linecap:round}.g{fill:#f0b84a;stroke:#fbe0a0;stroke-width:1}.h{fill:none;stroke:#fbe0a0;stroke-width:3;stroke-linecap:round}.w{fill:#5b3b22;stroke:#d9a05f;stroke-width:2.4}.s{fill:#a39f95;stroke:#d8d3c4;stroke-width:1.4}.p{fill:none;stroke:#d9a05f;stroke-width:3}.g2{fill:none;stroke:#f0b84a;stroke-width:4;stroke-linecap:round}';
const scope = (at: string): string => ART.replace(/\.([a-z]\d?)\{/g, `${at} .$1{`);
export const SIEGE_CSS = `
${scope('#mapRoot.play .way svg')}${scope('#mapRoot.play .gate svg')}
#mapRoot.play .ways{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:10px;width:100%}
#mapRoot.play .way{display:grid;grid-template:auto 1fr auto/64px 1fr;column-gap:12px;row-gap:3px;align-items:start;min-height:112px;padding:12px 14px;text-align:left;font:16px/1.25 "Alegreya Sans",system-ui,sans-serif;white-space:normal}
#mapRoot.play .way svg{grid-area:1/1/4/2;width:64px;height:54px;align-self:center;color:var(--text)}
#mapRoot.play .way b{grid-area:1/2;font:700 18px/1.15 Cinzel,Georgia,serif;color:var(--gold)}
#mapRoot.play .way .does{grid-area:2/2}
#mapRoot.play .way .when{grid-area:3/2;font-weight:700;color:var(--gold)}
/* What can be ordered is warm at its foot like any button. What stands ready burns, what is being built glows from below, and what is off is cold. */
#mapRoot.play .way.hot{--fill:var(--s-fill);--line:var(--s-line);--sh:var(--s-sh)}
@media (hover:hover){#mapRoot.play .way.hot:hover{--sh:inset 0 -4px 0 var(--light),0 0 24px rgb(238 106 44/.75)}}
#mapRoot.play .way.busy{--fill:radial-gradient(90% 110% at 18% 115%,rgb(238 106 44/.42),transparent),var(--course);--line:#B9662C;--sh:none;border-style:dashed;cursor:default}
#mapRoot.play .way:is(.hot,.busy) .when{color:var(--light)}
#mapRoot.play .way.off{--fill:var(--o-fill);--ink:var(--quiet);--line:var(--o-line);--sh:var(--o-sh);cursor:default}
#mapRoot.play .way.off b,#mapRoot.play .way.off .when{color:#ABB1C4}
#mapRoot.play .way.off svg{filter:grayscale(1) brightness(.72)}
#mapRoot.play .meet .gate{display:flex;align-items:center;gap:12px;margin:0;padding:8px 12px;border-radius:3px;background:linear-gradient(90deg,rgb(238 106 44/.24),transparent 70%),var(--course);box-shadow:inset 3px 0 0 var(--ember),0 1px 0 rgb(255 245 224/.07);font-weight:700}
#mapRoot.play .meet .gate svg{flex:none;width:52px;height:44px;color:var(--text)}
@media (max-height:500px){
  #mapRoot.play .ways{gap:6px}
  #mapRoot.play .way{grid-template:auto 1fr auto/40px 1fr;column-gap:8px;row-gap:1px;min-height:84px;padding:6px 8px;font-size:14px;line-height:1.15}
  #mapRoot.play .way svg{width:40px;height:34px;grid-area:1/1/3/2;align-self:start}
  #mapRoot.play .way b{font-size:14px}
  #mapRoot.play .meet .gate{padding:4px 10px}
  #mapRoot.play .meet .gate svg{width:38px;height:32px}
}
/* A short and narrow phone: the words go under the picture, so that the reason why a way is off is not cut. */
@media (max-height:500px) and (max-width:700px){
  #mapRoot.play .way{grid-template-columns:32px 1fr}
  #mapRoot.play .way svg{grid-area:1/1;width:32px;height:27px}
  #mapRoot.play .way :is(.does,.when){grid-column:1/3}
}
`;
