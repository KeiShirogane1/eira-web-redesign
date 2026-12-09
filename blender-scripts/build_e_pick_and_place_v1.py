"""
E-PICK-AND-PLACE V1 (Phase 4) — 100% 1:1 HD Photo-Matched From-Scratch Blender 5.3 Model
Matches all 4 user HD reference photos (Side, Rear, Top, Front):
  - Royal-blue 3D-printed chassis deck (Z=31..35.5mm) with wide rear bumper wing, wheel cutouts,
    flared front deck, and 2 front vertical blue anti-tip stabilizer legs bolted to the nose
  - 2x 65mm x 26mm 5-spoke bright-yellow rim wheels with staggered black rubber treads
  - 2x Underside yellow TT gearmotors + white 3D-printed clamp brackets + 2x industrial gray swivel casters
  - Rear transverse 2x18650 black battery holder with 2x sky-blue Li-ion cells
  - Mid-rear Arduino Uno R3 (USB-B + DC barrel jack facing rear) + Front-left Red L298N motor driver
  - Front-right white 170-point mini breadboard + upright HC-05 Bluetooth module (tilted -10 deg)
  - 4-DOF SG90 Robotic Arm: white base pedestal + blue turntable + shoulder/elbow/wrist SG90 servos
    + underslung gripper SG90 + toothed spur-gear V-pincer jaws
  - Realistic 3-wire Brown/Red/Orange servo ribbons with mini black zip-ties + deck/breadboard jumpers
  - Exports Draco-compressed e-pick-and-place-v1.glb, renders 4 fast EEVEE views, saves standalone
    e-pick-and-place-v1.blend, and assembles all 4 robots side-by-side in erovoutika-robots-lineup.blend!
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import erobot_parts as parts
from erobot_parts import mm

BLEND_OUT = r"d:\.EROVOUTIKA_WEB\blender-scripts\e-pick-and-place-v1.blend"
LINEUP_BLEND_OUT = r"d:\.EROVOUTIKA_WEB\blender-scripts\erovoutika-robots-lineup.blend"
SOCCERBOT_BLEND = r"d:\.EROVOUTIKA_WEB\blender-scripts\e-soccerbot-v1.blend"
SUMO_BLEND = r"d:\.EROVOUTIKA_WEB\blender-scripts\e-mega-sumo-v1.blend"
MAZEBOT_BLEND = r"d:\.EROVOUTIKA_WEB\blender-scripts\e-mazebot-v1.blend"
GLB_OUT = r"d:\.EROVOUTIKA_WEB\landing-page\public\robots\e-pick-and-place-v1.glb"

SIDE_RENDER_OUT = r"C:\Users\VillianInGlasses\.gemini\antigravity\brain\e3e5ecd0-55ce-4e5e-81aa-0fd7ce86ad44\scratch\e_pick_place_v1_side.png"
REAR_RENDER_OUT = r"C:\Users\VillianInGlasses\.gemini\antigravity\brain\e3e5ecd0-55ce-4e5e-81aa-0fd7ce86ad44\scratch\e_pick_place_v1_rear.png"
TOP_RENDER_OUT = r"C:\Users\VillianInGlasses\.gemini\antigravity\brain\e3e5ecd0-55ce-4e5e-81aa-0fd7ce86ad44\scratch\e_pick_place_v1_top.png"
FRONT_RENDER_OUT = r"C:\Users\VillianInGlasses\.gemini\antigravity\brain\e3e5ecd0-55ce-4e5e-81aa-0fd7ce86ad44\scratch\e_pick_place_v1_front.png"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_pickplace_materials() -> dict[str, bpy.types.Material]:
    mats = parts.get_erovoutika_materials()
    mats["royal_blue_pla"] = parts.get_or_create_material(
        "MAT_PP_Royal_Blue_PLA", "#1B4EC8", metallic=0.0, roughness=0.35, coat_weight=0.12, style="pla"
    )
    mats["white_pla"] = parts.get_or_create_material(
        "MAT_PP_White_PLA", "#ECEFF4", metallic=0.0, roughness=0.38, coat_weight=0.08, style="pla"
    )
    mats["breadboard_white"] = parts.get_or_create_material(
        "MAT_PP_Breadboard_White", "#F2F4F7", metallic=0.0, roughness=0.36, style="molded"
    )
    mats["servo_blue"] = parts.get_or_create_material(
        "MAT_PP_Servo_Blue", "#103A96", metallic=0.02, roughness=0.20, coat_weight=0.55, style="molded"
    )
    mats["servo_label"] = parts.get_or_create_material(
        "MAT_PP_Servo_Label", "#E58E1A", metallic=0.0, roughness=0.35
    )
    mats["cell_blue"] = parts.get_or_create_material(
        "MAT_PP_18650_Blue", "#1C78E0", metallic=0.05, roughness=0.24, coat_weight=0.35
    )
    mats["caster_gray"] = parts.get_or_create_material(
        "MAT_PP_Caster_Gray", "#8D929A", metallic=0.0, roughness=0.55, style="rubber"
    )
    mats["pcb_uno"] = parts.get_or_create_material(
        "MAT_PP_Uno_Blue", "#0E4C8A", metallic=0.05, roughness=0.26, coat_weight=0.45, style="solder_mask"
    )
    mats["pcb_bt_green"] = parts.get_or_create_material(
        "MAT_PP_HC05_Green", "#156B34", metallic=0.05, roughness=0.28, coat_weight=0.45, style="solder_mask"
    )
    mats["heatsink_black"] = parts.get_or_create_material(
        "MAT_PP_Heatsink_Black", "#0F1115", metallic=0.72, roughness=0.30, style="brushed"
    )
    mats["wire_orange"] = parts.get_or_create_material("MAT_PP_Wire_Orange", "#F06A18", metallic=0.0, roughness=0.38)
    mats["wire_yellow"] = parts.get_or_create_material("MAT_PP_Wire_Yellow", "#F2C418", metallic=0.0, roughness=0.38)
    mats["wire_brown"] = parts.get_or_create_material("MAT_PP_Wire_Brown", "#5C341D", metallic=0.0, roughness=0.44)
    mats["wire_blue"] = parts.get_or_create_material("MAT_PP_Wire_Blue", "#1E6AE0", metallic=0.0, roughness=0.38)
    mats["wire_purple"] = parts.get_or_create_material("MAT_PP_Wire_Purple", "#7A32C8", metallic=0.0, roughness=0.38)
    mats["wire_white"] = parts.get_or_create_material("MAT_PP_Wire_White", "#ECEFF4", metallic=0.0, roughness=0.40)
    mats["jst_white"] = parts.get_or_create_material("MAT_PP_JST_White", "#ECEEE8", metallic=0.0, roughness=0.38, style="molded")
    return mats


def extrude_2d_polygon(bm: bmesh.types.BMesh, pts_xy: list[tuple[float, float]], z0: float, z1: float, mat_idx: int = 0):
    v_bot = [bm.verts.new((x, y, z0)) for (x, y) in pts_xy]
    v_top = [bm.verts.new((x, y, z1)) for (x, y) in pts_xy]
    n = len(pts_xy)
    faces = [bm.faces.new(list(reversed(v_bot))), bm.faces.new(v_top)]
    for i in range(n):
        j = (i + 1) % n
        faces.append(bm.faces.new((v_bot[i], v_bot[j], v_top[j], v_top[i])))
    for f in faces:
        f.material_index = mat_idx
    bmesh.ops.recalc_face_normals(bm, faces=faces)


# ---------------------------------------------------------------------------
# 1. Royal-Blue Chassis Deck + Front Anti-Tip Legs + White Motor Brackets
# ---------------------------------------------------------------------------
def build_pickplace_chassis(collection: bpy.types.Collection, mats: dict) -> bpy.types.Object:
    # 1) Pure watertight royal-blue deck plate (Z = 31.0..35.5 mm) for EXACT boolean wire pass-through slots
    bm_plate = bmesh.new()
    right_half = [
        (mm(68.0), mm(-88.0)),   # wide rear bumper outer rear corner
        (mm(68.0), mm(-77.0)),   # rear bumper wing front edge
        (mm(45.0), mm(-77.0)),   # step inward for rear wheel cutout
        (mm(45.0), mm(-12.0)),   # front of wheel cutout
        (mm(55.0), mm(-8.0)),    # flare out to mid/front deck
        (mm(55.0), mm(46.0)),    # front-right deck corner
        (mm(46.0), mm(62.0)),    # rounded front corner
        (mm(28.0), mm(72.0)),    # front nose taper
        (mm(12.0), mm(75.0)),    # front nose tip
    ]
    poly_xy = right_half + [(-x, y) for (x, y) in reversed(right_half)]
    extrude_2d_polygon(bm_plate, poly_xy, mm(31.0), mm(35.5), mat_idx=0)

    plate_mesh = bpy.data.meshes.new("PP_Deck_Tmp_Mesh")
    bm_plate.to_mesh(plate_mesh)
    bm_plate.free()
    plate_obj = bpy.data.objects.new("PP_Deck_Tmp", plate_mesh)
    collection.objects.link(plate_obj)

    # Cut 2 real oval motor wire pass-through slots: Left (-35, +6) and Right (+26.5, +4) clearing Uno & Breadboard
    bm_cut = bmesh.new()
    for hx, hy in ((-mm(35.0), mm(6.0)), (mm(26.5), mm(4.0))):
        ret = bmesh.ops.create_cone(bm_cut, cap_ends=True, cap_tris=False, segments=20, radius1=1.0, radius2=1.0, depth=mm(18.0))
        bmesh.ops.scale(bm_cut, vec=(mm(3.2), mm(5.5), 1.0), verts=ret["verts"])
        bmesh.ops.translate(bm_cut, vec=(hx, hy, mm(33.0)), verts=ret["verts"])
    bmesh.ops.recalc_face_normals(bm_cut, faces=bm_cut.faces)
    cut_mesh = bpy.data.meshes.new("PP_Deck_Cut_Mesh")
    bm_cut.to_mesh(cut_mesh)
    bm_cut.free()
    cut_obj = bpy.data.objects.new("PP_Deck_Cut", cut_mesh)
    collection.objects.link(cut_obj)

    mod = plate_obj.modifiers.new(name="Cut_Wire_Slots", type="BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.solver = "EXACT"
    mod.object = cut_obj
    bpy.context.view_layer.update()
    with bpy.context.temp_override(object=plate_obj, active_object=plate_obj, selected_objects=[plate_obj]):
        bpy.ops.object.modifier_apply(modifier=mod.name)

    bm = bmesh.new()
    bm.from_mesh(plate_obj.data)
    for f in bm.faces:
        f.material_index = 0
    bpy.data.objects.remove(cut_obj, do_unlink=True)
    bpy.data.meshes.remove(cut_mesh, do_unlink=True)
    bpy.data.objects.remove(plate_obj, do_unlink=True)
    bpy.data.meshes.remove(plate_mesh, do_unlink=True)

    # Subtle rear bumper edge lip / slot accent (matching Rear View)
    parts._add_box_to_bm(bm, (mm(120.0), mm(3.0), mm(1.6)), (0.0, mm(-87.0), mm(36.0)), mat_idx=0, bevel=mm(0.3))

    # 2x Front vertical royal-blue anti-tip stabilizer legs (X = ±25 mm, Y = +67.5 mm)
    for sx in (-mm(25.0), mm(25.0)):
        # Vertical post from Z = 2.0..31.0 mm
        parts._add_box_to_bm(bm, (mm(9.5), mm(9.5), mm(29.0)), (sx, mm(67.5), mm(16.5)), mat_idx=0, bevel=mm(0.6))
        # Forward-flared flat stabilizing foot (Z = 0.2..4.2 mm, Y = +70.5 mm)
        parts._add_box_to_bm(bm, (mm(12.0), mm(16.5), mm(4.0)), (sx, mm(70.5), mm(2.2)), mat_idx=0, bevel=mm(0.5))
        # Domed M3 Phillips screw bolting leg through deck top (Z = 35.5 mm)
        parts.add_m3_screw_to_bm(bm, (sx, mm(67.5), mm(35.5)), mat_idx=2, slot_mat_idx=3)

    # 2x White 3D-printed underside TT motor clamp brackets + raised white T-slot deck fins (matching Image 2!)
    for sx in (-mm(38.0), mm(38.0)):
        parts._add_box_to_bm(bm, (mm(14.0), mm(38.0), mm(6.5)), (sx, mm(-44.0), mm(27.8)), mat_idx=1, bevel=mm(0.4))
        for ty in (-mm(56.0), mm(-32.0)):
            parts._add_box_to_bm(bm, (mm(5.5), mm(9.0), mm(5.2)), (sx, ty, mm(37.6)), mat_idx=1, bevel=mm(0.6))
            parts.add_m3_screw_to_bm(bm, (sx, ty, mm(36.3)), mat_idx=2, slot_mat_idx=3, radius=mm(1.8))

    return parts._finalize_bm_object(
        bm, "PickPlace_Chassis",
        [mats["royal_blue_pla"], mats["white_pla"], mats["metal_steel"], mats["ic_dark"]],
        collection, smooth=False,
    )


# ---------------------------------------------------------------------------
# 2. 65mm x 26mm 5-Spoke Yellow-Rim Treaded Rubber Wheel
# ---------------------------------------------------------------------------
def build_five_spoke_tt_wheel(name: str, collection: bpy.types.Collection, mats: dict, side: int) -> bpy.types.Object:
    bm = bmesh.new()
    # Mats: 0=rubber_tire, 1=yellow_hub, 2=motor_white
    diameter = mm(65.0)
    width = mm(26.0)
    r_outer = diameter * 0.5
    r_tread_base = r_outer - mm(2.2)
    r_rim_outer = r_outer - mm(7.5)
    r_rim_inner = r_rim_outer - mm(3.2)
    r_hub = mm(7.4)
    rot_x = (0.0, math.pi * 0.5, 0.0)
    segs = 48

    # Tire carcass
    profile_pts = [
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
        rings.append([bm.verts.new((px, pr * ca, pr * sa)) for px, pr in profile_pts])
    n_prof = len(profile_pts)
    for i in range(segs):
        r0, r1 = rings[i], rings[(i + 1) % segs]
        for j in range(n_prof):
            jn = (j + 1) % n_prof
            try:
                bm.faces.new((r0[j], r1[j], r1[jn], r0[jn])).material_index = 0
            except ValueError:
                pass

    # Staggered chevron tread blocks
    num_treads = 24
    tread_w = width * 0.42
    tread_h = mm(2.1)
    tread_len = (2.0 * math.pi * r_tread_base) / num_treads * 0.58
    for i in range(num_treads):
        ang = (2.0 * math.pi * i) / num_treads
        for row_idx, (x_off, skew) in enumerate([(-width * 0.23, 0.28), (width * 0.23, -0.28)]):
            ang_s = ang + (math.pi / num_treads if row_idx == 1 else 0.0)
            r_mid = r_tread_base + tread_h * 0.42
            m = (
                Matrix.Translation((x_off, r_mid * math.cos(ang_s), r_mid * math.sin(ang_s)))
                @ Matrix.Rotation(ang_s, 4, "X")
                @ Matrix.Rotation(-math.pi * 0.5, 4, "X")
                @ Matrix.Rotation(skew, 4, "Z")
                @ Matrix.Diagonal((tread_w, tread_len, tread_h, 1.0))
            )
            ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
            parts._assign_mat_to_bm_faces(list({f for v in ret["verts"] for f in v.link_faces}), 0)

    # Yellow outer rim barrel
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
        r0, r1 = rim_rings[i], rim_rings[(i + 1) % segs]
        for j in range(4):
            jn = (j + 1) % 4
            try:
                bm.faces.new((r0[j], r1[j], r1[jn], r0[jn])).material_index = 1
            except ValueError:
                pass

    # Center hub, outer boss, axle tip, and 5 BOLD YELLOW SPOKES (matching Side View!)
    spoke_x = side * mm(2.2)
    back_web_x = -side * mm(5.5)
    parts._add_cyl_to_bm(bm, r_hub, width * 0.78, 24, (0.0, 0.0, 0.0), rot_x, mat_idx=1)
    parts._add_cyl_to_bm(bm, mm(5.4), mm(4.5), 20, (side * width * 0.34, 0.0, 0.0), rot_x, mat_idx=1)
    parts._add_cyl_to_bm(bm, mm(2.4), mm(3.0), 12, (side * width * 0.43, 0.0, 0.0), rot_x, mat_idx=2)

    spoke_len = (r_rim_inner + mm(1.5)) - (r_hub - mm(1.0))
    spoke_r_mid = (r_hub + r_rim_inner) * 0.5
    for k in range(5):
        ang = (2.0 * math.pi * k) / 5.0
        m = (
            Matrix.Translation((spoke_x, spoke_r_mid * math.cos(ang), spoke_r_mid * math.sin(ang)))
            @ Matrix.Rotation(ang, 4, "X")
            @ Matrix.Diagonal((mm(4.2), spoke_len, mm(5.6), 1.0))
        )
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        parts._assign_mat_to_bm_faces(list({f for v in ret["verts"] for f in v.link_faces}), 1)

    parts._add_cyl_to_bm(bm, r_rim_inner + mm(0.8), mm(2.0), 32, (back_web_x, 0.0, 0.0), rot_x, mat_idx=0)
    return parts._finalize_bm_object(
        bm, name, [mats["rubber_tire"], mats["yellow_hub"], mats["motor_white"]], collection, smooth=False
    )


# ---------------------------------------------------------------------------
# 3. Industrial Stamped-Steel Swivel Casters + Underside Yellow TT Gearmotors
# ---------------------------------------------------------------------------
def add_industrial_caster(bm: bmesh.types.BMesh, cx: float, cy: float, swivel_yaw: float, mat_steel: int, mat_wheel: int, mat_dark: int):
    """Build stamped-steel swivel fork caster from Z = 0.0 mm up to deck underside Z = 31.0 mm."""
    # Top mounting plate + swivel bearing collar (Z = 27.0..31.0 mm)
    parts._add_box_to_bm(bm, (mm(22.0), mm(18.0), mm(2.2)), (cx, cy, mm(29.9)), mat_idx=mat_steel, bevel=mm(0.5))
    parts._add_cyl_to_bm(bm, mm(8.5), mm(3.2), 18, (cx, cy, mm(27.2)), mat_idx=mat_steel)

    piv = Matrix.Translation((cx, cy, 0.0)) @ Matrix.Rotation(swivel_yaw, 4, "Z")

    def _sbox(sz, pos, mi):
        m = piv @ Matrix.Translation(pos) @ Matrix.Diagonal((sz[0], sz[1], sz[2], 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        parts._assign_mat_to_bm_faces(list({f for v in ret["verts"] for f in v.link_faces}), mi)

    # Fork crown + left/right stamped steel cheeks angled slightly back (-Y in caster local)
    _sbox((mm(15.0), mm(14.0), mm(2.4)), (0.0, -mm(1.5), mm(24.6)), mat_steel)
    for sx in (-mm(6.4), mm(6.4)):
        _sbox((mm(2.2), mm(9.5), mm(14.5)), (sx, -mm(3.5), mm(17.5)), mat_steel)
    # Smooth 36-segment gray polyurethane caster wheel (23mm OD x 9.5mm W, bottom touching Z = 0.0 mm!)
    wheel_r = mm(11.5)
    wheel_y = -mm(4.5)
    m_wh = piv @ Matrix.Translation((0.0, wheel_y, wheel_r)) @ Matrix.Rotation(math.pi * 0.5, 4, "Y")
    ret_w = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=36, radius1=wheel_r, radius2=wheel_r, depth=mm(9.5), matrix=m_wh)
    for f in {f for v in ret_w["verts"] for f in v.link_faces}:
        f.material_index = mat_wheel
        if len(f.verts) == 4:
            f.smooth = True
    # Steel axle bolt + nut through fork cheeks
    ret_a = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=12, radius1=mm(2.0), radius2=mm(2.0), depth=mm(16.5), matrix=m_wh)
    parts._assign_mat_to_bm_faces(list({f for v in ret_a["verts"] for f in v.link_faces}), mat_steel)
    # Center bearing cap dark ring
    ret_d = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=16, radius1=mm(4.2), radius2=mm(4.2), depth=mm(10.0), matrix=m_wh)
    parts._assign_mat_to_bm_faces(list({f for v in ret_d["verts"] for f in v.link_faces}), mat_dark)


def build_undercarriage(collection: bpy.types.Collection, mats: dict) -> list[bpy.types.Object]:
    objs = []
    # 2x Yellow TT gearmotors tucked cleanly under deck with black retention strap + silver 130 DC can (matching Image 2!)
    for mname, side, mx in (
        ("PickPlace_Motor_L", -1, -mm(35.0)),
        ("PickPlace_Motor_R",  1,  mm(35.0)),
    ):
        m = parts.build_tt_gearmotor(mname, collection, mats, side=side, forward_sign=1, black_strap=True)
        m.location = (mx, -mm(46.0), mm(24.0))
        objs.append(m)

    # 1x Single Center Industrial Swivel Caster under the front-center breadboard (X = 0, matching Image 1!)
    bm_c = bmesh.new()
    add_industrial_caster(bm_c, 0.0, mm(34.0), math.radians(90.0), mat_steel=0, mat_wheel=1, mat_dark=2)
    casters_obj = parts._finalize_bm_object(
        bm_c, "PickPlace_Casters",
        [mats["metal_steel"], mats["caster_gray"], mats["ic_dark"]],
        collection, smooth=False,
    )
    objs.append(casters_obj)
    return objs


# ---------------------------------------------------------------------------
# 4. 4-DOF SG90 Robotic Arm + Toothed Spur-Gear Pincer Gripper
# ---------------------------------------------------------------------------
def add_sg90_servo(
    bm: bmesh.types.BMesh,
    piv: Matrix,
    mat_body: int,
    mat_label: int,
    mat_horn: int,
    mat_metal: int,
    horn_angle: float = 0.0,
    horn_style: str = "single",
):
    """SG90 micro servo centered at body middle (0, 0, 0), output shaft at (+5.0, 0, +11.2..+16.5 mm)."""
    def _sbox(sz, pos, mi, rot_z=0.0):
        m = piv @ Matrix.Translation(pos)
        if rot_z:
            m = m @ Matrix.Rotation(rot_z, 4, "Z")
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m @ Matrix.Diagonal((sz[0], sz[1], sz[2], 1.0)))
        parts._assign_mat_to_bm_faces(list({f for v in ret["verts"] for f in v.link_faces}), mi)

    def _scyl(r, d, pos, mi, segs=18):
        m = piv @ Matrix.Translation(pos)
        ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r, depth=d, matrix=m)
        parts._assign_mat_to_bm_faces(list({f for v in ret["verts"] for f in v.link_faces}), mi)

    # Translucent blue housing + mounting flange ears
    _sbox((mm(22.5), mm(12.2), mm(22.5)), (0.0, 0.0, 0.0), mat_body)
    _sbox((mm(32.2), mm(12.2), mm(2.5)),  (0.0, 0.0, mm(4.2)), mat_body)
    # Upper gear dome + auxiliary boss
    _scyl(mm(5.9), mm(4.2), (mm(5.1), 0.0, mm(13.2)), mat_body, segs=20)
    _scyl(mm(2.6), mm(3.6), (-mm(0.8), 0.0, mm(12.8)), mat_body, segs=14)
    # Orange/Gold SG90 side decals ONLY on the two wide 22.5mm side faces (sy = ±6.15 mm)
    for sy in (-mm(6.15), mm(6.15)):
        _sbox((mm(15.5), mm(0.22), mm(10.2)), (-mm(1.0), sy, -mm(1.5)), mat_label)
    # White splined output shaft + sleek tapered flush horn + silver screws
    _scyl(mm(2.4), mm(3.2), (mm(5.1), 0.0, mm(16.5)), mat_horn, segs=16)
    if horn_style == "round":
        _scyl(mm(7.2), mm(1.4), (mm(5.1), 0.0, mm(17.7)), mat_horn, segs=20)
    elif horn_style == "double":
        _sbox((mm(24.0), mm(4.2), mm(1.4)), (mm(5.1), 0.0, mm(17.7)), mat_horn, rot_z=horn_angle)
    else:
        # Sleek tapered single servo horn (3.6 mm at hub -> 1.9 mm at tip, 1.4 mm thin) + 2 tiny horn screws
        _scyl(mm(3.6), mm(1.4), (mm(5.1), 0.0, mm(17.7)), mat_horn, segs=16)
        _scyl(mm(1.9), mm(1.4), (mm(5.1) + math.cos(horn_angle) * mm(13.0), math.sin(horn_angle) * mm(13.0), mm(17.7)), mat_horn, segs=12)
        _sbox((mm(13.0), mm(3.8), mm(1.4)), (mm(5.1) + math.cos(horn_angle) * mm(6.5), math.sin(horn_angle) * mm(6.5), mm(17.7)), mat_horn, rot_z=horn_angle)
        for d_scr in (mm(7.5), mm(11.5)):
            _scyl(mm(0.65), mm(0.6), (mm(5.1) + math.cos(horn_angle) * d_scr, math.sin(horn_angle) * d_scr, mm(18.5)), mat_metal, segs=10)
    _scyl(mm(1.1), mm(0.8), (mm(5.1), 0.0, mm(18.7)), mat_metal, segs=12)


def build_pickplace_4dof_arm(collection: bpy.types.Collection, mats: dict) -> bpy.types.Object:
    bm = bmesh.new()
    # Mats: 0=royal_blue_pla, 1=white_pla, 2=servo_blue, 3=servo_label, 4=metal_steel, 5=ic_dark

    bx, by = 0.0, mm(47.0)
    z_deck = mm(35.5)

    # 1) Windowed C-Shaped White 3D-printed servo base pedestal (Z = 35.5..58.5 mm, OPEN upper-front window!) + Base Servo #1
    parts._add_box_to_bm(bm, (mm(25.0), mm(29.0), mm(10.0)), (bx, by, z_deck + mm(5.0)), mat_idx=1, bevel=mm(0.4))
    parts._add_box_to_bm(bm, (mm(25.0), mm(5.5), mm(13.0)),  (bx, by - mm(11.75), z_deck + mm(16.5)), mat_idx=1, bevel=mm(0.3))
    for sx in (-mm(10.5), mm(10.5)):
        parts._add_box_to_bm(bm, (mm(4.0), mm(23.5), mm(13.0)), (bx + sx, by + mm(2.75), z_deck + mm(16.5)), mat_idx=1, bevel=mm(0.3))
    add_sg90_servo(bm, Matrix.Translation((bx, by - mm(1.5), z_deck + mm(10.5))), mat_body=2, mat_label=3, mat_horn=1, mat_metal=4, horn_style="round")

    # 2) Royal-blue circular turntable flange (Z = 60.5..64.5 mm) + 2 silver screws + Shoulder U-cradle
    parts._add_cyl_to_bm(bm, mm(14.5), mm(4.0), 28, (bx, by, mm(62.5)), mat_idx=0)
    for sx in (-mm(8.0), mm(8.0)):
        parts.add_m3_screw_to_bm(bm, (bx + sx, by + mm(6.5), mm(64.5)), mat_idx=4, slot_mat_idx=5, radius=mm(1.8))
    parts._add_box_to_bm(bm, (mm(18.0), mm(16.0), mm(12.0)), (bx, by, mm(70.5)), mat_idx=0, bevel=mm(0.5))

    # Shoulder Pitch SG90 #2 (shaft along +X at Z = 74 mm)
    piv_s2 = Matrix.Translation((bx - mm(3.0), by, mm(74.0))) @ Matrix.Rotation(math.pi * 0.5, 4, "Y") @ Matrix.Rotation(math.pi * 0.5, 4, "Z")
    add_sg90_servo(bm, piv_s2, mat_body=2, mat_label=3, mat_horn=1, mat_metal=4, horn_style="single")

    # 3) Angled Lower/Upper Arm Strut (tilted forward +13 deg from shoulder Z=74 up to wrist Z=135)
    arm_tilt = math.radians(-13.0)
    piv_arm = Matrix.Translation((bx, by + mm(7.0), mm(104.5))) @ Matrix.Rotation(arm_tilt, 4, "X")
    for sx in (-mm(7.2), mm(7.2)):
        m_cheek = piv_arm @ Matrix.Translation((sx, 0.0, 0.0)) @ Matrix.Diagonal((mm(3.4), mm(15.5), mm(64.0), 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m_cheek)
        parts._assign_mat_to_bm_faces(list({f for v in ret["verts"] for f in v.link_faces}), 0)
    # Center structural web + top M3 cap bolt at wrist elbow
    ret_w = bmesh.ops.create_cube(bm, size=1.0, matrix=piv_arm @ Matrix.Translation((0.0, -mm(4.5), 0.0)) @ Matrix.Diagonal((mm(12.0), mm(4.0), mm(60.0), 1.0)))
    parts._assign_mat_to_bm_faces(list({f for v in ret_w["verts"] for f in v.link_faces}), 0)
    parts._add_cyl_to_bm(bm, mm(2.8), mm(3.2), 6, (bx, by + mm(13.5), mm(138.2)), mat_idx=4)

    # Mid-Arm Elbow Servo #3 (mounted at arm center Z=104, shaft pointing +X)
    piv_s3 = Matrix.Translation((bx - mm(2.0), by + mm(7.0), mm(104.5))) @ Matrix.Rotation(math.pi * 0.5, 4, "Y")
    add_sg90_servo(bm, piv_s3, mat_body=2, mat_label=3, mat_horn=1, mat_metal=4, horn_style="single", horn_angle=0.35)
    # Side pivot M3 screws at shoulder & wrist
    for pz in (mm(74.0), mm(133.5)):
        py = by + (0.0 if pz < mm(90.0) else mm(13.5))
        for side in (-1, 1):
            m_sc = Matrix.Translation((bx + side * mm(9.4), py, pz)) @ Matrix.Rotation(side * math.pi * 0.5, 4, "Y")
            ret_sc = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=14, radius1=mm(2.2), radius2=mm(2.2), depth=mm(1.2), matrix=m_sc)
            parts._assign_mat_to_bm_faces(list({f for v in ret_sc["verts"] for f in v.link_faces}), 4)

    # 4) Horizontal Wrist Arm + 90-deg-Corrected Underslung Gripper SG90 #4 (slim 12.2mm dark-blue end faces +Y, wide 22.5mm orange label faces ±X!)
    parts._add_box_to_bm(bm, (mm(19.0), mm(38.0), mm(7.5)), (bx, by + mm(32.0), mm(133.5)), mat_idx=0, bevel=mm(0.5))
    parts._add_cyl_to_bm(bm, mm(13.5), mm(5.0), 24, (bx, by + mm(45.0), mm(134.5)), mat_idx=0)
    piv_s4 = Matrix.Translation((bx, by + mm(44.5), mm(121.5))) @ Matrix.Rotation(-math.pi * 0.5, 4, "Z")
    add_sg90_servo(bm, piv_s4, mat_body=2, mat_label=3, mat_horn=1, mat_metal=4, horn_style="double", horn_angle=math.pi * 0.5)

    # 5) 4-Bar Parallel Linkage + Toothed Spur-Gear Pincer Gripper Jaws (16mm open gap, zero crossing!)
    gy = by + mm(45.0)
    gz = mm(140.5)
    for side in (-1, 1):
        px = bx + side * mm(7.5)
        yaw = -side * math.radians(12.0)
        piv_g = Matrix.Translation((px, gy, gz)) @ Matrix.Rotation(yaw, 4, "Z")
        parts._add_cyl_to_bm(bm, mm(6.8), mm(3.6), 18, (px, gy, gz), mat_idx=0)
        for ti in range(5):
            ang = (-side * 0.65) + ti * (side * 0.34)
            tx = px - side * math.cos(ang) * mm(7.2)
            ty = gy + math.sin(ang) * mm(7.2)
            parts._add_box_to_bm(bm, (mm(2.2), mm(2.0), mm(3.4)), (tx, ty, gz), mat_idx=0)
        # Primary gear pivot screw + forward auxiliary 4-bar linkage pivot screw & parallel bar
        parts.add_m3_screw_to_bm(bm, (px, gy, gz + mm(1.8)), mat_idx=4, slot_mat_idx=5, radius=mm(1.8))
        parts.add_m3_screw_to_bm(bm, (bx + side * mm(6.5), gy + mm(11.0), gz + mm(1.8)), mat_idx=4, slot_mat_idx=5, radius=mm(1.6))
        parts._add_box_to_bm(bm, (mm(3.0), mm(13.0), mm(2.2)), (bx + side * mm(6.5), gy + mm(5.5), gz - mm(1.2)), mat_idx=0)
        # Swept pincer finger with notched inner gripping pad
        for seg_pos, seg_sz, seg_ang in (
            ((side * mm(3.5), mm(17.5), 0.0), (mm(6.0), mm(29.0), mm(3.6)), -side * 0.14),
            ((side * mm(4.2), mm(36.5), 0.0), (mm(5.5), mm(16.0), mm(3.6)),  side * 0.42),
        ):
            m_f = piv_g @ Matrix.Translation(seg_pos) @ Matrix.Rotation(seg_ang, 4, "Z") @ Matrix.Diagonal((seg_sz[0], seg_sz[1], seg_sz[2], 1.0))
            ret_f = bmesh.ops.create_cube(bm, size=1.0, matrix=m_f)
            parts._assign_mat_to_bm_faces(list({f for v in ret_f["verts"] for f in v.link_faces}), 0)

    return parts._finalize_bm_object(
        bm, "PickPlace_Arm",
        [mats["royal_blue_pla"], mats["white_pla"], mats["servo_blue"], mats["servo_label"], mats["metal_steel"], mats["ic_dark"]],
        collection, smooth=False,
    )


# ---------------------------------------------------------------------------
# 5. Electronics Deck (18650 Pack, Arduino Uno, L298N, Breadboard + HC-05) & Ribbons
# ---------------------------------------------------------------------------
def build_pickplace_electronics_and_wires(collection: bpy.types.Collection, mats: dict) -> bpy.types.Object:
    bm = bmesh.new()
    # Mats:
    # 0=pcb_uno, 1=header_red, 2=heatsink_black, 3=terminal_blue, 4=ic_dark,
    # 5=metal_steel, 6=metal_gold, 7=cell_blue, 8=breadboard_white, 9=pcb_bt_green,
    # 10=led_green, 11=led_red, 12=jst_white

    z_deck = mm(35.5)

    # A) Rear Transverse 2x18650 Battery Holder (X = 0, Y = -66 mm, Z = 35.5..55.5 mm) with smooth 48-seg cells + springs
    bat_x, bat_y = 0.0, mm(-66.0)
    parts._add_box_to_bm(bm, (mm(77.0), mm(41.0), mm(3.0)), (bat_x, bat_y, z_deck + mm(1.5)), mat_idx=4, bevel=mm(0.4))
    for ex in (-mm(37.2), mm(37.2)):
        parts._add_box_to_bm(bm, (mm(3.6), mm(41.0), mm(19.5)), (bat_x + ex, bat_y, z_deck + mm(10.0)), mat_idx=4, bevel=mm(0.4))
    for cy in (-mm(9.8), mm(9.8)):
        m_cell = Matrix.Translation((bat_x, bat_y + cy, z_deck + mm(11.2))) @ Matrix.Rotation(math.pi * 0.5, 4, "Y")
        ret_c = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=48, radius1=mm(9.1), radius2=mm(9.1), depth=mm(65.0), matrix=m_cell)
        for f in {f for v in ret_c["verts"] for f in v.link_faces}:
            f.material_index = 7
            if len(f.verts) == 4:
                f.smooth = True
        parts._add_cyl_to_bm(bm, mm(4.2), mm(1.5), 16, (bat_x + mm(33.2), bat_y + cy, z_deck + mm(11.2)), (0.0, math.pi * 0.5, 0.0), mat_idx=5)
        parts._add_cyl_to_bm(bm, mm(4.2), mm(1.5), 16, (bat_x - mm(33.2), bat_y + cy, z_deck + mm(11.2)), (0.0, math.pi * 0.5, 0.0), mat_idx=5)
        # Coiled silver battery contact spring rings at negative ends
        for s_off, s_rad in ((mm(33.8), mm(3.8)), (mm(34.5), mm(3.0)), (mm(35.1), mm(2.2))):
            parts._add_cyl_to_bm(bm, s_rad, mm(0.45), 12, (bat_x - s_off, bat_y + cy, z_deck + mm(11.2)), (0.0, math.pi * 0.5, 0.0), mat_idx=5)
    parts._add_box_to_bm(bm, (mm(72.0), mm(2.0), mm(14.0)), (bat_x, bat_y, z_deck + mm(8.5)), mat_idx=4)

    # B) Macro-Detailed Mid-Rear Arduino Uno R3 (X = -5, Y = -17 mm, Z = 39 mm; USB-B & DC Barrel Jack facing REAR -Y!)
    uno_x, uno_y = -mm(5.0), -mm(17.0)
    uno_w, uno_l = mm(53.4), mm(68.6)
    uno_z = z_deck + mm(4.2)
    uno_top = uno_z + mm(0.8)
    for sx in (-mm(22.0), mm(22.0)):
        for sy in (-mm(28.0), mm(28.0)):
            parts._add_cyl_to_bm(bm, mm(2.4), mm(3.4), 10, (uno_x + sx, uno_y + sy, z_deck + mm(1.7)), mat_idx=12)
    parts._add_box_to_bm(bm, (uno_w, uno_l, mm(1.6)), (uno_x, uno_y, uno_z), mat_idx=0, bevel=mm(0.3))
    # Stamped USB Type-B Port (shell + flange + dark cavity + gold fingers + top seam slots)
    usb_x, usb_y = uno_x - mm(14.0), uno_y - uno_l * 0.5 + mm(6.5)
    parts._add_box_to_bm(bm, (mm(12.0), mm(16.0), mm(10.8)), (usb_x, usb_y, uno_top + mm(5.4)), mat_idx=5, bevel=mm(0.2))
    parts._add_box_to_bm(bm, (mm(12.6), mm(0.8), mm(11.2)),  (usb_x, usb_y - mm(7.8), uno_top + mm(5.4)), mat_idx=5)
    parts._add_box_to_bm(bm, (mm(7.8), mm(1.2), mm(6.8)),   (usb_x, usb_y - mm(8.0), uno_top + mm(5.4)), mat_idx=4)
    parts._add_box_to_bm(bm, (mm(4.6), mm(1.4), mm(1.4)),   (usb_x, usb_y - mm(7.8), uno_top + mm(5.4)), mat_idx=6)
    parts._add_box_to_bm(bm, (mm(8.0), mm(0.6), mm(0.2)),   (usb_x, usb_y + mm(2.0), uno_top + mm(10.8)), mat_idx=4)
    # DC Barrel Jack + Plugged-In Black Molded DC Barrel Plug (extending cleanly to Y = uno_y - 41 mm!)
    dc_x, dc_y = uno_x + mm(17.5), uno_y - uno_l * 0.5 + mm(6.5)
    parts._add_box_to_bm(bm, (mm(9.0), mm(14.0), mm(10.8)), (dc_x, dc_y, uno_top + mm(5.4)), mat_idx=4, bevel=mm(0.2))
    parts._add_cyl_to_bm(bm, mm(3.2), mm(4.0), 16, (dc_x, dc_y - mm(7.5), uno_top + mm(5.4)), (math.pi * 0.5, 0.0, 0.0), mat_idx=5)
    parts._add_cyl_to_bm(bm, mm(4.2), mm(9.5), 16, (dc_x, dc_y - mm(12.5), uno_top + mm(5.4)), (math.pi * 0.5, 0.0, 0.0), mat_idx=4)
    # Dual black female pin headers with recessed square socket rims, dark pits & gold dots + white silkscreen ticks
    for sx_h in (-uno_w * 0.5 + mm(3.2), uno_w * 0.5 - mm(3.2)):
        parts._add_box_to_bm(bm, (mm(2.6), mm(44.0), mm(8.4)), (uno_x + sx_h, uno_y + mm(6.0), uno_top + mm(4.2)), mat_idx=4, bevel=mm(0.1))
        for k in range(16):
            py = uno_y - mm(14.0) + k * mm(2.54)
            parts._add_box_to_bm(bm, (mm(1.5), mm(1.5), mm(0.25)), (uno_x + sx_h, py, uno_top + mm(8.42)), mat_idx=5)
            parts._add_box_to_bm(bm, (mm(1.1), mm(1.1), mm(0.32)), (uno_x + sx_h, py, uno_top + mm(8.46)), mat_idx=4)
            parts._add_cyl_to_bm(bm, mm(0.30), mm(0.34), 8, (uno_x + sx_h, py, uno_top + mm(8.50)), mat_idx=6)
            parts._add_box_to_bm(bm, (mm(1.2), mm(0.45), mm(0.08)), (uno_x + sx_h * 0.80, py, uno_top + mm(0.04)), mat_idx=12)
    # 45-deg ATmega328P TQFP-32 + 32 silver gull-wing legs + Pin-1 dot
    m_atm = Matrix.Translation((uno_x + mm(5.5), uno_y + mm(4.0), uno_top + mm(0.55))) @ Matrix.Rotation(math.pi * 0.25, 4, "Z")
    ret_atm = bmesh.ops.create_cube(bm, size=1.0, matrix=m_atm @ Matrix.Diagonal((mm(7.0), mm(7.0), mm(1.1), 1.0)))
    parts._assign_mat_to_bm_faces(list({f for v in ret_atm["verts"] for f in v.link_faces}), 4)
    parts._add_cyl_to_bm(bm, mm(0.45), mm(0.1), 8, (uno_x + mm(5.5), uno_y + mm(0.6), uno_top + mm(1.15)), mat_idx=5)
    for edge_rot in (0.0, math.pi * 0.5, math.pi, math.pi * 1.5):
        m_e = m_atm @ Matrix.Rotation(edge_rot, 4, "Z")
        for pi in range(8):
            off = -mm(2.8) + pi * mm(0.8)
            ret_l = bmesh.ops.create_cube(bm, size=1.0, matrix=m_e @ Matrix.Translation((mm(4.1), off, -mm(0.3))) @ Matrix.Diagonal((mm(1.3), mm(0.35), mm(0.36), 1.0)))
            parts._assign_mat_to_bm_faces(list({f for v in ret_l["verts"] for f in v.link_faces}), 5)
    # CH340G SOIC-16 USB-Serial IC + 2x8 silver legs
    ch_x, ch_y = uno_x - mm(13.0), uno_y - mm(13.0)
    parts._add_box_to_bm(bm, (mm(4.2), mm(9.8), mm(1.25)), (ch_x, ch_y, uno_top + mm(0.62)), mat_idx=4)
    for li in range(8):
        ly = ch_y - mm(4.4) + li * mm(1.25)
        for sx_l in (-mm(2.5), mm(2.5)):
            parts._add_box_to_bm(bm, (mm(1.2), mm(0.42), mm(0.4)), (ch_x + sx_l, ly, uno_top + mm(0.2)), mat_idx=5)
    # 16 MHz Oval Brushed-Silver Crystal + 2x SMD Electrolytic Filter Caps + AMS1117 SOT-223
    parts._add_box_to_bm(bm, (mm(10.5), mm(4.2), mm(3.2)), (uno_x - mm(3.5), uno_y - mm(12.0), uno_top + mm(1.6)), mat_idx=5, bevel=mm(0.5))
    parts.add_elec_cap_to_bm(bm, (uno_x + mm(16.0), uno_y - mm(14.0), uno_top), mm(3.0), mm(6.2), mat_metal=5, mat_dark=4)
    parts.add_elec_cap_to_bm(bm, (uno_x + mm(9.0),  uno_y - mm(14.0), uno_top), mm(3.0), mm(6.2), mat_metal=5, mat_dark=4)
    parts._add_box_to_bm(bm, (mm(6.5), mm(3.5), mm(1.5)), (uno_x + mm(16.0), uno_y - mm(5.5), uno_top + mm(0.75)), mat_idx=4)
    parts._add_box_to_bm(bm, (mm(3.0), mm(1.4), mm(0.5)), (uno_x + mm(16.0), uno_y - mm(3.2), uno_top + mm(0.25)), mat_idx=5)
    # Yellow 3x4 GVS Male Pin Header (12 gold pins) + 2x3 Gold ICSP Header + Corner Reset Tactile Switch + 4 SMD LEDs
    parts._add_box_to_bm(bm, (mm(7.6), mm(10.2), mm(2.6)), (uno_x - mm(16.5), uno_y - mm(4.0), uno_top + mm(1.3)), mat_idx=6, bevel=mm(0.15))
    for gx in (-mm(2.54), 0.0, mm(2.54)):
        for gy_i in range(4):
            parts._add_box_to_bm(bm, (mm(0.62), mm(0.62), mm(7.2)), (uno_x - mm(16.5) + gx, uno_y - mm(7.8) + gy_i * mm(2.54), uno_top + mm(4.4)), mat_idx=6)
    parts._add_box_to_bm(bm, (mm(7.6), mm(5.0), mm(2.5)), (uno_x + mm(2.0), uno_y + mm(29.0), uno_top + mm(1.25)), mat_idx=4)
    for ix in (-mm(2.54), 0.0, mm(2.54)):
        for iy in (-mm(1.27), mm(1.27)):
            parts._add_box_to_bm(bm, (mm(0.62), mm(0.62), mm(6.8)), (uno_x + mm(2.0) + ix, uno_y + mm(29.0) + iy, uno_top + mm(4.0)), mat_idx=6)
    parts._add_box_to_bm(bm, (mm(4.5), mm(3.6), mm(1.6)), (uno_x - mm(21.5), uno_y + mm(28.5), uno_top + mm(0.8)), mat_idx=12)
    parts._add_box_to_bm(bm, (mm(4.0), mm(3.0), mm(0.25)), (uno_x - mm(21.5), uno_y + mm(28.5), uno_top + mm(1.7)), mat_idx=5)
    parts._add_cyl_to_bm(bm, mm(1.1), mm(0.9), 10, (uno_x - mm(21.5), uno_y + mm(28.5), uno_top + mm(2.1)), mat_idx=12)
    for lx, m_l in ((-mm(4.5), 10), (-mm(1.5), 11), (mm(1.5), 10), (mm(4.5), 11)):
        parts._add_box_to_bm(bm, (mm(1.1), mm(1.6), mm(0.45)), (uno_x + lx, uno_y + mm(18.0), uno_top + mm(0.22)), mat_idx=12)
        parts._add_box_to_bm(bm, (mm(0.8), mm(1.0), mm(0.32)), (uno_x + lx, uno_y + mm(18.0), uno_top + mm(0.55)), mat_idx=m_l)
        parts._add_box_to_bm(bm, (mm(0.85), mm(1.4), mm(0.42)), (uno_x + lx, uno_y + mm(15.2), uno_top + mm(0.21)), mat_idx=4)

    # C) Front-Left Red L298N Motor Driver (X = -22.5, Y = +35, Z = 38 mm; INNER +X heatsink + FRONT +Y Dupont block!)
    l2_x, l2_y = -mm(22.5), mm(35.0)
    l2_z = z_deck + mm(2.6)
    l2_top = l2_z + mm(0.8)
    parts._add_box_to_bm(bm, (mm(43.0), mm(43.0), mm(1.6)), (l2_x, l2_y, l2_z), mat_idx=1, bevel=mm(0.3))
    for cx in (-mm(18.5), mm(18.5)):
        for cy in (-mm(18.5), mm(18.5)):
            parts.add_m3_screw_to_bm(bm, (l2_x + cx, l2_y + cy, l2_top), mat_idx=5, slot_mat_idx=4, radius=mm(1.8))
    # Tall black multi-fin heatsink on INNER (+X) edge beside the white pedestal (exact Front & Top Views!)
    parts._add_box_to_bm(bm, (mm(12.0), mm(22.0), mm(21.0)), (l2_x + mm(9.5), l2_y + mm(2.0), l2_top + mm(10.5)), mat_idx=2, bevel=mm(0.2))
    for fy in range(5):
        parts._add_box_to_bm(bm, (mm(12.5), mm(1.6), mm(21.5)), (l2_x + mm(9.5), l2_y - mm(7.0) + fy * mm(4.5), l2_top + mm(10.75)), mat_idx=2)
    parts.add_elec_cap_to_bm(bm, (l2_x - mm(3.5), l2_y - mm(4.5), l2_top), mm(3.5), mm(10.0), mat_metal=5, mat_dark=4)
    parts.add_elec_cap_to_bm(bm, (l2_x - mm(3.5), l2_y + mm(6.5), l2_top), mm(3.5), mm(10.0), mat_metal=5, mat_dark=4)
    # 8 Black SMD flyback diodes
    for dy_d in range(4):
        for sx_d in (-mm(10.5), mm(1.5)):
            parts._add_box_to_bm(bm, (mm(2.6), mm(1.4), mm(1.0)), (l2_x + sx_d, l2_y - mm(8.0) + dy_d * mm(4.5), l2_top + mm(0.5)), mat_idx=4)
    parts.add_kf301_terminal_to_bm(bm, (l2_x - mm(17.0), l2_y + mm(2.0),  l2_top), pins=2, axis="Y", face_dir=-1, mat_body=3, mat_metal=5, mat_dark=4)
    parts.add_kf301_terminal_to_bm(bm, (l2_x - mm(10.5), l2_y - mm(17.0), l2_top), pins=3, axis="X", face_dir=-1, mat_body=3, mat_metal=5, mat_dark=4)
    parts.add_kf301_terminal_to_bm(bm, (l2_x + mm(10.5), l2_y - mm(17.0), l2_top), pins=2, axis="X", face_dir=-1, mat_body=3, mat_metal=5, mat_dark=4)
    # Front (+Y) 6-pin control Dupont plug block (clearly visible on front-left in Front View!)
    parts._add_box_to_bm(bm, (mm(16.0), mm(5.2), mm(9.5)), (l2_x - mm(6.0), l2_y + mm(17.5), l2_top + mm(4.75)), mat_idx=4, bevel=mm(0.15))

    # D) Front-Right White 170-Point Mini Breadboard (X = +36, Y = +36) + Two-Sided Macro HC-05 Bluetooth!
    bb_x, bb_y = mm(36.0), mm(36.0)
    bb_top = z_deck + mm(8.5)
    parts._add_box_to_bm(bm, (mm(35.0), mm(47.0), mm(8.5)), (bb_x, bb_y, z_deck + mm(4.25)), mat_idx=8, bevel=mm(0.4))
    # Subtle side dovetail tabs + center recessed trench + dark 2.54mm tie-point grid pits
    for ty in (-mm(12.0), mm(12.0)):
        parts._add_box_to_bm(bm, (mm(1.5), mm(4.5), mm(6.0)), (bb_x + mm(17.8), bb_y + ty, z_deck + mm(3.5)), mat_idx=8)
    parts._add_box_to_bm(bm, (mm(2.6), mm(44.0), mm(0.8)), (bb_x, bb_y, bb_top - mm(0.2)), mat_idx=4)
    for r_i in range(17):
        py = bb_y - mm(20.32) + r_i * mm(2.54)
        for col_dx in (-mm(12.7), -mm(10.16), -mm(7.62), -mm(5.08), -mm(2.54), mm(2.54), mm(5.08), mm(7.62), mm(10.16), mm(12.7)):
            parts._add_box_to_bm(bm, (mm(0.85), mm(0.85), mm(0.25)), (bb_x + col_dx, py, bb_top + mm(0.05)), mat_idx=4)
    # 4 vertical black male Dupont pin housings seated on exact 2.54mm breadboard tie-points beside HC-05
    for k in range(4):
        py_bb = bb_y - mm(3.81) + k * mm(2.54)
        parts._add_box_to_bm(bm, (mm(2.4), mm(2.4), mm(6.2)), (bb_x - mm(7.62), py_bb, bb_top + mm(3.1)), mat_idx=4)

    # Two-Sided Upright HC-05 Bluetooth Module (tilted -10 deg around Y)
    piv_hc = Matrix.Translation((bb_x - mm(2.0), bb_y, bb_top + mm(19.5))) @ Matrix.Rotation(math.radians(-10.0), 4, "Y")
    hc_elems = [
        (mm(1.6), mm(16.0), mm(37.0), (0.0, 0.0, 0.0), 0),           # Main blue carrier PCB
        (mm(1.2), mm(13.0), mm(26.5), (-mm(1.2), 0.0, mm(3.0)), 9),  # Inner (-X) green daughterboard
        (mm(0.8), mm(5.2),  mm(5.2),  (-mm(1.8), 0.0, mm(10.0)), 4), # Inner CSR BC417 QFN IC
        (mm(0.8), mm(5.2),  mm(4.2),  (-mm(1.8), 0.0, mm(2.0)), 4),  # Inner flash IC
        (mm(0.8), mm(2.4),  mm(3.8),  (-mm(1.8), 0.0, -mm(4.0)), 5), # Silver crystal
        (mm(0.8), mm(1.4),  mm(1.4),  (-mm(1.8), 0.0, -mm(8.0)), 11),# Status LED
        (mm(2.5), mm(14.5), mm(3.2),  (0.0, 0.0, -mm(19.0)), 4),     # 6-pin right-angle header block
        # Outward (+X) backplane details (visible in Side View!): SOT-23 regulator + silkscreen bars + gold RF zigzag!
        (mm(0.7), mm(2.8),  mm(1.8),  (mm(1.0), 0.0, -mm(8.5)), 4),
        (mm(0.4), mm(10.5), mm(0.8),  (mm(0.9), 0.0, mm(1.0)), 12),
        (mm(0.4), mm(9.5),  mm(0.8),  (mm(0.9), 0.0, -mm(2.0)), 12),
        (mm(0.4), mm(8.5),  mm(0.8),  (mm(0.9), 0.0, -mm(5.0)), 12),
    ]
    for sx, sy, sz, pos, mi in hc_elems:
        ret_h = bmesh.ops.create_cube(bm, size=1.0, matrix=piv_hc @ Matrix.Translation(pos) @ Matrix.Diagonal((sx, sy, sz, 1.0)))
        parts._assign_mat_to_bm_faces(list({f for v in ret_h["verts"] for f in v.link_faces}), mi)
    # 5-segment gold meandering RF antenna trace at top of HC-05 + 6 plated bottom rings + 2x7 castellated pads!
    for seg_i in range(5):
        z_a = mm(12.5) + seg_i * mm(1.1)
        ret_a = bmesh.ops.create_cube(bm, size=1.0, matrix=piv_hc @ Matrix.Translation((mm(0.9), 0.0, z_a)) @ Matrix.Diagonal((mm(0.3), mm(10.0), mm(0.45), 1.0)))
        parts._assign_mat_to_bm_faces(list({f for v in ret_a["verts"] for f in v.link_faces}), 6)
    for k in range(6):
        py_r = -mm(6.35) + k * mm(2.54)
        ret_r = bmesh.ops.create_cube(bm, size=1.0, matrix=piv_hc @ Matrix.Translation((mm(0.9), py_r, -mm(15.2))) @ Matrix.Diagonal((mm(0.3), mm(1.4), mm(1.4), 1.0)))
        parts._assign_mat_to_bm_faces(list({f for v in ret_r["verts"] for f in v.link_faces}), 5)
    for k in range(7):
        pz_c = -mm(7.0) + k * mm(3.2)
        for sy_c in (-mm(6.5), mm(6.5)):
            ret_c2 = bmesh.ops.create_cube(bm, size=1.0, matrix=piv_hc @ Matrix.Translation((-mm(1.3), sy_c, pz_c)) @ Matrix.Diagonal((mm(0.9), mm(0.9), mm(1.2), 1.0)))
            parts._assign_mat_to_bm_faces(list({f for v in ret_c2["verts"] for f in v.link_faces}), 6)

    # Black Dupont Plug Blocks seated on Arduino Uno female headers (Right HC-05 block, Left L298N 6-pin block, Left Servo block)
    uno_right_x = uno_x + uno_w * 0.5 - mm(3.2)
    uno_left_x = uno_x - uno_w * 0.5 + mm(3.2)
    parts._add_box_to_bm(bm, (mm(3.6), mm(11.0), mm(7.5)), (uno_right_x, uno_y + mm(4.8), uno_top + mm(10.8)), mat_idx=4, bevel=mm(0.15))
    parts._add_box_to_bm(bm, (mm(3.6), mm(16.0), mm(7.5)), (uno_left_x, uno_y + mm(8.6), uno_top + mm(10.8)), mat_idx=4, bevel=mm(0.15))
    parts._add_box_to_bm(bm, (mm(3.6), mm(13.0), mm(7.5)), (uno_left_x, uno_y - mm(7.0), uno_top + mm(10.8)), mat_idx=4, bevel=mm(0.15))

    # 2 Snug Cylindrical Black Mini Zip-Tie Sleeves gripping the arm servo ribbon bundle (zero hollow floating squares!)
    for z_loc, tilt_x, yaw_z in (
        ((-mm(8.5), mm(34.0), mm(95.5)), math.radians(55.0), math.radians(6.0)),
        ((-mm(9.5), mm(20.0), mm(73.0)), math.radians(48.0), math.radians(10.0)),
    ):
        piv_zt = Matrix.Translation(z_loc) @ Matrix.Rotation(yaw_z, 4, "Z") @ Matrix.Rotation(tilt_x, 4, "X")
        ret_z = bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=16,
            radius1=mm(2.6), radius2=mm(2.6), depth=mm(2.0),
            matrix=piv_zt @ Matrix.Rotation(math.pi * 0.5, 4, "X"),
        )
        parts._assign_mat_to_bm_faces(list({f for v in ret_z["verts"] for f in v.link_faces}), 4)
        ret_zh = bmesh.ops.create_cube(
            bm, size=1.0,
            matrix=piv_zt @ Matrix.Translation((-mm(2.6), 0.0, 0.0)) @ Matrix.Diagonal((mm(1.4), mm(2.0), mm(1.4), 1.0)),
        )
        parts._assign_mat_to_bm_faces(list({f for v in ret_zh["verts"] for f in v.link_faces}), 4)

    # 4 Silver Solder Beads at exact TT motor brass tab tips (±35.0, +5.7, 28.5 / 19.5 mm)
    for mx_tab in (-mm(35.0), mm(35.0)):
        for mz_tab in (mm(28.5), mm(19.5)):
            parts._add_cyl_to_bm(bm, mm(1.1), mm(2.2), 12, (mx_tab, mm(5.7), mz_tab), (math.pi * 0.5, 0.0, 0.0), mat_idx=5)

    mat_list = [
        mats["pcb_uno"], mats["header_red"], mats["heatsink_black"], mats["terminal_blue"], mats["ic_dark"],
        mats["metal_steel"], mats["metal_gold"], mats["cell_blue"], mats["breadboard_white"], mats["pcb_bt_green"],
        mats["led_green"], mats["led_red"], mats["jst_white"],
    ]
    elec_obj = parts._finalize_bm_object(bm, "PickPlace_Electronics", mat_list, collection, smooth=False)

    # =========================================================================
    # REALISTIC 3-WIRE SERVO RIBBONS & EXACT HOLE/TERMINAL WIRING (1:1 Photos!)
    # =========================================================================
    wire_defs = []

    def add_servo_ribbon(prefix: str, pts: list[tuple[float, float, float]], off_vec=(mm(1.15), 0.0, 0.0)):
        ox, oy, oz = off_vec
        for suffix, mult, w_mat in (
            ("Brn", -1.0, mats["wire_brown"]),
            ("Red",  0.0, mats["wire_red"]),
            ("Org",  1.0, mats["wire_orange"]),
        ):
            shifted = [(x + ox * mult, y + oy * mult, z + oz * mult) for (x, y, z) in pts]
            wire_defs.append((f"{prefix}_{suffix}", w_mat, shifted))

    uno_hdr_top_z = uno_top + mm(17.5)
    uno_hdr_in_z = uno_top + mm(13.0)

    # 1) Servo #4 (Gripper): starts inside rear-bottom grommet -> loops under forearm -> behind wrist
    #    -> passes DEAD-CENTER through Zip-Tie #1 & Zip-Tie #2 -> drops vertically into Uno Left Servo header!
    add_servo_ribbon("PP_Srv4", [
        (0.0, mm(79.5), mm(112.5)),
        (0.0, mm(70.0), mm(100.5)),
        (0.0, mm(56.0), mm(128.0)),
        (-mm(10.5), mm(48.0), mm(125.0)),
        (-mm(9.5), mm(39.0), mm(110.0)),
        (-mm(8.5), mm(34.5), mm(96.3)),
        (-mm(8.5), mm(33.5), mm(94.7)),
        (-mm(9.5), mm(20.5), mm(73.7)),
        (-mm(9.5), mm(19.5), mm(72.3)),
        (-mm(18.0), mm(4.0), mm(62.0)),
        (uno_left_x, uno_y - mm(3.2), uno_hdr_top_z),
        (uno_left_x, uno_y - mm(3.2), uno_hdr_in_z),
    ])

    # 2) Servo #3 (Elbow): starts at elbow servo exit -> Zip-Tie #1 & Zip-Tie #2 -> drops vertically into Uno Left Servo header
    add_servo_ribbon("PP_Srv3", [
        (-mm(9.5), mm(50.0), mm(101.0)),
        (-mm(8.5), mm(34.5), mm(96.0)),
        (-mm(8.5), mm(33.5), mm(94.4)),
        (-mm(9.5), mm(20.5), mm(73.4)),
        (-mm(9.5), mm(19.5), mm(72.0)),
        (-mm(18.5), mm(2.0), mm(60.0)),
        (uno_left_x, uno_y - mm(5.8), uno_hdr_top_z),
        (uno_left_x, uno_y - mm(5.8), uno_hdr_in_z),
    ])

    # 3) Servo #2 (Shoulder): starts at shoulder servo exit -> Zip-Tie #2 -> drops vertically into Uno Left Servo header
    add_servo_ribbon("PP_Srv2", [
        (-mm(9.5), mm(44.0), mm(74.0)),
        (-mm(9.5), mm(20.5), mm(73.1)),
        (-mm(9.5), mm(19.5), mm(71.7)),
        (-mm(19.0), 0.0, mm(58.5)),
        (uno_left_x, uno_y - mm(8.4), uno_hdr_top_z),
        (uno_left_x, uno_y - mm(8.4), uno_hdr_in_z),
    ])

    # 4) Servo #1 (Base): starts cleanly inside base SG90 housing -> sweeps ACROSS open front pedestal window (Photo #4!)
    #    -> wraps around left side of white pedestal -> drops vertically into Uno Left Servo header!
    add_servo_ribbon("PP_Srv1", [
        (mm(6.0), mm(52.5), mm(46.5)),
        (mm(4.0), mm(57.5), mm(46.5)),
        (-mm(6.0), mm(58.5), mm(46.5)),
        (-mm(14.5), mm(55.0), mm(46.5)),
        (-mm(15.5), mm(36.0), mm(48.0)),
        (-mm(15.0), mm(14.0), mm(52.0)),
        (uno_left_x, uno_y - mm(11.0), uno_hdr_top_z),
        (uno_left_x, uno_y - mm(11.0), uno_hdr_in_z),
    ], off_vec=(0.0, 0.0, mm(1.1)))

    # 5) HC-05 Breadboard jumpers: exit vertically from top of each 2.54mm Dupont housing -> arch -> drop vertically into Uno Right header
    for k, (j_name, w_mat) in enumerate((
        ("PP_BT_Red", mats["wire_red"]),
        ("PP_BT_Blk", mats["wire_black"]),
        ("PP_BT_Yel", mats["wire_yellow"]),
        ("PP_BT_Org", mats["wire_orange"]),
    )):
        py_bb = bb_y - mm(3.81) + k * mm(2.54)
        py_uno = uno_y + mm(1.0) + k * mm(2.54)
        wire_defs.append((j_name, w_mat, [
            (bb_x - mm(7.62), py_bb, bb_top + mm(6.0)),
            (bb_x - mm(7.62), py_bb, bb_top + mm(10.5)),
            (bb_x - mm(15.0), py_bb - mm(12.0), bb_top + mm(15.5)),
            (uno_right_x, py_uno, uno_hdr_top_z),
            (uno_right_x, py_uno, uno_hdr_in_z),
        ]))

    # 6) L298N 6-wire control rainbow: exit vertically from front 6-pin Dupont block (2.54mm pitch)
    #    -> arch over L298N capacitors (clearing heatsink) -> drop vertically into Uno Left Digital header!
    for idx, w_mat in enumerate((
        mats["wire_yellow"], mats["wire_orange"],
        mats["wire_purple"], mats["wire_blue"],
        mats["wire_white"], mats["wire_red"],
    )):
        px_l2 = l2_x - mm(12.35) + idx * mm(2.54)
        py_uno_l2 = uno_y + mm(15.0) - idx * mm(2.54)
        wire_defs.append((f"PP_L2_Ctrl_{idx}", w_mat, [
            (px_l2, l2_y + mm(17.5), l2_top + mm(9.2)),
            (px_l2, l2_y + mm(17.5), l2_top + mm(14.5)),
            (px_l2 - mm(2.0), l2_y + mm(4.0), l2_top + mm(21.0)),
            (px_l2 - mm(1.5), mm(12.0), mm(57.0)),
            (uno_left_x, py_uno_l2, uno_hdr_top_z),
            (uno_left_x, py_uno_l2, uno_hdr_in_z),
        ]))

    # 7) 18650 Battery Leads:
    #    - Right pair (Red + Black) -> straight into rear tail of plugged-in black DC barrel plug on Uno
    for b_name, w_mat, dx_b in (
        ("PP_Bat_DC_Red", mats["wire_red"], mm(0.8)),
        ("PP_Bat_DC_Blk", mats["wire_black"], -mm(0.8)),
    ):
        wire_defs.append((b_name, w_mat, [
            (bat_x + mm(35.0), bat_y + mm(12.0), z_deck + mm(8.0)),
            (mm(24.0), -mm(52.0), mm(46.0)),
            (dc_x + dx_b, dc_y - mm(17.2), uno_top + mm(5.4)),
            (dc_x + dx_b, dc_y - mm(14.5), uno_top + mm(5.4)),
        ]))

    #    - Left power pair (Red +12V, Black GND) -> outer-left deck channel (clearing Uno) -> L298N 3-pin KF301 (+12V, GND)
    for b_name, w_mat, x_ch, x_pin in (
        ("PP_Bat_L2_Red", mats["wire_red"], -mm(41.0), l2_x - mm(15.58)),
        ("PP_Bat_L2_Blk", mats["wire_black"], -mm(39.0), l2_x - mm(10.5)),
    ):
        wire_defs.append((b_name, w_mat, [
            (bat_x - mm(35.0), bat_y + mm(12.0), z_deck + mm(8.0)),
            (x_ch, -mm(44.0), mm(42.0)),
            (x_ch, -mm(10.0), mm(42.0)),
            (x_pin, l2_y - mm(21.2), l2_top + mm(3.6)),
            (x_pin, l2_y - mm(18.0), l2_top + mm(3.6)),
        ]))

    # 8) Underside Left & Right TT Motor Leads -> soldered directly to exact brass tabs (±35.0, +5.7, 28.5 / 19.5 mm)
    #    -> pass DEAD-CENTER through Boolean oval deck holes (-35, +6) and (+26.5, +4) -> L298N KF301 dark tunnels!
    wire_defs.append(("PP_Mtr_L_Red", mats["wire_red"], [
        (-mm(35.0), mm(5.7), mm(28.5)),
        (-mm(34.2), mm(8.5), mm(28.8)),
        (-mm(34.2), mm(6.0), mm(33.5)),
        (-mm(34.2), mm(6.0), mm(38.5)),
        (l2_x - mm(23.5), l2_y + mm(2.0) + mm(2.54), l2_top + mm(3.6)),
        (l2_x - mm(21.0), l2_y + mm(2.0) + mm(2.54), l2_top + mm(3.6)),
        (l2_x - mm(18.0), l2_y + mm(2.0) + mm(2.54), l2_top + mm(3.6)),
    ]))
    wire_defs.append(("PP_Mtr_L_Blk", mats["wire_black"], [
        (-mm(35.0), mm(5.7), mm(19.5)),
        (-mm(36.2), mm(9.8), mm(21.5)),
        (-mm(36.0), mm(8.2), mm(28.0)),
        (-mm(35.8), mm(6.0), mm(33.5)),
        (-mm(35.8), mm(6.0), mm(38.5)),
        (l2_x - mm(23.5), l2_y + mm(2.0) - mm(2.54), l2_top + mm(3.6)),
        (l2_x - mm(21.0), l2_y + mm(2.0) - mm(2.54), l2_top + mm(3.6)),
        (l2_x - mm(18.0), l2_y + mm(2.0) - mm(2.54), l2_top + mm(3.6)),
    ]))

    wire_defs.append(("PP_Mtr_R_Red", mats["wire_red"], [
        (mm(35.0), mm(5.7), mm(28.5)),
        (mm(32.0), mm(8.5), mm(28.5)),
        (mm(27.3), mm(4.0), mm(28.5)),
        (mm(27.3), mm(4.0), mm(33.5)),
        (mm(27.3), mm(4.0), mm(39.5)),
        (mm(12.0), mm(12.5), mm(41.5)),
        (l2_x + mm(10.5) + mm(2.54), l2_y - mm(21.2), l2_top + mm(3.6)),
        (l2_x + mm(10.5) + mm(2.54), l2_y - mm(18.0), l2_top + mm(3.6)),
    ]))
    wire_defs.append(("PP_Mtr_R_Blk", mats["wire_black"], [
        (mm(35.0), mm(5.7), mm(19.5)),
        (mm(31.5), mm(9.5), mm(21.5)),
        (mm(25.7), mm(6.5), mm(27.5)),
        (mm(25.7), mm(4.0), mm(33.5)),
        (mm(25.7), mm(4.0), mm(39.5)),
        (mm(12.0), mm(12.5), mm(41.5)),
        (l2_x + mm(10.5) - mm(2.54), l2_y - mm(21.2), l2_top + mm(3.6)),
        (l2_x + mm(10.5) - mm(2.54), l2_y - mm(18.0), l2_top + mm(3.6)),
    ]))

    wire_objs = [
        parts.build_wire_mesh(w_name, w_pts, w_mat, collection, radius=mm(0.72), resolution=10)
        for (w_name, w_mat, w_pts) in wire_defs
    ]

    bpy.context.view_layer.update()
    with bpy.context.temp_override(
        active_object=elec_obj,
        selected_objects=[elec_obj] + wire_objs,
        selected_editable_objects=[elec_obj] + wire_objs,
    ):
        res = bpy.ops.object.join()
        assert res == {"FINISHED"}, f"PickPlace wire join failed: {res}"

    return elec_obj


def build_pickplace_into(collection: bpy.types.Collection, mats: dict) -> list[bpy.types.Object]:
    chassis = build_pickplace_chassis(collection, mats)
    undercarriage = build_undercarriage(collection, mats)
    arm = build_pickplace_4dof_arm(collection, mats)
    electronics = build_pickplace_electronics_and_wires(collection, mats)

    wheel_l = build_five_spoke_tt_wheel("PickPlace_Wheel_L", collection, mats, side=-1)
    wheel_l.location = (-mm(61.5), -mm(44.0), mm(32.5))
    wheel_r = build_five_spoke_tt_wheel("PickPlace_Wheel_R", collection, mats, side=1)
    wheel_r.location = (mm(61.5), -mm(44.0), mm(32.5))

    return [chassis, arm, electronics, wheel_l, wheel_r] + undercarriage


def setup_fast_studio_and_render(scene: bpy.types.Scene):
    studio_col = bpy.data.collections.new("Studio")
    scene.collection.children.link(studio_col)

    world = bpy.data.worlds.new("Studio_World")
    scene.world = world
    bg = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs["Color"].default_value = (0.94, 0.95, 0.97, 1.0)
        bg.inputs["Strength"].default_value = 0.55

    bm_f = bmesh.new()
    bmesh.ops.create_grid(bm_f, x_segments=1, y_segments=1, size=2.4)
    m_f = bpy.data.meshes.new("Studio_Floor_Mesh")
    bm_f.to_mesh(m_f)
    bm_f.free()
    floor_obj = bpy.data.objects.new("Studio_Floor", m_f)
    floor_obj.data.materials.append(parts.get_or_create_material("MAT_Studio_Floor", "#F4F6FA", metallic=0.0, roughness=0.85))
    studio_col.objects.link(floor_obj)
    floor_obj.hide_viewport = True
    floor_obj.hide_set(True)

    for lname, loc, rot, energy, sz in (
        ("Key_Light", (0.35, 0.35, 0.60), (math.radians(42), 0.0, math.radians(145)), 26.0, 0.55),
        ("Fill_Light", (-0.38, -0.25, 0.52), (math.radians(-35), 0.0, math.radians(-35)), 18.0, 0.65),
        ("Top_Softbox", (0.0, 0.0, 0.72), (0.0, 0.0, 0.0), 12.0, 0.75),
    ):
        ld = bpy.data.lights.new(lname, type="AREA")
        ld.energy = energy
        ld.size = sz
        lo = bpy.data.objects.new(lname, ld)
        lo.location = loc
        lo.rotation_euler = rot
        studio_col.objects.link(lo)

    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 32
    scene.render.resolution_x = 800
    scene.render.resolution_y = 800
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

    cam_data = bpy.data.cameras.new("Studio_Camera")
    cam_obj = bpy.data.objects.new("Studio_Camera", cam_data)
    studio_col.objects.link(cam_obj)
    scene.camera = cam_obj
    os.makedirs(os.path.dirname(SIDE_RENDER_OUT), exist_ok=True)

    # 1) Right Side View (+X) matching Photo #1
    cam_data.type = "PERSP"
    cam_data.lens = 50.0
    cam_obj.location = (0.36, 0.02, 0.088)
    cam_obj.rotation_euler = (Vector((0.0, 0.02, 0.068)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = SIDE_RENDER_OUT
    bpy.ops.render.render(write_still=True)

    # 2) Rear View (-Y) matching Photo #2
    cam_obj.location = (0.0, -0.34, 0.105)
    cam_obj.rotation_euler = (Vector((0.0, 0.0, 0.062)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = REAR_RENDER_OUT
    bpy.ops.render.render(write_still=True)

    # 3) Top View matching Photo #3
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 0.275
    cam_obj.location = (0.0, 0.025, 0.48)
    cam_obj.rotation_euler = (0.0, 0.0, 0.0)
    scene.render.filepath = TOP_RENDER_OUT
    bpy.ops.render.render(write_still=True)

    # 4) Front View (+Y) matching Photo #4
    cam_data.type = "PERSP"
    cam_data.lens = 50.0
    cam_obj.location = (0.0, 0.36, 0.090)
    cam_obj.rotation_euler = (Vector((0.0, 0.02, 0.068)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = FRONT_RENDER_OUT
    bpy.ops.render.render(write_still=True)


def main():
    clear_scene()
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    pp_col = bpy.data.collections.new("E_PickPlace_V1")
    scene.collection.children.link(pp_col)
    mats = get_pickplace_materials()

    pp_objs = build_pickplace_into(pp_col, mats)

    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in pp_objs:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )

    setup_fast_studio_and_render(scene)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

    total_polys = sum(len(o.data.polygons) for o in pp_objs if o.type == "MESH")
    print("=== PHASE 4: E-PICK-AND-PLACE V1 BUILD SUMMARY ===")
    print(f"Objects ({len(pp_objs)}): {[o.name for o in pp_objs]}")
    print(f"Total Polygons: {total_polys}")
    print(f"GLB Output (Draco): {GLB_OUT} ({os.path.getsize(GLB_OUT) / 1024:.1f} KB)")

    # =========================================================================
    # Combine ALL 4 ROBOTS side-by-side in erovoutika-robots-lineup.blend!
    # =========================================================================
    for o in pp_objs:
        o.location.x += mm(330.0)

    for blend_path, col_name, shift_x in (
        (SOCCERBOT_BLEND, "E_SoccerBot_V1", mm(-330.0)),
        (SUMO_BLEND,      "E_Mega_Sumo_V1", mm(-110.0)),
        (MAZEBOT_BLEND,   "ERO_MazeBot_V1", mm(110.0)),
    ):
        if os.path.exists(blend_path):
            with bpy.data.libraries.load(blend_path, link=False) as (data_from, data_to):
                if col_name in data_from.collections:
                    data_to.collections = [col_name]
            for col in data_to.collections:
                if col is not None:
                    scene.collection.children.link(col)
                    for obj in col.objects:
                        obj.location.x += shift_x

    cam = bpy.data.objects.get("Studio_Camera")
    if cam:
        cam.data.type = "PERSP"
        cam.data.lens = 50.0
        cam.location = (0.0, 0.95, 0.48)
        cam.rotation_euler = (Vector((0.0, 0.0, 0.05)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    bpy.ops.wm.save_as_mainfile(filepath=LINEUP_BLEND_OUT)
    print(f"4-Robot Lineup Saved: {LINEUP_BLEND_OUT}")


if __name__ == "__main__":
    main()
