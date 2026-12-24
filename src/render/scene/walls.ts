// A city on the battlefield (#301): its wall with the gate and the road through it, the towers, and simple houses where nobody fights.
// All of it is one mesh with one material, built once when the battle opens. What it looks like is worked out in
// wall-shape.ts; the sim alone decides who can go where (docs/sim-spec.md, "Walls and gates").
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { SIM } from '../../sim';
import type { BattleStateView } from '../sim-view';
import type { MeshKit } from './mesh-kit';
import { drawnGround, grassAt } from './terrain';
import { houseStones, housesOf, nearest, planWalls, roadStones, wallStones, within } from './wall-shape';

/** Draws the walls of the battle, if it has any. Says which ground they take, so that no tree grows there. */
export function buildCity(kit: MeshKit, S: BattleStateView, H: (x: number, z: number) => number): (x: number, z: number) => boolean {
  if (!S.walls.length) return () => false;
  const plan = planWalls(S.walls, SIM.HALF), { town, pieces } = plan, units = S.units.filter(u => u.side === 1).map(u => ({ x: u.mx, z: u.mz })), n = units.length || 1, inside = [units.reduce((s, u) => s + u.x, 0) / n, units.reduce((s, u) => s + u.z, 0) / n] as const;
  const stones = houseStones(housesOf(plan, units, SIM.HALF), H, wallStones(plan, H, inside));
  roadStones(plan, drawnGround(H), (x, z) => grassAt(x, z, H(x, z)), inside, stones);
  const vd = new VertexData(), m = new Mesh('city', kit.scene);
  Object.assign(vd, stones);
  vd.applyToMesh(m);
  m.material = kit.vmat; m.isPickable = false; m.freezeWorldMatrix(); m.doNotSyncBoundingInfo = true;
  return (x, z) => (town !== null && within(town, x, z)) || nearest(pieces, x, z) < 9;
}
