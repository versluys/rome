// Gate: the deterministic math stays accurate enough that battles match their design.
import { expect, it } from 'vitest';
import * as D from '../../src/sim/dmath';

it('matches built-in math to 1e-12 across battle-sized inputs', () => {
  let worst = 0;
  const err = (a: number, b: number) => Math.abs(a - b) / Math.max(1, Math.abs(b));
  for (let i = 0; i < 20000; i++) {
    const x = (i / 20000 - 0.5) * 40, y = (((i * 7919) % 20000) / 20000 - 0.5) * 40;
    worst = Math.max(worst, err(D.sin(x), Math.sin(x)), err(D.cos(x), Math.cos(x)),
      err(D.atan2(y, x), Math.atan2(y, x)), err(D.exp(x / 2), Math.exp(x / 2)),
      err(D.log(Math.abs(x) + 1e-6), Math.log(Math.abs(x) + 1e-6)));
  }
  expect(worst).toBeLessThan(1e-12);
});
