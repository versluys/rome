// Builds docs/map/index.html: a low-res reference map of the five-state campaign.
//
//   node scripts/map/build.mjs        (or: npm run map:build)
//
// Inputs:
// - State outlines: us-atlas (U.S. Census Bureau cartographic boundaries, TopoJSON).
// - Rivers, lakes, Canada and Mexico: sane-topojson (Natural Earth 1:50m, TopoJSON).
// - Ranges, passes, cities, homelands, overrides, ores: scripts/map/features.mjs (hand-placed).
// - Regions (optional): lore/pitches/2026-12-05-regions.json, the Storyteller's pitch.
//   Without it the Regions layer stays hidden. See docs/map/README.md.
//
// The output is one self-contained HTML page with all data inlined.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { feature } from "topojson-client";
import * as F from "./features.mjs";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = join(ROOT, "docs", "map", "index.html");
const REGIONS_FILE = join(ROOT, "lore", "pitches", "2026-12-05-regions.json");

// Projection: equirectangular with longitude scaled by cos(40.5 deg), the middle of the map.
const LON0 = -124.9, LON1 = -110.9, LAT0 = 32.3, LAT1 = 49.3;
const S = 60;
const K = Math.cos((40.5 * Math.PI) / 180);
const W = +((LON1 - LON0) * K * S).toFixed(1);
const H = +((LAT1 - LAT0) * S).toFixed(1);
const px = (lon) => (lon - LON0) * K * S;
const py = (lat) => (LAT1 - lat) * S;
const r1 = (v) => Math.round(v * 10) / 10;
const P = ([lat, lon]) => [r1(px(lon)), r1(py(lat))];

// Clamp to a box a little larger than the view, so huge polygons (Canada) stay small but
// still cover the edge of the map.
const PAD = 1.5;
const clampLL = ([lon, lat]) => [Math.min(LON1 + PAD, Math.max(LON0 - PAD, lon)), Math.min(LAT1 + PAD, Math.max(LAT0 - PAD, lat))];

// Radial decimation in screen units: drop points closer than tol to the last kept point.
function decimate(pts, tol, closed) {
  if (pts.length < 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1], b = pts[i];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) >= tol) out.push(b);
  }
  out.push(pts[pts.length - 1]);
  if (closed && out.length < 4) return [];
  return out;
}

const ringD = (ring, tol, closed = true) => {
  const pts = decimate(ring.map(clampLL).map(([lon, lat]) => [r1(px(lon)), r1(py(lat))]), tol, closed);
  if (pts.length < 2) return "";
  return "M" + pts.map((p) => p.join(",")).join("L") + (closed ? "Z" : "");
};

function polysOf(geom) {
  if (!geom) return [];
  if (geom.type === "Polygon") return [geom.coordinates];
  if (geom.type === "MultiPolygon") return geom.coordinates;
  return [];
}
const geomD = (geom, tol) => polysOf(geom).map((poly) => poly.map((r) => ringD(r, tol)).join("")).join("");

const inView = ([lon, lat], pad = 0.3) => lon > LON0 - pad && lon < LON1 + pad && lat > LAT0 - pad && lat < LAT1 + pad;

// ---- States ----
const statesTopo = require("us-atlas/states-10m.json");
const states = feature(statesTopo, statesTopo.objects.states).features;
const FIVE = { "06": "CA", "41": "OR", "53": "WA", "32": "NV", "16": "ID" };
const NEIGH = { "04": "AZ", "49": "UT", "30": "MT", "56": "WY" };
const five = states.filter((s) => FIVE[s.id]);
const fiveOut = five.map((s) => ({ id: FIVE[s.id], name: s.properties.name, d: geomD(s.geometry, 0.9) }));
const neighOut = states.filter((s) => NEIGH[s.id]).map((s) => ({ id: NEIGH[s.id], d: geomD(s.geometry, 1.5) }));

// ---- Natural Earth: Canada, Mexico, rivers, lakes ----
const ne = require("sane-topojson/dist/north-america_50m.json");
const countries = feature(ne, ne.objects.countries).features;
const foreign = countries.filter((c) => c.id === "CAN" || c.id === "MEX").map((c) => ({ id: c.id, d: geomD(c.geometry, 1.5) }));

const rivers = [];
for (const f of feature(ne, ne.objects.rivers).features) {
  const lines = f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [];
  for (const line of lines) {
    // Split into runs that stay in view.
    let run = [];
    const flush = () => { if (run.length > 1) { const d = ringD(run, 1.2, false); if (d) rivers.push(d); } run = []; };
    for (const p of line) { if (inView(p)) run.push(p); else flush(); }
    flush();
  }
}

const lakes = [];
for (const f of feature(ne, ne.objects.lakes).features) {
  for (const poly of polysOf(f.geometry)) {
    if (!poly[0].some((p) => inView(p, 0))) continue;
    const d = poly.map((r) => ringD(r, 0.8)).join("");
    if (d) lakes.push(d);
  }
}

// ---- Grid for region borders and the Basin and Plateau wash ----
// Cells of 0.25 deg latitude by 0.33 deg longitude, about 17 by 17 miles.
const DLAT = 0.25, DLON = 0.33;
const G_LON0 = -124.6, G_LAT1 = 49.0;
const COLS = Math.ceil((-111.0 - G_LON0) / DLON);
const ROWS = Math.ceil((G_LAT1 - 32.5) / DLAT);

function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const inPolys = (pt, polys) => polys.some((poly) => inRing(pt, poly[0]) && !poly.slice(1).some((h) => inRing(pt, h)));
const fivePolys = five.map((s) => ({ code: FIVE[s.id], polys: polysOf(s.geometry) }));

// Distance from a point to a range spine, in degrees of latitude (longitude scaled by K).
function segDist(p, a, b) {
  const ax = a[1] * K, ay = a[0], bx = b[1] * K, by = b[0], x = p[1] * K, y = p[0];
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0;
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}
const mountainAt = (lat, lon) => F.RANGES.some((r) => r.spine.slice(1).some((b, i) => segDist([lat, lon], r.spine[i], b) < r.w));

const cells = []; // rows of state codes: "." outside, else C O W N I
const mtn = []; // rows of "0"/"1"
const CODE = { CA: "C", OR: "O", WA: "W", NV: "N", ID: "I" };
for (let r = 0; r < ROWS; r++) {
  let row = "", mrow = "";
  for (let c = 0; c < COLS; c++) {
    const lat = G_LAT1 - (r + 0.5) * DLAT, lon = G_LON0 + (c + 0.5) * DLON;
    const hit = fivePolys.find((s) => inPolys([lon, lat], s.polys));
    row += hit ? CODE[hit.code] : ".";
    mrow += hit && mountainAt(lat, lon) ? "1" : "0";
  }
  cells.push(row);
  mtn.push(mrow);
}

// ---- Regions (optional) ----
let regions = null;
if (existsSync(REGIONS_FILE)) {
  regions = JSON.parse(readFileSync(REGIONS_FILE, "utf8"));
  console.log(`regions: ${regions.options.length} options from ${REGIONS_FILE}`);
} else {
  console.log("regions: none (lore/pitches/2026-12-05-regions.json not found); Regions layer hidden");
}

// A small fake sample, used only with ?sample=1 to test the Regions layer.
const SAMPLE = {
  sample: true,
  options: [
    {
      id: "A", title: "Sample only (not a pitch)",
      regions: [
        { id: "s1", name: "Sample North", capital: { name: "North Seat", real: "Seattle, WA", lat: 47.61, lon: -122.33 }, faction: "cascadia", terrain: "Sound and forest", resource: "Timber", why: "Test data for the map renderer." },
        { id: "s2", name: "Sample River", capital: { name: "River Seat", real: "Portland, OR", lat: 45.52, lon: -122.68 }, faction: "cascadia", terrain: "River valley", resource: "Grain", why: "Test data for the map renderer." },
        { id: "s3", name: "Sample Plateau", capital: { name: "Plateau Seat", real: "Boise, ID", lat: 43.62, lon: -116.2 }, faction: "basin", terrain: "High plain", resource: "Horses", why: "Test data for the map renderer." },
        { id: "s4", name: "Sample Basin", capital: { name: "Basin Seat", real: "Reno, NV", lat: 39.53, lon: -119.81 }, faction: "basin", terrain: "Desert ranges", resource: "Silver", why: "Test data for the map renderer." },
        { id: "s5", name: "Sample Valley", capital: { name: "Valley Seat", real: "Sacramento, CA", lat: 38.58, lon: -121.49 }, faction: "valley", terrain: "Delta and plain", resource: "Grain", why: "Test data for the map renderer." },
        { id: "s6", name: "Sample South", capital: { name: "South Seat", real: "Los Angeles, CA", lat: 34.05, lon: -118.24 }, faction: "southland", terrain: "Coastal basin", resource: "Tin", why: "Test data for the map renderer." },
      ],
    },
    {
      id: "B", title: "Sample only, fewer regions",
      regions: [
        { id: "t1", name: "Sample Northwest", capital: { name: "Northwest Seat", real: "Portland, OR", lat: 45.52, lon: -122.68 }, faction: "cascadia", terrain: "Rain forest", resource: "Timber", why: "Test data." },
        { id: "t2", name: "Sample Interior", capital: { name: "Interior Seat", real: "Boise, ID", lat: 43.62, lon: -116.2 }, faction: "basin", terrain: "Plateau", resource: "Silver", why: "Test data." },
        { id: "t3", name: "Sample California", capital: { name: "Bay Seat", real: "San Francisco, CA", lat: 37.77, lon: -122.42 }, faction: "valley", terrain: "Bay", resource: "Harbor", why: "Test data." },
      ],
    },
  ],
};

// ---- Hand features, projected ----
const data = {
  vb: [W, H],
  five: fiveOut,
  neighbors: neighOut,
  foreign,
  rivers,
  lakes,
  ranges: F.RANGES.map((r) => ({ name: r.name, minor: !!r.minor, w: r1(r.w * S), d: "M" + r.spine.map(P).map((p) => p.join(",")).join("L"), label: r.label ? P(r.label) : null })),
  passes: F.PASSES.map((p) => ({ name: p.name, at: P(p.at), corridor: !!p.corridor })),
  cities: F.CITIES.map((c) => ({ name: c.name, at: P(c.at), t: c.t })),
  riverLabels: F.RIVER_LABELS.map((l) => ({ name: l.name, at: P(l.at) })),
  homelands: Object.entries(F.HOMELANDS).map(([id, h]) => ({ id, name: h.name, d: "M" + h.poly.map(P).map((p) => p.join(",")).join("L") + "Z" })),
  overrides: {
    routes: F.OVERRIDES.routes.map((r) => ({ name: r.name, d: "M" + r.line.map(P).map((p) => p.join(",")).join("L") })),
    marks: F.OVERRIDES.marks.map((m) => ({ name: m.name, at: P(m.at) })),
  },
  ores: F.ORES.map((o) => ({ name: o.name, ore: o.ore, at: P(o.at), band: o.band ? "M" + o.band.map(P).map((p) => p.join(",")).join("L") : null })),
  grid: { cols: COLS, rows: ROWS, lon0: G_LON0, lat1: G_LAT1, dlat: DLAT, dlon: DLON, x0: r1(px(G_LON0)), y0: r1(py(G_LAT1)), cw: +(DLON * K * S).toFixed(3), ch: +(DLAT * S).toFixed(3), cells, mtn },
  proj: { lon0: LON0, lat1: LAT1, k: +K.toFixed(6), s: S },
  regions,
  sample: SAMPLE,
};

const template = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "template.html"), "utf8");
const json = JSON.stringify(data).replace(/</g, "\\u003c");
const html = template.replace("/*__MAP_DATA__*/null", json);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, html);
console.log(`wrote ${OUT}: ${(html.length / 1024).toFixed(0)} KB, grid ${COLS} x ${ROWS}, ${rivers.length} river runs, ${lakes.length} lakes`);
