#!/usr/bin/env python3
"""Build Rigged 360-Volumetric Fighter: Hopper the Easter Bunny (fighter_bunny.glb) — matching Plate 5."""

from __future__ import annotations

import math
from pathlib import Path
import sys

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import char_kit as ck  # noqa: E402
import blender_asset_kit as kit  # noqa: E402


def build_bunny(out_glb: Path | None = None, dump_qa: bool = True) -> dict:
    ck.reset_scene()

    # --- Materials ---
    m_vest = ck.make_textured_mat("Bunny_QuiltedVest", "quilted_spring", uv_scale=2.2, fallback_rgb=(98, 198, 206))
    m_egg = ck.make_textured_mat("Bunny_EasterEgg", "easter_egg_paint", uv_scale=1.0, fallback_rgb=(176, 152, 224))
    m_brass = ck.make_textured_mat("Bunny_Brass", "brushed_brass", uv_scale=2.0, fallback_rgb=(216, 174, 72))
    m_leather = ck.make_textured_mat("Bunny_Leather", "saddle_leather", uv_scale=2.2, fallback_rgb=(108, 68, 42))
    m_wicker = ck.make_textured_mat("Bunny_Wicker", "timber_planks", uv_scale=3.0, fallback_rgb=(162, 118, 66))
    m_ivory = ck.make_textured_mat("Bunny_IvoryFur", "snow_fur", uv_scale=2.4, fallback_rgb=(242, 236, 224))
    m_tan_fur = ck.make_flat_mat("Bunny_TanFur", "#C49A6C", metallic=0.0, roughness=0.84)
    m_cream_shirt = ck.make_flat_mat("Bunny_CreamShirt", "#EFE8D8", metallic=0.0, roughness=0.78)
    m_pink = ck.make_flat_mat("Bunny_InnerPink", "#E89CA8", metallic=0.0, roughness=0.62)
    m_nose = ck.make_flat_mat("Bunny_Nose", "#E26D82", metallic=0.0, roughness=0.45)
    m_sclera = ck.make_flat_mat("Bunny_Sclera", "#FAFBFD", metallic=0.0, roughness=0.20)
    m_iris = ck.make_flat_mat("Bunny_Iris", "#6B3D1E", metallic=0.0, roughness=0.16)
    m_pupil = ck.make_flat_mat("Bunny_Pupil", "#141010", metallic=0.0, roughness=0.10)
    m_clock = ck.make_flat_mat("Bunny_ClockDial", "#F8F3E2", metallic=0.0, roughness=0.30)
    m_clock_hand = ck.make_flat_mat("Bunny_ClockHand", "#23252C", metallic=0.5, roughness=0.35)

    parts: list[tuple] = []

    def add(obj, bone: str):
        parts.append((obj, bone))
        return obj

    # =========================================================================
    # 1. ATHLETIC HARE LEGS, BIG PAWS & COILED BRASS SPRING GREAVES (Z=0..0.76)
    # =========================================================================
    for side, sx in (("L", -1.0), ("R", 1.0)):
        bx = sx * 0.160
        # Big sculpted rabbit hind paw (Foot)
        add(ck.make_ellipsoid(f"PawMain_{side}", (0.074, 0.150, 0.054), (bx, 0.055, 0.050), segs=12, rings=8, flatten_bottom=0.42, mat=m_ivory), f"Foot.{side}")
        add(ck.make_ellipsoid(f"PawHeel_{side}", (0.064, 0.072, 0.056), (bx, -0.052, 0.052), segs=9, rings=6, mat=m_tan_fur), f"Foot.{side}")
        for ti, txo in enumerate((-0.040, 0.0, 0.040)):
            tyo = 0.180 + (0.018 if ti == 1 else 0.0)
            add(ck.make_ellipsoid(f"PawToe_{side}_{ti}", (0.026, 0.046, 0.030), (bx + txo, tyo, 0.034), segs=8, rings=5, flatten_bottom=0.3, mat=m_ivory), f"Foot.{side}")

        # Slender rabbit calf core + iconic Coiled Brass Spring Ankle Greaves (Shin)
        add(ck.make_lathe(f"ShinCore_{side}", [(0.046, 0.09), (0.052, 0.25), (0.064, 0.42)], segments=10, mat=m_tan_fur, location=(bx, -0.015, 0.0)), f"Shin.{side}")
        add(ck.make_torus(f"SpringBotRing_{side}", 0.070, 0.017, 14, 7, mat=m_brass, location=(bx, -0.010, 0.125)), f"Shin.{side}")
        add(ck.make_torus(f"SpringTopRing_{side}", 0.076, 0.019, 14, 7, mat=m_brass, location=(bx, -0.005, 0.365)), f"Shin.{side}")
        add(ck.make_torus(f"SpringLeatherCuff_{side}", 0.075, 0.021, 14, 7, mat=m_leather, location=(bx, -0.005, 0.395)), f"Shin.{side}")
        add(ck.make_helix_coil(f"SpringHelix_{side}", (bx, -0.008), 0.135, 0.355, 0.072, 0.013, turns=4.0, steps=26, mat=m_brass), f"Shin.{side}")
        add(ck.make_ellipsoid(f"KneeCap_{side}", (0.070, 0.078, 0.072), (bx, 0.010, 0.435), segs=10, rings=7, mat=m_tan_fur), f"Shin.{side}")

        # Sleek powerful leaping rabbit thighs (Thigh)
        add(ck.make_ellipsoid(f"Thigh_{side}", (0.102, 0.132, 0.185), (bx * 1.02, 0.005, 0.595), rotation=(0.14, 0.0, sx * 0.05), segs=14, rings=9, mat=m_tan_fur), f"Thigh.{side}")
        add(ck.make_ellipsoid(f"HipCap_{side}", (0.095, 0.105, 0.098), (bx * 0.84, 0.0, 0.72), segs=10, rings=7, mat=m_tan_fur), f"Thigh.{side}")

    # =========================================================================
    # 2. HARE HIPS, FLUFFY COTTONTAIL & QUILTED TEAL WAISTCOAT (Z=0.66..1.24)
    # =========================================================================
    # Keep HarePelvis snugly nested INSIDE WaistcoatLower so zero tan fur Z-bleeds through the vest!
    add(ck.make_ellipsoid("HarePelvis", (0.172, 0.156, 0.140), (0.0, -0.012, 0.748), segs=14, rings=9, mat=m_tan_fur), "Hips")
    # Fluffy round ivory cottontail on back (Tail bone -> rich Z/X!)
    add(ck.make_ellipsoid("CottonTailMain", (0.105, 0.125, 0.110), (0.0, -0.235, 0.785), segs=12, rings=8, mat=m_ivory), "Tail")
    add(ck.make_ellipsoid("CottonTailPuff1", (0.066, 0.070, 0.066), (-0.045, -0.285, 0.815), segs=8, rings=6, mat=m_ivory), "Tail")
    add(ck.make_ellipsoid("CottonTailPuff2", (0.066, 0.070, 0.066), (0.045, -0.285, 0.810), segs=8, rings=6, mat=m_ivory), "Tail")
    add(ck.make_ellipsoid("CottonTailPuff3", (0.062, 0.068, 0.062), (0.0, -0.310, 0.765), segs=8, rings=6, mat=m_ivory), "Tail")

    # Lower waistcoat & tapered athletic abdomen (Spine — expanded cleanly proud of HarePelvis)
    add(ck.make_lathe("WaistcoatLower", [(0.214, 0.755), (0.210, 0.84), (0.216, 0.94)], segments=16, mat=m_vest, elliptical_xy=(1.04, 0.94), uv_mode="box", uv_scale=2.2), "Spine")
    for sx in (-1.0, 1.0):
        add(ck.make_ellipsoid(f"VestFlap_{sx}", (0.092, 0.056, 0.084), (sx * 0.084, 0.175, 0.745), rotation=(0.0, sx * 0.25, 0.0), segs=9, rings=6, mat=m_vest), "Spine")
    add(ck.make_torus("VestTrimBot", 0.215, 0.012, 16, 6, mat=m_brass, location=(0.0, 0.0, 0.765), scale=(1.04, 0.94, 1.0)), "Spine")

    # Quilted spring waistcoat upper chest (Chest)
    add(ck.make_ellipsoid("WaistcoatChest", (0.238, 0.202, 0.215), (0.0, 0.015, 1.065), segs=16, rings=10, taper_z=0.14, belly_y=0.14, mat=m_vest), "Chest")
    add(ck.make_ellipsoid("ShirtFrontV", (0.082, 0.062, 0.112), (0.0, 0.184, 1.165), segs=10, rings=7, mat=m_cream_shirt), "Chest")
    add(ck.make_torus("ShirtCollar", 0.124, 0.026, 14, 7, mat=m_cream_shirt, location=(0.0, 0.018, 1.245), scale=(1.05, 1.0, 1.0)), "Chest")
    for bi, bz in enumerate((0.88, 0.96, 1.04, 1.11)):
        add(ck.make_ellipsoid(f"VestBtn_{bi}", (0.015, 0.014, 0.015), (0.0, 0.222 - abs(bz - 1.02) * 0.12, bz), segs=7, rings=5, mat=m_brass), "Chest")

    # =========================================================================
    # 3. WICKER EGG-BANDOLIER HUGGING WAISTCOAT SNUGLY (Chest)
    # =========================================================================
    band_pts = []
    for i in range(15):
        ang = -math.pi * 0.15 + (2.0 * math.pi * i) / 14.0
        bx_p = math.cos(ang) * 0.242
        by_p = math.sin(ang) * (0.218 if math.sin(ang) > 0 else 0.195) + 0.010
        bz_p = 0.965 + 0.145 * math.cos(ang - 0.55)
        band_pts.append((bx_p, by_p, bz_p))
    add(ck.make_tube("EggBandolierStrap", band_pts, [0.020] * len(band_pts), segments=7, mat=m_leather), "Chest")

    for ei, ang in enumerate((0.28, 0.78, 1.32, 1.85, 2.38)):
        ex = math.cos(ang) * 0.252
        ey = math.sin(ang) * 0.228 + 0.010
        ez = 0.965 + 0.145 * math.cos(ang - 0.55)
        add(ck.make_lathe(f"EggCup_{ei}", [(0.028, -0.04), (0.042, -0.015), (0.046, 0.015)], segments=10, mat=m_wicker, location=(ex, ey, ez)), "Chest")
        add(ck.make_ellipsoid(f"BandolierEgg_{ei}", (0.040, 0.040, 0.058), (ex, ey, ez + 0.030), segs=10, rings=7, taper_z=-0.22, mat=m_egg, uv_mode="sphere", uv_scale=1.0), "Chest")

    # =========================================================================
    # 4. ATHLETIC WIDE-READY ARMS, POCKET-WATCH PAULDRON & LEATHER-BRASS BRACERS
    # =========================================================================
    for side, sx in (("L", -1.0), ("R", 1.0)):
        add(ck.make_ellipsoid(f"SleevePuff_{side}", (0.095, 0.095, 0.100), (sx * 0.268, 0.010, 1.155), segs=12, rings=8, mat=m_cream_shirt), f"UpperArm.{side}")
        add(ck.make_tube(f"UpperArm_{side}", [(sx * 0.28, 0.01, 1.14), (sx * 0.37, 0.035, 1.01), (sx * 0.42, 0.065, 0.92)], [0.070, 0.060, 0.054], segments=9, mat=m_cream_shirt), f"UpperArm.{side}")
        add(ck.make_torus(f"SleeveRoll_{side}", 0.060, 0.019, 10, 6, mat=m_cream_shirt, location=(sx * 0.415, 0.060, 0.93), rotation=(0.3, -sx * 0.4, 0.0)), f"UpperArm.{side}")
        add(ck.make_ellipsoid(f"Elbow_{side}", (0.056, 0.056, 0.056), (sx * 0.420, 0.068, 0.915), segs=8, rings=6, mat=m_tan_fur), f"Forearm.{side}")
        add(ck.make_tube(f"Forearm_{side}", [(sx * 0.42, 0.072, 0.91), (sx * 0.43, 0.165, 0.815), (sx * 0.43, 0.245, 0.755)], [0.056, 0.054, 0.046], segments=9, mat=m_leather), f"Forearm.{side}")
        add(ck.make_torus(f"BracerTrimTop_{side}", 0.060, 0.012, 12, 6, mat=m_brass, location=(sx * 0.425, 0.105, 0.875), rotation=(0.75, -sx * 0.15, 0.0)), f"Forearm.{side}")
        add(ck.make_torus(f"BracerTrimBot_{side}", 0.052, 0.011, 12, 6, mat=m_brass, location=(sx * 0.430, 0.220, 0.775), rotation=(0.75, -sx * 0.15, 0.0)), f"Forearm.{side}")
        px, py, pz = sx * 0.435, 0.285, 0.735
        add(ck.make_ellipsoid(f"HandPalm_{side}", (0.054, 0.062, 0.050), (px, py, pz), segs=9, rings=6, mat=m_ivory), f"Forearm.{side}")
        for fi, fz_off in enumerate((-0.022, 0.004, 0.026)):
            add(ck.make_ellipsoid(f"Finger_{side}_{fi}", (0.017, 0.042, 0.017), (px + sx * 0.014, py + 0.052, pz + fz_off), segs=7, rings=5, mat=m_ivory), f"Forearm.{side}")
        add(ck.make_ellipsoid(f"Thumb_{side}", (0.020, 0.036, 0.018), (px - sx * 0.038, py + 0.020, pz + 0.026), segs=7, rings=5, mat=m_ivory), f"Forearm.{side}")

    # Iconic GOLDEN POCKET-WATCH SHOULDER PAULDRON on Right Shoulder (UpperArm.R)
    wx, wy, wz = 0.295, 0.025, 1.235
    wrot = (0.12, 0.55, 0.0)
    add(ck.make_lathe("WatchCase", [(0.088, -0.022), (0.098, 0.0), (0.092, 0.024), (0.072, 0.028)], segments=16, mat=m_brass, location=(wx, wy, wz), rotation=wrot), "UpperArm.R")
    add(ck.make_lathe("WatchDial", [(0.076, 0.018), (0.076, 0.029)], segments=14, mat=m_clock, location=(wx, wy, wz), rotation=wrot), "UpperArm.R")
    add(ck.make_beveled_box("WatchHand1", (0.008, 0.055, 0.008), (wx + 0.012, wy + 0.018, wz + 0.022), rotation=wrot, bevel_w=0.002, bevel_seg=1, mat=m_clock_hand), "UpperArm.R")
    add(ck.make_beveled_box("WatchHand2", (0.042, 0.008, 0.008), (wx + 0.026, wy + 0.005, wz + 0.014), rotation=wrot, bevel_w=0.002, bevel_seg=1, mat=m_clock_hand), "UpperArm.R")
    add(ck.make_torus("WatchLoop", 0.024, 0.007, 10, 5, mat=m_brass, location=(wx - 0.02, wy + 0.095, wz + 0.025), rotation=(math.pi * 0.5, 0.3, 0.0)), "UpperArm.R")

    # Signature Ready-to-Pitch Glossy Painted Easter Egg in Right Paw (Weapon.R bone!)
    add(ck.make_ellipsoid("HeldEasterEgg", (0.084, 0.084, 0.118), (0.435, 0.345, 0.785), rotation=(0.25, -0.20, 0.0), segs=14, rings=9, taper_z=-0.22, mat=m_egg, uv_mode="sphere", uv_scale=1.0), "Weapon.R")
    add(ck.make_torus("HeldEggGoldBand", 0.082, 0.010, 14, 6, mat=m_brass, location=(0.435, 0.345, 0.785), rotation=(0.25, -0.20, 0.0)), "Weapon.R")

    # =========================================================================
    # 5. EXPRESSIVE SCULPTED RABBIT HEAD & TALL ARTICULATED EARS (Z=1.22..1.84)
    # =========================================================================
    add(ck.make_lathe("Neck", [(0.082, 1.21), (0.076, 1.31)], segments=10, mat=m_ivory), "Head")
    add(ck.make_ellipsoid("HeadSkull", (0.145, 0.160, 0.155), (0.0, 0.030, 1.395), segs=16, rings=10, mat=m_tan_fur), "Head")
    add(ck.make_ellipsoid("HeadMuzzle", (0.118, 0.115, 0.085), (0.0, 0.145, 1.355), segs=12, rings=8, mat=m_ivory), "Head")
    add(ck.make_ellipsoid("Chin", (0.068, 0.075, 0.048), (0.0, 0.160, 1.300), segs=9, rings=6, mat=m_ivory), "Head")
    for sx in (-1.0, 1.0):
        add(ck.make_beveled_box(f"BuckTooth_{sx}", (0.018, 0.012, 0.026), (sx * 0.011, 0.242, 1.326), bevel_w=0.004, bevel_seg=1, mat=m_sclera), "Head")
        add(ck.make_ellipsoid(f"CheekTuft_{sx}", (0.056, 0.050, 0.046), (sx * 0.112, 0.115, 1.352), segs=9, rings=6, mat=m_ivory), "Head")
        add(ck.make_ellipsoid(f"EyeWhite_{sx}", (0.032, 0.026, 0.038), (sx * 0.068, 0.162, 1.425), rotation=(0, 0, sx * 0.22), segs=10, rings=7, mat=m_sclera), "Head")
        add(ck.make_ellipsoid(f"EyeIris_{sx}", (0.020, 0.018, 0.025), (sx * 0.068, 0.178, 1.426), rotation=(0, 0, sx * 0.22), segs=8, rings=6, mat=m_iris), "Head")
        add(ck.make_ellipsoid(f"EyePupil_{sx}", (0.011, 0.012, 0.014), (sx * 0.068, 0.188, 1.426), segs=7, rings=5, mat=m_pupil), "Head")
        add(ck.make_ellipsoid(f"Brow_{sx}", (0.040, 0.020, 0.016), (sx * 0.072, 0.168, 1.472), rotation=(0, sx * 0.18, -sx * 0.15), segs=7, rings=5, mat=m_tan_fur), "Head")
    add(ck.make_ellipsoid("PinkNose", (0.028, 0.026, 0.022), (0.0, 0.252, 1.380), segs=9, rings=6, mat=m_nose), "Head")
    add(ck.make_ellipsoid("ForeheadTuft", (0.045, 0.052, 0.048), (0.0, 0.115, 1.525), rotation=(-0.35, 0, 0), segs=9, rings=6, mat=m_tan_fur), "Head")

    for side, sx, tilt_x in (("L", -1.0, -0.06), ("R", 1.0, 0.04)):
        e_pts = [
            (sx * 0.068, 0.005, 1.495),
            (sx * 0.098, -0.025, 1.605),
            (sx * 0.125, -0.045, 1.725),
            (sx * 0.135 + tilt_x, -0.030, 1.835),
        ]
        e_rads = [(0.036, 0.028), (0.052, 0.030), (0.046, 0.024), (0.016, 0.012)]
        add(ck.make_tube(f"EarOuter_{side}", e_pts, e_rads, segments=10, mat=m_tan_fur), f"Ear.{side}")
        in_pts = [(p[0], p[1] + 0.019, p[2]) for p in e_pts]
        in_rads = [(0.020, 0.012), (0.034, 0.014), (0.028, 0.012), (0.008, 0.006)]
        add(ck.make_tube(f"EarInner_{side}", in_pts, in_rads, segments=8, mat=m_pink), f"Ear.{side}")

    # =========================================================================
    # 6. ARMATURE (19 BONES) + MANIFEST FIT + ZERO-BLEED RIGGING + 14 CLIPS
    # =========================================================================
    bone_defs = [
        ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.22), None, (0.0, -1.0, 0.0)),
        ("Hips", (0.0, 0.0, 0.72), (0.0, 0.0, 0.84), "Root", (0.0, -1.0, 0.0)),
        ("Spine", (0.0, 0.0, 0.84), (0.0, 0.0, 0.96), "Hips", (0.0, -1.0, 0.0)),
        ("Chest", (0.0, 0.0, 0.96), (0.0, 0.0, 1.24), "Spine", (0.0, -1.0, 0.0)),
        ("Head", (0.0, 0.02, 1.24), (0.0, 0.02, 1.54), "Chest", (0.0, -1.0, 0.0)),
        ("Ear.L", (-0.068, 0.005, 1.495), (-0.135, -0.03, 1.835), "Head", (0.0, -1.0, 0.0)),
        ("Ear.R", (0.068, 0.005, 1.495), (0.135, -0.03, 1.835), "Head", (0.0, -1.0, 0.0)),
        ("Tail", (0.0, -0.17, 0.77), (0.0, -0.32, 0.80), "Hips", (0.0, 0.0, 1.0)),
        ("UpperArm.L", (-0.268, 0.01, 1.15), (-0.42, 0.068, 0.915), "Chest", (0.0, 1.0, 0.0)),
        ("Forearm.L", (-0.42, 0.068, 0.915), (-0.435, 0.285, 0.735), "UpperArm.L", (0.0, 1.0, 0.0)),
        ("UpperArm.R", (0.268, 0.01, 1.15), (0.42, 0.068, 0.915), "Chest", (0.0, 1.0, 0.0)),
        ("Forearm.R", (0.42, 0.068, 0.915), (0.435, 0.285, 0.735), "UpperArm.R", (0.0, 1.0, 0.0)),
        ("Weapon.R", (0.435, 0.31, 0.76), (0.435, 0.42, 0.87), "Forearm.R", (0.0, -1.0, 0.0)),
        ("Thigh.L", (-0.160, 0.0, 0.72), (-0.160, 0.01, 0.435), "Hips", (0.0, 1.0, 0.0)),
        ("Shin.L", (-0.160, 0.01, 0.435), (-0.160, -0.01, 0.11), "Thigh.L", (0.0, 1.0, 0.0)),
        ("Foot.L", (-0.160, -0.01, 0.11), (-0.160, 0.18, 0.04), "Shin.L", (0.0, 0.0, 1.0)),
        ("Thigh.R", (0.160, 0.0, 0.72), (0.160, 0.01, 0.435), "Hips", (0.0, 1.0, 0.0)),
        ("Shin.R", (0.160, 0.01, 0.435), (0.160, -0.01, 0.11), "Thigh.R", (0.0, 1.0, 0.0)),
        ("Foot.R", (0.160, -0.01, 0.11), (0.160, 0.18, 0.04), "Shin.R", (0.0, 0.0, 1.0)),
    ]

    scaled_bones = ck.fit_character_and_bones_to_manifest(parts, bone_defs, target_w=1.06, target_h=1.84, target_d=0.78)
    arm_obj = ck.build_armature("Armature_Bunny", scaled_bones)
    joined = kit.bind_parts_zero_bleed(arm_obj, parts, join_name="HeroMesh_Bunny")

    ck.bake_standard_14_fighter_clips(
        arm_obj,
        fighter_style="agile",
        secondary_bones={"ear_l": "Ear.L", "ear_r": "Ear.R", "tail": "Tail"},
    )

    if dump_qa:
        ck.dump_qa_snapshot("bunny", armature_obj=arm_obj, run_clip="Run", run_frame=5, attack_clip="Attack_Heavy", attack_frame=14)

    dest = out_glb or (ck.MODELS_DIR / "fighter_bunny.glb")
    ck.export_fighter_glb(dest)
    return {"id": "fighter_bunny", "bones": len(scaled_bones), "mesh": joined.name, "path": str(dest)}


if __name__ == "__main__":
    build_bunny()
