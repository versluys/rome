// The blow into the side of an army, on the field (#369). It is the moment that decides a grand battle, so it is the one
// thing that is loud: the ground breaks open in burning cracks from where they were hit into their ranks, a wave runs
// through them, dust and sparks go up. The cracks glow as long as the shock lasts. Nothing here knows what a battle is:
// index.ts says where, which way and how much of the shock is left.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Constants } from '@babylonjs/core/Engines/constants';

/** Metres the cracks reach, about as far as the shock does. */
const REACH = 105;
/** Seconds the dust hangs in the air. */
const DUST = 7;

const NOISE = `float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1.0,0.0)),f.x),mix(h(i+vec2(0.0,1.0)),h(i+vec2(1.0,1.0)),f.x),f.y); }`;
const GROUND_VERTEX = `precision highp float;
attribute vec3 position; attribute vec2 uv; uniform mat4 worldViewProjection; varying vec2 vAt;
void main(){ gl_Position=worldViewProjection*vec4(position,1.0); vAt=uv; }`;
// vAt: metres from the hit, y along the blow. Premultiplied, so that a glow only adds light.
const GROUND_FRAGMENT = `precision highp float;
varying vec2 vAt; uniform float age; uniform float left; uniform float wide; uniform float seed;
${NOISE}
// How far a point lies from the nearest of N cracks that run out from the middle, in metres, and how much of that crack is left there.
vec2 crack(float a, float r, float N, float salt, float from, float reach){
  float bend=(n(vec2(r*0.085,salt))-0.5)*1.1/N*6.0+(n(vec2(r*0.33,salt+9.0))-0.5)*0.55/N*6.0, u=(a+bend)/6.28318*N, id=floor(u), end=reach*(0.45+0.55*h(vec2(id,salt)));
  return vec2(abs(fract(u)-0.5)*6.28318/N*r, step(from,r)*clamp((end-r)/18.0,0.0,1.0)); }
void main(){
  float r=length(vAt), a=atan(vAt.x,vAt.y), ahead=smoothstep(-0.55,0.75,cos(a)), reach=${REACH.toFixed(1)}*mix(0.3,1.0,ahead), run=${(REACH * 1.12).toFixed(1)}*(1.0-exp(-age*1.9));
  if(r>${REACH.toFixed(1)}) discard;
  vec2 one=crack(a,r,9.0,seed,0.0,reach), two=crack(a,r,19.0,seed+31.0,16.0,reach*0.8);
  float open=smoothstep(run,run-9.0,r), w1=wide*(1.15-0.75*r/${REACH.toFixed(1)}), w2=w1*0.55;
  float line=max((1.0-smoothstep(w1*0.35,w1,one.x))*one.y,(1.0-smoothstep(w2*0.35,w2,two.x))*two.y)*open, glow=max((1.0-smoothstep(0.0,w1*5.0,one.x))*one.y,(1.0-smoothstep(0.0,w2*4.0,two.x))*two.y*0.6)*open;
  float hot=clamp(1.3-age*0.24,0.0,1.0), flick=0.8+0.2*n(vec2(r*0.3-age*3.0,a*4.0)), heat=max(hot,0.85*left)*flick;
  vec3 c=mix(vec3(0.80,0.20,0.05),vec3(1.0,0.62,0.20),heat); c=mix(c,vec3(1.0,0.95,0.80),hot*0.85);
  float soot=(1.0-smoothstep(reach*0.25,reach,r))*open*0.34*min(1.0,left*3.0);
  // The wave that runs through them, and the wedge that came in.
  float ring=exp(-pow((r-run)/(wide*2.2+4.0),2.0))*exp(-age*1.25)*mix(0.25,1.0,ahead);
  float len=${(REACH * 0.62).toFixed(1)}, y=vAt.y+34.0, tip=len*(1.0-exp(-age*3.2)), into=clamp(1.0-y/max(tip,1.0),0.0,1.0), wedge=(1.0-smoothstep(0.55,1.0,abs(vAt.x)/(wide*5.5*into+0.4)))*step(0.0,y)*step(y,tip)*smoothstep(0.0,22.0,y)*exp(-max(0.0,age-1.0)*0.9);
  float body=line*min(1.0,left*5.0)*(0.55+0.45*heat), add=glow*heat*0.55*min(1.0,left*4.0)+ring*0.95;
  vec3 rgb=c*body+vec3(1.0,0.45,0.12)*add*(1.0-body)*(1.0+0.3*hot); float alpha=body+(1.0-body)*max(soot,ring*0.6);
  float f=0.7+0.3*n(vec2(vAt.x*0.35,y*0.12-age*5.0)); rgb=mix(rgb,mix(vec3(0.98,0.45,0.12),vec3(1.0,0.92,0.72),into*0.6+0.4*f),wedge*f); alpha=max(alpha,wedge*f);
  gl_FragColor=vec4(rgb,alpha);
}`;
// position: the way it flies (-1 to 1 of its fan), how fast, and a number of its own. color.x: 0 dust, 1 spark.
const AIR_VERTEX = `precision highp float;
attribute vec3 position; attribute vec2 uv; attribute vec4 color; uniform mat4 view; uniform mat4 projection; uniform vec3 at; uniform float dir; uniform float age; uniform float size;
varying vec2 vUv; varying vec3 vLook;
void main(){
  float s=position.z, spark=color.x, t=max(0.0,age-s*0.35); vec3 p; float r, alpha;
  if(spark<0.5){ float a=dir+position.x*2.1, go=(6.0+position.y*62.0)*(1.0-exp(-t*1.2)); p=at+vec3(sin(a)*go,3.0+t*(1.2+2.4*s)*size,cos(a)*go); r=(4.0+9.0*(1.0-exp(-t*1.1)))*(0.7+0.6*s)*size; alpha=0.62*smoothstep(0.0,0.2,t)*exp(-t*0.52)*(1.0-smoothstep(${(DUST - 1.5).toFixed(1)},${DUST.toFixed(1)},age)); }
  else { float a=dir+position.x*1.5, life=1.0+1.5*s, v=14.0+30.0*position.y, k=t/life; p=at+vec3(sin(a)*v*t*0.9,1.5+(20.0+24.0*s)*t-13.0*t*t,cos(a)*v*t*0.9)*vec3(1.0,size,1.0); r=(0.75-0.45*k)*size; alpha=step(0.001,t)*step(k,1.0)*(1.0-k*k); }
  vec4 q=view*vec4(p,1.0); q.xy+=uv*r; gl_Position=projection*q; vUv=uv; vLook=vec3(spark,alpha,s);
}`;
const AIR_FRAGMENT = `precision highp float;
varying vec2 vUv; varying vec3 vLook;
${NOISE}
void main(){
  float r=length(vUv); if(r>1.0) discard; float a;
  if(vLook.x<0.5){ a=vLook.y*(1.0-smoothstep(0.25,1.0,r+(n(vUv*2.3+vLook.z*40.0)-0.5)*0.7)); gl_FragColor=vec4(mix(vec3(0.62,0.50,0.36),vec3(0.86,0.72,0.52),vUv.y*0.5+0.5)*a,a); return; }
  a=vLook.y*(1.0-r); gl_FragColor=vec4(mix(vec3(1.0,0.55,0.15),vec3(1.0,0.95,0.8),1.0-r)*a*1.5,a*0.5);
}`;

interface Burst { readonly x: number; readonly y: number; readonly z: number; readonly dir: number; readonly ground: Mesh; readonly ink: ShaderMaterial; air: Mesh | null; readonly mist: ShaderMaterial; age: number; left: () => number }

export class Blows {
  private list: Burst[] = [];
  constructor(private readonly scene: Scene, private readonly H: (x: number, z: number) => number) {}

  /** They were hit at (x, z) and it goes in along `dir` (radians, forward is (sin, cos)). `left`: what is left of the shock, 1 to 0. */
  strike(x: number, z: number, dir: number, left: () => number): void {
    const { scene, H } = this, s = Math.sin(dir), c = Math.cos(dir), d = new VertexData(), pos: number[] = [], uv: number[] = [], idx: number[] = [], RINGS = 22, PARTS = 48;
    for (let i = 0; i <= RINGS; i++) for (let k = 0; k <= PARTS; k++) { const r = REACH * i / RINGS, a = k / PARTS * Math.PI * 2, u = Math.sin(a) * r, f = Math.cos(a) * r, px = x + c * u + s * f, pz = z - s * u + c * f; pos.push(px, H(px, pz) + 0.4, pz); uv.push(u, f); if (i && k) { const q = i * (PARTS + 1) + k, o = q - PARTS - 1; idx.push(o - 1, o, q - 1, o, q, q - 1); } }
    d.positions = pos; d.uvs = uv; d.indices = idx; const ground = new Mesh('blow', scene); d.applyToMesh(ground);
    const ink = new ShaderMaterial('blow', scene, { vertexSource: GROUND_VERTEX, fragmentSource: GROUND_FRAGMENT }, { attributes: ['position', 'uv'], uniforms: ['worldViewProjection', 'age', 'left', 'wide', 'seed'], needAlphaBlending: true });
    ink.setFloat('seed', (Math.abs(x * 7.3 + z * 3.1) % 50) + 1); ink.zOffset = -2.5; ground.material = ink; ground.alphaIndex = 1.5; // over the strips under the units, below the orders
    const bits: number[] = [], corner: number[] = [], kind: number[] = [], tri: number[] = [], N = 150; let q = 7; const dice = (): number => { q = (q * 16807) % 2147483647; return (q % 10007) / 10007; };
    for (let i = 0; i < N; i++) { const spark = i < 48 ? 0 : 1, a = dice() * 2 - 1, v = dice(), n = dice(), o = i * 4; for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { bits.push(a, v, n); corner.push(u, w); kind.push(spark, 0, 0, 1); } tri.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    const e = new VertexData(); e.positions = bits; e.uvs = corner; e.colors = kind; e.indices = tri; const air = new Mesh('blow dust', scene); e.applyToMesh(air); air.alwaysSelectAsActiveMesh = true; air.alphaIndex = 3;
    const mist = new ShaderMaterial('blow dust', scene, { vertexSource: AIR_VERTEX, fragmentSource: AIR_FRAGMENT }, { attributes: ['position', 'uv', 'color'], uniforms: ['view', 'projection', 'at', 'dir', 'age', 'size'], needAlphaBlending: true });
    mist.setVector3('at', new Vector3(x, H(x, z), z)); mist.setFloat('dir', dir); air.material = mist;
    for (const m of [ink, mist]) { m.backFaceCulling = false; m.disableDepthWrite = true; m.alphaMode = Constants.ALPHA_PREMULTIPLIED; }
    for (const m of [ground, air]) m.isPickable = false;
    this.list.push({ x, y: H(x, z), z, dir, ground, ink, air, mist, age: 0, left });
    while (this.list.length > 4) this.drop(this.list.shift()!);
  }
  private drop(b: Burst): void { b.ground.dispose(); b.ink.dispose(); b.air?.dispose(); b.mist.dispose(); }

  /** `dt`: seconds since the last frame, 0 while the battle stands still. `radius`: how far off the camera is. */
  frame(dt: number, radius: number): void {
    const wide = Math.max(0.7, Math.min(3.4, radius * 0.0042)), size = Math.max(0.6, Math.min(3, radius / 270));
    this.list = this.list.filter(b => {
      b.age += dt; const left = Math.max(0, Math.min(1, b.left())); if (left <= 0 && b.age > DUST) { this.drop(b); return false; }
      b.ink.setFloat('age', b.age); b.ink.setFloat('left', left); b.ink.setFloat('wide', wide); b.mist.setFloat('age', b.age); b.mist.setFloat('size', size);
      if (b.air && b.age > DUST) { b.air.dispose(); b.air = null; } return true;
    });
  }
  clear(): void { for (const b of this.list) this.drop(b); this.list = []; }
}
