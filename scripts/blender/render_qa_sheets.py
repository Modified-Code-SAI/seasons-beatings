#!/usr/bin/env python3
"""Host-Python Studio QA Contact Sheet Rasterizer (Pillow + numpy).

Reads posed triangle snapshots + material/UV metadata dumped by Blender into `.agents/tmp/`
and renders textured, studio-lit 5-panel QA contact sheets into `.agents/qa_captures/`:
  - `.agents/qa_captures/blender_qa_santa.png`
  - `.agents/qa_captures/blender_qa_bunny.png`
  - `.agents/qa_captures/blender_qa_leprechaun.png`
  - `.agents/qa_captures/blender_qa_cupid.png`
  - `.agents/qa_captures/blender_qa_projectiles.png`
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

PROJECT_ROOT = Path(__file__).resolve().parents[2]
TMP_DIR = PROJECT_ROOT / ".agents" / "tmp"
OUT_DIR = PROJECT_ROOT / ".agents" / "qa_captures"


def _sample_triangle_colors(mids: np.ndarray, uvs: np.ndarray, mat_meta: list[dict]) -> np.ndarray:
    """Resolve per-triangle RGB by sampling real `_albedo.png` textures at UV centroids when available."""
    n = len(mids)
    cols = np.full((n, 3), 185.0, dtype=np.float32)

    tex_cache: dict[str, np.ndarray] = {}
    for idx, meta in enumerate(mat_meta):
        mask = mids == idx
        if not np.any(mask):
            continue
        tex_path = meta.get("tex")
        uv_scale = float(meta.get("uv_scale", 1.0))
        if tex_path and Path(tex_path).exists():
            if tex_path not in tex_cache:
                im = Image.open(tex_path).convert("RGB")
                tex_cache[tex_path] = np.asarray(im, dtype=np.float32)
            tex = tex_cache[tex_path]
            h, w, _ = tex.shape
            u = (uvs[mask, 0] * uv_scale) % 1.0
            v = (1.0 - ((uvs[mask, 1] * uv_scale) % 1.0)) % 1.0
            px = np.clip((u * (w - 1)).astype(np.int32), 0, w - 1)
            py = np.clip((v * (h - 1)).astype(np.int32), 0, h - 1)
            cols[mask] = tex[py, px]
        else:
            rgb = np.array(meta.get("rgb", [185, 190, 200]), dtype=np.float32)
            cols[mask] = rgb
    return cols


def _render_panel(
    pts: np.ndarray,
    cols: np.ndarray,
    center: np.ndarray,
    scale: float,
    yaw: float,
    pitch: float,
    panel_size: int = 340,
    z_floor: float = 0.0,
) -> Image.Image:
    # Subtle studio gradient backdrop
    bg = np.zeros((panel_size, panel_size, 3), dtype=np.uint8)
    grad = np.linspace(0.0, 1.0, panel_size, dtype=np.float32)[:, None]
    bg[:, :, 0] = (24 + grad * 18).astype(np.uint8)
    bg[:, :, 1] = (30 + grad * 22).astype(np.uint8)
    bg[:, :, 2] = (44 + grad * 28).astype(np.uint8)
    panel = Image.fromarray(bg, mode="RGB")
    pdraw = ImageDraw.Draw(panel)

    cy, sy = math.cos(yaw), math.sin(yaw)
    cp, sp = math.cos(pitch), math.sin(pitch)

    # Subtle floor line projection at z = z_floor
    floor_z_rel = z_floor - float(center[2])
    floor_y_px = int(-floor_z_rel * cp * scale + panel_size * 0.52)
    if 10 < floor_y_px < panel_size - 10:
        pdraw.line([(16, floor_y_px), (panel_size - 16, floor_y_px)], fill=(70, 88, 115), width=1)

    p = pts - center[None, None, :]
    x1 = p[:, :, 0] * cy - p[:, :, 1] * sy
    y1 = p[:, :, 0] * sy + p[:, :, 1] * cy
    z1 = p[:, :, 2]
    y2 = y1 * cp - z1 * sp
    z2 = y1 * sp + z1 * cp

    v_rot = np.stack([x1, y2, z2], axis=-1)
    nrm = np.cross(v_rot[:, 1, :] - v_rot[:, 0, :], v_rot[:, 2, :] - v_rot[:, 0, :])
    nlen = np.maximum(np.linalg.norm(nrm, axis=-1, keepdims=True), 1e-7)
    nrm /= nlen

    # Backface cull optional — keep double-sided shading so thin feathers/belts never vanish
    depths = v_rot[:, :, 1].mean(axis=1)
    order = np.argsort(depths)[::-1]

    sx = (v_rot[:, :, 0] * scale + panel_size * 0.5).astype(np.int32)
    sy_px = (-v_rot[:, :, 2] * scale + panel_size * 0.52).astype(np.int32)

    key_dir = np.array([0.45, -0.78, 0.50], dtype=np.float32)
    key_dir /= np.linalg.norm(key_dir)
    fill_dir = np.array([-0.65, -0.45, 0.25], dtype=np.float32)
    fill_dir /= np.linalg.norm(fill_dir)

    ndotk = np.clip(np.abs(np.sum(nrm * key_dir[None, :], axis=-1)), 0.0, 1.0)
    ndotf = np.clip(np.abs(np.sum(nrm * fill_dir[None, :], axis=-1)), 0.0, 1.0)
    rim = np.clip(1.0 - np.abs(nrm[:, 1]), 0.0, 1.0) ** 2.4

    shades = 0.26 + 0.62 * ndotk + 0.20 * ndotf + 0.22 * rim

    for ti in order:
        sh = float(shades[ti])
        c = cols[ti]
        r = int(min(255, max(0, c[0] * sh)))
        g = int(min(255, max(0, c[1] * sh)))
        b = int(min(255, max(0, c[2] * sh)))
        pdraw.polygon(
            [
                (int(sx[ti, 0]), int(sy_px[ti, 0])),
                (int(sx[ti, 1]), int(sy_px[ti, 1])),
                (int(sx[ti, 2]), int(sy_px[ti, 2])),
            ],
            fill=(r, g, b),
        )
    return panel


def render_fighter_sheet(slug: str, panel_size: int = 340) -> Path:
    npz = np.load(TMP_DIR / f"qa_snap_{slug}.npz")
    meta = json.loads((TMP_DIR / f"qa_snap_{slug}.json").read_text(encoding="utf-8"))
    mats = meta["materials"]

    rest_pts = npz["rest_tris"]
    rest_cols = _sample_triangle_colors(npz["rest_mids"], npz["rest_uvs"], mats)
    run_pts = npz["run_tris"]
    run_cols = _sample_triangle_colors(npz["run_mids"], npz["run_uvs"], mats)
    atk_pts = npz["atk_tris"]
    atk_cols = _sample_triangle_colors(npz["atk_mids"], npz["atk_uvs"], mats)

    flat = rest_pts.reshape(-1, 3)
    bmin, bmax = flat.min(axis=0), flat.max(axis=0)
    dims = np.maximum(bmax - bmin, 1e-4)
    zx_ratio = float(dims[1] / dims[0])
    center = 0.5 * (bmin + bmax)
    scale = (panel_size * 0.74) / float(np.max(dims))

    # Fighters face +Y in Blender -> rotate yaw by pi so FRONT shows face/eyes/chest!
    panels = [
        (f"1. FRONT ({len(rest_pts)} tris)", rest_pts, rest_cols, math.pi, math.radians(5.0)),
        ("2. 3/4 HERO", rest_pts, rest_cols, math.pi + math.radians(36.0), math.radians(14.0)),
        (f"3. SIDE (Z/X={zx_ratio:.2f})", rest_pts, rest_cols, math.pi + math.radians(90.0), math.radians(4.0)),
        (f"4. MID-{meta['run_clip'].upper()}", run_pts, run_cols, math.pi + math.radians(58.0), math.radians(10.0)),
        (f"5. MID-{meta['attack_clip'].upper()}", atk_pts, atk_cols, math.pi + math.radians(34.0), math.radians(12.0)),
    ]

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    sheet = Image.new("RGB", (panel_size * 5, panel_size + 44), (14, 18, 26))
    draw = ImageDraw.Draw(sheet)

    for idx, (label, pts, cols, yaw, pitch) in enumerate(panels):
        # Slightly zoom out on posed panels so big swings stay cleanly inside frame
        p_scale = scale * (0.88 if idx >= 3 else 1.0)
        panel = _render_panel(pts, cols, center, p_scale, yaw, pitch, panel_size=panel_size, z_floor=0.0)
        x_off = idx * panel_size
        sheet.paste(panel, (x_off, 44))
        hdr_col = (255, 92, 92) if ("SIDE" in label and zx_ratio < 0.64) else (224, 236, 250)
        draw.text((x_off + 12, 14), label, fill=hdr_col)

    out_path = OUT_DIR / f"blender_qa_{slug}.png"
    sheet.save(out_path, format="PNG")
    print(f"[QA] Saved 5-panel sheet -> {out_path.name} (W={dims[0]:.2f}m H={dims[2]:.2f}m D={dims[1]:.2f}m Z/X={zx_ratio:.2f})")
    return out_path


def render_projectiles_sheet(panel_size: int = 320) -> Path:
    slugs = [
        ("proj_presentbomb", "1. PRESENT BOMB"),
        ("proj_easteregg", "2. EASTER EGG"),
        ("proj_goldcoin", "3. GOLD COIN"),
        ("proj_potanvil", "4. POT-O'-GOLD ANVIL"),
        ("proj_heartarrow", "5. HEART ARROW"),
    ]
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    sheet = Image.new("RGB", (panel_size * 5, panel_size + 44), (14, 18, 26))
    draw = ImageDraw.Draw(sheet)

    for idx, (slug, title) in enumerate(slugs):
        npz = np.load(TMP_DIR / f"qa_snap_{slug}.npz")
        meta = json.loads((TMP_DIR / f"qa_snap_{slug}.json").read_text(encoding="utf-8"))
        pts = npz["rest_tris"]
        cols = _sample_triangle_colors(npz["rest_mids"], npz["rest_uvs"], meta["materials"])
        flat = pts.reshape(-1, 3)
        bmin, bmax = flat.min(axis=0), flat.max(axis=0)
        dims = np.maximum(bmax - bmin, 1e-4)
        center = 0.5 * (bmin + bmax)
        scale = (panel_size * 0.72) / float(np.max(dims))
        yaw = math.pi + math.radians(52.0 if "arrow" in slug else 34.0)
        pitch = math.radians(18.0)
        panel = _render_panel(pts, cols, center, scale, yaw, pitch, panel_size=panel_size, z_floor=0.0)
        x_off = idx * panel_size
        sheet.paste(panel, (x_off, 44))
        draw.text((x_off + 10, 14), f"{title} ({len(pts)}t)", fill=(235, 224, 188))

    out_path = OUT_DIR / "blender_qa_projectiles.png"
    sheet.save(out_path, format="PNG")
    print(f"[QA] Saved 5-panel projectiles sheet -> {out_path.name}")
    return out_path


def main():
    for slug in ("santa", "bunny", "leprechaun", "cupid"):
        render_fighter_sheet(slug)
    render_projectiles_sheet()


if __name__ == "__main__":
    main()
