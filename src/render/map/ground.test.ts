import { describe, expect, it } from 'vitest';
import { CODE, COVER, type Cover, type GroundPixels } from './ground';
import { FILL, plant, SPACING_KM } from './layers/trees';

const px = (code: Cover): GroundPixels => ({ w: 512, h: 512, shade: new Uint8Array(512 * 512).fill(128), cover: new Uint8Array(512 * 512).fill(CODE[code]) });
const open = () => false;

describe('trees', () => {
  it('stand only in forest, pine or oak by the cover', () => {
    for (const c of COVER) {
      const t = plant(px(c), -640, 1112, 0.125, open);
      if (c === 'pine' || c === 'oak' || c === 'mixed') expect(t.length).toBeGreaterThan(200); else expect(t).toHaveLength(0);
      if (c === 'pine') expect(t.every(q => !q.oak)).toBe(true);
      if (c === 'oak') expect(t.every(q => q.oak)).toBe(true);
      if (c === 'mixed') { const f = t.filter(q => q.oak).length / t.length; expect(f).toBeGreaterThan(0.35); expect(f).toBeLessThan(0.65); }
    }
  });
  it('are thinned out, stay in their tile and keep roads clear', () => {
    const n = Math.round(64 / SPACING_KM) ** 2, t = plant(px('pine'), 0, 0, 0.125, x => x < 32);
    expect(t.length / (n / 2)).toBeLessThan(FILL * 1.4);
    expect(t.every(q => q.x >= 32 && q.x <= 64 && q.z <= 0 && q.z >= -64)).toBe(true);
    expect(plant(px('pine'), 0, 0, 0.125, x => x < 32)).toEqual(t); // the same every visit
  });
});
