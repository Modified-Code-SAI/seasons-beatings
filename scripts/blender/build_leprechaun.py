#!/usr/bin/env python3
"""Build Pixar-Grade Rigged 360-Volumetric Fighter: Finnegan the Leprechaun (fighter_leprechaun.glb) — matching Plate 5."""

from __future__ import annotations

import math
from pathlib import Path
import sys

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import char_kit as ck  # noqa: E402
import blender_asset_kit as kit  # noqa: E402


def build_leprechaun(out_glb: Path | None = None, dump_qa: bool = True) -> dict:
    ck.reset_scene()

    # --- Materials (Emerald Tweed + Copper-Ginger Beard Hair PBR Stack + Hammered Gold) ---
    m_tweed = ck.make_textured_mat("Lep_EmeraldTweed", "emerald_tweed", uv_scale=2.4, fallback_rgb=(42, 134, 72))
    m_leather = ck.make_textured_mat("Lep_Leather", "saddle_leather", uv_scale=2.2, fallback_rgb=(98, 60, 38))
    m_brass = ck.make_textured_mat("Lep_BrassGold", "brushed_brass", uv_scale=2.0, fallback_rgb=(232, 184, 62))
    m_oak = ck.make_textured_mat("Lep_ShillelaghOak", "timber_planks", uv_scale=2.4, fallback_rgb=(126, 82, 48))
    m_ginger = ck.make_textured_mat("Lep_GingerBeard", "ginger_beard", uv_scale=2.6, fallback_rgb=(220, 92, 24))
    m_vest_green = ck.make_flat_mat("Lep_VestGreen", "#1C6B3A", metallic=0.0, roughness=0.76)
    m_hat_felt = ck.make_flat_mat("Lep_HatFelt", "#1D3324", metallic=0.0, roughness=0.86)
    m_breeches = ck.make_flat_mat("Lep_Breeches", "#594330", metallic=0.0, roughness=0.84)
    m_sock_w = ck.make_flat_mat("Lep_SockWhite", "#EFEBE0", metallic=0.0, roughness=0.80)
    m_sock_g = ck.make_flat_mat("Lep_SockGreen", "#278748", metallic=0.0, roughness=0.80)
    m_skin = ck.make_flat_mat("Lep_Skin", "#EEB392", metallic=0.0, roughness=0.50)
    m_lid = ck.make_flat_mat("Lep_Eyelid", "#DB9978", metallic=0.0, roughness=0.52)
    m_rosy = ck.make_flat_mat("Lep_Rosy", "#DF7E6A", metallic=0.0, roughness=0.48)
    m_sclera = ck.make_flat_mat("Lep_Sclera", "#FAFCFF", metallic=0.0, roughness=0.14)
    m_iris = ck.make_flat_mat("Lep_Iris", "#24B55D", metallic=0.05, roughness=0.14)
    m_pupil = ck.make_flat_mat("Lep_Pupil", "#101319", metallic=0.0, roughness=0.08)
    m_catch = ck.make_flat_mat("Lep_Catchlight", "#FFFFFF", metallic=0.0, roughness=0.05, emission_hex="#FFFFFF", emission_strength=0.6)
    m_iron = ck.make_flat_mat("Lep_CastIron", "#4A5568", metallic=0.86, roughness=0.30)
    m_clover = ck.make_flat_mat("Lep_CloverGold", "#ECCE3A", metallic=0.42, roughness=0.28)

    parts: list[tuple] = []

    def add(obj, bone: str):
        parts.append((obj, bone))
        return obj

    def add_list(objs: list, bone: str):
        for o in objs:
            parts.append((o, bone))

    # =========================================================================
    # 1. STOUT LEGS, STRIPED KNEE SOCKS & BUCKLED BROGUE SHOES (Z = 0..0.60)
    # =========================================================================
    for side, sx in (("L", -1.0), ("R", 1.0)):
        bx = sx * 0.175
        add(ck.make_beveled_box(f"ShoeSole_{side}", (0.136, 0.256, 0.042), (bx, 0.040, 0.022), bevel_w=0.012, bevel_seg=1, mat=m_iron), f"Foot.{side}")
        add(ck.make_ellipsoid(f"ShoeToe_{side}", (0.076, 0.126, 0.062), (bx, 0.070, 0.076), segs=12, rings=7, flatten_bottom=0.35, mat=m_leather), f"Foot.{side}")
        add(ck.make_ellipsoid(f"ShoeHeel_{side}", (0.068, 0.070, 0.062), (bx, -0.040, 0.076), segs=10, rings=6, mat=m_leather), f"Foot.{side}")
        add(ck.make_beveled_box(f"ShoeBuckle_{side}", (0.076, 0.030, 0.056), (bx, 0.106, 0.125), rotation=(-0.35, 0, 0), bevel_w=0.007, bevel_seg=1, mat=m_brass), f"Foot.{side}")
        sock_z = [(0.11, 0.16, m_sock_w), (0.16, 0.21, m_sock_g), (0.21, 0.26, m_sock_w), (0.26, 0.31, m_sock_g), (0.31, 0.36, m_sock_w)]
        for si, (z0, z1, smat) in enumerate(sock_z):
            r0 = 0.062 + si * 0.004
            add(ck.make_lathe(f"Sock_{side}_{si}", [(r0, z0), (r0 + 0.005, z1)], segments=12, mat=smat, location=(bx, 0.0, 0.0)), f"Shin.{side}")
        add(ck.make_torus(f"BreechesCuff_{side}", 0.084, 0.022, 12, 6, mat=m_breeches, location=(bx, 0.0, 0.365)), f"Shin.{side}")
        add(ck.make_lathe(f"Thigh_{side}", [(0.086, 0.36), (0.112, 0.48), (0.118, 0.59)], segments=12, mat=m_breeches, location=(bx, 0.0, 0.0), elliptical_xy=(1.04, 1.08)), f"Thigh.{side}")
        add(ck.make_ellipsoid(f"HipCap_{side}", (0.106, 0.110, 0.098), (bx * 0.85, 0.0, 0.59), segs=10, rings=7, mat=m_breeches), f"Thigh.{side}")
    add(ck.make_beveled_box("KneePatch_R", (0.085, 0.032, 0.082), (0.175, 0.102, 0.445), bevel_w=0.007, bevel_seg=1, mat=m_leather), "Thigh.R")

    # =========================================================================
    # 2. EMERALD TWEED FROCK COAT, TAILORED COAT TAILS & BELT (Z = 0.44..1.06)
    # =========================================================================
    add(ck.make_ellipsoid("Pelvis", (0.245, 0.215, 0.145), (0.0, 0.0, 0.62), segs=14, rings=9, mat=m_breeches), "Hips")
    for idx in range(7):
        ang = -math.pi * 0.12 - (math.pi * 0.76 * idx) / 6.0
        px = math.cos(ang) * 0.255
        py = math.sin(ang) * 0.240 - 0.020
        add(ck.make_beveled_box(f"CoatTail_{idx}", (0.125, 0.048, 0.34), (px, py, 0.520), rotation=(0.24 * math.sin(ang), -0.18 * math.cos(ang), ang + math.pi * 0.5), bevel_w=0.018, bevel_seg=1, mat=m_tweed), "Hips")

    add(ck.make_ellipsoid("TorsoMid", (0.262, 0.230, 0.185), (0.0, 0.015, 0.745), segs=16, rings=10, belly_y=0.16, mat=m_vest_green), "Spine")
    add(ck.make_lathe("Belt", [(0.268, 0.65), (0.276, 0.70), (0.276, 0.75), (0.266, 0.77)], segments=18, mat=m_leather, elliptical_xy=(1.04, 0.96), uv_mode="box", uv_scale=2.2), "Spine")
    by = 0.290
    add(ck.make_beveled_box("BuckleT", (0.128, 0.038, 0.024), (0.0, by, 0.758), bevel_w=0.006, bevel_seg=1, mat=m_brass), "Spine")
    add(ck.make_beveled_box("BuckleB", (0.128, 0.038, 0.024), (0.0, by, 0.658), bevel_w=0.006, bevel_seg=1, mat=m_brass), "Spine")
    add(ck.make_beveled_box("BuckleL", (0.026, 0.038, 0.120), (-0.053, by, 0.708), bevel_w=0.006, bevel_seg=1, mat=m_brass), "Spine")
    add(ck.make_beveled_box("BuckleR", (0.026, 0.038, 0.120), (0.053, by, 0.708), bevel_w=0.006, bevel_seg=1, mat=m_brass), "Spine")

    add(ck.make_ellipsoid("JacketBackChest", (0.295, 0.240, 0.215), (0.0, -0.010, 0.925), segs=18, rings=11, taper_z=0.12, mat=m_tweed), "Chest")
    add(ck.make_ellipsoid("WaistcoatFront", (0.185, 0.165, 0.195), (0.0, 0.105, 0.915), segs=12, rings=8, mat=m_vest_green), "Chest")
    for bi, bz in enumerate((0.80, 0.88, 0.95)):
        add(ck.make_ellipsoid(f"VestBtn_{bi}", (0.015, 0.014, 0.015), (0.0, 0.268 - abs(bz - 0.87) * 0.12, bz), segs=7, rings=5, mat=m_brass), "Chest")
    for sx in (-1.0, 1.0):
        add(ck.make_beveled_box(f"CoatPanel_{sx}", (0.140, 0.075, 0.33), (sx * 0.180, 0.160, 0.885), rotation=(0.0, 0.0, -sx * 0.34), bevel_w=0.020, bevel_seg=1, mat=m_tweed), "Chest")
        add(ck.make_beveled_box(f"CoatLapel_{sx}", (0.080, 0.044, 0.180), (sx * 0.148, 0.228, 0.975), rotation=(0.12, -sx * 0.24, -sx * 0.28), bevel_w=0.012, bevel_seg=1, mat=m_tweed), "Chest")
    add(ck.make_torus("CoatCollar", 0.165, 0.042, 16, 7, mat=m_tweed, location=(0.0, -0.015, 1.065), scale=(1.12, 1.0, 1.0)), "Chest")
    for s_part in ck.make_shamrock("LapelShamrock", 0.044, m_clover, location=(-0.155, 0.258, 0.995), rotation=(0.10, 0.0, 0.22)):
        add(s_part, "Chest")

    # =========================================================================
    # 3. PIXAR MISCHIEVOUS FACE, CATCHLIGHT EYES, WOVEN GINGER BRAIDS & TOP HAT
    # =========================================================================
    add(ck.make_lathe("Neck", [(0.095, 1.03), (0.090, 1.13)], segments=12, mat=m_skin), "Head")
    add(ck.make_sculpted_head("HeadBase", (0.156, 0.160, 0.164), (0.0, 0.035, 1.216), segs=20, rings=14, mat=m_skin, jaw_taper=0.14, brow_strength=0.10, cheek_puff=0.10), "Head")
    add(ck.make_ellipsoid("Nose", (0.038, 0.048, 0.032), (0.0, 0.208, 1.212), segs=12, rings=8, mat=m_rosy), "Head")
    add(ck.make_beveled_box("GrinTeeth", (0.108, 0.032, 0.032), (0.0, 0.185, 1.158), bevel_w=0.010, bevel_seg=1, mat=m_sclera), "Head")
    for sx in (-1.0, 1.0):
        add(ck.make_ellipsoid(f"Cheek_{sx}", (0.048, 0.040, 0.038), (sx * 0.082, 0.162, 1.192), segs=10, rings=7, mat=m_rosy), "Head")
        add_list(
            ck.make_pixar_eye(f"Eye_{sx}", (sx * 0.056, 0.172, 1.242), 0.025, sx, m_sclera, m_iris, m_pupil, m_catch, m_lid, aspect_z=1.04),
            "Head",
        )
        # Expressive arched ginger brows & roguish curling mustache!
        b_pts = [(sx * 0.018, 0.190, 1.268), (sx * 0.058, 0.194, 1.284), (sx * 0.104, 0.174, 1.274)]
        add(ck.make_tube(f"Brow_{sx}", b_pts, [0.016, 0.019, 0.010], segments=7, mat=m_ginger), "Head")
        m_pts = [(sx * 0.014, 0.198, 1.178), (sx * 0.068, 0.204, 1.174), (sx * 0.122, 0.172, 1.186)]
        add(ck.make_tube(f"Mustache_{sx}", m_pts, [0.018, 0.022, 0.011], segments=7, mat=m_ginger), "Head")
        ear_pts = [(sx * 0.140, 0.020, 1.220), (sx * 0.205, 0.002, 1.242), (sx * 0.245, -0.015, 1.268)]
        add(ck.make_tube(f"ElfEar_{sx}", ear_pts, [(0.026, 0.034), (0.018, 0.022), (0.007, 0.008)], segments=8, mat=m_skin), "Head")
        add(ck.make_ellipsoid(f"SideHair_{sx}", (0.052, 0.072, 0.075), (sx * 0.132, -0.015, 1.225), segs=10, rings=7, mat=m_ginger), "Head")
    add(ck.make_ellipsoid("BackHair", (0.145, 0.115, 0.115), (0.0, -0.085, 1.205), segs=12, rings=8, mat=m_ginger), "Head")
    bt_pts = [(-0.11, -0.10, 1.19), (-0.18, -0.14, 1.18), (-0.25, -0.15, 1.21)]
    add(ck.make_tube("HairBraidTail", bt_pts, [0.028, 0.024, 0.014], segments=8, mat=m_ginger), "Head")
    add(ck.make_torus("HairBraidRing", 0.022, 0.007, 10, 5, mat=m_brass, location=(-0.21, -0.145, 1.19), rotation=(0, 1.3, 0)), "Head")

    # Woven Herringbone Fiery-Orange Braided Beard!
    add(ck.make_ellipsoid("BeardChin", (0.126, 0.102, 0.095), (0.0, 0.146, 1.116), segs=12, rings=8, taper_z=0.32, mat=m_ginger), "Beard")
    add_list(ck.make_braid_strand("BeardCenter", (0.0, 0.188, 1.11), (0.0, 0.205, 0.96), 0.044, 0.026, 4, m_ginger, m_brass), "Beard")
    for sx in (-1.0, 1.0):
        add_list(ck.make_braid_strand(f"BeardSide_{sx}", (sx * 0.084, 0.172, 1.13), (sx * 0.094, 0.186, 0.99), 0.032, 0.020, 3, m_ginger, m_brass), "Beard")

    # Oversized Jaunty Buckled Leprechaun Top Hat
    h_loc = (0.01, 0.02, 1.315)
    h_rot = (-0.06, 0.07, 0.0)
    add(ck.make_lathe("HatBrim", [(0.15, -0.012), (0.23, 0.002), (0.290, 0.026), (0.282, 0.044), (0.20, 0.020), (0.14, 0.015)], segments=20, mat=m_hat_felt, location=h_loc, rotation=h_rot, elliptical_xy=(1.04, 1.08)), "Hat")
    add(ck.make_lathe("HatCrown", [(0.150, 0.015), (0.144, 0.10), (0.168, 0.22), (0.195, 0.298), (0.178, 0.308)], segments=20, mat=m_hat_felt, location=h_loc, rotation=h_rot, elliptical_xy=(1.02, 1.05)), "Hat")
    add(ck.make_lathe("HatBand", [(0.156, 0.022), (0.158, 0.088)], segments=20, mat=m_leather, location=h_loc, rotation=h_rot, elliptical_xy=(1.03, 1.06)), "Hat")
    add(ck.make_beveled_box("HatBuckleT", (0.094, 0.030, 0.018), (0.01, 0.190, 1.402), rotation=h_rot, bevel_w=0.004, bevel_seg=1, mat=m_brass), "Hat")
    add(ck.make_beveled_box("HatBuckleB", (0.094, 0.030, 0.018), (0.01, 0.186, 1.334), rotation=h_rot, bevel_w=0.004, bevel_seg=1, mat=m_brass), "Hat")
    add(ck.make_beveled_box("HatBuckleL", (0.020, 0.030, 0.086), (-0.028, 0.188, 1.368), rotation=h_rot, bevel_w=0.004, bevel_seg=1, mat=m_brass), "Hat")
    add(ck.make_beveled_box("HatBuckleR", (0.020, 0.030, 0.086), (0.048, 0.188, 1.368), rotation=h_rot, bevel_w=0.004, bevel_seg=1, mat=m_brass), "Hat")
    for s_part in ck.make_shamrock("HatShamrock", 0.066, m_clover, location=(0.145, 0.135, 1.430), rotation=(-0.10, 0.0, -0.58)):
        add(s_part, "Hat")

    # =========================================================================
    # 4. ARMS, GNARLED OAK SHILLELAGH (RIGHT) & POT-O'-GOLD FLAIL (LEFT)
    # =========================================================================
    add(ck.make_ellipsoid("Shoulder_L", (0.105, 0.105, 0.102), (-0.295, 0.010, 0.995), segs=10, rings=7, mat=m_tweed), "UpperArm.L")
    add(ck.make_tube("UpperArm_L", [(-0.30, 0.01, 0.99), (-0.37, 0.04, 0.85), (-0.41, 0.07, 0.77)], [0.082, 0.076, 0.070], segments=10, mat=m_tweed), "UpperArm.L")
    add(ck.make_ellipsoid("Elbow_L", (0.072, 0.072, 0.072), (-0.41, 0.075, 0.77), segs=8, rings=6, mat=m_tweed), "Forearm.L")
    add(ck.make_tube("Forearm_L", [(-0.41, 0.08, 0.77), (-0.39, 0.17, 0.69), (-0.37, 0.25, 0.65)], [0.074, 0.072, 0.066], segments=10, mat=m_tweed), "Forearm.L")
    add(ck.make_torus("Cuff_L", 0.072, 0.018, 12, 6, mat=m_brass, location=(-0.375, 0.235, 0.660), rotation=(0.85, 0.2, 0)), "Forearm.L")
    add(ck.make_ellipsoid("Fist_L", (0.068, 0.072, 0.065), (-0.365, 0.295, 0.640), segs=9, rings=6, mat=m_skin), "Forearm.L")

    add(ck.make_torus("FlailGripRing", 0.052, 0.014, 10, 6, mat=m_brass, location=(-0.365, 0.345, 0.615), rotation=(0.4, 0.0, 0.2)), "Flail.L")
    for ci in range(4):
        cz = 0.565 - ci * 0.058
        cy = 0.375 + ci * 0.032
        crot = (0.35, 0.0, (math.pi * 0.5) if (ci % 2 == 0) else 0.0)
        add(ck.make_torus(f"ChainLink_{ci}", 0.034, 0.011, 10, 5, mat=m_iron, location=(-0.375, cy, cz), rotation=crot), "Flail.L")
    pot_x, pot_y, pot_z = -0.44, 0.44, 0.32
    add(ck.make_lathe("FlailPotBody", [(0.090, 0.0), (0.155, 0.055), (0.172, 0.125), (0.145, 0.195), (0.126, 0.225), (0.152, 0.245), (0.138, 0.260)], segments=18, mat=m_iron, location=(pot_x, pot_y, pot_z)), "Flail.L")
    add(ck.make_torus("FlailPotRim", 0.144, 0.024, 16, 7, mat=m_brass, location=(pot_x, pot_y, pot_z + 0.252)), "Flail.L")
    for fi in range(3):
        ang = (2.0 * math.pi * fi) / 3.0
        add(ck.make_ellipsoid(f"PotFoot_{fi}", (0.022, 0.022, 0.032), (pot_x + math.cos(ang) * 0.084, pot_y + math.sin(ang) * 0.084, pot_z - 0.008), segs=7, rings=5, mat=m_iron), "Flail.L")
    add(ck.make_ellipsoid("PotGoldMound", (0.138, 0.138, 0.112), (pot_x, pot_y, pot_z + 0.268), segs=14, rings=8, mat=m_brass), "Flail.L")
    for gi in range(14):
        ang = (2.0 * math.pi * gi) / 14.0
        r_off = 0.086 if gi % 2 == 0 else 0.044
        add(ck.make_lathe(f"PotCoin_{gi}", [(0.038, -0.009), (0.038, 0.009)], segments=9, mat=m_clover if gi % 3 == 0 else m_brass, location=(pot_x + math.cos(ang) * r_off, pot_y + math.sin(ang) * r_off, pot_z + 0.322 + (gi % 3) * 0.022), rotation=(0.48 * math.cos(ang), 0.48 * math.sin(ang), ang)), "Flail.L")

    add(ck.make_ellipsoid("Shoulder_R", (0.105, 0.105, 0.102), (0.295, 0.010, 0.995), segs=10, rings=7, mat=m_tweed), "UpperArm.R")
    add(ck.make_tube("UpperArm_R", [(0.30, 0.01, 0.99), (0.37, 0.04, 0.85), (0.41, 0.07, 0.77)], [0.082, 0.076, 0.070], segments=10, mat=m_tweed), "UpperArm.R")
    add(ck.make_ellipsoid("Elbow_R", (0.072, 0.072, 0.072), (0.41, 0.075, 0.77), segs=8, rings=6, mat=m_tweed), "Forearm.R")
    add(ck.make_tube("Forearm_R", [(0.41, 0.08, 0.77), (0.40, 0.17, 0.71), (0.38, 0.26, 0.68)], [0.074, 0.072, 0.066], segments=10, mat=m_tweed), "Forearm.R")
    add(ck.make_torus("Cuff_R", 0.072, 0.018, 12, 6, mat=m_brass, location=(0.385, 0.240, 0.690), rotation=(0.85, -0.2, 0)), "Forearm.R")
    add(ck.make_ellipsoid("Fist_R", (0.068, 0.072, 0.065), (0.375, 0.300, 0.675), segs=9, rings=6, mat=m_skin), "Forearm.R")

    sh_pts = [
        (0.375, 0.275, 0.56),
        (0.375, 0.300, 0.68),
        (0.390, 0.335, 0.86),
        (0.415, 0.365, 1.05),
        (0.445, 0.385, 1.24),
        (0.455, 0.395, 1.38),
    ]
    sh_rads = [0.030, 0.032, 0.038, 0.048, 0.078, 0.064]
    add(ck.make_tube("ShillelaghShaft", sh_pts, sh_rads, segments=10, mat=m_oak), "Weapon.R")
    add(ck.make_torus("ShillelaghGripWrap", 0.036, 0.010, 10, 5, mat=m_leather, location=(0.375, 0.292, 0.63)), "Weapon.R")
    add(ck.make_torus("ShillelaghFerrule", 0.042, 0.011, 10, 5, mat=m_brass, location=(0.388, 0.328, 0.82)), "Weapon.R")
    for ki, (kxo, kyo, kzo, kr) in enumerate([(0.055, 0.025, 1.28, 0.044), (-0.048, 0.035, 1.34, 0.042), (0.015, -0.052, 1.24, 0.038), (0.025, 0.058, 1.18, 0.036)]):
        add(ck.make_ellipsoid(f"ShillelaghKnot_{ki}", (kr, kr * 0.9, kr * 1.1), (0.445 + kxo, 0.385 + kyo, kzo), segs=8, rings=5, mat=m_oak), "Weapon.R")

    # =========================================================================
    # 5. ARMATURE (19 BONES) + MANIFEST FIT + ZERO-BLEED RIGGING + 14 CLIPS
    # =========================================================================
    bone_defs = [
        ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.20), None, (0.0, -1.0, 0.0)),
        ("Hips", (0.0, 0.0, 0.58), (0.0, 0.0, 0.70), "Root", (0.0, -1.0, 0.0)),
        ("Spine", (0.0, 0.0, 0.70), (0.0, 0.0, 0.84), "Hips", (0.0, -1.0, 0.0)),
        ("Chest", (0.0, 0.0, 0.84), (0.0, 0.0, 1.08), "Spine", (0.0, -1.0, 0.0)),
        ("Head", (0.0, 0.02, 1.08), (0.0, 0.02, 1.32), "Chest", (0.0, -1.0, 0.0)),
        ("Hat", (0.01, 0.02, 1.31), (0.03, 0.00, 1.62), "Head", (0.0, -1.0, 0.0)),
        ("Beard", (0.0, 0.14, 1.14), (0.0, 0.19, 0.94), "Head", (0.0, 1.0, 0.0)),
        ("UpperArm.L", (-0.295, 0.01, 0.99), (-0.41, 0.075, 0.77), "Chest", (0.0, 1.0, 0.0)),
        ("Forearm.L", (-0.41, 0.075, 0.77), (-0.365, 0.295, 0.64), "UpperArm.L", (0.0, 1.0, 0.0)),
        ("Flail.L", (-0.365, 0.34, 0.61), (-0.385, 0.455, 0.24), "Forearm.L", (0.0, 1.0, 0.0)),
        ("UpperArm.R", (0.295, 0.01, 0.99), (0.41, 0.075, 0.77), "Chest", (0.0, 1.0, 0.0)),
        ("Forearm.R", (0.41, 0.075, 0.77), (0.375, 0.30, 0.675), "UpperArm.R", (0.0, 1.0, 0.0)),
        ("Weapon.R", (0.375, 0.30, 0.675), (0.455, 0.395, 1.38), "Forearm.R", (0.0, -1.0, 0.0)),
        ("Thigh.L", (-0.175, 0.0, 0.59), (-0.175, 0.0, 0.36), "Hips", (0.0, 1.0, 0.0)),
        ("Shin.L", (-0.175, 0.0, 0.36), (-0.175, 0.0, 0.11), "Thigh.L", (0.0, 1.0, 0.0)),
        ("Foot.L", (-0.175, 0.0, 0.11), (-0.175, 0.16, 0.04), "Shin.L", (0.0, 0.0, 1.0)),
        ("Thigh.R", (0.175, 0.0, 0.59), (0.175, 0.0, 0.36), "Hips", (0.0, 1.0, 0.0)),
        ("Shin.R", (0.175, 0.0, 0.36), (0.175, 0.0, 0.11), "Thigh.R", (0.0, 1.0, 0.0)),
        ("Foot.R", (0.175, 0.0, 0.11), (0.175, 0.16, 0.04), "Shin.R", (0.0, 0.0, 1.0)),
    ]

    scaled_bones = ck.fit_character_and_bones_to_manifest(parts, bone_defs, target_w=1.12, target_h=1.62, target_d=0.82)
    arm_obj = ck.build_armature("Armature_Leprechaun", scaled_bones)
    joined = kit.bind_parts_zero_bleed(arm_obj, parts, join_name="HeroMesh_Leprechaun")

    ck.bake_standard_14_fighter_clips(
        arm_obj,
        fighter_style="trickster",
        secondary_bones={"flail": "Flail.L", "hat": "Hat", "beard": "Beard"},
    )

    if dump_qa:
        ck.dump_qa_snapshot("leprechaun", armature_obj=arm_obj, run_clip="Run", run_frame=5, attack_clip="Attack_Heavy", attack_frame=14)

    dest = out_glb or (ck.MODELS_DIR / "fighter_leprechaun.glb")
    ck.export_fighter_glb(dest)
    return {"id": "fighter_leprechaun", "bones": len(scaled_bones), "mesh": joined.name, "path": str(dest)}


if __name__ == "__main__":
    build_leprechaun()
