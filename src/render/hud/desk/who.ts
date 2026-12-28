// What the panel of a large screen says of the units he has selected (#63): names, numbers and states. No sentence that
// explains: those are in tooltips (#300).
import type { UnitView } from '../../sim-view';

type One = Pick<UnitView, 'name' | 'T' | 'n' | 'start' | 'state' | 'mlabel' | 'morale' | 'engaged' | 'moving' | 'runToggle' | 'files' | 'curFiles' | 'kills' | 'inspired'>;
export interface Who {
  readonly title: string; readonly kind: string; readonly men: number; readonly start: number;
  /** 0 to 1. */ readonly spirit: number; /** How they feel and what they do. */ readonly state: string; readonly facts: string;
  /** Something is wrong. */ readonly bad: boolean;
}

/** What it is busy with. */
export const doing = (u: One): string => (u.state === 'routing' ? 'Running away' : u.engaged ? 'Fighting' : u.moving ? (u.runToggle ? 'Running' : 'Marching') : 'Standing');
/** "20 wide, 4 deep" */
export function shape(u: One): string { const wide = Math.max(1, Math.min(u.n, u.curFiles || u.files)); return `${wide} wide, ${Math.max(1, Math.ceil(u.n / wide))} deep`; }
const spirit = (u: One): number => (u.state === 'ready' ? Math.max(0.04, Math.min(1, u.morale / u.T.mor)) : 0);
const count = (n: number, one: string, many = one): string => `${n} ${n === 1 ? one : many}`;

/** What a selection of several kinds is made of. */
const KINDS = [['inf', 'foot'], ['archer', 'archers'], ['skirm', 'skirmishers'], ['cav', 'horse'], ['cap', 'general']] as const;
/** One unit by its name, several by their number and their kinds. `mood`: how one feels, in the words of its card. */
export function whoOf(us: readonly One[], mood: (u: never) => string): Who | null {
  const u = us[0]; if (!u) return null;
  if (us.length === 1) return {
    title: u.name, kind: u.T.label === u.name ? '' : u.T.label, men: u.n, start: u.start, spirit: spirit(u), bad: u.state !== 'ready' || u.mlabel === 'Wavering',
    state: u.state === 'ready' ? `${mood(u as never)}. ${doing(u)}` : doing(u), facts: [shape(u), u.kills ? count(u.kills, 'kill', 'kills') : '', u.inspired ? 'Near the general' : ''].filter(Boolean).join('. '),
  };
  const men = us.reduce((s, x) => s + x.n, 0), kinds = new Set(us.map(x => x.T.label)), of = (f: (x: One) => boolean): number => us.filter(f).length;
  const run = of(x => x.state !== 'ready'), shaky = of(x => x.state === 'ready' && x.mlabel === 'Wavering'), fight = of(x => x.state === 'ready' && x.engaged), go = of(x => x.state === 'ready' && !x.engaged && x.moving), kills = us.reduce((s, x) => s + x.kills, 0);
  return {
    title: `${us.length} units`, kind: kinds.size === 1 ? us[0]!.T.label : KINDS.map(([c, name]) => [name, of(x => x.T.cls === c)] as const).filter(k => k[1]).map(k => k.join(' ')).join(', ').replace(/^./, c => c.toUpperCase()), men, start: us.reduce((s, x) => s + x.start, 0),
    spirit: men ? us.reduce((s, x) => s + spirit(x) * x.n, 0) / men : 0, bad: run + shaky > 0,
    state: [run && count(run, 'runs', 'run'), shaky && count(shaky, 'wavers', 'waver'), fight && count(fight, 'fights', 'fight'), go && count(go, 'marches', 'march')].filter(Boolean).join(', ') || 'All stand', facts: kills ? count(kills, 'kill', 'kills') : '',
  };
}
