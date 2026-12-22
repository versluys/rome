// Turns the hex edges between two regions into natural-looking border lines (Eric, Dec 21: borders
// may follow the hexes only roughly; the hexes are for movement). Edges are joined into chains that
// end where three regions, or two regions and the coast, meet. Those ends stay put, so borders still
// meet cleanly, and everything between is rounded off.

export type Pt = [number, number];
export interface Edge { a: Pt; b: Pt; /** Holder ids left and right of a to b. */ left: string; right: string }
export interface Chain { line: Pt[]; left: string; right: string }

const key = (p: Pt) => `${Math.round(p[0] * 20)},${Math.round(p[1] * 20)}`;

/** Join edges with the same two holders end to end. */
export function chainEdges(edges: readonly Edge[]): Chain[] {
  // Point every edge the same way round: the smaller holder id on the left.
  const es = edges.map(e => (e.left < e.right ? e : { a: e.b, b: e.a, left: e.right, right: e.left }));
  const count = new Map<string, number>(), from = new Map<string, Edge>(), into = new Set<string>();
  const pair = (e: Edge, p: Pt) => `${e.left}|${e.right}|${key(p)}`;
  for (const e of es) {
    for (const p of [e.a, e.b]) count.set(key(p), (count.get(key(p)) ?? 0) + 1);
    from.set(pair(e, e.a), e); into.add(pair(e, e.b));
  }
  const used = new Set<Edge>(), out: Chain[] = [];
  const walk = (start: Edge) => {
    const line: Pt[] = [start.a];
    let e: Edge | undefined = start;
    while (e && !used.has(e)) {
      used.add(e);
      line.push(e.b);
      if (count.get(key(e.b)) !== 2) break;
      e = from.get(pair(e, e.b));
    }
    out.push({ line, left: start.left, right: start.right });
  };
  for (const e of es) if (!used.has(e) && (count.get(key(e.a)) !== 2 || !into.has(pair(e, e.a)))) walk(e);
  for (const e of es) if (!used.has(e)) walk(e); // closed rings
  return out;
}

/** Round a line off: average neighbours `passes` times with the ends fixed, then cut it into even short pieces. */
export function soften(line: readonly Pt[], passes: number, stepKm: number): Pt[] {
  let p: Pt[] = line.map(q => [q[0], q[1]]);
  // Halve the edges first, so a short chain has points to move.
  p = p.flatMap((q, i): Pt[] => (i ? [[(p[i - 1]![0] + q[0]) / 2, (p[i - 1]![1] + q[1]) / 2], q] : [q]));
  const ring = p.length > 3 && key(p[0]!) === key(p[p.length - 1]!);
  for (let k = 0; k < passes; k++) {
    p = p.map((q, i): Pt => {
      if (!ring && (i === 0 || i === p.length - 1)) return q;
      const a = p[i === 0 ? p.length - 2 : i - 1]!, b = p[i === p.length - 1 ? 1 : i + 1]!;
      return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4];
    });
  }
  // Catmull-Rom through the averaged points, so no corner shows close in.
  const out: Pt[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const p1 = p[i]!, p2 = p[i + 1]!, p0 = p[i - 1] ?? p1, p3 = p[i + 2] ?? p2;
    const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / stepKm));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const c = (d: 0 | 1) => 0.5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t3);
      out.push([c(0), c(1)]);
    }
  }
  out.push(p[p.length - 1]!);
  return out;
}

/** The parts of a line on land. Water narrower than `bridgeKm` (a river mouth, a slough) does not break it. */
export function onLand(line: readonly Pt[], isSea: (x: number, z: number) => boolean, bridgeKm: number): Pt[][] {
  const out: Pt[][] = [];
  let run: Pt[] = [], wet: Pt[] = [], wetKm = 0;
  for (const p of line) {
    if (isSea(p[0], p[1])) {
      const q = wet[wet.length - 1] ?? run[run.length - 1] ?? p;
      wetKm += Math.hypot(p[0] - q[0], p[1] - q[1]);
      wet.push(p);
      continue;
    }
    if (run.length && wetKm <= bridgeKm) run.push(...wet); else { if (run.length > 1) out.push(run); run = []; }
    wet = []; wetKm = 0;
    run.push(p);
  }
  if (run.length > 1) out.push(run);
  return out;
}
