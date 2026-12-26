// Campaign map view (issue #151), opened with ?view=map. A separate module tree from the battle:
// it never imports the sim or the battle scene, and the battle never imports it.
//
// Layout:
//   data.ts        fetches the hex grids (data/hex/) and boundary files
//   projection.ts  the grid's Albers projection, hand-written
//   hexmath.ts     flat-top axial hex math
//   topo.ts        a small TopoJSON reader
//   camera.ts      fixed three-quarter camera facing north: pan and zoom only
//   input.ts       mouse, touch and keys mapped to camera moves, hover and tap
//   png16.ts       reads the 16-bit heightmap PNG from its bytes (a canvas would cut it to 8 bits)
//   heightfield.ts heights in world units, with the vertical exaggeration
//   mist.ts        the mist at the edge of the world, painted into the ground
//   winter-sea.ts  where the sea looks dangerous in winter, for layers/sea.ts
//   ground.ts      close-up ground tiles: loading, colors and fine texture
//   smooth.ts      hex edges to natural border lines
//   ribbon.ts      strips laid on the relief (roads, rivers, region borders)
//   surveys.ts     what the Survey menu colors (yields, ores, marching cost, coast, battle maps)
//   rivers.ts      river strips, widths and where their names go
//   features.ts    approximate reference names for ranges and passes (not game data)
//   triangulate.ts ear clipping for the lake shorelines
//   settlements/   the building kits, where each building stands, what the land allows
//   layers/        one module per drawn layer (base, relief, sea, lakes, borders, hexes, regions, rivers, barriers, roads, trees, settlements, survey, snow, labels); later spirals add more
//   army/          the hero armies: the line they walk, turns, orders, panel (issue #219)
//   ui.ts          size toggle, counts panel, hex info card, and the tooltips on them (src/ui/tip.ts)
//
// startMapView() is the page at ?view=map. openMap() opens the same map in a box of its own for a campaign
// (src/render/campaign/, #253), which brings its own armies and buttons and can close it again.
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { MapCamera, tiltFromUrl } from './camera';
import { startArmies, type ArmiesInput, type MapArmies } from './army';
import { loadBoundaries, loadGrid, loadHeightfield, loadLakes, loadMovement, loadNetwork, loadSettlements, loadTerrain, MAP_HEX_SIZES, NETWORK_SIZE, type HexSize, type Network } from './data';
import { HEIGHT_EXAGGERATION } from './heightfield';
import { hexAt, hexCenter } from './hexmath';
import { MapInput } from './input';
import { Mist, MIST } from './mist';
import { albers, parseProj } from './projection';
import { BarrierLayer } from './layers/barriers';
import { BaseLayer } from './layers/base';
import { BorderLayer } from './layers/borders';
import { HexLayer } from './layers/hexes';
import { LabelLayer, type TownName } from './layers/labels';
import { LakeLayer, prepareLakes, type LakeShape } from './layers/lakes';
import { FACTION_COLORS, RegionLayer } from './layers/regions';
import { ReliefLayer } from './layers/relief';
import { RiverLayer } from './layers/rivers';
import { RoadLayer } from './layers/roads';
import { SeaLayer } from './layers/sea';
import { SettlementLayer } from './layers/settlements';
import { SnowLayer } from './layers/snow';
import { loadSurveys, SurveyLayer } from './layers/survey';
import { surveyRows } from './surveys';
import { riverNames } from './rivers';
import { clearKm, RADIUS, settle, type Place } from './settlements/layout';
import { townSpot, type NewTown } from './settlements/works';
import { ALL, holdingRows, type Known } from './holdings';
import { mineRadius, minesOf } from './settlements/mines';
import { harborsOf, landSite, placesOf } from './settlements/places';
import { TreeLayer, type Clear } from './layers/trees';
import { GroundSource } from './ground';
import type { MapContext } from './layers/layer';
import { MapUi } from './ui';
import { seaMask, stormHexes } from './winter-sea';
import { riverPlaces } from './river-places';
import { HEX_MILES, type FactionCode, type HexRecord, type HexTerrain, type RegionsFile } from '../../shared/hexmap';

/** Opening size: the campaign's. `?hex=15` opens another; the toggle keeps the rest for comparison. */
const DEFAULT_SIZE: HexSize = MAP_HEX_SIZES.find(s => s === HEX_MILES) ?? 10;

/** How long after its start a frame may go on with work that waits, ms. A slow phone needs about as long again to draw it. */
const WORK_MS = 12;

/** The room a settlement, mine or harbor takes: x, z, radius, km, and its hex. */
type Room = readonly [number, number, number, string];
/** Whether a spot must stay clear of trees: within about 1.3 km of a road or a river that shows, 4 km of a capital, or, once it is found, in the room of a settlement. */
function openGround(n: Network, rooms: readonly Room[]): Clear {
  const C = 1.3, cells = new Set<string>(), mark = (x: number, z: number) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) cells.add(`${Math.floor(x / C) + a},${Math.floor(z / C) + b}`); };
  const lines = [...n.roads.tracks.map(t => t.points), ...n.rivers.rivers.filter(r => r.cfs >= 400).map(r => r.points.slice(r.flow.find(f => f[1] >= 400)![0]))];
  for (const line of lines) line.forEach(([x, y], i) => {
    const [px, py] = i ? line[i - 1]! : [x, y], k = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / (C * 1000)));
    for (let s = 1; s <= k; s++) mark((px + ((x - px) * s) / k) / 1000, (py + ((y - py) * s) / k) / 1000);
  });
  for (const r of n.regions.regions) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) mark(r.xy[0] / 1000 + a * C, r.xy[1] / 1000 + b * C);
  const S = 16, near = new Map<string, Room[]>();
  for (const r of rooms) for (let a = Math.floor((r[0] - r[2]) / S); a <= Math.floor((r[0] + r[2]) / S); a++) for (let b = Math.floor((r[1] - r[2]) / S); b <= Math.floor((r[1] + r[2]) / S); b++) { const k = `${a},${b}`; near.set(k, [...(near.get(k) ?? []), r]); }
  return (x, z) => {
    if (cells.has(`${Math.floor(x / C)},${Math.floor(z / C)}`)) return true;
    const in_ = near.get(`${Math.floor(x / S)},${Math.floor(z / S)}`)?.filter(r => Math.hypot(x - r[0], z - r[1]) < r[2]).map(r => r[3]);
    return !!in_?.length && in_;
  };
}

/** Every file the map reads, decoded. A campaign keeps them, so that coming back from a battle does not load them again. */
export async function loadMapFiles(size: HexSize = DEFAULT_SIZE, exaggeration = HEIGHT_EXAGGERATION) {
  const [first, bounds, hf, lakesFile, network, networkGrid, ground, movement, networkTerrain, surveyFiles, settlementsFile] = await Promise.all([
    loadGrid(size), loadBoundaries(), loadHeightfield(exaggeration), loadLakes(), loadNetwork(), loadGrid(NETWORK_SIZE), GroundSource.load(), loadMovement(), loadTerrain(NETWORK_SIZE), loadSurveys(), loadSettlements(),
  ]);
  // Lakes carve the ground to their water level, so this runs before anything reads heights.
  const lakeShapes = prepareLakes(lakesFile, hf, 1);
  return { first, bounds, hf, lakeShapes, network, networkGrid, ground, movement, networkTerrain, surveyFiles, settlementsFile };
}
export type MapFiles = Awaited<ReturnType<typeof loadMapFiles>>;

export interface MapOptions {
  /** The box the map goes in. */ host: HTMLElement;
  files: MapFiles;
  /** The regions, each with the faction that holds it now. */ regions: RegionsFile;
  /** Who holds each town now, by town id. */ towns: Readonly<Record<string, FactionCode>>;
  /** The towns founded in this campaign and those being built, that the player knows of. */ founded?: readonly NewTown[];
  /** Who moves the armies. */ armies(i: ArmiesInput): MapArmies;
  /** Where the camera starts. */ view(): MapPlace;
}
/** What the camera looks at, km, and from how far. */
export interface MapPlace { x: number; z: number; dist: number }

export interface MapView {
  readonly camera: MapCamera;
  /** Draw again. */ redraw(): void;
  /** Regions or towns have changed hands: borders, names and buildings follow. */ setHolders(f: RegionsFile, towns: Readonly<Record<string, FactionCode>>): void;
  /** Towns founded in this campaign, and those being built (#316): these and no others. */ setFounded(list: readonly NewTown[]): void;
  /** Stop drawing and input while something covers the map. */ pause(on: boolean): void;
  /** Take the map off the page and free it. */ close(): void;
}

/** Make the map as high as the part of the page that can be seen. Not while the page is zoomed into, when that is only a corner of it. */
export function fitVisible(root: HTMLElement, v: Pick<VisualViewport, 'height' | 'offsetTop' | 'scale'> | null = window.visualViewport): void {
  if (!v || Math.abs(v.scale - 1) > 0.02) return;
  root.style.setProperty('--seen', `${v.height}px`); root.style.setProperty('--seen-top', `${v.offsetTop}px`);
}

export async function startMapView(): Promise<void> { await openMap(); }

export async function openMap(o?: MapOptions): Promise<MapView> {
  const touch = matchMedia('(pointer: coarse)').matches;
  const ui = new MapUi(touch, o?.host);
  const end = new AbortController(), gone = end.signal;
  fitVisible(ui.root);
  const small = Math.min(window.innerWidth, window.innerHeight) < 500;

  let engine: Engine;
  try {
    engine = new Engine(ui.canvas, true, { stencil: true, antialias: true, preserveDrawingBuffer: true, loseContextOnDispose: true }, true);
  } catch (e) { ui.setLoading('WebGL is not available on this device.'); throw e; }
  engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, small ? 2 : 1.75));
  const scene = new Scene(engine);
  scene.clearColor = new Color4(MIST[0] / 255, MIST[1] / 255, MIST[2] / 255, 1); // the sky is mist too
  scene.skipPointerMovePicking = true;
  scene.autoClear = true;

  const params = new URLSearchParams(o ? '' : location.search);
  const startSize = MAP_HEX_SIZES.find(s => String(s) === params.get('hex')) ?? DEFAULT_SIZE;
  const exagParam = Number(params.get('exag'));
  const exaggeration = params.get('exag') && Number.isFinite(exagParam) ? Math.min(40, Math.max(0, exagParam)) : HEIGHT_EXAGGERATION;
  const { first, bounds, hf, lakeShapes, network: found, networkGrid, ground, movement, networkTerrain, surveyFiles, settlementsFile } = o?.files ?? await loadMapFiles(startSize, exaggeration);
  const network = o ? { ...found, regions: o.regions } : found;
  const project = albers(parseProj(first.meta.projection));
  const toWorld = (lon: number, lat: number): [number, number] => { const [x, y] = project(lon, lat); return [x / 1000, y / 1000]; };
  /** Land, also beyond the heightmap: the coast runs on there as it leaves it, but north of it everything behind the coast is land. */
  const isLand = (x: number, z: number): boolean => { const e = hf.cellKm, i = Math.min(hf.east - e, Math.max(hf.west + e, x)); return z > hf.north ? x > northCoast : !hf.isSea(i, Math.max(hf.south + e, z)); };
  let northCoast = hf.west; while (northCoast < hf.east && hf.isSea(northCoast + hf.cellKm / 2, hf.north - hf.cellKm)) northCoast += hf.cellKm;
  const mist = new Mist(new Set(networkGrid.hexes.map(h => h.id)), networkGrid.meta.radiusM, { minX: hf.west, maxX: hf.east, minZ: hf.south, maxZ: hf.north }, isLand), { rect } = mist;
  ground.paced = true;
  const ctx: MapContext = { scene, toWorld, rect, small, groundY: (x, z) => hf.yAt(x, z), metresAt: (x, z) => hf.metresAt(x, z), isSea: (x, z) => hf.isSea(x, z) };

  const camera = new MapCamera(scene, ui.canvas, tiltFromUrl(o ? '' : location.search));
  const setInsets = () => { camera.insets = { top: ui.barBottom() + 6, bottom: 10 }; };
  setInsets();
  let dirty = true;
  const fadeHexes = () => {
    const span = Math.log(camera.maxDist / camera.minDist);
    const out = span > 0 ? Math.log(camera.dist / camera.minDist) / span : 1;
    hexes?.setZoomFade(out);
    roads?.setZoom(out);
    rivers?.setZoom(out);
    barriers?.setZoom(out);
    const h = ui.canvas.clientHeight, focal = h / (2 * Math.tan(camera.cam.fov / 2)), seen = camera.footprint();
    relief?.setView(camera.cam.position, focal, 1 / engine.getHardwareScalingLevel(), seen);
    trees?.setView(camera.cam.position, seen);
    towns?.setView(camera.cam.position, camera.dist, (focal / camera.dist) * (small ? 1.35 : 1), seen);
  };
  let relief: ReliefLayer | null = null;
  let roads: RoadLayer | null = null;
  let rivers: RiverLayer | null = null;
  let barriers: BarrierLayer | null = null;
  let trees: TreeLayer | null = null;
  let towns: SettlementLayer | null = null;
  /** The camera has moved, so what each layer shows is asked once more before the frame is drawn, however often it moved. */
  let moved = false;
  camera.onChange = () => { dirty = true; moved = true; };
  const look = (): void => { moved = false; fadeHexes(); };
  /**
   * What takes long is done in steps, a few milliseconds in each frame, so that no zoom and no far march makes the map
   * stand still (#319). What he looks at comes first. True when the view has changed.
   */
  const work = (until: number): boolean => {
    let changed = false;
    do {
      const next = [ground, relief, ...(rivers?.wanted ? [rivers] : []), towns, trees, rivers].find(x => x?.busy);
      if (!next) break;
      if (next.step()) { changed = true; if (next === towns) moved = true; }
    } while (performance.now() < until);
    return changed;
  };

  // The flat base sits below the lowest ground (Death Valley), so it only shows past the relief's edge.
  new BaseLayer(ctx, bounds, mist, hf.minY - 2);
  relief = new ReliefLayer(ctx, hf, ground, mist);
  // Lakes are painted into the ground at 125 m a pixel; the layer stays for finding the lake under the pointer.
  const lakes = new LakeLayer(ctx, lakeShapes, exaggeration);
  lakes.setVisible(false);
  new BorderLayer(ctx, bounds);
  // Trial: `?border=flat` draws the flat lines instead of the blade, `?border=<km>` moves the blade's top.
  const border = params.get('border'), bladeKm = Number(border);
  const bladeTop = border === 'flat' ? null : border && bladeKm > 0 ? Math.min(100, bladeKm) : undefined;
  let regions = new RegionLayer(ctx, networkGrid, network.regions, bladeTop);
  rivers = new RiverLayer(ctx, network.rivers, network.riverHexes.meta.bigCfs, (x, z) => hf.isSea(x, z) || !!lakes.lakeAt(x, z));
  barriers = new BarrierLayer(ctx, network.riverHexes.blocked, networkGrid.meta.radiusM / 1000);
  roads = new RoadLayer(ctx, network.roads);
  const site = landSite(ctx.groundY, (x, z) => ground.isWater(x, z) || hf.isSea(x, z), network.roads, network.rivers);
  /** Whether a point lies in the same hex as a place: what is drawn stays in the hex whose card names it. */
  const sameHex = (p: { x: number; z: number }) => { const R = networkGrid.meta.radiusM, home = hexAt(p.x * 1000, p.z * 1000, R).join(); return (x: number, z: number) => hexAt(x * 1000, z * 1000, R).join() === home; };
  /** Capitals, towns and villages in the style of whoever holds them. A town may be held by another faction than its region. */
  const placesNow = (f: RegionsFile, held?: Readonly<Record<string, FactionCode>>) => (settlementsFile ? placesOf(settlementsFile, f, networkGrid.meta.radiusM) : []).map(p => { const by = p.id.startsWith('town:') ? held?.[p.id.slice(5)] : undefined; return by ? { ...p, style: by } : p; });
  const places = placesNow(network.regions, o?.towns).map(p => settle(p, site, sameHex(p)));
  towns = new SettlementLayer(ctx, places, site, settlementsFile && movement ? harborsOf(movement.harbors, network.regions, settlementsFile.towns) : [], settlementsFile ? minesOf(surveyFiles.resources?.ores ?? [], network.regions, settlementsFile.towns, places) : [], sameHex);
  trees = new TreeLayer(ctx, ground, hf.west, hf.north, openGround(network, [...places.flatMap(p => (p.village ? [[p.x, p.z, clearKm(p), p.hex!]] : [[p.x, p.z, clearKm(p), p.hex!], [p.x, p.z - clearKm(p), 0.7 * clearKm(p), p.hex!]]) as Room[]), ...towns.ports.map((p): Room => [p.at.x, p.at.z, p.h.quality === 'poor' ? 2 : 3.2, p.h.hex!]), ...towns.mines.flatMap((m): Room[] => [[m.x, m.z, mineRadius(m) + 0.7, m.hex!], [m.x, m.z - 1.6 * mineRadius(m), mineRadius(m), m.hex!]])]));
  const labels = new LabelLayer(ctx, ui.root, camera, network.peaks.peaks, network.regions.regions, network.regions.candidates, { names: riverNames(network.rivers.rivers, 260), crossings: network.riverHexes.crossings });
  let quays: (readonly [number, number])[] = [];
  const capitalPlaces = new Map(places.filter(p => p.id.startsWith('capital:')).map(p => [p.id.slice(8), p]));
  const townNames = (settlementsFile?.towns ?? []).flatMap(t => { const p = places.find(q => q.id === `town:${t.id}`); return p ? [{ id: p.id, hex: t.hex, name: t.name, x: p.x, z: p.z, edge: () => (size === NETWORK_SIZE ? towns?.radius(p) ?? 0 : 0) }] : []; });
  labels.edge = id => { const p = capitalPlaces.get(id); return p && size === NETWORK_SIZE ? towns?.radius(p) ?? 0 : 0; };
  surveyFiles.movement = movement;
  const cardRows = surveyRows(surveyFiles), rowsWith = (list: readonly NewTown[]) => holdingRows({ ...surveyFiles, settlements: settlementsFile, regions: network.regions, founded: list });
  let holdings = rowsWith([]);
  // The Survey menu's marks go where the mines are drawn, a few km from their points at most.
  const drawn = new Map(towns.mines.map(m => [m.id, m])), res = surveyFiles.resources;
  const survey = new SurveyLayer(ctx, ui.root, camera, res ? { ...surveyFiles, resources: { ...res, ores: res.ores.map(o => { const d = drawn.get(o.id); return d ? { ...o, xy: [d.x * 1000, d.z * 1000] as [number, number] } : o; }) } } : surveyFiles, networkGrid.meta.radiusM);
  survey.onChange = () => { dirty = true; };
  /**
   * Whether a hex has been seen, for everything that must not give a town, village, mine or harbor away (#287).
   * The open map shows all of them. In a campaign none shows until the armies have said what the player knows.
   */
  let known: Known = o ? () => false : ALL;
  const showKnown = () => {
    towns?.setKnown(known); trees?.setKnown(known); if (o) survey.setKnown(known);
    labels.setTowns([...newNames, ...townNames].filter(t => known(t.hex!)));
    const { ports, mines } = towns!.sites();
    quays = [...ports.map(p => [p.at.x + p.at.dx, p.at.z + p.at.dz] as const), ...mines.flatMap(m => [-0.6, 0, 0.6].map(k => [m.x + k * mineRadius(m), m.z] as const))];
  };
  /**
   * The towns of this campaign (#316) are in no file. What the files say stays as it is, and these come on top of it wherever
   * the map reads towns: drawing, names, trees, the card of a hex and the look of their harbors.
   */
  let newTowns: readonly NewTown[] = [];
  let newNames: readonly TownName[] = [];
  const spots = new Map<string, readonly [number, number]>(), made = new Map<string, { key: string; p: Place; n: TownName }>(), felled = new Map<string, readonly [number, number, number]>();
  const styles = (f: RegionsFile) => (settlementsFile && movement ? harborsOf(movement.harbors, f, settlementsFile.towns, newTowns) : []);
  const spotOf = (t: NewTown): readonly [number, number] => {
    let s = spots.get(t.id);
    if (!s) {
      const quay = towns!.ports.find(p => p.h.id === t.id)?.at, h = movement?.harbors.find(x => x.id === t.id), at: [number, number] = quay ? [quay.x, quay.z] : h ? [h.xy[0] / 1000, h.xy[1] / 1000] : [0, 0], R = networkGrid.meta.radiusM;
      s = townSpot(at, site, (x, z) => hexAt(x * 1000, z * 1000, R).join() === t.hex, [...places.map(p => [p.x, p.z, clearKm(p) - 0.8] as const), ...towns!.mines.map(m => [m.x, m.z, mineRadius(m)] as const)]);
      spots.set(t.id, s);
    }
    return s;
  };
  const setFounded = (list: readonly NewTown[]): void => {
    newTowns = list;
    const now = list.map(t => {
      const key = JSON.stringify(t), have = made.get(t.id);
      if (have?.key === key) return have;
      const [x, z] = spotOf(t), color = FACTION_COLORS[t.by], works = t.burnt ? { turns: t.turns ?? 1, burnt: true as const } : t.turns === undefined ? undefined : { turns: t.turns };
      const [cx, cz] = hexCenter(...(t.hex.split(',').map(Number) as [number, number]), networkGrid.meta.radiusM);
      const p: Place = { post: [cx / 1000, cz / 1000], id: `town:${t.id}`, x, z, size: t.size, style: t.by, hex: t.hex, founded: true, color, ...(works && { works }) };
      const n: TownName = { founded: true, id: p.id, hex: t.hex, name: t.name, x, z, edge: () => (size === NETWORK_SIZE ? towns?.radius(p) ?? 0 : 0), ...(works && { building: { color, says: t.burnt ? 'destroyed' : t.turns === 1 ? '1 turn' : `${t.turns} turns` } }) };
      felled.set(t.id, [x, z, RADIUS[t.size] + 1.3]);
      const one = { key, p, n };
      made.set(t.id, one);
      return one;
    });
    towns?.setFresh(now.map(o => o.p)); newNames = now.map(o => o.n);
    towns?.restyle(new Map(styles(regionsNow).map(h => [h.id, h.style])));
    trees?.setCut([...felled.values()]);
    holdings = rowsWith(list);
    showKnown();
    moved = dirty = true;
  };
  let regionsNow = network.regions;
  if (o?.founded?.length) setFounded(o.founded); else showKnown();
  let seen: ReadonlySet<string> = new Set();
  let armies: MapArmies | null = null;
  // Regions and roads are built on the campaign's hexes, so other sizes hide them.
  let regionsOn = true, roadsOn = true, riversOn = true, barriersOn = false;
  const showNetwork = () => {
    const on = size === NETWORK_SIZE;
    regions.setVisible(on && regionsOn); labels.setCapitals(on && regionsOn); roads?.setVisible(on && roadsOn);
    survey.setVisible(on);
    barriers?.setVisible(on && barriersOn);
    rivers?.setVisible(riversOn); labels.setRivers(riversOn, on);
    armies?.setVisible(on);
    towns?.setVisible(on);
    fadeHexes();
    dirty = true;
  };
  ui.onRegions = on => { regionsOn = on; showNetwork(); };
  ui.onBarriers = on => { barriersOn = on; showNetwork(); };
  ui.onRivers = on => { riversOn = on; showNetwork(); };
  ui.onRoads = on => { roadsOn = on; showNetwork(); };
  const roadNames = new Map<string, string[]>(); // hex id -> the roads through it, by their capitals' names
  const capName = new Map(network.regions.regions.map(r => [r.id, r.name]));
  for (const r of network.roads.roads) for (const h of r.hexes) roadNames.set(h, [...(roadNames.get(h) ?? []), `${capName.get(r.from) ?? r.from} to ${capName.get(r.to) ?? r.to}`]);
  const ferryAt = new Map<string, string>();
  for (const r of network.roads.roads) for (const f of r.ferries ?? []) ferryAt.set(f.hex, f.name ?? 'Crossing');
  const riverAt = riverPlaces(network.riverHexes);
  const peakAt = new Map<string, string[]>();
  for (const p of network.peaks.peaks) {
    const [q, r] = hexAt(p.xy[0], p.xy[1], networkGrid.meta.radiusM), id = `${q},${r}`;
    peakAt.set(id, [...(peakAt.get(id) ?? []), `${p.name}, ${p.elevFt.toLocaleString('en-US')} ft`]);
  }
  ui.onLabels = on => { labels.setVisible(on); };
  ui.onWalls = on => { relief?.setWalls(on); dirty = true; };

  let hexes: HexLayer | null = null;
  let size: HexSize = startSize;
  let pinned: HexRecord | undefined;
  let hovered: HexRecord | undefined;
  let pinnedLake: LakeShape | undefined, hoveredLake: LakeShape | undefined;
  let terrainById = new Map<string, HexTerrain>();
  const refreshInfo = () => {
    const h = pinned ?? hovered, lake = pinned ? pinnedLake : hoveredLake;
    const place = h && size === NETWORK_SIZE ? { region: regions.at(h.id), roads: roadNames.get(h.id), peaks: peakAt.get(h.id), ferry: ferryAt.get(h.id), river: riverAt.get(h.id), holdings: holdings(h.id, known), sight: armies?.sightOf?.(h.id), held: armies?.rowsOf?.(h.id), more: cardRows(h.id, known) } : undefined;
    ui.showHex(h, !!pinned, h && terrainById.get(h.id), lake?.rec, place);
  };

  const showGrid = async (s: HexSize) => {
    size = s;
    ui.setSize(s);
    const [grid, terrain] = await Promise.all([loadGrid(s), loadTerrain(s)]);
    if (size !== s) return; // a newer pick arrived while this one loaded
    if (terrain.hexes.length !== grid.hexes.length) console.warn(`map: terrain-${s}mi.json has ${terrain.hexes.length} hexes, the grid ${grid.hexes.length}`);
    terrainById = new Map(terrain.hexes.map(t => [t.id, t]));
    relief?.setTerrain(grid, terrain);
    showNetwork();
    const keepView = hexes !== null;
    hexes?.dispose();
    hexes = new HexLayer(ctx, grid); hexes.setWinter(winter && !!sea);
    // Keep a pinned hex's place: re-pin whichever hex of the new grid covers its centre.
    if (pinned) { const [x, z] = toWorld(pinned.lon, pinned.lat); pinned = hexes.hexAtWorld(x, z); }
    hovered = undefined;
    hexes.setSelected(pinned);
    refreshInfo();
    ui.setCounts(s, grid.meta.counts, grid.meta.hexSqMi);
    const pad = 60;
    camera.setLimits({ minX: hexes.bounds.minX - pad, maxX: hexes.bounds.maxX + pad, minZ: hexes.bounds.minZ - pad, maxZ: hexes.bounds.maxZ + pad }, hexes.spacingKm);
    if (!keepView) camera.fit();
    fadeHexes();
    if (!o) {
      const u = new URL(location.href);
      u.searchParams.set('hex', String(s));
      history.replaceState(null, '', u);
    }
    dirty = true;
  };
  ui.onSize = s => { void showGrid(s); };

  const under = (px: number, py: number, finger = false) => {
    const g = camera.pickAt(px, py, hf), flag = labels.flagAt(px, py, finger);
    if (flag && hexes) return { hex: hexes.get(flag.hex), lake: undefined }; // it stands for its town, and from far off it rises over the next hexes
    return { hex: g && hexes ? hexes.hexAtWorld(g.x, g.z) : undefined, lake: g ? lakes.lakeAt(g.x, g.z) : undefined };
  };
  /** A place is picked, so its card stays up, or none is any more. */
  const pin = (id: string | undefined): void => { pinned = id ? hexes?.get(id) : undefined; pinnedLake = undefined; hexes?.setSelected(pinned); refreshInfo(); dirty = true; };
  let sea: SeaLayer | null = null, winter = false;
  /** The winter sea, made when it is first winter. */
  const winterSea = (): void => {
    if (sea || !movement || gone.aborted) return;
    sea = new SeaLayer(ctx, seaMask(stormHexes(movement, network.regions), new Set(networkGrid.hexes.map(h => h.id)), networkGrid.meta.radiusM, isLand, (x, z) => mist.at(x, z), small ? 2 : 1));
  };
  const snowPasses = movement?.snow ?? [], snow = new SnowLayer(ctx, snowPasses, networkGrid.meta.radiusM), shut = new Set(snowPasses.map(p => p.name));
  armies = (o?.armies ?? startArmies)({
    ctx, camera, root: ui.root, touch, small, grid: networkGrid, network, terrain: networkTerrain, movement,
    isLand: (x, z) => !hf.isSea(x, z) && !lakes.lakeAt(x, z), lakeAt: (x, z) => lakes.lakeAt(x, z)?.rec.name ?? (lakes.lakeAt(x, z) ? 'A lake' : undefined),
    beside: (x, z) => towns?.beside(x, z) ?? [x, z],
    mark: id => { hexes?.setHover(id ? hexes.get(id) : undefined); dirty = true; },
    onSeason: s => { snow.setWinter(s === 'winter'); if (s === 'winter') winterSea(); sea?.setWinter(s === 'winter'); winter = s === 'winter'; hexes?.setWinter(winter && !!sea); labels.setSnow(s === 'winter' ? shut : new Set()); dirty = true; },
    onSight: now => {
      // He never forgets ground, so more hexes is the only way it can change.
      if (now !== seen && now.size !== seen.size) { known = h => now.has(h); showKnown(); moved = true; }
      seen = now;
      refreshInfo(); dirty = true;
    },
    onPlaces: marks => { labels.setPlaces(marks); refreshInfo(); dirty = true; },
    pin: id => pin(id),
    flagAt: (x, y, finger) => labels.flagAt(x, y, finger),
    ...(o && { water: { wet: (x: number, z: number) => hf.isSea(x, z) || ground.isWater(x, z), rivers: network.riverHexes.navigable ?? [], ports: towns.ports.flatMap(p => (p.h.hex ? [{ id: p.h.id, hex: p.h.hex, ...p.at }] : [])) } }),
    gone,
  });
  const input = new MapInput(ui.canvas, camera, {
    panned: () => armies?.released(),
    hover: (px, py) => {
      const { hex: h, lake } = under(px, py);
      ui.canvas.style.cursor = armies?.hover(px, py, h) ? 'pointer' : '';
      if (h === hovered && lake === hoveredLake) return;
      hovered = h; hoveredLake = lake;
      hexes?.setHover(h);
      refreshInfo();
      dirty = true;
    },
    hoverEnd: () => { armies?.hoverEnd(); hovered = undefined; hoveredLake = undefined; hexes?.setHover(undefined); refreshInfo(); dirty = true; },
    hold: (px, py, finger) => { const done = !!armies?.hold?.(px, py, finger); if (done) dirty = true; return done; },
    tap: (px, py, finger) => {
      const { hex: h, lake } = under(px, py, finger), mine = armies?.tap(px, py, h, finger);
      if (mine) { pin(armies?.pinned); return; }
      // Tapping the pinned hex again unpins it, unless the tap moved onto a different lake.
      pinned = h && (h !== pinned || lake !== pinnedLake) ? h : undefined;
      pinnedLake = pinned ? lake : undefined;
      hexes?.setSelected(pinned);
      refreshInfo();
      dirty = true;
    },
  }, gone);

  await showGrid(startSize);
  if (o) { const v = o.view(); camera.tx = v.x; camera.tz = v.z; camera.dist = v.dist; camera.apply(); }
  look(); rivers.finish();
  ui.setLoading(null);
  ui.canvas.focus({ preventScroll: true });
  void armies.load();

  const onResize = () => {
    fitVisible(ui.root);
    engine.resize();
    camera.measure();
    setInsets();
    if (hexes) camera.setLimits({ minX: hexes.bounds.minX - 60, maxX: hexes.bounds.maxX + 60, minZ: hexes.bounds.minZ - 60, maxZ: hexes.bounds.maxZ + 60 }, hexes.spacingKm);
    dirty = true;
  };
  window.addEventListener('resize', onResize, { signal: gone });
  // Safari's bars: they cover part of the page, or give it back, without a word to the page itself (#303).
  window.visualViewport?.addEventListener('resize', onResize, { signal: gone });
  window.addEventListener('orientationchange', () => setTimeout(() => { if (!gone.aborted) onResize(); }, 200), { signal: gone });

  // Draw only when something changed, to spare the phone's battery while the map sits still.
  let last = performance.now(), paused = false, lastDrawn = last, unready = true;
  const draw = (): void => { const now = performance.now(); sea?.tick((now - lastDrawn) / 1000, camera.dist); lastDrawn = now; scene.render(); };
  const frame = (): void => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    camera.measure();
    input.update(dt);
    const went = armies?.update(dt);
    if (went === 'move') dirty = true;
    const film = armies?.film ?? 0;
    hexes?.setBare(film > 0.4);
    if (moved) look();
    if (work(Math.max(now + WORK_MS, performance.now() + 2))) dirty = true;
    // Shaders compile in the background; keep drawing until every mesh is ready.
    if (!dirty && unready) { unready = !scene.isReady(); dirty = unready; }
    if (!dirty) { if (went === 'wave') draw(); return; } // only the banners and the sea stir
    if (moved) look();
    armies?.pose(went === 'move' ? 0 : dt);
    dirty = false; unready = true;
    draw();
    armies?.overlay(); // the tags first, so that the names keep clear of them
    if (armies) { labels.armies = armies.standing(); labels.keepClear = armies.boxes(); }
    labels.quays = towns && towns.view >= 0 && size === NETWORK_SIZE ? quays : [];
    if (film < 1) labels.update(); // no name is shown in a film
    survey.update();
  };
  engine.runRenderLoop(frame);

  // For QA scripts: the camera and current state, read-only by convention. The page of a campaign is public, so
  // what holds places the player has not found is there only on the open map, in the dev server and in a QA build.
  const all = !o || import.meta.env.MODE !== 'production' ? { towns, places, trees, labels, setFounded } : {};
  (window as unknown as { __map: unknown }).__map = { ...all, camera, pick: (px: number, py: number) => camera.pickAt(px, py, hf), armies: armies.qa, survey: (id: Parameters<SurveyLayer['show']>[0]) => survey.show(id), exaggeration, toWorld, get size() { return size; }, get pinned() { return pinned; }, get pinnedLake() { return pinnedLake?.rec.id; }, lakeTriangles: lakes.triangles, /** Ground in the window within 300 km that lacks its close-up picture, by picking a grid of screen points. */
    unsharp: () => {
      const out = { n: 0, bad: 0, near: Infinity }, w = ui.canvas.clientWidth, h = ui.canvas.clientHeight, e = camera.cam.position;
      for (let j = 0; j <= 16; j++) for (let i = 0; i <= 16; i++) {
        const g = camera.pickAt((w * i) / 16, (h * j) / 16, hf), d = g ? Math.hypot(g.x - e.x, g.z - e.z) : Infinity;
        if (!g || d > 300) continue;
        out.n++;
        if (!relief?.sharpAt(g.x, g.z)) { out.bad++; out.near = Math.min(out.near, Math.round(d)); }
      }
      return out;
    }, get detail() { return { ...relief?.detail, trees: trees?.count, sea: !!sea, buildings: towns?.count }; }, lakes, groundY: ctx.groundY, lakeLevels: () => lakeShapes.map(s => [s.rec.id, s.levelM]), ready: true };
  return {
    camera,
    redraw() { dirty = true; },
    setHolders(f, held) {
      regions.dispose(); regions = new RegionLayer(ctx, networkGrid, f, bladeTop); labels.setOwners(f.regions);
      const now = placesNow(f, held);
      regionsNow = f;
      towns?.restyle(new Map([...now, ...(settlementsFile ? [...styles(f), ...minesOf(surveyFiles.resources?.ores ?? [], f, settlementsFile.towns, now)] : [])].map(x => [x.id, x.style])));
      showNetwork(); refreshInfo();
    },
    setFounded(list) { setFounded(list); refreshInfo(); },
    pause(on) {
      if (on === paused || gone.aborted) return;
      paused = on; input.enabled = !on;
      if (on) engine.stopRenderLoop(frame); else { last = performance.now(); onResize(); engine.runRenderLoop(frame); }
    },
    close() {
      if (gone.aborted) return;
      end.abort();
      delete (window as unknown as { __map?: unknown }).__map;
      trees?.dispose(); // forests may still be on their way
      engine.dispose(); // and with it the scene, its meshes, textures and listeners
      ground.forget();
      ui.root.remove();
    },
  };
}
