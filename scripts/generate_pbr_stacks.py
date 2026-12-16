#!/usr/bin/env python3
"""Generate rich stylized tactile PBR diffuse bases and bake 5-map glTF PBR stacks
via `bake_pbr_from_albedo.py` (`_albedo`, `_normal`, `_roughness`, `_ao`, `_orm`).
"""

import subprocess
import sys
from pathlib import Path
import numpy as np
from PIL import Image

BAKE_SCRIPT = Path(r"C:\Users\austi\.gemini\config\skills\aaa-game\scripts\bake_pbr_from_albedo.py")
OUT_DIR = Path.cwd() / "assets" / "textures"
TMP_DIR = Path.cwd() / ".agents" / "tmp" / "raw_albedo"


def fbm_tileable(size: int, seed: int, octaves: int = 5, base_freq: int = 4) -> np.ndarray:
    rng = np.random.default_rng(seed)
    acc = np.zeros((size, size), dtype=np.float32)
    amp = 0.55
    norm = 0.0
    for o in range(octaves):
        freq = base_freq * (2 ** o)
        grid = rng.random((freq, freq), dtype=np.float32)
        ys = np.linspace(0, freq, size, endpoint=False)
        xs = np.linspace(0, freq, size, endpoint=False)
        y0 = np.floor(ys).astype(int) % freq
        x0 = np.floor(xs).astype(int) % freq
        y1 = (y0 + 1) % freq
        x1 = (x0 + 1) % freq
        fy = ys - np.floor(ys)
        fx = xs - np.floor(xs)
        fy = fy * fy * (3.0 - 2.0 * fy)
        fx = fx * fx * (3.0 - 2.0 * fx)
        v00 = grid[y0[:, None], x0[None, :]]
        v10 = grid[y0[:, None], x1[None, :]]
        v01 = grid[y1[:, None], x0[None, :]]
        v11 = grid[y1[:, None], x1[None, :]]
        top = v00 * (1.0 - fx[None, :]) + v10 * fx[None, :]
        bot = v01 * (1.0 - fx[None, :]) + v11 * fx[None, :]
        val = top * (1.0 - fy[:, None]) + bot * fy[:, None]
        acc += val * amp
        norm += amp
        amp *= 0.52
    return acc / max(norm, 1e-6)


def make_rgb(r, g, b) -> np.ndarray:
    return np.clip(np.stack([r, g, b], axis=-1) * 255.0, 0, 255).astype(np.uint8)


def synth_slate_roof(size=512):
    """Snow-dusted Bavarian dark slate shingles (North Pole Workshop deck)."""
    n1 = fbm_tileable(size, 101, 5, 6)
    n2 = fbm_tileable(size, 102, 4, 16)
    y, x = np.mgrid[0:size, 0:size]
    rows = 8
    cols = 8
    row_h = size / rows
    col_w = size / cols
    row_idx = np.floor(y / row_h).astype(int)
    x_off = (x + (row_idx % 2) * (col_w * 0.5)) % size
    ly = (y % row_h) / row_h
    lx = (x_off % col_w) / col_w
    grout = ((ly < 0.07) | (lx < 0.05) | (lx > 0.95)).astype(np.float32)
    tile_id = (row_idx * 17 + np.floor(x_off / col_w).astype(int) * 31) % 19 / 19.0
    base = 0.22 + 0.14 * n1 + 0.06 * tile_id - 0.12 * grout
    # Subtle snow frost along upper shingle bevel
    frost = np.clip((ly - 0.72) * 3.5, 0, 1) * np.clip((n2 - 0.44) * 3.0, 0, 1) * (1.0 - grout)
    r = base * 0.85 + frost * 0.62
    g = base * 0.95 + frost * 0.68
    b = base * 1.15 + frost * 0.76
    return make_rgb(r, g, b)


def synth_timber_planks(size=512):
    """Carved dark Bavarian weathered oak planks."""
    n_grain = fbm_tileable(size, 201, 5, 4)
    n_fine = fbm_tileable(size, 202, 4, 24)
    y, x = np.mgrid[0:size, 0:size]
    planks = 6
    ph = size / planks
    ly = (y % ph) / ph
    plank_idx = np.floor(y / ph).astype(int)
    seam = ((ly < 0.05) | (ly > 0.96)).astype(np.float32)
    rings = 0.5 + 0.5 * np.sin((y / size * 26.0 + n_grain * 4.5 + plank_idx * 1.7) * np.pi)
    wood = 0.25 + 0.16 * rings + 0.08 * n_fine - 0.18 * seam
    r = wood * 1.32
    g = wood * 0.86
    b = wood * 0.54
    return make_rgb(r, g, b)


def synth_hex_basalt(size=512):
    """Giant's Causeway hexagonal dark mossy basalt stones (Emerald Cliffs)."""
    n1 = fbm_tileable(size, 301, 5, 6)
    n_moss = fbm_tileable(size, 302, 4, 10)
    y, x = np.mgrid[0:size, 0:size]
    # Approximate hex grid distance to cell centers
    sx = 6.0
    sy = 6.0 * np.sqrt(3.0) / 2.0
    u = x / size * sx
    v = y / size * sy
    min_d1 = np.full((size, size), 1e9, dtype=np.float32)
    min_d2 = np.full((size, size), 1e9, dtype=np.float32)
    cell_var = np.zeros((size, size), dtype=np.float32)
    for row in range(-1, int(sy) + 3):
        for col in range(-1, int(sx) + 3):
            cx = col + (0.5 if row % 2 else 0.0)
            cy = row * (np.sqrt(3.0) / 2.0)
            dx = np.minimum(np.abs(u - cx), sx - np.abs(u - cx))
            dy = np.minimum(np.abs(v - cy), sy - np.abs(v - cy))
            d = np.sqrt(dx * dx + dy * dy)
            mask1 = d < min_d1
            min_d2 = np.where(mask1, min_d1, np.minimum(min_d2, d))
            min_d1 = np.where(mask1, d, min_d1)
            hval = ((row * 37 + col * 73) % 23) / 23.0
            cell_var = np.where(mask1, hval, cell_var)
    edge = np.clip((min_d2 - min_d1) / 0.12, 0.0, 1.0)
    grout = 1.0 - edge
    moss = grout * np.clip((n_moss - 0.36) * 2.6, 0.0, 1.0)
    stone = (0.24 + 0.14 * n1 + 0.08 * cell_var) * (0.45 + 0.55 * edge)
    r = stone * 0.90 * (1 - moss) + moss * 0.18
    g = stone * 0.96 * (1 - moss) + moss * 0.46
    b = stone * 1.06 * (1 - moss) + moss * 0.16
    return make_rgb(r, g, b)


def synth_rose_marble(size=512):
    """Rose-quartz & ivory veined marble (Valentine Sky Sanctuary)."""
    n1 = fbm_tileable(size, 401, 5, 4)
    n2 = fbm_tileable(size, 402, 5, 10)
    y, x = np.mgrid[0:size, 0:size]
    vein = np.abs(np.sin((x / size * 4.0 + y / size * 2.0 + n1 * 3.8) * np.pi))
    vein = np.power(1.0 - vein, 5.0)
    base = 0.72 + 0.12 * n2
    r = base * 1.02 - vein * 0.18
    g = base * 0.85 - vein * 0.28
    b = base * 0.90 - vein * 0.18
    return make_rgb(r, g, b)


def synth_velvet_crimson(size=512):
    """Plush crimson velvet fabric with subtle woven golden filigree damask motifs for St. Nick."""
    n1 = fbm_tileable(size, 501, 5, 8)
    n2 = fbm_tileable(size, 502, 4, 32)
    y, x = np.mgrid[0:size, 0:size]
    weave = 0.5 + 0.25 * np.sin(x * 1.4) + 0.25 * np.sin(y * 1.4)
    # Subtle repeating Nordic filigree scroll diamond accents
    u = ((x / size) * 4.0) % 1.0 - 0.5
    v_c = ((y / size) * 4.0) % 1.0 - 0.5
    rad = np.sqrt(u * u + v_c * v_c)
    ang = np.arctan2(v_c, u)
    petal = 0.22 + 0.06 * np.cos(ang * 8.0)
    filigree = ((np.abs(rad - petal) < 0.016) | (np.abs(np.abs(u) + np.abs(v_c) - 0.44) < 0.014)).astype(np.float32)
    v = 0.50 + 0.16 * n1 + 0.08 * n2 + 0.04 * weave
    r = v * 0.96 * (1.0 - filigree * 0.55) + filigree * 0.55 * 0.88
    g = v * 0.11 * (1.0 - filigree * 0.55) + filigree * 0.55 * 0.68
    b = v * 0.16 * (1.0 - filigree * 0.55) + filigree * 0.55 * 0.22
    return make_rgb(r, g, b)


def synth_emerald_tweed(size=512):
    """Stitched Irish emerald wool tweed for Finnegan."""
    n1 = fbm_tileable(size, 601, 5, 8)
    y, x = np.mgrid[0:size, 0:size]
    diag = 0.5 + 0.5 * np.sin(((x + y) * 0.9))
    tw = 0.5 + 0.5 * np.sin(((x - y) * 0.9))
    v = 0.36 + 0.16 * n1 + 0.08 * diag + 0.05 * tw
    return make_rgb(v * 0.22, v * 0.88, v * 0.42)


def synth_quilted_spring(size=512):
    """Quilted pastel-teal & gold spring waistcoat for Hopper."""
    n1 = fbm_tileable(size, 701, 4, 8)
    y, x = np.mgrid[0:size, 0:size]
    d1 = np.abs(((x + y) % 64) - 32) / 32.0
    d2 = np.abs(((x - y) % 64) - 32) / 32.0
    stitch = ((d1 < 0.08) | (d2 < 0.08)).astype(np.float32)
    puff = np.minimum(d1, d2)
    v = 0.42 + 0.24 * puff + 0.08 * n1
    r = v * 0.32 * (1 - stitch) + stitch * 0.88
    g = v * 0.88 * (1 - stitch) + stitch * 0.72
    b = v * 0.94 * (1 - stitch) + stitch * 0.28
    return make_rgb(r, g, b)


def synth_brushed_brass(size=512):
    """Hammered antique gold/brass trim, buckles, coins, and bow limbs."""
    n1 = fbm_tileable(size, 801, 5, 6)
    n_brush = fbm_tileable(size, 802, 4, 20)
    y, x = np.mgrid[0:size, 0:size]
    streak = 0.5 + 0.5 * np.sin(x * 0.2 + n_brush * 6.0)
    v = 0.64 + 0.18 * n1 + 0.08 * streak
    return make_rgb(v * 1.05, v * 0.78, v * 0.28)


def synth_snow_fur(size=512):
    """Fluffy sculpted ivory fur/beard/feathers."""
    n1 = fbm_tileable(size, 901, 5, 8)
    n2 = fbm_tileable(size, 902, 5, 24)
    y, x = np.mgrid[0:size, 0:size]
    strand = 0.5 + 0.5 * np.sin(x * 0.55 + n1 * 9.0)
    v = 0.76 + 0.14 * strand + 0.08 * n2
    return make_rgb(v * 0.99, v * 0.97, v * 0.94)


def synth_peppermint(size=512):
    """Lacquered peppermint candy-cane stripe for St. Nick's Warhammer."""
    n1 = fbm_tileable(size, 1001, 4, 8)
    y, x = np.mgrid[0:size, 0:size]
    phase = ((x + y) / size * 6.0) % 1.0
    stripe = (phase < 0.46).astype(np.float32)
    gloss = 0.92 + 0.06 * n1
    r = np.where(stripe > 0.5, 0.88, 0.96) * gloss
    g = np.where(stripe > 0.5, 0.11, 0.95) * gloss
    b = np.where(stripe > 0.5, 0.16, 0.92) * gloss
    return make_rgb(r, g, b)


def synth_leather(size=512):
    """Worn dark saddle leather for belts, boots, and gauntlets."""
    n1 = fbm_tileable(size, 1101, 5, 6)
    n2 = fbm_tileable(size, 1102, 5, 28)
    v = 0.24 + 0.14 * n1 + 0.08 * n2
    return make_rgb(v * 1.38, v * 0.84, v * 0.52)


def synth_rose_gold(size=512):
    """Hammered rose-gold armor & bow for Eros (Cupid)."""
    n1 = fbm_tileable(size, 1201, 5, 8)
    n2 = fbm_tileable(size, 1202, 4, 24)
    v = 0.68 + 0.16 * n1 + 0.07 * n2
    return make_rgb(v * 1.04, v * 0.64, v * 0.58)


def synth_easter_egg_paint(size=512):
    """Glossy hand-painted pastel Easter egg pattern with zig-zag gold bands."""
    n1 = fbm_tileable(size, 1301, 4, 8)
    y, x = np.mgrid[0:size, 0:size]
    u = x / size
    v = y / size
    zig = np.abs(((u * 8.0) % 1.0) - 0.5) * 0.12
    band1 = (np.abs(v - (0.33 + zig)) < 0.055)
    band2 = (np.abs(v - (0.67 - zig)) < 0.055)
    # Pastel base gradient (turquoise -> lavender -> peach)
    r = 0.45 + 0.38 * np.sin(v * np.pi) + 0.05 * n1
    g = 0.72 + 0.18 * np.cos(v * np.pi * 2.0) + 0.05 * n1
    b = 0.88 - 0.22 * v + 0.05 * n1
    r = np.where(band1, 0.96, np.where(band2, 0.95, r))
    g = np.where(band1, 0.78, np.where(band2, 0.35, g))
    b = np.where(band1, 0.22, np.where(band2, 0.58, b))
    return make_rgb(r, g, b)


def synth_burlap_weave(size=512):
    """Coarse cross-hatched rustic jute burlap for St. Nick's stuffed gift sack."""
    n1 = fbm_tileable(size, 1401, 5, 6)
    n2 = fbm_tileable(size, 1402, 4, 24)
    y, x = np.mgrid[0:size, 0:size]
    warp = 0.5 + 0.5 * np.sin(x * 0.85 + n2 * 1.5)
    weft = 0.5 + 0.5 * np.sin(y * 0.85 + n1 * 1.5)
    grid = 0.52 * warp + 0.48 * weft
    v = 0.42 + 0.18 * grid + 0.14 * n1 - 0.08 * (1.0 - np.maximum(warp, weft))
    return make_rgb(v * 1.12, v * 0.94, v * 0.66)


def synth_bavarian_stone(size=512):
    """Weathered alpine dark stone masonry with snow-frosted crevices (North Pole Workshop)."""
    n1 = fbm_tileable(size, 1501, 5, 6)
    n2 = fbm_tileable(size, 1502, 4, 18)
    y, x = np.mgrid[0:size, 0:size]
    rows = 7
    row_h = size / rows
    r_idx = np.floor(y / row_h).astype(int)
    cols = 4
    col_w = size / cols
    x_s = (x + (r_idx % 2) * (col_w * 0.5) + n1 * 18.0) % size
    ly = (y % row_h) / row_h
    lx = (x_s % col_w) / col_w
    mortar = ((ly < 0.08) | (lx < 0.06)).astype(np.float32)
    b_var = ((r_idx * 19 + np.floor(x_s / col_w).astype(int) * 37) % 17) / 17.0
    stone = 0.20 + 0.15 * n1 + 0.09 * b_var + 0.05 * n2
    frost = mortar * np.clip((n2 - 0.35) * 2.2, 0, 1) * 0.32
    r = stone * 0.92 * (1.0 - mortar * 0.48) + frost * 0.85
    g = stone * 0.90 * (1.0 - mortar * 0.48) + frost * 0.92
    b = stone * 0.95 * (1.0 - mortar * 0.48) + frost * 1.05
    return make_rgb(r, g, b)


def synth_flagstone_moss(size=512):
    """Sunlit weathered Irish cobblestone flagstones with bright emerald moss seams (Plate 3)."""
    n1 = fbm_tileable(size, 1601, 5, 5)
    n_moss = fbm_tileable(size, 1602, 4, 10)
    y, x = np.mgrid[0:size, 0:size]
    rows = 6
    cols = 5
    rh = size / rows
    cw = size / cols
    r_idx = np.floor(y / rh).astype(int)
    x_s = (x + (r_idx % 2) * (cw * 0.48) + (n1 - 0.5) * 14.0) % size
    ly = (y % rh) / rh
    lx = (x_s % cw) / cw
    seam = ((ly < 0.075) | (lx < 0.065)).astype(np.float32)
    b_var = ((r_idx * 29 + np.floor(x_s / cw).astype(int) * 43) % 19) / 19.0
    moss = seam * np.clip((n_moss - 0.28) * 2.5, 0.0, 1.0)
    stone = 0.44 + 0.15 * n1 + 0.10 * b_var
    r = stone * 1.02 * (1.0 - seam * 0.45) * (1.0 - moss) + moss * 0.24
    g = stone * 0.99 * (1.0 - seam * 0.45) * (1.0 - moss) + moss * 0.56
    b = stone * 0.88 * (1.0 - seam * 0.45) * (1.0 - moss) + moss * 0.18
    return make_rgb(r, g, b)


def synth_bunny_fur(size=512):
    """Soft directional warm tawny-caramel Pixar rabbit fur."""
    n1 = fbm_tileable(size, 1701, 5, 8)
    n2 = fbm_tileable(size, 1702, 5, 28)
    y, x = np.mgrid[0:size, 0:size]
    strand = 0.5 + 0.5 * np.sin(x * 0.65 + n1 * 10.0)
    v = 0.62 + 0.16 * strand + 0.10 * n2
    return make_rgb(v * 1.02, v * 0.78, v * 0.54)


def synth_ginger_beard(size=512):
    """Rich fiery copper-auburn hair/beard strands for Finnegan."""
    n1 = fbm_tileable(size, 1801, 5, 8)
    n2 = fbm_tileable(size, 1802, 5, 24)
    y, x = np.mgrid[0:size, 0:size]
    strand = 0.5 + 0.5 * np.sin(x * 0.75 + n1 * 9.0)
    v = 0.58 + 0.22 * strand + 0.10 * n2
    return make_rgb(v * 1.08, v * 0.45, v * 0.12)


SPECS = [
    ("slate_roof", synth_slate_roof, 0.64, 0.08, 2.8, True),
    ("timber_planks", synth_timber_planks, 0.72, 0.04, 2.6, True),
    ("hex_basalt", synth_hex_basalt, 0.56, 0.08, 3.0, True),
    ("rose_marble", synth_rose_marble, 0.28, 0.06, 1.8, True),
    ("velvet_crimson", synth_velvet_crimson, 0.84, 0.02, 2.0, True),
    ("emerald_tweed", synth_emerald_tweed, 0.86, 0.02, 2.2, True),
    ("quilted_spring", synth_quilted_spring, 0.68, 0.08, 2.4, True),
    ("brushed_brass", synth_brushed_brass, 0.28, 0.88, 1.8, True),
    ("snow_fur", synth_snow_fur, 0.90, 0.0, 2.2, True),
    ("peppermint", synth_peppermint, 0.22, 0.14, 1.4, True),
    ("saddle_leather", synth_leather, 0.66, 0.05, 2.4, True),
    ("rose_gold", synth_rose_gold, 0.26, 0.86, 1.7, True),
    ("easter_egg_paint", synth_easter_egg_paint, 0.24, 0.22, 1.6, True),
    ("burlap_weave", synth_burlap_weave, 0.92, 0.0, 2.6, True),
    ("bavarian_stone", synth_bavarian_stone, 0.78, 0.04, 2.8, True),
    ("flagstone_moss", synth_flagstone_moss, 0.66, 0.05, 2.6, True),
    ("bunny_fur", synth_bunny_fur, 0.88, 0.0, 2.2, True),
    ("ginger_beard", synth_ginger_beard, 0.78, 0.0, 2.4, True),
]


def main():
    TMP_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    char_tex = {
        "velvet_crimson", "emerald_tweed", "quilted_spring", "brushed_brass",
        "snow_fur", "peppermint", "saddle_leather", "rose_gold", "easter_egg_paint",
        "burlap_weave", "bunny_fur", "ginger_beard",
    }
    for name, fn, rough, metal, nstr, seamless in SPECS:
        raw_path = TMP_DIR / f"{name}.png"
        Image.fromarray(fn(512), mode="RGB").save(raw_path, optimize=True)
        cmd = [
            sys.executable,
            str(BAKE_SCRIPT),
            str(raw_path),
            str(OUT_DIR / name),
            "--size", "256" if name in char_tex else "512",
            "--base-roughness", str(rough),
            "--metallic", str(metal),
            "--normal-strength", str(nstr),
        ]
        if seamless:
            cmd.append("--make-seamless")
        subprocess.run(cmd, check=True)
    print(f"[OK] Baked {len(SPECS)} seamless 5-map PBR texture stacks in {OUT_DIR}")


if __name__ == "__main__":
    main()
