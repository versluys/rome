import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import type { Scene } from "@babylonjs/core/scene";
import type { BattleView } from "../shared/battle";

interface Palette {
  tunic: Color3;
  shield: Color3;
}

// Placeholder palettes until the Art agent defines faction colors.
const PALETTES: [Palette, Palette] = [
  { tunic: new Color3(0.55, 0.12, 0.1), shield: new Color3(0.75, 0.6, 0.25) },
  { tunic: new Color3(0.15, 0.25, 0.45), shield: new Color3(0.85, 0.82, 0.7) },
];

/**
 * Draws every soldier of a side with one draw call using thin instances.
 * Reads sim state, interpolating between the last two ticks for smooth motion at any frame rate.
 */
export class SoldierRenderer {
  private readonly meshes: Mesh[] = [];
  private readonly matrices: Float32Array[] = [];
  /** For each side, the sim soldier index of each instance. */
  private readonly indices: Uint32Array[] = [];
  private readonly prevX: Float32Array;
  private readonly prevZ: Float32Array;

  constructor(scene: Scene, view: BattleView) {
    const s = view.soldiers;
    this.prevX = new Float32Array(s.x);
    this.prevZ = new Float32Array(s.z);

    for (const side of [0, 1] as const) {
      const ids: number[] = [];
      for (let i = 0; i < s.count; i++) if (s.side[i] === side) ids.push(i);
      this.indices.push(Uint32Array.from(ids));

      const mesh = buildSoldierMesh(scene, `soldiers${side}`, PALETTES[side]);
      const matrices = new Float32Array(ids.length * 16);
      mesh.thinInstanceSetBuffer("matrix", matrices, 16, false);
      mesh.alwaysSelectAsActiveMesh = true; // skip per-frame bounds work for the whole army
      mesh.isPickable = false;
      this.meshes.push(mesh);
      this.matrices.push(matrices);
    }
    this.update(view, 1, 0);
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.material?.dispose();
      mesh.dispose();
    }
  }

  /** Call right before each sim step so interpolation has the previous positions. */
  capturePrevious(view: BattleView): void {
    this.prevX.set(view.soldiers.x);
    this.prevZ.set(view.soldiers.z);
  }

  /** alpha: 0 = previous tick, 1 = current tick. time: seconds, for the marching bob. */
  update(view: BattleView, alpha: number, time: number): void {
    const s = view.soldiers;
    for (let side = 0; side < 2; side++) {
      const m = this.matrices[side]!;
      const ids = this.indices[side]!;
      for (let k = 0; k < ids.length; k++) {
        const i = ids[k]!;
        const px = this.prevX[i]!;
        const pz = this.prevZ[i]!;
        const cx = s.x[i]!;
        const cz = s.z[i]!;
        const x = px + (cx - px) * alpha;
        const z = pz + (cz - pz) * alpha;
        const moving = Math.abs(cx - px) + Math.abs(cz - pz) > 0.001;
        const y = moving ? Math.abs(Math.sin(time * 7 + i * 0.37)) * 0.07 : 0;
        // Rotation about Y that maps local +Z (soldier forward) onto the sim facing vector.
        const sn = s.fx[i]!;
        const cs = s.fz[i]!;
        const o = k * 16;
        m[o] = cs; m[o + 1] = 0; m[o + 2] = -sn; m[o + 3] = 0;
        m[o + 4] = 0; m[o + 5] = 1; m[o + 6] = 0; m[o + 7] = 0;
        m[o + 8] = sn; m[o + 9] = 0; m[o + 10] = cs; m[o + 11] = 0;
        m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
      }
      this.meshes[side]!.thinInstanceBufferUpdated("matrix");
    }
  }
}

/** Blocky placeholder soldier: tunic, helmeted head, shield, spear. One mesh, vertex colored. */
function buildSoldierMesh(scene: Scene, name: string, palette: Palette): Mesh {
  const skin = new Color3(0.78, 0.6, 0.45);
  const bronze = new Color3(0.6, 0.45, 0.2);
  const wood = new Color3(0.4, 0.28, 0.15);

  const legs = CreateBox("legs", { width: 0.34, height: 0.8, depth: 0.22 }, scene);
  legs.position.y = 0.4;
  colorize(legs, new Color3(0.35, 0.27, 0.2));

  const body = CreateBox("body", { width: 0.48, height: 0.62, depth: 0.28 }, scene);
  body.position.y = 1.1;
  colorize(body, palette.tunic);

  const head = CreateBox("head", { width: 0.22, height: 0.24, depth: 0.22 }, scene);
  head.position.y = 1.55;
  colorize(head, skin);

  const helmet = CreateBox("helmet", { width: 0.26, height: 0.12, depth: 0.26 }, scene);
  helmet.position.y = 1.7;
  colorize(helmet, bronze);

  const shield = CreateBox("shield", { width: 0.6, height: 0.95, depth: 0.06 }, scene);
  shield.position.set(-0.12, 0.95, 0.22);
  colorize(shield, palette.shield);

  const spear = CreateCylinder("spear", { height: 2.5, diameter: 0.04, tessellation: 4 }, scene);
  spear.position.set(0.3, 1.25, 0.1);
  colorize(spear, wood);

  const merged = Mesh.MergeMeshes([legs, body, head, helmet, shield, spear], true, true);
  if (!merged) throw new Error("soldier mesh merge failed");
  merged.name = name;

  const mat = new StandardMaterial(`${name}Mat`, scene);
  mat.diffuseColor = Color3.White();
  mat.specularColor = new Color3(0.05, 0.05, 0.05);
  merged.material = mat;
  merged.useVertexColors = true;
  return merged;
}

function colorize(mesh: Mesh, color: Color3): void {
  const n = mesh.getTotalVertices();
  const colors = new Float32Array(n * 4);
  const c = new Color4(color.r, color.g, color.b, 1);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b, c.a], i * 4);
  mesh.setVerticesData(VertexBuffer.ColorKind, colors);
}
