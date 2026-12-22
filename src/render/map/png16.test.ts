// The heightmap reader keeps all 16 bits. Checked against heightmap.json, which the pipeline writes
// from the same array (numpy), so the test holds at any heightmap resolution.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { HeightmapMeta } from '../../shared/hexmap';
import { decodeGreyPng } from './png16';
import { tiltForDistance, tiltFromUrl, TILT_FAR_DEG, TILT_NEAR_DEG } from './camera';

describe('16-bit heightmap PNG', () => {
  it('decodes data/hex/heightmap.png to the size and heights in heightmap.json', async () => {
    const meta = JSON.parse(readFileSync('data/hex/heightmap.json', 'utf8')) as HeightmapMeta;
    const buf = readFileSync('data/hex/heightmap.png');
    const img = await decodeGreyPng(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    expect([img.width, img.height, img.bitDepth]).toEqual([meta.width, meta.height, 16]);
    let max = 0, maxAt = -1, min = 65535, sea = 0;
    for (let i = 0; i < img.data.length; i++) {
      const v = img.data[i]!;
      if (v > max) { max = v; maxAt = i; }
      if (v === 0) sea++; else if (v < min) min = v;
    }
    expect(max).toBe(meta.elevMaxM + meta.offsetM); // over 5,000: an 8-bit decode could not hold this
    expect(min).toBe(meta.elevMinM + meta.offsetM); // Death Valley, below sea level
    expect(max).toBeGreaterThan(5000);
    expect(sea / img.data.length).toBeGreaterThan(0.15);
    expect(sea / img.data.length).toBeLessThan(0.25);
    // The highest averaged pixel is on Mount Rainier (its top is broader than Mount Whitney's).
    const x = meta.boundsM[0] + ((maxAt % img.width) + 0.5) * meta.cellM, y = meta.boundsM[3] - (Math.floor(maxAt / img.width) + 0.5) * meta.cellM;
    expect(Math.hypot(x + 287234, y - 769824)).toBeLessThan(3000);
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
