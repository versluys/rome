// The heightmap reader keeps all 16 bits. Reference values were read with Pillow (Python).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeGreyPng } from './png16';
import { tiltForDistance, tiltFromUrl, TILT_FAR_DEG, TILT_NEAR_DEG } from './camera';

describe('16-bit heightmap PNG', () => {
  it('decodes data/hex/heightmap.png to the same samples as Pillow', async () => {
    const buf = readFileSync('data/hex/heightmap.png');
    const img = await decodeGreyPng(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    expect([img.width, img.height, img.bitDepth]).toEqual([656, 1021, 16]);
    const at = (row: number, col: number) => img.data[row * img.width + col];
    expect(at(0, 0)).toBe(1359);
    expect(at(500, 300)).toBe(2592);
    expect(at(700, 400)).toBe(2746);
    expect(at(1020, 655)).toBe(2126);
    expect(at(600, 450)).toBe(3342);
    let max = 0, maxAt = -1, sea = 0, sum = 0;
    for (let i = 0; i < img.data.length; i++) {
      const v = img.data[i]!;
      if (v > max) { max = v; maxAt = i; }
      if (v === 0) sea++;
      sum = (sum + v) % 1000003;
    }
    expect(max).toBe(5106); // 4,106 m + 1,000 offset; an 8-bit decode could not hold this
    expect([Math.floor(maxAt / img.width), maxAt % img.width]).toEqual([171, 176]);
    expect(sea).toBe(132985);
    expect(sum).toBe(549861);
  });
});

describe('map tilt', () => {
  it('reads ?tilt= within range as a fixed tilt, else null (the zoom sweep)', () => {
    expect(tiltFromUrl('?view=map')).toBeNull();
    expect(tiltFromUrl('?view=map&tilt=45')).toBe(45);
    expect(tiltFromUrl('?tilt=95')).toBe(80);
    expect(tiltFromUrl('?tilt=abc')).toBeNull();
    expect(tiltFromUrl('?tilt=')).toBeNull();
  });

  it('sweeps from 55 zoomed out to 65 at the near distance, weighted toward 55', () => {
    const far = 3000, near = 130;
    expect(tiltForDistance(far, far, near)).toBe(TILT_FAR_DEG);
    expect(tiltForDistance(far * 2, far, near)).toBe(TILT_FAR_DEG);
    expect(tiltForDistance(near, far, near)).toBeCloseTo(TILT_NEAR_DEG, 9);
    expect(tiltForDistance(near / 3, far, near)).toBeCloseTo(TILT_NEAR_DEG, 9);
    const mid = Math.sqrt(far * near); // halfway in log distance
    expect(tiltForDistance(mid, far, near)).toBeLessThan(57);
    expect(tiltForDistance(mid, far, near)).toBeGreaterThan(TILT_FAR_DEG);
    // Never goes backwards as the camera moves in.
    let last = 0;
    for (let d = far; d >= near; d *= 0.95) { const t = tiltForDistance(d, far, near); expect(t).toBeGreaterThanOrEqual(last); last = t; }
  });
});
