import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { setY } from '../scene/matrices';
import { diskFetch } from '../style/troops/baked';
import { loadTroops, troopMesh } from '../style/troops/load';
import { FIGURES, troop } from '../style/troops/roster';
import { CrowdView, DESKTOP_LOD, grown, TroopCrowd } from './crowd';
import { FAR_TRIS, farMesh } from './far';

describe('men far off in a big battle (#369)', () => {
  afterAll(() => { vi.unstubAllGlobals(); });
  it('makes a figure of few triangles that is as tall as the real one, for every figure', async () => {
    vi.stubGlobal('fetch', diskFetch().fetch); expect(await loadTroops()).toBe(true);
    const scene = new Scene(new NullEngine());
    for (const id of FIGURES) {
      const f = farMesh(scene, id), full = troopMesh(scene, id, 2), top = (m: typeof f): number => { const p = m.getVerticesData('position')!; let y = 0; for (let i = 1; i < p.length; i += 3) y = Math.max(y, p[i]!); return y; };
      const n = f.getIndices()!.length / 3; expect(n, id).toBeLessThanOrEqual(FAR_TRIS[troop(id).horse ? 1 : 0]); expect(n, id).toBeGreaterThan(40);
      expect(top(f) / top(full), id).toBeGreaterThan(0.75); expect(top(f) / top(full), id).toBeLessThanOrEqual(1);
      f.dispose(); full.dispose();
    }
  });
  it('is only drawn in a big battle, and only beyond the far distance', () => {
    const scene = new Scene(new NullEngine()), cam = new FreeCamera('c', new Vector3(0, 5, 0), scene); cam.setTarget(new Vector3(0, 0, 100)); cam.maxZ = 3000; scene.render();
    for (const big of [false, true]) {
      const view = new CrowdView(scene, DESKTOP_LOD); view.farther = big; const c = new TroopCrowd(view, 'heavy', 2);
      setY(c.buf, 0, 0, 0, DESKTOP_LOD.far - 20, 0); setY(c.buf, 16, 0, 0, DESKTOP_LOD.far + 20, 0); view.begin(); c.frame();
      const n = (k: number): number => (scene.getMeshByName(`troop-heavy-${k}`) as unknown as { thinInstanceCount: number } | null)?.thinInstanceCount ?? 0;
      expect([n(2), n(3)]).toEqual(big ? [1, 1] : [2, 0]); c.dispose();
    }
  });
  it('draws a man true to size until he is far off, and never twice as large', () => { expect(grown(200 ** 2)).toBe(1); expect(grown(450 ** 2)).toBeGreaterThan(1.2); expect(grown(5000 ** 2)).toBeLessThan(2); });
});
