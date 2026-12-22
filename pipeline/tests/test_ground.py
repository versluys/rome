"""Close-up ground tiles (issue #189), on made-up ground."""

import io

import numpy as np
from PIL import Image

from pipeline import ground, project

C = ground.C


def test_shade_is_flat_on_flat_ground_and_lit_from_the_north_west():
    flat = np.full((120, 120), 300.0)
    assert np.allclose(ground.shade(flat), 0.5)
    x = np.arange(120) * ground.CELL_M
    nw = np.add.outer(x, x) * 0.05  # rises to the south-east, so it faces the north-west light
    assert ground.shade(nw)[60, 60] > 0.55 > 0.45 > ground.shade(-nw)[60, 60]


def test_cover_rules():
    nlcd = np.full((60, 90), 71, np.uint8)
    nlcd[:, 30:60], nlcd[:, 60:] = 42, 41
    no = np.zeros(nlcd.shape, bool)
    wet, oaks, lake = no.astype(float), no.copy(), np.zeros(nlcd.shape, np.uint8)
    wet[:5], oaks[30:], lake[50:, :5] = 1.0, True, 1
    c = ground.cover(nlcd, wet, lake, no, ~no, oaks)
    assert c[20, 10] == C["grass"] and c[20, 45] == C["pine"] and c[20, 75] == C["oak"]
    assert c[45, 45] == C["oak"]  # evergreen in oak country
    assert (ground.cover(nlcd, wet, lake, no, no, oaks)[20:40] == C["off"]).all()
    assert c[55, 2] == C["lake"] and c[4, 45] == C["shoal"]


def test_codes_survive_the_image():
    cov = (np.arange((ground.PX + 2 * ground.PAD) ** 2) % len(ground.COVER)).reshape(ground.PX + 2 * ground.PAD, -1).astype(np.uint8)
    s, k = ground.encode(np.zeros(cov.shape), cov)
    back = np.asarray(Image.open(io.BytesIO(k)).convert("L"))
    cut = slice(ground.PAD, ground.PAD + ground.PX)
    assert back.shape == (ground.PX, ground.PX) and (np.round(back / ground.CODE_STEP) == cov[cut, cut]).all()
    assert abs(int(np.asarray(Image.open(io.BytesIO(s)).convert("L"))[5, 5]) - 128) <= 2


def test_oak_country():
    lat = np.array([38.0, 38.0, 45.0, 38.6])
    lon = np.array([-120.8, -123.3, -120.8, -120.4])
    elev = np.array([300.0, 300.0, 300.0, 1500.0])
    assert ground.oak_country(elev, lat, lon).tolist() == [True, False, False, False]  # foothills, redwood coast, Oregon, pine belt
    g = ground.tile_grid(-640500, 1112500, 4, 21)
    la, lo = ground.latlon(g)
    x, y = project.forward(lo[100, 400], la[100, 400])
    xs, ys = g.centres()
    assert np.hypot(x - xs[400], y - ys[100]) < 60
