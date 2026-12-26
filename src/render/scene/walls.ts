// A city on the battlefield (#301): its wall with the gate and the road through it, the towers, and simple houses where nobody fights.
// All of it is one mesh with one material, built once when the battle opens. What it looks like is worked out in
// wall-shape.ts; the sim alone decides who can go where (docs/sim-spec.md, "Walls and gates").
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { SIM } from '../../sim';
import type { Wall } from '../../shared/battle';
import type { BattleStateView } from '../sim-view';
import type { MeshKit } from './mesh-kit';
import { drawnGround, grassAt } from './terrain';
import { houseStones, housesOf, nearest, noStones, planWalls, roadStones, runStones, towerStones, wallStones, within, type Stones } from './wall-shape';

export interface City {
  /** Which ground it takes, so that no tree grows there. */ readonly taken: (x: number, z: number) => boolean;
  /** Draw the wall again with these holes in it (#373). Only in a battle with a siege. */ cut(holes: readonly Wall[]): void;
}
const OPEN: City = { taken: () => false, cut: () => undefined };

function meshOf(kit: MeshKit, name: string, stones: Stones): Mesh {
  const vd = new VertexData(), m = new Mesh(name, kit.scene);
  Object.assign(vd, stones);
  vd.applyToMesh(m);
  m.material = kit.vmat; m.isPickable = false; m.freezeWorldMatrix(); m.doNotSyncBoundingInfo = true;
  return m;
}

/** Draws the walls of the battle, if it has any. In a siege the wall is a mesh of its own, because pieces of it may fall. */
export function buildCity(kit: MeshKit, S: BattleStateView, H: (x: number, z: number) => number): City {
  if (!S.walls.length) return OPEN;
  const plan = planWalls(S.walls, SIM.HALF), { town, pieces } = plan, units = S.units.filter(u => u.side === 1).map(u => ({ x: u.mx, z: u.mz })), n = units.length || 1, inside = [units.reduce((s, u) => s + u.x, 0) / n, units.reduce((s, u) => s + u.z, 0) / n] as const;
  const stones = houseStones(housesOf(plan, units, SIM.HALF), H, S.siege ? towerStones(plan, H, noStones()) : wallStones(plan, H, inside));
  roadStones(plan, drawnGround(H), (x, z) => grassAt(x, z, H(x, z)), inside, stones);
  meshOf(kit, 'city', stones);
  let wall: Mesh | null = null;
  const cut = (holes: readonly Wall[]): void => { wall?.dispose(); wall = meshOf(kit, 'wall', runStones(plan, H, inside, holes)); };
  if (S.siege) cut([]);
  return { taken: (x, z) => (town !== null && within(town, x, z)) || nearest(pieces, x, z) < 9, cut: S.siege ? cut : OPEN.cut };
}
