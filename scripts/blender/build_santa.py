#!/usr/bin/env python3
"""Build Pixar-Grade Rigged 360-Volumetric Fighter: St. Nick (fighter_santa.glb) — matching Plate 4."""

from __future__ import annotations

import math
from pathlib import Path
import sys

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import char_kit as ck  # noqa: E402
import blender_asset_kit as kit  # noqa: E402


def build_santa(out_glb: Path | None = None, dump_qa: bool = True) -> dict:
    ck.reset_scene()

    # --- Materials (Rich Tactile PBR Stacks — gold damask velvet, burlap weave, snow fur, hammered brass) ---
    m_velvet = ck.make_textured_mat("Santa_Velvet", "velvet_crimson", uv_scale=2.0, fallback_rgb=(176, 24, 34))
    m_fur = ck.make_textured_mat("Santa_SnowFur", "snow_fur", uv_scale=2.6, fallback_rgb=(244, 242, 236))
    m_leather = ck.make_textured_mat("Santa_Leather", "saddle_leather", uv_scale=2.2, fallback_rgb=(96, 56, 34))
    m_brass = ck.make_textured_mat("Santa_Brass", "brushed_brass", uv_scale=2.0, fallback_rgb=(226, 178, 70))
    m_peppermint = ck.make_textured_mat("Santa_Peppermint", "peppermint", uv_scale=1.6, fallback_rgb=(224, 44, 52))
    m_burlap = ck.make_textured_mat("Santa_Burlap", "burlap_weave", uv_scale=2.4, fallback_rgb=(168, 140, 98))
    m_rope = ck.make_flat_mat("Santa_Rope", "#826440", metallic=0.0, roughness=0.88)
    m_skin = ck.make_flat_mat("Santa_Skin", "#EEB392", metallic=0.0, roughness=0.48)
    m_lid = ck.make_flat_mat("Santa_Eyelid", "#DC9B7A", metallic=0.0, roughness=0.50)
    m_rosy = ck.make_flat_mat("Santa_Rosy", "#E27B6A", metallic=0.0, roughness=0.44)
    m_sclera = ck.make_flat_mat("Santa_Sclera", "#FAFCFF", metallic=0.0, roughness=0.14)
    m_iris = ck.make_flat_mat("Santa_Iris", "#2B7EC9", metallic=0.05, roughness=0.12)
    m_pupil = ck.make_flat_mat("Santa_Pupil", "#0E131C", metallic=0.0, roughness=0.08)
    m_catch = ck.make_flat_mat("Santa_Catchlight", "#FFFFFF", metallic=0.0, roughness=0.05, emission_hex="#FFFFFF", emission_strength=0.6)
    m_holly = ck.make_flat_mat("Santa_Holly", "#1D7A3B", metallic=0.04, roughness=0.36)
    m_berry = ck.make_flat_mat("Santa_Berry", "#E51D2E", metallic=0.08, roughness=0.16)
    m_sole = ck.make_flat_mat("Santa_BootSole", "#241E1B", metallic=0.14, roughness=0.74)
    m_steel = ck.make_flat_mat("Santa_Steel", "#9AA4B2", metallic=0.86, roughness=0.28)

    parts: list[tuple] = []

    def add(obj, bone: str):
        parts.append((obj, bone))
        return obj

    def add_list(objs: list, bone: str):
        for o in objs:
            parts.append((o, bone))

    # =========================================================================
    # 1. HEAVY WINTER COMBAT BOOTS & CRIMSON TROUSERS (Stance x = +-0.21, Z=0..0.68)
    # =========================================================================
    for side, sx in (("L", -1.0), ("R", 1.0)):
        bx = sx * 0.210
        add(ck.make_beveled_box(f"BootSole_{side}", (0.166, 0.30, 0.056), (bx, 0.042, 0.032), bevel_w=0.015, bevel_seg=1, mat=m_sole), f"Foot.{side}")
        for cy in (-0.04, 0.05, 0.13):
            for cx_off in (-0.05, 0.05):
                add(ck.make_ellipsoid(f"Crampon_{side}_{cy}_{cx_off}", (0.013, 0.013, 0.016), (bx + cx_off, cy, 0.008), segs=6, rings=4, mat=m_steel), f"Foot.{side}")
        add(ck.make_ellipsoid(f"BootToe_{side}", (0.090, 0.146, 0.074), (bx, 0.074, 0.096), segs=14, rings=8, flatten_bottom=0.35, mat=m_leather), f"Foot.{side}")
        add(ck.make_ellipsoid(f"BootHeel_{side}", (0.082, 0.084, 0.074), (bx, -0.044, 0.096), segs=12, rings=7, mat=m_leather), f"Foot.{side}")
        add(ck.make_torus(f"BootStrap_{side}", 0.088, 0.014, 14, 6, mat=m_leather, location=(bx, 0.005, 0.168), scale=(1.0, 1.15, 1.0)), f"Shin.{side}")
        add(ck.make_beveled_box(f"BootBuckle_{side}", (0.024, 0.044, 0.044), (bx + sx * 0.090, 0.015, 0.168), bevel_w=0.005, bevel_seg=1, mat=m_brass), f"Shin.{side}")
        add(ck.make_lathe(f"BootShaft_{side}", [(0.080, 0.13), (0.095, 0.24), (0.108, 0.34), (0.100, 0.365)], segments=14, mat=m_leather, location=(bx, 0.0, 0.0)), f"Shin.{side}")
        # Plush overlapping fur collar around boot tops
        add(ck.make_torus(f"BootFur_{side}", 0.108, 0.044, 16, 8, mat=m_fur, location=(bx, 0.0, 0.368), scale=(1.06, 1.06, 1.22)), f"Shin.{side}")
        add(ck.make_ellipsoid(f"KneeCap_{side}", (0.098, 0.104, 0.092), (bx, 0.01, 0.405), segs=12, rings=7, mat=m_velvet), f"Shin.{side}")
        add(ck.make_lathe(f"Thigh_{side}", [(0.102, 0.38), (0.128, 0.50), (0.144, 0.64), (0.128, 0.72)], segments=14, mat=m_velvet, location=(bx, 0.0, 0.0), elliptical_xy=(1.06, 1.08)), f"Thigh.{side}")
        add(ck.make_ellipsoid(f"HipBall_{side}", (0.128, 0.130, 0.114), (bx * 0.88, 0.0, 0.70), segs=10, rings=6, mat=m_velvet), f"Thigh.{side}")

    # =========================================================================
    # 2. TAILORED GOLD-TRIMMED VELVET COAT, WIDE BELT & BARREL TORSO (Z=0.56..1.38)
    # =========================================================================
    add(
        ck.make_lathe(
            "CoatSkirt",
            [(0.352, 0.56), (0.358, 0.64), (0.335, 0.75), (0.312, 0.84)],
            segments=20,
            mat=m_velvet,
            elliptical_xy=(1.07, 0.90),
            uv_mode="box",
            uv_scale=2.0,
        ),
        "Hips",
    )
    # Continuous sculpted plush snow-fur lower coat hem with crisp front center opening (ZERO detached balls!)
    hem_pts = []
    hem_rads = []
    for idx in range(21):
        ang = math.pi * 0.5 + 0.18 + (2.0 * math.pi - 0.36) * (idx / 20.0)
        px = math.cos(ang) * 0.356 * 1.07
        py = math.sin(ang) * 0.356 * 0.90
        wobble = 0.008 * math.sin(idx * 2.1)
        hem_pts.append((px, py, 0.568 + wobble))
        hem_rads.append((0.054 + 0.006 * math.cos(idx * 1.7), 0.048))
    add(ck.make_tube("SkirtFurContinuous", hem_pts, hem_rads, segments=10, mat=m_fur), "Hips")
    add(ck.make_torus("SkirtGoldTrim1", 0.356, 0.015, 22, 6, mat=m_brass, location=(0.0, 0.0, 0.625), scale=(1.07, 0.90, 1.0)), "Hips")
    add(ck.make_torus("SkirtGoldTrim2", 0.350, 0.010, 22, 6, mat=m_brass, location=(0.0, 0.0, 0.658), scale=(1.07, 0.90, 1.0)), "Hips")

    # Heroic barrel belly & heavy ornate belt (Spine)
    add(ck.make_ellipsoid("BellyTorso", (0.336, 0.288, 0.246), (0.0, 0.014, 0.865), segs=18, rings=12, belly_y=0.12, mat=m_velvet), "Spine")
    add(ck.make_lathe("BeltBand", [(0.372, 0.768), (0.386, 0.822), (0.386, 0.892), (0.370, 0.922)], segments=20, mat=m_leather, elliptical_xy=(1.03, 0.97), uv_mode="box", uv_scale=2.2), "Spine")
    by = 0.394
    add(ck.make_beveled_box("BuckleTop", (0.175, 0.046, 0.030), (0.0, by, 0.908), bevel_w=0.008, bevel_seg=1, mat=m_brass), "Spine")
    add(ck.make_beveled_box("BuckleBot", (0.175, 0.046, 0.030), (0.0, by, 0.778), bevel_w=0.008, bevel_seg=1, mat=m_brass), "Spine")
    add(ck.make_beveled_box("BuckleL", (0.032, 0.046, 0.156), (-0.074, by, 0.843), bevel_w=0.008, bevel_seg=1, mat=m_brass), "Spine")
    add(ck.make_beveled_box("BuckleR", (0.032, 0.046, 0.156), (0.074, by, 0.843), bevel_w=0.008, bevel_seg=1, mat=m_brass), "Spine")
    add(ck.make_beveled_box("BucklePin", (0.084, 0.026, 0.018), (0.022, by + 0.016, 0.843), bevel_w=0.004, bevel_seg=1, mat=m_brass), "Spine")

    # Heroic barrel upper chest + snug front fur placket + gold trim (recessed cleanly BEHIND cascading beard!)
    add(ck.make_ellipsoid("UpperChest", (0.372, 0.282, 0.270), (0.0, 0.002, 1.150), segs=18, rings=12, taper_z=0.14, belly_y=0.07, mat=m_velvet), "Chest")
    add(ck.make_beveled_box("FrontFurPlacket", (0.104, 0.052, 0.36), (0.0, 0.285, 1.055), bevel_w=0.020, bevel_seg=2, mat=m_fur), "Chest")
    for sx in (-1.0, 1.0):
        add(ck.make_beveled_box(f"ChestTrim_{sx}", (0.018, 0.040, 0.34), (sx * 0.068, 0.282, 1.050), bevel_w=0.005, bevel_seg=1, mat=m_brass), "Chest")
    # Lush draped snow-fur shoulder mantle (cleanly hugging collarbone behind beard!)
    add(ck.make_torus("ShoulderFurMantle", 0.256, 0.082, 20, 10, mat=m_fur, location=(0.0, -0.012, 1.356), scale=(1.24, 0.92, 0.88)), "Chest")
    # Sleek snug dark-leather sack strap hugging ONLY over right shoulder & waist into the back sack (Plate 4!)
    strap_pts = [
        (-0.18, -0.22, 0.90),
        (-0.24, -0.20, 1.12),
        (-0.22, -0.02, 1.39),
        (-0.19, 0.26, 1.28),
        (0.08, 0.34, 1.04),
        (0.26, 0.22, 0.88),
        (0.22, -0.22, 0.88),
    ]
    add(ck.make_tube("SackLeatherStrap", strap_pts, [(0.022, 0.010)] * len(strap_pts), segments=8, mat=m_leather), "Chest")

    # =========================================================================
    # 3. STUFFED TEXTURED BURLAP GIFT SACK ON BACK (Sack bone -> great Z/X!)
    # =========================================================================
    add(ck.make_ellipsoid("GiftSackBody", (0.295, 0.235, 0.340), (-0.03, -0.310, 1.06), rotation=(0.14, -0.05, 0.0), segs=16, rings=10, taper_z=-0.16, mat=m_burlap), "Sack")
    add(ck.make_ellipsoid("SackLump1", (0.130, 0.118, 0.130), (0.14, -0.365, 0.97), segs=10, rings=7, mat=m_burlap), "Sack")
    add(ck.make_ellipsoid("SackLump2", (0.125, 0.112, 0.125), (-0.16, -0.355, 1.14), segs=10, rings=7, mat=m_burlap), "Sack")
    add(ck.make_beveled_box("SackPatch", (0.038, 0.125, 0.125), (0.24, -0.325, 1.00), rotation=(0.10, 0.0, -0.32), bevel_w=0.008, bevel_seg=1, mat=m_rope), "Sack")
    add(ck.make_torus("SackRopeTie", 0.118, 0.025, 14, 7, mat=m_rope, location=(-0.03, -0.258, 1.375), rotation=(0.22, 0.0, 0.0)), "Sack")
    add(ck.make_lathe("SackMouth", [(0.105, 1.36), (0.152, 1.44), (0.190, 1.52), (0.138, 1.53)], segments=14, mat=m_burlap, location=(-0.03, -0.248, 0.0), rotation=(0.20, 0.0, 0.0), uv_mode="box"), "Sack")

    # =========================================================================
    # 4. PIXAR SCULPTED HEAD, TWINKLING EYES, VELVET HOOD & VIKING BRAIDED BEARD
    # =========================================================================
    add(ck.make_lathe("Neck", [(0.112, 1.32), (0.105, 1.44)], segments=12, mat=m_skin), "Head")
    add(ck.make_sculpted_head("HeadBase", (0.166, 0.174, 0.186), (0.0, 0.056, 1.568), segs=20, rings=14, mat=m_skin, jaw_taper=0.14, brow_strength=0.10, cheek_puff=0.09), "Head")
    add(ck.make_ellipsoid("Nose", (0.040, 0.046, 0.033), (0.0, 0.236, 1.554), segs=12, rings=8, mat=m_rosy), "Head")
    for sx in (-1.0, 1.0):
        add(ck.make_ellipsoid(f"Cheek_{sx}", (0.050, 0.040, 0.038), (sx * 0.082, 0.194, 1.534), segs=10, rings=7, mat=m_rosy), "Head")
        # Living Pixar eyes with bright catchlights + sculpted upper eyelids!
        add_list(
            ck.make_pixar_eye(f"Eye_{sx}", (sx * 0.058, 0.202, 1.594), 0.025, sx, m_sclera, m_iris, m_pupil, m_catch, m_lid, aspect_z=1.02),
            "Head",
        )
        # Sculpted tapering expressive snowy eyebrows
        brow_pts = [
            (sx * 0.018, 0.226, 1.622),
            (sx * 0.058, 0.234, 1.638),
            (sx * 0.102, 0.214, 1.632),
            (sx * 0.128, 0.184, 1.618),
        ]
        add(ck.make_tube(f"Eyebrow_{sx}", brow_pts, [0.020, 0.024, 0.020, 0.011], segments=8, mat=m_fur), "Head")
        # Full sweeping handlebar snow mustache
        m_pts = [
            (sx * 0.012, 0.234, 1.522),
            (sx * 0.072, 0.244, 1.514),
            (sx * 0.132, 0.210, 1.500),
            (sx * 0.172, 0.166, 1.516),
            (sx * 0.182, 0.145, 1.534),
        ]
        add(ck.make_tube(f"Mustache_{sx}", m_pts, [0.030, 0.036, 0.030, 0.019, 0.010], segments=8, mat=m_fur), "Head")

    # Crimson Velvet Battle Hood with Gold Edge Piping & Plush Fur Rim
    add(ck.make_ellipsoid("HoodCrown", (0.218, 0.218, 0.226), (0.0, -0.056, 1.618), segs=16, rings=10, taper_z=-0.22, mat=m_velvet), "Head")
    add(ck.make_ellipsoid("HoodPeak", (0.148, 0.168, 0.135), (0.0, -0.074, 1.782), rotation=(0.35, 0.0, 0.0), segs=12, rings=8, taper_z=-0.55, mat=m_velvet), "Head")
    add(ck.make_ellipsoid("HoodTail", (0.118, 0.158, 0.128), (0.0, -0.205, 1.658), rotation=(0.78, 0.0, 0.0), segs=10, rings=7, taper_z=-0.45, mat=m_velvet), "Head")
    hood_rim_pts = []
    hood_gold_pts = []
    for i in range(15):
        ang = -0.24 + (math.pi + 0.48) * (i / 14.0)
        rx = math.cos(ang) * 0.196
        rz = 1.568 + math.sin(ang) * 0.206
        ry = 0.122 + 0.040 * math.sin(ang)
        hood_rim_pts.append((rx, ry, rz))
        hood_gold_pts.append((rx * 1.04, ry - 0.036, rz + 0.012))
    add(ck.make_tube("HoodFurRim", hood_rim_pts, [0.048] * len(hood_rim_pts), segments=9, mat=m_fur), "Head")
    add(ck.make_tube("HoodGoldPiping", hood_gold_pts, [0.013] * len(hood_gold_pts), segments=6, mat=m_brass), "Head")

    # Sculpted Viking-Santa Three-Braid Snow Beard sitting 100% PROUD outside chest (ZERO clipping into coat/placket!)
    add(ck.make_ellipsoid("BeardUpper", (0.145, 0.105, 0.105), (0.0, 0.242, 1.446), segs=14, rings=9, taper_z=0.35, mat=m_fur), "Beard")
    add_list(ck.make_braid_strand("BeardCenterBraid", (0.0, 0.310, 1.42), (0.0, 0.342, 1.14), 0.054, 0.032, 5, m_fur, m_brass), "Beard")
    for sx in (-1.0, 1.0):
        add_list(ck.make_braid_strand(f"BeardSideBraid_{sx}", (sx * 0.108, 0.285, 1.44), (sx * 0.128, 0.326, 1.20), 0.040, 0.024, 4, m_fur, m_brass), "Beard")

    # =========================================================================
    # 5. MUSCULAR HEROIC ARMS & FUR-CUFFED LEATHER GAUNTLETS
    # =========================================================================
    # Left Arm (positioned to brace heroically toward front!)
    add(ck.make_ellipsoid("SleeveCap_L", (0.148, 0.142, 0.132), (-0.398, 0.01, 1.258), segs=14, rings=8, mat=m_velvet), "UpperArm.L")
    add(ck.make_torus("SleeveFur_L", 0.120, 0.038, 14, 7, mat=m_fur, location=(-0.448, 0.015, 1.185), rotation=(0.0, 0.42, 0.0)), "UpperArm.L")
    add(ck.make_tube("Bicep_L", [(-0.41, 0.01, 1.23), (-0.495, 0.030, 1.07), (-0.535, 0.055, 0.94)], [0.108, 0.118, 0.094], segments=12, mat=m_skin), "UpperArm.L")
    add(ck.make_ellipsoid("Elbow_L", (0.092, 0.092, 0.092), (-0.535, 0.058, 0.94), segs=9, rings=6, mat=m_skin), "Forearm.L")
    add(ck.make_torus("GauntletFur_L", 0.100, 0.036, 14, 7, mat=m_fur, location=(-0.530, 0.090, 0.90), rotation=(0.45, 0.15, 0.0)), "Forearm.L")
    add(ck.make_tube("Gauntlet_L", [(-0.530, 0.098, 0.89), (-0.505, 0.180, 0.77), (-0.475, 0.242, 0.69)], [0.094, 0.086, 0.076], segments=12, mat=m_leather), "Forearm.L")
    add(ck.make_ellipsoid("Fist_L", (0.072, 0.076, 0.068), (-0.465, 0.270, 0.665), segs=10, rings=7, mat=m_leather), "Forearm.L")
    for fi, fz_o in enumerate((-0.036, -0.012, 0.012, 0.036)):
        add(ck.make_ellipsoid(f"Finger_L_{fi}", (0.022, 0.044, 0.019), (-0.458, 0.322, 0.665 + fz_o), rotation=(0.35, 0, 0.2), segs=7, rings=5, mat=m_leather), "Forearm.L")
    add(ck.make_ellipsoid("Thumb_L", (0.030, 0.052, 0.028), (-0.405, 0.285, 0.692), rotation=(0, 0, -0.4), segs=7, rings=5, mat=m_leather), "Forearm.L")

    # Right Arm
    add(ck.make_ellipsoid("SleeveCap_R", (0.148, 0.142, 0.132), (0.398, 0.01, 1.258), segs=14, rings=8, mat=m_velvet), "UpperArm.R")
    add(ck.make_torus("SleeveFur_R", 0.120, 0.038, 14, 7, mat=m_fur, location=(0.448, 0.015, 1.185), rotation=(0.0, -0.42, 0.0)), "UpperArm.R")
    add(ck.make_tube("Bicep_R", [(0.41, 0.01, 1.23), (0.495, 0.030, 1.07), (0.535, 0.060, 0.95)], [0.108, 0.118, 0.094], segments=12, mat=m_skin), "UpperArm.R")
    add(ck.make_ellipsoid("Elbow_R", (0.092, 0.092, 0.092), (0.535, 0.062, 0.95), segs=9, rings=6, mat=m_skin), "Forearm.R")
    add(ck.make_torus("GauntletFur_R", 0.100, 0.036, 14, 7, mat=m_fur, location=(0.530, 0.098, 0.91), rotation=(0.48, -0.12, 0.0)), "Forearm.R")
    add(ck.make_tube("Gauntlet_R", [(0.530, 0.105, 0.90), (0.515, 0.190, 0.80), (0.495, 0.262, 0.74)], [0.094, 0.086, 0.078], segments=12, mat=m_leather), "Forearm.R")
    add(ck.make_ellipsoid("Fist_R", (0.074, 0.078, 0.070), (0.490, 0.292, 0.730), segs=10, rings=7, mat=m_leather), "Forearm.R")
    for fi, fz_o in enumerate((-0.036, -0.012, 0.012, 0.036)):
        add(ck.make_ellipsoid(f"Finger_R_{fi}", (0.022, 0.046, 0.020), (0.482, 0.344, 0.730 + fz_o), rotation=(0.35, 0, -0.2), segs=7, rings=5, mat=m_leather), "Forearm.R")
    add(ck.make_ellipsoid("Thumb_R", (0.030, 0.054, 0.030), (0.430, 0.305, 0.762), rotation=(0, 0, 0.4), segs=7, rings=5, mat=m_leather), "Forearm.R")

    # =========================================================================
    # 6. MASSIVE LACQUERED CANDY-CANE WARHAMMER (Heroic Plate 4 Proportions!)
    # =========================================================================
    hx, hy, hz = 0.49, 0.292, 0.73
    add(ck.make_lathe("HammerPommel", [(0.036, 0.38), (0.050, 0.42), (0.052, 0.47), (0.040, 0.50)], segments=14, mat=m_brass, location=(hx, hy - 0.015, 0.0), rotation=(0.08, 0.0, 0.0)), "Weapon.R")
    add(ck.make_torus("HammerPommelRing", 0.034, 0.012, 12, 6, mat=m_brass, location=(hx, hy - 0.028, 0.365), rotation=(math.pi * 0.5, 0, 0)), "Weapon.R")
    add(ck.make_lathe("HammerGrip", [(0.040, 0.49), (0.044, 0.65), (0.042, 0.81)], segments=14, mat=m_leather, location=(hx, hy - 0.010, 0.0), rotation=(0.08, 0.0, 0.0)), "Weapon.R")
    add(ck.make_lathe("HammerShaft", [(0.040, 0.79), (0.042, 1.14), (0.048, 1.42)], segments=14, mat=m_peppermint, location=(hx, hy + 0.016, 0.0), rotation=(0.08, 0.0, 0.0), uv_mode="cyl", uv_scale=1.6), "Weapon.R")
    add(ck.make_torus("HammerNeckCollar", 0.064, 0.020, 14, 7, mat=m_brass, location=(hx, hy + 0.068, 1.365), rotation=(0.08, 0, 0)), "Weapon.R")

    # MASSIVE Chunky Peppermint Drum Warhammer Head rotated SIDE-ON (so spiral stripes & 3 brass bands shine in Plate 4!)
    head_pos = (hx + 0.02, hy + 0.075, 1.535)
    head_rot = (math.pi * 0.5 + 0.08, 0.0, -0.95)
    add(
        ck.make_lathe(
            "HammerHeadDrum",
            [(0.132, -0.26), (0.168, -0.235), (0.178, 0.0), (0.168, 0.235), (0.132, 0.26)],
            segments=20,
            mat=m_peppermint,
            location=head_pos,
            rotation=head_rot,
            uv_mode="cyl",
            uv_scale=1.8,
        ),
        "Weapon.R",
    )
    for y_off, r_band in ((-0.205, 0.176), (0.0, 0.184), (0.205, 0.176)):
        cx = head_pos[0] - math.sin(-0.95) * y_off
        cy = head_pos[1] + math.cos(-0.95) * y_off
        cz = head_pos[2] - math.sin(0.08) * y_off
        add(ck.make_torus(f"HammerBand_{y_off}", r_band, 0.027, 18, 8, mat=m_brass, location=(cx, cy, cz), rotation=head_rot), "Weapon.R")
        for ri in range(6):
            ang = (2.0 * math.pi * ri) / 6.0
            rx = cx + math.cos(ang) * (r_band + 0.020) * math.cos(-0.95)
            ry = cy + math.cos(ang) * (r_band + 0.020) * math.sin(-0.95)
            rz = cz + math.sin(ang) * (r_band + 0.020)
            add(ck.make_ellipsoid(f"Rivet_{y_off}_{ri}", (0.015, 0.015, 0.015), (rx, ry, rz), segs=6, rings=4, mat=m_brass), "Weapon.R")

    # Sculpted Holly Leaves & Glossy Red Berries tucked at hammer collar (Plate 4!)
    for li, (ang_y, ang_z) in enumerate([(-0.98, 0.22), (0.98, -0.22), (-0.48, 0.68), (0.48, -0.68)]):
        add(ck.make_leaf(f"HollyLeaf_{li}", 0.145, 0.076, 0.016, mat=m_holly, location=(hx, hy + 0.072, 1.365), rotation=(0.35, ang_y, ang_z)), "Weapon.R")
    for bi, (bxo, byo, bzo) in enumerate([(0.0, 0.056, 0.012), (-0.032, 0.050, -0.016), (0.032, 0.050, -0.016)]):
        add(ck.make_ellipsoid(f"HollyBerry_{bi}", (0.025, 0.025, 0.025), (hx + bxo, hy + 0.080 + byo, 1.370 + bzo), segs=8, rings=5, mat=m_berry), "Weapon.R")

    # =========================================================================
    # 7. ARMATURE (18 BONES) + EXACT MANIFEST FIT + ZERO-BLEED RIGGING + 14 CLIPS
    # =========================================================================
    bone_defs = [
        ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.22), None, (0.0, -1.0, 0.0)),
        ("Hips", (0.0, 0.0, 0.68), (0.0, 0.0, 0.84), "Root", (0.0, -1.0, 0.0)),
        ("Spine", (0.0, 0.0, 0.84), (0.0, 0.0, 1.04), "Hips", (0.0, -1.0, 0.0)),
        ("Chest", (0.0, 0.0, 1.04), (0.0, 0.0, 1.36), "Spine", (0.0, -1.0, 0.0)),
        ("Head", (0.0, 0.04, 1.38), (0.0, 0.04, 1.78), "Chest", (0.0, -1.0, 0.0)),
        ("Beard", (0.0, 0.20, 1.48), (0.0, 0.25, 1.20), "Head", (0.0, 1.0, 0.0)),
        ("Sack", (0.0, -0.20, 1.15), (0.0, -0.38, 1.38), "Chest", (0.0, -1.0, 0.0)),
        ("UpperArm.L", (-0.39, 0.01, 1.24), (-0.53, 0.055, 0.94), "Chest", (0.0, 1.0, 0.0)),
        ("Forearm.L", (-0.53, 0.055, 0.94), (-0.47, 0.27, 0.67), "UpperArm.L", (0.0, 1.0, 0.0)),
        ("UpperArm.R", (0.39, 0.01, 1.24), (0.53, 0.06, 0.95), "Chest", (0.0, 1.0, 0.0)),
        ("Forearm.R", (0.53, 0.06, 0.95), (0.49, 0.29, 0.73), "UpperArm.R", (0.0, 1.0, 0.0)),
        ("Weapon.R", (0.49, 0.29, 0.73), (0.49, 0.37, 1.54), "Forearm.R", (0.0, -1.0, 0.0)),
        ("Thigh.L", (-0.21, 0.0, 0.70), (-0.21, 0.0, 0.40), "Hips", (0.0, 1.0, 0.0)),
        ("Shin.L", (-0.21, 0.0, 0.40), (-0.21, 0.0, 0.12), "Thigh.L", (0.0, 1.0, 0.0)),
        ("Foot.L", (-0.21, 0.0, 0.12), (-0.21, 0.18, 0.04), "Shin.L", (0.0, 0.0, 1.0)),
        ("Thigh.R", (0.21, 0.0, 0.70), (0.21, 0.0, 0.40), "Hips", (0.0, 1.0, 0.0)),
        ("Shin.R", (0.21, 0.0, 0.40), (0.21, 0.0, 0.12), "Thigh.R", (0.0, 1.0, 0.0)),
        ("Foot.R", (0.21, 0.0, 0.12), (0.21, 0.18, 0.04), "Shin.R", (0.0, 0.0, 1.0)),
    ]

    scaled_bones = ck.fit_character_and_bones_to_manifest(parts, bone_defs, target_w=1.32, target_h=1.88, target_d=0.94)
    arm_obj = ck.build_armature("Armature_Santa", scaled_bones)
    joined = kit.bind_parts_zero_bleed(arm_obj, parts, join_name="HeroMesh_Santa")

    ck.bake_standard_14_fighter_clips(
        arm_obj,
        fighter_style="heavy",
        secondary_bones={"sack": "Sack", "beard": "Beard"},
    )

    if dump_qa:
        ck.dump_qa_snapshot("santa", armature_obj=arm_obj, run_clip="Run", run_frame=5, attack_clip="Attack_Heavy", attack_frame=14)

    dest = out_glb or (ck.MODELS_DIR / "fighter_santa.glb")
    ck.export_fighter_glb(dest)
    return {"id": "fighter_santa", "bones": len(scaled_bones), "mesh": joined.name, "path": str(dest)}


if __name__ == "__main__":
    build_santa()
