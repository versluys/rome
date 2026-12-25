// The winter sea (#319): darker, with a slow heavy swell and white on its crests, wherever a storm can strike a fleet.
// Harbors, bays and rivers keep the calm blue of the other seasons, so one look says where he is safe.
//
// One mesh over the water, drawn only in winter, right after the ground and under everything else: hex lines, ways,
// marks, ships and names lie over it as they lie over the calm sea. Two pictures feed it, the mask of winter-sea.ts and
// a tile of swell that slides over itself. It moves on with the time of every frame that is drawn, and asks for none.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Vector4 } from '@babylonjs/core/Maths/math.vector';
import { swell, type SeaMask } from '../winter-sea';
import { GROUP, type MapContext, type MapLayer } from './layer';

const VERTEX = `precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec2 at;
void main(){at=position.xz;gl_Position=worldViewProjection*vec4(position,1.0);}`;
// Three sizes of the same tile at once, each twice the one before and turned a little (`size`: turn and scale, then how far
// it has moved). As the camera moves out the smallest fades and a larger one comes, so the waves keep their size on the
// screen and nothing swims while he zooms.
const FRAGMENT = `precision highp float;
varying vec2 at;
uniform sampler2D mask;
uniform sampler2D waves;
uniform vec4 frame;
uniform vec4 size0;
uniform vec4 size1;
uniform vec4 size2;
uniform vec4 share;
vec2 on(vec4 s){return vec2(at.x*s.x-at.y*s.y,at.x*s.y+at.y*s.x)+s.zw;}
void main(){
  vec4 m=texture2D(mask,(at-frame.xy)*frame.zw);
  float wild=m.r*(1.0-m.b);
  if(wild<0.004)discard;
  vec3 a=texture2D(waves,on(size0)).rgb,b=texture2D(waves,on(size1)).rgb,c=texture2D(waves,on(size2)).rgb;
  vec3 w=a*share.x+b*share.y+c*share.z;
  float h=w.r,lit=w.g-0.5,torn=w.b;
  vec3 col=mix(vec3(0.066,0.112,0.152),vec3(0.142,0.212,0.258),smoothstep(0.30,0.70,h));
  col+=vec3(0.16,0.19,0.205)*lit;
  float white=smoothstep(0.57,0.72,h+0.15*lit)*smoothstep(0.46,0.70,torn);
  float near=m.g+0.10*(h-0.5);
  float surf=smoothstep(0.66,0.80,near)*(1.0-smoothstep(0.80,0.92,near))*smoothstep(0.40,0.62,h+0.6*(torn-0.5));
  col=mix(col,vec3(0.80,0.86,0.89),max(white*0.62,surf*0.55));
  gl_FragColor=vec4(col,wild*0.94*(1.0-smoothstep(0.80,0.95,m.g)));
}`;

/** Km a tile of swell covers seen from near, and how the size of it follows the camera's distance. */
const TILE_KM = 58, NEAR_KM = 90, GROW = 0.62;
/** Km a second the swell of one tile that size moves. A longer swell is faster. */
const PACE = 1.5;
/** Over the ground of the sea, km: enough that the two never show through each other. */
const LIFT = 0.03;
/** The mesh covers only the water that is wild: in squares of this many km. */
const SQUARE = 32;

export class SeaLayer implements MapLayer {
  private readonly mesh: Mesh;
  private readonly mat: ShaderMaterial;
  private time = 0;
  private readonly sizes = [new Vector4(), new Vector4(), new Vector4()]; private readonly share = new Vector4();
  private winter = true; private visible = true;

  constructor(ctx: MapContext, m: SeaMask) {
    const { scene } = ctx, mat = this.mat = new ShaderMaterial('mapSea', scene, { vertexSource: VERTEX, fragmentSource: FRAGMENT }, { attributes: ['position'], uniforms: ['worldViewProjection', 'frame', 'size0', 'size1', 'size2', 'share'], samplers: ['mask', 'waves'], needAlphaBlending: true });
    const mask = RawTexture.CreateRGBATexture(m.data, m.w, m.h, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE), size = 256, waves = RawTexture.CreateRGBATexture(swell(size), size, size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
    mask.wrapU = mask.wrapV = Texture.CLAMP_ADDRESSMODE; waves.wrapU = waves.wrapV = Texture.WRAP_ADDRESSMODE;
    waves.anisotropicFilteringLevel = ctx.small ? 2 : 6;
    mat.setTexture('mask', mask); mat.setTexture('waves', waves);
    mat.setVector4('frame', new Vector4(m.x, m.z, 1 / (m.w * m.cell), 1 / (m.h * m.cell)));
    this.set(NEAR_KM);
    mat.backFaceCulling = false; mat.disableDepthWrite = true;

    const pos: number[] = [], idx: number[] = [], n = Math.round(SQUARE / m.cell), step = n * m.cell;
    for (let j = 0; j < m.h; j += n) for (let i = 0; i < m.w; i += n) {
      let any = false;
      for (let b = Math.max(0, j - 1); b <= Math.min(m.h - 1, j + n) && !any; b++) for (let a = Math.max(0, i - 1); a <= Math.min(m.w - 1, i + n); a++) if (m.data[4 * (b * m.w + a)]! && m.data[4 * (b * m.w + a) + 2]! < 255) { any = true; break; }
      if (!any) continue;
      const x = m.x + i * m.cell, z = m.z + j * m.cell, v = pos.length / 3;
      pos.push(x, LIFT, z, x + step, LIFT, z, x + step, LIFT, z + step, x, LIFT, z + step); idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
    const mesh = this.mesh = new Mesh('mapSea', scene), vd = new VertexData();
    vd.positions = pos; vd.indices = idx; vd.applyToMesh(mesh);
    mesh.material = mat; mesh.isPickable = false; mesh.renderingGroupId = GROUP.ground; mesh.alphaIndex = 0;
    mesh.freezeWorldMatrix();
  }

  /** A frame is about to be drawn, `dt` seconds after the last one. `dist`: how far the camera is, km. */
  tick(dt: number, dist: number): void {
    if (!this.winter || !this.visible) return;
    this.time += Math.min(dt, 0.25);
    this.set(dist);
  }
  private set(dist: number): void {
    const level = GROW * Math.log2(Math.max(0.5, dist / NEAR_KM)), first = Math.ceil(level - 1.5), share = [0, 1, 2].map(k => 1.5 - Math.abs(first + k - level)), all = share[0]! + share[1]! + share[2]!;
    this.sizes.forEach((v, k) => {
      const n = first + k, km = TILE_KM * 2 ** n, turn = 0.42 * Math.sin(n * 2.4), gone = (this.time * PACE * Math.sqrt(km / TILE_KM)) / km;
      // The waves of the tile run toward its lower right corner. Only the part of a tile it has moved counts.
      const x = -0.62 * gone + n * 0.37, y = 0.78 * gone + n * 0.61;
      v.set(Math.cos(turn) / km, Math.sin(turn) / km, x - Math.floor(x), y - Math.floor(y));
      this.mat.setVector4(`size${k}`, v);
    });
    this.share.set(share[0]! / all, share[1]! / all, share[2]! / all, 0);
    this.mat.setVector4('share', this.share);
  }
  setWinter(on: boolean): void { this.winter = on; this.mesh.setEnabled(on && this.visible); }
  setVisible(on: boolean): void { this.visible = on; this.mesh.setEnabled(on && this.winter); }
  dispose(): void { this.mat.dispose(true, true); this.mesh.dispose(); }
}
