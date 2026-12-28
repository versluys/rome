// What a siege says to the player, in words (#373): what stands on the panel, what an order would do before he gives it, and why
// something is not possible. No page and no drawing in here. What the holder of the walls may know about a tunnel is decided in
// here as well (`seesTunnel`), for the words, the field and the small map alike.
import { plural } from '../../sim';
import type { EngineView, GateView, Side, SiegeTarget, SiegeWork, Unit } from '../../shared/battle';

export type Works = SiegeWork['does'];

/** 4:20. Seconds are rounded up, so that it never says 0:00 while something is still to come. */
export const clock = (s: number): string => { const w = Math.max(0, Math.ceil(s - 1e-6)); return `${Math.floor(w / 60)}:${String(w % 60).padStart(2, '0')}`; };
/** "about 4:20": a guess before the order, so to ten seconds, and to five when it is short. */
export const about = (s: number): string => `about ${clock(Math.max(5, Math.round(s / (s < 60 ? 5 : 10)) * (s < 60 ? 5 : 10)))}`;

/** May this side know where the tunnel goes? The attacker always. The holder once his men have heard it, or once the props burn and smoke comes up. */
export const seesTunnel = (me: Side, e: Pick<EngineView, 'tunnel' | 'state'>): boolean => !!e.tunnel && (me === 0 || e.tunnel.heard || e.tunnel.falls !== null);

export const nameOf = (e: Pick<EngineView, 'kind'>): string => (e.kind === 'ram' ? 'Ram' : 'Sappers');
const CREW_LEAST = 8;

/** One line of the panel: a name, what is going on, and a bar. */
export interface Row { readonly name: string; readonly note: string; /** 0 to 1, or null for no bar. */ readonly bar: number | null; /** `bad`: he should look here. */ readonly mood: 'plain' | 'bad' | 'good' }

export function gateRow(g: GateView, me: Side): Row {
  if (g.state === 'down') return { name: 'Gate', note: 'Down', bar: null, mood: me === 0 ? 'good' : 'bad' };
  const share = g.strength / g.full, note = g.eta !== null ? `Falls in ${clock(g.eta)}` : g.state === 'door' ? 'Door open' : 'Shut';
  return { name: 'Gate', note, bar: share, mood: g.eta !== null ? (me === 0 ? 'good' : 'bad') : 'plain' };
}

/** What the holder makes of the heap beside the roof. It is all he sees of the digging. */
const heap = (dug: number): string => (dug < 0.08 ? 'Digging has begun' : dug < 0.4 ? 'The heap grows' : dug < 0.75 ? 'The heap is large' : 'The heap is very large');

/** `waiter`: the holder's unit that stands behind the door and goes for this engine once it is near. */
export function engineRow(e: EngineView, me: Side, unitName: string | null, waiter: string | null = null): Row {
  const name = nameOf(e), hurt = e.strength / e.full, row = (note: string, bar: number | null = hurt < 0.995 ? hurt : null, mood: Row['mood'] = 'plain'): Row => ({ name, note, bar, mood });
  if (e.state === 'burned') return row(e.kind === 'ram' ? 'Burned down' : 'Roof burned down', null, me === 0 ? 'bad' : 'good');
  if (e.state === 'done') return row(e.kind === 'ram' ? 'Its work is done' : 'The wall is down', null);
  if (e.tunnel?.falls != null) return row(`Wall falls in ${clock(e.tunnel.falls)}`, null, me === 0 ? 'good' : 'bad');
  if (e.fire > 0) return row(`On fire, lost in ${clock(e.fire)}`, hurt, me === 0 ? 'bad' : 'good');
  if (me === 1) {
    if (waiter) return row(`${waiter} wait${plural(waiter) ? '' : 's'} for ${e.kind === 'ram' ? 'it' : 'them'} at the door`);
    if (e.tunnel) return e.tunnel.heard ? row(e.tunnel.countered ? 'Heard. You dig against them' : 'Heard. The place is marked', null, 'bad') : row(heap(e.tunnel.dug), null);
    if (e.state === 'idle') return row(e.unit === null ? 'Left standing' : 'Stands');
    return e.crew < CREW_LEAST ? row('Stands still, its men are not in their places') : row(e.state === 'rolling' ? 'Rolls toward you' : 'Strikes the gate', undefined, e.state === 'working' ? 'bad' : 'plain');
  }
  if (e.state === 'ready') return row(e.unit === null ? 'Ready, but nobody is there' : 'Ready to light', 1, 'good');
  if (e.unit === null) return row(e.tunnel ? `Nobody digs. ${Math.floor(e.tunnel.dug * 100)}% done` : 'Nobody has it', e.tunnel?.dug, 'bad');
  if (e.crew < CREW_LEAST && e.state !== 'idle') return row(e.crew ? `Only ${e.crew} at work, too few` : 'Its men are not in their places', e.tunnel?.dug, 'bad');
  if (e.tunnel) return row(e.eta === null ? 'Digging stands still' : `Digging, ${clock(e.eta)} left`, e.tunnel.dug);
  if (e.state === 'working') return row('Strikes the gate', undefined, 'good');
  if (e.state === 'rolling') return row(e.eta === null ? 'Turns' : `Rolls, ${clock(e.eta)} left`);
  return row(unitName ? `${unitName} ${plural(unitName) ? 'have' : 'has'} ${e.kind === 'ram' ? 'it' : 'the roof'}` : 'Stands ready');
}

const VERB: Readonly<Record<Works, string>> = { bring: 'Take it to the gate', cut: 'Cut the gate with axes', shoot: 'Shoot at the men above', take: 'Take it up', wreck: 'Go and burn it', sally: 'Sally through the door' };
/** The button beside a line of the panel: the order in a few words. */
export function verb(does: Works, at: SiegeTarget['kind'], kind?: EngineView['kind']): string {
  if (does === 'bring' && at === 'wall') return 'Dig under the marked wall';
  if (does === 'bring') return 'Bring the ram';
  if (does === 'take' && kind === 'roof') return 'Take over the digging';
  // each line of the holder's panel says whom they go for: on a phone the verb is all there is room for
  if (does === 'wreck') return kind === 'roof' ? 'Go and burn the roof' : 'Go and burn the ram';
  if (does === 'sally') return at === 'gate' ? 'Sally to clear the gate' : kind === 'roof' ? 'Sally at the sappers' : 'Sally at the ram';
  return VERB[does];
}
/** What the time beside it means. Nothing when it cannot be said. */
export const takes = (does: Works, at: SiegeTarget['kind'], eta: number | null, waits = false): string => {
  if (waits) return 'They wait at the door until it is near';
  if (eta === null) return does === 'shoot' ? 'No stones fall while they duck' : does === 'sally' ? 'Out, fight, and home again' : does === 'wreck' ? 'Five men with torches do it' : '';
  if (does === 'take') return `There in ${about(eta).replace('about ', '')}`;
  return `${at === 'wall' ? 'Wall' : 'Gate'} falls in ${about(eta)}`;
};

/** One unit and what it would do. */
export interface Plan { readonly u: Unit; readonly w: SiegeWork }
/** The one line for several units that do different things: the work of most of them, with the shortest time. */
export function summed(plans: readonly Plan[]): { readonly does: Works; readonly eta: number | null; readonly n: number; readonly waits?: true } | null {
  const by = new Map<Works, Plan[]>(); for (const p of plans) by.set(p.w.does, [...(by.get(p.w.does) ?? []), p]);
  const most = [...by.values()].sort((a, b) => b.length - a.length)[0]; if (!most) return null;
  const etas = most.map(p => p.w.eta).filter((e): e is number => e !== null);
  return { does: most[0]!.w.does, eta: etas.length ? Math.min(...etas) : null, n: most.length, ...(most.every(p => p.w.waits) && { waits: true as const }) };
}
const PART: Readonly<Partial<Record<Works, string>>> = { bring: 'the ram', cut: 'axes', shoot: 'arrows' };
/** What the button and the card under the mouse say. Units that do different things at the gate are named by what they bring: "At the gate with the ram, axes and arrows". */
export function offer(plans: readonly Plan[], at: SiegeTarget['kind'], kind?: EngineView['kind']): { readonly verb: string; readonly takes: string } | null {
  const s = summed(plans); if (!s) return null;
  const parts = (['bring', 'cut', 'shoot'] as const).filter(d => plans.some(p => p.w.does === d)).map(d => PART[d]!), etas = plans.flatMap(p => (p.w.eta === null ? [] : [p.w.eta]));
  if (at !== 'gate' || parts.length < 2) return { verb: verb(s.does, at, kind), takes: takes(s.does, at, s.eta, s.waits) };
  return { verb: `At the gate with ${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`, takes: takes('cut', at, etas.length ? Math.min(...etas) : null) };
}
const SAYS: Readonly<Record<Works, (who: string, s: string) => string>> = {
  bring: (w, s) => `${w} bring${s} the ram to the gate`, cut: (w, s) => `${w} cut${s} the gate with axes`, shoot: (w, s) => `${w} shoot${s} at the men above the gate`,
  take: (w, s) => `${w} take${s} it up`, wreck: (w, s) => `${w} go${s ? 'es' : ''} to burn it`, sally: (w, s) => `${w} sall${s ? 'ies' : 'y'} through the door`,
};
/** What he is told once the order is given: "Legion I cuts the gate with axes". */
export function said(plans: readonly Plan[], at: SiegeTarget['kind']): string {
  const s = summed(plans); if (!s) return '';
  if (at === 'gate' && plans.some(p => p.w.does !== s.does)) return `${plans.length} units go to work at the gate`;
  const who = s.n === 1 ? plans.find(p => p.w.does === s.does)!.u.name : `${s.n} units`, one = s.n === 1 && !plural(who) ? 's' : '';
  if (s.waits) return `${who} wait${one} at the door until it is near`;
  return at === 'wall' && s.does === 'bring' ? `${who} roll${one} the roof up and dig${one}` : SAYS[s.does](who, one);
}

/** Seconds before the gate falls at which the panel says what wins the fight behind it, and how long after the fall it still does. */
export const SOON = 45, STILL = 40;
/** What that is: the holder raises his shields, the attacker keeps the man who can call them back. */
export const SHIELDS = { name: 'Shields', note: 'Raised', verb: 'Raise the shield wall', takes: 'It holds them in the gateway' } as const;
/** What he is told when a unit lets go of an engine. */
export const leaves = (who: string, kind: EngineView['kind']): string => `${who} ${plural(who) ? 'leave' : 'leaves'} the ${kind === 'ram' ? 'ram' : 'digging'}`;
/** What he is told once he pressed it. */
export const raised = (names: readonly string[]): string => (names.length === 1 ? `${names[0]} raise${plural(names[0]!) ? '' : 's'} the shield wall` : `${names.length} units raise the shield wall`);
export const GENERAL = { name: 'General', note: 'Keep him back. Rally brings men back' } as const;

/** Why a jar of fire does not fly now, or nothing when it does. */
export const NO_FIRE: Readonly<Record<'none' | 'wait' | 'empty' | 'down', string>> = { none: 'No jars left', wait: 'The next jar is being lit', empty: 'Nobody stands under the gate', down: 'The gate is down' };

/** Why none of the units he picked can work at what he pointed at. Null when there is nothing to say and the tap means the ground. */
export function whyNot(units: readonly Pick<Unit, 'side' | 'name' | 'T' | 'tow'>[], at: SiegeTarget, engine?: Pick<EngineView, 'state' | 'unit' | 'kind'>): string | null {
  const u = units[0]; if (!u) return null;
  const horse = units.every(k => k.T.mounted);
  if (at.kind === 'gate' && units.every(k => k.tow?.kind === 'roof')) return staysWith(u.name);
  if (at.kind === 'gate') return u.side === 0 && horse ? 'Riders cannot open a gate. They wait before it until it falls' : null;
  if (at.kind === 'engine') return u.side === 0 && horse && engine && engine.unit === null && !['burned', 'done', 'lit'].includes(engine.state) ? 'Riders cannot work an engine. Send a unit on foot' : null;
  return null;
}

/** Sappers are not sent to the gate: they would leave their work by a slip. He is told how. */
export const staysWith = (who: string): string => `${who} ${plural(who) ? 'have' : 'has'} the sappers\u2019 roof. Press Leave it first`;

/** Behind the mark on the panel. */
export const helpFor = (me: Side, tap = 'tap'): string => me === 0 ? [
  `Your orders\tPick a unit, then ${tap} the gate or an engine, or use the buttons here. Each button says what would happen and how long it takes.`,
  'The gate\tAxes, or the ram, wear it down until all of it falls at once. The men above it drop stones on whoever stands under it. Archers sent at the gate make them duck. When it falls, the units at work there run in together. A unit that is alone waits for you. Keep your general behind them: men who run come back when he calls the rally.',
  'The ram\t24 men work it. Without enough men it stands. If it burns, twelve men beside it put the fire out. Nobody walks through it: men go round.',
  'Sappers\tTheir roof stops 40 m before the wall. They dig to the piece you chose and prop it up. When it is ready you light the props, and a minute later the wall falls. The enemy sees only the heap of earth, until his men hear the digging or see the smoke.',
].join('\n') : [
  `Your orders\tPick a unit, then ${tap} the gate or an engine outside. It goes out through the small door, fights, and comes home by itself. If an engine is still far off, it waits at the door until that is near.`,
  'The gate\tStones fall by themselves on whoever stands under it. Fire is yours to throw: it burns men, and a ram. When the gate is about to fall, meet them behind it with a raised shield wall.',
  'The roof\tIf it stops short of the wall they are digging, and the heap shows how far they are. A unit on foot near the right piece of wall hears them after a while, and slows them as long as it stays.',
].join('\n');
