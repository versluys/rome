// Where an army's units stand when a battle opens, for any mix and number of units. The shape is the one
// of ARMIES in src/data/units.ts: skirmishers ahead, foot in line, horse on the wings, archers behind and
// the general at the back. Side 0 stands south and faces north, side 1 the other way round.
import type { Side } from '../shared/battle';
import { typeOf } from './armies';
import { FIELD_EDGE, FRONT, ROW_STEP, ROW_WIDTH, UNIT_GAP, WING_BACK, WING_UNITS } from './rules';

/** How wide a unit stands in its usual ranks. */
export const widthOf = (t: string): number => { const T = typeOf(t); return T.files * T.sp; };

export function deploy(units: readonly { readonly t: string }[], side: Side): { x: number; z: number }[] {
  const all = units.map((u, i) => ({ i, w: widthOf(u.t), cls: typeOf(u.t).cls })), of = (cls: string) => all.filter(u => u.cls === cls);
  type Row = typeof all;
  const width = (r: Row) => r.reduce((sum, u) => sum + u.w + UNIT_GAP, -UNIT_GAP);
  const rows = (us: Row): Row[] => {
    const out: Row[] = [];
    for (const u of us) { const last = out[out.length - 1]; if (last && width([...last, u]) <= ROW_WIDTH) last.push(u); else out.push([u]); }
    return out;
  };
  const horse = of('cav'), wings = horse.slice(0, 2 * WING_UNITS), ahead = rows(of('skirm')), foot = rows(of('inf'));
  const deep = [...ahead, ...foot, ...rows(of('archer')), ...rows(horse.slice(wings.length)), ...rows(of('cap'))];
  // A very deep army closes its rows up so that the last one is still on the field.
  const step = Math.min(ROW_STEP, (FIELD_EDGE - FRONT) / Math.max(1, deep.length - 1));

  const at: { x: number; back: number }[] = units.map(() => ({ x: 0, back: FRONT })), line = foot[0] ? width(foot[0]) : 0;
  deep.forEach((row, r) => {
    // The skirmishers spread to screen the whole line. Everybody else keeps the usual gap.
    const extra = ahead.includes(row) ? Math.max(0, line - width(row)) / row.length : 0;
    let x = -(width(row) + extra * (row.length - 1)) / 2;
    for (const u of row) { at[u.i] = { x: x + u.w / 2, back: FRONT + r * step }; x += u.w + UNIT_GAP + extra; }
  });
  // Horse to the right wing first, then the left, then outside those.
  const out = [line / 2, line / 2], back = FRONT + ahead.length * step + WING_BACK;
  wings.forEach((u, k) => { const w = k % 2, x = out[w]! + (line || k > 1 ? UNIT_GAP : UNIT_GAP / 2) + u.w / 2; out[w] = x + u.w / 2; at[u.i] = { x: w ? -x : x, back }; });

  const s = side === 0 ? 1 : -1;
  // `+ 0` turns a minus zero into a plain one.
  return at.map(p => ({ x: s * Math.round(p.x) + 0, z: -s * Math.round(p.back) + 0 }));
}
