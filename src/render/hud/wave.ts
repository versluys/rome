// The words of the Next wave button (#319): it changes the men who fight at a gate, out of his whole army,
// whoever is selected. Who goes is the sim's rule (SIM.nextWave); the button shows only while it names somebody.
import type { SimApi, Side, Unit } from '../../shared/battle';

export interface Wave { readonly out: readonly Unit[]; readonly in: readonly Unit[] }

/** What a press would do now, or null: nobody fights at a gate, no fresh unit is near, or the AI has his army. */
export function waveOf(sim: Pick<SimApi, 'nextWave' | 'S'>, me: Side): Wave | null {
  const S = sim.S;
  if (!sim.nextWave || !S.started || S.over || S.aiSides[me]) return null;
  const w = sim.nextWave(S.units.filter(u => u.side === me));
  return w && (w.out.length || w.in.length) ? w : null;
}

const names = (us: readonly Unit[]): string => us.map(u => u.name).join(', ');
/** On the button: "2 out, 3 in". */
export const waveCount = (w: Wave): string => `${w.out.length} out, ${w.in.length} in`;
/** Added to the tooltip: who they are. */
export const waveNames = (w: Wave): string => `${w.out.length ? `\nOut\t${names(w.out)}` : ''}${w.in.length ? `\nIn\t${names(w.in)}` : ''}`;
/** Said when it is given. One or two on a side are named, more are counted. */
export function waveSaid(w: Wave): string {
  const side = (us: readonly Unit[], way: string): string[] => (us.length ? [`${us.length > 2 ? `${us.length} units` : us.map(u => u.name).join(' and ')} ${way}`] : []);
  return `Next wave: ${[...side(w.out, 'out'), ...side(w.in, 'in')].join(', ')}`;
}
