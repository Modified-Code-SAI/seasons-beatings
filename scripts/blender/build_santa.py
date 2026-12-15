#!/usr/bin/env python3
"""Build Rigged 360-Volumetric Fighter: St. Nick (fighter_santa.glb) — matching Plate 4."""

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

    # --- Materials (Real PBR texture stacks + clean sculpted skin/eyes/accents) ---
    m_velvet = ck.make_textured_mat("Santa_Velvet", "velvet_crimson", uv_scale=2.2, fallback_rgb=(176, 26, 38))
    m_fur = ck.make_textured_mat("Santa_SnowFur", "snow_fur", uv_scale=2.6, fallback_rgb=(242, 240, 234))
    m_leather = ck.make_textured_mat("Santa_Leather", "saddle_leather", uv_scale=2.2, fallback_rgb=(98, 60, 38))
    m_brass = ck.make_textured_mat("Santa_Brass", "brushed_brass", uv_scale=2.0, fallback_rgb=(218, 170, 68))
    m_peppermint = ck.make_textured_mat("Santa_Peppermint", "peppermint", uv_scale=1.6, fallback_rgb=(220, 48, 56))
    m_burlap = ck.make_flat_mat("Santa_Burlap", "#A88D66", metallic=0.0, roughness=0.90)
    m_rope = ck.make_flat_mat("Santa_Rope", "#7C603E", metallic=0.0, roughness=0.88)
    m_skin = ck.make_flat_mat("Santa_Skin", "#EAB08E", metallic=0.0, roughness=0.55)
    m_rosy = ck.make_flat_mat("Santa_Rosy", "#DF7666", metallic=0.0, roughness=0.48)
    m_sclera = ck.make_flat_mat("Santa_Sclera", "#F7F9FC", metallic=0.0, roughness=0.20)
    m_iris = ck.make_flat_mat("Santa_Iris", "#2B78C2", metallic=0.0, roughness=0.16)
    m_pupil = ck.make_flat_mat("Santa_Pupil", "#111620", metallic=0.0, roughness=0.12)
    m_holly = ck.make_flat_mat("Santa_Holly", "#1F7438", metallic=0.0, roughness=0.42)
    m_berry = ck.make_flat_mat("Santa_Berry", "#E01E2E", metallic=0.05, roughness=0.20)
    m_sole = ck.make_flat_mat("Santa_BootSole", "#2B2420", metallic=0.12, roughness=0.78)
    m_steel = ck.make_flat_mat("Santa_Steel", "#8D96A3", metallic=0.85, roughness=0.30)

    parts: list[tuple] = []

    def add(obj, bone: str):
        parts.append((obj, bone))
        return obj

    # =========================================================================
    # 1. LEGS & HEAVY COMBAT BOOTS (Stance x = +-0.205, Z = 0.00 -> 0.68)
    # =========================================================================
    for side, sx in (("L", -1.0), ("R", 1.0)):
        bx = sx * 0.205
        # Boot sole + crampon studs (Foot)
        add(ck.make_beveled_box(f"BootSole_{side}", (0.16, 0.29, 0.055), (bx, 0.042, 0.032), bevel_w=0.014, bevel_seg=1, mat=m_sole), f"Foot.{side}")
        for cy in (-0.04, 0.05, 0.13):
            for cx_off in (-0.048, 0.048):
                add(ck.make_ellipsoid(f"Crampon_{side}_{cy}_{cx_off}", (0.013, 0.013, 0.016), (bx + cx_off, cy, 0.008), segs=6, rings=4, mat=m_steel), f"Foot.{side}")
        add(ck.make_ellipsoid(f"BootToe_{side}", (0.088, 0.142, 0.072), (bx, 0.072, 0.095), segs=12, rings=7, flatten_bottom=0.35, mat=m_leather), f"Foot.{side}")
        add(ck.make_ellipsoid(f"BootHeel_{side}", (0.080, 0.082, 0.074), (bx, -0.042, 0.095), segs=10, rings=6, mat=m_leather), f"Foot.{side}")
        # Brass ankle strap & buckle
        add(ck.make_torus(f"BootStrap_{side}", 0.086, 0.014, 12, 6, mat=m_leather, location=(bx, 0.005, 0.165), scale=(1.0, 1.15, 1.0)), f"Shin.{side}")
        add(ck.make_beveled_box(f"BootBuckle_{side}", (0.024, 0.042, 0.042), (bx + sx * 0.088, 0.015, 0.165), bevel_w=0.005, bevel_seg=1, mat=m_brass), f"Shin.{side}")
        # Boot shin shaft + snow-fur collar
        add(ck.make_lathe(f"BootShaft_{side}", [(0.078, 0.13), (0.092, 0.24), (0.105, 0.34), (0.098, 0.36)], segments=12, mat=m_leather, location=(bx, 0.0, 0.0)), f"Shin.{side}")
        add(ck.make_torus(f"BootFur_{side}", 0.106, 0.042, 14, 8, mat=m_fur, location=(bx, 0.0, 0.365), scale=(1.05, 1.05, 1.18)), f"Shin.{side}")
        add(ck.make_ellipsoid(f"KneeCap_{side}", (0.095, 0.10, 0.090), (bx, 0.01, 0.40), segs=10, rings=6, mat=m_velvet), f"Shin.{side}")
        # Stocky crimson velvet thigh
        add(ck.make_lathe(f"Thigh_{side}", [(0.098, 0.38), (0.125, 0.50), (0.140, 0.64), (0.125, 0.72)], segments=12, mat=m_velvet, location=(bx, 0.0, 0.0), elliptical_xy=(1.05, 1.08)), f"Thigh.{side}")
        add(ck.make_ellipsoid(f"HipBall_{side}", (0.126, 0.128, 0.112), (bx * 0.88, 0.0, 0.70), segs=10, rings=6, mat=m_velvet), f"Thigh.{side}")

    # =========================================================================
    # 2. VOLUMETRIC PELVIS, COAT SKIRT, BELT & HEROIC BARREL TORSO (Z=0.58..1.38)
    # =========================================================================
    add(
        ck.make_lathe(
            "CoatSkirt",
            [(0.34, 0.57), (0.35, 0.64), (0.33, 0.75), (0.31, 0.84)],
            segments=18,
            mat=m_velvet,
            elliptical_xy=(1.06, 0.90),
            uv_mode="box",
            uv_scale=2.0,
        ),
        "Hips",
    )
    # Plush snow-fur lower coat hem with crisp front split
    for idx in range(14):
        ang = (2.0 * math.pi * idx) / 14.0
        if abs(ang - math.pi * 0.5) < 0.24:
            continue
        px = math.cos(ang) * 0.345 * 1.06
        py = math.sin(ang) * 0.345 * 0.90
        add(ck.make_ellipsoid(f"SkirtFur_{idx}", (0.078, 0.072, 0.054), (px, py, 0.575), segs=8, rings=6, mat=m_fur), "Hips")
    add(ck.make_torus("SkirtGoldTrim", 0.348, 0.013, 18, 6, mat=m_brass, location=(0.0, 0.0, 0.625), scale=(1.06, 0.90, 1.0)), "Hips")

    # Broad belly & lower spine (Spine)
    add(ck.make_ellipsoid("BellyTorso", (0.332, 0.285, 0.242), (0.0, 0.012, 0.865), segs=16, rings=10, belly_y=0.11, mat=m_velvet), "Spine")
    # Heavy saddle-leather belt sitting cleanly PROUD around BellyTorso + big brass buckle!
    add(ck.make_lathe("BeltBand", [(0.368, 0.772), (0.382, 0.822), (0.382, 0.888), (0.366, 0.918)], segments=18, mat=m_leather, elliptical_xy=(1.03, 0.97), uv_mode="box", uv_scale=2.2), "Spine")
    by = 0.388
    add(ck.make_beveled_box("BuckleTop", (0.165, 0.044, 0.028), (0.0, by, 0.902), bevel_w=0.007, bevel_seg=1, mat=m_brass), "Spine")
    add(ck.make_beveled_box("BuckleBot", (0.165, 0.044, 0.028), (0.0, by, 0.782), bevel_w=0.007, bevel_seg=1, mat=m_brass), "Spine")
    add(ck.make_beveled_box("BuckleL", (0.030, 0.044, 0.148), (-0.070, by, 0.842), bevel_w=0.007, bevel_seg=1, mat=m_brass), "Spine")
    add(ck.make_beveled_box("BuckleR", (0.030, 0.044, 0.148), (0.070, by, 0.842), bevel_w=0.007, bevel_seg=1, mat=m_brass), "Spine")
    add(ck.make_beveled_box("BucklePin", (0.080, 0.026, 0.018), (0.020, by + 0.014, 0.842), bevel_w=0.004, bevel_seg=1, mat=m_brass), "Spine")

    # Heroic barrel upper chest (Chest)
    add(ck.make_ellipsoid("UpperChest", (0.370, 0.290, 0.270), (0.0, 0.005, 1.150), segs=16, rings=10, taper_z=0.14, belly_y=0.08, mat=m_velvet), "Chest")
    # Plush snow-fur front placket sitting cleanly PROUD outside the crimson chest!
    add(ck.make_beveled_box("FrontFurPlacket", (0.118, 0.078, 0.43), (0.0, 0.315, 1.125), bevel_w=0.024, bevel_seg=2, mat=m_fur), "Chest")
    for sx in (-1.0, 1.0):
        add(ck.make_beveled_box(f"ChestTrim_{sx}", (0.020, 0.055, 0.36), (sx * 0.076, 0.312, 1.10), bevel_w=0.005, bevel_seg=1, mat=m_brass), "Chest")
    # Thick lush snow-fur shoulder mantle
    add(ck.make_torus("ShoulderFurMantle", 0.255, 0.086, 18, 9, mat=m_fur, location=(0.0, 0.005, 1.355), scale=(1.22, 0.94, 0.90)), "Chest")
    # Twisted rope sack harness straps crossing cleanly proud over both shoulders & chest
    for sx in (-1.0, 1.0):
        pts = [
            (sx * 0.20, -0.24, 0.95),
            (sx * 0.27, -0.18, 1.18),
            (sx * 0.25, 0.02, 1.40),
            (sx * 0.21, 0.305, 1.24),
            (sx * 0.24, 0.325, 0.98),
            (sx * 0.24, -0.20, 0.85),
        ]
        add(ck.make_tube(f"SackStrap_{sx}", pts, [0.026] * len(pts), segments=7, mat=m_rope), "Chest")

    # =========================================================================
    # 3. STUFFED VOLUMETRIC BURLAP GIFT SACK ON BACK (Sack bone -> great Z/X!)
    # =========================================================================
    add(ck.make_ellipsoid("GiftSackBody", (0.285, 0.225, 0.33), (-0.03, -0.305, 1.05), rotation=(0.15, -0.06, 0.0), segs=14, rings=10, taper_z=-0.16, mat=m_burlap), "Sack")
    add(ck.make_ellipsoid("SackLump1", (0.125, 0.115, 0.125), (0.14, -0.36, 0.96), segs=8, rings=6, mat=m_burlap), "Sack")
    add(ck.make_ellipsoid("SackLump2", (0.120, 0.110, 0.120), (-0.16, -0.35, 1.13), segs=8, rings=6, mat=m_burlap), "Sack")
    add(ck.make_beveled_box("SackPatch", (0.036, 0.12, 0.12), (0.23, -0.32, 0.99), rotation=(0.10, 0.0, -0.32), bevel_w=0.006, bevel_seg=1, mat=m_rope), "Sack")
    add(ck.make_torus("SackRopeTie", 0.118, 0.024, 14, 7, mat=m_rope, location=(-0.03, -0.255, 1.365), rotation=(0.22, 0.0, 0.0)), "Sack")
    add(ck.make_lathe("SackMouth", [(0.105, 1.35), (0.148, 1.43), (0.185, 1.50), (0.135, 1.51)], segments=12, mat=m_burlap, location=(-0.03, -0.245, 0.0), rotation=(0.20, 0.0, 0.0), uv_mode="box"), "Sack")

    # =========================================================================
    # 4. SCULPTED EXPRESSIVE HEAD, CRIMSON HOOD (BEHIND FACE!) & BRAIDED BEARD
    # =========================================================================
    add(ck.make_lathe("Neck", [(0.112, 1.32), (0.105, 1.44)], segments=10, mat=m_skin), "Head")
    # Sculpted rounded heroic skull sitting clearly FORWARD inside the fur-rimmed hood!
    add(ck.make_ellipsoid("HeadBase", (0.165, 0.172, 0.185), (0.0, 0.058, 1.565), segs=16, rings=10, mat=m_skin), "Head")
    # Rosy plump cheeks + bulbous merry Santa nose
    add(ck.make_ellipsoid("Nose", (0.042, 0.046, 0.034), (0.0, 0.232, 1.555), segs=10, rings=7, mat=m_rosy), "Head")
    for sx in (-1.0, 1.0):
        add(ck.make_ellipsoid(f"Cheek_{sx}", (0.052, 0.042, 0.042), (sx * 0.082, 0.194, 1.535), segs=9, rings=6, mat=m_rosy), "Head")
        # Bright expressive eyes: sclera + blue iris + pupil
        add(ck.make_ellipsoid(f"EyeWhite_{sx}", (0.027, 0.022, 0.025), (sx * 0.058, 0.204, 1.594), segs=9, rings=6, mat=m_sclera), "Head")
        add(ck.make_ellipsoid(f"EyeIris_{sx}", (0.016, 0.014, 0.017), (sx * 0.056, 0.220, 1.594), segs=8, rings=5, mat=m_iris), "Head")
        add(ck.make_ellipsoid(f"EyePupil_{sx}", (0.008, 0.010, 0.009), (sx * 0.055, 0.228, 1.594), segs=7, rings=5, mat=m_pupil), "Head")
        # Fierce heroic bushy white eyebrows
        add(ck.make_ellipsoid(f"Eyebrow_{sx}", (0.050, 0.026, 0.022), (sx * 0.062, 0.220, 1.632), rotation=(0.0, sx * 0.22, -sx * 0.16), segs=9, rings=6, mat=m_fur), "Head")
        # Sweeping curling white mustache halves
        m_pts = [
            (sx * 0.015, 0.232, 1.522),
            (sx * 0.078, 0.236, 1.514),
            (sx * 0.135, 0.198, 1.502),
            (sx * 0.168, 0.158, 1.520),
        ]
        add(ck.make_tube(f"Mustache_{sx}", m_pts, [0.028, 0.034, 0.028, 0.016], segments=7, mat=m_fur), "Head")

    # Crimson Velvet Battle Hood — positioned cleanly BEHIND/AROUND the face (y=-0.055) so face is 100% crisp & open!
    add(ck.make_ellipsoid("HoodCrown", (0.215, 0.215, 0.222), (0.0, -0.058, 1.615), segs=14, rings=10, taper_z=-0.22, mat=m_velvet), "Head")
    add(ck.make_ellipsoid("HoodPeak", (0.145, 0.165, 0.130), (0.0, -0.075, 1.775), rotation=(0.35, 0.0, 0.0), segs=12, rings=8, taper_z=-0.55, mat=m_velvet), "Head")
    add(ck.make_ellipsoid("HoodTail", (0.115, 0.155, 0.125), (0.0, -0.205, 1.655), rotation=(0.78, 0.0, 0.0), segs=10, rings=7, taper_z=-0.45, mat=m_velvet), "Head")
    # Plush snow-fur hood face-framing rim arching cleanly around brow & cheeks!
    hood_rim_pts = []
    for i in range(13):
        ang = -0.22 + (math.pi + 0.44) * (i / 12.0)
        rx = math.cos(ang) * 0.195
        rz = 1.565 + math.sin(ang) * 0.205
        ry = 0.120 + 0.040 * math.sin(ang)
        hood_rim_pts.append((rx, ry, rz))
    add(ck.make_tube("HoodFurRim", hood_rim_pts, [0.046] * len(hood_rim_pts), segments=8, mat=m_fur), "Head")

    # Sculpted Three-Part Braided White Beard sitting PROUD over chest! (Beard bone parented to Head)
    add(ck.make_ellipsoid("BeardCore", (0.142, 0.115, 0.152), (0.0, 0.205, 1.398), segs=12, rings=8, taper_z=0.30, mat=m_fur), "Beard")
    add(ck.make_torus("BeardCenterRing", 0.036, 0.011, 10, 6, mat=m_brass, location=(0.0, 0.268, 1.245), rotation=(0.15, 0, 0)), "Beard")
    add(ck.make_ellipsoid("BeardCenterTuft", (0.044, 0.040, 0.072), (0.0, 0.272, 1.192), segs=8, rings=6, taper_z=0.45, mat=m_fur), "Beard")
    for sx in (-1.0, 1.0):
        for bi in range(4):
            bz = 1.46 - bi * 0.056
            by_off = 0.242 + 0.010 * math.sin(bi * 1.1)
            bx_off = sx * (0.112 + 0.008 * (bi % 2))
            add(ck.make_ellipsoid(f"Braid_{sx}_{bi}", (0.038, 0.036, 0.038), (bx_off, by_off, bz), rotation=(0, 0, sx * 0.25), segs=8, rings=5, mat=m_fur), "Beard")
        add(ck.make_torus(f"BraidRing_{sx}", 0.028, 0.009, 10, 5, mat=m_brass, location=(sx * 0.114, 0.250, 1.265)), "Beard")
        add(ck.make_ellipsoid(f"BraidTuft_{sx}", (0.032, 0.030, 0.054), (sx * 0.116, 0.250, 1.225), segs=7, rings=5, taper_z=0.40, mat=m_fur), "Beard")

    # =========================================================================
    # 5. MUSCULAR HEROIC ARMS & FUR-CUFFED LEATHER GAUNTLETS
    # =========================================================================
    # Left Arm
    add(ck.make_ellipsoid("SleeveCap_L", (0.145, 0.140, 0.130), (-0.395, 0.01, 1.255), segs=12, rings=8, mat=m_velvet), "UpperArm.L")
    add(ck.make_torus("SleeveFur_L", 0.118, 0.036, 12, 7, mat=m_fur, location=(-0.445, 0.015, 1.185), rotation=(0.0, 0.42, 0.0)), "UpperArm.L")
    add(ck.make_tube("Bicep_L", [(-0.41, 0.01, 1.23), (-0.495, 0.025, 1.07), (-0.535, 0.050, 0.94)], [0.105, 0.115, 0.092], segments=10, mat=m_skin), "UpperArm.L")
    add(ck.make_ellipsoid("Elbow_L", (0.090, 0.090, 0.090), (-0.535, 0.055, 0.94), segs=8, rings=6, mat=m_skin), "Forearm.L")
    add(ck.make_torus("GauntletFur_L", 0.098, 0.034, 12, 7, mat=m_fur, location=(-0.530, 0.088, 0.90), rotation=(0.45, 0.15, 0.0)), "Forearm.L")
    add(ck.make_tube("Gauntlet_L", [(-0.530, 0.095, 0.89), (-0.505, 0.175, 0.77), (-0.475, 0.235, 0.69)], [0.092, 0.084, 0.075], segments=10, mat=m_leather), "Forearm.L")
    add(ck.make_ellipsoid("Fist_L", (0.082, 0.088, 0.080), (-0.465, 0.265, 0.665), segs=10, rings=7, mat=m_leather), "Forearm.L")
    add(ck.make_ellipsoid("Thumb_L", (0.034, 0.055, 0.034), (-0.405, 0.275, 0.690), rotation=(0, 0, -0.4), segs=7, rings=5, mat=m_leather), "Forearm.L")

    # Right Arm
    add(ck.make_ellipsoid("SleeveCap_R", (0.145, 0.140, 0.130), (0.395, 0.01, 1.255), segs=12, rings=8, mat=m_velvet), "UpperArm.R")
    add(ck.make_torus("SleeveFur_R", 0.118, 0.036, 12, 7, mat=m_fur, location=(0.445, 0.015, 1.185), rotation=(0.0, -0.42, 0.0)), "UpperArm.R")
    add(ck.make_tube("Bicep_R", [(0.41, 0.01, 1.23), (0.495, 0.025, 1.07), (0.535, 0.055, 0.95)], [0.105, 0.115, 0.092], segments=10, mat=m_skin), "UpperArm.R")
    add(ck.make_ellipsoid("Elbow_R", (0.090, 0.090, 0.090), (0.535, 0.060, 0.95), segs=8, rings=6, mat=m_skin), "Forearm.R")
    add(ck.make_torus("GauntletFur_R", 0.098, 0.034, 12, 7, mat=m_fur, location=(0.530, 0.095, 0.91), rotation=(0.48, -0.12, 0.0)), "Forearm.R")
    add(ck.make_tube("Gauntlet_R", [(0.530, 0.100, 0.90), (0.515, 0.185, 0.80), (0.495, 0.255, 0.74)], [0.092, 0.084, 0.076], segments=10, mat=m_leather), "Forearm.R")
    add(ck.make_ellipsoid("Fist_R", (0.084, 0.092, 0.082), (0.490, 0.285, 0.730), segs=10, rings=7, mat=m_leather), "Forearm.R")
    add(ck.make_ellipsoid("Thumb_R", (0.035, 0.056, 0.035), (0.430, 0.295, 0.760), rotation=(0, 0, 0.4), segs=7, rings=5, mat=m_leather), "Forearm.R")

    # =========================================================================
    # 6. SIGNATURE WEAPON: LACQUERED CANDY-CANE WARHAMMER (Weapon.R bone!)
    # =========================================================================
    # Compact heroic angle keeping total raw depth right around ~0.95m (zero depth squishing!)
    hx, hy, hz = 0.49, 0.285, 0.73
    add(ck.make_lathe("HammerPommel", [(0.032, 0.44), (0.044, 0.47), (0.046, 0.51), (0.036, 0.53)], segments=12, mat=m_brass, location=(hx, hy - 0.015, 0.0), rotation=(0.06, 0.0, 0.0)), "Weapon.R")
    add(ck.make_torus("HammerPommelRing", 0.030, 0.010, 10, 6, mat=m_brass, location=(hx, hy - 0.025, 0.425), rotation=(math.pi * 0.5, 0, 0)), "Weapon.R")
    add(ck.make_lathe("HammerGrip", [(0.036, 0.52), (0.040, 0.66), (0.038, 0.80)], segments=12, mat=m_leather, location=(hx, hy - 0.010, 0.0), rotation=(0.06, 0.0, 0.0)), "Weapon.R")
    add(ck.make_lathe("HammerShaft", [(0.036, 0.78), (0.038, 1.12), (0.042, 1.38)], segments=12, mat=m_peppermint, location=(hx, hy + 0.012, 0.0), rotation=(0.06, 0.0, 0.0), uv_mode="cyl", uv_scale=1.6), "Weapon.R")
    add(ck.make_torus("HammerNeckCollar", 0.056, 0.018, 12, 6, mat=m_brass, location=(hx, hy + 0.055, 1.330), rotation=(0.06, 0, 0)), "Weapon.R")

    # MASSIVE Peppermint Drum Warhammer Head angled heroically diagonally (matching Plate 4!)
    head_pos = (hx + 0.02, hy + 0.060, 1.480)
    head_rot = (math.pi * 0.5 + 0.06, 0.0, 0.72)
    add(
        ck.make_lathe(
            "HammerHeadDrum",
            [(0.115, -0.22), (0.148, -0.20), (0.156, 0.0), (0.148, 0.20), (0.115, 0.22)],
            segments=18,
            mat=m_peppermint,
            location=head_pos,
            rotation=head_rot,
            uv_mode="cyl",
            uv_scale=1.8,
        ),
        "Weapon.R",
    )
    for y_off, r_band in ((-0.175, 0.156), (0.0, 0.164), (0.175, 0.156)):
        cx = head_pos[0] - math.sin(0.72) * y_off
        cy = head_pos[1] + math.cos(0.72) * y_off
        cz = head_pos[2] - math.sin(0.06) * y_off
        add(ck.make_torus(f"HammerBand_{y_off}", r_band, 0.024, 16, 7, mat=m_brass, location=(cx, cy, cz), rotation=head_rot), "Weapon.R")
        for ri in range(6):
            ang = (2.0 * math.pi * ri) / 6.0
            rx = cx + math.cos(ang) * (r_band + 0.018) * math.cos(0.72)
            ry = cy + math.cos(ang) * (r_band + 0.018) * math.sin(0.72)
            rz = cz + math.sin(ang) * (r_band + 0.018)
            add(ck.make_ellipsoid(f"Rivet_{y_off}_{ri}", (0.014, 0.014, 0.014), (rx, ry, rz), segs=6, rings=4, mat=m_brass), "Weapon.R")

    # Sculpted Holly Leaves & Glossy Red Berries tucked at hammer neck (Plate 4!)
    for li, (ang_y, ang_z) in enumerate([(-0.95, 0.2), (0.95, -0.2), (-0.45, 0.65), (0.45, -0.65)]):
        add(ck.make_leaf(f"HollyLeaf_{li}", 0.125, 0.068, 0.014, mat=m_holly, location=(hx, hy + 0.060, 1.33), rotation=(0.35, ang_y, ang_z)), "Weapon.R")
    for bi, (bxo, byo, bzo) in enumerate([(0.0, 0.05, 0.01), (-0.028, 0.045, -0.015), (0.028, 0.045, -0.015)]):
        add(ck.make_ellipsoid(f"HollyBerry_{bi}", (0.022, 0.022, 0.022), (hx + bxo, hy + 0.070 + byo, 1.335 + bzo), segs=7, rings=5, mat=m_berry), "Weapon.R")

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
        ("UpperArm.L", (-0.39, 0.01, 1.24), (-0.53, 0.05, 0.94), "Chest", (0.0, 1.0, 0.0)),
        ("Forearm.L", (-0.53, 0.05, 0.94), (-0.47, 0.26, 0.67), "UpperArm.L", (0.0, 1.0, 0.0)),
        ("UpperArm.R", (0.39, 0.01, 1.24), (0.53, 0.06, 0.95), "Chest", (0.0, 1.0, 0.0)),
        ("Forearm.R", (0.53, 0.06, 0.95), (0.49, 0.285, 0.73), "UpperArm.R", (0.0, 1.0, 0.0)),
        ("Weapon.R", (0.49, 0.285, 0.73), (0.49, 0.35, 1.48), "Forearm.R", (0.0, -1.0, 0.0)),
        ("Thigh.L", (-0.205, 0.0, 0.70), (-0.205, 0.0, 0.40), "Hips", (0.0, 1.0, 0.0)),
        ("Shin.L", (-0.205, 0.0, 0.40), (-0.205, 0.0, 0.12), "Thigh.L", (0.0, 1.0, 0.0)),
        ("Foot.L", (-0.205, 0.0, 0.12), (-0.205, 0.18, 0.04), "Shin.L", (0.0, 0.0, 1.0)),
        ("Thigh.R", (0.205, 0.0, 0.70), (0.205, 0.0, 0.40), "Hips", (0.0, 1.0, 0.0)),
        ("Shin.R", (0.205, 0.0, 0.40), (0.205, 0.0, 0.12), "Thigh.R", (0.0, 1.0, 0.0)),
        ("Foot.R", (0.205, 0.0, 0.12), (0.205, 0.18, 0.04), "Shin.R", (0.0, 0.0, 1.0)),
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
