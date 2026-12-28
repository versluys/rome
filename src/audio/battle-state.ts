// What the music and the officer need to know of a battle (#404, #405): who the player is, whose army he leads, how far
// apart the lines are and how many men are locked in the fight. All of it is read from where men stand and what they do,
// never from the messages in S.events. Like all of sound it only listens.
import type { BattleStateView, UnitView } from '../render/sim-view';
import type { Army, Set } from './battle-cues';

export type Side = 0 | 1;

/**
 * The side the player commands. The page tells the sim about him first of all: Begin battle gives an order `setAI` for
 * his own side before any other (src/render/input/actions.ts), and a replay repeats it. Before that his camera stands
 * behind his own army, side 0 in the south. `south`: the camera is in the south half of the field.
 */
export function sideOf(S: BattleStateView, south: boolean): Side {
  const first = S.orderLog?.find(o => o.kind === 'setAI')?.args[0];
  return first === 0 || first === 1 ? first : south ? 0 : 1;
}

/** Armies by the name their list carries: the sandbox's two, and what the campaign calls its factions. Tallas and Almadena have no music yet. */
const SET_OF: Readonly<Record<string, Set>> = { 'River Republic': 'aquilar', Aquilar: 'aquilar', 'Highland Clans': 'morivik', Morivik: 'morivik' };
/** The set of music that belongs to the army of a side, if there is one. */
export function ownSet(S: BattleStateView, side: Side): Set | undefined { return SET_OF[(S.armies as readonly { readonly name?: string }[] | undefined)?.[side]?.name ?? '']; }
/** The music of a battle: his own army's, or else the enemy's, or else Aquilar's. */
export function setOf(S: BattleStateView, me: Side): Set { return ownSet(S, me) ?? ownSet(S, me ? 0 : 1) ?? 'aquilar'; }

const ARMY_OF: Readonly<Record<string, Army>> = { ...SET_OF, Tallas: 'tallas', Almadena: 'almadena' };
/** Whose war cries the army of a side has. */
export function armyOf(S: BattleStateView, side: Side): Army | undefined { return ARMY_OF[(S.armies as readonly { readonly name?: string }[] | undefined)?.[side]?.name ?? '']; }

export interface Field {
  /** Metres between the nearest two men of the two lines, Infinity when they are further apart than FAR_OFF. */ readonly gap: number;
  /** Men in hand-to-hand fight, and their part of all who still stand, 0 to 1. */ readonly fighting: number; readonly share: number;
  /** Men of each side who still stand. */ readonly men: readonly [number, number];
}
/** Further apart than this nobody measures, metres. */
export const FAR_OFF = 200;
/** One man in so many is measured: the lines stand a metre apart, so this is right to a few metres. */
const EACH = 4;

const foot = (u: UnitView): boolean => u.T.cls === 'inf', melee = (u: UnitView): boolean => !u.T.mis;

/** The lines are the foot that fights hand to hand. A side that has none left is measured by its horse, and then by whoever stands. */
function lineOf(us: readonly UnitView[]): readonly UnitView[] { const f = us.filter(foot); if (f.length) return f; const m = us.filter(melee); return m.length ? m : us; }

export function readField(S: BattleStateView): Field {
  const men: [number, number] = [0, 0], up: [UnitView[], UnitView[]] = [[], []]; let fighting = 0;
  for (const u of S.units) {
    if (u.state !== 'ready' || u.n <= 0) continue;
    men[u.side] += u.n; up[u.side].push(u);
    if (u.engaged) for (const s of u.soldiers) if (s.alive && s.state === 'fight') fighting++;
  }
  let best = FAR_OFF * FAR_OFF;
  const [a, b] = [lineOf(up[0]), lineOf(up[1])];
  for (const u of a) for (const o of b) {
    // no man stands further from the middle of his unit than half its front and depth
    const room = reach(u) + reach(o), d = Math.hypot(u.mx - o.mx, u.mz - o.mz) - room; if (d > 0 && d * d >= best) continue;
    for (let i = 0; i < u.soldiers.length; i += EACH) {
      const s = u.soldiers[i]!; if (!s.alive) continue;
      for (let k = 0; k < o.soldiers.length; k += EACH) { const e = o.soldiers[k]!; if (e.alive) best = Math.min(best, (s.x - e.x) ** 2 + (s.z - e.z) ** 2); }
    }
  }
  const all = men[0] + men[1];
  return { gap: best < FAR_OFF * FAR_OFF ? Math.sqrt(best) : Infinity, fighting, share: all ? fighting / all : 0, men };
}
function reach(u: UnitView): number { const files = Math.max(1, u.curFiles || u.files); return (files * u.T.sp + Math.ceil(u.n / files) * u.T.rk) / 2 + 6; }
