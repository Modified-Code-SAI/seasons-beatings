#!/usr/bin/env python3
"""Build Sculpted 3D Playable Stage Dioramas in Blender 5.2.4 LTS for Season's Beatings.

Exports compact Draco-compressed GLBs (`export_image_format="NONE"`) with semantic
material names (`StageMat_*`) that Three.js binds to shared 512x512 4-map baked PBR
stacks + world-space weathering shaders at zero extra asset-footprint cost!

Exact Alignment to `src/core/contracts.js` `STAGES[id]` (glTF Y-up = Blender Z-up;
glTF +Z toward camera = Blender -Y; glTF -Z into backdrop = Blender +Y):
  - `stage_north_pole.glb`         : mainDeck [-7.8..7.8, y=0], 3 curved gilded sleighs
  - `stage_emerald_cliffs.glb`     : mainDeck [-8.2..8.2, y=0], 55+ hex basalt pillars, oak frame, braziers
  - `stage_cottontail_orchard.glb` : mainDeck [-7.4..7.4, y=0], stone/moss terrace, giant eggs, trellis
  - `stage_valentine_sanctuary.glb`: mainDeck [-7.2..7.2, y=0], rose-quartz marble temple, fluted arches
"""

from __future__ import annotations

import math
import random
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import char_kit as ck  # noqa: E402


# ---------------------------------------------------------------------------
# Stage Sculpting Primitives (glTF-space coords helper: x, y_up, z_cam -> Blender x, -z_cam, y_up)
# ---------------------------------------------------------------------------

def g2b(x: float, y_up: float, z_cam: float) -> tuple[float, float, float]:
    """Convert Three.js/glTF world coords (X right, Y up, Z toward camera) to Blender (X, -Z, Y)."""
    return (x, -z_cam, y_up)


def make_hex_prism(
    name: str,
    radius: float,
    z_top: float,
    z_bot: float,
    center_xy: tuple[float, float],
    bevel_w: float = 0.045,
    taper_bot: float = 0.82,
    mat=None,
    uv_scale: float = 0.45,
):
    """Beveled Giant's Causeway hexagonal basalt column (vertical along Blender Z)."""
    bm = bmesh.new()
    top_ring = []
    bot_ring = []
    cx, cy = center_xy
    for i in range(6):
        ang = (math.pi / 3.0) * i + math.pi / 6.0
        ca, sa = math.cos(ang), math.sin(ang)
        top_ring.append(bm.verts.new((cx + ca * radius, cy + sa * radius, z_top)))
        bot_ring.append(bm.verts.new((cx + ca * radius * taper_bot, cy + sa * radius * taper_bot, z_bot)))
    for i in range(6):
        inext = (i + 1) % 6
        bm.faces.new((bot_ring[i], bot_ring[inext], top_ring[inext], top_ring[i]))
    bm.faces.new(top_ring)
    bm.faces.new(list(reversed(bot_ring)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel_w > 1e-4:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=min(bevel_w, radius * 0.22),
            segments=2,
            profile=0.65,
            affect="EDGES",
            clamp_overlap=True,
        )
    return ck._finalize_mesh_obj(name, bm, mat=mat, uv_mode="box", uv_scale=uv_scale, smooth=False)


def make_gable_prism(
    name: str,
    width_x: float,
    depth_y: float,
    wall_h: float,
    roof_h: float,
    center_b: tuple[float, float, float],
    mat=None,
    uv_scale: float = 0.35,
):
    """Triangular gable prism extruded along Blender Y (wall base at center_b.z)."""
    bm = bmesh.new()
    hw = width_x * 0.5
    hd = depth_y * 0.5
    cx, cy, cz = center_b
    # Front (y = -hd) and Back (y = +hd) pentagons
    pts_2d = [(-hw, 0.0), (hw, 0.0), (hw, wall_h), (0.0, wall_h + roof_h), (-hw, wall_h)]
    vf = [bm.verts.new((cx + px, cy - hd, cz + pz)) for px, pz in pts_2d]
    vb = [bm.verts.new((cx + px, cy + hd, cz + pz)) for px, pz in pts_2d]
    n = len(pts_2d)
    for i in range(n):
        inext = (i + 1) % n
        bm.faces.new((vf[i], vf[inext], vb[inext], vb[i]))
    bm.faces.new(list(reversed(vf)))
    bm.faces.new(vb)
    return ck._finalize_mesh_obj(name, bm, mat=mat, uv_mode="box", uv_scale=uv_scale, smooth=False)


def make_curved_sleigh_platform(
    prefix: str,
    min_x: float,
    max_x: float,
    top_y: float,
    z_cam: float,
    mats: dict,
):
    """Sculpted curved Bavarian holiday sleigh platform with flat walkable top at exact `top_y`!"""
    cx = 0.5 * (min_x + max_x)
    w = max_x - min_x
    hw = w * 0.5
    d_y = 1.65  # depth along Z_cam

    # Flat walkable wooden-and-velvet landing deck right at top_y (top face at z = top_y!)
    ck.make_beveled_box(
        f"{prefix}_Deck",
        (w, d_y, 0.20),
        g2b(cx, top_y - 0.10, z_cam),
        bevel_w=0.04,
        bevel_seg=2,
        mat=mats["timber_deck"],
        uv_scale=0.55,
    )
    # Recessed crimson velvet cushion stripe along center
    ck.make_beveled_box(
        f"{prefix}_VelvetSeat",
        (w - 0.34, d_y * 0.58, 0.04),
        g2b(cx, top_y - 0.005, z_cam),
        bevel_w=0.015,
        bevel_seg=1,
        mat=mats["velvet"],
        uv_scale=0.9,
    )
    # Sculpted curved sleigh sidewalls & ornamental curled prows at both left/right ends
    for side_idx, sx in enumerate((-1.0, 1.0)):
        # Sweeping ornamental brass rail curling gracefully outward at outer edge
        for sy in (-0.68, 0.68):
            rail_pts = [
                g2b(cx + sx * (hw - 0.25), top_y - 0.04, z_cam + sy),
                g2b(cx + sx * (hw + 0.10), top_y + 0.06, z_cam + sy),
                g2b(cx + sx * (hw + 0.34), top_y + 0.32, z_cam + sy),
                g2b(cx + sx * (hw + 0.24), top_y + 0.48, z_cam + sy),
                g2b(cx + sx * (hw + 0.08), top_y + 0.42, z_cam + sy),
            ]
            ck.make_tube(
                f"{prefix}_ProwRail_{side_idx}_{sy:.1f}",
                rail_pts,
                [0.048, 0.044, 0.038, 0.030, 0.024],
                segments=8,
                mat=mats["brass"],
            )
        # Sculpted wooden sleigh end-panel below deck
        ck.make_beveled_box(
            f"{prefix}_EndPanel_{side_idx}",
            (0.18, d_y - 0.12, 0.24),
            g2b(cx + sx * (hw + 0.02), top_y - 0.08, z_cam),
            rotation=(0.0, sx * 0.28, 0.0),
            bevel_w=0.03,
            bevel_seg=1,
            mat=mats["timber_trim"],
            uv_scale=0.6,
        )

    # Twin gleaming scrolled golden runners cleanly underneath the hull!
    for r_idx, ry in enumerate((-0.56, 0.56)):
        run_pts = [
            g2b(cx - hw - 0.38, top_y - 0.08, z_cam + ry),
            g2b(cx - hw - 0.48, top_y - 0.30, z_cam + ry),
            g2b(cx - hw - 0.20, top_y - 0.48, z_cam + ry),
            g2b(cx, top_y - 0.48, z_cam + ry),
            g2b(cx + hw + 0.20, top_y - 0.48, z_cam + ry),
            g2b(cx + hw + 0.48, top_y - 0.30, z_cam + ry),
            g2b(cx + hw + 0.38, top_y - 0.08, z_cam + ry),
        ]
        ck.make_tube(f"{prefix}_Runner_{r_idx}", run_pts, [0.032, 0.040, 0.046, 0.048, 0.046, 0.040, 0.032], segments=8, mat=mats["brass"])
        # Vertical brass struts connecting deck to runners
        for sx_off in (-hw * 0.58, 0.0, hw * 0.58):
            ck.make_lathe(
                f"{prefix}_Strut_{r_idx}_{sx_off:.2f}",
                [(0.036, 0.0), (0.028, 0.16), (0.038, 0.32)],
                segments=8,
                mat=mats["brass"],
                location=g2b(cx + sx_off, top_y - 0.48, z_cam + ry),
            )
    # Magical golden hover-ring trim beneath sleigh
    ck.make_torus(
        f"{prefix}_HoverGlow",
        hw * 0.62,
        0.032,
        24,
        7,
        mat=mats["hover_gold"],
        location=g2b(cx, top_y - 0.54, z_cam),
        scale=(1.25, 0.42, 1.0),
    )


def _shared_stage_materials() -> dict:
    """Create semantic stage material slots (zero embedded images; Three.js binds full PBR stacks!)."""
    return {
        "timber_deck": ck.make_flat_mat("StageMat_TimberDeck", "#9C7858", metallic=0.04, roughness=0.76),
        "timber_trim": ck.make_flat_mat("StageMat_TimberTrim", "#6A4A32", metallic=0.05, roughness=0.72),
        "slate_roof": ck.make_flat_mat("StageMat_SlateRoof", "#586882", metallic=0.08, roughness=0.66),
        "bavarian_stone": ck.make_flat_mat("StageMat_BavarianStone", "#565C6B", metallic=0.04, roughness=0.82),
        "snow_fur": ck.make_flat_mat("StageMat_SnowFur", "#E2ECF8", metallic=0.02, roughness=0.84),
        "icicle": ck.make_flat_mat("StageMat_Icicle", "#BDE6FF", metallic=0.05, roughness=0.14),
        "brass": ck.make_flat_mat("StageMat_Brass", "#E4B858", metallic=0.86, roughness=0.30),
        "bronze": ck.make_flat_mat("StageMat_HammeredBronze", "#BD7C44", metallic=0.82, roughness=0.40),
        "velvet": ck.make_flat_mat("StageMat_Velvet", "#C21C34", metallic=0.04, roughness=0.86),
        "dark_iron": ck.make_flat_mat("StageMat_DarkIron", "#2B313D", metallic=0.78, roughness=0.46),
        "lantern_glow": ck.make_flat_mat("StageMat_LanternGlow", "#FFCF70", metallic=0.0, roughness=0.22, emission_hex="#FFAA38", emission_strength=2.2),
        "window_glow": ck.make_flat_mat("StageMat_WindowGlow", "#FFE29E", metallic=0.0, roughness=0.25, emission_hex="#FFA834", emission_strength=1.9),
        "hover_gold": ck.make_flat_mat("StageMat_HoverGold", "#FFE38C", metallic=0.2, roughness=0.22, emission_hex="#F59E0B", emission_strength=2.2),
        "hex_basalt": ck.make_flat_mat("StageMat_HexBasalt", "#58626E", metallic=0.06, roughness=0.78),
        "flagstone_moss": ck.make_flat_mat("StageMat_FlagstoneMoss", "#9B9884", metallic=0.04, roughness=0.72),
        "moss": ck.make_flat_mat("StageMat_Moss", "#3F8E3E", metallic=0.0, roughness=0.88),
        "easter_egg": ck.make_flat_mat("StageMat_EasterEgg", "#D4B8F0", metallic=0.08, roughness=0.20),
        "rose_marble": ck.make_flat_mat("StageMat_RoseMarble", "#CCA6B6", metallic=0.05, roughness=0.36),
        "rose_marble_light": ck.make_flat_mat("StageMat_RoseMarbleLight", "#EAD8E0", metallic=0.04, roughness=0.32),
        "rose_gold": ck.make_flat_mat("StageMat_RoseGold", "#EAA89C", metallic=0.86, roughness=0.26),
        "rose_crystal": ck.make_flat_mat("StageMat_RoseCrystal", "#FF9EC4", metallic=0.1, roughness=0.16, emission_hex="#F472B6", emission_strength=1.6),
    }


# ===========================================================================
# 1. NORTH POLE ROOFTOP WORKSHOP (Plates 1 & 2!)
# ===========================================================================
def build_stage_north_pole() -> dict:
    ck.reset_scene()
    mats = _shared_stage_materials()
    rng = random.Random(2026)

    # 1. Main Playable Weathered Bavarian Timber Rooftop Deck (top exactly at y_gltf = 0.0!)
    # Planked walking surface spanning [-7.8..7.8] x [-2.4..2.4]
    ck.make_beveled_box("NP_MainDeck", (15.6, 4.8, 0.34), g2b(0.0, -0.17, 0.0), bevel_w=0.06, bevel_seg=2, mat=mats["timber_deck"], uv_scale=0.35)
    # Chunky weathered oak perimeter curb beams with brass corner brackets
    ck.make_beveled_box("NP_FrontBeam", (15.9, 0.42, 0.42), g2b(0.0, -0.20, 2.38), bevel_w=0.05, bevel_seg=2, mat=mats["timber_trim"], uv_scale=0.45)
    ck.make_beveled_box("NP_BackBeam", (15.9, 0.42, 0.42), g2b(0.0, -0.20, -2.38), bevel_w=0.05, bevel_seg=2, mat=mats["timber_trim"], uv_scale=0.45)
    for sx in (-1.0, 1.0):
        ck.make_beveled_box(f"NP_SideBeam_{sx}", (0.44, 5.1, 0.44), g2b(sx * 7.78, -0.20, 0.0), bevel_w=0.05, bevel_seg=2, mat=mats["timber_trim"], uv_scale=0.45)
        for sz in (-2.38, 2.38):
            ck.make_beveled_box(f"NP_CornerCap_{sx}_{sz}", (0.56, 0.56, 0.50), g2b(sx * 7.82, -0.18, sz), bevel_w=0.05, bevel_seg=2, mat=mats["brass"], uv_scale=0.8)

    # 2. Sloped Snow-Dusted Slate Front Eave Skirt + Continuous Undulating Sculpted Snow Cornices (ZERO pearl beads!)
    ck.make_beveled_box(
        "NP_FrontSlateEave",
        (16.4, 2.2, 0.30),
        g2b(0.0, -0.82, 2.92),
        rotation=(-0.44, 0.0, 0.0),
        bevel_w=0.05,
        bevel_seg=2,
        mat=mats["slate_roof"],
        uv_scale=0.40,
    )
    # Continuous smooth sculpted snow-drift ribbons hugging upper lip & lower slate eave organically!
    upper_snow_pts, upper_snow_rads = [], []
    lower_snow_pts, lower_snow_rads = [], []
    for i in range(25):
        u = i / 24.0
        px = -7.95 + u * 15.9
        wave_y = 0.045 * math.sin(u * math.pi * 7.0) + 0.025 * math.cos(u * math.pi * 13.0)
        wave_z = 0.06 * math.sin(u * math.pi * 5.0)
        upper_snow_pts.append(g2b(px, -0.02 + wave_y * 0.5, 2.48 + wave_z))
        upper_snow_rads.append((0.18 + 0.04 * math.sin(u * math.pi * 9.0), 0.32 + 0.05 * math.cos(u * math.pi * 6.0)))
        lower_snow_pts.append(g2b(px, -1.14 + wave_y, 3.74 + wave_z * 0.7))
        lower_snow_rads.append((0.19 + 0.05 * math.cos(u * math.pi * 8.0), 0.30 + 0.05 * math.sin(u * math.pi * 11.0)))
    ck.make_tube("NP_SnowDriftUpper", upper_snow_pts, upper_snow_rads, segments=10, mat=mats["snow_fur"], uv_scale=0.45)
    ck.make_tube("NP_SnowDriftLower", lower_snow_pts, lower_snow_rads, segments=10, mat=mats["snow_fur"], uv_scale=0.45)
    # Sparkling irregular crystalline icicles tucked organically along lower eave
    for i in range(26):
        px = -7.6 + (i / 25.0) * 15.2 + rng.uniform(-0.18, 0.18)
        ilen = rng.uniform(0.28, 0.78)
        irad = rng.uniform(0.036, 0.068)
        ck.make_lathe(
            f"NP_Icicle_{i}",
            [(0.004, -ilen), (irad * 0.52, -ilen * 0.45), (irad, 0.0)],
            segments=7,
            mat=mats["icicle"],
            location=g2b(px, -1.24, 3.80 + rng.uniform(-0.05, 0.05)),
        )

    # 3. Back Railing Fence & Ornate Hanging Glass Lantern Posts (z_gltf = -2.28)
    for rail_y in (0.36, 0.84):
        ck.make_beveled_box(f"NP_BackRail_{rail_y}", (15.4, 0.12, 0.10), g2b(0.0, rail_y, -2.28), bevel_w=0.02, bevel_seg=1, mat=mats["timber_trim"], uv_scale=0.6)
    for px in (-7.4, -5.2, -3.0, 3.0, 5.2, 7.4):
        ck.make_beveled_box(f"NP_Post_{px:.1f}", (0.24, 0.24, 1.18), g2b(px, 0.56, -2.28), bevel_w=0.03, bevel_seg=1, mat=mats["timber_trim"], uv_scale=0.6)
        ck.make_ellipsoid(f"NP_PostCap_{px:.1f}", (0.16, 0.16, 0.11), g2b(px, 1.18, -2.28), segs=8, rings=5, mat=mats["brass"])
    # Tall ornate hanging street-lantern posts at both outer ends & mid-back!
    for lx in (-7.45, -3.25, 3.25, 7.45):
        post_h = 2.65 if abs(lx) > 5.0 else 2.20
        ck.make_beveled_box(f"NP_LampPost_{lx:.1f}", (0.18, 0.18, post_h), g2b(lx, post_h * 0.5, -2.22), bevel_w=0.025, bevel_seg=1, mat=mats["dark_iron"])
        arm_dir = -1.0 if lx > 0 else 1.0
        ck.make_tube(
            f"NP_LampArm_{lx:.1f}",
            [g2b(lx, post_h - 0.12, -2.22), g2b(lx + arm_dir * 0.34, post_h + 0.14, -2.02), g2b(lx + arm_dir * 0.52, post_h - 0.02, -1.88)],
            [0.04, 0.035, 0.028],
            segments=7,
            mat=mats["dark_iron"],
        )
        lan_pos = g2b(lx + arm_dir * 0.52, post_h - 0.28, -1.88)
        ck.make_lathe(f"NP_LampGlass_{lx:.1f}", [(0.11, -0.18), (0.16, 0.02), (0.13, 0.18)], segments=6, mat=mats["lantern_glow"], location=lan_pos)
        ck.make_lathe(f"NP_LampCap_{lx:.1f}", [(0.22, 0.17), (0.08, 0.32), (0.02, 0.38)], segments=6, mat=mats["dark_iron"], location=lan_pos)

    # 4. Cozy Dark-Stone & Half-Timber Bavarian Workshop Dormer (Center-Back, z_gltf = -4.2, Plate 2!)
    # Rich dark alpine masonry + warm wood beams + warm glowing paned windows (NOT bright flat white!)
    wx, wz = 0.0, -4.15
    make_gable_prism("NP_WorkshopBody", 6.2, 3.2, 2.55, 2.35, g2b(wx, -0.35, wz), mat=mats["bavarian_stone"], uv_scale=0.35)
    # Dark half-timber decorative wood frame ribs across front wall
    for bx in (-2.95, -1.5, 0.0, 1.5, 2.95):
        ck.make_beveled_box(f"NP_WallPost_{bx:.1f}", (0.20, 0.22, 2.75), g2b(bx, 1.05, wz + 1.62), bevel_w=0.025, bevel_seg=1, mat=mats["timber_trim"])
    ck.make_beveled_box("NP_WallCrossBeam", (6.2, 0.24, 0.22), g2b(0.0, 2.22, wz + 1.64), bevel_w=0.025, bevel_seg=1, mat=mats["timber_trim"])
    # Warm glowing Bavarian multi-pane workshop windows + gable rose window!
    for win_x in (-1.45, 1.45):
        ck.make_beveled_box(f"NP_WinFrame_{win_x:.1f}", (1.28, 0.24, 1.38), g2b(win_x, 1.25, wz + 1.66), bevel_w=0.03, bevel_seg=1, mat=mats["timber_trim"])
        ck.make_beveled_box(f"NP_WinGlow_{win_x:.1f}", (1.06, 0.14, 1.16), g2b(win_x, 1.25, wz + 1.72), bevel_w=0.01, bevel_seg=1, mat=mats["window_glow"])
        ck.make_beveled_box(f"NP_WinMulV_{win_x:.1f}", (0.08, 0.18, 1.18), g2b(win_x, 1.25, wz + 1.76), bevel_w=0.01, bevel_seg=1, mat=mats["timber_trim"])
        ck.make_beveled_box(f"NP_WinMulH_{win_x:.1f}", (1.08, 0.18, 0.08), g2b(win_x, 1.25, wz + 1.76), bevel_w=0.01, bevel_seg=1, mat=mats["timber_trim"])
    # Cozy arched wooden workshop door at center
    ck.make_beveled_box("NP_DoorFrame", (1.24, 0.28, 1.85), g2b(0.0, 0.90, wz + 1.64), bevel_w=0.04, bevel_seg=1, mat=mats["timber_trim"])
    ck.make_beveled_box("NP_DoorGlow", (0.82, 0.12, 0.72), g2b(0.0, 1.32, wz + 1.76), bevel_w=0.01, bevel_seg=1, mat=mats["window_glow"])
    # Circular attic gable clock window
    ck.make_torus("NP_AtticFrame", 0.56, 0.08, 16, 7, mat=mats["brass"], location=g2b(0.0, 3.20, wz + 1.68), rotation=(math.pi * 0.5, 0.0, 0.0))
    ck.make_lathe("NP_AtticGlow", [(0.50, -0.04), (0.50, 0.04)], segments=16, mat=mats["window_glow"], location=g2b(0.0, 3.20, wz + 1.66), rotation=(math.pi * 0.5, 0.0, 0.0))

    # Steep Snow-Laden Bavarian Gable Roof Slopes + Plush Snow Cap + Chimney Stack
    for side_idx, sx in enumerate((-1.0, 1.0)):
        ck.make_beveled_box(
            f"NP_RoofSlope_{side_idx}",
            (4.35, 3.95, 0.28),
            g2b(sx * 1.76, 3.38, wz),
            rotation=(0.0, sx * 0.64, 0.0),
            bevel_w=0.05,
            bevel_seg=2,
            mat=mats["slate_roof"],
            uv_scale=0.45,
        )
        ck.make_beveled_box(
            f"NP_RoofSnow_{side_idx}",
            (4.42, 4.02, 0.22),
            g2b(sx * 1.76, 3.55, wz),
            rotation=(0.0, sx * 0.64, 0.0),
            bevel_w=0.07,
            bevel_seg=2,
            mat=mats["snow_fur"],
            uv_scale=0.45,
        )
    # Stone chimney stack on left roof slope with brass steam crown (Plate 2!)
    ck.make_beveled_box("NP_ChimneyStack", (1.05, 1.05, 3.4), g2b(-2.65, 3.85, wz - 0.15), bevel_w=0.06, bevel_seg=2, mat=mats["bavarian_stone"], uv_scale=0.5)
    ck.make_beveled_box("NP_ChimneyCrown", (1.28, 1.28, 0.34), g2b(-2.65, 5.55, wz - 0.15), bevel_w=0.05, bevel_seg=2, mat=mats["brass"], uv_scale=0.7)
    ck.make_torus("NP_ChimneySnow", 0.58, 0.14, 14, 7, mat=mats["snow_fur"], location=g2b(-2.65, 5.74, wz - 0.15))

    # 5. Steampunk Clockwork Underside, Crimson Holiday Swags & Hanging Bells (y_gltf = -1.2..-4.1)
    # Tapered stone & iron rocky under-hull
    ck.make_lathe(
        "NP_UnderHull",
        [(0.6, -4.1), (2.4, -3.5), (4.8, -2.5), (6.8, -1.4), (7.6, -0.35)],
        segments=14,
        mat=mats["bavarian_stone"],
        location=g2b(0.0, 0.0, -0.15),
        elliptical_xy=(1.02, 0.36),
        uv_mode="box",
        uv_scale=0.35,
    )
    # Heavy riveted iron structural trusses beneath deck
    for tx in (-5.6, -2.8, 0.0, 2.8, 5.6):
        ck.make_beveled_box(f"NP_UnderStrut_{tx:.1f}", (0.28, 0.28, 2.2), g2b(tx, -1.6, 1.35), rotation=(0.35, tx * 0.04, 0.0), bevel_w=0.03, bevel_seg=1, mat=mats["dark_iron"])
    # Draped Festive Crimson Velvet Swags & Hanging Golden Bells along front underside (Plate 2!)
    swag_anchors = [-6.8, -4.1, -1.4, 1.4, 4.1, 6.8]
    for si in range(len(swag_anchors) - 1):
        x0, x1 = swag_anchors[si], swag_anchors[si + 1]
        pts = []
        for k in range(7):
            u = k / 6.0
            sx_p = x0 + (x1 - x0) * u
            sy_p = -1.35 - math.sin(u * math.pi) * 0.72
            pts.append(g2b(sx_p, sy_p, 2.65))
        ck.make_tube(f"NP_Swag_{si}", pts, [0.14, 0.18, 0.21, 0.22, 0.21, 0.18, 0.14], segments=9, mat=mats["velvet"])
    for bi, bx in enumerate(swag_anchors):
        # Gold rosette + hanging sleigh bell!
        ck.make_ellipsoid(f"NP_Rosette_{bi}", (0.22, 0.18, 0.22), g2b(bx, -1.34, 2.70), segs=10, rings=7, mat=mats["brass"])
        bell_z = -2.05 if bi in (1, 2, 3, 4) else -1.85
        ck.make_lathe(
            f"NP_Bell_{bi}",
            [(0.28, 0.0), (0.23, 0.12), (0.17, 0.34), (0.11, 0.48), (0.04, 0.56)],
            segments=12,
            mat=mats["brass"],
            location=g2b(bx, bell_z, 2.55),
        )

    # 6. THREE Sculpted Curved Gilded Sleigh Platforms (EXACT `STAGES.north_pole.platforms`!)
    make_curved_sleigh_platform("NP_SleighL", -6.1, -2.5, 2.55, 0.0, mats)
    make_curved_sleigh_platform("NP_SleighR", 2.5, 6.1, 2.55, 0.0, mats)
    make_curved_sleigh_platform("NP_SleighTop", -2.0, 2.0, 4.85, 0.0, mats)

    dest = ck.MODELS_DIR / "stage_north_pole.glb"
    ck.export_stage_glb(dest)
    return {"id": "stage_north_pole", "path": str(dest)}


# ===========================================================================
# 2. EMERALD POT-O'-GOLD CLIFFS (Plate 3 — Giant's Causeway Hex-Basalt!)
# ===========================================================================
def build_stage_emerald_cliffs() -> dict:
    ck.reset_scene()
    mats = _shared_stage_materials()
    rng = random.Random(3031)

    # 1. Sunlit Weathered Irish Flagstone Center Court (top face at y_gltf = 0.0!)
    ck.make_beveled_box("EC_FlagstoneCourt", (13.6, 3.9, 0.36), g2b(0.0, -0.18, 0.0), bevel_w=0.05, bevel_seg=2, mat=mats["flagstone_moss"], uv_scale=0.38)

    # 2. Thick Rough-Hewn Weathered Oak Timber Boardwalk Frame (Plate 3 Iconic Frame!)
    # Front & back weathered oak plank edges + thick left & right timber platforms flush at y = 0.0!
    for i in range(4):
        pz = 2.05 + i * 0.16
        ck.make_beveled_box(f"EC_FrontPlank_{i}", (15.8, 0.15, 0.34), g2b(0.0, -0.16, pz), bevel_w=0.025, bevel_seg=1, mat=mats["timber_deck"], uv_scale=0.45)
    ck.make_beveled_box("EC_FrontRimBeam", (16.4, 0.46, 0.44), g2b(0.0, -0.20, 2.56), bevel_w=0.05, bevel_seg=2, mat=mats["timber_trim"], uv_scale=0.42)
    ck.make_beveled_box("EC_BackRimBeam", (16.4, 0.46, 0.44), g2b(0.0, -0.20, -2.35), bevel_w=0.05, bevel_seg=2, mat=mats["timber_trim"], uv_scale=0.42)
    for sx in (-1.0, 1.0):
        # Wide stepped oak plank apron on left and right ledges (matching Plate 3!)
        for pi in range(5):
            px = sx * (6.75 + pi * 0.30)
            ck.make_beveled_box(f"EC_SidePlank_{sx}_{pi}", (0.28, 4.9, 0.36), g2b(px, -0.17, 0.10), bevel_w=0.025, bevel_seg=1, mat=mats["timber_deck"], uv_scale=0.45)
        ck.make_beveled_box(f"EC_SideRim_{sx}", (0.44, 5.15, 0.46), g2b(sx * 8.15, -0.21, 0.10), bevel_w=0.05, bevel_seg=2, mat=mats["timber_trim"], uv_scale=0.45)

    # 3. Authentic Giant's Causeway Interlocking Beveled Hexagonal Basalt Columns Pedestal!
    # Staggered multi-row hexagonal cliff skirt tapering organically downward to y = -3.8!
    col_idx = 0
    for row_z in (2.85, 2.05, 1.05, 0.0, -1.05, -2.10, -2.75):
        nx = 15 if abs(row_z) > 1.8 else 13
        span_x = 16.6 if abs(row_z) < 2.4 else 15.8
        for ix in range(nx):
            t = (ix / max(1, nx - 1)) * 2.0 - 1.0  # -1..1
            # Keep solid core beneath deck, staggered perimeter columns jutting out organically!
            if abs(row_z) < 1.8 and abs(t) < 0.72:
                continue
            cx = t * (span_x * 0.5) + (0.35 if int(abs(row_z) * 10) % 2 else 0.0)
            cz_cam = row_z + rng.uniform(-0.18, 0.18)
            rad = rng.uniform(0.62, 0.88)
            # Outer columns step down organically; center bottom tapers deeply into gorge!
            edge_dist = math.sqrt((t * 0.92) ** 2 + (row_z / 3.2) ** 2)
            z_top = -0.24 - max(0.0, edge_dist - 0.82) * 0.52 + rng.uniform(-0.10, 0.08)
            z_bot = -3.65 + edge_dist * 1.45 + rng.uniform(-0.45, 0.45)
            z_bot = min(z_top - 0.65, z_bot)
            make_hex_prism(
                f"EC_HexCol_{col_idx}",
                radius=rad,
                z_top=z_top,
                z_bot=z_bot,
                center_xy=(cx, -cz_cam),
                bevel_w=0.055,
                taper_bot=rng.uniform(0.76, 0.92),
                mat=mats["hex_basalt"],
                uv_scale=0.38,
            )
            # Restrained emerald moss cushions tucked ONLY on side/back ledges (keeps front basalt crisp slate like Plate 3!)
            if (abs(t) > 0.78 or row_z < -2.2) and row_z < 1.6:
                if rng.random() < 0.55:
                    ck.make_ellipsoid(
                        f"EC_Moss_{col_idx}",
                        (rad * 0.62, rad * 0.52, 0.12),
                        g2b(cx + rng.uniform(-0.1, 0.1), z_top + 0.02, cz_cam),
                        segs=8,
                        rings=5,
                        flatten_bottom=0.45,
                        mat=mats["moss"],
                    )
            col_idx += 1

    # Central deep rocky basalt keel beneath court so underside is 100% solid from below
    for k_idx, (kx, kz, kr, kb) in enumerate([
        (0.0, 0.0, 4.2, -3.9),
        (-3.6, 0.2, 3.1, -3.4),
        (3.6, 0.2, 3.1, -3.4),
        (-6.2, 0.0, 2.2, -2.7),
        (6.2, 0.0, 2.2, -2.7),
    ]):
        make_hex_prism(f"EC_CoreKeel_{k_idx}", kr, -0.32, kb, (kx, -kz), bevel_w=0.12, taper_bot=0.58, mat=mats["hex_basalt"], uv_scale=0.30)

    # 4. Low Mossy Celtic Ruin Blocks + Tucked Pastel Painted Eggs along Back Edge (Plate 3!)
    ruin_specs = [
        (-5.8, -2.55, 1.35, 0.72, 0.68, 0.12),
        (-3.2, -2.62, 1.65, 0.56, 0.74, -0.06),
        (0.0, -2.65, 2.15, 0.48, 0.72, 0.04),
        (3.4, -2.60, 1.55, 0.62, 0.70, 0.08),
        (5.9, -2.52, 1.30, 0.78, 0.68, -0.10),
    ]
    for ri, (rx, rz, rw, rh, rd, ryaw) in enumerate(ruin_specs):
        ck.make_beveled_box(f"EC_Ruin_{ri}", (rw, rd, rh), g2b(rx, rh * 0.5 - 0.06, rz), rotation=(0, 0, ryaw), bevel_w=0.07, bevel_seg=2, mat=mats["flagstone_moss"], uv_scale=0.5)
        ck.make_ellipsoid(f"EC_RuinMoss_{ri}", (rw * 0.46, rd * 0.48, 0.14), g2b(rx, rh - 0.02, rz), segs=9, rings=5, flatten_bottom=0.4, mat=mats["moss"])
    # Glossy pastel eggs nestled in the back mossy stones (Plate 3 detail!)
    for ei, (ex, ez, esc) in enumerate([(-4.4, -2.28, 0.22), (-4.0, -2.36, 0.18), (4.1, -2.32, 0.21), (4.5, -2.26, 0.17), (-1.4, -2.38, 0.18)]):
        ck.make_ellipsoid(f"EC_NestEgg_{ei}", (esc * 0.78, esc * 0.78, esc * 1.15), g2b(ex, esc * 0.9, ez), rotation=(0.18, 0.15 * (ei % 2 - 0.5), 0), segs=10, rings=7, taper_z=-0.22, mat=mats["easter_egg"], uv_mode="sphere")

    # 5. Twin Ornate Hammered-Bronze Celtic Tripod Fire Braziers at Both Ledges (Plate 3!)
    for side, sx in (("L", -1.0), ("R", 1.0)):
        bx, bz = sx * 7.65, -0.35
        # Octagonal carved stone brazier plinth
        make_hex_prism(f"EC_BrazierBase_{side}", 0.76, 0.30, -0.10, (bx, -bz), bevel_w=0.05, taper_bot=1.08, mat=mats["hex_basalt"], uv_scale=0.6)
        # Sculpted fluted hammered-bronze bowl + riveted rim + glowing coal bed
        ck.make_lathe(
            f"EC_BrazierBowl_{side}",
            [(0.34, 0.28), (0.48, 0.42), (0.68, 0.62), (0.74, 0.78), (0.64, 0.80), (0.58, 0.66)],
            segments=16,
            mat=mats["bronze"],
            location=g2b(bx, 0.0, bz),
        )
        ck.make_torus(f"EC_BrazierRim_{side}", 0.72, 0.065, 16, 7, mat=mats["brass"], location=g2b(bx, 0.76, bz))
        ck.make_ellipsoid(f"EC_BrazierCoals_{side}", (0.54, 0.54, 0.16), g2b(bx, 0.74, bz), segs=10, rings=6, mat=mats["lantern_glow"])
        for leg_i in range(4):
            ang = (math.pi * 0.5) * leg_i + math.pi * 0.25
            ck.make_beveled_box(
                f"EC_BrazierLeg_{side}_{leg_i}",
                (0.14, 0.24, 0.52),
                g2b(bx + math.cos(ang) * 0.54, 0.48, bz + math.sin(ang) * 0.54),
                rotation=(0.0, 0.0, -ang),
                bevel_w=0.025,
                bevel_seg=1,
                mat=mats["bronze"],
            )

    # 6. Twin Sculpted Beveled Floating Basalt Platforms with Hammered-Bronze Corner Brackets!
    for p_id, min_x, max_x, py in (("L", -6.4, -2.8, 2.7), ("R", 2.8, 6.4, 2.7)):
        cx = 0.5 * (min_x + max_x)
        w = max_x - min_x
        ck.make_beveled_box(f"EC_PlatTop_{p_id}", (w, 1.85, 0.28), g2b(cx, py - 0.14, 0.0), bevel_w=0.055, bevel_seg=2, mat=mats["flagstone_moss"], uv_scale=0.45)
        # Beveled basalt rock cluster hanging underneath
        for ci, (ox, oy, orad, oh) in enumerate([(-1.0, 0.0, 0.65, 0.55), (0.0, 0.05, 0.78, 0.74), (1.0, -0.04, 0.64, 0.52)]):
            make_hex_prism(f"EC_PlatRock_{p_id}_{ci}", orad, py - 0.22, py - 0.22 - oh, (cx + ox, -oy), bevel_w=0.045, taper_bot=0.68, mat=mats["hex_basalt"], uv_scale=0.45)
        # Hammered-bronze Celtic corner brackets
        for bx_s in (-1.0, 1.0):
            for bz_s in (-1.0, 1.0):
                ck.make_beveled_box(
                    f"EC_PlatBrk_{p_id}_{bx_s}_{bz_s}",
                    (0.36, 0.36, 0.34),
                    g2b(cx + bx_s * (w * 0.5 - 0.12), py - 0.14, bz_s * 0.84),
                    bevel_w=0.03,
                    bevel_seg=1,
                    mat=mats["bronze"],
                )

    dest = ck.MODELS_DIR / "stage_emerald_cliffs.glb"
    ck.export_stage_glb(dest)
    return {"id": "stage_emerald_cliffs", "path": str(dest)}


# ===========================================================================
# 3. COTTONTAIL FLOATING ORCHARD (Sunlit Spring Terrace!)
# ===========================================================================
def build_stage_cottontail_orchard() -> dict:
    ck.reset_scene()
    mats = _shared_stage_materials()
    rng = random.Random(4041)

    # 1. Carved Cobblestone & Mossy Meadow Terrace ([-7.4..7.4, y=0.0])
    ck.make_beveled_box("CO_MainDeck", (14.8, 4.8, 0.40), g2b(0.0, -0.20, 0.0), bevel_w=0.08, bevel_seg=2, mat=mats["flagstone_moss"], uv_scale=0.38)
    ck.make_beveled_box("CO_TimberBorderF", (15.1, 0.40, 0.44), g2b(0.0, -0.20, 2.38), bevel_w=0.05, bevel_seg=2, mat=mats["timber_deck"], uv_scale=0.45)
    ck.make_beveled_box("CO_TimberBorderB", (15.1, 0.40, 0.44), g2b(0.0, -0.20, -2.38), bevel_w=0.05, bevel_seg=2, mat=mats["timber_deck"], uv_scale=0.45)
    # Lush sculpted floating garden island earth/stone base with mossy fringe!
    ck.make_lathe(
        "CO_IslandKeel",
        [(0.8, -3.6), (3.2, -2.9), (5.6, -1.8), (7.3, -0.36)],
        segments=16,
        mat=mats["hex_basalt"],
        location=g2b(0.0, 0.0, 0.0),
        elliptical_xy=(1.02, 0.36),
        uv_mode="box",
        uv_scale=0.32,
    )
    # Continuous sculpted organic mossy meadow trim tucked cleanly beneath front timber lip (ZERO triangles poking through wood!)
    moss_pts = []
    moss_rads = []
    for i in range(21):
        u = i / 20.0
        px = -7.25 + u * 14.5
        moss_pts.append(g2b(px, -0.45 + 0.025 * math.sin(u * math.pi * 6.0), 2.48 + 0.025 * math.cos(u * math.pi * 8.0)))
        moss_rads.append((0.125 + 0.025 * math.sin(u * math.pi * 9.0), 0.085))
    ck.make_tube("CO_MossFrontTrim", moss_pts, moss_rads, segments=9, mat=mats["moss"], uv_scale=0.6)

    # 2. Oversized Lacquered Painted Easter-Egg Monuments set cleanly BEHIND & OUTSIDE bouncy clover pads (ZERO overlap!)
    for side, sx in (("L", -1.0), ("R", 1.0)):
        ck.make_lathe(f"CO_EggCup_{side}", [(0.55, 0.0), (0.76, 0.30), (0.85, 0.60)], segments=14, mat=mats["timber_trim"], location=g2b(sx * 7.85, -0.15, -3.55))
        ck.make_ellipsoid(f"CO_HeroEgg_{side}", (0.68, 0.68, 1.02), g2b(sx * 7.85, 1.02, -3.55), rotation=(0.06, -sx * 0.12, 0), segs=16, rings=10, taper_z=-0.22, mat=mats["easter_egg"], uv_mode="sphere")
        ck.make_torus(f"CO_EggBand_{side}", 0.66, 0.042, 16, 6, mat=mats["brass"], location=g2b(sx * 7.85, 1.02, -3.55), rotation=(0.06, -sx * 0.12, 0))

    # 3. Elevated Orchard Timber Trellis Top Platform (orchard_top [-2.3..2.3, y=4.55])
    ck.make_beveled_box("CO_TopTrellis", (4.6, 1.75, 0.24), g2b(0.0, 4.43, 0.0), bevel_w=0.045, bevel_seg=2, mat=mats["timber_deck"], uv_scale=0.5)
    for sx in (-2.05, 0.0, 2.05):
        ck.make_beveled_box(f"CO_TopCorbel_{sx:.1f}", (0.28, 1.45, 0.34), g2b(sx, 4.18, 0.0), bevel_w=0.03, bevel_seg=1, mat=mats["timber_trim"])
    ck.make_torus("CO_TopGoldTrim", 2.25, 0.035, 22, 6, mat=mats["brass"], location=g2b(0.0, 4.30, 0.0), scale=(1.04, 0.38, 1.0))

    dest = ck.MODELS_DIR / "stage_cottontail_orchard.glb"
    ck.export_stage_glb(dest)
    return {"id": "stage_cottontail_orchard", "path": str(dest)}


# ===========================================================================
# 4. VALENTINE CLOUD SANCTUARY (Rose-Quartz & Rose-Gold Sky Temple!)
# ===========================================================================
def build_stage_valentine_sanctuary() -> dict:
    ck.reset_scene()
    mats = _shared_stage_materials()

    # 1. Polished Rose-Quartz Veined Marble Temple Deck ([-7.2..7.2, y=0.0])
    ck.make_beveled_box("VS_MainDeck", (14.4, 4.8, 0.38), g2b(0.0, -0.19, 0.0), bevel_w=0.06, bevel_seg=2, mat=mats["rose_marble"], uv_scale=0.35)
    ck.make_beveled_box("VS_GoldTrimBand", (14.7, 5.05, 0.16), g2b(0.0, -0.26, 0.0), bevel_w=0.035, bevel_seg=2, mat=mats["rose_gold"], uv_scale=0.6)
    # Stepped classical marble temple base tapering down gracefully
    ck.make_beveled_box("VS_SubTier1", (13.2, 4.3, 0.56), g2b(0.0, -0.66, 0.0), bevel_w=0.06, bevel_seg=2, mat=mats["rose_marble_light"], uv_scale=0.35)
    ck.make_lathe(
        "VS_CloudPedestal",
        [(0.9, -3.4), (3.4, -2.5), (5.8, -1.4), (6.8, -0.85)],
        segments=18,
        mat=mats["rose_marble"],
        location=g2b(0.0, 0.0, 0.0),
        elliptical_xy=(1.0, 0.35),
        uv_mode="box",
        uv_scale=0.30,
    )
    # Fluted Classical Temple Balusters & Crystal Heart Braziers along Back Edge
    for bx in (-6.4, -4.4, -2.4, 2.4, 4.4, 6.4):
        col_h = 2.15 if abs(bx) > 5.0 else 1.35
        ck.make_lathe(f"VS_Column_{bx:.1f}", [(0.26, 0.0), (0.20, 0.16), (0.17, col_h - 0.18), (0.25, col_h)], segments=14, mat=mats["rose_marble_light"], location=g2b(bx, 0.0, -2.18))
        ck.make_torus(f"VS_ColRing_{bx:.1f}", 0.22, 0.035, 14, 6, mat=mats["rose_gold"], location=g2b(bx, col_h, -2.18))
        if abs(bx) > 5.0:
            ck.make_heart_3d(f"VS_ColHeart_{bx:.1f}", 0.58, 0.58, 0.22, mat=mats["rose_crystal"], location=g2b(bx, col_h + 0.45, -2.18))

    # Grand Center Winged-Heart Sanctuary Crest behind center deck
    ck.make_heart_3d("VS_CenterHeart", 1.35, 1.30, 0.28, mat=mats["rose_crystal"], location=g2b(0.0, 1.85, -2.35))
    ck.make_torus("VS_CenterHalo", 1.15, 0.065, 22, 7, mat=mats["rose_gold"], location=g2b(0.0, 1.85, -2.42), rotation=(math.pi * 0.5, 0.0, 0.0))

    # 2. THREE Rose-Gold Arched Marble Platforms (EXACT `STAGES.valentine_sanctuary.platforms`!)
    for p_id, min_x, max_x, py in (("L", -5.8, -2.2, 2.4), ("R", 2.2, 5.8, 2.4), ("Top", -2.2, 2.2, 4.7)):
        cx = 0.5 * (min_x + max_x)
        w = max_x - min_x
        ck.make_beveled_box(f"VS_PlatSlab_{p_id}", (w, 1.75, 0.24), g2b(cx, py - 0.12, 0.0), bevel_w=0.05, bevel_seg=2, mat=mats["rose_marble_light"], uv_scale=0.45)
        ck.make_beveled_box(f"VS_PlatGold_{p_id}", (w + 0.14, 1.86, 0.09), g2b(cx, py - 0.24, 0.0), bevel_w=0.025, bevel_seg=1, mat=mats["rose_gold"], uv_scale=0.6)
        # Shallow rose-gold scrolled arch ribs set cleanly at back edge & above 2.02m (ZERO head clipping for 1.88m fighters on z=0!)
        arch_pts = [
            g2b(cx - w * 0.44, py - 0.24, -0.76),
            g2b(cx - w * 0.24, py - 0.34, -0.76),
            g2b(cx, py - 0.38, -0.76),
            g2b(cx + w * 0.24, py - 0.34, -0.76),
            g2b(cx + w * 0.44, py - 0.24, -0.76),
        ]
        ck.make_tube(f"VS_PlatArch_{p_id}", arch_pts, [0.050, 0.060, 0.065, 0.060, 0.050], segments=9, mat=mats["rose_gold"])
        ck.make_heart_3d(f"VS_PlatHeart_{p_id}", 0.28, 0.28, 0.10, mat=mats["rose_crystal"], location=g2b(cx, py - 0.14, 0.90))

    dest = ck.MODELS_DIR / "stage_valentine_sanctuary.glb"
    ck.export_stage_glb(dest)
    return {"id": "stage_valentine_sanctuary", "path": str(dest)}


def build_all_stages() -> list[dict]:
    return [
        build_stage_north_pole(),
        build_stage_emerald_cliffs(),
        build_stage_cottontail_orchard(),
        build_stage_valentine_sanctuary(),
    ]


if __name__ == "__main__":
    build_all_stages()
