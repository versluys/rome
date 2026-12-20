// A small TopoJSON reader (the compact boundary format us-atlas and sane-topojson ship), enough for
// polygons and their shared arcs. Shared arcs are how the border layer tells a state line (used by
// two states) from a coast or national border (used by one).

export type Pt = [number, number];
export type Ring = Pt[];

interface TopoGeometry { type: string; id?: string | number; properties?: { name?: string }; arcs?: unknown }
export interface Topology {
  type: 'Topology';
  transform?: { scale: [number, number]; translate: [number, number] };
  arcs: number[][][];
  objects: Record<string, { type: string; geometries: TopoGeometry[] }>;
}

export interface TopoFeature {
  id: string;
  name: string;
  /** Polygons, each a list of rings (outer first) in longitude, latitude. */
  polygons: Ring[][];
  /** Every arc index the feature uses (non-negative). */
  arcs: number[];
}

/** All arcs in degrees, undoing quantization and delta encoding. */
export function decodeArcs(topo: Topology): Ring[] {
  const t = topo.transform;
  return topo.arcs.map(arc => {
    let x = 0, y = 0;
    return arc.map(([a, b]) => {
      if (t) { x += a!; y += b!; return [x * t.scale[0] + t.translate[0], y * t.scale[1] + t.translate[1]] as Pt; }
      return [a!, b!] as Pt;
    });
  });
}

const arcIndex = (i: number) => (i < 0 ? ~i : i);

function ringFromArcs(ids: number[], arcs: Ring[]): Ring {
  const ring: Ring = [];
  for (const id of ids) {
    const a = arcs[arcIndex(id)]!;
    const pts = id < 0 ? a.slice().reverse() : a;
    ring.push(...(ring.length ? pts.slice(1) : pts));
  }
  return ring;
}

export function decodeTopo(topo: Topology, object: string, arcs = decodeArcs(topo)): TopoFeature[] {
  const obj = topo.objects[object];
  if (!obj) throw new Error(`map: no object ${object} in topology`);
  const out: TopoFeature[] = [];
  for (const g of obj.geometries) {
    let polys: number[][][];
    if (g.type === 'Polygon') polys = [g.arcs as number[][]];
    else if (g.type === 'MultiPolygon') polys = g.arcs as number[][][];
    else continue;
    const used = new Set<number>();
    for (const p of polys) for (const r of p) for (const i of r) used.add(arcIndex(i));
    out.push({
      id: String(g.id ?? ''),
      name: g.properties?.name ?? '',
      polygons: polys.map(p => p.map(r => ringFromArcs(r, arcs))),
      arcs: [...used],
    });
  }
  return out;
}
