#!/usr/bin/env python3
"""Build Pixar-Grade Rigged 360-Volumetric Fighter: Hopper the Easter Bunny (fighter_bunny.glb) — matching Plate 5."""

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

    # --- Materials (Tactile Bunny Fur PBR Stack + Quilted Teal-Gold Waistcoat + Brass Clockwork) ---
    m_vest = ck.make_textured_mat("Bunny_QuiltedVest", "quilted_spring", uv_scale=2.2, fallback_rgb=(98, 198, 206))
    m_egg = ck.make_textured_mat("Bunny_EasterEgg", "easter_egg_paint", uv_scale=1.0, fallback_rgb=(176, 152, 224))
    m_brass = ck.make_textured_mat("Bunny_Brass", "brushed_brass", uv_scale=2.0, fallback_rgb=(226, 180, 74))
    m_leather = ck.make_textured_mat("Bunny_Leather", "saddle_leather", uv_scale=2.2, fallback_rgb=(108, 68, 42))
    m_wicker = ck.make_textured_mat("Bunny_Wicker", "timber_planks", uv_scale=3.0, fallback_rgb=(162, 118, 66))
    m_ivory = ck.make_textured_mat("Bunny_IvoryFur", "snow_fur", uv_scale=2.4, fallback_rgb=(244, 238, 226))
    m_tan_fur = ck.make_textured_mat("Bunny_TanFur", "bunny_fur", uv_scale=2.4, fallback_rgb=(204, 158, 108))
    m_cream_shirt = ck.make_flat_mat("Bunny_CreamShirt", "#F2EBDC", metallic=0.0, roughness=0.76)
    m_pink = ck.make_flat_mat("Bunny_InnerPink", "#EB9EAA", metallic=0.0, roughness=0.58)
    m_nose = ck.make_flat_mat("Bunny_Nose", "#E46B84", metallic=0.0, roughness=0.40)
    m_lid = ck.make_flat_mat("Bunny_Eyelid", "#B8885A", metallic=0.0, roughness=0.55)
    m_sclera = ck.make_flat_mat("Bunny_Sclera", "#FAFCFF", metallic=0.0, roughness=0.14)
    m_iris = ck.make_flat_mat("Bunny_Iris", "#8A4A1C", metallic=0.04, roughness=0.14)
    m_pupil = ck.make_flat_mat("Bunny_Pupil", "#120D0B", metallic=0.0, roughness=0.08)
    m_catch = ck.make_flat_mat("Bunny_Catchlight", "#FFFFFF", metallic=0.0, roughness=0.05, emission_hex="#FFFFFF", emission_strength=0.6)
    m_clock = ck.make_flat_mat("Bunny_ClockDial", "#FBF6E8", metallic=0.0, roughness=0.26)
    m_clock_hand = ck.make_flat_mat("Bunny_ClockHand", "#23252C", metallic=0.5, roughness=0.35)

    parts: list[tuple] = []

    def add(obj, bone: str):
        parts.append((obj, bone))
        return obj

    def add_list(objs: list, bone: str):
        for o in objs:
            parts.append((o, bone))

    # =========================================================================
    # 1. ATHLETIC HARE LEGS, BIG PAWS & COILED BRASS SPRING GREAVES (Z=0..0.76)
    # =========================================================================
    for side, sx in (("L", -1.0), ("R", 1.0)):
        bx = sx * 0.160
        add(ck.make_ellipsoid(f"PawMain_{side}", (0.074, 0.152, 0.054), (bx, 0.055, 0.050), segs=12, rings=8, flatten_bottom=0.42, mat=m_ivory), f"Foot.{side}")
        add(ck.make_ellipsoid(f"PawHeel_{side}", (0.064, 0.072, 0.056), (bx, -0.052, 0.052), segs=9, rings=6, mat=m_tan_fur), f"Foot.{side}")
        for ti, txo in enumerate((-0.040, 0.0, 0.040)):
            tyo = 0.182 + (0.018 if ti == 1 else 0.0)
            add(ck.make_ellipsoid(f"PawToe_{side}_{ti}", (0.026, 0.048, 0.030), (bx + txo, tyo, 0.034), segs=8, rings=5, flatten_bottom=0.3, mat=m_ivory), f"Foot.{side}")

        add(ck.make_lathe(f"ShinCore_{side}", [(0.046, 0.09), (0.052, 0.25), (0.064, 0.42)], segments=12, mat=m_tan_fur, location=(bx, -0.015, 0.0)), f"Shin.{side}")
        add(ck.make_torus(f"SpringBotRing_{side}", 0.070, 0.017, 14, 7, mat=m_brass, location=(bx, -0.010, 0.125)), f"Shin.{side}")
        add(ck.make_torus(f"SpringTopRing_{side}", 0.076, 0.019, 14, 7, mat=m_brass, location=(bx, -0.005, 0.365)), f"Shin.{side}")
        add(ck.make_torus(f"SpringLeatherCuff_{side}", 0.075, 0.021, 14, 7, mat=m_leather, location=(bx, -0.005, 0.395)), f"Shin.{side}")
        add(ck.make_helix_coil(f"SpringHelix_{side}", (bx, -0.008), 0.135, 0.355, 0.072, 0.013, turns=4.0, steps=28, mat=m_brass), f"Shin.{side}")
        add(ck.make_ellipsoid(f"KneeCap_{side}", (0.070, 0.078, 0.072), (bx, 0.010, 0.435), segs=10, rings=7, mat=m_tan_fur), f"Shin.{side}")

        add(ck.make_ellipsoid(f"Thigh_{side}", (0.102, 0.134, 0.186), (bx * 1.02, 0.005, 0.595), rotation=(0.14, 0.0, sx * 0.05), segs=14, rings=9, mat=m_tan_fur), f"Thigh.{side}")
        add(ck.make_ellipsoid(f"HipCap_{side}", (0.095, 0.105, 0.098), (bx * 0.84, 0.0, 0.72), segs=10, rings=7, mat=m_tan_fur), f"Thigh.{side}")

    # =========================================================================
    # 2. HARE HIPS, FLUFFY COTTONTAIL & QUILTED TEAL WAISTCOAT (Z=0.66..1.24)
    # =========================================================================
    add(ck.make_ellipsoid("HarePelvis", (0.172, 0.156, 0.140), (0.0, -0.012, 0.748), segs=14, rings=9, mat=m_tan_fur), "Hips")
    add(ck.make_ellipsoid("CottonTailMain", (0.108, 0.128, 0.112), (0.0, -0.235, 0.785), segs=12, rings=8, mat=m_ivory), "Tail")
    add(ck.make_ellipsoid("CottonTailPuff1", (0.068, 0.072, 0.068), (-0.046, -0.285, 0.815), segs=8, rings=6, mat=m_ivory), "Tail")
    add(ck.make_ellipsoid("CottonTailPuff2", (0.068, 0.072, 0.068), (0.046, -0.285, 0.810), segs=8, rings=6, mat=m_ivory), "Tail")
    add(ck.make_ellipsoid("CottonTailPuff3", (0.064, 0.070, 0.064), (0.0, -0.312, 0.765), segs=8, rings=6, mat=m_ivory), "Tail")

    # Tailored flared teal waistcoat hem hugging hips cleanly (ZERO protruding groin spheres!)
    add(ck.make_lathe("WaistcoatLower", [(0.218, 0.725), (0.214, 0.82), (0.218, 0.94)], segments=16, mat=m_vest, elliptical_xy=(1.04, 0.94), uv_mode="box", uv_scale=2.2), "Spine")
    add(ck.make_torus("VestTrimBot", 0.218, 0.013, 18, 6, mat=m_brass, location=(0.0, 0.0, 0.735), scale=(1.04, 0.94, 1.0)), "Spine")

    add(ck.make_ellipsoid("WaistcoatChest", (0.238, 0.202, 0.215), (0.0, 0.015, 1.065), segs=18, rings=11, taper_z=0.14, belly_y=0.14, mat=m_vest), "Chest")
    add(ck.make_ellipsoid("ShirtFrontV", (0.082, 0.062, 0.112), (0.0, 0.184, 1.165), segs=10, rings=7, mat=m_cream_shirt), "Chest")
    add(ck.make_torus("ShirtCollar", 0.124, 0.026, 14, 7, mat=m_cream_shirt, location=(0.0, 0.018, 1.245), scale=(1.05, 1.0, 1.0)), "Chest")
    add(ck.make_torus("VestNeckGold", 0.132, 0.012, 16, 6, mat=m_brass, location=(0.0, 0.020, 1.230), scale=(1.06, 1.0, 1.0)), "Chest")
    for bi, bz in enumerate((0.88, 0.96, 1.04, 1.11)):
        add(ck.make_ellipsoid(f"VestBtn_{bi}", (0.015, 0.014, 0.015), (0.0, 0.224 - abs(bz - 1.02) * 0.12, bz), segs=7, rings=5, mat=m_brass), "Chest")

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
    add(ck.make_tube("EggBandolierStrap", band_pts, [0.020] * len(band_pts), segments=8, mat=m_leather), "Chest")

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
        # Tailored linen sleeves emerging smoothly from gold-piped waistcoat armholes (ZERO protruding shoulder balls!)
        add(ck.make_torus(f"ArmholeGold_{side}", 0.066, 0.011, 14, 6, mat=m_brass, location=(sx * 0.228, 0.012, 1.150), rotation=(0.0, sx * 1.15, 0.0)), "Chest")
        add(ck.make_tube(f"UpperArm_{side}", [(sx * 0.222, 0.012, 1.152), (sx * 0.345, 0.035, 1.02), (sx * 0.415, 0.065, 0.92)], [0.062, 0.055, 0.048], segments=10, mat=m_cream_shirt), f"UpperArm.{side}")
        add(ck.make_torus(f"SleeveRoll_{side}", 0.060, 0.019, 10, 6, mat=m_cream_shirt, location=(sx * 0.415, 0.060, 0.93), rotation=(0.3, -sx * 0.4, 0.0)), f"UpperArm.{side}")
        add(ck.make_ellipsoid(f"Elbow_{side}", (0.056, 0.056, 0.056), (sx * 0.420, 0.068, 0.915), segs=8, rings=6, mat=m_tan_fur), f"Forearm.{side}")
        add(ck.make_tube(f"Forearm_{side}", [(sx * 0.42, 0.072, 0.91), (sx * 0.43, 0.165, 0.815), (sx * 0.43, 0.245, 0.755)], [0.056, 0.054, 0.046], segments=10, mat=m_leather), f"Forearm.{side}")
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
    add(ck.make_lathe("WatchCase", [(0.092, -0.024), (0.104, 0.0), (0.096, 0.026), (0.076, 0.030)], segments=18, mat=m_brass, location=(wx, wy, wz), rotation=wrot), "UpperArm.R")
    add(ck.make_lathe("WatchDial", [(0.080, 0.018), (0.080, 0.031)], segments=16, mat=m_clock, location=(wx, wy, wz), rotation=wrot), "UpperArm.R")
    add(ck.make_beveled_box("WatchHand1", (0.008, 0.058, 0.008), (wx + 0.012, wy + 0.018, wz + 0.024), rotation=wrot, bevel_w=0.002, bevel_seg=1, mat=m_clock_hand), "UpperArm.R")
    add(ck.make_beveled_box("WatchHand2", (0.044, 0.008, 0.008), (wx + 0.028, wy + 0.005, wz + 0.016), rotation=wrot, bevel_w=0.002, bevel_seg=1, mat=m_clock_hand), "UpperArm.R")
    add(ck.make_torus("WatchLoop", 0.026, 0.008, 12, 5, mat=m_brass, location=(wx - 0.02, wy + 0.098, wz + 0.028), rotation=(math.pi * 0.5, 0.3, 0.0)), "UpperArm.R")

    # Signature Ready-to-Pitch Glossy Painted Easter Egg in Right Paw (Weapon.R bone!)
    add(ck.make_ellipsoid("HeldEasterEgg", (0.086, 0.086, 0.122), (0.435, 0.345, 0.785), rotation=(0.25, -0.20, 0.0), segs=14, rings=9, taper_z=-0.22, mat=m_egg, uv_mode="sphere", uv_scale=1.0), "Weapon.R")
    add(ck.make_torus("HeldEggGoldBand", 0.084, 0.011, 14, 6, mat=m_brass, location=(0.435, 0.345, 0.785), rotation=(0.25, -0.20, 0.0)), "Weapon.R")

    # =========================================================================
    # 5. PIXAR SCULPTED RABBIT HEAD, CATCHLIGHT EYES, FUR TUFTS & TALL EARS
    # =========================================================================
    add(ck.make_lathe("Neck", [(0.082, 1.21), (0.076, 1.31)], segments=12, mat=m_ivory), "Head")
    add(ck.make_sculpted_head("HeadSkull", (0.146, 0.162, 0.156), (0.0, 0.030, 1.396), segs=20, rings=14, mat=m_tan_fur, jaw_taper=0.12, brow_strength=0.08, cheek_puff=0.10), "Head")
    add(ck.make_ellipsoid("HeadMuzzle", (0.118, 0.116, 0.084), (0.0, 0.146, 1.356), segs=14, rings=9, mat=m_ivory), "Head")
    add(ck.make_ellipsoid("Chin", (0.068, 0.075, 0.048), (0.0, 0.160, 1.300), segs=10, rings=6, mat=m_ivory), "Head")
    for sx in (-1.0, 1.0):
        add(ck.make_beveled_box(f"BuckTooth_{sx}", (0.019, 0.012, 0.028), (sx * 0.011, 0.244, 1.326), bevel_w=0.004, bevel_seg=1, mat=m_sclera), "Head")
        # Layered sculpted Pixar cheek fur tufts!
        for ti, (tz, tlen) in enumerate(((1.365, 0.08), (1.342, 0.07))):
            c_pts = [(sx * 0.095, 0.118, tz), (sx * (0.145 + ti * 0.01), 0.104, tz - 0.008), (sx * (0.175 + tlen * 0.25), 0.084, tz - 0.016)]
            add(ck.make_tube(f"CheekTuft_{sx}_{ti}", c_pts, [0.030, 0.024, 0.008], segments=7, mat=m_ivory), "Head")
        # Huge warm expressive Pixar rabbit eyes with crisp white catchlights & eyelids!
        add_list(
            ck.make_pixar_eye(f"Eye_{sx}", (sx * 0.066, 0.162, 1.428), 0.030, sx, m_sclera, m_iris, m_pupil, m_catch, m_lid, aspect_z=1.18),
            "Head",
        )
        brow_pts = [(sx * 0.028, 0.178, 1.472), (sx * 0.068, 0.174, 1.484), (sx * 0.104, 0.156, 1.474)]
        add(ck.make_tube(f"Brow_{sx}", brow_pts, [0.013, 0.016, 0.009], segments=7, mat=m_tan_fur), "Head")
    add(ck.make_ellipsoid("PinkNose", (0.028, 0.026, 0.022), (0.0, 0.254, 1.380), segs=10, rings=7, mat=m_nose), "Head")
    # Sculpted swept forehead hair tufts
    add(ck.make_tube("ForeheadTuft1", [(0.0, 0.095, 1.52), (0.012, 0.145, 1.555), (0.024, 0.185, 1.540)], [0.028, 0.020, 0.007], segments=7, mat=m_tan_fur), "Head")
    add(ck.make_tube("ForeheadTuft2", [(-0.02, 0.092, 1.52), (-0.036, 0.135, 1.548), (-0.048, 0.168, 1.528)], [0.022, 0.016, 0.006], segments=7, mat=m_tan_fur), "Head")

    for side, sx, tilt_x in (("L", -1.0, -0.06), ("R", 1.0, 0.04)):
        e_pts = [
            (sx * 0.068, 0.005, 1.495),
            (sx * 0.098, -0.025, 1.608),
            (sx * 0.125, -0.045, 1.728),
            (sx * 0.135 + tilt_x, -0.030, 1.840),
        ]
        e_rads = [(0.036, 0.028), (0.054, 0.030), (0.048, 0.024), (0.016, 0.012)]
        add(ck.make_tube(f"EarOuter_{side}", e_pts, e_rads, segments=12, mat=m_tan_fur), f"Ear.{side}")
        in_pts = [(p[0], p[1] + 0.019, p[2]) for p in e_pts]
        in_rads = [(0.020, 0.012), (0.035, 0.014), (0.029, 0.012), (0.008, 0.006)]
        add(ck.make_tube(f"EarInner_{side}", in_pts, in_rads, segments=9, mat=m_pink), f"Ear.{side}")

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
