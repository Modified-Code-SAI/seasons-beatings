#!/usr/bin/env python3
"""Build Rigged 360-Volumetric Fighter: Finnegan the Leprechaun (fighter_leprechaun.glb) — matching Plate 5."""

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

    # --- Materials ---
    m_tweed = ck.make_textured_mat("Lep_EmeraldTweed", "emerald_tweed", uv_scale=2.4, fallback_rgb=(42, 134, 72))
    m_leather = ck.make_textured_mat("Lep_Leather", "saddle_leather", uv_scale=2.2, fallback_rgb=(98, 60, 38))
    m_brass = ck.make_textured_mat("Lep_BrassGold", "brushed_brass", uv_scale=2.0, fallback_rgb=(224, 178, 62))
    m_oak = ck.make_textured_mat("Lep_ShillelaghOak", "timber_planks", uv_scale=2.4, fallback_rgb=(126, 82, 48))
    m_vest_green = ck.make_flat_mat("Lep_VestGreen", "#1C6B3A", metallic=0.0, roughness=0.78)
    m_hat_felt = ck.make_flat_mat("Lep_HatFelt", "#203326", metallic=0.0, roughness=0.88)
    m_breeches = ck.make_flat_mat("Lep_Breeches", "#594330", metallic=0.0, roughness=0.85)
    m_sock_w = ck.make_flat_mat("Lep_SockWhite", "#EDE9DC", metallic=0.0, roughness=0.82)
    m_sock_g = ck.make_flat_mat("Lep_SockGreen", "#278748", metallic=0.0, roughness=0.82)
    m_ginger = ck.make_flat_mat("Lep_GingerBeard", "#D85A18", metallic=0.0, roughness=0.72)
    m_skin = ck.make_flat_mat("Lep_Skin", "#E8AE8C", metallic=0.0, roughness=0.58)
    m_rosy = ck.make_flat_mat("Lep_Rosy", "#DA7B68", metallic=0.0, roughness=0.52)
    m_sclera = ck.make_flat_mat("Lep_Sclera", "#F7F9FC", metallic=0.0, roughness=0.20)
    m_iris = ck.make_flat_mat("Lep_Iris", "#24A355", metallic=0.0, roughness=0.18)
    m_pupil = ck.make_flat_mat("Lep_Pupil", "#12151C", metallic=0.0, roughness=0.12)
    m_iron = ck.make_flat_mat("Lep_CastIron", "#343942", metallic=0.82, roughness=0.46)
    m_clover = ck.make_flat_mat("Lep_CloverGold", "#E6C638", metallic=0.35, roughness=0.32)

    parts: list[tuple] = []

    def add(obj, bone: str):
        parts.append((obj, bone))
        return obj

    # =========================================================================
    # 1. STOUT LEGS, STRIPED KNEE SOCKS & BUCKLED BROGUE SHOES (Z = 0..0.60)
    # =========================================================================
    for side, sx in (("L", -1.0), ("R", 1.0)):
        bx = sx * 0.175
        add(ck.make_beveled_box(f"ShoeSole_{side}", (0.135, 0.255, 0.042), (bx, 0.040, 0.022), bevel_w=0.012, bevel_seg=1, mat=m_iron), f"Foot.{side}")
        add(ck.make_ellipsoid(f"ShoeToe_{side}", (0.076, 0.125, 0.062), (bx, 0.070, 0.076), segs=10, rings=7, flatten_bottom=0.35, mat=m_leather), f"Foot.{side}")
        add(ck.make_ellipsoid(f"ShoeHeel_{side}", (0.068, 0.070, 0.062), (bx, -0.040, 0.076), segs=9, rings=6, mat=m_leather), f"Foot.{side}")
        add(ck.make_beveled_box(f"ShoeBuckle_{side}", (0.076, 0.030, 0.056), (bx, 0.105, 0.125), rotation=(-0.35, 0, 0), bevel_w=0.007, bevel_seg=1, mat=m_brass), f"Foot.{side}")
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
    # Sleek tailored emerald frock-coat tails sweeping smoothly backward!
    for idx in range(7):
        ang = -math.pi * 0.12 - (math.pi * 0.76 * idx) / 6.0
        px = math.cos(ang) * 0.255
        py = math.sin(ang) * 0.240 - 0.020
        add(ck.make_beveled_box(f"CoatTail_{idx}", (0.125, 0.048, 0.34), (px, py, 0.520), rotation=(0.24 * math.sin(ang), -0.18 * math.cos(ang), ang + math.pi * 0.5), bevel_w=0.018, bevel_seg=1, mat=m_tweed), "Hips")

    # Stocky Barrel Waist & Belt (Spine)
    add(ck.make_ellipsoid("TorsoMid", (0.262, 0.230, 0.185), (0.0, 0.015, 0.745), segs=14, rings=9, belly_y=0.16, mat=m_vest_green), "Spine")
    add(ck.make_lathe("Belt", [(0.268, 0.65), (0.275, 0.70), (0.275, 0.75), (0.265, 0.77)], segments=18, mat=m_leather, elliptical_xy=(1.04, 0.96), uv_mode="box", uv_scale=2.2), "Spine")
    # Oversized chunky square gold belt buckle sitting cleanly proud!
    by = 0.288
    add(ck.make_beveled_box("BuckleT", (0.125, 0.038, 0.024), (0.0, by, 0.758), bevel_w=0.006, bevel_seg=1, mat=m_brass), "Spine")
    add(ck.make_beveled_box("BuckleB", (0.125, 0.038, 0.024), (0.0, by, 0.658), bevel_w=0.006, bevel_seg=1, mat=m_brass), "Spine")
    add(ck.make_beveled_box("BuckleL", (0.026, 0.038, 0.120), (-0.052, by, 0.708), bevel_w=0.006, bevel_seg=1, mat=m_brass), "Spine")
    add(ck.make_beveled_box("BuckleR", (0.026, 0.038, 0.120), (0.052, by, 0.708), bevel_w=0.006, bevel_seg=1, mat=m_brass), "Spine")

    # Broad Emerald Wool Tweed Jacket Chest with open lapels & waistcoat buttons (Chest)
    add(ck.make_ellipsoid("JacketBackChest", (0.295, 0.240, 0.215), (0.0, -0.010, 0.925), segs=16, rings=10, taper_z=0.12, mat=m_tweed), "Chest")
    add(ck.make_ellipsoid("WaistcoatFront", (0.185, 0.165, 0.195), (0.0, 0.105, 0.915), segs=12, rings=8, mat=m_vest_green), "Chest")
    for bi, bz in enumerate((0.80, 0.88, 0.95)):
        add(ck.make_ellipsoid(f"VestBtn_{bi}", (0.015, 0.014, 0.015), (0.0, 0.268 - abs(bz - 0.87) * 0.12, bz), segs=7, rings=5, mat=m_brass), "Chest")
    for sx in (-1.0, 1.0):
        add(ck.make_beveled_box(f"CoatPanel_{sx}", (0.140, 0.075, 0.33), (sx * 0.180, 0.160, 0.885), rotation=(0.0, 0.0, -sx * 0.34), bevel_w=0.020, bevel_seg=1, mat=m_tweed), "Chest")
        add(ck.make_beveled_box(f"CoatLapel_{sx}", (0.080, 0.044, 0.180), (sx * 0.148, 0.228, 0.975), rotation=(0.12, -sx * 0.24, -sx * 0.28), bevel_w=0.012, bevel_seg=1, mat=m_tweed), "Chest")
    add(ck.make_torus("CoatCollar", 0.165, 0.042, 14, 7, mat=m_tweed, location=(0.0, -0.015, 1.065), scale=(1.12, 1.0, 1.0)), "Chest")
    for s_part in ck.make_shamrock("LapelShamrock", 0.042, m_clover, location=(-0.155, 0.258, 0.995), rotation=(0.10, 0.0, 0.22)):
        add(s_part, "Chest")

    # =========================================================================
    # 3. MISCHIEVOUS FACE, POINTED EARS, BRAIDED GINGER BEARD & TOP HAT
    # =========================================================================
    add(ck.make_lathe("Neck", [(0.095, 1.03), (0.090, 1.13)], segments=10, mat=m_skin), "Head")
    add(ck.make_ellipsoid("HeadBase", (0.155, 0.158, 0.162), (0.0, 0.035, 1.215), segs=16, rings=10, mat=m_skin), "Head")
    add(ck.make_ellipsoid("Nose", (0.040, 0.048, 0.032), (0.0, 0.205, 1.212), segs=10, rings=7, mat=m_rosy), "Head")
    add(ck.make_beveled_box("GrinTeeth", (0.108, 0.032, 0.034), (0.0, 0.182, 1.158), bevel_w=0.010, bevel_seg=1, mat=m_sclera), "Head")
    for sx in (-1.0, 1.0):
        add(ck.make_ellipsoid(f"Cheek_{sx}", (0.048, 0.040, 0.038), (sx * 0.082, 0.162, 1.192), segs=9, rings=6, mat=m_rosy), "Head")
        add(ck.make_ellipsoid(f"EyeWhite_{sx}", (0.028, 0.022, 0.026), (sx * 0.058, 0.172, 1.242), segs=9, rings=6, mat=m_sclera), "Head")
        add(ck.make_ellipsoid(f"EyeIris_{sx}", (0.016, 0.015, 0.017), (sx * 0.056, 0.188, 1.242), segs=8, rings=5, mat=m_iris), "Head")
        add(ck.make_ellipsoid(f"EyePupil_{sx}", (0.008, 0.010, 0.009), (sx * 0.055, 0.196, 1.242), segs=7, rings=5, mat=m_pupil), "Head")
        add(ck.make_ellipsoid(f"Brow_{sx}", (0.048, 0.022, 0.018), (sx * 0.062, 0.188, 1.278), rotation=(0, sx * 0.28, -sx * 0.18), segs=8, rings=5, mat=m_ginger), "Head")
        ear_pts = [(sx * 0.140, 0.020, 1.220), (sx * 0.205, 0.002, 1.242), (sx * 0.245, -0.015, 1.268)]
        add(ck.make_tube(f"ElfEar_{sx}", ear_pts, [(0.026, 0.034), (0.018, 0.022), (0.007, 0.008)], segments=7, mat=m_skin), "Head")
        add(ck.make_ellipsoid(f"SideHair_{sx}", (0.052, 0.072, 0.075), (sx * 0.132, -0.015, 1.225), segs=9, rings=6, mat=m_ginger), "Head")
    add(ck.make_ellipsoid("BackHair", (0.145, 0.115, 0.115), (0.0, -0.085, 1.205), segs=10, rings=7, mat=m_ginger), "Head")
    bt_pts = [(-0.11, -0.10, 1.19), (-0.18, -0.14, 1.18), (-0.25, -0.15, 1.21)]
    add(ck.make_tube("HairBraidTail", bt_pts, [0.028, 0.024, 0.014], segments=7, mat=m_ginger), "Head")
    add(ck.make_torus("HairBraidRing", 0.022, 0.007, 8, 5, mat=m_brass, location=(-0.21, -0.145, 1.19), rotation=(0, 1.3, 0)), "Head")

    # Lush Braided Fiery-Orange Beard
    add(ck.make_ellipsoid("BeardChin", (0.125, 0.105, 0.115), (0.0, 0.145, 1.100), segs=12, rings=8, taper_z=0.30, mat=m_ginger), "Beard")
    add(ck.make_torus("BeardCenterTie", 0.030, 0.009, 9, 5, mat=m_brass, location=(0.0, 0.195, 0.995)), "Beard")
    add(ck.make_ellipsoid("BeardTip", (0.038, 0.036, 0.062), (0.0, 0.198, 0.952), segs=8, rings=5, taper_z=0.45, mat=m_ginger), "Beard")
    for sx in (-1.0, 1.0):
        for bi in range(3):
            add(ck.make_ellipsoid(f"BeardBraid_{sx}_{bi}", (0.032, 0.030, 0.034), (sx * 0.088, 0.178, 1.11 - bi * 0.046), segs=7, rings=5, mat=m_ginger), "Beard")
        add(ck.make_torus(f"BeardTie_{sx}", 0.024, 0.008, 9, 5, mat=m_brass, location=(sx * 0.090, 0.180, 0.998)), "Beard")

    # Oversized Jaunty Buckled Leprechaun Top Hat
    h_loc = (0.01, 0.02, 1.315)
    h_rot = (-0.06, 0.07, 0.0)
    add(ck.make_lathe("HatBrim", [(0.15, -0.012), (0.23, 0.002), (0.285, 0.024), (0.280, 0.042), (0.20, 0.020), (0.14, 0.015)], segments=18, mat=m_hat_felt, location=h_loc, rotation=h_rot, elliptical_xy=(1.04, 1.08)), "Hat")
    add(ck.make_lathe("HatCrown", [(0.150, 0.015), (0.146, 0.10), (0.168, 0.22), (0.192, 0.295), (0.175, 0.305)], segments=18, mat=m_hat_felt, location=h_loc, rotation=h_rot, elliptical_xy=(1.02, 1.05)), "Hat")
    add(ck.make_lathe("HatBand", [(0.156, 0.022), (0.158, 0.088)], segments=18, mat=m_leather, location=h_loc, rotation=h_rot, elliptical_xy=(1.03, 1.06)), "Hat")
    add(ck.make_beveled_box("HatBuckleT", (0.092, 0.030, 0.018), (0.01, 0.190, 1.402), rotation=h_rot, bevel_w=0.004, bevel_seg=1, mat=m_brass), "Hat")
    add(ck.make_beveled_box("HatBuckleB", (0.092, 0.030, 0.018), (0.01, 0.186, 1.334), rotation=h_rot, bevel_w=0.004, bevel_seg=1, mat=m_brass), "Hat")
    add(ck.make_beveled_box("HatBuckleL", (0.020, 0.030, 0.086), (-0.028, 0.188, 1.368), rotation=h_rot, bevel_w=0.004, bevel_seg=1, mat=m_brass), "Hat")
    add(ck.make_beveled_box("HatBuckleR", (0.020, 0.030, 0.086), (0.048, 0.188, 1.368), rotation=h_rot, bevel_w=0.004, bevel_seg=1, mat=m_brass), "Hat")
    for s_part in ck.make_shamrock("HatShamrock", 0.062, m_clover, location=(0.145, 0.135, 1.430), rotation=(-0.10, 0.0, -0.58)):
        add(s_part, "Hat")

    # =========================================================================
    # 4. ARMS, GNARLED OAK SHILLELAGH (RIGHT) & POT-O'-GOLD FLAIL (LEFT)
    # =========================================================================
    add(ck.make_ellipsoid("Shoulder_L", (0.105, 0.105, 0.102), (-0.295, 0.010, 0.995), segs=10, rings=7, mat=m_tweed), "UpperArm.L")
    add(ck.make_tube("UpperArm_L", [(-0.30, 0.01, 0.99), (-0.37, 0.04, 0.85), (-0.41, 0.07, 0.77)], [0.082, 0.076, 0.070], segments=9, mat=m_tweed), "UpperArm.L")
    add(ck.make_ellipsoid("Elbow_L", (0.072, 0.072, 0.072), (-0.41, 0.075, 0.77), segs=8, rings=6, mat=m_tweed), "Forearm.L")
    add(ck.make_tube("Forearm_L", [(-0.41, 0.08, 0.77), (-0.39, 0.17, 0.69), (-0.37, 0.25, 0.65)], [0.074, 0.072, 0.066], segments=9, mat=m_tweed), "Forearm.L")
    add(ck.make_torus("Cuff_L", 0.072, 0.018, 12, 6, mat=m_brass, location=(-0.375, 0.235, 0.660), rotation=(0.85, 0.2, 0)), "Forearm.L")
    add(ck.make_ellipsoid("Fist_L", (0.068, 0.072, 0.065), (-0.365, 0.295, 0.640), segs=9, rings=6, mat=m_skin), "Forearm.L")

    # Chained Iron Pot-o'-Gold Flail (Flail.L)
    add(ck.make_torus("FlailGripRing", 0.052, 0.014, 10, 6, mat=m_brass, location=(-0.365, 0.345, 0.615), rotation=(0.4, 0.0, 0.2)), "Flail.L")
    for ci in range(4):
        cz = 0.565 - ci * 0.058
        cy = 0.375 + ci * 0.032
        crot = (0.35, 0.0, (math.pi * 0.5) if (ci % 2 == 0) else 0.0)
        add(ck.make_torus(f"ChainLink_{ci}", 0.034, 0.011, 10, 5, mat=m_iron, location=(-0.375, cy, cz), rotation=crot), "Flail.L")
    pot_x, pot_y, pot_z = -0.385, 0.455, 0.245
    add(ck.make_lathe("FlailPotBody", [(0.085, 0.0), (0.145, 0.055), (0.160, 0.125), (0.135, 0.195), (0.118, 0.225), (0.140, 0.245), (0.128, 0.258)], segments=16, mat=m_iron, location=(pot_x, pot_y, pot_z)), "Flail.L")
    add(ck.make_torus("FlailPotRim", 0.132, 0.018, 14, 6, mat=m_iron, location=(pot_x, pot_y, pot_z + 0.248)), "Flail.L")
    for fi in range(3):
        ang = (2.0 * math.pi * fi) / 3.0
        add(ck.make_ellipsoid(f"PotFoot_{fi}", (0.025, 0.025, 0.038), (pot_x + math.cos(ang) * 0.088, pot_y + math.sin(ang) * 0.088, pot_z - 0.012), segs=7, rings=5, mat=m_iron), "Flail.L")
    add(ck.make_ellipsoid("PotGoldMound", (0.118, 0.118, 0.072), (pot_x, pot_y, pot_z + 0.245), segs=12, rings=7, mat=m_brass), "Flail.L")
    for gi in range(7):
        ang = (2.0 * math.pi * gi) / 7.0
        r_off = 0.065 if gi % 2 == 0 else 0.032
        add(ck.make_lathe(f"PotCoin_{gi}", [(0.028, -0.007), (0.028, 0.007)], segments=8, mat=m_brass, location=(pot_x + math.cos(ang) * r_off, pot_y + math.sin(ang) * r_off, pot_z + 0.295 + (gi % 3) * 0.012), rotation=(0.45 * math.cos(ang), 0.45 * math.sin(ang), ang)), "Flail.L")

    # Right Arm + Gnarled Oak Shillelagh Club (Weapon.R)
    add(ck.make_ellipsoid("Shoulder_R", (0.105, 0.105, 0.102), (0.295, 0.010, 0.995), segs=10, rings=7, mat=m_tweed), "UpperArm.R")
    add(ck.make_tube("UpperArm_R", [(0.30, 0.01, 0.99), (0.37, 0.04, 0.85), (0.41, 0.07, 0.77)], [0.082, 0.076, 0.070], segments=9, mat=m_tweed), "UpperArm.R")
    add(ck.make_ellipsoid("Elbow_R", (0.072, 0.072, 0.072), (0.41, 0.075, 0.77), segs=8, rings=6, mat=m_tweed), "Forearm.R")
    add(ck.make_tube("Forearm_R", [(0.41, 0.08, 0.77), (0.40, 0.17, 0.71), (0.38, 0.26, 0.68)], [0.074, 0.072, 0.066], segments=9, mat=m_tweed), "Forearm.R")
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
