#!/usr/bin/env python3
"""Build all 5 bespoke sculpted 3D projectile .glb models for Season's Beatings."""

from __future__ import annotations

import math
from pathlib import Path
import sys

import bpy

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import char_kit as ck  # noqa: E402
import blender_asset_kit as kit  # noqa: E402


def _join_and_export(name: str, objs: list, target_w: float, target_h: float, target_d: float, out_name: str, dump_qa: bool = True) -> dict:
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = name

    kit.ground_and_scale_to_manifest([joined], target_w, target_h, target_d)

    if dump_qa:
        ck.dump_qa_snapshot(name.lower(), armature_obj=None)

    dest = ck.MODELS_DIR / out_name
    ck.export_static_glb(dest)
    tri_count = sum(len(p.vertices) - 2 for p in joined.data.polygons)
    return {"id": out_name.replace(".glb", ""), "triangles": tri_count, "path": str(dest)}


def build_present_bomb(dump_qa: bool = True) -> dict:
    """proj_present_bomb.glb: 0.54 x 0.58 x 0.54 (Ribbon-wrapped explosive gift box with glowing fuse)."""
    ck.reset_scene()
    m_velvet = ck.make_textured_mat("PB_Velvet", "velvet_crimson", uv_scale=2.2, fallback_rgb=(188, 28, 42))
    m_brass = ck.make_textured_mat("PB_GoldRibbon", "brushed_brass", uv_scale=2.0, fallback_rgb=(228, 182, 68))
    m_fuse = ck.make_textured_mat("PB_Fuse", "saddle_leather", uv_scale=2.5, fallback_rgb=(128, 92, 58))
    m_spark = ck.make_flat_mat("PB_Spark", "#FFD44A", metallic=0.0, roughness=0.15, emission_hex="#FF981A", emission_strength=3.0)
    m_core = ck.make_flat_mat("PB_SparkCore", "#FFF7CC", metallic=0.0, roughness=0.10, emission_hex="#FFF2A8", emission_strength=4.0)

    objs = []
    # Main beveled crimson velvet gift box + slightly wider lid
    objs.append(ck.make_beveled_box("BoxBody", (0.48, 0.48, 0.36), (0.0, 0.0, 0.18), bevel_w=0.032, bevel_seg=3, mat=m_velvet))
    objs.append(ck.make_beveled_box("BoxLid", (0.52, 0.52, 0.10), (0.0, 0.0, 0.38), bevel_w=0.025, bevel_seg=3, mat=m_velvet))

    # Crossed gleaming gold ribbon wraps around X and Y
    objs.append(ck.make_beveled_box("RibbonX", (0.535, 0.11, 0.435), (0.0, 0.0, 0.215), bevel_w=0.012, mat=m_brass))
    objs.append(ck.make_beveled_box("RibbonY", (0.11, 0.535, 0.435), (0.0, 0.0, 0.215), bevel_w=0.012, mat=m_brass))

    # Sculpted 4-loop gift bow on lid + fluttering tails
    for i in range(4):
        ang = i * (math.pi * 0.5) + math.pi * 0.25
        lx = math.cos(ang) * 0.115
        ly = math.sin(ang) * 0.115
        objs.append(
            ck.make_torus(
                f"BowLoop_{i}",
                0.085,
                0.026,
                16,
                8,
                mat=m_brass,
                location=(lx, ly, 0.465),
                rotation=(0.35 * math.sin(ang), -0.35 * math.cos(ang), ang),
                scale=(1.25, 0.72, 0.85),
            )
        )
    # Brass bomb grommet collar in center of bow
    objs.append(ck.make_lathe("FuseCollar", [(0.055, 0.42), (0.062, 0.46), (0.048, 0.48)], segments=16, mat=m_brass))
    # Curving braided bomb fuse
    fuse_pts = [(0.0, 0.0, 0.46), (0.02, 0.03, 0.52), (0.07, 0.06, 0.56), (0.12, 0.05, 0.55)]
    objs.append(ck.make_tube("BombFuse", fuse_pts, [0.016, 0.015, 0.014, 0.012], segments=8, mat=m_fuse))
    # Glowing faceted spark star at fuse tip!
    sx, sy, sz = 0.13, 0.05, 0.55
    objs.append(ck.make_ellipsoid("SparkCore", (0.032, 0.032, 0.032), (sx, sy, sz), segs=10, rings=7, mat=m_core))
    for si, rot in enumerate([(0, 0, 0), (math.pi * 0.5, 0, 0), (0, math.pi * 0.5, 0), (0.78, 0.78, 0), (-0.78, 0.78, 0)]):
        objs.append(ck.make_ellipsoid(f"SparkRay_{si}", (0.014, 0.014, 0.068), (sx, sy, sz), rotation=rot, segs=8, rings=5, mat=m_spark))

    return _join_and_export("Proj_PresentBomb", objs, 0.54, 0.58, 0.54, "proj_present_bomb.glb", dump_qa=dump_qa)


def build_easter_egg(dump_qa: bool = True) -> dict:
    """proj_easter_egg.glb: 0.36 x 0.48 x 0.36 (Glossy lacquered hand-painted Easter Egg)."""
    ck.reset_scene()
    m_egg = ck.make_textured_mat("Egg_Paint", "easter_egg_paint", uv_scale=1.0, fallback_rgb=(172, 160, 228))
    m_brass = ck.make_textured_mat("Egg_GoldTrim", "brushed_brass", uv_scale=2.0, fallback_rgb=(228, 184, 72))
    m_gem = ck.make_flat_mat("Egg_Gem", "#FF5FA2", metallic=0.15, roughness=0.15, emission_hex="#FF4488", emission_strength=0.9)

    # Classic silky-smooth ovoid lathe profile (cosine-spaced Z -> rounded bottom & crown, zero cone!)
    prof = []
    steps = 20
    for i in range(steps + 1):
        t = i / steps  # 0 (bottom) to 1 (top)
        ang = t * math.pi
        z = 0.23 * (1.0 - math.cos(ang))
        # Fuller lower belly (t ~ 0.38), smooth classic rounded egg dome at top
        r = 0.178 * math.sin(ang) * (1.0 + 0.15 * math.cos(ang))
        if i == 0 or i == steps:
            r = 0.0
        prof.append((max(0.0, r), z))

    objs = [
        ck.make_lathe("EasterEggShell", prof, segments=26, cap_bottom=False, cap_top=False, mat=m_egg, uv_mode="sphere", uv_scale=1.0),
        ck.make_torus("EggBeltTop", 0.165, 0.012, 24, 8, mat=m_brass, location=(0.0, 0.0, 0.275)),
        ck.make_torus("EggBeltBot", 0.180, 0.012, 24, 8, mat=m_brass, location=(0.0, 0.0, 0.160)),
        ck.make_ellipsoid("EggFinial", (0.036, 0.036, 0.024), (0.0, 0.0, 0.464), segs=12, rings=8, mat=m_brass),
    ]
    # Studded pastel crystal gems around equator
    for gi in range(8):
        ang = (2.0 * math.pi * gi) / 8.0
        objs.append(ck.make_ellipsoid(f"EggGem_{gi}", (0.022, 0.022, 0.022), (math.cos(ang) * 0.178, math.sin(ang) * 0.178, 0.218), segs=8, rings=6, mat=m_gem))

    return _join_and_export("Proj_EasterEgg", objs, 0.36, 0.48, 0.36, "proj_easter_egg.glb", dump_qa=dump_qa)


def build_gold_coin(dump_qa: bool = True) -> dict:
    """proj_gold_coin.glb: 0.42 x 0.42 x 0.10 (Embossed 4-leaf clover gleaming Irish gold coin)."""
    ck.reset_scene()
    m_brass = ck.make_textured_mat("Coin_Gold", "brushed_brass", uv_scale=2.0, fallback_rgb=(234, 188, 62))
    m_emerald = ck.make_flat_mat("Coin_Emerald", "#1FA650", metallic=0.25, roughness=0.20, emission_hex="#18B852", emission_strength=0.45)

    # Coin standing upright in XZ plane (thickness along Y -> glTF depth 0.10)
    objs = [
        ck.make_lathe(
            "CoinDisc",
            [(0.195, -0.036), (0.210, -0.024), (0.210, 0.024), (0.195, 0.036)],
            segments=28,
            mat=m_brass,
            location=(0.0, 0.0, 0.21),
            rotation=(math.pi * 0.5, 0.0, 0.0),
            uv_mode="box",
            uv_scale=2.5,
        ),
        # Raised milled bezel rims on both front (+Y) and back (-Y) faces
        ck.make_torus("CoinRimFront", 0.190, 0.018, 26, 8, mat=m_brass, location=(0.0, 0.032, 0.21), rotation=(math.pi * 0.5, 0.0, 0.0)),
        ck.make_torus("CoinRimBack", 0.190, 0.018, 26, 8, mat=m_brass, location=(0.0, -0.032, 0.21), rotation=(math.pi * 0.5, 0.0, 0.0)),
    ]
    # Embossed 4-leaf shamrock medallion on BOTH faces!
    for sy in (-1.0, 1.0):
        objs.extend(ck.make_shamrock(f"CoinClover_{sy}", 0.125, m_brass, location=(0.0, sy * 0.038, 0.215)))
        objs.append(ck.make_ellipsoid(f"CoinGem_{sy}", (0.032, 0.016, 0.032), (0.0, sy * 0.044, 0.215), segs=10, rings=6, mat=m_emerald))

    return _join_and_export("Proj_GoldCoin", objs, 0.42, 0.42, 0.10, "proj_gold_coin.glb", dump_qa=dump_qa)


def build_pot_anvil(dump_qa: bool = True) -> dict:
    """proj_pot_anvil.glb: 0.68 x 0.64 x 0.68 (Heavy cast-iron cauldron brimming with gold coins)."""
    ck.reset_scene()
    m_iron = ck.make_flat_mat("Pot_CastIron", "#2C313B", metallic=0.84, roughness=0.44)
    m_iron_rim = ck.make_flat_mat("Pot_RimIron", "#3F4654", metallic=0.88, roughness=0.36)
    m_brass = ck.make_textured_mat("Pot_GoldCoins", "brushed_brass", uv_scale=2.2, fallback_rgb=(234, 188, 62))

    # Heavy cast-iron rounded belly cauldron
    prof = [
        (0.0, 0.06),
        (0.18, 0.07),
        (0.28, 0.14),
        (0.32, 0.25),
        (0.30, 0.37),
        (0.24, 0.46),
        (0.27, 0.51),
        (0.29, 0.54),
        (0.25, 0.55),
        (0.22, 0.48),
    ]
    objs = [
        ck.make_lathe("CauldronBody", prof, segments=26, cap_bottom=False, cap_top=True, mat=m_iron, uv_mode="box", uv_scale=2.0),
        ck.make_torus("CauldronRim", 0.272, 0.030, 26, 10, mat=m_iron_rim, location=(0.0, 0.0, 0.535)),
        ck.make_torus("CauldronBelt", 0.318, 0.016, 26, 8, mat=m_iron_rim, location=(0.0, 0.0, 0.29)),
    ]
    # 3 stout stubby cauldron feet grounded solidly at Z=0
    for fi in range(3):
        ang = (2.0 * math.pi * fi) / 3.0
        objs.append(ck.make_ellipsoid(f"CauldronFoot_{fi}", (0.056, 0.056, 0.075), (math.cos(ang) * 0.19, math.sin(ang) * 0.19, 0.068), segs=10, rings=7, flatten_bottom=0.4, mat=m_iron))
    # 2 side iron lug ears with hanging rings
    for sx in (-1.0, 1.0):
        objs.append(ck.make_beveled_box(f"CauldronLug_{sx}", (0.055, 0.075, 0.068), (sx * 0.305, 0.0, 0.415), bevel_w=0.012, mat=m_iron_rim))
        objs.append(ck.make_torus(f"CauldronRing_{sx}", 0.065, 0.014, 14, 7, mat=m_iron_rim, location=(sx * 0.335, 0.0, 0.365), rotation=(0.0, math.pi * 0.42 * sx, 0.0)))

    # Gleaming heaped mound of overflowing gold coins!
    objs.append(ck.make_ellipsoid("GoldHeapBase", (0.235, 0.235, 0.115), (0.0, 0.0, 0.525), segs=16, rings=10, mat=m_brass))
    for gi in range(18):
        ring = 0 if gi < 10 else (1 if gi < 16 else 2)
        ang = (2.0 * math.pi * (gi % (10 if ring == 0 else (6 if ring == 1 else 2)))) / (10 if ring == 0 else (6 if ring == 1 else 2)) + ring * 0.5
        rad = 0.165 if ring == 0 else (0.095 if ring == 1 else 0.032)
        z_h = 0.555 if ring == 0 else (0.605 if ring == 1 else 0.635)
        objs.append(
            ck.make_lathe(
                f"HeapCoin_{gi}",
                [(0.044, -0.010), (0.044, 0.010)],
                segments=12,
                mat=m_brass,
                location=(math.cos(ang) * rad, math.sin(ang) * rad, z_h),
                rotation=(0.42 * math.cos(ang), 0.42 * math.sin(ang), ang),
            )
        )

    return _join_and_export("Proj_PotAnvil", objs, 0.68, 0.64, 0.68, "proj_pot_anvil.glb", dump_qa=dump_qa)


def build_heart_arrow(dump_qa: bool = True) -> dict:
    """proj_heart_arrow.glb: 0.28 x 0.24 x 1.05 (Gilded rose-gold heart-tipped feathered arrow facing -Z glTF / +Y Blender)."""
    ck.reset_scene()
    m_rosegold = ck.make_textured_mat("Arrow_RoseGold", "rose_gold", uv_scale=2.0, fallback_rgb=(218, 146, 134))
    m_brass = ck.make_textured_mat("Arrow_Brass", "brushed_brass", uv_scale=2.0, fallback_rgb=(228, 184, 72))
    m_crimson = ck.make_textured_mat("Arrow_Fletch", "velvet_crimson", uv_scale=2.2, fallback_rgb=(196, 32, 68))
    m_ivory = ck.make_textured_mat("Arrow_TipFeather", "snow_fur", uv_scale=2.2, fallback_rgb=(246, 242, 244))
    m_ruby = ck.make_flat_mat("Arrow_RubyHeart", "#F21E5A", metallic=0.15, roughness=0.14, emission_hex="#FF3878", emission_strength=1.4)

    # Oriented along +Y (which maps to glTF -Z forward!), centered at Z=0.12
    cz = 0.12
    objs = [
        # Tapered fluted rose-gold shaft
        ck.make_tube("ArrowShaft", [(0.0, -0.48, cz), (0.0, 0.34, cz)], [0.022, 0.018], segments=14, mat=m_rosegold),
        # Gilded nock cap at tail (-Y) and ferrule collar behind arrowhead (+Y)
        ck.make_lathe("ArrowNock", [(0.028, -0.52), (0.022, -0.46)], segments=12, mat=m_brass, location=(0.0, 0.0, cz), rotation=(-math.pi * 0.5, 0.0, 0.0)),
        ck.make_torus("ArrowFerrule", 0.032, 0.012, 14, 7, mat=m_brass, location=(0.0, 0.31, cz), rotation=(math.pi * 0.5, 0.0, 0.0)),
        # Large sculpted beveled 3D glowing ruby heart arrowhead pointing straight +Y (glTF -Z)!
        # make_heart_3d builds heart in XZ with tip pointing -Z; rotate X by +pi/2 so tip points +Y!
        ck.make_heart_3d("ArrowHeartBezel", 0.24, 0.25, 0.068, mat=m_rosegold, location=(0.0, 0.42, cz), rotation=(math.pi * 0.5, 0.0, 0.0)),
        ck.make_heart_3d("ArrowHeartRuby", 0.185, 0.195, 0.088, mat=m_ruby, location=(0.0, 0.43, cz), rotation=(math.pi * 0.5, 0.0, 0.0)),
    ]
    # 3 Radially arranged sculpted feathered fletching vanes at the tail (-Y)
    for fi, ang in enumerate((0.0, 2.094, 4.189)):
        fx = math.cos(ang) * 0.068
        fz = cz + math.sin(ang) * 0.068
        objs.append(
            ck.make_ellipsoid(
                f"FletchVane_{fi}",
                (0.088, 0.165, 0.016),
                (fx, -0.34, fz),
                rotation=(0.0, ang, -0.18 * math.cos(ang)),
                segs=10,
                rings=6,
                mat=m_crimson,
            )
        )
        objs.append(
            ck.make_ellipsoid(
                f"FletchTrim_{fi}",
                (0.036, 0.125, 0.014),
                (math.cos(ang) * 0.115, -0.37, cz + math.sin(ang) * 0.115),
                rotation=(0.0, ang, 0.0),
                segs=8,
                rings=5,
                mat=m_ivory,
            )
        )

    return _join_and_export("Proj_HeartArrow", objs, 0.28, 0.24, 1.05, "proj_heart_arrow.glb", dump_qa=dump_qa)


def build_all_projectiles(dump_qa: bool = True) -> list[dict]:
    return [
        build_present_bomb(dump_qa=dump_qa),
        build_easter_egg(dump_qa=dump_qa),
        build_gold_coin(dump_qa=dump_qa),
        build_pot_anvil(dump_qa=dump_qa),
        build_heart_arrow(dump_qa=dump_qa),
    ]


if __name__ == "__main__":
    build_all_projectiles()
