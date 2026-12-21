"""Impassable hexes for armies on foot, and the named passes that keep crests open (issue #167).

Eric, Dec 20: high hexes are impassable; a hex that holds a named pass stays passable whatever
its height. "High" is two tiers, both judged on a hex's terrain record only (so `check` can
confirm the flag from the committed file):

  alpine:  mean elevation at least `imp_alpine_elev_m` and mountains at least
           `imp_alpine_mountain_share` of the hex's dry land (land minus lake);
  rugged:  mean elevation at least `imp_rugged_elev_m`, mountains at least
           `imp_rugged_mountain_share` of dry land and mean slope at least `imp_rugged_slope_deg`.

The alpine tier catches the Sierra Nevada, central Idaho and the highest Great Basin ranges;
the rugged tier catches the Cascades and other steep ranges that are lower. Nevada's high
valleys (mean near 2,000 m, little mountain ground) stay open. The thresholds live in
terrain.RULES and can be changed with `build --rules '{...}'`.

Passes come from passes.yaml: every hex that a pass's route line crosses is forced passable.

Hand overrides come from passability.yaml (Eric, Dec 21, issue #179): placed by latitude and
longitude so they work at every hex size, applied last, and written to each covered record
as `override: <id>`.
"""

from __future__ import annotations

from collections import deque
from pathlib import Path

import numpy as np
import yaml

from . import hexgrid, project

HERE = Path(__file__).resolve().parent
RULE_KEYS = ("imp_alpine_elev_m", "imp_alpine_mountain_share", "imp_rugged_elev_m",
             "imp_rugged_mountain_share", "imp_rugged_slope_deg")


def load_passes(path: Path = HERE / "passes.yaml") -> list[dict]:
    return yaml.safe_load(path.read_text(encoding="utf-8"))["passes"]


OVERRIDE_SETS = ("passable", "impassable")


def load_overrides(path: Path = HERE / "passability.yaml") -> list[dict]:
    """Hand passability overrides, checked: unique ids, a known `set`, an `at` point."""
    items = yaml.safe_load(path.read_text(encoding="utf-8")).get("overrides") or []
    seen = set()
    for o in items:
        if o.get("id") in seen or not o.get("id"):
            raise ValueError(f"passability.yaml: missing or repeated id {o.get('id')!r}")
        seen.add(o["id"])
        if o.get("set") not in OVERRIDE_SETS:
            raise ValueError(f"passability.yaml: {o['id']}: set must be one of {OVERRIDE_SETS}")
        if not (isinstance(o.get("at"), list) and len(o["at"]) == 2):
            raise ValueError(f"passability.yaml: {o['id']}: at must be [lat, lon]")
    return items


def override_hexes(overrides: list[dict], miles: float) -> dict[tuple[int, int], dict]:
    """Hex -> the override that covers it (the later entry wins where two cover one hex)."""
    out: dict[tuple[int, int], dict] = {}
    for o in overrides:
        cells = route_hexes([{"name": o["id"], "at": o["at"], "route": o.get("route")}], miles)
        for c in cells:
            out[c] = o
    return out


def hex_of(lat: float, lon: float, miles: float) -> tuple[int, int]:
    x, y = project.forward(lon, lat)
    return hexgrid.from_plane(x, -y, miles * project.METRES_PER_MILE)


def route_hexes(passes: list[dict], miles: float, step_m: float = 500.0) -> dict[tuple[int, int], list[str]]:
    """Hex -> sorted names of the passes whose route crosses it (sampled every step_m)."""
    sp = miles * project.METRES_PER_MILE
    out: dict[tuple[int, int], set[str]] = {}
    for p in passes:
        pts = [project.forward(lon, lat) for lat, lon in (p.get("route") or [p["at"]])]
        cells = {hexgrid.from_plane(x, -y, sp) for x, y in pts}
        cells.add(hex_of(p["at"][0], p["at"][1], miles))
        for (x0, y0), (x1, y1) in zip(pts[:-1], pts[1:]):
            n = max(1, int(np.hypot(x1 - x0, y1 - y0) // step_m))
            for t in np.linspace(0.0, 1.0, n + 1):
                cells.add(hexgrid.from_plane(x0 + (x1 - x0) * t, -(y0 + (y1 - y0) * t), sp))
        for c in cells:
            out.setdefault(c, set()).add(p["name"])
    return {k: sorted(v) for k, v in out.items()}


def high(rec: dict, land: float, rules: dict) -> bool:
    """True when the hex's own terrain makes it impassable (before passes)."""
    if land <= 0:
        return False
    dry = land - rec["terrain"].get("lake", 0.0)
    if dry <= 0.05:
        return False
    mtn = rec["terrain"].get("mountains", 0.0) / dry
    e, s = rec["elevMean"], rec["slopeMean"]
    alpine = e >= rules["imp_alpine_elev_m"] and mtn >= rules["imp_alpine_mountain_share"]
    rugged = (e >= rules["imp_rugged_elev_m"] and mtn >= rules["imp_rugged_mountain_share"]
              and s >= rules["imp_rugged_slope_deg"])
    return bool(alpine or rugged)


def annotate(records: list[dict], hexes: list[dict], miles: float, rules: dict,
             passes: list[dict] | None = None, overrides: list[dict] | None = None) -> None:
    """Add `impassable` to every record, `passes` (names) where a pass route crosses, and
    `override` (an id from passability.yaml) where a hand override decides instead."""
    routes = route_hexes(passes if passes is not None else load_passes(), miles)
    hand = override_hexes(overrides if overrides is not None else load_overrides(), miles)
    for rec, h in zip(records, hexes):
        names = routes.get((h["q"], h["r"]))
        rec["impassable"] = high(rec, h["land"], rules) and not names
        if names:
            rec["passes"] = names
        o = hand.get((h["q"], h["r"]))
        if o is not None and h["land"] > 0:
            rec["impassable"] = o["set"] == "impassable"
            rec["override"] = o["id"]


# ---------------------------------------------------------------- report (README and PR table)

# For each range: latitude band, points on the west side, points on the east side. A range is a
# wall when no chain of passable, mostly-land hexes inside the band joins the two sides.
WALLS = {
    "Sierra Nevada": ((35.8, 39.6), [(36.75, -119.79), (38.58, -121.49), (35.37, -119.02)],
                      [(37.36, -118.40), (39.16, -119.77), (36.60, -118.06), (35.62, -117.67)]),
    "Cascades, Washington": ((45.8, 49.0), [(47.61, -122.33), (46.60, -122.90), (48.50, -122.30)],
                             [(46.60, -120.51), (47.42, -120.31), (48.40, -119.60)]),
    "Cascades, Oregon": ((43.3, 45.4), [(45.20, -122.80), (44.05, -123.09), (43.40, -123.10)],
                         [(44.06, -121.31), (45.00, -121.00), (43.40, -121.30)]),
    "Klamath Mountains": ((40.3, 42.9), [(40.80, -124.16), (41.75, -124.20), (42.40, -124.40)],
                          [(40.59, -122.39), (42.33, -122.87), (41.70, -122.60)]),
    "California Coast Ranges": ((35.0, 40.0), [(36.60, -121.90), (37.77, -122.42), (38.44, -122.71), (39.40, -123.80)],
                                [(36.75, -119.79), (38.58, -121.49), (39.70, -122.00)]),
}


def _connected(index: dict, blocked: set, band, west, east, miles) -> bool:
    return _path(index, blocked, band, west, east, miles) is not None


def _path(index: dict, blocked: set, band, west, east, miles):
    """Shortest chain of hexes from the west points to the east points, or None."""
    lo, hi = band

    def ok(k):
        h = index.get(k)
        return h is not None and lo <= h["lat"] <= hi and h["land"] >= 0.5 and k not in blocked

    src = [hex_of(a, b, miles) for a, b in west]
    dst = {hex_of(a, b, miles) for a, b in east}
    prev = {s: None for s in sorted(src) if ok(s)}
    dq = deque(prev)
    while dq:
        k = dq.popleft()
        if k in dst:
            out = []
            while k is not None:
                out.append(k)
                k = prev[k]
            return out[::-1]
        for n in hexgrid.neighbours(*k):
            if n not in prev and ok(n):
                prev[n] = k
                dq.append(n)
    return None


def easiest_crossing(index: dict, elev: dict, blocked: set, band, west, east, miles):
    """The crossing whose highest hex is lowest (a minimax path), as that highest hex's key,
    or None when the sides are not joined."""
    import heapq

    lo, hi = band

    def ok(k):
        h = index.get(k)
        return h is not None and lo <= h["lat"] <= hi and h["land"] >= 0.5 and k not in blocked

    dst = {hex_of(a, b, miles) for a, b in east}
    best: dict = {}
    heap = []
    for s in sorted({hex_of(a, b, miles) for a, b in west}):
        if ok(s):
            best[s] = (elev[s], s)
            heapq.heappush(heap, (elev[s], s, s))
    while heap:
        top, k, top_k = heapq.heappop(heap)
        if best.get(k, (None,))[0] is not None and (top, top_k) > best[k]:
            continue
        if k in dst:
            return top_k
        for n in hexgrid.neighbours(*k):
            if ok(n):
                cand = max((top, top_k), (elev[n], n))
                if n not in best or cand < best[n]:
                    best[n] = cand
                    heapq.heappush(heap, (cand[0], n, cand[1]))
    return None


def wall_report(records: list[dict], hexes: list[dict], miles: float, rules: dict,
                passes: list[dict] | None = None) -> dict:
    """Counts and, for each range in WALLS, whether it is sealed except at the passes (no
    crossing with every pass route closed) and which passes open it, each on its own."""
    passes = passes if passes is not None else load_passes()
    index = {(h["q"], h["r"]): h for h in hexes}
    hi = {(h["q"], h["r"]) for r, h in zip(records, hexes) if high(r, h["land"], rules)}
    final = {(h["q"], h["r"]) for r, h in zip(records, hexes) if r.get("impassable")}
    five = {(h["q"], h["r"]) for h in hexes if sum(h["states"].values()) >= 0.5}
    routes = {p["name"]: set(route_hexes([p], miles)) for p in passes}
    every = set().union(*routes.values()) if routes else set()
    out = {"impassable": len(final), "impassableFiveStateMajority": len(final & five),
           "highBeforePasses": len(hi), "openedByPasses": len(hi - final), "ranges": {}}
    for name, (band, west, east) in WALLS.items():
        # Sealed except at passes: no crossing even with every pass route closed.
        elev = {(h["q"], h["r"]): rec["elevMean"] for rec, h in zip(records, hexes)}
        top = easiest_crossing(index, elev, hi | every, band, west, east, miles)
        sealed = top is None
        r = {"sealedExceptPasses": sealed,
             "openWithPasses": _connected(index, final, band, west, east, miles), "opensAlone": []}
        if top is not None:  # the highest hex on the easiest crossing that avoids every pass route
            r["crossingAt"] = {"id": index[top]["id"], "lat": index[top]["lat"], "lon": index[top]["lon"],
                               "elevMean": elev[top]}
        if sealed:
            for p in passes:
                if _connected(index, (hi | every) - routes[p["name"]], band, west, east, miles):
                    r["opensAlone"].append(p["name"])
        out["ranges"][name] = r
    return out
