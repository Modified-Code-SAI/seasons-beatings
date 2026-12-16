#!/usr/bin/env python3
"""Shared Studio 3D Character & Prop Forge Kit for Season's Beatings (Blender 5.2.4 LTS).

Coordinate Convention (enforced everywhere):
  - Blender +X -> glTF +X  (Character RIGHT)
  - Blender -X -> glTF -X  (Character LEFT)
  - Blender +Y -> glTF -Z  (Character FORWARD)
  - Blender -Y -> glTF +Z  (Character BACK)
  - Blender +Z -> glTF +Y  (UP)
  - Pivot: bottom_center (Blender min_z = 0.0 -> glTF min_y = 0.0; X and Y centered around 0)
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Sequence

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

AAA_SCRIPTS_DIR = Path(r"C:\Users\austi\.gemini\config\skills\aaa-game\scripts")
if str(AAA_SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(AAA_SCRIPTS_DIR))

import blender_asset_kit as kit  # noqa: E402

PROJECT_ROOT = Path(__file__).resolve().parents[2]
TEX_DIR = PROJECT_ROOT / "assets" / "textures"
MODELS_DIR = PROJECT_ROOT / "assets" / "models"
TMP_DIR = PROJECT_ROOT / ".agents" / "tmp"


# ---------------------------------------------------------------------------
# Scene & Materials
# ---------------------------------------------------------------------------

def reset_scene():
    kit.reset_clean_scene()
    scene = bpy.context.scene
    scene.render.fps = 24
    scene.frame_start = 1
    scene.frame_end = 40
    return scene


def _set_material_preview_rgb(mat, rgb_0_255: tuple[int, int, int], tex_albedo_path: str | None = None):
    """Store metadata on the Blender material so our host-Python QA rasterizer renders crisp colors/textures."""
    mat["qa_rgb"] = [int(rgb_0_255[0]), int(rgb_0_255[1]), int(rgb_0_255[2])]
    if tex_albedo_path:
        mat["qa_tex"] = str(tex_albedo_path)


def make_textured_mat(
    name: str,
    tex_stem: str,
    uv_scale: float = 1.0,
    fallback_rgb: tuple[int, int, int] = (180, 180, 180),
    emission_hex: str | None = None,
    emission_strength: float = 0.0,
):
    existing = bpy.data.materials.get(name)
    if existing is not None:
        return existing
    prefix = str((TEX_DIR / tex_stem).resolve())
    mat = kit.make_textured_gltf_pbr_material(
        name=name,
        texture_prefix=prefix,
        uv_scale=uv_scale,
        emission_hex=emission_hex,
        emission_strength=emission_strength,
    )
    # Also set BSDF default base color for fallback inspection
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        lin = [((c / 255.0) ** 2.2) for c in fallback_rgb]
        bsdf.inputs["Base Color"].default_value = (lin[0], lin[1], lin[2], 1.0)
    alb_path = TEX_DIR / f"{tex_stem}_albedo.png"
    _set_material_preview_rgb(mat, fallback_rgb, str(alb_path) if alb_path.exists() else None)
    mat["qa_uv_scale"] = float(uv_scale)
    return mat


def make_flat_mat(
    name: str,
    hex_color: str,
    metallic: float = 0.0,
    roughness: float = 0.55,
    emission_hex: str | None = None,
    emission_strength: float = 0.0,
):
    existing = bpy.data.materials.get(name)
    if existing is not None:
        return existing
    mat = kit.make_pbr_material(
        name=name,
        base_hex=hex_color,
        metallic=metallic,
        roughness=roughness,
        emission_hex=emission_hex,
        emission_strength=emission_strength,
    )
    s = hex_color.strip().lstrip("#")
    rgb = (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))
    _set_material_preview_rgb(mat, rgb, None)
    return mat


# ---------------------------------------------------------------------------
# UV Projection Helpers
# ---------------------------------------------------------------------------

def apply_uv_projection(mesh: bpy.types.Mesh, mode: str = "box", scale: float = 1.0) -> None:
    """Assign clean, distortion-free UV coordinates directly via bmesh."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()

    if not bm.verts:
        bm.free()
        return

    coords = np.array([[v.co.x, v.co.y, v.co.z] for v in bm.verts], dtype=np.float32)
    cmin = coords.min(axis=0)
    cmax = coords.max(axis=0)
    center = 0.5 * (cmin + cmax)
    span = np.maximum(cmax - cmin, 1e-4)

    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            p = loop.vert.co
            if mode == "sphere":
                dx = (p.x - center[0]) / (0.5 * span[0])
                dy = (p.y - center[1]) / (0.5 * span[1])
                dz = (p.z - center[2]) / (0.5 * span[2])
                u = 0.5 + math.atan2(dy, dx) / (2.0 * math.pi)
                v = 0.5 + math.asin(max(-1.0, min(1.0, dz / max(math.sqrt(dx * dx + dy * dy + dz * dz), 1e-5)))) / math.pi
                loop[uv_layer].uv = (u * scale, v * scale)
            elif mode == "cyl":
                dx = p.x - center[0]
                dy = p.y - center[1]
                # Place UV seam cleanly on the back (-Y) rather than front (+Y) so camera-facing stripes are 100% seamless!
                u = 0.5 + math.atan2(dx, dy) / (2.0 * math.pi)
                v = (p.z - cmin[2]) / max(span[2], 1e-4)
                loop[uv_layer].uv = (u * scale, v * scale)
            elif mode == "cyl_x":
                dy = p.y - center[1]
                dz = p.z - center[2]
                u = 0.5 + math.atan2(dz, dy) / (2.0 * math.pi)
                v = (p.x - cmin[0]) / max(span[0], 1e-4)
                loop[uv_layer].uv = (u * scale, v * scale)
            else:
                # Triplanar box projection using world-meter scale
                if az >= ax and az >= ay:
                    u, v = p.x * scale, p.y * scale
                elif ax >= ay and ax >= az:
                    u, v = p.y * scale, p.z * scale
                else:
                    u, v = p.x * scale, p.z * scale
                loop[uv_layer].uv = (u, v)

    bm.to_mesh(mesh)
    bm.free()


def _finalize_mesh_obj(
    name: str,
    bm: bmesh.types.BMesh,
    mat=None,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    scale=(1.0, 1.0, 1.0),
    uv_mode: str = "box",
    uv_scale: float = 1.5,
    smooth: bool = True,
):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm.to_mesh(mesh)
    bm.free()

    # Apply local UV before transforming into world so cylindrical/spherical UVs stay axis-aligned!
    apply_uv_projection(mesh, mode=uv_mode, scale=uv_scale)

    # Bake location/rotation/scale directly into mesh vertices so every part has clean identity matrix!
    xform = Matrix.LocRotScale(Vector(location), Euler(rotation, "XYZ"), Vector(scale))
    mesh.transform(xform)
    mesh.update()

    for poly in mesh.polygons:
        poly.use_smooth = smooth

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


# ---------------------------------------------------------------------------
# Procedural Sculpting Primitives (Smooth, Volumetric, Zero-Slab!)
# ---------------------------------------------------------------------------

def make_sculpted_head(
    name: str,
    radii: tuple[float, float, float],
    location=(0.0, 0.0, 0.0),
    segs: int = 20,
    rings: int = 14,
    mat=None,
    jaw_taper: float = 0.16,
    brow_strength: float = 0.08,
    cheek_puff: float = 0.07,
):
    """Pixar-grade sculpted organic head with brow ridge, subtle eye sockets, warm cheeks & contoured jaw."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    rx, ry, rz = radii
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        # Subtle anatomical jaw taper below midline
        if z < 0.0:
            t = 1.0 + jaw_taper * z
            x *= max(0.55, t)
            y *= max(0.72, 1.0 + jaw_taper * 0.45 * z)
        # Forward face sculpting (+Y)
        if y > 0.15:
            # Gentle eye socket recesses around x=+-0.36, z=+0.15
            for sx in (-1.0, 1.0):
                d_eye = ((x - sx * 0.36) / 0.24) ** 2 + ((z - 0.14) / 0.18) ** 2
                y -= 0.10 * math.exp(-d_eye)
            # Expressive brow ridge above eyes
            d_brow = ((z - 0.34) / 0.15) ** 2 + (x / 0.65) ** 2
            y += brow_strength * math.exp(-d_brow)
            # Warm Pixar cheekbones
            for sx in (-1.0, 1.0):
                d_chk = ((x - sx * 0.46) / 0.28) ** 2 + ((z + 0.12) / 0.24) ** 2
                y += cheek_puff * math.exp(-d_chk)
                x += sx * cheek_puff * 0.45 * math.exp(-d_chk)
            # Defined chin / muzzle forward contour
            d_chin = (x / 0.35) ** 2 + ((z + 0.56) / 0.26) ** 2
            y += 0.09 * math.exp(-d_chin)
        v.co = Vector((x * rx, y * ry, z * rz))
    return _finalize_mesh_obj(name, bm, mat=mat, location=location, uv_mode="sphere", uv_scale=1.2)


def make_pixar_eye(
    name_prefix: str,
    center: tuple[float, float, float],
    scale: float,
    sx: float,
    sclera_mat,
    iris_mat,
    pupil_mat,
    catch_mat,
    lid_mat,
    aspect_z: float = 1.08,
) -> list:
    """Expressive Pixar eye assembly: sclera, curved iris, dark pupil, bright specular catchlight & sculpted upper eyelid."""
    cx, cy, cz = center
    s = scale
    out = []
    out.append(make_ellipsoid(f"{name_prefix}_Sclera", (s * 1.05, s * 0.78, s * aspect_z), (cx, cy, cz), segs=12, rings=8, mat=sclera_mat))
    out.append(make_ellipsoid(f"{name_prefix}_Iris", (s * 0.64, s * 0.48, s * 0.68 * aspect_z), (cx - sx * s * 0.06, cy + s * 0.48, cz), segs=10, rings=7, mat=iris_mat))
    out.append(make_ellipsoid(f"{name_prefix}_Pupil", (s * 0.36, s * 0.34, s * 0.38 * aspect_z), (cx - sx * s * 0.08, cy + s * 0.72, cz), segs=8, rings=6, mat=pupil_mat))
    # Bright Pixar upper-left catchlight reflection dot!
    out.append(make_ellipsoid(f"{name_prefix}_Catch", (s * 0.16, s * 0.16, s * 0.16), (cx - s * 0.22, cy + s * 0.90, cz + s * 0.28), segs=6, rings=4, mat=catch_mat))
    # Sculpted upper eyelid fold arching over the top of the eye
    lid_pts = [
        (cx - s * 1.02, cy + s * 0.25, cz + s * 0.18),
        (cx - s * 0.45, cy + s * 0.56, cz + s * 0.84 * aspect_z),
        (cx + s * 0.45, cy + s * 0.56, cz + s * 0.84 * aspect_z),
        (cx + s * 1.02, cy + s * 0.25, cz + s * 0.18),
    ]
    out.append(make_tube(f"{name_prefix}_Lid", lid_pts, [s * 0.16, s * 0.24, s * 0.24, s * 0.16], segments=7, mat=lid_mat))
    return out


def make_braid_strand(
    name_prefix: str,
    start: tuple[float, float, float],
    end: tuple[float, float, float],
    r_top: float,
    r_bot: float,
    links: int,
    mat,
    tie_mat=None,
) -> list:
    """Sculpted woven herringbone braid strand tapering into a pointed tuft with brass/leather cuff."""
    p0 = Vector(start)
    p1 = Vector(end)
    out = []
    for i in range(links):
        t = (i + 0.5) / links
        pos = p0.lerp(p1, t)
        rad = r_top * (1.0 - t) + r_bot * t
        for side in (-1.0, 1.0):
            ang_z = side * 0.52
            off_x = side * rad * 0.42
            off_z = (0.012 if (i % 2 == 0 and side > 0) else -0.012) * (rad / max(r_top, 1e-4))
            out.append(
                make_ellipsoid(
                    f"{name_prefix}_L{i}_{int(side)}",
                    (rad * 0.88, rad * 0.78, rad * 1.15),
                    (pos.x + off_x, pos.y + 0.008 * math.sin(i * 1.3), pos.z + off_z),
                    rotation=(0.15, side * 0.35, ang_z),
                    segs=8,
                    rings=6,
                    mat=mat,
                )
            )
    if tie_mat is not None:
        out.append(make_torus(f"{name_prefix}_Tie", r_bot * 1.12, r_bot * 0.34, 12, 6, mat=tie_mat, location=tuple(p1)))
    tassel_dir = (p1 - p0).normalized()
    tassel_pos = p1 + tassel_dir * (r_bot * 1.65)
    out.append(
        make_ellipsoid(
            f"{name_prefix}_Tuft",
            (r_bot * 1.15, r_bot * 1.05, r_bot * 2.15),
            tuple(tassel_pos),
            segs=9,
            rings=6,
            taper_z=0.55,
            mat=mat,
        )
    )
    return out


def make_ellipsoid(
    name: str,
    radii: tuple[float, float, float],
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    segs: int = 16,
    rings: int = 10,
    mat=None,
    taper_z: float = 0.0,
    belly_y: float = 0.0,
    flatten_bottom: float = 0.0,
    flatten_top: float = 0.0,
    uv_mode: str = "box",
    uv_scale: float = 1.8,
):
    """Sculpted organic ellipsoid with optional taper, belly bulge, and flat bottom/top sculpting."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    rx, ry, rz = radii
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        # Optional vertical taper (positive = wider at top, negative = wider at bottom)
        t = 1.0 + taper_z * z
        x *= max(0.25, t)
        y *= max(0.25, t)
        # Optional belly bulge forward (+Y) around lower-mid Z
        if belly_y != 0.0 and y > 0.0:
            bulge = math.exp(-((z + 0.15) ** 2) * 2.5)
            y += belly_y * bulge * y
        if flatten_bottom > 0.0 and z < -1.0 + flatten_bottom:
            z = -1.0 + flatten_bottom * 0.35 + (z + 1.0) * 0.25
        if flatten_top > 0.0 and z > 1.0 - flatten_top:
            z = 1.0 - flatten_top * 0.35 + (z - 1.0) * 0.25
        v.co = Vector((x * rx, y * ry, z * rz))

    return _finalize_mesh_obj(
        name, bm, mat=mat, location=location, rotation=rotation, uv_mode=uv_mode, uv_scale=uv_scale
    )


def make_lathe(
    name: str,
    profile_rz: Sequence[tuple[float, float]],
    segments: int = 18,
    cap_bottom: bool = True,
    cap_top: bool = True,
    mat=None,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    scale=(1.0, 1.0, 1.0),
    elliptical_xy: tuple[float, float] = (1.0, 1.0),
    uv_mode: str = "cyl",
    uv_scale: float = 1.0,
):
    """Revolved smooth lathe mesh from `(radius, z)` profile points."""
    bm = bmesh.new()
    rings = []
    ex, ey = elliptical_xy
    for r, z in profile_rz:
        if r <= 1e-5:
            v = bm.verts.new((0.0, 0.0, z))
            rings.append([v])
        else:
            ring = []
            for s in range(segments):
                ang = (2.0 * math.pi * s) / segments
                ring.append(bm.verts.new((math.cos(ang) * r * ex, math.sin(ang) * r * ey, z)))
            rings.append(ring)

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        if len(r0) == 1 and len(r1) > 1:
            c = r0[0]
            for s in range(segments):
                bm.faces.new((c, r1[(s + 1) % segments], r1[s]))
        elif len(r0) > 1 and len(r1) == 1:
            c = r1[0]
            for s in range(segments):
                bm.faces.new((r0[s], r0[(s + 1) % segments], c))
        elif len(r0) > 1 and len(r1) > 1:
            for s in range(segments):
                sn = (s + 1) % segments
                bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    if cap_bottom and len(rings[0]) > 1:
        c = bm.verts.new((0.0, 0.0, profile_rz[0][1]))
        r0 = rings[0]
        for s in range(segments):
            bm.faces.new((c, r0[(s + 1) % segments], r0[s]))
    if cap_top and len(rings[-1]) > 1:
        c = bm.verts.new((0.0, 0.0, profile_rz[-1][1]))
        rl = rings[-1]
        for s in range(segments):
            bm.faces.new((rl[s], rl[(s + 1) % segments], c))

    return _finalize_mesh_obj(
        name, bm, mat=mat, location=location, rotation=rotation, scale=scale, uv_mode=uv_mode, uv_scale=uv_scale
    )


def make_beveled_box(
    name: str,
    size: tuple[float, float, float],
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    bevel_w: float = 0.018,
    bevel_seg: int = 2,
    mat=None,
    uv_scale: float = 2.0,
):
    """Chamfered studio hard-surface box."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size
    for v in bm.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
    bw = min(bevel_w, min(sx, sy, sz) * 0.32)
    if bw > 1e-4:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bw,
            segments=bevel_seg,
            profile=0.65,
            affect="EDGES",
            clamp_overlap=True,
        )
    return _finalize_mesh_obj(name, bm, mat=mat, location=location, rotation=rotation, uv_mode="box", uv_scale=uv_scale)


def make_torus(
    name: str,
    major_r: float,
    minor_r: float,
    major_seg: int = 20,
    minor_seg: int = 10,
    mat=None,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    scale=(1.0, 1.0, 1.0),
    uv_scale: float = 2.5,
):
    bm = bmesh.new()
    rings = []
    for i in range(major_seg):
        theta = (2.0 * math.pi * i) / major_seg
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(minor_seg):
            phi = (2.0 * math.pi * j) / minor_seg
            r = major_r + minor_r * math.cos(phi)
            z = minor_r * math.sin(phi)
            ring.append(bm.verts.new((r * ct, r * st, z)))
        rings.append(ring)

    for i in range(major_seg):
        inext = (i + 1) % major_seg
        for j in range(minor_seg):
            jnext = (j + 1) % minor_seg
            bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))

    return _finalize_mesh_obj(
        name, bm, mat=mat, location=location, rotation=rotation, scale=scale, uv_mode="box", uv_scale=uv_scale
    )


def make_tube(
    name: str,
    points: Sequence[tuple[float, float, float]],
    radii: Sequence[float | tuple[float, float]],
    segments: int = 10,
    mat=None,
    cap_start: bool = True,
    cap_end: bool = True,
    uv_scale: float = 2.0,
):
    """Smooth swept organic/mechanical tube along a 3D point polyline with per-point radius (or elliptical rx,ry)."""
    pts = [Vector(p) for p in points]
    n = len(pts)
    assert n >= 2
    bm = bmesh.new()
    rings = []

    prev_normal = None
    for i in range(n):
        if i == 0:
            tangent = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            tangent = (pts[-1] - pts[-2]).normalized()
        else:
            tangent = (pts[i + 1] - pts[i - 1]).normalized()
        if tangent.length < 1e-6:
            tangent = Vector((0, 0, 1))

        if prev_normal is None:
            up = Vector((0, 1, 0)) if abs(tangent.y) < 0.85 else Vector((1, 0, 0))
            normal = tangent.cross(up).normalized()
        else:
            # Parallel transport frame to prevent twist pinching
            normal = (prev_normal - tangent * prev_normal.dot(tangent))
            if normal.length < 1e-6:
                up = Vector((0, 1, 0)) if abs(tangent.y) < 0.85 else Vector((1, 0, 0))
                normal = tangent.cross(up)
            normal.normalize()
        binormal = tangent.cross(normal).normalized()
        prev_normal = normal

        rad = radii[i] if i < len(radii) else radii[-1]
        rx, ry = (rad, rad) if isinstance(rad, (int, float)) else (rad[0], rad[1])
        ring = []
        for s in range(segments):
            ang = (2.0 * math.pi * s) / segments
            offset = normal * (math.cos(ang) * rx) + binormal * (math.sin(ang) * ry)
            ring.append(bm.verts.new(pts[i] + offset))
        rings.append(ring)

    for i in range(n - 1):
        for s in range(segments):
            sn = (s + 1) % segments
            bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))

    if cap_start:
        c = bm.verts.new(pts[0])
        for s in range(segments):
            bm.faces.new((c, rings[0][(s + 1) % segments], rings[0][s]))
    if cap_end:
        c = bm.verts.new(pts[-1])
        for s in range(segments):
            bm.faces.new((rings[-1][s], rings[-1][(s + 1) % segments], c))

    return _finalize_mesh_obj(name, bm, mat=mat, uv_mode="box", uv_scale=uv_scale)


def make_helix_coil(
    name: str,
    center_xy: tuple[float, float],
    z_start: float,
    z_end: float,
    coil_radius: float,
    wire_radius: float,
    turns: float = 4.0,
    steps: int = 36,
    mat=None,
):
    """3D helical brass spring coil (Hopper's spring-loaded ankle greaves!)."""
    pts = []
    rads = []
    cx, cy = center_xy
    for i in range(steps + 1):
        t = i / steps
        ang = t * turns * 2.0 * math.pi
        z = z_start + t * (z_end - z_start)
        pts.append((cx + math.cos(ang) * coil_radius, cy + math.sin(ang) * coil_radius, z))
        rads.append(wire_radius)
    return make_tube(name, pts, rads, segments=7, mat=mat, cap_start=True, cap_end=True, uv_scale=3.0)


def make_feather(
    name: str,
    length: float,
    width: float,
    thickness: float,
    curve_drop: float = 0.04,
    mat=None,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
):
    """Sculpted tapered 3D curved feather blade (length along +X, width along Z, thickness along Y)."""
    bm = bmesh.new()
    slices = 6
    rings = []
    for i in range(slices + 1):
        t = i / slices
        x = t * length
        # Smooth quill -> broad vane -> pointed tip profile
        w = width * math.sin(max(0.05, t) * math.pi * 0.92) * (0.45 + 0.65 * (1.0 - t * 0.4))
        if i == slices:
            w = width * 0.06
        th = thickness * (1.0 - 0.65 * t)
        z_curve = -curve_drop * (t * t)
        y_arch = 0.015 * math.sin(t * math.pi)
        # 6-vertex diamond/lens cross-section
        pts_ring = [
            (x, y_arch + th, z_curve),
            (x, y_arch + th * 0.45, z_curve + w * 0.55),
            (x, y_arch, z_curve + w),
            (x, y_arch - th * 0.6, z_curve + w * 0.4),
            (x, y_arch - th, z_curve - w * 0.15),
            (x, y_arch - th * 0.25, z_curve - w * 0.45),
        ]
        rings.append([bm.verts.new(p) for p in pts_ring])

    m = len(rings[0])
    for i in range(slices):
        for j in range(m):
            jn = (j + 1) % m
            bm.faces.new((rings[i][j], rings[i][jn], rings[i + 1][jn], rings[i + 1][j]))

    # Cap root and tip
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return _finalize_mesh_obj(name, bm, mat=mat, location=location, rotation=rotation, uv_mode="box", uv_scale=2.0)


def make_heart_3d(
    name: str,
    width: float,
    height: float,
    depth: float,
    mat=None,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
):
    """Beveled volumetric 3D heart shape facing +Y (width along X, height along Z, thickness along Y)."""
    bm = bmesh.new()
    segs = 20
    # Parametric heart contour in XZ plane
    contour = []
    for i in range(segs):
        t = (2.0 * math.pi * i) / segs
        hx = 16.0 * (math.sin(t) ** 3)
        hz = 13.0 * math.cos(t) - 5.0 * math.cos(2 * t) - 2.0 * math.cos(3 * t) - math.cos(4 * t)
        contour.append((hx / 16.0 * (width * 0.5), (hz + 2.5) / 16.0 * (height * 0.5)))

    ring_front = [bm.verts.new((x, depth * 0.35, z)) for x, z in contour]
    ring_mid_f = [bm.verts.new((x * 0.78, depth * 0.5, z * 0.78)) for x, z in contour]
    ring_back = [bm.verts.new((x, -depth * 0.35, z)) for x, z in contour]
    ring_mid_b = [bm.verts.new((x * 0.78, -depth * 0.5, z * 0.78)) for x, z in contour]

    for i in range(segs):
        inext = (i + 1) % segs
        bm.faces.new((ring_back[i], ring_back[inext], ring_front[inext], ring_front[i]))
        bm.faces.new((ring_front[i], ring_front[inext], ring_mid_f[inext], ring_mid_f[i]))
        bm.faces.new((ring_mid_b[i], ring_mid_b[inext], ring_back[inext], ring_back[i]))

    cf = bm.verts.new((0.0, depth * 0.52, 0.0))
    cb = bm.verts.new((0.0, -depth * 0.52, 0.0))
    for i in range(segs):
        inext = (i + 1) % segs
        bm.faces.new((ring_mid_f[i], ring_mid_f[inext], cf))
        bm.faces.new((cb, ring_mid_b[inext], ring_mid_b[i]))

    return _finalize_mesh_obj(name, bm, mat=mat, location=location, rotation=rotation, uv_mode="box", uv_scale=3.0)


def make_leaf(
    name: str,
    length: float,
    width: float,
    thickness: float = 0.012,
    mat=None,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
):
    """Sculpted 3D holly leaf / shamrock lobe extending along +Z."""
    bm = bmesh.new()
    pts = [
        (0.0, 0.0, 0.0),
        (width * 0.5, thickness * 0.3, length * 0.35),
        (width * 0.42, thickness * 0.2, length * 0.72),
        (0.0, -thickness * 0.2, length),
        (-width * 0.42, thickness * 0.2, length * 0.72),
        (-width * 0.5, thickness * 0.3, length * 0.35),
    ]
    top_v = [bm.verts.new((x, y + thickness * 0.5, z)) for x, y, z in pts]
    bot_v = [bm.verts.new((x, y - thickness * 0.5, z)) for x, y, z in pts]
    n = len(pts)
    for i in range(n):
        inext = (i + 1) % n
        bm.faces.new((bot_v[i], bot_v[inext], top_v[inext], top_v[i]))
    bm.faces.new(top_v)
    bm.faces.new(list(reversed(bot_v)))
    return _finalize_mesh_obj(name, bm, mat=mat, location=location, rotation=rotation, uv_mode="box", uv_scale=3.0)


def make_shamrock(
    name_prefix: str,
    radius: float,
    mat,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
) -> list:
    """4-leaf clover sculpted medallion (4 heart-like leaves + tiny stem)."""
    parts = []
    base_mat = Matrix.LocRotScale(Vector(location), Euler(rotation, "XYZ"), Vector((1, 1, 1)))
    for i in range(4):
        ang = i * (math.pi * 0.5) + math.pi * 0.25
        lx = math.cos(ang) * radius * 0.45
        lz = math.sin(ang) * radius * 0.45
        local_pos = base_mat @ Vector((lx, 0.0, lz))
        local_rot = (Euler(rotation, "XYZ").to_matrix() @ Euler((0.0, ang - math.pi * 0.5, 0.0), "XYZ").to_matrix()).to_euler("XYZ")
        leaf = make_ellipsoid(
            f"{name_prefix}_leaf_{i}",
            radii=(radius * 0.42, radius * 0.16, radius * 0.48),
            location=tuple(local_pos),
            rotation=tuple(local_rot),
            segs=10,
            rings=6,
            mat=mat,
        )
        parts.append(leaf)
    stem_pos = base_mat @ Vector((0.0, 0.0, -radius * 0.72))
    stem = make_ellipsoid(
        f"{name_prefix}_stem",
        radii=(radius * 0.12, radius * 0.12, radius * 0.42),
        location=tuple(stem_pos),
        rotation=rotation,
        segs=8,
        rings=5,
        mat=mat,
    )
    parts.append(stem)
    return parts


# ---------------------------------------------------------------------------
# Fit-to-Manifest Scaling + Armature Builder + Zero-Bleed Binding
# ---------------------------------------------------------------------------

def fit_character_and_bones_to_manifest(
    part_bone_pairs: list[tuple[bpy.types.Object, str]],
    bone_defs: list[tuple[str, tuple[float, float, float], tuple[float, float, float], str | None, tuple[float, float, float]]],
    target_w: float,
    target_h: float,
    target_d: float,
) -> list[tuple[str, tuple[float, float, float], tuple[float, float, float], str | None, tuple[float, float, float]]]:
    """Uniformly-friendly fit of all character parts AND skeleton joint coords to exact manifest dimensions & Z=0 ground."""
    mins = [float("inf"), float("inf"), float("inf")]
    maxs = [float("-inf"), float("-inf"), float("-inf")]

    objs = [o for o, _ in part_bone_pairs if o.type == "MESH"]
    for o in objs:
        for v in o.data.vertices:
            co = o.matrix_world @ v.co
            mins[0] = min(mins[0], co.x)
            mins[1] = min(mins[1], co.y)
            mins[2] = min(mins[2], co.z)
            maxs[0] = max(maxs[0], co.x)
            maxs[1] = max(maxs[1], co.y)
            maxs[2] = max(maxs[2], co.z)

    cur_w = max(maxs[0] - mins[0], 1e-5)
    cur_d = max(maxs[1] - mins[1], 1e-5)
    cur_h = max(maxs[2] - mins[2], 1e-5)

    sx = target_w / cur_w
    sy = target_d / cur_d
    sz = target_h / cur_h

    cx = 0.5 * (mins[0] + maxs[0])
    cy = 0.5 * (mins[1] + maxs[1])
    min_z = mins[2]

    for o in objs:
        for v in o.data.vertices:
            v.co.x = (v.co.x - cx) * sx
            v.co.y = (v.co.y - cy) * sy
            v.co.z = (v.co.z - min_z) * sz
        o.data.update()

    def _xform_pt(p):
        return ((p[0] - cx) * sx, (p[1] - cy) * sy, (p[2] - min_z) * sz)

    scaled_bones = []
    for bname, head, tail, parent, align_z in bone_defs:
        scaled_bones.append((bname, _xform_pt(head), _xform_pt(tail), parent, align_z))

    print(
        f"  [FIT] raw=({cur_w:.3f}, {cur_h:.3f}, {cur_d:.3f}) -> scale=({sx:.3f}, {sz:.3f}, {sy:.3f}) "
        f"-> target=({target_w:.3f}, {target_h:.3f}, {target_d:.3f}) Z/X={target_d/target_w:.2f}"
    )
    return scaled_bones


def build_armature(
    name: str,
    bone_defs: list[tuple[str, tuple[float, float, float], tuple[float, float, float], str | None, tuple[float, float, float]]],
):
    """Build a clean fighting armature with explicit deterministic local bone axes."""
    arm_data = bpy.data.armatures.new(name + "_Data")
    arm_obj = bpy.data.objects.new(name, arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    arm_obj.select_set(True)

    bpy.ops.object.mode_set(mode="EDIT")
    created = {}
    for bname, head, tail, parent_name, align_z in bone_defs:
        eb = arm_data.edit_bones.new(bname)
        eb.head = Vector(head)
        tvec = Vector(tail)
        if (tvec - eb.head).length < 1e-4:
            tvec = eb.head + Vector((0.0, 0.0, 0.08))
        eb.tail = tvec
        eb.use_connect = False
        eb.align_roll(Vector(align_z))
        if parent_name and parent_name in created:
            eb.parent = created[parent_name]
        created[bname] = eb

    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
    return arm_obj


# ---------------------------------------------------------------------------
# Full-Skeleton NLA Clip Baker (Zero Stuck-Limb Crossfades in Three.js!)
# ---------------------------------------------------------------------------

def bake_full_nla_clip(
    armature_obj,
    clip_name: str,
    frame_end: int,
    bone_keyframes: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float] | None]]],
):
    """Bake an expressive keyframe clip to an NLA strip, ensuring EVERY bone has clean baseline keys."""
    if armature_obj.animation_data is None:
        armature_obj.animation_data_create()

    action = bpy.data.actions.new(name=clip_name)
    action.use_fake_user = True
    armature_obj.animation_data.action = action

    # Reset all pose bones cleanly first
    for pb in armature_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)

    for pb in armature_obj.pose.bones:
        bname = pb.name
        if bname in bone_keyframes:
            for frame_idx, rot_xyz, loc_xyz in bone_keyframes[bname]:
                pb.rotation_euler = rot_xyz
                pb.keyframe_insert(data_path="rotation_euler", frame=frame_idx)
                if loc_xyz is not None:
                    pb.location = loc_xyz
                    pb.keyframe_insert(data_path="location", frame=frame_idx)
        else:
            # Keyframe neutral identity at start & end so Three.js crossfade never leaves limbs stuck
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.keyframe_insert(data_path="rotation_euler", frame=1)
            pb.keyframe_insert(data_path="rotation_euler", frame=frame_end)
            if bname in ("Root", "Hips"):
                pb.location = (0.0, 0.0, 0.0)
                pb.keyframe_insert(data_path="location", frame=1)
                pb.keyframe_insert(data_path="location", frame=frame_end)

    track = armature_obj.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(clip_name, 1, action)
    strip.name = clip_name
    strip.action_frame_start = 1
    strip.action_frame_end = frame_end
    armature_obj.animation_data.action = None

    # Restore rest pose
    for pb in armature_obj.pose.bones:
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)
    return action


def bake_standard_14_fighter_clips(
    armature_obj,
    fighter_style: str = "heavy",
    secondary_bones: dict[str, str] | None = None,
):
    """Bake 14 bold, expressive, readable Smash-style fighting animations onto `armature_obj`.

    Bone axis convention established by `build_armature`:
      - Spine/Chest/Head/Hips/Root (upward bones, align_z=(0,-1,0)):
          rot_x < 0 pitches FORWARD, rot_x > 0 leans BACK
          rot_y > 0 twists LEFT (-X), rot_y < 0 twists RIGHT (+X)
          rot_z tilts laterally
          Hips local +Y is world +Z (up), local +Z is world -Y (back), local +X is world +X (right)
      - Thigh/Shin/Foot/UpperArm/Forearm (downward bones, align_z=(0,1,0)):
          rot_x > 0 swings FORWARD/UP, rot_x < 0 swings BACKWARD
          rot_z > 0 abducts right limb outward / adducts left limb inward
    """
    sec = secondary_bones or {}

    def _add_sec(kf: dict, kind: str, frames_list):
        bname = sec.get(kind)
        if bname and armature_obj.pose.bones.get(bname):
            kf[bname] = frames_list

    # Character-tailored feel multipliers
    heavy = 1.0 if fighter_style == "heavy" else (0.85 if fighter_style == "trickster" else 0.92)
    is_archer = fighter_style == "archer"
    is_dual = fighter_style == "trickster"
    is_bunny = fighter_style == "agile"

    # 1. Idle (1..37, smooth loop — hero battle-ready silhouettes matching Plates 4 & 5!)
    if fighter_style == "heavy":
        # St. Nick holds his giant Candy-Cane Warhammer heroically across his front with the peppermint drum proud & clear (Plate 4!)
        idle_kf = {
            "Hips": [(1, (-0.03, -0.06, 0.0), (0, 0.0, 0)), (19, (-0.06, -0.02, 0.0), (0, -0.03, 0)), (37, (-0.03, -0.06, 0.0), (0, 0.0, 0))],
            "Spine": [(1, (-0.02, 0.05, 0.0), None), (19, (-0.06, 0.02, 0.0), None), (37, (-0.02, 0.05, 0.0), None)],
            "Chest": [(1, (0.03, 0.06, 0.0), None), (19, (0.08, 0.02, 0.0), None), (37, (0.03, 0.06, 0.0), None)],
            "Head": [(1, (0.02, -0.04, 0.02), None), (19, (-0.02, 0.02, -0.02), None), (37, (0.02, -0.04, 0.02), None)],
            "UpperArm.R": [(1, (0.24, 0.0, 0.12), None), (19, (0.30, 0.0, 0.16), None), (37, (0.24, 0.0, 0.12), None)],
            "Forearm.R": [(1, (0.26, 0.0, -0.18), None), (19, (0.34, 0.0, -0.20), None), (37, (0.26, 0.0, -0.18), None)],
            "Weapon.R": [(1, (-0.68, 0.0, 0.42), None), (19, (-0.76, 0.0, 0.36), None), (37, (-0.68, 0.0, 0.42), None)],
            "UpperArm.L": [(1, (0.36, 0.0, -0.16), None), (19, (0.44, 0.0, -0.20), None), (37, (0.36, 0.0, -0.16), None)],
            "Forearm.L": [(1, (0.58, 0.0, 0.28), None), (19, (0.66, 0.0, 0.30), None), (37, (0.58, 0.0, 0.28), None)],
            "Thigh.L": [(1, (0.14, 0.0, -0.10), None), (19, (0.22, 0.0, -0.12), None), (37, (0.14, 0.0, -0.10), None)],
            "Shin.L": [(1, (-0.20, 0.0, 0.0), None), (19, (-0.32, 0.0, 0.0), None), (37, (-0.20, 0.0, 0.0), None)],
            "Thigh.R": [(1, (-0.06, 0.0, 0.10), None), (19, (0.04, 0.0, 0.12), None), (37, (-0.06, 0.0, 0.10), None)],
            "Shin.R": [(1, (-0.14, 0.0, 0.0), None), (19, (-0.26, 0.0, 0.0), None), (37, (-0.14, 0.0, 0.0), None)],
        }
    else:
        idle_kf = {
            "Hips": [(1, (-0.04, 0.0, 0.0), (0, 0.0, 0)), (19, (-0.08, 0.0, 0.0), (0, -0.035, 0)), (37, (-0.04, 0.0, 0.0), (0, 0.0, 0))],
            "Spine": [(1, (-0.04, 0.05, 0.0), None), (19, (-0.09, -0.03, 0.0), None), (37, (-0.04, 0.05, 0.0), None)],
            "Chest": [(1, (0.04, -0.06, 0.0), None), (19, (0.10, 0.04, 0.0), None), (37, (0.04, -0.06, 0.0), None)],
            "Head": [(1, (0.04, 0.04, 0.02), None), (19, (-0.02, -0.04, -0.02), None), (37, (0.04, 0.04, 0.02), None)],
            "UpperArm.R": [(1, (0.28, 0.0, 0.14), None), (19, (0.38, 0.0, 0.18), None), (37, (0.28, 0.0, 0.14), None)],
            "Forearm.R": [(1, (0.52, 0.0, -0.10), None), (19, (0.62, 0.0, -0.12), None), (37, (0.52, 0.0, -0.10), None)],
            "Weapon.R": [(1, (0.08, 0.0, 0.05), None), (19, (-0.06, 0.0, -0.04), None), (37, (0.08, 0.0, 0.05), None)],
            "UpperArm.L": [(1, (0.34 if is_archer else 0.24, 0.0, -0.16), None), (19, (0.44 if is_archer else 0.18, 0.0, -0.20), None), (37, (0.34 if is_archer else 0.24, 0.0, -0.16), None)],
            "Forearm.L": [(1, (0.42, 0.0, 0.10), None), (19, (0.52, 0.0, 0.12), None), (37, (0.42, 0.0, 0.10), None)],
            "Thigh.L": [(1, (0.12, 0.0, -0.08), None), (19, (0.22, 0.0, -0.10), None), (37, (0.12, 0.0, -0.08), None)],
            "Shin.L": [(1, (-0.18, 0.0, 0.0), None), (19, (-0.34, 0.0, 0.0), None), (37, (-0.18, 0.0, 0.0), None)],
            "Thigh.R": [(1, (-0.06, 0.0, 0.08), None), (19, (0.05, 0.0, 0.10), None), (37, (-0.06, 0.0, 0.08), None)],
            "Shin.R": [(1, (-0.14, 0.0, 0.0), None), (19, (-0.28, 0.0, 0.0), None), (37, (-0.14, 0.0, 0.0), None)],
        }
    _add_sec(idle_kf, "ear_l", [(1, (0.06, 0, -0.05), None), (19, (-0.10, 0, -0.10), None), (37, (0.06, 0, -0.05), None)])
    _add_sec(idle_kf, "ear_r", [(1, (-0.04, 0, 0.06), None), (19, (0.10, 0, 0.10), None), (37, (-0.04, 0, 0.06), None)])
    _add_sec(idle_kf, "wing_l", [(1, (0.0, 0.0, -0.08), None), (19, (0.0, 0.0, 0.12), None), (37, (0.0, 0.0, -0.08), None)])
    _add_sec(idle_kf, "wing_r", [(1, (0.0, 0.0, 0.08), None), (19, (0.0, 0.0, -0.12), None), (37, (0.0, 0.0, 0.08), None)])
    _add_sec(idle_kf, "sack", [(1, (0.0, 0, 0), None), (19, (-0.06, 0, 0.03), None), (37, (0.0, 0, 0), None)])
    _add_sec(idle_kf, "flail", [(1, (-1.08, 0, -0.14), None), (19, (-1.16, 0, -0.18), None), (37, (-1.08, 0, -0.14), None)])
    _add_sec(idle_kf, "tail", [(1, (0.08, 0, 0), None), (19, (-0.14, 0, 0), None), (37, (0.08, 0, 0), None)])
    bake_full_nla_clip(armature_obj, "Idle", 37, idle_kf)

    # 2. Walk (1..25, smooth loop)
    walk_kf = {
        "Hips": [
            (1, (-0.08, 0.08, 0.0), (0, 0.0, 0)),
            (7, (-0.06, 0.0, 0.03), (0, 0.04, 0)),
            (13, (-0.08, -0.08, 0.0), (0, 0.0, 0)),
            (19, (-0.06, 0.0, -0.03), (0, 0.04, 0)),
            (25, (-0.08, 0.08, 0.0), (0, 0.0, 0)),
        ],
        "Chest": [(1, (-0.08, -0.10, 0.0), None), (13, (-0.08, 0.10, 0.0), None), (25, (-0.08, -0.10, 0.0), None)],
        "Head": [(1, (0.06, 0.04, 0.0), None), (13, (0.06, -0.04, 0.0), None), (25, (0.06, 0.04, 0.0), None)],
        "Thigh.L": [(1, (0.55, 0, 0), None), (7, (0.08, 0, 0), None), (13, (-0.48, 0, 0), None), (19, (0.18, 0, 0), None), (25, (0.55, 0, 0), None)],
        "Shin.L": [(1, (-0.18, 0, 0), None), (7, (-0.12, 0, 0), None), (13, (-0.42, 0, 0), None), (19, (-0.75, 0, 0), None), (25, (-0.18, 0, 0), None)],
        "Thigh.R": [(1, (-0.48, 0, 0), None), (7, (0.18, 0, 0), None), (13, (0.55, 0, 0), None), (19, (0.08, 0, 0), None), (25, (-0.48, 0, 0), None)],
        "Shin.R": [(1, (-0.42, 0, 0), None), (7, (-0.75, 0, 0), None), (13, (-0.18, 0, 0), None), (19, (-0.12, 0, 0), None), (25, (-0.42, 0, 0), None)],
        "UpperArm.L": [(1, (-0.36, 0, -0.12), None), (13, (0.48, 0, -0.14), None), (25, (-0.36, 0, -0.12), None)],
        "Forearm.L": [(1, (0.30, 0, 0), None), (13, (0.55, 0, 0), None), (25, (0.30, 0, 0), None)],
        "UpperArm.R": [(1, (0.48, 0, 0.14), None), (13, (-0.28, 0, 0.12), None), (25, (0.48, 0, 0.14), None)],
        "Forearm.R": [(1, (0.55, 0, 0), None), (13, (0.32, 0, 0), None), (25, (0.55, 0, 0), None)],
    }
    _add_sec(walk_kf, "ear_l", [(1, (-0.18, 0, -0.06), None), (13, (-0.06, 0, -0.04), None), (25, (-0.18, 0, -0.06), None)])
    _add_sec(walk_kf, "ear_r", [(1, (-0.06, 0, 0.04), None), (13, (-0.18, 0, 0.06), None), (25, (-0.06, 0, 0.04), None)])
    _add_sec(walk_kf, "wing_l", [(1, (0.0, 0, -0.12), None), (13, (0.0, 0, 0.08), None), (25, (0.0, 0, -0.12), None)])
    _add_sec(walk_kf, "wing_r", [(1, (0.0, 0, 0.12), None), (13, (0.0, 0, -0.08), None), (25, (0.0, 0, 0.12), None)])
    _add_sec(walk_kf, "flail", [(1, (-0.22, 0, 0.10), None), (13, (0.28, 0, -0.08), None), (25, (-0.22, 0, 0.10), None)])
    bake_full_nla_clip(armature_obj, "Walk", 25, walk_kf)

    # 3. Run (1..17, bold expressive sprint — frame 5 sampled for QA Panel 4!)
    run_kf = {
        "Hips": [
            (1, (-0.24, 0.16, 0.0), (0, -0.04, 0)),
            (5, (-0.28, 0.22, -0.04), (0, 0.07, 0)),
            (9, (-0.24, -0.16, 0.0), (0, -0.04, 0)),
            (13, (-0.28, -0.22, 0.04), (0, 0.07, 0)),
            (17, (-0.24, 0.16, 0.0), (0, -0.04, 0)),
        ],
        "Spine": [(1, (-0.18, -0.10, 0), None), (5, (-0.22, -0.16, 0), None), (9, (-0.18, 0.10, 0), None), (13, (-0.22, 0.16, 0), None), (17, (-0.18, -0.10, 0), None)],
        "Chest": [(1, (-0.16, -0.16, 0), None), (5, (-0.20, -0.22, 0), None), (9, (-0.16, 0.16, 0), None), (13, (-0.20, 0.22, 0), None), (17, (-0.16, -0.16, 0), None)],
        "Head": [(1, (0.36, 0.06, 0), None), (9, (0.36, -0.06, 0), None), (17, (0.36, 0.06, 0), None)],
        "Thigh.L": [(1, (0.85, 0, -0.06), None), (5, (1.02, 0, -0.06), None), (9, (-0.78, 0, -0.05), None), (13, (-0.20, 0, -0.05), None), (17, (0.85, 0, -0.06), None)],
        "Shin.L": [(1, (-0.42, 0, 0), None), (5, (-0.55, 0, 0), None), (9, (-0.88, 0, 0), None), (13, (-1.18, 0, 0), None), (17, (-0.42, 0, 0), None)],
        "Thigh.R": [(1, (-0.78, 0, 0.06), None), (5, (-0.85, 0, 0.06), None), (9, (0.85, 0, 0.05), None), (13, (1.02, 0, 0.05), None), (17, (-0.78, 0, 0.06), None)],
        "Shin.R": [(1, (-0.88, 0, 0), None), (5, (-1.15, 0, 0), None), (9, (-0.42, 0, 0), None), (13, (-0.55, 0, 0), None), (17, (-0.88, 0, 0), None)],
        "UpperArm.L": [(1, (-0.72, 0, -0.18), None), (5, (-0.88, 0, -0.22), None), (9, (0.82, 0, -0.18), None), (13, (0.94, 0, -0.16), None), (17, (-0.72, 0, -0.18), None)],
        "Forearm.L": [(1, (0.72, 0, 0.12), None), (5, (0.85, 0, 0.14), None), (9, (0.95, 0, 0.12), None), (17, (0.72, 0, 0.12), None)],
        "UpperArm.R": [(1, (0.76, 0, 0.22), None), (5, (0.92, 0, 0.26), None), (9, (-0.64, 0, 0.20), None), (13, (-0.78, 0, 0.22), None), (17, (0.76, 0, 0.22), None)],
        "Forearm.R": [(1, (0.82, 0, -0.14), None), (5, (0.95, 0, -0.16), None), (9, (0.62, 0, -0.12), None), (17, (0.82, 0, -0.14), None)],
        "Weapon.R": [(1, (-0.25, 0, 0.12), None), (5, (-0.38, 0, 0.18), None), (9, (0.18, 0, 0.06), None), (17, (-0.25, 0, 0.12), None)],
    }
    _add_sec(run_kf, "ear_l", [(1, (-0.55, 0, -0.12), None), (5, (-0.72, 0, -0.16), None), (13, (-0.48, 0, -0.10), None), (17, (-0.55, 0, -0.12), None)])
    _add_sec(run_kf, "ear_r", [(1, (-0.50, 0, 0.12), None), (5, (-0.68, 0, 0.16), None), (13, (-0.46, 0, 0.10), None), (17, (-0.50, 0, 0.12), None)])
    _add_sec(run_kf, "wing_l", [(1, (0.0, 0.22, -0.22), None), (5, (0.0, 0.35, -0.30), None), (13, (0.0, 0.15, -0.12), None), (17, (0.0, 0.22, -0.22), None)])
    _add_sec(run_kf, "wing_r", [(1, (0.0, -0.22, 0.22), None), (5, (0.0, -0.35, 0.30), None), (13, (0.0, -0.15, 0.12), None), (17, (0.0, -0.22, 0.22), None)])
    _add_sec(run_kf, "sack", [(1, (-0.15, 0, 0.06), None), (5, (-0.24, 0, -0.06), None), (13, (-0.12, 0, 0.06), None), (17, (-0.15, 0, 0.06), None)])
    _add_sec(run_kf, "flail", [(1, (-0.48, 0, 0.18), None), (5, (-0.65, 0, 0.24), None), (13, (0.35, 0, -0.12), None), (17, (-0.48, 0, 0.18), None)])
    bake_full_nla_clip(armature_obj, "Run", 17, run_kf)

    # 4. Jump (1..17)
    jump_kf = {
        "Hips": [(1, (-0.18, 0, 0), (0, -0.14, 0)), (5, (0.10, 0, 0), (0, 0.18, 0)), (12, (-0.08, 0, 0), (0, 0.24, 0)), (17, (-0.06, 0, 0), (0, 0.14, 0))],
        "Chest": [(1, (-0.20, 0, 0), None), (6, (0.18, 0, 0), None), (14, (0.06, 0, 0), None), (17, (0.02, 0, 0), None)],
        "Head": [(1, (0.18, 0, 0), None), (7, (-0.18, 0, 0), None), (17, (-0.06, 0, 0), None)],
        "Thigh.L": [(1, (0.65, 0, -0.10), None), (6, (1.15, 0, -0.14), None), (14, (0.95, 0, -0.12), None), (17, (0.80, 0, -0.10), None)],
        "Shin.L": [(1, (-1.10, 0, 0), None), (6, (-1.35, 0, 0), None), (14, (-1.10, 0, 0), None), (17, (-0.95, 0, 0), None)],
        "Thigh.R": [(1, (0.65, 0, 0.10), None), (6, (0.35, 0, 0.14), None), (14, (0.45, 0, 0.12), None), (17, (0.40, 0, 0.10), None)],
        "Shin.R": [(1, (-1.10, 0, 0), None), (6, (-0.70, 0, 0), None), (14, (-0.85, 0, 0), None), (17, (-0.75, 0, 0), None)],
        "UpperArm.L": [(1, (-0.35, 0, -0.20), None), (7, (1.55, 0, -0.45), None), (17, (1.20, 0, -0.35), None)],
        "Forearm.L": [(1, (0.65, 0, 0), None), (7, (0.45, 0, 0), None), (17, (0.55, 0, 0), None)],
        "UpperArm.R": [(1, (-0.25, 0, 0.20), None), (7, (1.70, 0, 0.42), None), (17, (1.30, 0, 0.35), None)],
        "Forearm.R": [(1, (0.65, 0, 0), None), (7, (0.35, 0, 0), None), (17, (0.50, 0, 0), None)],
    }
    _add_sec(jump_kf, "wing_l", [(1, (0, 0, 0.35), None), (7, (0, 0, -0.65), None), (17, (0, 0, -0.25), None)])
    _add_sec(jump_kf, "wing_r", [(1, (0, 0, -0.35), None), (7, (0, 0, 0.65), None), (17, (0, 0, 0.25), None)])
    _add_sec(jump_kf, "ear_l", [(1, (0.20, 0, -0.10), None), (7, (-0.45, 0, -0.18), None), (17, (-0.20, 0, -0.10), None)])
    _add_sec(jump_kf, "ear_r", [(1, (0.20, 0, 0.10), None), (7, (-0.45, 0, 0.18), None), (17, (-0.20, 0, 0.10), None)])
    bake_full_nla_clip(armature_obj, "Jump", 17, jump_kf)

    # 5. Fall (1..25, smooth loop)
    fall_kf = {
        "Hips": [(1, (0.14, 0, 0), (0, 0.08, 0)), (13, (0.20, 0, 0), (0, 0.12, 0)), (25, (0.14, 0, 0), (0, 0.08, 0))],
        "Chest": [(1, (0.12, 0, 0), None), (13, (0.18, 0, 0), None), (25, (0.12, 0, 0), None)],
        "Head": [(1, (-0.22, 0, 0), None), (13, (-0.28, 0, 0), None), (25, (-0.22, 0, 0), None)],
        "Thigh.L": [(1, (0.42, 0, -0.22), None), (13, (0.62, 0, -0.26), None), (25, (0.42, 0, -0.22), None)],
        "Shin.L": [(1, (-0.65, 0, 0), None), (13, (-0.85, 0, 0), None), (25, (-0.65, 0, 0), None)],
        "Thigh.R": [(1, (0.18, 0, 0.22), None), (13, (0.38, 0, 0.26), None), (25, (0.18, 0, 0.22), None)],
        "Shin.R": [(1, (-0.45, 0, 0), None), (13, (-0.68, 0, 0), None), (25, (-0.45, 0, 0), None)],
        "UpperArm.L": [(1, (0.95, 0, -0.78), None), (13, (1.18, 0, -0.92), None), (25, (0.95, 0, -0.78), None)],
        "Forearm.L": [(1, (0.40, 0, 0), None), (13, (0.55, 0, 0), None), (25, (0.40, 0, 0), None)],
        "UpperArm.R": [(1, (0.95, 0, 0.78), None), (13, (1.18, 0, 0.92), None), (25, (0.95, 0, 0.78), None)],
        "Forearm.R": [(1, (0.40, 0, 0), None), (13, (0.55, 0, 0), None), (25, (0.40, 0, 0), None)],
    }
    _add_sec(fall_kf, "wing_l", [(1, (0, 0, 0.35), None), (13, (0, 0, -0.45), None), (25, (0, 0, 0.35), None)])
    _add_sec(fall_kf, "wing_r", [(1, (0, 0, -0.35), None), (13, (0, 0, 0.45), None), (25, (0, 0, -0.35), None)])
    _add_sec(fall_kf, "ear_l", [(1, (0.35, 0, -0.25), None), (13, (0.52, 0, -0.32), None), (25, (0.35, 0, -0.25), None)])
    _add_sec(fall_kf, "ear_r", [(1, (0.35, 0, 0.25), None), (13, (0.52, 0, 0.32), None), (25, (0.35, 0, 0.25), None)])
    bake_full_nla_clip(armature_obj, "Fall", 25, fall_kf)

    # 6. DoubleJump (1..19, tucked mid-air somersault!)
    djump_kf = {
        "Hips": [
            (1, (0.0, 0, 0), (0, 0.12, 0)),
            (5, (-1.57, 0, 0), (0, 0.22, 0)),
            (10, (-3.14, 0, 0), (0, 0.28, 0)),
            (15, (-4.71, 0, 0), (0, 0.22, 0)),
            (19, (-6.28, 0, 0), (0, 0.12, 0)),
        ],
        "Chest": [(1, (-0.15, 0, 0), None), (10, (-0.45, 0, 0), None), (19, (0.05, 0, 0), None)],
        "Thigh.L": [(1, (0.60, 0, 0), None), (10, (1.45, 0, -0.10), None), (19, (0.45, 0, 0), None)],
        "Shin.L": [(1, (-0.80, 0, 0), None), (10, (-1.75, 0, 0), None), (19, (-0.65, 0, 0), None)],
        "Thigh.R": [(1, (0.60, 0, 0), None), (10, (1.45, 0, 0.10), None), (19, (0.45, 0, 0), None)],
        "Shin.R": [(1, (-0.80, 0, 0), None), (10, (-1.75, 0, 0), None), (19, (-0.65, 0, 0), None)],
        "UpperArm.L": [(1, (0.60, 0, -0.25), None), (10, (1.10, 0, 0.15), None), (19, (0.95, 0, -0.45), None)],
        "UpperArm.R": [(1, (0.60, 0, 0.25), None), (10, (1.10, 0, -0.15), None), (19, (0.95, 0, 0.45), None)],
    }
    _add_sec(djump_kf, "wing_l", [(1, (0, 0, 0.45), None), (10, (0, 0, -0.80), None), (19, (0, 0, 0.25), None)])
    _add_sec(djump_kf, "wing_r", [(1, (0, 0, -0.45), None), (10, (0, 0, 0.80), None), (19, (0, 0, -0.25), None)])
    bake_full_nla_clip(armature_obj, "DoubleJump", 19, djump_kf)

    # 7. Crouch (1..17, low squat loop)
    crouch_kf = {
        "Hips": [(1, (-0.22, 0, 0), (0, -0.24, 0)), (9, (-0.26, 0, 0), (0, -0.27, 0)), (17, (-0.22, 0, 0), (0, -0.24, 0))],
        "Spine": [(1, (-0.18, 0, 0), None), (9, (-0.22, 0, 0), None), (17, (-0.18, 0, 0), None)],
        "Chest": [(1, (-0.12, 0, 0), None), (9, (-0.16, 0, 0), None), (17, (-0.12, 0, 0), None)],
        "Head": [(1, (0.42, 0, 0), None), (9, (0.46, 0, 0), None), (17, (0.42, 0, 0), None)],
        "Thigh.L": [(1, (0.92, 0, -0.25), None), (9, (1.00, 0, -0.28), None), (17, (0.92, 0, -0.25), None)],
        "Shin.L": [(1, (-1.45, 0, 0), None), (9, (-1.55, 0, 0), None), (17, (-1.45, 0, 0), None)],
        "Thigh.R": [(1, (0.92, 0, 0.25), None), (9, (1.00, 0, 0.28), None), (17, (0.92, 0, 0.25), None)],
        "Shin.R": [(1, (-1.45, 0, 0), None), (9, (-1.55, 0, 0), None), (17, (-1.45, 0, 0), None)],
        "UpperArm.L": [(1, (0.45, 0, -0.35), None), (9, (0.52, 0, -0.38), None), (17, (0.45, 0, -0.35), None)],
        "Forearm.L": [(1, (0.85, 0, 0.20), None), (17, (0.85, 0, 0.20), None)],
        "UpperArm.R": [(1, (0.45, 0, 0.35), None), (9, (0.52, 0, 0.38), None), (17, (0.45, 0, 0.35), None)],
        "Forearm.R": [(1, (0.85, 0, -0.20), None), (17, (0.85, 0, -0.20), None)],
    }
    bake_full_nla_clip(armature_obj, "Crouch", 17, crouch_kf)

    # 8. Shield (1..25, tight defensive guard)
    shield_kf = {
        "Hips": [(1, (-0.10, -0.22, 0), (0, -0.10, 0)), (13, (-0.14, -0.22, 0), (0, -0.13, 0)), (25, (-0.10, -0.22, 0), (0, -0.10, 0))],
        "Chest": [(1, (-0.14, 0.14, 0), None), (13, (-0.18, 0.14, 0), None), (25, (-0.14, 0.14, 0), None)],
        "Head": [(1, (-0.18, 0.08, 0), None), (25, (-0.18, 0.08, 0), None)],
        "UpperArm.L": [(1, (1.05, 0, 0.45), None), (13, (1.12, 0, 0.48), None), (25, (1.05, 0, 0.45), None)],
        "Forearm.L": [(1, (1.15, 0, 0.35), None), (25, (1.15, 0, 0.35), None)],
        "UpperArm.R": [(1, (1.05, 0, -0.45), None), (13, (1.12, 0, -0.48), None), (25, (1.05, 0, -0.45), None)],
        "Forearm.R": [(1, (1.15, 0, -0.35), None), (25, (1.15, 0, -0.35), None)],
        "Weapon.R": [(1, (0.45, 0, -0.55), None), (25, (0.45, 0, -0.55), None)],
        "Thigh.L": [(1, (0.45, 0, -0.18), None), (25, (0.45, 0, -0.18), None)],
        "Shin.L": [(1, (-0.75, 0, 0), None), (25, (-0.75, 0, 0), None)],
        "Thigh.R": [(1, (0.30, 0, 0.18), None), (25, (0.30, 0, 0.18), None)],
        "Shin.R": [(1, (-0.58, 0, 0), None), (25, (-0.58, 0, 0), None)],
    }
    _add_sec(shield_kf, "wing_l", [(1, (0, -0.55, 0.25), None), (25, (0, -0.55, 0.25), None)])
    _add_sec(shield_kf, "wing_r", [(1, (0, 0.55, -0.25), None), (25, (0, 0.55, -0.25), None)])
    bake_full_nla_clip(armature_obj, "Shield", 25, shield_kf)

    # 9. Attack_Jab (1..15, snappy punch / quick weapon jab)
    jab_kf = {
        "Hips": [(1, (-0.06, -0.15, 0), (0, 0, 0)), (4, (-0.08, -0.38, 0), (0, -0.04, 0.04)), (8, (-0.14, 0.42, 0), (0, -0.02, -0.06)), (15, (-0.06, -0.15, 0), (0, 0, 0))],
        "Chest": [(1, (-0.04, -0.12, 0), None), (4, (-0.04, -0.45, 0), None), (8, (-0.18, 0.58, 0), None), (15, (-0.04, -0.12, 0), None)],
        "Head": [(1, (0.04, 0.12, 0), None), (4, (0.04, 0.35, 0), None), (8, (0.14, -0.45, 0), None), (15, (0.04, 0.12, 0), None)],
        "UpperArm.R": [(1, (0.25, 0, 0.15), None), (4, (-0.55, 0, 0.32), None), (8, (1.52, 0, -0.10), None), (15, (0.25, 0, 0.15), None)],
        "Forearm.R": [(1, (0.55, 0, 0), None), (4, (1.25, 0, 0), None), (8, (0.12, 0, 0), None), (15, (0.55, 0, 0), None)],
        "Weapon.R": [(1, (0.05, 0, 0), None), (4, (-0.30, 0, 0), None), (8, (0.65, 0, 0), None), (15, (0.05, 0, 0), None)],
        "UpperArm.L": [(1, (0.35, 0, -0.18), None), (4, (0.85, 0, -0.25), None), (8, (-0.55, 0, -0.32), None), (15, (0.35, 0, -0.18), None)],
        "Forearm.L": [(1, (0.55, 0, 0), None), (8, (0.88, 0, 0), None), (15, (0.55, 0, 0), None)],
        "Thigh.L": [(1, (0.20, 0, 0), None), (8, (0.58, 0, -0.10), None), (15, (0.20, 0, 0), None)],
        "Shin.L": [(1, (-0.28, 0, 0), None), (8, (-0.55, 0, 0), None), (15, (-0.28, 0, 0), None)],
        "Thigh.R": [(1, (-0.12, 0, 0), None), (8, (-0.42, 0, 0.10), None), (15, (-0.12, 0, 0), None)],
    }
    bake_full_nla_clip(armature_obj, "Attack_Jab", 15, jab_kf)

    # 10. Attack_Heavy (1..25, HUGE Smash heavy cleave/slam — frame 14 sampled for QA Panel 5!)
    if is_bunny:
        # Hopper: explosive flying spring-kick + windmill smash!
        heavy_kf = {
            "Hips": [(1, (-0.08, 0, 0), (0, 0, 0)), (7, (-0.28, -0.45, 0), (0, -0.18, 0.05)), (14, (0.32, 0.42, -0.15), (0, 0.22, -0.10)), (19, (0.14, 0.20, 0), (0, 0.08, -0.04)), (25, (-0.08, 0, 0), (0, 0, 0))],
            "Chest": [(1, (-0.05, 0, 0), None), (7, (-0.24, -0.42, 0), None), (14, (0.28, 0.48, 0.12), None), (25, (-0.05, 0, 0), None)],
            "Head": [(1, (0.04, 0, 0), None), (7, (0.18, 0.35, 0), None), (14, (-0.18, -0.35, 0), None), (25, (0.04, 0, 0), None)],
            "Thigh.R": [(1, (0.10, 0, 0.08), None), (7, (0.95, 0, 0.12), None), (14, (1.48, 0, 0.18), None), (19, (0.95, 0, 0.12), None), (25, (0.10, 0, 0.08), None)],
            "Shin.R": [(1, (-0.20, 0, 0), None), (7, (-1.55, 0, 0), None), (14, (-0.08, 0, 0), None), (19, (-0.55, 0, 0), None), (25, (-0.20, 0, 0), None)],
            "Thigh.L": [(1, (0.10, 0, -0.08), None), (7, (0.85, 0, -0.12), None), (14, (-0.52, 0, -0.18), None), (25, (0.10, 0, -0.08), None)],
            "Shin.L": [(1, (-0.20, 0, 0), None), (7, (-1.30, 0, 0), None), (14, (-0.95, 0, 0), None), (25, (-0.20, 0, 0), None)],
            "UpperArm.R": [(1, (0.25, 0, 0.15), None), (7, (-0.65, 0, 0.35), None), (14, (1.65, 0, 0.42), None), (25, (0.25, 0, 0.15), None)],
            "Forearm.R": [(1, (0.50, 0, 0), None), (7, (1.10, 0, 0), None), (14, (0.25, 0, 0), None), (25, (0.50, 0, 0), None)],
            "UpperArm.L": [(1, (0.25, 0, -0.15), None), (7, (0.85, 0, -0.35), None), (14, (-0.82, 0, -0.45), None), (25, (0.25, 0, -0.15), None)],
            "Forearm.L": [(1, (0.50, 0, 0), None), (14, (0.75, 0, 0), None), (25, (0.50, 0, 0), None)],
        }
    elif is_archer:
        # Eros: grand celestial power-shot draw & heavy bow cleave!
        heavy_kf = {
            "Hips": [(1, (0, 0, 0), (0, 0, 0)), (8, (0.06, -0.68, 0), (0, -0.08, 0.04)), (14, (-0.22, 0.52, 0), (0, -0.04, -0.06)), (20, (-0.12, 0.30, 0), (0, -0.02, -0.03)), (25, (0, 0, 0), (0, 0, 0))],
            "Chest": [(1, (0, 0, 0), None), (8, (0.14, -0.48, 0), None), (14, (-0.26, 0.56, 0), None), (25, (0, 0, 0), None)],
            "Head": [(1, (0, 0, 0), None), (8, (-0.05, 0.78, 0), None), (14, (0.14, -0.42, 0), None), (25, (0, 0, 0), None)],
            "UpperArm.L": [(1, (0.35, 0, -0.15), None), (8, (1.48, 0, -0.78), None), (14, (1.68, 0, 0.25), None), (25, (0.35, 0, -0.15), None)],
            "Forearm.L": [(1, (0.45, 0, 0), None), (8, (0.15, 0, 0), None), (14, (0.22, 0, 0), None), (25, (0.45, 0, 0), None)],
            "UpperArm.R": [(1, (0.28, 0, 0.15), None), (8, (1.42, 0, 0.92), None), (14, (1.58, 0, -0.35), None), (25, (0.28, 0, 0.15), None)],
            "Forearm.R": [(1, (0.45, 0, 0), None), (8, (1.42, 0, -0.35), None), (14, (0.20, 0, 0), None), (25, (0.45, 0, 0), None)],
            "Weapon.R": [(1, (0, 0, 0), None), (8, (-0.35, 0, 0), None), (14, (0.65, 0, 0), None), (25, (0, 0, 0), None)],
            "Thigh.L": [(1, (0.12, 0, -0.08), None), (8, (0.48, 0, -0.22), None), (14, (0.68, 0, -0.16), None), (25, (0.12, 0, -0.08), None)],
            "Shin.L": [(1, (-0.20, 0, 0), None), (8, (-0.65, 0, 0), None), (14, (-0.62, 0, 0), None), (25, (-0.20, 0, 0), None)],
            "Thigh.R": [(1, (-0.08, 0, 0.08), None), (8, (-0.32, 0, 0.22), None), (14, (-0.52, 0, 0.16), None), (25, (-0.08, 0, 0.08), None)],
            "Shin.R": [(1, (-0.15, 0, 0), None), (8, (-0.35, 0, 0), None), (14, (-0.42, 0, 0), None), (25, (-0.15, 0, 0), None)],
        }
    else:
        # St. Nick Warhammer Overhead Crush / Finnegan Shillelagh + Pot-o'-Gold Smash!
        heavy_kf = {
            "Hips": [(1, (-0.04, 0, 0), (0, 0, 0)), (7, (0.14, -0.35, 0), (0, -0.04, 0.04)), (13, (-0.28, 0.44, 0), (0, -0.10, -0.08)), (19, (-0.18, 0.28, 0), (0, -0.06, -0.04)), (25, (-0.04, 0, 0), (0, 0, 0))],
            "Spine": [(1, (0, 0, 0), None), (7, (0.18, -0.25, 0), None), (13, (-0.24, 0.30, 0), None), (25, (0, 0, 0), None)],
            "Chest": [(1, (0, 0, 0), None), (7, (0.22, -0.30, 0), None), (13, (-0.28, 0.38, 0), None), (25, (0, 0, 0), None)],
            "Head": [(1, (0, 0, 0), None), (7, (-0.18, 0.32, 0), None), (13, (0.26, -0.32, 0), None), (25, (0, 0, 0), None)],
            "UpperArm.R": [(1, (0.25, 0, 0.15), None), (7, (2.20, 0, 0.32), None), (13, (1.35, 0, -0.14), None), (19, (0.95, 0, -0.06), None), (25, (0.25, 0, 0.15), None)],
            "Forearm.R": [(1, (0.42, 0, 0), None), (7, (0.45, 0, -0.12), None), (13, (0.25, 0, 0), None), (25, (0.42, 0, 0), None)],
            "Weapon.R": [(1, (-0.55, 0, 0.32), None), (7, (-0.25, 0, 0.18), None), (13, (-0.98, 0, -0.12), None), (19, (-0.82, 0, -0.08), None), (25, (-0.55, 0, 0.32), None)],
            "UpperArm.L": [(1, (0.25, 0, -0.15), None), (7, (1.75 if not is_dual else -0.45, 0, -0.22), None), (13, (0.88 if not is_dual else 1.38, 0, -0.28), None), (25, (0.25, 0, -0.15), None)],
            "Forearm.L": [(1, (0.45, 0, 0), None), (7, (0.55, 0, 0), None), (13, (0.35, 0, 0), None), (25, (0.45, 0, 0), None)],
            "Thigh.L": [(1, (0.14, 0, -0.10), None), (7, (-0.22, 0, -0.14), None), (13, (0.76, 0, -0.16), None), (25, (0.14, 0, -0.10), None)],
            "Shin.L": [(1, (-0.20, 0, 0), None), (7, (-0.32, 0, 0), None), (13, (-0.80, 0, 0), None), (25, (-0.20, 0, 0), None)],
            "Thigh.R": [(1, (-0.10, 0, 0.10), None), (7, (0.34, 0, 0.14), None), (13, (-0.45, 0, 0.16), None), (25, (-0.10, 0, 0.10), None)],
            "Shin.R": [(1, (-0.18, 0, 0), None), (7, (-0.48, 0, 0), None), (13, (-0.52, 0, 0), None), (25, (-0.18, 0, 0), None)],
        }
    _add_sec(heavy_kf, "flail", [(1, (0, 0, 0), None), (8, (-0.85, 0, 0.25), None), (14, (1.15, 0, -0.20), None), (25, (0, 0, 0), None)])
    _add_sec(heavy_kf, "wing_l", [(1, (0, 0, 0), None), (8, (0, 0, 0.45), None), (14, (0, 0, -0.68), None), (25, (0, 0, 0), None)])
    _add_sec(heavy_kf, "wing_r", [(1, (0, 0, 0), None), (8, (0, 0, -0.45), None), (14, (0, 0, 0.68), None), (25, (0, 0, 0), None)])
    _add_sec(heavy_kf, "ear_l", [(1, (0, 0, 0), None), (7, (0.35, 0, -0.15), None), (14, (-0.75, 0, -0.25), None), (25, (0, 0, 0), None)])
    _add_sec(heavy_kf, "ear_r", [(1, (0, 0, 0), None), (7, (0.35, 0, 0.15), None), (14, (-0.75, 0, 0.25), None), (25, (0, 0, 0), None)])
    _add_sec(heavy_kf, "sack", [(1, (0, 0, 0), None), (8, (0.22, 0, 0), None), (14, (-0.30, 0, 0.12), None), (25, (0, 0, 0), None)])
    bake_full_nla_clip(armature_obj, "Attack_Heavy", 25, heavy_kf)

    # 11. Special_Cast (1..25, signature projectile/bow/cauldron special!)
    if is_archer:
        # Open heroic Pixar archer draw (Matches Plate 5 LEFT: chest & face open to camera, Bow.L + nocked arrow aimed cleanly forward!)
        cast_kf = {
            "Hips": [(1, (0, 0, 0), (0, 0, 0)), (9, (0, 0.34, 0), (0, -0.04, 0)), (15, (0, 0.34, 0), (0, -0.04, 0)), (18, (0.04, 0.26, 0), (0, -0.02, 0.02)), (25, (0, 0, 0), (0, 0, 0))],
            "Chest": [(1, (0, 0, 0), None), (9, (0.04, 0.24, 0), None), (15, (0.04, 0.24, 0), None), (18, (0.08, 0.16, 0), None), (25, (0, 0, 0), None)],
            "Head": [(1, (0, 0, 0), None), (9, (0.0, -0.44, 0), None), (15, (0.0, -0.44, 0), None), (25, (0, 0, 0), None)],
            "UpperArm.L": [(1, (0.35, 0, -0.15), None), (9, (1.42, 0, -0.10), None), (15, (1.42, 0, -0.10), None), (18, (1.48, 0, -0.10), None), (25, (0.35, 0, -0.15), None)],
            "Forearm.L": [(1, (0.40, 0, 0), None), (9, (0.08, 0, 0), None), (15, (0.08, 0, 0), None), (25, (0.40, 0, 0), None)],
            "Bow.L": [(1, (0.0, 0, 0), None), (9, (-1.40, 0, 0), None), (15, (-1.40, 0, 0), None), (18, (-1.46, 0, 0), None), (25, (0.0, 0, 0), None)],
            "UpperArm.R": [(1, (0.25, 0, 0.15), None), (9, (1.16, 0, 0.62), None), (15, (1.20, 0, 0.68), None), (18, (1.02, 0, 0.80), None), (25, (0.25, 0, 0.15), None)],
            "Forearm.R": [(1, (0.45, 0, 0), None), (9, (1.12, 0, -0.34), None), (15, (1.18, 0, -0.38), None), (18, (0.68, 0, -0.22), None), (25, (0.45, 0, 0), None)],
            "Weapon.R": [(1, (0.0, 0, 0), None), (9, (0.0, 0.0, 0.0), None), (15, (0.0, 0.0, 0.0), None), (25, (0.0, 0, 0), None)],
            "Thigh.L": [(1, (0.10, 0, -0.08), None), (9, (0.28, 0, -0.20), None), (18, (0.30, 0, -0.20), None), (25, (0.10, 0, -0.08), None)],
            "Shin.L": [(1, (-0.15, 0, 0), None), (9, (-0.34, 0, 0), None), (25, (-0.15, 0, 0), None)],
            "Thigh.R": [(1, (-0.05, 0, 0.08), None), (9, (-0.18, 0, 0.20), None), (25, (-0.05, 0, 0.08), None)],
        }
    else:
        cast_kf = {
            "Hips": [(1, (0, 0, 0), (0, 0, 0)), (8, (0.14, -0.52, 0), (0, -0.08, 0.05)), (14, (-0.24, 0.56, 0), (0, -0.04, -0.08)), (25, (0, 0, 0), (0, 0, 0))],
            "Chest": [(1, (0, 0, 0), None), (8, (0.16, -0.48, 0), None), (14, (-0.22, 0.52, 0), None), (25, (0, 0, 0), None)],
            "Head": [(1, (0, 0, 0), None), (8, (-0.12, 0.42, 0), None), (14, (0.18, -0.40, 0), None), (25, (0, 0, 0), None)],
            "UpperArm.L": [(1, (0.25, 0, -0.15), None), (8, (-0.45, 0, -0.45), None), (14, (1.58, 0, -0.15), None), (25, (0.25, 0, -0.15), None)],
            "Forearm.L": [(1, (0.45, 0, 0), None), (8, (1.25, 0, 0), None), (14, (0.18, 0, 0), None), (25, (0.45, 0, 0), None)],
            "UpperArm.R": [(1, (0.25, 0, 0.15), None), (8, (1.35, 0, 0.48), None), (14, (1.28, 0, 0.15), None), (25, (0.25, 0, 0.15), None)],
            "Forearm.R": [(1, (0.45, 0, 0), None), (8, (0.95, 0, 0), None), (14, (0.22, 0, 0), None), (25, (0.45, 0, 0), None)],
            "Thigh.L": [(1, (0.12, 0, -0.08), None), (14, (0.65, 0, -0.14), None), (25, (0.12, 0, -0.08), None)],
            "Shin.L": [(1, (-0.18, 0, 0), None), (14, (-0.70, 0, 0), None), (25, (-0.18, 0, 0), None)],
        }
    _add_sec(cast_kf, "flail", [(1, (0, 0, 0), None), (8, (-0.75, 0, -0.35), None), (14, (1.35, 0, 0.25), None), (25, (0, 0, 0), None)])
    _add_sec(cast_kf, "wing_l", [(1, (0, 0, 0), None), (9, (0, 0, 0.55), None), (18, (0, 0, -0.55), None), (25, (0, 0, 0), None)])
    _add_sec(cast_kf, "wing_r", [(1, (0, 0, 0), None), (9, (0, 0, -0.55), None), (18, (0, 0, 0.55), None), (25, (0, 0, 0), None)])
    bake_full_nla_clip(armature_obj, "Special_Cast", 25, cast_kf)

    # 12. Special_Dash (1..21, explosive forward lunge / torpedo rush!)
    dash_kf = {
        "Hips": [(1, (-0.12, 0, 0), (0, -0.08, 0)), (6, (-0.68, 0.25, 0), (0, 0.04, -0.14)), (14, (-0.72, 0.25, 0), (0, 0.06, -0.16)), (21, (-0.10, 0, 0), (0, 0, 0))],
        "Chest": [(1, (-0.12, 0, 0), None), (6, (-0.38, 0.32, 0), None), (14, (-0.42, 0.32, 0), None), (21, (-0.08, 0, 0), None)],
        "Head": [(1, (0.16, 0, 0), None), (6, (0.82, -0.25, 0), None), (14, (0.85, -0.25, 0), None), (21, (0.10, 0, 0), None)],
        "UpperArm.R": [(1, (0.30, 0, 0.15), None), (6, (1.85, 0, 0.12), None), (14, (1.92, 0, 0.12), None), (21, (0.30, 0, 0.15), None)],
        "Forearm.R": [(1, (0.50, 0, 0), None), (6, (0.15, 0, 0), None), (14, (0.15, 0, 0), None), (21, (0.50, 0, 0), None)],
        "UpperArm.L": [(1, (0.20, 0, -0.15), None), (6, (-0.95, 0, -0.35), None), (14, (-1.05, 0, -0.38), None), (21, (0.20, 0, -0.15), None)],
        "Thigh.L": [(1, (0.35, 0, 0), None), (6, (-0.78, 0, -0.10), None), (14, (-0.85, 0, -0.10), None), (21, (0.15, 0, 0), None)],
        "Shin.L": [(1, (-0.45, 0, 0), None), (6, (-0.65, 0, 0), None), (14, (-0.75, 0, 0), None), (21, (-0.25, 0, 0), None)],
        "Thigh.R": [(1, (-0.20, 0, 0), None), (6, (0.45, 0, 0.10), None), (14, (0.38, 0, 0.10), None), (21, (-0.10, 0, 0), None)],
        "Shin.R": [(1, (-0.30, 0, 0), None), (6, (-1.15, 0, 0), None), (14, (-1.20, 0, 0), None), (21, (-0.20, 0, 0), None)],
    }
    _add_sec(dash_kf, "wing_l", [(1, (0, 0, 0), None), (6, (0, 0.65, -0.45), None), (14, (0, 0.72, -0.48), None), (21, (0, 0, 0), None)])
    _add_sec(dash_kf, "wing_r", [(1, (0, 0, 0), None), (6, (0, -0.65, 0.45), None), (14, (0, -0.72, 0.48), None), (21, (0, 0, 0), None)])
    _add_sec(dash_kf, "ear_l", [(1, (0, 0, 0), None), (6, (-0.95, 0, -0.15), None), (14, (-1.05, 0, -0.15), None), (21, (0, 0, 0), None)])
    _add_sec(dash_kf, "ear_r", [(1, (0, 0, 0), None), (6, (-0.95, 0, 0.15), None), (14, (-1.05, 0, 0.15), None), (21, (0, 0, 0), None)])
    bake_full_nla_clip(armature_obj, "Special_Dash", 21, dash_kf)

    # 13. Hitstun (1..17, knockback recoil!)
    hit_kf = {
        "Hips": [(1, (0.28, 0, 0), (0, 0.04, 0.08)), (6, (0.52, -0.22, 0.10), (0, 0.08, 0.14)), (12, (0.42, 0.18, -0.08), (0, 0.05, 0.10)), (17, (0.18, 0, 0), (0, 0.02, 0.04))],
        "Spine": [(1, (0.20, 0, 0), None), (6, (0.36, 0, 0), None), (17, (0.14, 0, 0), None)],
        "Chest": [(1, (0.22, 0, 0), None), (6, (0.40, 0, 0), None), (17, (0.16, 0, 0), None)],
        "Head": [(1, (0.32, 0, 0), None), (6, (0.58, 0.25, -0.15), None), (17, (0.24, 0, 0), None)],
        "UpperArm.L": [(1, (0.55, 0, -0.85), None), (6, (0.95, 0, -1.25), None), (17, (0.45, 0, -0.65), None)],
        "Forearm.L": [(1, (0.35, 0, 0), None), (6, (0.25, 0, 0), None), (17, (0.35, 0, 0), None)],
        "UpperArm.R": [(1, (0.55, 0, 0.85), None), (6, (0.95, 0, 1.25), None), (17, (0.45, 0, 0.65), None)],
        "Forearm.R": [(1, (0.35, 0, 0), None), (6, (0.25, 0, 0), None), (17, (0.35, 0, 0), None)],
        "Thigh.L": [(1, (0.55, 0, -0.20), None), (6, (0.85, 0, -0.32), None), (17, (0.35, 0, -0.14), None)],
        "Shin.L": [(1, (-0.55, 0, 0), None), (6, (-0.85, 0, 0), None), (17, (-0.40, 0, 0), None)],
        "Thigh.R": [(1, (0.35, 0, 0.20), None), (6, (0.55, 0, 0.32), None), (17, (0.25, 0, 0.14), None)],
        "Shin.R": [(1, (-0.35, 0, 0), None), (6, (-0.65, 0, 0), None), (17, (-0.30, 0, 0), None)],
    }
    bake_full_nla_clip(armature_obj, "Hitstun", 17, hit_kf)

    # 14. Victory (1..37, celebratory heroic fist/weapon pump!)
    vic_kf = {
        "Hips": [(1, (0, 0, 0), (0, 0, 0)), (9, (0.10, 0.12, 0), (0, 0.16, 0)), (19, (0.04, 0, 0), (0, 0.0, 0)), (28, (0.08, -0.10, 0), (0, 0.08, 0)), (37, (0, 0, 0), (0, 0, 0))],
        "Chest": [(1, (0.06, 0, 0), None), (9, (0.20, -0.16, 0), None), (19, (0.12, 0.06, 0), None), (28, (0.18, 0.12, 0), None), (37, (0.06, 0, 0), None)],
        "Head": [(1, (-0.06, 0, 0), None), (9, (-0.18, 0.12, 0.08), None), (19, (-0.08, -0.08, -0.06), None), (28, (-0.16, 0.06, 0.06), None), (37, (-0.06, 0, 0), None)],
        "UpperArm.R": [(1, (1.95, 0, 0.38), None), (9, (2.55, 0, 0.52), None), (19, (2.15, 0, 0.40), None), (28, (2.50, 0, 0.48), None), (37, (1.95, 0, 0.38), None)],
        "Forearm.R": [(1, (0.28, 0, 0), None), (9, (0.12, 0, 0), None), (19, (0.35, 0, 0), None), (28, (0.15, 0, 0), None), (37, (0.28, 0, 0), None)],
        "Weapon.R": [(1, (-0.15, 0, 0.10), None), (9, (-0.30, 0, -0.15), None), (19, (-0.10, 0, 0.12), None), (37, (-0.15, 0, 0.10), None)],
        "UpperArm.L": [(1, (1.25, 0, -0.58), None), (9, (2.15, 0, -0.68), None), (19, (1.45, 0, -0.55), None), (28, (2.05, 0, -0.65), None), (37, (1.25, 0, -0.58), None)],
        "Forearm.L": [(1, (0.75, 0, 0.25), None), (9, (0.35, 0, 0.15), None), (19, (0.85, 0, 0.28), None), (37, (0.75, 0, 0.25), None)],
        "Thigh.L": [(1, (0.10, 0, -0.12), None), (9, (0.45, 0, -0.18), None), (19, (0.14, 0, -0.12), None), (37, (0.10, 0, -0.12), None)],
        "Shin.L": [(1, (-0.16, 0, 0), None), (9, (-0.75, 0, 0), None), (19, (-0.22, 0, 0), None), (37, (-0.16, 0, 0), None)],
        "Thigh.R": [(1, (0.10, 0, 0.12), None), (9, (0.35, 0, 0.18), None), (19, (0.12, 0, 0.12), None), (37, (0.10, 0, 0.12), None)],
        "Shin.R": [(1, (-0.16, 0, 0), None), (9, (-0.62, 0, 0), None), (19, (-0.20, 0, 0), None), (37, (-0.16, 0, 0), None)],
    }
    _add_sec(vic_kf, "wing_l", [(1, (0, 0, 0.25), None), (9, (0, 0, -0.65), None), (19, (0, 0, 0.20), None), (28, (0, 0, -0.55), None), (37, (0, 0, 0.25), None)])
    _add_sec(vic_kf, "wing_r", [(1, (0, 0, -0.25), None), (9, (0, 0, 0.65), None), (19, (0, 0, -0.20), None), (28, (0, 0, 0.55), None), (37, (0, 0, -0.25), None)])
    _add_sec(vic_kf, "ear_l", [(1, (0.10, 0, -0.10), None), (9, (-0.25, 0, -0.25), None), (19, (0.12, 0, -0.08), None), (37, (0.10, 0, -0.10), None)])
    _add_sec(vic_kf, "ear_r", [(1, (0.10, 0, 0.10), None), (9, (-0.25, 0, 0.25), None), (19, (0.12, 0, 0.08), None), (37, (0.10, 0, 0.10), None)])
    bake_full_nla_clip(armature_obj, "Victory", 37, vic_kf)


# ---------------------------------------------------------------------------
# Posed Triangle Snapshot Dumper (Blender numpy -> Host Python Pillow QA)
# ---------------------------------------------------------------------------

def dump_qa_snapshot(
    asset_id: str,
    armature_obj=None,
    run_clip: str = "Run",
    run_frame: int = 5,
    attack_clip: str = "Attack_Heavy",
    attack_frame: int = 14,
):
    """Dump Rest, Mid-Run, and Mid-Attack evaluated triangle arrays + per-triangle material/UV info into `.agents/tmp/`."""
    scene = bpy.context.scene
    TMP_DIR.mkdir(parents=True, exist_ok=True)

    # Collect material table
    mat_meta = []
    mat_name_to_idx = {}

    def _get_mat_idx(mat):
        if mat is None:
            key = "__default__"
        else:
            key = mat.name
        if key not in mat_name_to_idx:
            mat_name_to_idx[key] = len(mat_meta)
            if mat is None:
                mat_meta.append({"name": key, "rgb": [180, 190, 205], "tex": None, "uv_scale": 1.0})
            else:
                rgb = list(mat.get("qa_rgb", [180, 190, 205]))
                tex = mat.get("qa_tex", None)
                uvs = float(mat.get("qa_uv_scale", 1.0))
                mat_meta.append({"name": key, "rgb": rgb, "tex": tex, "uv_scale": uvs})
        return mat_name_to_idx[key]

    def _capture(action_name: str | None, frame: int):
        prev_mute = {}
        if armature_obj is not None and armature_obj.animation_data is not None:
            for tr in armature_obj.animation_data.nla_tracks:
                prev_mute[tr.name] = tr.mute
                tr.mute = True
            if action_name and bpy.data.actions.get(action_name):
                armature_obj.animation_data.action = bpy.data.actions[action_name]
            else:
                armature_obj.animation_data.action = None
                for pb in armature_obj.pose.bones:
                    pb.rotation_euler = (0.0, 0.0, 0.0)
                    pb.location = (0.0, 0.0, 0.0)

        scene.frame_set(frame)
        deps = bpy.context.evaluated_depsgraph_get()

        tris = []
        m_ids = []
        uvs = []
        for inst in deps.object_instances:
            obj = inst.object
            if obj.type != "MESH":
                continue
            ev = obj.evaluated_get(deps)
            m = ev.to_mesh()
            m.calc_loop_triangles()
            mw = inst.matrix_world
            uv_layer = m.uv_layers.active.data if m.uv_layers.active else None
            slots = ev.material_slots
            verts = [mw @ v.co for v in m.vertices]

            for lt in m.loop_triangles:
                v0, v1, v2 = verts[lt.vertices[0]], verts[lt.vertices[1]], verts[lt.vertices[2]]
                tris.append(((v0.x, v0.y, v0.z), (v1.x, v1.y, v1.z), (v2.x, v2.y, v2.z)))
                mi = lt.material_index
                mat = slots[mi].material if (slots and 0 <= mi < len(slots)) else None
                m_ids.append(_get_mat_idx(mat))
                if uv_layer is not None:
                    u0 = uv_layer[lt.loops[0]].uv
                    u1 = uv_layer[lt.loops[1]].uv
                    u2 = uv_layer[lt.loops[2]].uv
                    uvs.append(((u0.x + u1.x + u2.x) / 3.0, (u0.y + u1.y + u2.y) / 3.0))
                else:
                    uvs.append((0.5, 0.5))
            ev.to_mesh_clear()

        if armature_obj is not None and armature_obj.animation_data is not None:
            armature_obj.animation_data.action = None
            for pb in armature_obj.pose.bones:
                pb.rotation_euler = (0.0, 0.0, 0.0)
                pb.location = (0.0, 0.0, 0.0)
            for tr in armature_obj.animation_data.nla_tracks:
                if tr.name in prev_mute:
                    tr.mute = prev_mute[tr.name]

        return (
            np.array(tris, dtype=np.float32),
            np.array(m_ids, dtype=np.int32),
            np.array(uvs, dtype=np.float32),
        )

    rest_tris, rest_mids, rest_uvs = _capture(None, 1)
    if armature_obj is not None:
        run_tris, run_mids, run_uvs = _capture(run_clip, run_frame)
        atk_tris, atk_mids, atk_uvs = _capture(attack_clip, attack_frame)
    else:
        run_tris, run_mids, run_uvs = rest_tris, rest_mids, rest_uvs
        atk_tris, atk_mids, atk_uvs = rest_tris, rest_mids, rest_uvs

    npz_path = TMP_DIR / f"qa_snap_{asset_id}.npz"
    meta_path = TMP_DIR / f"qa_snap_{asset_id}.json"
    np.savez_compressed(
        npz_path,
        rest_tris=rest_tris,
        rest_mids=rest_mids,
        rest_uvs=rest_uvs,
        run_tris=run_tris,
        run_mids=run_mids,
        run_uvs=run_uvs,
        atk_tris=atk_tris,
        atk_mids=atk_mids,
        atk_uvs=atk_uvs,
    )
    meta_path.write_text(
        json.dumps(
            {
                "asset_id": asset_id,
                "is_character": armature_obj is not None,
                "run_clip": run_clip,
                "attack_clip": attack_clip,
                "materials": mat_meta,
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"  [SNAP] Saved QA snapshot ({len(rest_tris)} tris) -> {npz_path.name}")


def export_fighter_glb(out_path: Path) -> None:
    """Export rigged character with Draco compression, NLA animation tracks, and compact JPEG PBR textures."""
    dest = Path(out_path).resolve()
    dest.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(dest),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_skins=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_anim_slide_to_zero=True,
        export_optimize_animation_size=True,
        export_image_format="JPEG",
        export_image_quality=86,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    sz_kb = dest.stat().st_size / 1024.0
    print(f"  [GLB] Exported {dest.name} ({sz_kb:.1f} KB)")


def export_static_glb(out_path: Path) -> None:
    """Export static projectile mesh with Draco compression and compact JPEG PBR textures."""
    dest = Path(out_path).resolve()
    dest.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(dest),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_animations=False,
        export_image_format="JPEG",
        export_image_quality=86,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    sz_kb = dest.stat().st_size / 1024.0
    print(f"  [GLB] Exported {dest.name} ({sz_kb:.1f} KB)")


def export_stage_glb(out_path: Path) -> None:
    """Export sculpted 3D stage diorama with Draco compression (shared PBR stacks bound at runtime in Three.js)."""
    dest = Path(out_path).resolve()
    dest.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(dest),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_animations=False,
        export_image_format="NONE",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    sz_kb = dest.stat().st_size / 1024.0
    print(f"  [STAGE GLB] Exported {dest.name} ({sz_kb:.1f} KB)")
