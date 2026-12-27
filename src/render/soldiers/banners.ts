// Unit banners: a pole and a billboard flag over each unit, in the side's faction colors from
// src/render/style/ (field, trim border, emblem ink) with the class icon, gold-edged when selected and
// pale when routing. The flag is pickable and carries its unit. While a unit wavers its banner sags
// and rocks, and the cloth is torn along the foot, with hazard stripes on its other three edges (#131).
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { drawEliteSign, drawUnitIcon } from '../style';
import { bannerHolder, type SoldierView, type UnitView } from '../sim-view';
import { SIDE } from '../hud/faction-colors';
import { ROUT } from '../style/palettes';
import { FlagSheet } from './flag-sheet';

export interface Banner { /** Height of the middle of the flag, metres. */ readonly y: number; readonly u: UnitView; readonly root: TransformNode; readonly flag: Mesh; /** His own picture. Null in a big battle, where all pictures are on one sheet. */ readonly own: { readonly tex: DynamicTexture; readonly mat: StandardMaterial } | null; key: string; /** Place on that sheet. */ cell: number; /** Who stands nearest the middle of the unit. */ by?: SoldierView; /** Battle time the unit began to waver, or -1. */ waverAt: number }
/**
 * Banner size in metres before the camera-distance scale (#72): pole height, flag width and height,
 * and the height of the flag's centre. The flag is also the tap and click target, so it grows with it.
 */
const POLE_H = 8.4, FLAG_W = 4.5, FLAG_H = 3.23, FLAG_Y = 8.6;
/** Flag texture: drawn on a 128 x 92 grid, at this many pixels per grid unit. */
const TEX_W = 128, TEX_H = 92, TEX_K = 2;
/** From this many units on, the flags are drawn together (flag-sheet.ts). Not with an elite among them: that sheet has no room for the wreath over the flag. */
const TOGETHER = 40;
/**
 * An elite unit's flag carries a gold wreath on top, like a standard (#359): how much higher the flag is for it, and the wreath's radius, both on that grid.
 * It stands above the cloth and not on it, so that both it and the picture of the class are large enough to read on a phone from 115 m.
 */
const CREST = 88, CREST_R = 47, GOLD = '#ffd45e', DARK = '#1a1410';
/**
 * The wavering cue (#131). The flag sags WAVER_SAG metres down its pole over the first WAVER_EASE
 * seconds, and rocks at WAVER_W radians a second by WAVER_ROCK[0] radians when the stage starts,
 * growing to WAVER_ROCK[1] near its end. It says "shaken", not how long is left. All of it follows
 * battle time, so it stops with the battle when the game is paused.
 */
const WAVER_SAG = 1.9, WAVER_EASE = 1.2, WAVER_W = 5.2, WAVER_ROCK = [0.12, 0.34] as const;
/** What a pickable flag carries. */
export interface BannerMetadata { readonly unit: UnitView }

type Ctx = CanvasRenderingContext2D;

function icon(ctx: Ctx, cls: string, x: number, y: number, s: number): void {
  if (cls === 'cav') { drawUnitIcon(ctx, cls, x, y, s); return; } // Art's horse head, the same shape as the card and minimap icon
  ctx.beginPath();
  if (cls === 'inf') { ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.moveTo(x - s * 0.6, y + s * 0.2); ctx.lineTo(x - s * 0.2, y + s * 0.6); ctx.moveTo(x + s * 0.6, y + s * 0.2); ctx.lineTo(x + s * 0.2, y + s * 0.6); }
  else if (cls === 'archer') { ctx.arc(x - s * 0.5, y, s * 1.05, -1.2, 1.2); ctx.moveTo(x - s * 0.5 + Math.cos(-1.2) * s * 1.05, y + Math.sin(-1.2) * s * 1.05); ctx.lineTo(x - s * 0.5 + Math.cos(1.2) * s * 1.05, y + Math.sin(1.2) * s * 1.05); ctx.moveTo(x - s * 0.6, y); ctx.lineTo(x + s * 1.1, y); ctx.moveTo(x + s * 0.7, y - s * 0.35); ctx.lineTo(x + s * 1.1, y); ctx.lineTo(x + s * 0.7, y + s * 0.35); }
  else if (cls === 'cap') { for (let i = 0; i < 10; i++) { const r = i % 2 ? s * 0.45 : s * 1.15, an = -Math.PI / 2 + i * Math.PI / 5; if (i) ctx.lineTo(x + Math.cos(an) * r, y + Math.sin(an) * r); else ctx.moveTo(x + Math.cos(an) * r, y + Math.sin(an) * r); } ctx.closePath(); }
  else { ctx.moveTo(x - s, y + s); ctx.lineTo(x + s * 0.7, y - s * 0.7); ctx.moveTo(x - s * 0.3, y + s * 1.1); ctx.lineTo(x + s * 1.1, y - s * 0.4); ctx.moveTo(x + s * 0.7, y - s * 0.7); ctx.lineTo(x + s, y - s); ctx.moveTo(x + s * 1.1, y - s * 0.4); ctx.lineTo(x + s * 1.35, y - s * 0.7); }
  ctx.stroke();
}

export class Banners {
  private readonly poleMat: StandardMaterial;
  private list: Banner[] = [];
  private sheet: FlagSheet | null = null; private turn = 0;

  /** From 1, as large as ever, to 0, gone: in a grand battle the flags give way to strips of color as he goes up (#369). */ near = 1;

  constructor(private readonly scene: Scene, private readonly isSelected: (u: UnitView) => boolean) {
    this.poleMat = new StandardMaterial('pole', scene); this.poleMat.diffuseColor = new Color3(0.35, 0.25, 0.15);
  }

  get all(): readonly Banner[] { return this.list; }

  /** Throw away the old banners and make one per unit. */
  rebuild(units: readonly UnitView[]): void {
    for (const b of this.list) { b.own?.tex.dispose(); b.own?.mat.dispose(); b.root.dispose(); }
    this.list = []; this.sheet?.dispose(); this.sheet = null;
    if (units.length >= TOGETHER && !units.some(u => u.T.elite)) this.sheet = new FlagSheet(this.scene, units.length, FLAG_W, FLAG_H, TEX_W * TEX_K, TEX_H * TEX_K, this.pole(), POLE_H / 2);
    for (const u of units) this.list.push(this.make(u));
  }

  private pole(): Mesh {
    const pole = CreateCylinder('', { height: POLE_H, diameter: 0.18, tessellation: 6 }, this.scene);
    pole.material = this.poleMat; pole.isPickable = false; return pole;
  }

  private make(u: UnitView): Banner {
    const scene = this.scene;
    const root = new TransformNode('b' + u.id, scene);
    if (!this.sheet) { const pole = this.pole(); pole.parent = root; pole.position.y = POLE_H / 2; }
    const more = u.T.elite ? CREST : 0, y = FLAG_Y + (FLAG_H * more) / TEX_H / 2, flag = CreatePlane('', { width: FLAG_W, height: (FLAG_H * (TEX_H + more)) / TEX_H }, scene);
    flag.parent = root; flag.position.y = y; flag.billboardMode = Mesh.BILLBOARDMODE_ALL;
    const md: BannerMetadata = { unit: u }; flag.isPickable = true; flag.metadata = md;
    if (this.sheet) { flag.isVisible = false; const b: Banner = { y, u, root, flag, own: null, key: '', cell: 0, waverAt: -1 }; this.draw(b); return b; } // there to be picked, and drawn from the sheet
    const tex = new DynamicTexture('', { width: TEX_W * TEX_K, height: (TEX_H + more) * TEX_K }, scene, false); tex.hasAlpha = true;
    const mat = new StandardMaterial('', scene);
    mat.diffuseTexture = tex; mat.emissiveColor = Color3.White(); mat.disableLighting = true; mat.backFaceCulling = false; mat.useAlphaFromDiffuseTexture = true; mat.fogEnabled = false;
    flag.material = mat;
    const b: Banner = { y, u, root, flag, own: { tex, mat }, key: '', cell: 0, waverAt: -1 }; this.draw(b); return b;
  }

  /**
   * Redraw the flag texture only when the unit's state, selection or banner holder changed.
   * The general's guard (#43, #44): a filled star while the general lives, a smaller hollow star
   * once an officer has taken up his banner, and the horse head of plain riders while nobody holds it.
   */
  draw(b: Banner): void {
    const u = b.u, isSel = this.isSelected(u), rank = u.T.cls === 'cap' ? bannerHolder(u)?.rank ?? 'none' : '';
    const wavers = b.waverAt >= 0;
    const key = u.state + (isSel ? 's' : '') + (wavers ? 'w' : '') + rank;
    if (key === b.key) return; b.key = key;
    if (this.sheet) { b.cell = this.sheet.cell(`${u.side}${u.T.cls} ${key}`, ctx => { ctx.scale(TEX_K, TEX_K); this.paint(ctx, u, isSel, wavers, rank); }); return; }
    const tex = b.own!.tex, ctx = tex.getContext() as Ctx; ctx.setTransform(TEX_K, 0, 0, TEX_K, 0, 0); ctx.clearRect(0, 0, TEX_W, TEX_H + CREST); if (u.T.elite) ctx.translate(0, CREST);
    this.paint(ctx, u, isSel, wavers, rank); tex.update();
  }

  private paint(ctx: Ctx, u: UnitView, isSel: boolean, wavers: boolean, rank: string): void {
    const routing = u.state === 'routing', pal = SIDE[u.side].palette.banner;
    // Routing cloth is the same ash grey with dark ink for every side, as in Art's drawBanner().
    // A wavering or routing unit's cloth has the same outline with three tears up from the foot.
    const foot: readonly (readonly [number, number])[] = wavers || routing
      ? [[124, 78], [106, 84], [99, 62], [90, 86], [70, 90], [63, 68], [54, 88], [34, 84], [27, 62], [18, 80], [4, 74]]
      : [[124, 70], [64, 88], [4, 70]];
    const cloth = () => { ctx.beginPath(); ctx.moveTo(4, 4); ctx.lineTo(124, 4); for (const [x, y] of foot) ctx.lineTo(x, y); ctx.closePath(); };
    cloth(); ctx.fillStyle = routing ? ROUT.cloth : pal.field; ctx.fill();
    ctx.save(); ctx.clip(); ctx.lineWidth = 8; ctx.strokeStyle = routing ? ROUT.ink : pal.trim; ctx.stroke(); // trim border inside the edge
    if (wavers) { // hazard stripes over the trim: near-black and amber read on every faction's cloth
      const sides = () => { ctx.beginPath(); ctx.moveTo(4, 78); ctx.lineTo(4, 4); ctx.lineTo(124, 4); ctx.lineTo(124, 78); };
      sides(); ctx.lineWidth = 24; ctx.strokeStyle = '#1a1410'; ctx.stroke();
      sides(); ctx.lineWidth = 18; ctx.setLineDash([12, 14]); ctx.strokeStyle = '#ffb020'; ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
    cloth(); ctx.lineWidth = isSel ? 8 : 3; ctx.strokeStyle = isSel ? '#ffd970' : pal.edge; ctx.stroke();
    ctx.lineWidth = 6; ctx.strokeStyle = routing ? ROUT.ink : pal.ink;
    if (rank === 'general') { ctx.fillStyle = ctx.strokeStyle; icon(ctx, 'cap', 64, 40, 18); ctx.fill(); }
    else if (rank === 'officer') { ctx.lineWidth = 5; icon(ctx, 'cap', 64, 42, 13); }
    else icon(ctx, rank === 'none' ? 'cav' : u.T.cls, 64, 40, 18);
    if (u.T.elite) { // the wreath on a dark disc, so it reads on grass, on the sky and on every cloth
      ctx.beginPath(); ctx.arc(64, CREST_R + 6 - CREST, CREST_R + 5, 0, Math.PI * 2); ctx.fillStyle = DARK; ctx.fill();
      ctx.fillStyle = routing ? ROUT.cloth : GOLD; drawEliteSign(ctx, 64, CREST_R + 6 - CREST, CREST_R);
    }
  }

  /** Sag and rock the flag of a wavering unit, and set it straight again when it steadies or breaks. */
  private waver(b: Banner, t: number): void {
    const u = b.u;
    if (u.state !== 'ready' || !(u.waverT > 0)) {
      if (b.waverAt >= 0) { b.waverAt = -1; b.flag.position.y = b.y; b.flag.rotation.z = 0; }
      return;
    }
    if (b.waverAt < 0 || t < b.waverAt) b.waverAt = Math.max(0, t - u.waverT);
    const since = t - b.waverAt, run = u.waverMin > 0 ? Math.min(1, u.waverRun / u.waverMin) : 0;
    const [r0, r1] = WAVER_ROCK;
    b.flag.position.y = b.y - WAVER_SAG * Math.min(1, since / WAVER_EASE);
    b.flag.rotation.z = (r0 + (r1 - r0) * run) * Math.sin(t * WAVER_W + u.id * 1.7);
  }

  /**
   * Per frame: place each live unit's banner on its soldier nearest the unit centre, scaled with
   * camera distance, and hide banners of units that left the field and of the unit the player stands in.
   */
  frame(H: (x: number, z: number) => number, active: (u: UnitView) => boolean, camRadius: number, t: number, inside: UnitView | null = null): void {
    const bs = Math.max(0.7, Math.min(4, camRadius / 110)) * this.near;
    const sheet = this.sheet, turn = this.turn++; sheet?.begin();
    for (const b of this.list) {
      const u = b.u, on = this.near > 0.02 && active(u) && u.n > 0 && u !== inside;
      b.root.setEnabled(on); if (!on) continue;
      let bx = u.mx, bz = u.mz, bd = 1e12;
      const holder = bannerHolder(u); // the general's banner rides with whoever carries it
      if (holder) { bx = holder.soldier.x; bz = holder.soldier.z; }
      else if (sheet && b.by?.alive && (u.id + turn) % 6 !== 0) { bx = b.by.x; bz = b.by.z; } // in a big battle he who stood nearest carries it a tenth of a second longer
      else for (const s of u.soldiers) { if (!s.alive) continue; const d = (s.x - u.mx) ** 2 + (s.z - u.mz) ** 2; if (d < bd) { bd = d; bx = s.x; bz = s.z; b.by = s; } }
      b.root.position.set(bx, H(bx, bz) + 0.5, bz); b.root.scaling.setAll(bs);
      this.waver(b, t);
      this.draw(b);
      sheet?.add(bx, b.root.position.y, bz, bs, b.flag.position.y, b.flag.rotation.z, b.cell);
    }
    sheet?.end();
  }
}
