"""
erobot_parts.py — Reusable Blender 5.3 hardware & PBR material library for Erovoutika EROBOT models (Phases 1–5).

Coordinate convention (Blender -> glTF 2.0 +Y-up):
  - 1 Blender unit = 1 meter (mm helper: mm(x) = x * 0.001)
  - Robot forward  = -Y (exports to +Z in Three.js)
  - Robot up       = +Z (exports to +Y in Three.js)
  - Robot right    = +X (wheel axle along X)
"""

import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler


def mm(val: float) -> float:
    """Convert millimeters to meters."""
    return val * 0.001


def srgb_to_linear(c: float) -> float:
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear_rgba(hex_str: str, alpha: float = 1.0):
    h = hex_str.lstrip("#")
    r = srgb_to_linear(int(h[0:2], 16) / 255.0)
    g = srgb_to_linear(int(h[2:4], 16) / 255.0)
    b = srgb_to_linear(int(h[4:6], 16) / 255.0)
    return (r, g, b, alpha)


# style -> (bump_kind, bump_scale(x,y,z), bump_strength, bump_distance, rough_scale, rough_delta)
_STYLES = {
    "pla": ("wave", (1, 1, 3000), 0.10, 0.0006, 350.0, 0.06),
    "brushed": ("noise", (40, 2500, 2500), 0.06, 0.0005, 900.0, 0.03),
    "solder_mask": ("weave", (2200, 2200, 2200), 0.04, 0.0004, 500.0, 0.03),
    "rubber": ("noise", (220, 220, 220), 0.14, 0.0008, 260.0, 0.05),
    "molded": ("noise", (1200, 1200, 1200), 0.07, 0.0004, 800.0, 0.04),
}


def _apply_procedural_style(mat, bsdf, style: str, base_rough: float):
    """Wire subtle procedural bump + roughness variation into a Principled BSDF.
    Base values stay on the BSDF, so glTF/GLB export keeps clean PBR factors."""
    kind, scl, strength, dist, r_scale, r_delta = _STYLES[style]
    if style == "solder_mask" and "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = 0.14
    nt = mat.node_tree
    N = nt.nodes
    L = nt.links
    tc = N.new("ShaderNodeTexCoord")
    mp = N.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = scl
    L.new(tc.outputs["Object"], mp.inputs["Vector"])
    if kind == "wave":
        tex = N.new("ShaderNodeTexWave")
        tex.wave_type = "BANDS"
        tex.bands_direction = "X"  # mapping scale puts Z layers on X
        tex.wave_profile = "SIN"
        tex.inputs["Scale"].default_value = 1.0
        tex.inputs["Distortion"].default_value = 0.6
        tex.inputs["Detail"].default_value = 1.0
        # remap: Z axis -> X so bands run horizontally in world (Z layers)
        mp.inputs["Scale"].default_value = (scl[2], 1, 1)
        sep = N.new("ShaderNodeSeparateXYZ")
        com = N.new("ShaderNodeCombineXYZ")
        L.new(tc.outputs["Object"], sep.inputs["Vector"])
        L.new(sep.outputs["Z"], com.inputs["X"])
        L.new(sep.outputs["X"], com.inputs["Y"])
        L.new(sep.outputs["Y"], com.inputs["Z"])
        L.new(com.outputs["Vector"], mp.inputs["Vector"])
        L.new(mp.outputs["Vector"], tex.inputs["Vector"])
        height = tex.outputs["Fac"]
    elif kind == "weave":
        tex = N.new("ShaderNodeTexChecker")
        tex.inputs["Scale"].default_value = 1.0
        L.new(mp.outputs["Vector"], tex.inputs["Vector"])
        height = tex.outputs["Fac"]
    else:
        tex = N.new("ShaderNodeTexNoise")
        tex.inputs["Scale"].default_value = 1.0
        tex.inputs["Detail"].default_value = 6.0
        tex.inputs["Roughness"].default_value = 0.65
        L.new(mp.outputs["Vector"], tex.inputs["Vector"])
        height = tex.outputs["Fac"]
    bump = N.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = dist
    L.new(height, bump.inputs["Height"])
    L.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    # fine roughness variation
    rn = N.new("ShaderNodeTexNoise")
    rn.inputs["Scale"].default_value = r_scale
    rn.inputs["Detail"].default_value = 8.0
    L.new(tc.outputs["Object"], rn.inputs["Vector"])
    mr = N.new("ShaderNodeMapRange")
    mr.inputs["To Min"].default_value = max(0.0, base_rough - r_delta)
    mr.inputs["To Max"].default_value = min(1.0, base_rough + r_delta)
    L.new(rn.outputs["Fac"], mr.inputs["Value"])
    L.new(mr.outputs["Result"], bsdf.inputs["Roughness"])


def apply_procedural_style(mat: bpy.types.Material, style: str, base_rough: float | None = None) -> bpy.types.Material:
    """Public helper to attach a procedural PBR style ('pla', 'brushed', 'solder_mask', 'rubber', 'molded')
    to an existing material's Principled BSDF."""
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return mat
    if base_rough is None:
        base_rough = bsdf.inputs["Roughness"].default_value
    _apply_procedural_style(mat, bsdf, style, base_rough)
    return mat


def apply_fdm_pla_shader(mat: bpy.types.Material, base_rough: float = 0.37) -> bpy.types.Material:
    """Apply subtle horizontal FDM Z-layer lines, micro-roughness, and coat weight to a 3D-printed PLA material."""
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is not None and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = max(bsdf.inputs["Coat Weight"].default_value, 0.12)
    return apply_procedural_style(mat, "pla", base_rough=base_rough)


def get_or_create_material(
    name: str,
    hex_color: str,
    metallic: float = 0.0,
    roughness: float = 0.45,
    coat_weight: float = 0.0,
    emission_hex: str | None = None,
    emission_strength: float = 0.0,
    style: str | None = None,
) -> bpy.types.Material:
    """Create or return a clean glTF-compatible Principled BSDF material (Blender 5.3 safe)."""
    if name in bpy.data.materials:
        return bpy.data.materials[name]

    mat = bpy.data.materials.new(name=name)
    # Blender 5.x creates node_tree automatically; guard for safety
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")

    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba(hex_color)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat_weight
    if emission_hex and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = hex_to_linear_rgba(emission_hex)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if style:
        try:
            _apply_procedural_style(mat, bsdf, style, roughness)
        except Exception as exc:  # procedural detail is optional; never break the build
            print(f"[erobot_parts] procedural style '{style}' skipped for {name}: {exc}")
    return mat


def get_erovoutika_materials() -> dict[str, bpy.types.Material]:
    """Return the shared Erovoutika PBR material palette."""
    return {
        "orange_pla": get_or_create_material(
            "MAT_Erovoutika_Orange_PLA", "#F05A1A", metallic=0.0, roughness=0.36, coat_weight=0.12, style="pla"
        ),
        "rubber_tire": get_or_create_material(
            "MAT_Rubber_Tire", "#121214", metallic=0.0, roughness=0.82, style="rubber"
        ),
        "rubber_black": get_or_create_material(
            "MAT_Rubber_Tire", "#121214", metallic=0.0, roughness=0.82, style="rubber"
        ),
        "yellow_hub": get_or_create_material(
            "MAT_Yellow_Wheel_Hub", "#F5C71A", metallic=0.0, roughness=0.28, coat_weight=0.12
        ),
        "pcb_blue": get_or_create_material(
            "MAT_PCB_Dark_Blue", "#0D3B78", metallic=0.06, roughness=0.28, coat_weight=0.45, style="solder_mask"
        ),
        "pcb_nano": get_or_create_material(
            "MAT_PCB_Nano_Blue", "#0A4A9E", metallic=0.06, roughness=0.25, coat_weight=0.45, style="solder_mask"
        ),
        "header_black": get_or_create_material(
            "MAT_Header_Black", "#161619", metallic=0.0, roughness=0.42, style="molded"
        ),
        "header_red": get_or_create_material(
            "MAT_Header_Red", "#C82020", metallic=0.0, roughness=0.30, coat_weight=0.45, style="solder_mask"
        ),
        "header_yellow": get_or_create_material(
            "MAT_Header_Yellow", "#E8B615", metallic=0.0, roughness=0.35
        ),
        "terminal_blue": get_or_create_material(
            "MAT_Terminal_Blue", "#1C74DC", metallic=0.0, roughness=0.30, coat_weight=0.10, style="molded"
        ),
        "metal_steel": get_or_create_material(
            "MAT_Brushed_Steel", "#C8CED6", metallic=0.92, roughness=0.25, style="brushed"
        ),
        "metal_gold": get_or_create_material(
            "MAT_Gold_Pin", "#D8B240", metallic=0.92, roughness=0.24, style="brushed"
        ),
        "brass": get_or_create_material(
            "MAT_Brass", "#C8A24A", metallic=0.92, roughness=0.26, style="brushed"
        ),
        "motor_yellow": get_or_create_material(
            "MAT_TT_Motor_Yellow", "#F2B807", metallic=0.0, roughness=0.34
        ),
        "motor_white": get_or_create_material(
            "MAT_Motor_Nylon_White", "#EAEAEF", metallic=0.0, roughness=0.42
        ),
        "wire_red": get_or_create_material(
            "MAT_Wire_Red", "#D42222", metallic=0.0, roughness=0.38
        ),
        "wire_black": get_or_create_material(
            "MAT_Wire_Black", "#19191D", metallic=0.0, roughness=0.42
        ),
        "ic_dark": get_or_create_material(
            "MAT_IC_Epoxy", "#1B1B1F", metallic=0.05, roughness=0.38, style="molded"
        ),
        "led_green": get_or_create_material(
            "MAT_LED_Green", "#22E055", metallic=0.0, roughness=0.2,
            emission_hex="#22E055", emission_strength=2.5
        ),
        "led_red": get_or_create_material(
            "MAT_LED_Red", "#FF2A2A", metallic=0.0, roughness=0.2,
            emission_hex="#FF2A2A", emission_strength=2.5
        ),
        "black_pla": get_or_create_material(
            "MAT_PLA_Black", "#141416", metallic=0.0, roughness=0.36, coat_weight=0.12, style="pla"
        ),
        "blue_pla": get_or_create_material(
            "MAT_PLA_Blue", "#1B4FC4", metallic=0.0, roughness=0.36, coat_weight=0.12, style="pla"
        ),
        "pcb_green": get_or_create_material(
            "MAT_PCB_Green", "#0B5A2A", metallic=0.06, roughness=0.28, coat_weight=0.45, style="solder_mask"
        ),
        "button_white": get_or_create_material(
            "MAT_Reset_Button", "#E6E6EA", metallic=0.0, roughness=0.35
        ),
    }


def _assign_mat_to_bm_faces(faces, mat_index: int):
    for f in faces:
        f.material_index = mat_index


def _add_box_to_bm(bm: bmesh.types.BMesh, size_xyz, center_xyz=(0, 0, 0), mat_idx: int = 0, bevel: float = 0.0):
    sx, sy, sz = size_xyz
    cx, cy, cz = center_xyz
    mat = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    verts = ret["verts"]
    faces = list({f for v in verts for f in v.link_faces})
    _assign_mat_to_bm_faces(faces, mat_idx)
    if bevel > 0.0:
        edges = list({e for f in faces for e in f.edges})
        bmesh.ops.bevel(
            bm, geom=edges, offset=bevel, offset_type="OFFSET",
            segments=2, profile=0.5, affect="EDGES", clamp_overlap=True
        )
    return verts


def _add_cyl_to_bm(
    bm: bmesh.types.BMesh,
    radius: float,
    depth: float,
    segments: int = 24,
    center_xyz=(0, 0, 0),
    rot_euler=(0, 0, 0),
    mat_idx: int = 0,
):
    rot_m = Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    mat = Matrix.Translation(center_xyz) @ rot_m
    ret = bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius,
        radius2=radius,
        depth=depth,
        matrix=mat,
    )
    verts = ret["verts"]
    faces = list({f for v in verts for f in v.link_faces})
    _assign_mat_to_bm_faces(faces, mat_idx)
    return verts


def _finalize_bm_object(
    bm: bmesh.types.BMesh,
    name: str,
    materials: list[bpy.types.Material],
    collection: bpy.types.Collection,
    smooth: bool = False,
) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    for m in materials:
        mesh.materials.append(m)

    if smooth:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))

    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    return obj


# ---------------------------------------------------------------------------
# 1. 65mm Yellow-Rim Treaded Rubber Wheel (Axle along local X)
# ---------------------------------------------------------------------------
def build_tt_wheel(
    name: str,
    collection: bpy.types.Collection,
    mats: dict[str, bpy.types.Material],
    diameter: float = 0.065,
    width: float = 0.026,
    side: int = 1,
) -> bpy.types.Object:
    """
    Build a 65mm treaded black rubber wheel with a 6-spoke bright yellow rim.
    Centered at (0, 0, 0), axle along local X.
    `side`: +1 for right wheel (outer face toward +X), -1 for left wheel (outer face toward -X).
    """
    bm = bmesh.new()
    # Material indices: 0 = rubber_tire, 1 = yellow_hub, 2 = motor_white (axle cap)
    r_outer = diameter * 0.5
    r_tread_base = r_outer - mm(2.2)
    r_rim_outer = r_outer - mm(7.5)
    r_rim_inner = r_rim_outer - mm(3.2)
    r_hub = mm(7.2)

    rot_x_axis = (0.0, math.pi * 0.5, 0.0)

    # 1) Main rubber tire carcass (ring built by outer cylinder + subtle sidewall bevel)
    segs = 48
    # Build tire cross-section revolved around X axis for clean hollow profile
    profile_pts = [
        # (x_offset, radius)
        (-width * 0.50, r_rim_outer - mm(0.5)),
        (-width * 0.50, r_tread_base - mm(1.5)),
        (-width * 0.44, r_tread_base),
        (width * 0.44, r_tread_base),
        (width * 0.50, r_tread_base - mm(1.5)),
        (width * 0.50, r_rim_outer - mm(0.5)),
    ]
    rings = []
    for i in range(segs):
        ang = (2.0 * math.pi * i) / segs
        ca, sa = math.cos(ang), math.sin(ang)
        ring = []
        for px, pr in profile_pts:
            v = bm.verts.new((px, pr * ca, pr * sa))
            ring.append(v)
        rings.append(ring)

    n_prof = len(profile_pts)
    for i in range(segs):
        r0 = rings[i]
        r1 = rings[(i + 1) % segs]
        for j in range(n_prof):
            jn = (j + 1) % n_prof
            try:
                f = bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
                f.material_index = 0
            except ValueError:
                pass

    # 2) Rubber tread blocks around circumference (staggered chevron/rib pattern matching poster)
    num_treads = 24
    tread_w = width * 0.42
    tread_h = mm(2.1)
    tread_len = (2.0 * math.pi * r_tread_base) / num_treads * 0.58
    for i in range(num_treads):
        ang = (2.0 * math.pi * i) / num_treads
        for row_idx, (x_off, skew) in enumerate([(-width * 0.23, 0.28), (width * 0.23, -0.28)]):
            ang_shifted = ang + (math.pi / num_treads if row_idx == 1 else 0.0)
            r_mid = r_tread_base + tread_h * 0.42
            cy = r_mid * math.cos(ang_shifted)
            cz = r_mid * math.sin(ang_shifted)
            # Local frame: X along wheel width, Y tangent, Z radial
            rot_radial = Matrix.Rotation(ang_shifted, 4, "X")
            rot_skew = Matrix.Rotation(skew, 4, "Z")
            m = (
                Matrix.Translation((x_off, cy, cz))
                @ rot_radial
                @ Matrix.Rotation(-math.pi * 0.5, 4, "X")
                @ rot_skew
                @ Matrix.Diagonal((tread_w, tread_len, tread_h, 1.0))
            )
            ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
            faces = list({f for v in ret["verts"] for f in v.link_faces})
            _assign_mat_to_bm_faces(faces, 0)

    # 3) Yellow outer rim barrel (revolved hollow ring)
    rim_pts = [
        (-width * 0.46, r_rim_inner),
        (-width * 0.46, r_rim_outer),
        (width * 0.46, r_rim_outer),
        (width * 0.46, r_rim_inner),
    ]
    rim_rings = []
    for i in range(segs):
        ang = (2.0 * math.pi * i) / segs
        ca, sa = math.cos(ang), math.sin(ang)
        rim_rings.append([bm.verts.new((px, pr * ca, pr * sa)) for px, pr in rim_pts])
    for i in range(segs):
        r0 = rim_rings[i]
        r1 = rim_rings[(i + 1) % segs]
        for j in range(4):
            jn = (j + 1) % 4
            try:
                f = bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
                f.material_index = 1
            except ValueError:
                pass

    # 4) Recessed inner dish web + 6 bold yellow spokes (clearly visible on outer face!)
    spoke_x = side * mm(2.2)     # near outer rim face for crisp 6-spoke silhouette
    back_web_x = -side * mm(5.5) # recessed deep inside for strong shadow contrast between spokes
    # Central yellow hub cylinder
    _add_cyl_to_bm(bm, radius=r_hub, depth=width * 0.78, segments=24,
                   center_xyz=(0.0, 0, 0), rot_euler=rot_x_axis, mat_idx=1)
    # Outer hub boss ring
    _add_cyl_to_bm(bm, radius=mm(5.4), depth=mm(4.5), segments=20,
                   center_xyz=(side * width * 0.34, 0, 0), rot_euler=rot_x_axis, mat_idx=1)
    # Axle shaft tip (white nylon D-shaft look)
    _add_cyl_to_bm(bm, radius=mm(2.4), depth=mm(3.0), segments=12,
                   center_xyz=(side * width * 0.43, 0, 0), rot_euler=rot_x_axis, mat_idx=2)

    # 6 bold radial spokes connecting hub to rim barrel
    spoke_len = (r_rim_inner + mm(1.5)) - (r_hub - mm(1.0))
    spoke_r_mid = (r_hub + r_rim_inner) * 0.5
    spoke_w = mm(5.0)
    spoke_thick = mm(4.2)
    for k in range(6):
        ang = (2.0 * math.pi * k) / 6.0
        cy = spoke_r_mid * math.cos(ang)
        cz = spoke_r_mid * math.sin(ang)
        m = (
            Matrix.Translation((spoke_x, cy, cz))
            @ Matrix.Rotation(ang, 4, "X")
            @ Matrix.Diagonal((spoke_thick, spoke_len, spoke_w, 1.0))
        )
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        faces = list({f for v in ret["verts"] for f in v.link_faces})
        _assign_mat_to_bm_faces(faces, 1)

    # Recessed inner backing web deep behind spokes so spokes cast crisp shadows
    _add_cyl_to_bm(bm, radius=r_rim_inner + mm(0.8), depth=mm(2.0), segments=32,
                   center_xyz=(back_web_x, 0, 0), rot_euler=rot_x_axis, mat_idx=0)

    return _finalize_bm_object(
        bm, name, [mats["rubber_tire"], mats["yellow_hub"], mats["motor_white"]], collection, smooth=False
    )


# ---------------------------------------------------------------------------
# 2. TT Gearmotor (Yellow gearbox + brushed silver DC motor canister)
# ---------------------------------------------------------------------------
def build_tt_gearmotor(
    name: str,
    collection: bpy.types.Collection,
    mats: dict[str, bpy.types.Material],
    side: int = 1,
    forward_sign: int = 1,
    black_strap: bool = False,
) -> bpy.types.Object:
    """
    Build a standard yellow TT gearmotor (70 x 22.5 x 19 mm).
    Origin (0, 0, 0) is at the output axle center!
    Gearbox + silver 130 DC motor canister extend forward (+Y * forward_sign).
    `side`: +1 for right motor (shaft points +X), -1 for left motor (shaft points -X).
    """
    bm = bmesh.new()
    # Mats: 0 = motor_yellow, 1 = metal_steel, 2 = motor_white, 3 = metal_gold, 4 = ic_dark

    # Yellow plastic gearbox housing: 37mm long (Y), 19.0mm wide (X), 22.5mm tall (Z)
    # Axle is ~11mm from the rear end of the gearbox
    gb_len = mm(37.0)
    gb_w = mm(19.0)
    gb_h = mm(22.5)
    gb_cy = mm(7.5) * forward_sign
    _add_box_to_bm(bm, (gb_w, gb_len, gb_h), (0.0, gb_cy, 0.0), mat_idx=0, bevel=mm(1.2))

    # Rear rounded boss around output shaft
    _add_cyl_to_bm(bm, radius=mm(9.5), depth=gb_w * 0.98, segments=20,
                   center_xyz=(0.0, 0.0, 0.0), rot_euler=(0.0, math.pi * 0.5, 0.0), mat_idx=0)

    # White nylon output shaft protruding toward wheel (+side * X) and stub inward
    _add_cyl_to_bm(bm, radius=mm(2.7), depth=mm(36.0), segments=16,
                   center_xyz=(side * mm(3.5), 0.0, 0.0), rot_euler=(0.0, math.pi * 0.5, 0.0), mat_idx=2)

    # Brushed silver 130-size DC motor canister attached to front (+Y * forward_sign) of gearbox
    mot_len = mm(23.5) if black_strap else mm(25.0)
    mot_cy = gb_cy + (gb_len * 0.5 + mot_len * 0.5 - mm(1.0)) * forward_sign
    _add_cyl_to_bm(bm, radius=mm(9.4 if black_strap else 9.8), depth=mot_len, segments=24,
                   center_xyz=(0.0, mot_cy, 0.0), rot_euler=(math.pi * 0.5, 0.0, 0.0), mat_idx=1)

    if black_strap:
        # Black retention strap/zip-tie band around yellow-gearbox / silver-motor seam + bottom buckle tab
        strap_y = gb_cy + (gb_len * 0.5 + mm(0.8)) * forward_sign
        _add_box_to_bm(bm, (mm(20.4), mm(3.0), mm(21.4)), (0.0, strap_y, 0.0), mat_idx=4, bevel=mm(0.5))
        _add_box_to_bm(bm, (mm(5.5), mm(3.8), mm(4.2)), (0.0, strap_y, -mm(11.6)), mat_idx=4, bevel=mm(0.4))
        # Black plastic top/bottom end-bell cheeks + rear/front motor end-cap + central shaft nub
        for sz in (-mm(7.8), mm(7.8)):
            _add_box_to_bm(bm, (mm(15.2), mm(11.0), mm(3.6)), (0.0, mot_cy + mm(4.5) * forward_sign, sz), mat_idx=4, bevel=mm(0.6))
        cap_y = mot_cy + (mot_len * 0.5 + mm(0.6)) * forward_sign
        _add_cyl_to_bm(bm, radius=mm(8.8), depth=mm(2.2), segments=20,
                       center_xyz=(0.0, cap_y, 0.0), rot_euler=(math.pi * 0.5, 0.0, 0.0), mat_idx=1)
        _add_cyl_to_bm(bm, radius=mm(2.2), depth=mm(2.4), segments=14,
                       center_xyz=(0.0, cap_y + mm(1.4) * forward_sign, 0.0), rot_euler=(math.pi * 0.5, 0.0, 0.0), mat_idx=4)
    else:
        # White nylon retaining strap over motor
        _add_box_to_bm(bm, (mm(20.6), mm(5.5), mm(20.6)), (0.0, mot_cy - mm(4.0) * forward_sign, 0.0), mat_idx=2, bevel=mm(0.5))
        # End cap on front of DC motor
        _add_cyl_to_bm(bm, radius=mm(9.2), depth=mm(2.5), segments=20,
                       center_xyz=(0.0, mot_cy + (mot_len * 0.5 + mm(0.8)) * forward_sign, 0.0),
                       rot_euler=(math.pi * 0.5, 0.0, 0.0), mat_idx=2)

    # Two brass solder terminals
    for tz in (-mm(4.5), mm(4.5)):
        _add_box_to_bm(bm, (mm(2.5), mm(4.5), mm(1.0)),
                       (0.0, mot_cy + (mot_len * 0.5 + mm(3.2)) * forward_sign, tz), mat_idx=3)

    mat_list = [mats["motor_yellow"], mats["metal_steel"], mats["motor_white"], mats["metal_gold"]]
    if black_strap:
        mat_list.append(mats["ic_dark"])
    return _finalize_bm_object(
        bm, name, mat_list,
        collection, smooth=False
    )


# ---------------------------------------------------------------------------
# 3. Underside Ball Caster (Steel housing + chrome ball)
# ---------------------------------------------------------------------------
def build_swivel_caster(
    name: str,
    collection: bpy.types.Collection,
    mats: dict[str, bpy.types.Material],
    total_height: float = 0.022,
) -> bpy.types.Object:
    """
    Build a compact metal ball caster.
    Origin (0, 0, 0) is at the top mounting plate; bottom of ball reaches Z = -total_height.
    """
    bm = bmesh.new()
    # Mats: 0 = metal_steel, 1 = motor_white

    # Top mounting flange (oval/rounded plate)
    _add_box_to_bm(bm, (mm(22.0), mm(16.0), mm(2.2)), (0.0, 0.0, -mm(1.1)), mat_idx=0, bevel=mm(0.6))

    # Cylindrical shroud cup
    cup_h = max(mm(8.0), total_height - mm(9.0))
    _add_cyl_to_bm(bm, radius=mm(8.5), depth=cup_h, segments=20,
                   center_xyz=(0.0, 0.0, -mm(2.2) - cup_h * 0.5), mat_idx=0)

    # Steel/chrome ball resting at bottom
    ball_r = mm(6.5)
    ball_cz = -total_height + ball_r
    m = Matrix.Translation((0.0, 0.0, ball_cz))
    ret = bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=ball_r, matrix=m)
    faces = list({f for v in ret["verts"] for f in v.link_faces})
    _assign_mat_to_bm_faces(faces, 0)

    return _finalize_bm_object(bm, name, [mats["metal_steel"], mats["motor_white"]], collection, smooth=False)


# ---------------------------------------------------------------------------
# 4. Arduino Nano + Blue I/O Expansion Shield (Detailed Electronics Stack)
# ---------------------------------------------------------------------------
def build_arduino_nano_shield(
    name: str,
    collection: bpy.types.Collection,
    mats: dict[str, bpy.types.Material],
) -> bpy.types.Object:
    """
    Build an Arduino Nano seated on a dark-blue I/O expansion shield with:
      - Dark blue shield PCB (53mm x 42mm x 1.6mm) + 4 brass/steel standoffs
      - Black & red 3-pin header blocks (matching the poster's red/black top accents)
      - Blue 2-pin screw terminal block on the right side
      - Arduino Nano PCB on top with Mini-USB silver port, ATmega328P IC, reset button, LEDs
    Origin (0, 0, 0) is at the bottom center of the standoffs (rests directly on top of chassis).
    """
    bm = bmesh.new()
    # Material indices:
    # 0: pcb_blue, 1: pcb_nano, 2: header_black, 3: header_red,
    # 4: terminal_blue, 5: metal_steel, 6: metal_gold, 7: ic_dark,
    # 8: led_green, 9: led_red, 10: button_white

    standoff_h = mm(4.0)
    pcb_w = mm(54.0)   # X
    pcb_l = mm(57.0)   # Y
    pcb_t = mm(1.6)
    pcb_z = standoff_h + pcb_t * 0.5

    # 1) 4 corner metal standoffs
    for sx in (-pcb_w * 0.43, pcb_w * 0.43):
        for sy in (-pcb_l * 0.43, pcb_l * 0.43):
            _add_cyl_to_bm(bm, radius=mm(2.2), depth=standoff_h, segments=6,
                           center_xyz=(sx, sy, standoff_h * 0.5), mat_idx=5)

    # 2) Dark blue expansion shield PCB (54 x 57 x 1.6 mm) + 4 corner M3 mounting screws
    _add_box_to_bm(bm, (pcb_w, pcb_l, pcb_t), (0.0, 0.0, pcb_z), mat_idx=0, bevel=mm(0.3))
    pcb_top = standoff_h + pcb_t
    for sx in (-pcb_w * 0.43, pcb_w * 0.43):
        for sy in (-pcb_l * 0.43, pcb_l * 0.43):
            add_m3_screw_to_bm(bm, (sx, sy, pcb_top), mat_idx=5, slot_mat_idx=2, countersunk=True)

    # 2b) Rear-right silver slide power switch (right behind the right blue KF301 terminal)
    sw_x, sw_y = pcb_w * 0.5 - mm(7.5), -pcb_l * 0.5 + mm(4.2)
    _add_box_to_bm(bm, (mm(4.5), mm(8.0), mm(3.6)),
                   (sw_x, sw_y, pcb_top + mm(1.8)), mat_idx=5, bevel=mm(0.15))
    _add_box_to_bm(bm, (mm(2.0), mm(2.6), mm(2.6)),
                   (sw_x, sw_y - mm(1.0), pcb_top + mm(4.6)), mat_idx=7)

    # 3) Symmetric Left (-X) & Right (+X) Blue 2-pin KF301 motor screw terminals (photorealistic!)
    for side in (-1, 1):
        tx = side * (pcb_w * 0.5 - mm(5.0))
        add_kf301_terminal_to_bm(
            bm, (tx, -pcb_l * 0.5 + mm(10.0), pcb_top),
            pins=2, axis="Y", face_dir=side, mat_body=4, mat_metal=5, mat_dark=2
        )

    # 4b) Rear-center Blue 2-pin KF301 battery power screw terminal (facing rearward -Y behind Nano Mini-USB)
    add_kf301_terminal_to_bm(
        bm, (mm(8.5), -pcb_l * 0.5 + mm(4.2), pcb_top),
        pins=2, axis="X", face_dir=-1, mat_body=4, mat_metal=5, mat_dark=2
    )

    # 5) Exact Red Mini L298N / MX1508 Dual Motor Driver (24.5 x 21.0 x 1.6 mm) on LEFT side (-X),
    #    matched 1:1 to user's CAD reference (2 rear silver SMD caps, central SOIC-16 IC w/ 2x8 legs,
    #    left 4+2 solder pads, right 4 solder pads, rear-right SMD diode/resistor)
    drv_x, drv_y = -mm(11.5), mm(2.5)
    drv_w, drv_l = mm(24.5), mm(21.0)
    drv_z = pcb_top + mm(9.2)
    drv_top = drv_z + mm(0.8)
    _add_box_to_bm(bm, (drv_w, drv_l, mm(1.6)), (drv_x, drv_y, drv_z), mat_idx=3, bevel=mm(0.25))

    # Dual black female header sockets + downward silver pins supporting the red mini motor driver
    for px in (drv_x - mm(8.0), drv_x + mm(8.0)):
        _add_box_to_bm(bm, (mm(2.5), mm(15.0), mm(8.4)), (px, drv_y + mm(1.5), pcb_top + mm(4.2)), mat_idx=2, bevel=mm(0.15))

    # 2 side-by-side silver SMD aluminum electrolytic capacitors along the rear (-Y) edge of the mini driver
    add_elec_cap_to_bm(bm, (drv_x - mm(3.4), drv_y - mm(6.2), drv_top), radius=mm(2.9), height=mm(6.0), mat_metal=5, mat_dark=7)
    add_elec_cap_to_bm(bm, (drv_x + mm(3.0), drv_y - mm(6.2), drv_top), radius=mm(2.9), height=mm(6.0), mat_metal=5, mat_dark=7)

    # 2 tiny SMD resistor/diode chips at rear-right corner beside 2nd capacitor
    _add_box_to_bm(bm, (mm(1.6), mm(2.8), mm(1.1)), (drv_x + mm(7.8), drv_y - mm(6.8), drv_top + mm(0.55)), mat_idx=9)
    _add_box_to_bm(bm, (mm(1.8), mm(2.8), mm(1.1)), (drv_x + mm(10.2), drv_y - mm(6.8), drv_top + mm(0.55)), mat_idx=7)

    # Central black SOIC-16 motor driver IC (4.4 x 10.2 x 1.5 mm) + 2x8 silver gull-wing legs
    ic_y = drv_y + mm(3.2)
    _add_box_to_bm(bm, (mm(4.4), mm(10.2), mm(1.5)), (drv_x, ic_y, drv_top + mm(0.75)), mat_idx=7, bevel=mm(0.15))
    for li in range(8):
        ly = ic_y - mm(4.45) + li * mm(1.27)
        for side in (-1, 1):
            _add_box_to_bm(bm, (mm(1.4), mm(0.45), mm(0.5)), (drv_x + side * mm(2.6), ly, drv_top + mm(0.25)), mat_idx=5)

    # Left column (-X): 4 signal solder pads (IN1..IN4) + 2 power solder pads (+, -) at rear-left
    for i in range(4):
        py = drv_y + mm(0.2) + i * mm(2.54)
        _add_cyl_to_bm(bm, radius=mm(0.75), depth=mm(0.9), segments=10, center_xyz=(drv_x - mm(7.6), py, drv_top + mm(0.35)), mat_idx=5)
    for py in (drv_y - mm(7.6), drv_y - mm(5.06)):
        _add_cyl_to_bm(bm, radius=mm(0.75), depth=mm(0.9), segments=10, center_xyz=(drv_x - mm(9.8), py, drv_top + mm(0.35)), mat_idx=5)

    # Right column (+X): 4 motor output solder pads (MOTOR-A / MOTOR-B)
    for i in range(4):
        py = drv_y + mm(0.2) + i * mm(2.54)
        _add_cyl_to_bm(bm, radius=mm(0.75), depth=mm(0.9), segments=10, center_xyz=(drv_x + mm(7.6), py, drv_top + mm(0.35)), mat_idx=5)

    # 5b) Silver cylindrical electrolytic capacitor on shield behind red driver (between driver & left blue terminal)
    add_elec_cap_to_bm(bm, (-mm(19.0), -mm(10.5), pcb_top), radius=mm(3.1), height=mm(8.0), mat_metal=5, mat_dark=7)

    # 5c) Square tactile START pushbutton (silver bezel + round black plunger) at front-left
    btn_x, btn_y = -mm(21.5), mm(21.0)
    _add_box_to_bm(bm, (mm(6.0), mm(6.0), mm(3.4)),
                   (btn_x, btn_y, pcb_top + mm(1.7)), mat_idx=5, bevel=mm(0.2))
    _add_cyl_to_bm(bm, radius=mm(1.6), depth=mm(1.6), segments=14,
                   center_xyz=(btn_x, btn_y, pcb_top + mm(4.0)), mat_idx=7)

    # 6) Front upright male pin header strip (3x12 metallic male pins on black base at +Y front edge)
    hdr_y = pcb_l * 0.5 - mm(4.5)
    _add_box_to_bm(bm, (mm(32.5), mm(7.8), mm(2.6)),
                   (mm(4.5), hdr_y, pcb_top + mm(1.3)), mat_idx=2, bevel=mm(0.15))
    for col in range(12):
        px = -mm(9.5) + col * mm(2.54)
        for row in (-1, 0, 1):
            py = hdr_y + row * mm(2.54)
            _add_box_to_bm(bm, (mm(0.62), mm(0.62), mm(7.4)),
                           (px, py, pcb_top + mm(4.8)), mat_idx=6)

    # Compact 2x3 (6-pin) upright male pin header block at front-right corner (+X), leaving middle margin clean
    r_hdr_x, r_hdr_y = pcb_w * 0.5 - mm(4.8), mm(14.5)
    _add_box_to_bm(bm, (mm(5.0), mm(7.6), mm(2.6)),
                   (r_hdr_x, r_hdr_y, pcb_top + mm(1.3)), mat_idx=2, bevel=mm(0.15))
    for rx in (-mm(1.27), mm(1.27)):
        for ry in (-mm(2.54), 0.0, mm(2.54)):
            _add_box_to_bm(bm, (mm(0.62), mm(0.62), mm(7.4)),
                           (r_hdr_x + rx, r_hdr_y + ry, pcb_top + mm(4.8)), mat_idx=6)

    # 7) Hyper-Detailed Arduino Nano V3 (45 x 18 mm) seated in dual black female header sockets on RIGHT-center (+X)
    nano_x = mm(9.5)
    nano_y = mm(3.0)
    socket_h = mm(7.5)
    add_arduino_nano_v3_to_bm(
        bm,
        center_xyz=(nano_x, nano_y, pcb_top),
        rot_z=0.0,
        socket_h=socket_h,
        mat_pcb=1,
        mat_dark=2,
        mat_ic=7,
        mat_silver=5,
        mat_gold=6,
        mat_white=10,
        mat_led_g=8,
        mat_led_r=9,
    )

    # 8) Vertical slanted HC-05 Bluetooth module plugged upright at REAR-LEFT (-X, -Y) behind red driver
    #    Green RF daughterboard + gold antenna face FORWARD (+Y), flat blue back faces REARWARD (-Y)
    bt_x, bt_y = -mm(10.5), -pcb_l * 0.5 + mm(5.5)
    # 6-pin black female socket on shield
    _add_box_to_bm(bm, (mm(15.6), mm(2.8), mm(7.5)),
                   (bt_x, bt_y, pcb_top + mm(3.75)), mat_idx=2)
    # Slanted upright HC-05 body (tilted 8 deg backward along -Y)
    bt_pivot = Matrix.Translation((bt_x, bt_y, pcb_top + mm(7.5))) @ Matrix.Rotation(math.radians(-8.0), 4, "X")

    def _add_bt_part(size_xyz, local_pos, mat_i):
        m_part = (
            bt_pivot
            @ Matrix.Translation(local_pos)
            @ Matrix.Diagonal((size_xyz[0], size_xyz[1], size_xyz[2], 1.0))
        )
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m_part)
        _assign_mat_to_bm_faces(list({f for v in ret["verts"] for f in v.link_faces}), mat_i)

    # 6 silver male pins connecting into socket
    for i in range(6):
        px = -mm(6.35) + i * mm(2.54)
        _add_bt_part((mm(0.6), mm(0.6), mm(5.0)), (px, 0.0, mm(2.0)), 5)
    # Blue HC-05 carrier PCB (16 x 1.6 x 36 mm tall)
    _add_bt_part((mm(16.0), mm(1.6), mm(36.0)), (0.0, 0.0, mm(22.0)), 1)
    # Green wireless daughterboard on front (+Y) face
    _add_bt_part((mm(13.0), mm(1.0), mm(26.0)), (0.0, mm(1.1), mm(26.0)), 11)
    # Gold meander PCB antenna strips at top of HC-05
    for az in (mm(35.0), mm(37.0), mm(38.8)):
        _add_bt_part((mm(10.5), mm(0.4), mm(0.9)), (0.0, mm(1.65), az), 6)
    # Black CSR RF chip + silver crystal + tiny pair button + status LEDs
    _add_bt_part((mm(5.5), mm(0.9), mm(5.5)), (-mm(1.5), mm(1.8), mm(24.0)), 7)
    _add_bt_part((mm(3.0), mm(0.8), mm(2.2)), (mm(3.2), mm(1.75), mm(27.0)), 5)
    _add_bt_part((mm(2.6), mm(1.0), mm(2.6)), (mm(4.8), mm(1.3), mm(9.5)), 5)
    _add_bt_part((mm(1.6), mm(0.9), mm(1.4)), (-mm(4.0), mm(1.3), mm(9.5)), 9)

    pcb_green = get_or_create_material("MAT_PCB_Green_BT", "#0E6B3A", metallic=0.05, roughness=0.35)
    mat_list = [
        mats["pcb_blue"], mats["pcb_nano"], mats["header_black"], mats["header_red"],
        mats["terminal_blue"], mats["metal_steel"], mats["metal_gold"], mats["ic_dark"],
        mats["led_green"], mats["led_red"], mats["button_white"], pcb_green,
    ]
    return _finalize_bm_object(bm, name, mat_list, collection, smooth=False)


# ---------------------------------------------------------------------------
# 5. Curved Jumper / Motor Wire (smooth tube mesh from 3D control points)
# ---------------------------------------------------------------------------
def build_wire_mesh(
    name: str,
    points: list[tuple[float, float, float]],
    material: bpy.types.Material,
    collection: bpy.types.Collection,
    radius: float = 0.00095,
    resolution: int = 12,
) -> bpy.types.Object:
    """Create a smooth curved insulated wire mesh from a list of 3D control points."""
    curve_data = bpy.data.curves.new(name + "_Curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = radius
    curve_data.bevel_resolution = 4
    curve_data.resolution_u = resolution

    spline = curve_data.splines.new("NURBS")
    spline.points.add(len(points) - 1)
    for idx, (x, y, z) in enumerate(points):
        spline.points[idx].co = (x, y, z, 1.0)
    spline.use_endpoint_u = True
    spline.order_u = min(4, len(points))

    curve_obj = bpy.data.objects.new(name + "_TmpCurve", curve_data)
    collection.objects.link(curve_obj)

    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = curve_obj.evaluated_get(depsgraph)
    mesh = bpy.data.meshes.new_from_object(eval_obj)
    mesh.name = name + "_Mesh"
    mesh.materials.append(material)

    # Clean up temporary curve object & data
    bpy.data.objects.remove(curve_obj, do_unlink=True)
    bpy.data.curves.remove(curve_data, do_unlink=True)

    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    return obj


# ---------------------------------------------------------------------------
# 6. M3 Pan-Head Screw
# ---------------------------------------------------------------------------
def add_m3_screw_to_bm(
    bm: bmesh.types.BMesh,
    center_xyz: tuple[float, float, float],
    mat_idx: int = 1,
    slot_mat_idx: int = 2,
    countersunk: bool = False,
    radius: float = 2.25e-3,
):
    """Add a realistic M3 Phillips screw (domed pan-head or flush countersunk) with crisp '+' cross slot."""
    cx, cy, cz = center_xyz
    R = radius
    k = R / 2.25e-3  # scale factor relative to the 2.25 mm reference head
    if countersunk:
        # (r, z) in mm: chamfered flat head, shallow crown, recessed crater
        prof = [(2.25, 0.0), (2.25, 0.25), (2.05, 0.45), (1.6, 0.55), (1.25, 0.50), (0.95, 0.32)]
        floor_r = 0.95
    else:
        # stepped chamfered rim + slightly domed crown + deep crater
        prof = [(2.25, 0.0), (2.25, 0.55), (2.05, 0.80), (1.75, 1.00), (1.35, 1.08), (1.05, 0.95), (1.05, 0.45)]
        floor_r = 1.05
    prof = [(r * k * 1e-3, z * k * 1e-3) for r, z in prof]
    segs = 20
    rings = []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        rings.append([bm.verts.new((cx + r * ca, cy + r * sa, cz + z)) for r, z in prof])
    for i in range(segs):
        r0, r1 = rings[i], rings[(i + 1) % segs]
        for j in range(len(prof) - 1):
            try:
                bm.faces.new((r0[j], r1[j], r1[j + 1], r0[j + 1])).material_index = mat_idx
            except ValueError:
                pass
    try:
        bm.faces.new([rg[-1] for rg in reversed(rings)]).material_index = mat_idx  # crater floor
        bm.faces.new([rg[0] for rg in rings]).material_index = mat_idx  # underside
    except ValueError:
        pass
    # Narrow dark Phillips '+' nestled inside the crater (below crown top)
    fz = cz + prof[-1][1] + 0.03e-3 * k
    arm = floor_r * k * 1e-3 * 1.64
    w = 0.38e-3 * k
    _add_box_to_bm(bm, (arm, w, 0.06e-3 * k), (cx, cy, fz), mat_idx=slot_mat_idx)
    _add_box_to_bm(bm, (w, arm, 0.06e-3 * k), (cx, cy, fz), mat_idx=slot_mat_idx)


# ---------------------------------------------------------------------------
# 7. KF301 2/3-pin 5.08 mm screw terminal block (blue)
# ---------------------------------------------------------------------------
def add_kf301_terminal_to_bm(
    bm: bmesh.types.BMesh,
    center_xyz: tuple[float, float, float],
    pins: int = 2,
    axis: str = "Y",
    face_dir: int = 1,
    mat_body: int = 0,
    mat_metal: int = 1,
    mat_dark: int = 2,
):
    """KF301 terminal: center_xyz = footprint center at board top (z = bottom of body).
    `axis` = direction of the pin row ('X' or 'Y'); wire entries face along the other horizontal
    axis, toward `face_dir` (+1/-1). Mat args are material-slot indices in the target mesh."""
    cx, cy, cz = center_xyz
    pitch, depth, H = mm(5.08), mm(7.6), mm(10.0)
    length = pitch * pins
    wall, slab_h = mm(1.0), mm(6.2)

    def box(su, sv, h, u, v, z0, mat, bevel=0.0):
        # u along pin row, v toward front (face_dir), z0 = bottom of box
        sv_, vv = sv, v * face_dir
        if axis.upper() == "Y":
            size, c = (sv_, su, h), (cx + vv, cy + u, cz + z0 + h * 0.5)
        else:
            size, c = (su, sv_, h), (cx + u, cy + vv, cz + z0 + h * 0.5)
        _add_box_to_bm(bm, size, c, mat_idx=mat, bevel=bevel)

    # Base slab (floor of the screw wells) + rear wall + end walls + chamfered dividers
    box(length, depth, slab_h, 0, 0, 0, mat_body, bevel=mm(0.3))
    box(length, wall * 1.6, H, 0, -depth / 2 + wall * 0.8, 0, mat_body, bevel=mm(0.35))
    for i in range(pins + 1):
        u = -length / 2 + i * pitch
        t = wall if i in (0, pins) else wall * 0.8
        ue = u + (t / 2 if i == 0 else -t / 2 if i == pins else 0.0)
        box(t, depth, H, ue, 0, 0, mat_body, bevel=mm(0.3))
    for i in range(pins):
        u = -length / 2 + (i + 0.5) * pitch
        v_well = -depth * 0.08
        # Recessed circular screw well: dark cavity ring floor + steel clamp screw inside it
        _add_cyl_to_bm(bm, radius=mm(2.45), depth=mm(0.2), segments=20,
                       center_xyz=_tw(cx, cy, cz, axis, face_dir, u, v_well, slab_h + mm(0.12)),
                       mat_idx=mat_dark)
        add_m3_screw_to_bm(bm, _tw(cx, cy, cz, axis, face_dir, u, v_well, slab_h + mm(0.2)),
                           mat_idx=mat_metal, slot_mat_idx=mat_dark, radius=mm(2.1))
        # Front wall pieces framing the wire-entry tunnel (z 2.0..5.2 mm)
        fv = depth / 2 - wall * 0.5
        box(pitch - wall, wall, mm(2.0), u, fv, 0, mat_body, bevel=mm(0.2))
        box(pitch - wall, wall, H - mm(5.2) - mm(1.8), u, fv, mm(5.2), mat_body, bevel=mm(0.3))
        # Dark recessed tunnel backing + slightly angled inner shadow plate + metal clamp plate
        box(pitch - wall * 1.6, mm(0.4), mm(3.2), u, fv - mm(0.5), mm(2.0), mat_dark)
        box(pitch - wall * 1.6, mm(0.3), mm(1.0), u, fv - mm(1.3), mm(2.6), mat_metal)


def _tw(cx, cy, cz, axis, face_dir, u, v, z):
    """Terminal-local (u along row, v toward front, z up) -> world xyz."""
    v *= face_dir
    if axis.upper() == "Y":
        return (cx + v, cy + u, cz + z)
    return (cx + u, cy + v, cz + z)


# ---------------------------------------------------------------------------
# 8. SMD aluminum electrolytic capacitor
# ---------------------------------------------------------------------------
def add_elec_cap_to_bm(
    bm: bmesh.types.BMesh,
    center_xyz: tuple[float, float, float],
    radius: float,
    height: float,
    mat_metal: int = 1,
    mat_dark: int = 2,
):
    """SMD aluminium can: dark base plate, chamfered rim, recessed top ring, K-vent score,
    and a thin black D-polarity arc. center_xyz = bottom center on the board."""
    cx, cy, cz = center_xyz
    R, H = radius, height
    base_h = H * 0.12
    _add_box_to_bm(bm, (R * 2.1, R * 2.1, base_h), (cx, cy, cz + base_h * 0.5), mat_idx=mat_dark, bevel=R * 0.08)
    z0 = cz + base_h
    h = H - base_h
    prof = [(R * 0.97, 0.0), (R, h * 0.04), (R, h * 0.90), (R * 0.95, h * 0.97), (R * 0.88, h),
            (R * 0.80, h * 0.96), (R * 0.74, h * 0.955)]
    segs = 32
    rings = []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        rings.append([bm.verts.new((cx + r * ca, cy + r * sa, z0 + z)) for r, z in prof])
    for i in range(segs):
        r0, r1 = rings[i], rings[(i + 1) % segs]
        for j in range(len(prof) - 1):
            try:
                bm.faces.new((r0[j], r1[j], r1[j + 1], r0[j + 1])).material_index = mat_metal
            except ValueError:
                pass
    try:
        bm.faces.new([rg[-1] for rg in reversed(rings)]).material_index = mat_metal
        bm.faces.new([rg[0] for rg in rings]).material_index = mat_metal
    except ValueError:
        pass
    fz = z0 + prof[-1][1]
    # Stamped K-vent cross score (thin, shallow)
    sw = R * 0.05
    _add_box_to_bm(bm, (R * 1.0, sw, h * 0.01), (cx, cy, fz + h * 0.004), mat_idx=mat_dark)
    _add_box_to_bm(bm, (sw, R * 1.0, h * 0.01), (cx, cy, fz + h * 0.004), mat_idx=mat_dark)
    # Thin black D-polarity band: arc segment on the -X side between r=0.80R..0.93R
    seg_n = 8
    a0, a1 = math.radians(150), math.radians(210)
    zt = z0 + h * 0.97
    ri, ro = R * 0.81, R * 0.94
    inner = []
    outer = []
    for s in range(seg_n + 1):
        a = a0 + (a1 - a0) * s / seg_n
        inner.append(bm.verts.new((cx + ri * math.cos(a), cy + ri * math.sin(a), zt + h * 0.003)))
        outer.append(bm.verts.new((cx + ro * math.cos(a), cy + ro * math.sin(a), zt + h * 0.003)))
    for s in range(seg_n):
        try:
            bm.faces.new((inner[s], outer[s], outer[s + 1], inner[s + 1])).material_index = mat_dark
        except ValueError:
            pass


# ---------------------------------------------------------------------------
# 9. Hyper-Detailed Arduino Nano V3 (shared by SoccerBot & Mega Sumo)
# ---------------------------------------------------------------------------
def add_arduino_nano_v3_to_bm(
    bm: bmesh.types.BMesh,
    center_xyz: tuple[float, float, float],
    rot_z: float = 0.0,
    socket_h: float = 0.0072,
    mat_pcb: int = 1,
    mat_dark: int = 2,
    mat_ic: int = 7,
    mat_silver: int = 5,
    mat_gold: int = 6,
    mat_white: int = 10,
    mat_led_g: int = 8,
    mat_led_r: int = 9,
):
    """
    Build a high-detail 3D Arduino Nano V3 (18 x 45 x 1.6 mm) seated on dual black female sockets.
    Local orientation before `rot_z`:
      - Width 18 mm along X, Length 45 mm along Y
      - Mini-USB B connector at -Y end (facing -Y)
      - 2x3 ICSP gold pin header at +Y end
      - Pass rot_z=0.0 for vertical (USB at -Y), rot_z=+math.pi*0.5 for horizontal (USB at +X).
    `center_xyz` = center of footprint on the host shield top (z = bottom of female sockets).
    """
    cx, cy, cz = center_xyz
    m_base = Matrix.Translation((cx, cy, cz)) @ Matrix.Rotation(rot_z, 4, "Z")

    def lbox(sx, sy, sz, lx, ly, lz, mat, rot_local_z=0.0):
        m = m_base @ Matrix.Translation((lx, ly, lz))
        if rot_local_z:
            m = m @ Matrix.Rotation(rot_local_z, 4, "Z")
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m @ Matrix.Diagonal((sx, sy, sz, 1.0)))
        _assign_mat_to_bm_faces(list({f for v in ret["verts"] for f in v.link_faces}), mat)

    def lcone(r1, r2, depth, segs, lx, ly, lz, mat, rot_local=None):
        m = m_base @ Matrix.Translation((lx, ly, lz))
        if rot_local is not None:
            m = m @ rot_local
        ret = bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=m
        )
        _assign_mat_to_bm_faces(list({f for v in ret["verts"] for f in v.link_faces}), mat)

    nano_w, nano_l, pcb_t = mm(18.0), mm(45.0), mm(1.6)
    z_pcb_c = socket_h + pcb_t * 0.5
    z_top = socket_h + pcb_t

    # 1) Dual 15-pin black female header sockets underneath + gold pin stubs peeking between socket & PCB
    if socket_h > mm(0.5):
        for sx in (-mm(7.62), mm(7.62)):
            lbox(mm(2.6), mm(38.6), socket_h - mm(0.4), sx, 0.0, (socket_h - mm(0.4)) * 0.5, mat_dark)
            # Subtle pin-row ribs along outside of sockets
            for i in range(15):
                py = -mm(17.78) + i * mm(2.54)
                lbox(mm(0.62), mm(0.62), mm(1.2), sx, py, socket_h - mm(0.2), mat_gold)

    # 2) Blue Nano V3 PCB (chamfered corners via beveled box in local space)
    lbox(nano_w, nano_l, pcb_t, 0.0, 0.0, z_pcb_c, mat_pcb)
    # Thin white silkscreen edge trim lines & subtle pin-label ticks along both sides
    for sx_tick in (-mm(5.65), mm(5.65)):
        for i in range(15):
            py = -mm(17.78) + i * mm(2.54)
            lbox(mm(1.25), mm(0.42), mm(0.08), sx_tick, py, z_top + mm(0.04), mat_white)

    # 3) 2x15 Conical silver solder fillets + protruding gold square pin tips on top of PCB
    for i in range(15):
        py = -mm(17.78) + i * mm(2.54)
        for sx in (-mm(7.62), mm(7.62)):
            lcone(mm(0.82), mm(0.42), mm(0.72), 10, sx, py, z_top + mm(0.36), mat_silver)
            lbox(mm(0.58), mm(0.58), mm(1.05), sx, py, z_top + mm(0.55), mat_gold)

    # 4) Hyper-detailed Mini-USB B Connector at -Y end (y = -18.8 mm, facing -Y)
    usb_y = -nano_l * 0.5 + mm(3.7)
    usb_w, usb_l, usb_h = mm(7.7), mm(9.1), mm(3.9)
    # Main brushed-metal shell
    lbox(usb_w, usb_l, usb_h, 0.0, usb_y, z_top + usb_h * 0.5, mat_silver)
    # Slightly raised front flange bezel framing the -Y port mouth
    lbox(usb_w + mm(0.35), mm(0.75), usb_h + mm(0.25), 0.0, usb_y - usb_l * 0.5 + mm(0.35), z_top + usb_h * 0.5, mat_silver)
    # Recessed dark trapezoid-style USB cavity on -Y front face
    lbox(mm(6.5), mm(1.2), mm(2.5), 0.0, usb_y - usb_l * 0.5 + mm(0.15), z_top + mm(2.05), mat_ic)
    lbox(mm(5.1), mm(1.2), mm(0.95), 0.0, usb_y - usb_l * 0.5 + mm(0.15), z_top + mm(0.95), mat_ic)
    # Inner black contact tongue + 5 tiny gold USB pins inside port opening
    lbox(mm(4.2), mm(1.4), mm(0.72), 0.0, usb_y - usb_l * 0.5 + mm(0.25), z_top + mm(2.05), mat_dark)
    for pi in range(5):
        px = -mm(1.6) + pi * mm(0.8)
        lbox(mm(0.28), mm(1.1), mm(0.18), px, usb_y - usb_l * 0.5 + mm(0.2), z_top + mm(2.45), mat_gold)
    # Signature stamped top shell spring-tab cutouts (the T/U dark slots on top of Mini-USB shield)
    lbox(mm(2.2), mm(0.55), mm(0.16), 0.0, usb_y + mm(1.9), z_top + usb_h + mm(0.05), mat_ic)
    lbox(mm(0.55), mm(2.4), mm(0.16), 0.0, usb_y + mm(0.7), z_top + usb_h + mm(0.05), mat_ic)
    for sx_slot in (-mm(2.0), mm(2.0)):
        lbox(mm(0.55), mm(2.8), mm(0.16), sx_slot, usb_y - mm(1.3), z_top + usb_h + mm(0.05), mat_ic)
    lbox(mm(4.5), mm(0.55), mm(0.16), 0.0, usb_y - mm(2.7), z_top + usb_h + mm(0.05), mat_ic)
    # 4 side-mounting silver solder anchor fillets on PCB flanks of Mini-USB
    for sx_pad in (-mm(4.4), mm(4.4)):
        for sy_pad in (usb_y - mm(2.2), usb_y + mm(2.4)):
            lbox(mm(1.3), mm(1.6), mm(0.55), sx_pad, sy_pad, z_top + mm(0.27), mat_silver)

    # 5) 45-deg ATmega328P TQFP-32 Microcontroller (y = -4.5 mm) + 32 gull-wing legs + Pin-1 dimple
    ic_y = -mm(4.5)
    m_ic_local = Matrix.Translation((0.0, ic_y, z_top + mm(0.62))) @ Matrix.Rotation(math.pi * 0.25, 4, "Z")
    # Main black QFP body + subtle beveled top cap
    ret_ic = bmesh.ops.create_cube(bm, size=1.0, matrix=m_base @ m_ic_local @ Matrix.Diagonal((mm(7.0), mm(7.0), mm(1.1), 1.0)))
    _assign_mat_to_bm_faces(list({f for v in ret_ic["verts"] for f in v.link_faces}), mat_ic)
    ret_cap = bmesh.ops.create_cube(bm, size=1.0, matrix=m_base @ m_ic_local @ Matrix.Translation((0.0, 0.0, mm(0.58))) @ Matrix.Diagonal((mm(6.4), mm(6.4), mm(0.12), 1.0)))
    _assign_mat_to_bm_faces(list({f for v in ret_cap["verts"] for f in v.link_faces}), mat_dark)
    # Pin-1 laser orientation dot on one corner of ATmega328P
    lcone(mm(0.45), mm(0.45), mm(0.1), 10, 0.0, ic_y - mm(3.3), z_top + mm(1.24), mat_silver)
    # 4x8 silver TQFP-32 gull-wing pins (shoulder + bent foot landing on PCB)
    for edge_rot in (0.0, math.pi * 0.5, math.pi, math.pi * 1.5):
        m_edge = m_base @ m_ic_local @ Matrix.Rotation(edge_rot, 4, "Z")
        for pi in range(8):
            off = -mm(2.8) + pi * mm(0.8)
            # Horizontal upper shoulder
            ret_s = bmesh.ops.create_cube(
                bm, size=1.0,
                matrix=m_edge @ Matrix.Translation((mm(3.85), off, -mm(0.15))) @ Matrix.Diagonal((mm(0.85), mm(0.34), mm(0.24), 1.0)),
            )
            _assign_mat_to_bm_faces(list({f for v in ret_s["verts"] for f in v.link_faces}), mat_silver)
            # Stepped lower foot pad on PCB
            ret_f = bmesh.ops.create_cube(
                bm, size=1.0,
                matrix=m_edge @ Matrix.Translation((mm(4.35), off, -mm(0.44))) @ Matrix.Diagonal((mm(0.75), mm(0.36), mm(0.34), 1.0)),
            )
            _assign_mat_to_bm_faces(list({f for v in ret_f["verts"] for f in v.link_faces}), mat_silver)

    # 6) 16 MHz Quartz Crystal SMD Metallic Can (beside ATmega328P, x=-4.0, y=+1.6)
    lbox(mm(1.55), mm(3.35), mm(0.22), -mm(4.0), mm(1.6), z_top + mm(0.11), mat_dark)
    lbox(mm(1.4), mm(3.1), mm(0.82), -mm(4.0), mm(1.6), z_top + mm(0.58), mat_silver)
    for cy_pad in (mm(0.1), mm(3.1)):
        lbox(mm(1.5), mm(0.55), mm(0.35), -mm(4.0), cy_pad, z_top + mm(0.18), mat_silver)

    # 2 tiny 0603 ceramic decoupling capacitors near MCU & crystal (gold/tan body + silver end-caps)
    for cap_x, cap_y, cap_rot in ((mm(4.2), mm(0.9), 0.0), (mm(4.2), -mm(10.8), 0.0), (-mm(4.0), -mm(10.8), 0.0)):
        lbox(mm(1.0), mm(1.6), mm(0.55), cap_x, cap_y, z_top + mm(0.28), mat_gold, cap_rot)
        for dy_e in (-mm(0.72), mm(0.72)):
            lbox(mm(1.05), mm(0.38), mm(0.58), cap_x, cap_y + dy_e, z_top + mm(0.29), mat_silver, cap_rot)

    # 7) SMD Tactile Reset Switch (y = +4.8 mm): white body + 4 silver gull-wing legs + metal frame + ivory plunger
    sw_y = mm(4.8)
    lbox(mm(4.2), mm(3.2), mm(1.25), 0.0, sw_y, z_top + mm(0.62), mat_white)
    lbox(mm(3.8), mm(2.7), mm(0.22), 0.0, sw_y, z_top + mm(1.32), mat_silver)
    lbox(mm(2.1), mm(1.3), mm(0.72), 0.0, sw_y, z_top + mm(1.72), mat_white)
    # 4 corner silver gull-wing solder legs on tactile switch
    for lx_s in (-mm(2.35), mm(2.35)):
        for ly_s in (sw_y - mm(1.1), sw_y + mm(1.1)):
            lbox(mm(0.85), mm(0.65), mm(0.38), lx_s, ly_s, z_top + mm(0.19), mat_silver)

    # 8) 4 Black 0603 SMD Resistors (with silver end-caps) + 4 White-Body SMD Status LEDs (TX, RX, POW, L)
    for lx, m_led in ((-mm(3.3), mat_led_g), (-mm(1.1), mat_led_r), (mm(1.1), mat_led_g), (mm(3.3), mat_led_r)):
        # Row 1: 0603 SMD resistor (y = +8.8 mm)
        lbox(mm(0.85), mm(1.45), mm(0.45), lx, mm(8.8), z_top + mm(0.22), mat_ic)
        for dy_r in (-mm(0.65), mm(0.65)):
            lbox(mm(0.88), mm(0.34), mm(0.48), lx, mm(8.8) + dy_r, z_top + mm(0.24), mat_silver)
        # Row 2: SMD LED (white ceramic carrier + silver end-pads + glowing colored lens, y = +11.6 mm)
        lbox(mm(1.15), mm(1.85), mm(0.42), lx, mm(11.6), z_top + mm(0.21), mat_white)
        for dy_l in (-mm(0.82), mm(0.82)):
            lbox(mm(1.18), mm(0.32), mm(0.46), lx, mm(11.6) + dy_l, z_top + mm(0.23), mat_silver)
        lbox(mm(0.88), mm(0.95), mm(0.32), lx, mm(11.6), z_top + mm(0.55), m_led)

    # 9) Tall 2x3 ICSP Header at +Y end (3-ribbed black plastic shroud + 6 chamfered GOLD square pins!)
    icsp_y = nano_l * 0.5 - mm(3.3)
    for col_x in (-mm(2.54), 0.0, mm(2.54)):
        lbox(mm(2.38), mm(4.9), mm(2.55), col_x, icsp_y, z_top + mm(1.28), mat_dark)
    for ix in (-mm(2.54), 0.0, mm(2.54)):
        for iy in (-mm(1.27), mm(1.27)):
            lbox(mm(0.64), mm(0.64), mm(6.8), ix, icsp_y + iy, z_top + mm(3.9), mat_gold)
            # Chamfered gold pin tip
            lcone(mm(0.44), mm(0.14), mm(0.65), 4, ix, icsp_y + iy, z_top + mm(7.6), mat_gold,
                  Matrix.Rotation(math.pi * 0.25, 4, "Z"))
