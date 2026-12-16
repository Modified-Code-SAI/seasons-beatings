#!/usr/bin/env python3
"""Build Pixar-Grade Rigged 360-Volumetric Fighter: Eros the Cupid (fighter_cupid.glb) — matching Plate 5."""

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
    m_rosegold = ck.make_textured_mat("Cupid_RoseGold", "rose_gold", uv_scale=2.2, fallback_rgb=(224, 152, 138))
    m_brass = ck.make_textured_mat("Cupid_GoldTrim", "brushed_brass", uv_scale=2.0, fallback_rgb=(232, 184, 74))
    m_crimson = ck.make_textured_mat("Cupid_CrimsonSash", "velvet_crimson", uv_scale=2.2, fallback_rgb=(194, 34, 62))
    m_wings = ck.make_textured_mat("Cupid_PearlescentWings", "snow_fur", uv_scale=2.2, fallback_rgb=(248, 244, 248))
    m_tunic = ck.make_textured_mat("Cupid_IvoryTunic", "rose_marble", uv_scale=2.0, fallback_rgb=(240, 228, 230))
    m_leather = ck.make_textured_mat("Cupid_Leather", "saddle_leather", uv_scale=2.2, fallback_rgb=(112, 68, 44))
    m_skin = ck.make_flat_mat("Cupid_Skin", "#F0B696", metallic=0.0, roughness=0.46)
    m_lid = ck.make_flat_mat("Cupid_Eyelid", "#DB9B7C", metallic=0.0, roughness=0.48)
    m_hair = ck.make_flat_mat("Cupid_GoldenHair", "#EBB94E", metallic=0.16, roughness=0.40)
    m_brow = ck.make_flat_mat("Cupid_Brow", "#AE7A26", metallic=0.0, roughness=0.50)
    m_lip = ck.make_flat_mat("Cupid_Lip", "#D47C70", metallic=0.0, roughness=0.44)
    m_ruby = ck.make_flat_mat("Cupid_RubyHeart", "#EE1F56", metallic=0.18, roughness=0.16, emission_hex="#FF2E6E", emission_strength=0.72)
    m_glow = ck.make_flat_mat("Cupid_HeartstringGlow", "#FF6FA2", metallic=0.0, roughness=0.18, emission_hex="#FF4D8D", emission_strength=1.9)
    m_sclera = ck.make_flat_mat("Cupid_Sclera", "#FAFCFF", metallic=0.0, roughness=0.14)
    m_iris = ck.make_flat_mat("Cupid_Iris", "#6B4420", metallic=0.04, roughness=0.14)
    m_pupil = ck.make_flat_mat("Cupid_Pupil", "#12141B", metallic=0.0, roughness=0.08)
    m_catch = ck.make_flat_mat("Cupid_Catchlight", "#FFFFFF", metallic=0.0, roughness=0.05, emission_hex="#FFFFFF", emission_strength=0.6)

    parts: list[tuple] = []

    def add(obj, bone: str):
        parts.append((obj, bone))
        return obj

    def add_list(objs: list, bone: str):
        for o in objs:
            parts.append((o, bone))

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
    add(ck.make_torus("ChitonGoldHem", 0.265, 0.012, 18, 6, mat=m_brass, location=(0.0, 0.0, 0.585), scale=(1.06, 0.96, 1.0)), "Hips")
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
    add(ck.make_heart_3d("BeltHeartFrame", 0.120, 0.110, 0.034, mat=m_brass, location=(0.0, 0.215, 0.892)), "Spine")
    add(ck.make_heart_3d("BeltHeartRuby", 0.082, 0.076, 0.042, mat=m_ruby, location=(0.0, 0.223, 0.892)), "Spine")

    # Heroic Smooth Sculpted Greek V-Tapered Rose-Gold Cuirass + Radiant Heart Crest (zero lumpy pec bubbles!)
    add(ck.make_ellipsoid("CuirassAbdomen", (0.205, 0.174, 0.145), (0.0, 0.010, 1.000), segs=16, rings=10, mat=m_rosegold), "Spine")
    add(ck.make_ellipsoid("CuirassChest", (0.264, 0.214, 0.198), (0.0, 0.014, 1.192), segs=20, rings=12, taper_z=0.18, belly_y=0.14, mat=m_rosegold), "Chest")
    add(ck.make_heart_3d("ChestHeartCrest", 0.095, 0.090, 0.034, mat=m_ruby, location=(0.0, 0.248, 1.215)), "Chest")
    for sx in (-1.0, 1.0):
        add(ck.make_beveled_box(f"ShoulderStrap_{sx}", (0.075, 0.185, 0.042), (sx * 0.160, 0.01, 1.355), rotation=(0.12, -sx * 0.22, 0), bevel_w=0.010, bevel_seg=1, mat=m_crimson), "Chest")
        add(ck.make_ellipsoid(f"StrapClasp_{sx}", (0.038, 0.034, 0.038), (sx * 0.154, 0.142, 1.320), segs=8, rings=6, mat=m_brass), "Chest")
    add(ck.make_torus("CuirassNeckRim", 0.132, 0.018, 16, 6, mat=m_brass, location=(0.0, 0.015, 1.358)), "Chest")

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
    # 4. DRAMATIC WIDE MIRROR-SYMMETRIC LAYERED ANGEL WINGS (Wing.L/R)
    # =========================================================================
    for side, sx in (("L", -1.0), ("R", 1.0)):
        w_arm = [
            (sx * 0.09, -0.16, 1.24),
            (sx * 0.25, -0.28, 1.40),
            (sx * 0.44, -0.40, 1.54),
            (sx * 0.60, -0.49, 1.62),
        ]
        add(ck.make_tube(f"WingArm_{side}", w_arm, [0.054, 0.058, 0.046, 0.026], segments=10, mat=m_wings), f"Wing.{side}")

        # Dense Lush Multi-Layer Angel Wings (11 overlapping broad primary + 8 covert feathers — ZERO feather gaps!)
        for fi in range(11):
            t = fi / 10.0
            root_x = sx * (0.14 + t * 0.44)
            root_y = -0.21 - t * 0.28
            root_z = 1.27 + t * 0.34
            flen = 0.30 + 0.28 * math.sin((0.20 + 0.80 * t) * math.pi * 0.86)
            fwid = 0.086 - 0.012 * t
            pitch_up = -0.52 + t * 1.22
            yaw_back = 0.50 + 0.12 * t
            rot = (0.0, -pitch_up, -yaw_back) if sx > 0 else (0.0, -pitch_up, math.pi + yaw_back)
            add(ck.make_feather(f"PrimaryFeather_{side}_{fi}", flen, fwid, 0.018, curve_drop=0.042, mat=m_wings, location=(root_x, root_y, root_z), rotation=rot), f"Wing.{side}")

        for fi in range(8):
            t = fi / 7.0
            root_x = sx * (0.13 + t * 0.34)
            root_y = -0.18 - t * 0.22
            root_z = 1.23 + t * 0.25
            flen = 0.22 + 0.12 * math.sin((0.25 + 0.75 * t) * math.pi * 0.85)
            pitch_up = -0.38 + t * 0.94
            yaw_back = 0.46 + 0.10 * t
            rot = (0.0, -pitch_up, -yaw_back) if sx > 0 else (0.0, -pitch_up, math.pi + yaw_back)
            add(ck.make_feather(f"CovertFeather_{side}_{fi}", flen, 0.076, 0.019, curve_drop=0.028, mat=m_wings, location=(root_x, root_y, root_z), rotation=rot), f"Wing.{side}")

    # =========================================================================
    # 5. HANDSOME PIXAR HEAD, CATCHLIGHT EYES & SWEPT SCULPTED GOLDEN CURLS
    # =========================================================================
    add(ck.make_lathe("Neck", [(0.078, 1.34), (0.072, 1.44)], segments=12, mat=m_skin), "Head")
    add(ck.make_sculpted_head("HeadSkull", (0.132, 0.146, 0.158), (0.0, 0.025, 1.546), segs=20, rings=14, mat=m_skin, jaw_taper=0.18, brow_strength=0.08, cheek_puff=0.06), "Head")
    add(ck.make_ellipsoid("JawChin", (0.082, 0.094, 0.066), (0.0, 0.065, 1.454), segs=10, rings=7, mat=m_skin), "Head")
    add(ck.make_ellipsoid("Nose", (0.021, 0.032, 0.032), (0.0, 0.174, 1.536), segs=10, rings=7, mat=m_skin), "Head")
    add(ck.make_ellipsoid("Smile", (0.038, 0.016, 0.012), (0.0, 0.162, 1.488), segs=9, rings=5, mat=m_lip), "Head")
    for sx in (-1.0, 1.0):
        add(ck.make_ellipsoid(f"Ear_{sx}", (0.020, 0.032, 0.042), (sx * 0.132, 0.015, 1.535), segs=7, rings=5, mat=m_skin), "Head")
        add_list(
            ck.make_pixar_eye(f"Eye_{sx}", (sx * 0.050, 0.150, 1.564), 0.024, sx, m_sclera, m_iris, m_pupil, m_catch, m_lid, aspect_z=0.98),
            "Head",
        )
        b_pts = [(sx * 0.018, 0.164, 1.594), (sx * 0.052, 0.166, 1.602), (sx * 0.086, 0.152, 1.594)]
        add(ck.make_tube(f"Brow_{sx}", b_pts, [0.011, 0.013, 0.008], segments=7, mat=m_brow), "Head")

    # Swept Classical Sculpted Golden Hair Locks (Zero spherical popcorn hair!)
    add(ck.make_ellipsoid("HairCap", (0.146, 0.156, 0.122), (0.0, -0.008, 1.622), segs=16, rings=10, mat=m_hair), "Head")
    lock_curves = [
        # Swept hero bangs & crown curls
        [(0.0, 0.04, 1.72), (0.02, 0.12, 1.71), (0.07, 0.15, 1.66), (0.11, 0.12, 1.60)],
        [(0.0, 0.02, 1.73), (-0.04, 0.11, 1.70), (-0.10, 0.14, 1.64), (-0.12, 0.10, 1.58)],
        [(0.04, 0.02, 1.71), (0.11, 0.08, 1.69), (0.16, 0.04, 1.62), (0.15, -0.02, 1.54)],
        [(-0.04, 0.02, 1.71), (-0.11, 0.08, 1.69), (-0.16, 0.04, 1.62), (-0.15, -0.02, 1.54)],
        # Flowing back curls
        [(0.06, -0.04, 1.70), (0.13, -0.08, 1.64), (0.15, -0.11, 1.55), (0.11, -0.13, 1.48)],
        [(-0.06, -0.04, 1.70), (-0.13, -0.08, 1.64), (-0.15, -0.11, 1.55), (-0.11, -0.13, 1.48)],
        [(0.0, -0.05, 1.71), (0.0, -0.13, 1.64), (0.02, -0.16, 1.54), (-0.01, -0.15, 1.47)],
        [(0.08, 0.08, 1.67), (0.14, 0.10, 1.61), (0.15, 0.05, 1.53)],
        [(-0.08, 0.08, 1.67), (-0.14, 0.10, 1.61), (-0.15, 0.05, 1.53)],
    ]
    for ci, pts in enumerate(lock_curves):
        rads = [0.042, 0.038, 0.028, 0.014][:len(pts)]
        add(ck.make_tube(f"GoldLock_{ci}", pts, rads, segments=8, mat=m_hair), "Head")

    # =========================================================================
    # 6. HEROIC ARMS, ROSE-GOLD BRACERS, RECURVE BOW (LEFT) & HEART ARROW (RIGHT)
    # =========================================================================
    for side, sx in (("L", -1.0), ("R", 1.0)):
        add(ck.make_ellipsoid(f"Deltoid_{side}", (0.088, 0.088, 0.088), (sx * 0.285, 0.015, 1.265), segs=10, rings=7, mat=m_skin), f"UpperArm.{side}")
        add(ck.make_tube(f"Bicep_{side}", [(sx * 0.29, 0.015, 1.25), (sx * 0.35, 0.045, 1.09), (sx * 0.38, 0.080, 0.99)], [0.072, 0.066, 0.058], segments=10, mat=m_skin), f"UpperArm.{side}")
        add(ck.make_ellipsoid(f"Elbow_{side}", (0.058, 0.058, 0.058), (sx * 0.38, 0.085, 0.985), segs=8, rings=6, mat=m_skin), f"Forearm.{side}")
        add(ck.make_tube(f"Bracer_{side}", [(sx * 0.38, 0.090, 0.98), (sx * 0.365, 0.195, 0.925), (sx * 0.345, 0.285, 0.885)], [0.062, 0.058, 0.050], segments=10, mat=m_rosegold), f"Forearm.{side}")
        add(ck.make_torus(f"BracerTrim_{side}", 0.064, 0.010, 12, 5, mat=m_brass, location=(sx * 0.375, 0.115, 0.965), rotation=(1.0, -sx * 0.15, 0)), f"Forearm.{side}")
        add(ck.make_ellipsoid(f"Hand_{side}", (0.052, 0.058, 0.050), (sx * 0.340, 0.320, 0.875), segs=9, rings=6, mat=m_skin), f"Forearm.{side}")

    # GILDED HEARTSTRING RECURVE BOW held in Left Hand (Bow.L bone)
    bx_b, by_b, bz_b = -0.345, 0.345, 0.875
    bow_pts = [
        (bx_b, by_b - 0.12, bz_b - 0.56),
        (bx_b, by_b - 0.02, bz_b - 0.42),
        (bx_b, by_b + 0.07, bz_b - 0.24),
        (bx_b, by_b + 0.02, bz_b),
        (bx_b, by_b + 0.07, bz_b + 0.24),
        (bx_b, by_b - 0.02, bz_b + 0.42),
        (bx_b, by_b - 0.12, bz_b + 0.56),
    ]
    bow_rads = [0.012, 0.024, 0.034, 0.028, 0.034, 0.024, 0.012]
    add(ck.make_tube("RecurveBowLimbs", bow_pts, bow_rads, segments=10, mat=m_rosegold), "Bow.L")
    for z_sign in (-1.0, 1.0):
        add(ck.make_heart_3d(f"BowGem_{z_sign}", 0.056, 0.060, 0.028, mat=m_ruby, location=(bx_b - 0.012, by_b + 0.072, bz_b + z_sign * 0.24), rotation=(0, 0, -math.pi * 0.5)), "Bow.L")
        add(ck.make_ellipsoid(f"BowTip_{z_sign}", (0.018, 0.022, 0.028), (bx_b, by_b - 0.125, bz_b + z_sign * 0.565), segs=7, rings=5, mat=m_brass), "Bow.L")
    # Drawn glowing Heartstring forming graceful archer V meeting the nocked arrow tail!
    add(ck.make_tube("Heartstring", [(bx_b, by_b - 0.115, bz_b - 0.55), (bx_b, by_b - 0.265, bz_b), (bx_b, by_b - 0.115, bz_b + 0.55)], [0.009, 0.010, 0.009], segments=6, mat=m_glow), "Bow.L")

    # NOCKED GILDED HEART-TIPPED CELESTIAL ARROW centered cleanly on Bow.L riser (ALWAYS physically nocked!)
    add(ck.make_tube("NockedArrowShaft", [(bx_b + 0.014, by_b - 0.27, bz_b), (bx_b + 0.014, by_b + 0.44, bz_b)], [0.012, 0.012], segments=8, mat=m_rosegold), "Bow.L")
    add(ck.make_heart_3d("NockedArrowTip", 0.084, 0.094, 0.030, mat=m_glow, location=(bx_b + 0.014, by_b + 0.465, bz_b), rotation=(math.pi * 0.5, 0, 0)), "Bow.L")
    for fi, ang in enumerate((0.0, 2.09, 4.19)):
        add(ck.make_ellipsoid(f"NockedArrowFletch_{fi}", (0.036, 0.068, 0.010), (bx_b + 0.014 + math.cos(ang) * 0.018, by_b - 0.21, bz_b + math.sin(ang) * 0.018), rotation=(0.0, ang, 0), segs=6, rings=4, mat=m_crimson), "Bow.L")

    # Rose-gold archer's drawing ring & heart-emblem accent on Right Hand (Weapon.R bone — keeps bone bound cleanly!)
    ax_a, ay_a, az_a = 0.340, 0.320, 0.875
    add(ck.make_torus("ArcherDrawRing", 0.026, 0.009, 10, 5, mat=m_brass, location=(ax_a, ay_a + 0.025, az_a), rotation=(math.pi * 0.5, 0, 0)), "Weapon.R")

    # =========================================================================
    # 7. ARMATURE (20 BONES) + MANIFEST FIT + ZERO-BLEED RIGGING + 14 CLIPS
    # =========================================================================
    bone_defs = [
        ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.22), None, (0.0, -1.0, 0.0)),
        ("Hips", (0.0, 0.0, 0.78), (0.0, 0.0, 0.90), "Root", (0.0, -1.0, 0.0)),
        ("Spine", (0.0, 0.0, 0.90), (0.0, 0.0, 1.06), "Hips", (0.0, -1.0, 0.0)),
        ("Chest", (0.0, 0.0, 1.06), (0.0, 0.0, 1.36), "Spine", (0.0, -1.0, 0.0)),
        ("Head", (0.0, 0.02, 1.36), (0.0, 0.02, 1.72), "Chest", (0.0, -1.0, 0.0)),
        ("Wing.L", (-0.10, -0.16, 1.24), (-0.58, -0.48, 1.60), "Chest", (0.0, 0.0, 1.0)),
        ("Wing.R", (0.10, -0.16, 1.24), (0.58, -0.48, 1.60), "Chest", (0.0, 0.0, 1.0)),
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
