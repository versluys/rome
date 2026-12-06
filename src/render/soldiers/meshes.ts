// Soldier meshes: the sandbox figures built from primitives, one merged mesh per unit type and side.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Side, UnitClass } from '../../shared/battle';
import { STYLES, buildSoldierMesh } from '../style';
import type { MeshKit, Rgb } from '../scene/mesh-kit';

/** Unit types with their own figure here. Other types are drawn by class (soldierMesh). */
const MESH_KEYS = ['captain', 'heavy', 'warband', 'archer', 'skirm'];
/** Figure keys: the sandbox types plus 'heavyT', heavy infantry in the testudo pose. */
export type FigureKey = 'captain' | 'heavy' | 'heavyT' | 'warband' | 'archer' | 'skirm';

interface TeamColors { readonly tunic: Rgb; readonly shield: Rgb; readonly trim: Rgb; readonly legs: Rgb }
const TEAM: readonly [TeamColors, TeamColors] = [
  { tunic: [0.16, 0.3, 0.74], shield: [0.24, 0.42, 0.88], trim: [0.88, 0.76, 0.36], legs: [0.36, 0.27, 0.18] },
  { tunic: [0.7, 0.17, 0.12], shield: [0.58, 0.4, 0.22], trim: [0.92, 0.86, 0.7], legs: [0.4, 0.3, 0.17] },
];
const SKIN: Rgb = [0.86, 0.68, 0.52], METAL: Rgb = [0.66, 0.66, 0.68], WOOD: Rgb = [0.4, 0.27, 0.15], BRONZE: Rgb = [0.78, 0.6, 0.3];

export function buildSoldier(kit: MeshKit, type: FigureKey, side: Side): Mesh {
  const { box, sph, cyl } = kit, t = TEAM[side], P: Mesh[] = [];
  P.push(box(0.17, 0.8, 0.22, -0.1, 0.4, 0, t.legs), box(0.17, 0.8, 0.22, 0.1, 0.4, 0, t.legs));
  P.push(box(0.5, 0.66, 0.3, 0, 1.12, 0, t.tunic));
  P.push(box(0.12, 0.56, 0.13, -0.31, 1.12, 0.02, t.tunic), box(0.12, 0.56, 0.13, 0.31, 1.12, 0.05, t.tunic));
  P.push(sph(0.28, 0, 1.6, 0, SKIN));
  if (type === 'heavy') {
    P.push(box(0.54, 0.4, 0.34, 0, 1.24, 0, METAL));
    P.push(cyl(0.2, 0.2, 0.32, 0, 1.73, 0, METAL), box(0.05, 0.14, 0.32, 0, 1.88, 0, t.trim));
    P.push(box(0.64, 1.0, 0.08, -0.06, 1.02, 0.3, t.shield), sph(0.14, -0.06, 1.02, 0.35, BRONZE));
    P.push(box(0.05, 0.62, 0.05, 0.36, 1.08, 0.28, METAL, 1.0));
  } else if (type === 'warband') {
    P.push(sph(0.31, 0, 1.65, -0.04, [0.32, 0.2, 0.1]));
    P.push(cyl(0.06, 0.78, 0.78, -0.08, 1.05, 0.3, t.shield, Math.PI / 2, 0, 12), sph(0.12, -0.08, 1.05, 0.34, METAL));
    P.push(cyl(2.4, 0.04, 0.05, 0.33, 1.25, 0.15, WOOD, 0.18), cyl(0.25, 0.0, 0.09, 0.33, 2.44, 0.37, METAL, 0.18));
  } else if (type === 'archer') {
    P.push(cyl(0.12, 0.22, 0.3, 0, 1.72, 0, [0.42, 0.35, 0.22]));
    P.push(box(0.15, 0.55, 0.15, 0.12, 1.22, -0.22, WOOD, 0, 0.3));
    P.push(box(0.04, 1.35, 0.05, -0.36, 1.15, 0.14, [0.3, 0.2, 0.1]));
  } else if (type === 'heavyT') {
    // testudo pose: shield held flat overhead, arms up
    P.forEach(m => m.dispose()); P.length = 0;
    P.push(box(0.17, 0.8, 0.22, -0.1, 0.4, 0, t.legs), box(0.17, 0.8, 0.22, 0.1, 0.4, 0, t.legs));
    P.push(box(0.5, 0.66, 0.3, 0, 1.12, 0, t.tunic), box(0.54, 0.4, 0.34, 0, 1.24, 0, METAL));
    P.push(box(0.12, 0.6, 0.13, -0.24, 1.6, 0.02, t.tunic), box(0.12, 0.6, 0.13, 0.24, 1.6, 0.02, t.tunic));
    P.push(sph(0.28, 0, 1.6, 0, SKIN), cyl(0.2, 0.2, 0.32, 0, 1.73, 0, METAL));
    P.push(box(0.72, 0.08, 1.02, 0, 2.0, 0.05, t.shield), sph(0.14, 0, 2.05, 0.05, BRONZE));
  } else if (type === 'captain') {
    P.forEach(m => m.dispose()); P.length = 0;
    const HC: Rgb = side ? [0.3, 0.21, 0.15] : [0.45, 0.3, 0.18], HD: Rgb = [0.18, 0.13, 0.1];
    P.push(box(0.56, 0.62, 1.7, 0, 1.22, 0, HC));
    P.push(box(0.3, 0.8, 0.36, 0, 1.68, 0.78, HC, -0.6), box(0.26, 0.3, 0.62, 0, 2.0, 1.08, HC, 0.35));
    for (const [lx, lz] of [[-0.18, 0.62], [0.18, 0.62], [-0.18, -0.62], [0.18, -0.62]] as const) P.push(box(0.13, 0.95, 0.15, lx, 0.47, lz, HD));
    P.push(box(0.08, 0.62, 0.1, 0, 1.2, -0.92, HD, 0.45), box(0.62, 0.26, 0.74, 0, 1.5, 0, t.tunic));
    P.push(box(0.14, 0.5, 0.2, -0.32, 1.48, 0.06, t.legs), box(0.14, 0.5, 0.2, 0.32, 1.48, 0.06, t.legs));
    P.push(box(0.46, 0.6, 0.28, 0, 1.95, 0, METAL), box(0.5, 0.5, 0.06, 0, 1.92, -0.17, t.tunic));
    P.push(sph(0.27, 0, 2.42, 0, SKIN), cyl(0.2, 0.2, 0.3, 0, 2.54, 0, METAL), box(0.05, 0.16, 0.3, 0, 2.7, -0.02, t.trim));
    P.push(box(0.08, 0.72, 0.56, -0.34, 1.9, 0.08, t.shield));
    P.push(cyl(3.0, 0.04, 0.05, 0.33, 2.2, 0.55, WOOD, 1.2), cyl(0.3, 0, 0.09, 0.33, 2.73, 1.95, METAL, 1.2));
  } else {
    P.push(cyl(0.05, 0.5, 0.5, -0.27, 1.05, 0.22, t.shield, Math.PI / 2, 0, 10));
    P.push(box(0.03, 1.5, 0.03, 0.3, 1.25, 0.02, WOOD, -0.35), box(0.03, 1.5, 0.03, 0.36, 1.25, -0.04, WOOD, -0.3));
  }
  const m = kit.merge(P); m.material = kit.vmat; return m;
}

/**
 * Soldier mesh for any unit type. Line cavalry ('cav') uses the Art module's sandbox cavalry: the
 * captain's horse and rider without his markings (no plume, cuirass, saddle cloth or levelled lance),
 * carrying an upright spear instead. Other unknown types fall back to the figure of their class.
 * The ?style= switch is issue #20; until then this always uses the sandbox look.
 */
export function soldierMesh(kit: MeshKit, tk: string, cls: UnitClass, side: Side): Mesh {
  if (cls === 'cav') return buildSoldierMesh(kit.scene, STYLES.sandbox, tk, side, { cls });
  if (MESH_KEYS.includes(tk)) return buildSoldier(kit, tk as FigureKey, side);
  return buildSoldier(kit, cls === 'cap' ? 'captain' : cls === 'archer' ? 'archer' : cls === 'skirm' ? 'skirm' : side === 0 ? 'heavy' : 'warband', side);
}
