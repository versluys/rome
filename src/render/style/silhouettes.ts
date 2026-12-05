// Soldier silhouettes as data. Owned by the Art agent.
// Each silhouette is a list of primitives (see Part in types.ts) facing +z, feet at y = 0.
// build.ts turns them into one merged Babylon mesh per unit type and faction.
//
// Design rule for the "heroic" set: at the default camera a man is 6 to 8 pixels tall, so each
// type gets one big tell that survives at that size, and a second one for close range.
//   Heavy infantry: tall rectangular shield in the faction color with a light river band; white crest.
//   Warband:        big round bone shield, long spear, wild hair. A forest of spear points.
//   Archers:        no shield, pale cap or hood (a row of light dots), bow taller than the man.
//   Skirmishers:    bare arms and legs, small pale buckler, javelin bundle, loose spacing.
//   Line cavalry:   bay horse that stays visible, short saddle cloth and breast band, rider in the
//                   faction color, round shield on the left, spear held upright with a small pennon.
//                   A row of brown horses under a picket of vertical spears and little flags.
//   Captain's guard: the whole horse draped in the faction color, armoured rider with a cloak,
//                   a tall plume (white for the River, oxblood for the Clans) and a levelled lance.
//                   Reads as a solid block of color where line cavalry reads as dark horses.
// v1 roster additions (issue #33), keyed by the roster keys, one silhouette for every style:
//   River Marines (rr_marine): bright blue tunic, bronze pot helmet, no spear, smaller blue round shield
//                   with a white band, white waist sash. A blue block dotted with warm bronze heads and a
//                   flat top, where the line shows grey helmets, white crests and spear points.
//   Torcbearers (hc_torc): grey mail, gold neck ring, horned bronze helmet, raised long sword, tall dark
//                   oxblood shield with a saffron spine. A dark red block among the bright Warbands.
//   Citizen Horse (rr_horse): bay horse under a white saddle cloth, blue rider and cloak, bronze helmet,
//                   big white shield, spear sloped forward. Pale flanks and diagonal spears.
//   Clan Riders (hc_riders): small dun pony with a dark mane, bare-armed rider with wild hair, saffron
//                   cloak flying back, round bone shield, short upright spear. A pale low unit, where the
//                   chief's guard is a solid saffron block with levelled lances.
import type { Part, Pose, Side } from './types';

const PI2 = Math.PI / 2;
type V3 = readonly [number, number, number];
const B = (s: V3, p: V3, c: Part['c'], o = false, r?: V3): Part => (r ? { k: 'box', s, p, c, o, r } : { k: 'box', s, p, c, o });
const S = (d: number, p: V3, c: Part['c'], o = false): Part => ({ k: 'sph', d, p, c, o });
const C = (h: number, dt: number, db: number, p: V3, c: Part['c'], r?: V3, t = 8, o = false): Part => (r ? { k: 'cyl', h, dt, db, p, c, r, t, o } : { k: 'cyl', h, dt, db, p, c, t, o });

// ---------------------------------------------------------------- heroic set
function infantryBody(legRole: Part['c'], armRole: Part['c']): Part[] {
  return [
    B([0.18, 0.8, 0.22], [-0.11, 0.4, 0], legRole), B([0.18, 0.8, 0.22], [0.11, 0.4, 0], legRole),
    B([0.52, 0.68, 0.32], [0, 1.13, 0], 'primary', true),
    B([0.54, 0.08, 0.34], [0, 0.83, 0], 'leather'),
    B([0.13, 0.56, 0.14], [-0.33, 1.12, 0.02], armRole), B([0.13, 0.56, 0.14], [0.33, 1.12, 0.05], armRole),
    S(0.3, [0, 1.62, 0], 'skin', true),
  ];
}

function heavy(pose: Pose): Part[] {
  if (pose === 'testudo') {
    return [
      B([0.18, 0.8, 0.22], [-0.11, 0.4, 0], 'legs'), B([0.18, 0.8, 0.22], [0.11, 0.4, 0], 'legs'),
      B([0.52, 0.68, 0.32], [0, 1.13, 0], 'primary', true), B([0.56, 0.34, 0.36], [0, 1.28, 0], 'metal'),
      B([0.13, 0.6, 0.14], [-0.25, 1.62, 0.02], 'primary'), B([0.13, 0.6, 0.14], [0.25, 1.62, 0.02], 'primary'),
      S(0.3, [0, 1.62, 0], 'skin'), C(0.22, 0.24, 0.34, [0, 1.75, 0], 'metal'),
      B([0.78, 0.08, 1.1], [0, 2.04, 0.05], 'primary', true),
      B([0.79, 0.09, 0.16], [0, 2.05, 0.05], 'secondary'), C(0.06, 0.16, 0.16, [0, 2.1, 0.05], 'bronze', undefined, 6),
    ];
  }
  return [
    ...infantryBody('legs', 'primary'),
    B([0.56, 0.34, 0.36], [0, 1.28, 0], 'metal'),
    B([0.5, 0.78, 0.05], [0, 1.08, -0.2], 'primaryDark', true),
    C(0.22, 0.24, 0.34, [0, 1.75, 0], 'metal'),
    B([0.07, 0.24, 0.44], [0, 1.96, -0.02], 'secondary', true),
    B([0.7, 1.08, 0.08], [-0.06, 1.04, 0.33], 'primary', true),
    B([0.71, 0.15, 0.09], [-0.06, 1.04, 0.335], 'secondary'),
    C(0.06, 0.16, 0.16, [-0.06, 1.04, 0.39], 'bronze', [PI2, 0, 0], 6),
    C(1.7, 0.035, 0.035, [0.36, 1.35, 0.25], 'wood', [0.12, 0, 0], 5),
    C(0.32, 0.0, 0.05, [0.36, 2.31, 0.37], 'metal', [0.12, 0, 0], 4),
  ];
}

function warband(pose: Pose): Part[] {
  // Shield-wall pose: shield raised and spear levelled. Same parts, moved.
  const wall = pose === 'testudo';
  const sy = wall ? 1.28 : 1.06;
  return [
    ...infantryBody('legs', 'skin'),
    B([0.55, 0.3, 0.36], [0, 1.34, -0.01], 'primaryDark'),
    S(0.34, [0, 1.67, -0.05], 'hair', true), B([0.13, 0.16, 0.13], [0, 1.88, -0.08], 'hair'),
    C(0.04, 0.98, 0.98, [-0.08, sy, 0.31], 'secondary', [PI2, 0, 0], 10, true),
    C(0.07, 0.86, 0.86, [-0.08, sy, 0.345], 'primary', [PI2, 0, 0], 10),
    C(0.075, 0.38, 0.38, [-0.08, sy, 0.36], 'accent', [PI2, 0, 0], 8),
    C(0.08, 0.14, 0.14, [-0.08, sy, 0.41], 'metal', [PI2, 0, 0], 6),
    wall ? C(2.7, 0.04, 0.05, [0.34, 1.45, 0.6], 'wood', [1.25, 0, 0], 5) : C(2.7, 0.04, 0.05, [0.34, 1.35, 0.15], 'wood', [0.14, 0, 0], 5),
    wall ? C(0.3, 0, 0.1, [0.34, 1.86, 1.94], 'metal', [1.25, 0, 0], 4) : C(0.3, 0, 0.1, [0.34, 2.7, 0.34], 'metal', [0.14, 0, 0], 4),
  ];
}

function archer(side: Side): Part[] {
  const head: Part[] = side === 0
    ? [C(0.14, 0.26, 0.36, [0, 1.76, 0], 'secondary', undefined, 8, true)]          // River: pale felt cap
    : [S(0.37, [0, 1.66, -0.03], 'secondary', true), C(0.2, 0.0, 0.16, [0, 1.86, -0.1], 'secondary', [-0.5, 0, 0], 6)]; // Clans: bone hood with a point
  return [
    ...infantryBody('legs', 'primary'),
    ...head,
    B([0.16, 0.58, 0.16], [0.13, 1.25, -0.23], 'leather', false, [0, 0, 0.3]),
    B([0.18, 0.1, 0.18], [0.21, 1.56, -0.23], 'secondary', false, [0, 0, 0.3]),
    // bow: grip and two limbs, taller than the man
    B([0.05, 0.5, 0.06], [-0.4, 1.2, 0.22], 'wood'),
    B([0.05, 0.62, 0.06], [-0.4, 1.72, 0.14], 'wood', false, [-0.35, 0, 0]),
    B([0.05, 0.62, 0.06], [-0.4, 0.68, 0.14], 'wood', false, [0.35, 0, 0]),
    B([0.015, 1.72, 0.015], [-0.4, 1.2, 0.04], 'secondary'),
  ];
}

function skirm(): Part[] {
  return [
    ...infantryBody('skin', 'skin'),
    S(0.32, [0, 1.66, -0.03], 'hair'),
    B([0.34, 0.06, 0.34], [0, 1.68, 0], 'primary'),                                    // headband
    C(0.05, 0.5, 0.5, [-0.3, 1.05, 0.24], 'secondary', [PI2, 0, 0], 10, true),
    C(0.06, 0.14, 0.14, [-0.3, 1.05, 0.28], 'accent', [PI2, 0, 0], 6),
    C(1.6, 0.03, 0.03, [0.3, 1.3, -0.02], 'wood', [-0.3, 0, 0], 4),
    C(1.6, 0.03, 0.03, [0.36, 1.3, -0.06], 'wood', [-0.26, 0, 0.06], 4),
    C(1.6, 0.03, 0.03, [0.25, 1.3, -0.08], 'wood', [-0.34, 0, -0.05], 4),
  ];
}

/** Horse facing +z, feet at y = 0. Body top at about y = 1.55. */
function horse(): Part[] {
  const P: Part[] = [
    B([0.6, 0.66, 2.0], [0, 1.22, 0], 'horse', true),
    B([0.32, 0.85, 0.38], [0, 1.72, 0.92], 'horse', true, [-0.6, 0, 0]),
    B([0.27, 0.32, 0.66], [0, 2.05, 1.22], 'horse', true, [0.35, 0, 0]),
    B([0.08, 0.6, 0.2], [0, 1.88, 0.76], 'horseDark', false, [-0.6, 0, 0]),
    B([0.1, 0.66, 0.12], [0, 1.22, -1.06], 'horseDark', false, [0.45, 0, 0]),
  ];
  for (const [lx, lz] of [[-0.19, 0.72], [0.19, 0.72], [-0.19, -0.72], [0.19, -0.72]] as const) P.push(B([0.14, 0.95, 0.16], [lx, 0.47, lz], 'horseDark'));
  return P;
}

function captain(side: Side): Part[] {
  return [
    ...horse(),
    // full drape in the faction color, with a light hem: the general's mark at any distance
    B([0.78, 0.8, 1.8], [0, 1.1, -0.05], 'primary', true),
    B([0.8, 0.1, 1.82], [0, 0.73, -0.05], 'secondary'),
    B([0.15, 0.52, 0.22], [-0.36, 1.5, 0.06], 'legs'), B([0.15, 0.52, 0.22], [0.36, 1.5, 0.06], 'legs'),
    B([0.48, 0.62, 0.3], [0, 1.98, 0], 'metal', true),
    B([0.54, 0.7, 0.06], [0, 1.94, -0.18], 'primaryDark', true),
    S(0.28, [0, 2.45, 0], 'skin', true), C(0.22, 0.22, 0.32, [0, 2.58, 0], 'metal'),
    // tall plume: white horsehair for the River, oxblood for the Clans
    B([0.09, 0.62, 0.34], [0, 2.95, -0.1], side === 0 ? 'secondary' : 'accent', true, [-0.35, 0, 0]),
    B([0.08, 0.74, 0.58], [-0.36, 1.92, 0.08], 'primary', true),
    C(3.2, 0.04, 0.05, [0.34, 2.2, 0.55], 'wood', [1.2, 0, 0], 5),
    C(0.32, 0, 0.1, [0.34, 2.79, 2.13], 'metal', [1.2, 0, 0], 4),
  ];
}

function cavalry(side: Side): Part[] {
  const river = side === 0;
  return [
    ...horse(),
    // saddle cloth over the middle only, so the dark horse shows front and back,
    // and a breast band so the faction color shows when they ride at you
    B([0.74, 0.46, 1.04], [0, 1.36, -0.05], 'primary', true),
    B([0.76, 0.07, 1.06], [0, 1.12, -0.05], 'secondary'),
    B([0.66, 0.24, 0.12], [0, 1.42, 1.02], 'primary'),
    B([0.15, 0.52, 0.22], [-0.36, 1.5, 0.06], 'legs'), B([0.15, 0.52, 0.22], [0.36, 1.5, 0.06], 'legs'),
    B([0.46, 0.6, 0.28], [0, 1.98, 0], 'primary', true),
    B([0.48, 0.07, 0.3], [0, 1.72, 0], 'leather'),
    B([0.12, 0.5, 0.13], [0.3, 2.02, 0.08], river ? 'primary' : 'skin'),
    S(0.28, [0, 2.45, 0], 'skin', true),
    ...(river
      ? [C(0.2, 0.22, 0.3, [0, 2.57, 0], 'metal')]                                         // plain helmet, no crest
      : [S(0.32, [0, 2.5, -0.04], 'hair', true), B([0.12, 0.14, 0.12], [0, 2.7, -0.08], 'hair')]),
    // round shield on the left arm, faction field on a light rim
    C(0.04, 0.8, 0.8, [-0.37, 1.95, 0], 'secondary', [0, 0, PI2], 10, true),
    C(0.06, 0.68, 0.68, [-0.4, 1.95, 0], 'primary', [0, 0, PI2], 10),
    C(0.07, 0.14, 0.14, [-0.43, 1.95, 0], river ? 'bronze' : 'metal', [0, 0, PI2], 6),
    // spear held upright: the picket of points that marks line cavalry
    C(2.8, 0.04, 0.05, [0.36, 2.4, 0.3], 'wood', [0.15, 0, 0], 5),
    C(0.28, 0, 0.09, [0.36, 3.93, 0.53], 'metal', [0.15, 0, 0], 4),
    // small pennon in the faction color under the point: a row of them marks a cavalry unit
    B([0.03, 0.3, 0.46], [0.36, 3.5, 0.24], 'primary', true, [0.15, 0, 0]),
  ];
}

// ---------------------------------------------------------------- v1 roster additions (issue #33)
// Keyed by the unit keys in docs/units/roster.md. Labels there are placeholders until the rebrand (#23);
// the keys and the looks are meant to survive it.

/** River Marines (`rr_marine`): light boarding infantry. No spear, so the unit has a low flat top. */
function marine(): Part[] {
  return [
    ...infantryBody('legs', 'skin'),
    // white sash at the waist of the bright blue tunic. Kept low: from the camera's height a dense block
    // shows mostly heads and shoulders, and those must stay blue.
    B([0.56, 0.12, 0.36], [0, 0.95, 0], 'secondary'),
    // bronze pot helmet with a neck guard, no crest
    C(0.2, 0.22, 0.34, [0, 1.74, 0], 'bronze', undefined, 8, true),
    B([0.3, 0.07, 0.14], [0, 1.66, -0.15], 'bronze'),
    // round shield, smaller than the line's, held at the side: white rim, blue field, white river band
    C(0.05, 0.72, 0.72, [-0.31, 1.1, 0.25], 'secondary', [PI2, 0, 0], 10, true),
    C(0.06, 0.6, 0.6, [-0.31, 1.1, 0.265], 'primary', [PI2, 0, 0], 10),
    B([0.58, 0.1, 0.07], [-0.31, 1.1, 0.27], 'secondary'),
    C(0.07, 0.14, 0.14, [-0.31, 1.1, 0.3], 'bronze', [PI2, 0, 0], 6),
    // short sword held up and forward, ready to board
    B([0.07, 0.56, 0.025], [0.36, 1.52, 0.2], 'metal', false, [0.35, 0, 0]),
    B([0.2, 0.05, 0.07], [0.36, 1.25, 0.1], 'bronze'),
  ];
}

/** Torcbearers (`hc_torc`): the chief's kin in mail. Dark tall shields and raised long swords. */
function torc(): Part[] {
  return [
    ...infantryBody('legs', 'skin'),
    // iron mail shirt to the hips, with short sleeves
    B([0.57, 0.64, 0.37], [0, 1.15, 0], 'metal', true),
    B([0.16, 0.24, 0.17], [-0.33, 1.3, 0.02], 'metal'), B([0.16, 0.24, 0.17], [0.33, 1.3, 0.05], 'metal'),
    // saffron cloak behind, so the unit keeps its faction color from the back
    B([0.6, 0.74, 0.06], [0, 1.1, -0.21], 'primary', true),
    // the gold neck ring that names them
    C(0.08, 0.4, 0.4, [0, 1.47, 0], 'primary', undefined, 10),
    // bronze helmet with a tall knob and two short bone horns
    C(0.22, 0.2, 0.34, [0, 1.76, 0], 'bronze', undefined, 8, true),
    C(0.18, 0.04, 0.09, [0, 1.95, 0], 'bronze', undefined, 5),
    C(0.3, 0, 0.09, [-0.21, 1.93, 0], 'secondary', [0, 0, 0.65], 4), C(0.3, 0, 0.09, [0.21, 1.93, 0], 'secondary', [0, 0, -0.65], 4),
    // tall narrow shield: dark oxblood field with a saffron spine, bronze boss. A dark block among the
    // bright Warband shields; a vertical stripe where the River's line infantry has a horizontal band.
    B([0.52, 1.22, 0.07], [-0.08, 1.06, 0.32], 'accent', true),
    B([0.11, 1.22, 0.08], [-0.08, 1.06, 0.33], 'primary'),
    C(0.08, 0.2, 0.2, [-0.08, 1.06, 0.37], 'bronze', [PI2, 0, 0], 6),
    // long slashing sword raised at the shoulder: a row of short steel blades, not a forest of spears
    B([0.08, 1.0, 0.03], [0.37, 1.8, 0.17], 'metal', false, [0.18, 0, 0]),
    B([0.24, 0.05, 0.08], [0.37, 1.28, 0.08], 'bronze'),
  ];
}

/** Rider seated on a full-size horse (saddle at about y = 1.55). `dy` lowers him for a pony. */
function rider(top: Part['c'], arm: Part['c'], dy = 0): Part[] {
  return [
    B([0.15, 0.52, 0.22], [-0.36, 1.5 + dy, 0.06], 'legs'), B([0.15, 0.52, 0.22], [0.36, 1.5 + dy, 0.06], 'legs'),
    B([0.46, 0.6, 0.28], [0, 1.98 + dy, 0], top, true),
    B([0.48, 0.07, 0.3], [0, 1.72 + dy, 0], 'leather'),
    B([0.12, 0.5, 0.13], [0.3, 2.02 + dy, 0.08], arm),
    S(0.28, [0, 2.45 + dy, 0], 'skin', true),
  ];
}

/** Citizen Horse (`rr_horse`): the River's medium cavalry. Blue cloak over a white saddle cloth, big white shield, spears sloped forward. */
function citizenHorse(): Part[] {
  // spear sloped about 40 degrees forward, gripped at a third of its length
  const a = 0.7, L = 3.0, hx = 0.36, hy = 2.0, hz = 0.12, dy = Math.cos(a), dz = Math.sin(a);
  return [
    ...horse(),
    // white saddle cloth with a blue hem, so the horse's flanks show a pale panel
    B([0.76, 0.46, 1.08], [0, 1.36, -0.05], 'secondary', true),
    B([0.78, 0.09, 1.1], [0, 1.12, -0.05], 'primary'),
    ...rider('primary', 'primary'),
    // blue riding cloak spread over the horse's back: the faction color from behind
    B([0.62, 0.07, 0.9], [0, 1.84, -0.5], 'primaryDark', true, [-0.6, 0, 0]),
    // bronze helmet: the citizens' own kit, warmer than the guard's steel
    C(0.2, 0.22, 0.31, [0, 2.57, 0], 'bronze', undefined, 8),
    B([0.28, 0.07, 0.12], [0, 2.49, -0.14], 'bronze'),
    // large round shield on the left: blue rim, white field, bronze boss
    C(0.05, 0.9, 0.9, [-0.38, 1.98, 0], 'primary', [0, 0, PI2], 10, true),
    C(0.06, 0.76, 0.76, [-0.4, 1.98, 0], 'secondary', [0, 0, PI2], 10),
    C(0.07, 0.16, 0.16, [-0.44, 1.98, 0], 'bronze', [0, 0, PI2], 6),
    // sloped spear: diagonal hatching over the unit, between the upright picket of line cavalry
    // and the levelled lances of the guard
    C(L, 0.04, 0.05, [hx, hy + dy * L * 0.17, hz + dz * L * 0.17], 'wood', [a, 0, 0], 5),
    C(0.3, 0, 0.1, [hx, hy + dy * (L * 0.67 + 0.15), hz + dz * (L * 0.67 + 0.15)], 'metal', [a, 0, 0], 4),
  ];
}

/** Dun hill pony facing +z, feet at y = 0. Back at about y = 1.36, lower and shorter than horse(). */
function pony(): Part[] {
  const P: Part[] = [
    B([0.58, 0.6, 1.72], [0, 1.06, 0], 'pony', true),
    B([0.32, 0.74, 0.38], [0, 1.5, 0.78], 'pony', true, [-0.55, 0, 0]),
    B([0.27, 0.3, 0.58], [0, 1.8, 1.04], 'pony', true, [0.35, 0, 0]),
    // heavy dark mane and tail: the hill pony's mark
    B([0.14, 0.66, 0.24], [0, 1.66, 0.64], 'horseDark', false, [-0.55, 0, 0]),
    B([0.16, 0.78, 0.18], [0, 1.0, -0.92], 'horseDark', false, [0.3, 0, 0]),
  ];
  for (const [lx, lz] of [[-0.18, 0.62], [0.18, 0.62], [-0.18, -0.62], [0.18, -0.62]] as const) P.push(B([0.15, 0.8, 0.17], [lx, 0.4, lz], 'horseDark'));
  return P;
}

/** Clan Riders (`hc_riders`): many light riders on dun ponies, saffron cloaks flying, round bone shields, short spears. */
function clanRiders(): Part[] {
  const d = -0.2;
  return [
    ...pony(),
    // sheepskin pad, no saddle cloth: the pony's own coat shows
    B([0.68, 0.12, 0.72], [0, 1.38, -0.05], 'secondary'),
    ...rider('primary', 'skin', d),
    // wild hair, and a saffron cloak flying back over the pony's rump
    S(0.33, [0, 2.3, -0.05], 'hair', true), B([0.16, 0.3, 0.12], [0, 2.14, -0.2], 'hair'),
    B([0.58, 0.07, 0.95], [0, 1.82, -0.52], 'primary', true, [-0.55, 0, 0]),
    B([0.6, 0.08, 0.2], [0, 1.58, -0.92], 'accent', false, [-0.55, 0, 0]),
    // round bone shield with an oxblood ring, the same shield language as the Warband
    C(0.04, 0.68, 0.68, [-0.37, 1.76, 0.04], 'secondary', [0, 0, PI2], 10, true),
    C(0.05, 0.36, 0.36, [-0.39, 1.76, 0.04], 'accent', [0, 0, PI2], 8),
    C(0.06, 0.13, 0.13, [-0.41, 1.76, 0.04], 'metal', [0, 0, PI2], 6),
    // short spear held upright, and a bundle of javelins at the right knee
    C(2.3, 0.035, 0.045, [0.34, 2.12, 0.1], 'wood', [-0.08, 0, 0], 5),
    C(0.26, 0, 0.09, [0.34, 3.37, 0.0], 'metal', [-0.08, 0, 0], 4),
    C(1.2, 0.03, 0.03, [0.44, 1.45, -0.18], 'wood', [-0.55, 0, 0], 4),
    C(1.2, 0.03, 0.03, [0.5, 1.45, -0.12], 'wood', [-0.45, 0, 0.08], 4),
  ];
}

// ---------------------------------------------------------------- sandbox set (the look before this PR)
function sandbox(type: string, pose: Pose): Part[] {
  const body = (): Part[] => [
    B([0.17, 0.8, 0.22], [-0.1, 0.4, 0], 'legs'), B([0.17, 0.8, 0.22], [0.1, 0.4, 0], 'legs'),
    B([0.5, 0.66, 0.3], [0, 1.12, 0], 'primary'),
    B([0.12, 0.56, 0.13], [-0.31, 1.12, 0.02], 'primary'), B([0.12, 0.56, 0.13], [0.31, 1.12, 0.05], 'primary'),
    S(0.28, [0, 1.6, 0], 'skin'),
  ];
  if (type === 'heavy' && pose === 'testudo') return [
    B([0.17, 0.8, 0.22], [-0.1, 0.4, 0], 'legs'), B([0.17, 0.8, 0.22], [0.1, 0.4, 0], 'legs'),
    B([0.5, 0.66, 0.3], [0, 1.12, 0], 'primary'), B([0.54, 0.4, 0.34], [0, 1.24, 0], 'metal'),
    B([0.12, 0.6, 0.13], [-0.24, 1.6, 0.02], 'primary'), B([0.12, 0.6, 0.13], [0.24, 1.6, 0.02], 'primary'),
    S(0.28, [0, 1.6, 0], 'skin'), C(0.2, 0.2, 0.32, [0, 1.73, 0], 'metal'),
    B([0.72, 0.08, 1.02], [0, 2.0, 0.05], 'primaryDark'), S(0.14, [0, 2.05, 0.05], 'bronze'),
  ];
  if (type === 'heavy') return [...body(),
    B([0.54, 0.4, 0.34], [0, 1.24, 0], 'metal'), C(0.2, 0.2, 0.32, [0, 1.73, 0], 'metal'), B([0.05, 0.14, 0.32], [0, 1.88, 0], 'secondary'),
    B([0.64, 1.0, 0.08], [-0.06, 1.02, 0.3], 'primaryDark'), S(0.14, [-0.06, 1.02, 0.35], 'bronze'),
    B([0.05, 0.62, 0.05], [0.36, 1.08, 0.28], 'metal', false, [1.0, 0, 0])];
  if (type === 'warband') return [...body(),
    S(0.31, [0, 1.65, -0.04], 'hair'),
    C(0.06, 0.78, 0.78, [-0.08, 1.05, 0.3], 'primaryDark', [PI2, 0, 0], 12), S(0.12, [-0.08, 1.05, 0.34], 'metal'),
    C(2.4, 0.04, 0.05, [0.33, 1.25, 0.15], 'wood', [0.18, 0, 0]), C(0.25, 0, 0.09, [0.33, 2.44, 0.37], 'metal', [0.18, 0, 0])];
  if (type === 'archer') return [...body(),
    C(0.12, 0.22, 0.3, [0, 1.72, 0], 'leather'),
    B([0.15, 0.55, 0.15], [0.12, 1.22, -0.22], 'wood', false, [0, 0, 0.3]),
    B([0.04, 1.35, 0.05], [-0.36, 1.15, 0.14], 'wood')];
  if (type === 'captain' || type === 'cav') {
    const cav = type === 'cav';
    const P: Part[] = [
      B([0.56, 0.62, 1.7], [0, 1.22, 0], 'horse'),
      B([0.3, 0.8, 0.36], [0, 1.68, 0.78], 'horse', false, [-0.6, 0, 0]), B([0.26, 0.3, 0.62], [0, 2.0, 1.08], 'horse', false, [0.35, 0, 0]),
    ];
    for (const [lx, lz] of [[-0.18, 0.62], [0.18, 0.62], [-0.18, -0.62], [0.18, -0.62]] as const) P.push(B([0.13, 0.95, 0.15], [lx, 0.47, lz], 'horseDark'));
    P.push(B([0.08, 0.62, 0.1], [0, 1.2, -0.92], 'horseDark', false, [0.45, 0, 0]),
      B([0.14, 0.5, 0.2], [-0.32, 1.48, 0.06], 'legs'), B([0.14, 0.5, 0.2], [0.32, 1.48, 0.06], 'legs'),
      S(0.27, [0, 2.42, 0], 'skin'), C(0.2, 0.2, 0.3, [0, 2.54, 0], 'metal'),
      B([0.08, 0.72, 0.56], [-0.34, 1.9, 0.08], 'primaryDark'));
    if (cav) P.push(B([0.46, 0.6, 0.28], [0, 1.95, 0], 'primary'),
      C(2.6, 0.04, 0.05, [0.33, 2.3, 0.25], 'wood', [0.15, 0, 0]), C(0.25, 0, 0.09, [0.33, 3.72, 0.46], 'metal', [0.15, 0, 0]));
    else P.push(B([0.62, 0.26, 0.74], [0, 1.5, 0], 'primary'),
      B([0.46, 0.6, 0.28], [0, 1.95, 0], 'metal'), B([0.5, 0.5, 0.06], [0, 1.92, -0.17], 'primary'),
      B([0.05, 0.16, 0.3], [0, 2.7, -0.02], 'secondary'),
      C(3.0, 0.04, 0.05, [0.33, 2.2, 0.55], 'wood', [1.2, 0, 0]), C(0.3, 0, 0.09, [0.33, 2.73, 1.95], 'metal', [1.2, 0, 0]));
    return P;
  }
  return [...body(),
    C(0.05, 0.5, 0.5, [-0.27, 1.05, 0.22], 'primaryDark', [PI2, 0, 0], 10),
    B([0.03, 1.5, 0.03], [0.3, 1.25, 0.02], 'wood', false, [-0.35, 0, 0]), B([0.03, 1.5, 0.03], [0.36, 1.25, -0.04], 'wood', false, [-0.3, 0, 0])];
}

// ---------------------------------------------------------------- public
/** Map a unit type key, or failing that its class, to a silhouette. Unknown new types fall back by class. */
export function silhouette(set: 'sandbox' | 'heroic', type: string, cls: string, side: Side, pose: Pose = 'stand'): Part[] {
  // v1 roster units have one silhouette for every style. In the sandbox look they lose their outlines
  // and take the sandbox colors, like everything else.
  switch (type) {
    case 'rr_marine': return marine();
    case 'hc_torc': return torc();
    case 'rr_horse': return citizenHorse();
    case 'hc_riders': return clanRiders();
  }
  // The two generals' guards are today's captain under their roster keys.
  if (type === 'rr_legate' || type === 'hc_hearth') type = 'captain';
  if (set === 'sandbox') {
    const known = ['heavy', 'warband', 'archer', 'skirm', 'captain'];
    const t = known.includes(type) ? type
      : cls === 'cav' ? 'cav' : cls === 'cap' ? 'captain' : cls === 'archer' ? 'archer' : cls === 'skirm' ? 'skirm' : side === 0 ? 'heavy' : 'warband';
    return sandbox(t, pose);
  }
  switch (type) {
    case 'heavy': return heavy(pose);
    case 'warband': return warband(pose);
    case 'archer': return archer(side);
    case 'skirm': return skirm();
    case 'captain': return captain(side);
    case 'cavalry': return cavalry(side);
  }
  switch (cls) {
    case 'archer': return archer(side);
    case 'skirm': return skirm();
    case 'cap': return captain(side);
    case 'cav': return cavalry(side);
    default: return side === 0 ? heavy(pose) : warband(pose);
  }
}

/** Tabletop base under one figure, by unit class. Sized to the formation spacing so bases form a tray. Not scaled with the figure. */
export function baseParts(cls: string): Part[] {
  switch (cls) {
    case 'archer': return [C(0.1, 1.0, 1.0, [0, 0.05, 0], 'base', undefined, 12), C(0.06, 1.1, 1.1, [0, 0.03, 0], 'baseRim', undefined, 12)];
    case 'skirm': return [C(0.1, 0.8, 0.8, [0, 0.05, 0], 'base', undefined, 10), C(0.06, 0.9, 0.9, [0, 0.03, 0], 'baseRim', undefined, 10)];
    case 'cap': case 'cav': return [B([1.1, 0.1, 2.3], [0, 0.05, 0], 'base'), B([1.2, 0.06, 2.4], [0, 0.03, 0], 'baseRim')];
    default: return [B([1.0, 0.1, 1.0], [0, 0.05, 0], 'base'), B([1.1, 0.06, 1.1], [0, 0.03, 0], 'baseRim')];
  }
}
