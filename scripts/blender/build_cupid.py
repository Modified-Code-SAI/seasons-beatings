#!/usr/bin/env python3
"""Build Rigged 360-Volumetric Fighter: Eros the Cupid (fighter_cupid.glb) — matching Plate 5."""

from __future__ import annotations

import math
from pathlib import Path
import sys

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import char_kit as ck  # noqa: E402
import blender_asset_kit as kit  # noqa: E402


def build_cupid(out_glb: Path | None = None, dump_qa: bool = True) -> dict:
    ck.reset_scene()

    # --- Materials ---
    m_rosegold = ck.make_textured_mat("Cupid_RoseGold", "rose_gold", uv_scale=2.2, fallback_rgb=(218, 146, 134))
    m_brass = ck.make_textured_mat("Cupid_GoldTrim", "brushed_brass", uv_scale=2.0, fallback_rgb=(224, 178, 72))
    m_crimson = ck.make_textured_mat("Cupid_CrimsonSash", "velvet_crimson", uv_scale=2.2, fallback_rgb=(188, 34, 62))
    m_wings = ck.make_textured_mat("Cupid_PearlescentWings", "snow_fur", uv_scale=2.2, fallback_rgb=(245, 240, 244))
    m_tunic = ck.make_textured_mat("Cupid_IvoryTunic", "rose_marble", uv_scale=2.0, fallback_rgb=(236, 224, 226))
    m_leather = ck.make_textured_mat("Cupid_Leather", "saddle_leather", uv_scale=2.2, fallback_rgb=(112, 68, 44))
    m_skin = ck.make_flat_mat("Cupid_Skin", "#EAB090", metallic=0.0, roughness=0.52)
    m_hair = ck.make_flat_mat("Cupid_GoldenHair", "#E5B44A", metallic=0.14, roughness=0.45)
    m_brow = ck.make_flat_mat("Cupid_Brow", "#A87424", metallic=0.0, roughness=0.55)
    m_lip = ck.make_flat_mat("Cupid_Lip", "#CE7B6E", metallic=0.0, roughness=0.48)
    m_ruby = ck.make_flat_mat("Cupid_RubyHeart", "#E81D52", metallic=0.18, roughness=0.18, emission_hex="#FF2E6E", emission_strength=0.65)
    m_glow = ck.make_flat_mat("Cupid_HeartstringGlow", "#FF6A9E", metallic=0.0, roughness=0.20, emission_hex="#FF4D8D", emission_strength=1.8)
    m_sclera = ck.make_flat_mat("Cupid_Sclera", "#F7F9FC", metallic=0.0, roughness=0.18)
    m_iris = ck.make_flat_mat("Cupid_Iris", "#5C3F22", metallic=0.0, roughness=0.18)
    m_pupil = ck.make_flat_mat("Cupid_Pupil", "#14161D", metallic=0.0, roughness=0.12)

    parts: list[tuple] = []

    def add(obj, bone: str):
        parts.append((obj, bone))
        return obj

    # =========================================================================
    # 1. ATHLETIC LEGS, SANDALS & ROSE-GOLD HEART-CRESTED GREAVES (Z=0..0.82)
    # =========================================================================
    for side, sx in (("L", -1.0), ("R", 1.0)):
        bx = sx * 0.165
        add(ck.make_beveled_box(f"SandalSole_{side}", (0.118, 0.245, 0.028), (bx, 0.045, 0.016), bevel_w=0.008, bevel_seg=1, mat=m_leather), f"Foot.{side}")
        add(ck.make_ellipsoid(f"FootSkin_{side}", (0.056, 0.115, 0.044), (bx, 0.055, 0.052), segs=10, rings=7, flatten_bottom=0.35, mat=m_skin), f"Foot.{side}")
        add(ck.make_torus(f"SandalStrap1_{side}", 0.060, 0.011, 10, 5, mat=m_leather, location=(bx, 0.095, 0.058), rotation=(0.45, 0, 0)), f"Foot.{side}")
        add(ck.make_torus(f"SandalStrap2_{side}", 0.058, 0.011, 10, 5, mat=m_leather, location=(bx, 0.015, 0.092)), f"Foot.{side}")

        add(ck.make_lathe(f"ShinSkin_{side}", [(0.052, 0.08), (0.068, 0.25), (0.070, 0.44)], segments=12, mat=m_skin, location=(bx, 0.0, 0.0)), f"Shin.{side}")
        add(ck.make_lathe(f"Greave_{side}", [(0.060, 0.12), (0.078, 0.26), (0.082, 0.43), (0.072, 0.46)], segments=14, mat=m_rosegold, location=(bx, 0.008, 0.0), elliptical_xy=(1.02, 1.06)), f"Shin.{side}")
        add(ck.make_torus(f"GreaveTrimB_{side}", 0.064, 0.010, 12, 5, mat=m_brass, location=(bx, 0.008, 0.125)), f"Shin.{side}")
        add(ck.make_torus(f"GreaveTrimT_{side}", 0.082, 0.012, 12, 5, mat=m_brass, location=(bx, 0.012, 0.435)), f"Shin.{side}")
        add(ck.make_heart_3d(f"GreaveHeart_{side}", 0.055, 0.055, 0.022, mat=m_ruby, location=(bx, 0.096, 0.395)), f"Shin.{side}")
        add(ck.make_ellipsoid(f"KneeCap_{side}", (0.072, 0.078, 0.070), (bx, 0.012, 0.465), segs=10, rings=7, mat=m_skin), f"Shin.{side}")

        add(ck.make_lathe(f"Thigh_{side}", [(0.074, 0.46), (0.098, 0.62), (0.112, 0.78)], segments=12, mat=m_skin, location=(bx, 0.0, 0.0), elliptical_xy=(1.02, 1.08)), f"Thigh.{side}")
        add(ck.make_ellipsoid(f"HipCap_{side}", (0.102, 0.105, 0.098), (bx * 0.85, 0.0, 0.80), segs=9, rings=6, mat=m_tunic), f"Thigh.{side}")

    # =========================================================================
    # 2. PLEATED IVORY BATTLE TUNIC, HEART BELT & ROSE-GOLD CUIRASS (Z=0.58..1.38)
    # =========================================================================
    add(ck.make_lathe("BattleChiton", [(0.265, 0.58), (0.245, 0.68), (0.215, 0.82), (0.205, 0.88)], segments=18, mat=m_tunic, elliptical_xy=(1.06, 0.96), uv_mode="box", uv_scale=2.0), "Hips")
    add(ck.make_torus("ChitonGoldHem", 0.265, 0.011, 18, 6, mat=m_brass, location=(0.0, 0.0, 0.585), scale=(1.06, 0.96, 1.0)), "Hips")
    for pi in range(8):
        ang = (2.0 * math.pi * pi) / 8.0
        px = math.cos(ang) * 0.240 * 1.05
        py = math.sin(ang) * 0.240 * 0.95
        add(ck.make_ellipsoid(f"ChitonPleat_{pi}", (0.044, 0.042, 0.145), (px, py, 0.715), rotation=(0.14 * math.sin(ang), -0.14 * math.cos(ang), 0), segs=7, rings=5, mat=m_tunic), "Hips")

    add(ck.make_torus("CrimsonSashBand", 0.212, 0.036, 16, 7, mat=m_crimson, location=(0.0, 0.0, 0.865), scale=(1.06, 0.96, 1.0)), "Hips")
    for sx in (-1.0, 1.0):
        s_pts = [
            (sx * 0.18, 0.05, 0.86),
            (sx * 0.27, -0.04, 0.79),
            (sx * 0.34, -0.15, 0.71),
            (sx * 0.39, -0.24, 0.65),
        ]
        add(ck.make_tube(f"SashTail_{sx}", s_pts, [(0.045, 0.016), (0.052, 0.016), (0.048, 0.014), (0.025, 0.010)], segments=7, mat=m_crimson), "Hips")

    add(ck.make_lathe("ArmorBelt", [(0.205, 0.85), (0.214, 0.89), (0.206, 0.93)], segments=16, mat=m_rosegold, elliptical_xy=(1.06, 0.96)), "Spine")
    add(ck.make_heart_3d("BeltHeartFrame", 0.118, 0.108, 0.034, mat=m_brass, location=(0.0, 0.215, 0.892)), "Spine")
    add(ck.make_heart_3d("BeltHeartRuby", 0.080, 0.074, 0.042, mat=m_ruby, location=(0.0, 0.223, 0.892)), "Spine")

    # Heroic Greek V-Tapered Rose-Gold Muscle Cuirass (Spine & Chest)
    add(ck.make_ellipsoid("CuirassAbdomen", (0.205, 0.175, 0.145), (0.0, 0.010, 1.000), segs=14, rings=9, mat=m_rosegold), "Spine")
    add(ck.make_ellipsoid("CuirassChest", (0.262, 0.208, 0.195), (0.0, 0.012, 1.190), segs=16, rings=10, taper_z=0.18, belly_y=0.14, mat=m_rosegold), "Chest")
    for sx in (-1.0, 1.0):
        add(ck.make_ellipsoid(f"PecPlate_{sx}", (0.112, 0.076, 0.088), (sx * 0.106, 0.156, 1.225), segs=10, rings=7, mat=m_rosegold), "Chest")
        add(ck.make_beveled_box(f"ShoulderStrap_{sx}", (0.075, 0.185, 0.042), (sx * 0.160, 0.01, 1.355), rotation=(0.12, -sx * 0.22, 0), bevel_w=0.010, bevel_seg=1, mat=m_crimson), "Chest")
        add(ck.make_ellipsoid(f"StrapClasp_{sx}", (0.036, 0.032, 0.036), (sx * 0.154, 0.138, 1.320), segs=8, rings=6, mat=m_brass), "Chest")
    add(ck.make_torus("CuirassNeckRim", 0.132, 0.018, 14, 6, mat=m_brass, location=(0.0, 0.015, 1.358)), "Chest")

    # =========================================================================
    # 3. LEATHER QUIVER WITH HEART-FLETCHED ARROWS ON BACK/HIP (Quiver bone)
    # =========================================================================
    q_loc = (-0.21, -0.175, 0.92)
    q_rot = (0.35, -0.42, 0.15)
    add(ck.make_lathe("QuiverBody", [(0.045, -0.22), (0.065, 0.0), (0.074, 0.18)], segments=12, mat=m_leather, location=q_loc, rotation=q_rot), "Quiver")
    add(ck.make_torus("QuiverRim", 0.076, 0.012, 12, 6, mat=m_brass, location=(-0.275, -0.225, 1.075), rotation=q_rot), "Quiver")
    for ai, (axo, ayo) in enumerate([(-0.02, 0.01), (0.02, -0.01), (0.0, 0.025)]):
        add(ck.make_lathe(f"QuiverArrow_{ai}", [(0.008, 0.12), (0.008, 0.30)], segments=6, mat=m_rosegold, location=(q_loc[0] + axo, q_loc[1] + ayo, q_loc[2]), rotation=q_rot), "Quiver")
        add(ck.make_ellipsoid(f"QuiverFletch_{ai}", (0.028, 0.012, 0.045), (-0.315 + axo, -0.265 + ayo, 1.155), rotation=q_rot, segs=7, rings=5, mat=m_crimson), "Quiver")

    # =========================================================================
    # 4. 100% MIRROR-SYMMETRIC LAYERED SCULPTED FEATHERED ANGEL WINGS (Wing.L/R)
    # =========================================================================
    for side, sx in (("L", -1.0), ("R", 1.0)):
        w_arm = [
            (sx * 0.09, -0.16, 1.24),
            (sx * 0.24, -0.28, 1.38),
            (sx * 0.42, -0.39, 1.50),
            (sx * 0.56, -0.48, 1.58),
        ]
        add(ck.make_tube(f"WingArm_{side}", w_arm, [0.052, 0.056, 0.044, 0.026], segments=9, mat=m_wings), f"Wing.{side}")

        # Tier 1: 7 Large Sculpted Curved Primary Feathers — algebraically exact mirror symmetry!
        # Right wing (sx=+1): Ry(-pitch) lifts +X up (+Z); Rz(-yaw_back) sweeps +X back (-Y).
        # Left wing (sx=-1):  Ry(-pitch) lifts +X up (+Z); Rz(pi + yaw_back) reflects to -X (left) AND -Y (back)!
        for fi in range(7):
            t = fi / 6.0
            root_x = sx * (0.16 + t * 0.38)
            root_y = -0.22 - t * 0.26
            root_z = 1.28 + t * 0.28
            flen = 0.25 + 0.23 * math.sin((0.25 + 0.75 * t) * math.pi * 0.85)
            fwid = 0.072 - 0.014 * t
            pitch_up = -0.45 + t * 1.10  # lower feathers droop slightly, top feathers fan proudly upward!
            yaw_back = 0.56 + 0.14 * t   # positive magnitude -> sweeps cleanly backward into -Y!
            rot = (0.0, -pitch_up, -yaw_back) if sx > 0 else (0.0, -pitch_up, math.pi + yaw_back)
            add(ck.make_feather(f"PrimaryFeather_{side}_{fi}", flen, fwid, 0.016, curve_drop=0.040, mat=m_wings, location=(root_x, root_y, root_z), rotation=rot), f"Wing.{side}")

        # Tier 2: 5 Overlapping Secondary Covert Feathers (exact mirror symmetry!)
        for fi in range(5):
            t = fi / 4.0
            root_x = sx * (0.14 + t * 0.30)
            root_y = -0.19 - t * 0.21
            root_z = 1.24 + t * 0.22
            flen = 0.18 + 0.10 * math.sin((0.3 + 0.7 * t) * math.pi * 0.85)
            pitch_up = -0.35 + t * 0.88
            yaw_back = 0.50 + 0.12 * t
            rot = (0.0, -pitch_up, -yaw_back) if sx > 0 else (0.0, -pitch_up, math.pi + yaw_back)
            add(ck.make_feather(f"CovertFeather_{side}_{fi}", flen, 0.064, 0.018, curve_drop=0.028, mat=m_wings, location=(root_x, root_y, root_z), rotation=rot), f"Wing.{side}")

    # =========================================================================
    # 5. HANDSOME SCULPTED HEAD & CROWN OF GOLDEN CURLS (Z = 1.38..1.76)
    # =========================================================================
    add(ck.make_lathe("Neck", [(0.078, 1.34), (0.072, 1.44)], segments=10, mat=m_skin), "Head")
    add(ck.make_ellipsoid("HeadSkull", (0.132, 0.145, 0.158), (0.0, 0.025, 1.545), segs=16, rings=10, mat=m_skin), "Head")
    add(ck.make_ellipsoid("JawChin", (0.085, 0.095, 0.068), (0.0, 0.065, 1.455), segs=10, rings=7, mat=m_skin), "Head")
    add(ck.make_ellipsoid("Nose", (0.022, 0.032, 0.032), (0.0, 0.172, 1.535), segs=9, rings=6, mat=m_skin), "Head")
    add(ck.make_ellipsoid("Smile", (0.036, 0.016, 0.012), (0.0, 0.160, 1.488), segs=8, rings=5, mat=m_lip), "Head")
    for sx in (-1.0, 1.0):
        add(ck.make_ellipsoid(f"Ear_{sx}", (0.020, 0.032, 0.042), (sx * 0.132, 0.015, 1.535), segs=7, rings=5, mat=m_skin), "Head")
        add(ck.make_ellipsoid(f"EyeWhite_{sx}", (0.026, 0.018, 0.022), (sx * 0.050, 0.148, 1.562), segs=9, rings=6, mat=m_sclera), "Head")
        add(ck.make_ellipsoid(f"EyeIris_{sx}", (0.015, 0.013, 0.015), (sx * 0.050, 0.160, 1.562), segs=8, rings=5, mat=m_iris), "Head")
        add(ck.make_ellipsoid(f"EyePupil_{sx}", (0.008, 0.009, 0.009), (sx * 0.050, 0.167, 1.562), segs=7, rings=5, mat=m_pupil), "Head")
        add(ck.make_ellipsoid(f"Brow_{sx}", (0.040, 0.015, 0.013), (sx * 0.052, 0.162, 1.596), rotation=(0, sx * 0.12, -sx * 0.10), segs=7, rings=5, mat=m_brow), "Head")

    add(ck.make_ellipsoid("HairCap", (0.148, 0.158, 0.125), (0.0, -0.005, 1.620), segs=14, rings=8, mat=m_hair), "Head")
    curl_positions = [
        (0.0, 0.115, 1.685, 0.056),
        (-0.075, 0.105, 1.668, 0.052),
        (0.075, 0.105, 1.668, 0.052),
        (-0.128, 0.055, 1.635, 0.052),
        (0.128, 0.055, 1.635, 0.052),
        (-0.140, -0.020, 1.590, 0.054),
        (0.140, -0.020, 1.590, 0.054),
        (-0.115, -0.095, 1.560, 0.058),
        (0.115, -0.095, 1.560, 0.058),
        (0.0, -0.135, 1.565, 0.065),
        (-0.065, -0.050, 1.705, 0.058),
        (0.065, -0.050, 1.705, 0.058),
        (0.0, 0.035, 1.725, 0.058),
    ]
    for ci, (cx, cy, cz, cr) in enumerate(curl_positions):
        add(ck.make_ellipsoid(f"GoldCurl_{ci}", (cr, cr * 1.05, cr * 0.85), (cx, cy, cz), segs=8, rings=6, mat=m_hair), "Head")

    # =========================================================================
    # 6. HEROIC ARMS, ROSE-GOLD BRACERS, RECURVE BOW (LEFT) & HEART ARROW (RIGHT)
    # =========================================================================
    for side, sx in (("L", -1.0), ("R", 1.0)):
        add(ck.make_ellipsoid(f"Deltoid_{side}", (0.088, 0.088, 0.088), (sx * 0.285, 0.015, 1.265), segs=10, rings=7, mat=m_skin), f"UpperArm.{side}")
        add(ck.make_tube(f"Bicep_{side}", [(sx * 0.29, 0.015, 1.25), (sx * 0.35, 0.045, 1.09), (sx * 0.38, 0.080, 0.99)], [0.072, 0.066, 0.058], segments=9, mat=m_skin), f"UpperArm.{side}")
        add(ck.make_ellipsoid(f"Elbow_{side}", (0.058, 0.058, 0.058), (sx * 0.38, 0.085, 0.985), segs=8, rings=6, mat=m_skin), f"Forearm.{side}")
        add(ck.make_tube(f"Bracer_{side}", [(sx * 0.38, 0.090, 0.98), (sx * 0.365, 0.195, 0.925), (sx * 0.345, 0.285, 0.885)], [0.062, 0.058, 0.050], segments=10, mat=m_rosegold), f"Forearm.{side}")
        add(ck.make_torus(f"BracerTrim_{side}", 0.064, 0.010, 12, 5, mat=m_brass, location=(sx * 0.375, 0.115, 0.965), rotation=(1.0, -sx * 0.15, 0)), f"Forearm.{side}")
        add(ck.make_ellipsoid(f"Hand_{side}", (0.052, 0.058, 0.050), (sx * 0.340, 0.320, 0.875), segs=9, rings=6, mat=m_skin), f"Forearm.{side}")

    # GILDED HEARTSTRING RECURVE BOW held in Left Hand (Bow.L bone)
    bx_b, by_b, bz_b = -0.345, 0.345, 0.875
    bow_pts = [
        (bx_b, by_b - 0.12, bz_b - 0.54),
        (bx_b, by_b - 0.02, bz_b - 0.40),
        (bx_b, by_b + 0.07, bz_b - 0.23),
        (bx_b, by_b + 0.02, bz_b),
        (bx_b, by_b + 0.07, bz_b + 0.23),
        (bx_b, by_b - 0.02, bz_b + 0.40),
        (bx_b, by_b - 0.12, bz_b + 0.54),
    ]
    bow_rads = [0.012, 0.022, 0.032, 0.026, 0.032, 0.022, 0.012]
    add(ck.make_tube("RecurveBowLimbs", bow_pts, bow_rads, segments=9, mat=m_rosegold), "Bow.L")
    for z_sign in (-1.0, 1.0):
        add(ck.make_heart_3d(f"BowGem_{z_sign}", 0.052, 0.056, 0.026, mat=m_ruby, location=(bx_b - 0.012, by_b + 0.072, bz_b + z_sign * 0.23), rotation=(0, 0, -math.pi * 0.5)), "Bow.L")
        add(ck.make_ellipsoid(f"BowTip_{z_sign}", (0.018, 0.022, 0.028), (bx_b, by_b - 0.125, bz_b + z_sign * 0.545), segs=7, rings=5, mat=m_brass), "Bow.L")
    add(ck.make_tube("Heartstring", [(bx_b, by_b - 0.115, bz_b - 0.53), (bx_b, by_b - 0.115, bz_b + 0.53)], [0.008, 0.008], segments=6, mat=m_glow), "Bow.L")

    # GILDED HEART-TIPPED CELESTIAL ARROW in Right Hand (Weapon.R bone!)
    ax_a, ay_a, az_a = 0.340, 0.320, 0.875
    add(ck.make_tube("HeldArrowShaft", [(ax_a, ay_a - 0.14, az_a - 0.04), (ax_a, ay_a + 0.42, az_a + 0.06)], [0.010, 0.010], segments=7, mat=m_rosegold), "Weapon.R")
    add(ck.make_heart_3d("HeldArrowTip", 0.072, 0.084, 0.026, mat=m_ruby, location=(ax_a, ay_a + 0.445, az_a + 0.065), rotation=(math.pi * 0.5 - 0.18, 0, 0)), "Weapon.R")
    for fi, ang in enumerate((0.0, 2.09, 4.19)):
        add(ck.make_ellipsoid(f"HeldArrowFletch_{fi}", (0.032, 0.058, 0.009), (ax_a + math.cos(ang) * 0.016, ay_a - 0.10, az_a - 0.03 + math.sin(ang) * 0.016), rotation=(0.18, ang, 0), segs=6, rings=4, mat=m_crimson), "Weapon.R")

    # =========================================================================
    # 7. ARMATURE (20 BONES) + MANIFEST FIT + ZERO-BLEED RIGGING + 14 CLIPS
    # =========================================================================
    bone_defs = [
        ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.22), None, (0.0, -1.0, 0.0)),
        ("Hips", (0.0, 0.0, 0.78), (0.0, 0.0, 0.90), "Root", (0.0, -1.0, 0.0)),
        ("Spine", (0.0, 0.0, 0.90), (0.0, 0.0, 1.06), "Hips", (0.0, -1.0, 0.0)),
        ("Chest", (0.0, 0.0, 1.06), (0.0, 0.0, 1.36), "Spine", (0.0, -1.0, 0.0)),
        ("Head", (0.0, 0.02, 1.36), (0.0, 0.02, 1.72), "Chest", (0.0, -1.0, 0.0)),
        ("Wing.L", (-0.10, -0.16, 1.24), (-0.54, -0.46, 1.56), "Chest", (0.0, 0.0, 1.0)),
        ("Wing.R", (0.10, -0.16, 1.24), (0.54, -0.46, 1.56), "Chest", (0.0, 0.0, 1.0)),
        ("Quiver", (-0.18, -0.16, 0.92), (-0.28, -0.24, 1.14), "Hips", (0.0, -1.0, 0.0)),
        ("UpperArm.L", (-0.285, 0.015, 1.26), (-0.38, 0.085, 0.985), "Chest", (0.0, 1.0, 0.0)),
        ("Forearm.L", (-0.38, 0.085, 0.985), (-0.34, 0.320, 0.875), "UpperArm.L", (0.0, 1.0, 0.0)),
        ("Bow.L", (-0.345, 0.345, 0.875), (-0.345, 0.345, 1.35), "Forearm.L", (0.0, -1.0, 0.0)),
        ("UpperArm.R", (0.285, 0.015, 1.26), (0.38, 0.085, 0.985), "Chest", (0.0, 1.0, 0.0)),
        ("Forearm.R", (0.38, 0.085, 0.985), (0.34, 0.320, 0.875), "UpperArm.R", (0.0, 1.0, 0.0)),
        ("Weapon.R", (0.34, 0.320, 0.875), (0.34, 0.76, 0.94), "Forearm.R", (0.0, 0.0, 1.0)),
        ("Thigh.L", (-0.165, 0.0, 0.78), (-0.165, 0.01, 0.465), "Hips", (0.0, 1.0, 0.0)),
        ("Shin.L", (-0.165, 0.01, 0.465), (-0.165, 0.0, 0.11), "Thigh.L", (0.0, 1.0, 0.0)),
        ("Foot.L", (-0.165, 0.0, 0.11), (-0.165, 0.16, 0.03), "Shin.L", (0.0, 0.0, 1.0)),
        ("Thigh.R", (0.165, 0.0, 0.78), (0.165, 0.01, 0.465), "Hips", (0.0, 1.0, 0.0)),
        ("Shin.R", (0.165, 0.01, 0.465), (0.165, 0.0, 0.11), "Thigh.R", (0.0, 1.0, 0.0)),
        ("Foot.R", (0.165, 0.0, 0.11), (0.165, 0.16, 0.03), "Shin.R", (0.0, 0.0, 1.0)),
    ]

    scaled_bones = ck.fit_character_and_bones_to_manifest(parts, bone_defs, target_w=1.24, target_h=1.78, target_d=0.88)
    arm_obj = ck.build_armature("Armature_Cupid", scaled_bones)
    joined = kit.bind_parts_zero_bleed(arm_obj, parts, join_name="HeroMesh_Cupid")

    ck.bake_standard_14_fighter_clips(
        arm_obj,
        fighter_style="archer",
        secondary_bones={"wing_l": "Wing.L", "wing_r": "Wing.R", "quiver": "Quiver"},
    )

    if dump_qa:
        ck.dump_qa_snapshot("cupid", armature_obj=arm_obj, run_clip="Run", run_frame=5, attack_clip="Special_Cast", attack_frame=12)

    dest = out_glb or (ck.MODELS_DIR / "fighter_cupid.glb")
    ck.export_fighter_glb(dest)
    return {"id": "fighter_cupid", "bones": len(scaled_bones), "mesh": joined.name, "path": str(dest)}


if __name__ == "__main__":
    build_cupid()
