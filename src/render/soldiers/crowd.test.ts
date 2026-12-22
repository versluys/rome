import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { CrowdView, DESKTOP_LOD, levelFor, nextNear, TroopCrowd } from './crowd';
import { loadTroops, troopsReady } from '../style/troops/load';
import { setY } from '../scene/matrices';

describe('level of detail (#201)', () => {
  it('picks the level by distance', () => { expect(levelFor(10 * 10, 30, 85)).toBe(0); expect(levelFor(50 * 50, 30, 85)).toBe(1); expect(levelFor(200 * 200, 30, 85)).toBe(2); });
  it('pulls the near distance in while too many men stand near, and lets it back out', () => {
    let n = DESKTOP_LOD.near; for (let i = 0; i < 20; i++) n = nextNear(n, 500, DESKTOP_LOD); expect(n).toBeLessThan(10); expect(n).toBeGreaterThanOrEqual(6);
    for (let i = 0; i < 200; i++) n = nextNear(n, 0, DESKTOP_LOD); expect(n).toBe(DESKTOP_LOD.near);
  });
  it('draws every living man in view exactly once and skips empty slots', async () => {
    vi.stubGlobal('fetch', () => { throw new Error('offline'); });
    expect(await loadTroops()).toBe(false); expect(troopsReady()).toBe(false); // the battle then keeps the box figures
    const f = readFileSync('assets/troops/troops.bin');
    vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) }));
    expect(await loadTroops()).toBe(true); vi.unstubAllGlobals();
    const scene = new Scene(new NullEngine()); const cam = new FreeCamera('c', new Vector3(0, 5, -20), scene); cam.setTarget(new Vector3(0, 0, 40)); cam.maxZ = 3000; scene.render();
    const view = new CrowdView(scene, DESKTOP_LOD), c = new TroopCrowd(view, 'heavy', 60);
    for (let i = 0; i < 60; i++) if (i % 10) setY(c.buf, i * 16, 0, 0, i < 50 ? i * 3 : -400, 0); // every tenth slot is empty, the last ten stand behind the camera
    view.begin(); c.frame();
    const drawn = scene.meshes.filter(m => m.name.startsWith('troop-heavy')).map(m => (m as unknown as { thinInstanceCount: number }).thinInstanceCount);
    expect(drawn.reduce((a, b) => a + b, 0)).toBe(45); expect(drawn.every(n => n > 0)).toBe(true);
    const big = [0, 1, 2, 3, 4, 5].map(() => { const k = new TroopCrowd(view, 'warband', 200); for (let i = 0; i < 200; i++) setY(k.buf, i * 16, i % 20, 0, 10 + i / 4, 0); return k; });
    const t = performance.now(); for (let i = 0; i < 60; i++) { view.begin(); for (const k of big) k.frame(); }
    console.log(`1,200 men sorted into levels in ${((performance.now() - t) / 60).toFixed(2)} ms a frame`);
  });
});
