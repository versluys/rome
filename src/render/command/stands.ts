// How his three armies stand before a grand battle (#369): four ways, each one tap. The Sim says where an army has room
// (`placeArmy`); this only says where he would like it.
import type { ArmyOrder } from '../../shared/battle';
import type { P } from './geometry';

export type Stand = 'side' | 'behind' | 'left' | 'right';
export const STANDS: readonly (readonly [Stand, string, string])[] = [
  ['side', 'Side by side', 'Three armies in one line.'],
  ['behind', 'One behind', 'Two armies in front and the third behind them, as your reserve.'],
  ['left', 'Strong left', 'The third army stands behind the one on the left.'],
  ['right', 'Strong right', 'The first army stands behind the one on the right.'],
];

export interface Place { readonly army: number; readonly at: P; /** His first order, when the place asks for one. */ readonly order?: ArmyOrder }
/** `home`: where the three stood when he came, from the west to the east. `back`: the way to their own rear, 1 for +z. `deep`: metres from one army to the one behind it. `up`: metres the ones in front step forward, so that there is room behind them. */
export function placesOf(kind: Stand, home: readonly P[], back: 1 | -1, deep: number, up = 0): Place[] {
  const [a, b, c] = home as [P, P, P], half = (p: P, q: P): number => (p[0] + q[0]) / 2, z = b[1] - back * up, rear = z + back * deep, on = (p: P): P => [p[0], z];
  if (kind === 'behind') return [{ army: 2, at: [b[0], rear], order: { kind: 'support', friend: 1 } }, { army: 0, at: [half(a, b), z] }, { army: 1, at: [half(b, c), z] }];
  if (kind === 'left') return [{ army: 2, at: [a[0], rear], order: { kind: 'support', friend: 0 } }, { army: 0, at: on(a) }, { army: 1, at: on(b) }];
  if (kind === 'right') return [{ army: 0, at: [c[0], rear], order: { kind: 'support', friend: 2 } }, { army: 1, at: on(b) }, { army: 2, at: on(c) }];
  return [{ army: 0, at: a }, { army: 1, at: b }, { army: 2, at: c }];
}
