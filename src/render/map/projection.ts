// Albers equal-area conic on an ellipsoid (Snyder, "Map Projections: A Working Manual", 1987,
// pp. 101-102), for the PROJ string in a hex file's meta.projection. The pipeline projects with
// pyproj; this hand-written version matches it to well under a metre on the five-state map, so
// geography drawn here lines up with the hex grid without shipping a projection library.

export interface AlbersParams {
  lat0: number; lon0: number; lat1: number; lat2: number;
  x0: number; y0: number;
  /** Semi-major axis (m) and inverse flattening. */
  a: number; rf: number;
}

const ELLIPSOIDS: Record<string, { a: number; rf: number }> = {
  GRS80: { a: 6378137, rf: 298.257222101 },
  WGS84: { a: 6378137, rf: 298.257223563 },
};

/** Read an Albers (`+proj=aea`) PROJ string. Throws on anything else, so a changed projection is caught early. */
export function parseProj(proj: string): AlbersParams {
  const kv: Record<string, string> = {};
  for (const part of proj.trim().split(/\s+/)) {
    const m = /^\+([a-z_0-9]+)(?:=(.*))?$/.exec(part);
    if (m) kv[m[1]!] = m[2] ?? '';
  }
  if (kv.proj !== 'aea') throw new Error(`map: unsupported projection ${proj}`);
  const ell = ELLIPSOIDS[kv.ellps ?? 'GRS80'];
  if (!ell) throw new Error(`map: unsupported ellipsoid ${kv.ellps}`);
  const num = (k: string, d: number) => (kv[k] !== undefined ? Number(kv[k]) : d);
  return { lat0: num('lat_0', 0), lon0: num('lon_0', 0), lat1: num('lat_1', 0), lat2: num('lat_2', 0), x0: num('x_0', 0), y0: num('y_0', 0), ...ell };
}

/** A projector: longitude and latitude in degrees to metres east and north of the origin. */
export type Project = (lon: number, lat: number) => [number, number];

export function albers(p: AlbersParams): Project {
  const D = Math.PI / 180;
  const f = 1 / p.rf, e2 = 2 * f - f * f, e = Math.sqrt(e2);
  const q = (phi: number) => {
    const s = Math.sin(phi);
    return (1 - e2) * (s / (1 - e2 * s * s) - (1 / (2 * e)) * Math.log((1 - e * s) / (1 + e * s)));
  };
  const m = (phi: number) => { const s = Math.sin(phi); return Math.cos(phi) / Math.sqrt(1 - e2 * s * s); };
  const m1 = m(p.lat1 * D), m2 = m(p.lat2 * D), q1 = q(p.lat1 * D), q2 = q(p.lat2 * D);
  const n = p.lat1 === p.lat2 ? Math.sin(p.lat1 * D) : (m1 * m1 - m2 * m2) / (q2 - q1);
  const C = m1 * m1 + n * q1;
  const rho0 = (p.a * Math.sqrt(C - n * q(p.lat0 * D))) / n;
  return (lon, lat) => {
    const rho = (p.a * Math.sqrt(C - n * q(lat * D))) / n;
    const theta = n * (lon - p.lon0) * D;
    return [p.x0 + rho * Math.sin(theta), p.y0 + rho0 - rho * Math.cos(theta)];
  };
}
