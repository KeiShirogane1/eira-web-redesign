"""
build_e_mega_sumo_v1.py — 1:1 HD Top-View Matched Blender 5.3 builder for Phase 2: E-MEGA SUMO V1
Matched feature-by-feature against the user's HD top-down & 3/4 close-up hardware photos.

Outputs:
  - Standalone Blend:  d:\\.EROVOUTIKA_WEB\\blender-scripts\\e-mega-sumo-v1.blend
  - Standalone GLB:    d:\\.EROVOUTIKA_WEB\\landing-page\\public\\robots\\e-mega-sumo-v1.glb
  - Lineup Blend:      d:\\.EROVOUTIKA_WEB\\blender-scripts\\erovoutika-robots-lineup.blend (Phase 1 + Phase 2)
  - Top Ortho Render:  C:\\Users\\VillianInGlasses\\.gemini\\antigravity\\brain\\e3e5ecd0-55ce-4e5e-81aa-0fd7ce86ad44\\scratch\\e_mega_sumo_v1_top_ortho.png
  - Shield Close-Up:   C:\\Users\\VillianInGlasses\\.gemini\\antigravity\\brain\\e3e5ecd0-55ce-4e5e-81aa-0fd7ce86ad44\\scratch\\e_mega_sumo_v1_shield_closeup.png
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import erobot_parts as parts
from erobot_parts import mm

BLEND_OUT = r"d:\.EROVOUTIKA_WEB\blender-scripts\e-mega-sumo-v1.blend"
LINEUP_BLEND_OUT = r"d:\.EROVOUTIKA_WEB\blender-scripts\erovoutika-robots-lineup.blend"
SOCCERBOT_BLEND = r"d:\.EROVOUTIKA_WEB\blender-scripts\e-soccerbot-v1.blend"
GLB_OUT = r"d:\.EROVOUTIKA_WEB\landing-page\public\robots\e-mega-sumo-v1.glb"
TOP_RENDER_OUT = r"C:\Users\VillianInGlasses\.gemini\antigravity\brain\e3e5ecd0-55ce-4e5e-81aa-0fd7ce86ad44\scratch\e_mega_sumo_v1_top_ortho.png"
CLOSEUP_RENDER_OUT = r"C:\Users\VillianInGlasses\.gemini\antigravity\brain\e3e5ecd0-55ce-4e5e-81aa-0fd7ce86ad44\scratch\e_mega_sumo_v1_shield_closeup.png"
FRONT_RENDER_OUT = r"C:\Users\VillianInGlasses\.gemini\antigravity\brain\e3e5ecd0-55ce-4e5e-81aa-0fd7ce86ad44\scratch\e_mega_sumo_v1_front_34.png"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_sumo_materials() -> dict:
    mats = parts.get_erovoutika_materials()
    mats["black_pla"] = parts.get_or_create_material("MAT_Sumo_Black_PLA", "#15171C", metallic=0.03, roughness=0.40, style="pla")
    mats["blade_black"] = parts.get_or_create_material("MAT_Sumo_Blade_Black", "#101216", metallic=0.05, roughness=0.30, style="pla")
    mats["cyan_pla"] = parts.get_or_create_material("MAT_Sumo_Blue_Motor", "#2486DE", metallic=0.02, roughness=0.34, style="molded")
    mats["sleeve_blue"] = parts.get_or_create_material("MAT_Sumo_Sleeve_Blue", "#1458C8", metallic=0.02, roughness=0.36, style="molded")
    mats["heatsink_black"] = parts.get_or_create_material("MAT_Heatsink_Black", "#0C0E12", metallic=0.72, roughness=0.30, style="brushed")
    mats["jst_white"] = parts.get_or_create_material("MAT_JST_White", "#F2F4F8", metallic=0.0, roughness=0.38, style="molded")
    mats["wire_yellow"] = parts.get_or_create_material("MAT_Wire_Yellow", "#F2C620", metallic=0.02, roughness=0.40)
    mats["wire_orange"] = parts.get_or_create_material("MAT_Wire_Orange", "#E86818", metallic=0.02, roughness=0.40)
    mats["wire_green"] = parts.get_or_create_material("MAT_Wire_Green", "#1CA64C", metallic=0.02, roughness=0.40)
    mats["wire_blue"] = parts.get_or_create_material("MAT_Wire_Blue", "#1D6FD8", metallic=0.02, roughness=0.40)
    mats["wire_purple"] = parts.get_or_create_material("MAT_Wire_Purple", "#7C3AED", metallic=0.02, roughness=0.40)
    mats["wire_white"] = parts.get_or_create_material("MAT_Wire_White", "#ECEFF4", metallic=0.02, roughness=0.42)
    mats["pcb_green"] = parts.get_or_create_material("MAT_Sumo_PCB_Green", "#167A40", metallic=0.05, roughness=0.34, style="solder_mask")
    mats["ir_lens"] = parts.get_or_create_material("MAT_IR_Lens_Dark", "#1A0B0F", metallic=0.18, roughness=0.12)
    return mats


def extrude_2d_polygon(bm: bmesh.types.BMesh, pts_xy: list[tuple[float, float]], z_bot: float, z_top: float, mat_idx: int = 0):
    bot_v = [bm.verts.new((x, y, z_bot)) for (x, y) in pts_xy]
    top_v = [bm.verts.new((x, y, z_top)) for (x, y) in pts_xy]
    n = len(pts_xy)
    bm.faces.new(list(reversed(bot_v)))
    bm.faces.new(top_v)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bot_v[i], bot_v[j], top_v[j], top_v[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.material_index = mat_idx


def build_sumo_chassis(collection: bpy.types.Collection, mats: dict) -> bpy.types.Object:
    """
    Build the EXACT black FDM PLA E-Mega Sumo V1 chassis matching the HD top-down photo:
      - Full-width front bumper bar X=-78..+78, Y=+56..+78 with angled front sensor nose
      - Straight side walls at X=±58 between front & rear wheels
      - 45-degree chamfered rear corners from (±58, -66) inward to (±33, -92)
      - 2 REAL oval wire pass-through holes at (X=-35, Y=-14) and (X=+42, Y=-16)
      - Proud rear black rectangular battery enclosure (66 x 24 x 20 mm) at Y=-84
    """
    # 1) Pure watertight upper deck plate (Z = 47.5..52.5 mm) for clean EXACT boolean oval wire holes
    bm_plate = bmesh.new()
    right_half = [
        (mm(33.0), mm(-92.0)),   # rear chamfer inner end
        (mm(58.0), mm(-66.0)),   # rear chamfer outer corner (45 deg)
        (mm(58.0), mm(56.0)),    # straight side wall
        (mm(78.0), mm(56.0)),    # wide front bumper bar rear edge
        (mm(78.0), mm(74.0)),    # wide front bumper bar outer corner
        (mm(56.0), mm(74.0)),    # step inward to angled front sensor nose
        (mm(34.0), mm(82.0)),    # front nose chamfer
        (mm(18.0), mm(82.0)),
    ]
    poly_xy = right_half + [(-x, y) for (x, y) in reversed(right_half)]
    extrude_2d_polygon(bm_plate, poly_xy, mm(47.5), mm(52.5), mat_idx=0)

    plate_mesh = bpy.data.meshes.new("Sumo_Deck_Tmp_Mesh")
    bm_plate.to_mesh(plate_mesh)
    bm_plate.free()
    plate_obj = bpy.data.objects.new("Sumo_Deck_Tmp", plate_mesh)
    collection.objects.link(plate_obj)

    # Cut 2 oval wire pass-through holes (7.5 x 12 mm) + rear-left motor wire pass-through slot (6 x 11 mm)
    bm_cut = bmesh.new()
    for hx, hy, rx, ry in (
        (-mm(36.5), mm(-14.0), mm(3.8), mm(6.2)),
        (mm(38.5),  mm(-16.0), mm(3.8), mm(6.2)),
        (-mm(37.5), mm(-63.5), mm(3.0), mm(5.5)),  # RL motor wire pass-through slot to under-deck FL parallel bus
    ):
        ret = bmesh.ops.create_cone(bm_cut, cap_ends=True, cap_tris=False, segments=20, radius1=1.0, radius2=1.0, depth=mm(18.0))
        bmesh.ops.scale(bm_cut, vec=(rx, ry, 1.0), verts=ret["verts"])
        bmesh.ops.translate(bm_cut, vec=(hx, hy, mm(50.0)), verts=ret["verts"])

    bmesh.ops.recalc_face_normals(bm_cut, faces=bm_cut.faces)
    cut_mesh = bpy.data.meshes.new("Sumo_Deck_Cut_Mesh")
    bm_cut.to_mesh(cut_mesh)
    bm_cut.free()
    cut_obj = bpy.data.objects.new("Sumo_Deck_Cut", cut_mesh)
    collection.objects.link(cut_obj)

    mod = plate_obj.modifiers.new(name="Cut_Oval_Holes", type="BOOLEAN")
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

    # 2) Lower structural gearbox tub (Z = 18..48 mm)
    parts._add_box_to_bm(bm, (mm(114.0), mm(144.0), mm(30.0)), (0.0, mm(-8.0), mm(33.0)), mat_idx=0, bevel=mm(1.0))

    # 3) Rear black rectangular battery enclosure (66 x 24 x 20 mm proud above deck, matching HD Photo #1 & #2!)
    parts._add_box_to_bm(bm, (mm(66.0), mm(24.0), mm(46.0)), (0.0, mm(-82.0), mm(49.5)), mat_idx=0, bevel=mm(0.8))

    # 4) Small raised black mounting boss rings flanking the L298N front corners & rear of Nano shield (visible in HD Photo #4!)
    for bx, by in ((-mm(25.0), mm(46.0)), (mm(27.0), mm(46.0)), (-mm(11.0), mm(-58.0))):
        parts._add_cyl_to_bm(bm, mm(3.2), mm(2.6), 16, (bx, by, mm(53.8)), mat_idx=0)
        parts._add_cyl_to_bm(bm, mm(1.6), mm(0.6), 12, (bx, by, mm(55.0)), mat_idx=2)

    # 5) Side wall silver M3 screws between front & rear wheels
    for side in (-1, 1):
        for sz in (mm(30.0), mm(45.0)):
            m_s = Matrix.Translation((side * mm(57.3), mm(-18.0), sz)) @ Matrix.Rotation(side * math.pi * 0.5, 4, "Y")
            ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=14, radius1=mm(2.0), radius2=mm(2.0), depth=mm(0.8), matrix=m_s)
            for f in {f for v in ret["verts"] for f in v.link_faces}:
                f.material_index = 1

    return parts._finalize_bm_object(
        bm, "Sumo_Chassis", [mats["black_pla"], mats["metal_steel"], mats["header_black"]],
        collection, smooth=False
    )


def build_front_plow_blade(collection: bpy.types.Collection, mats: dict) -> bpy.types.Object:
    """
    Full wheel-to-wheel matte-black concave sumo plow blade matching the HD front photo:
      - Width 170 mm (X = -85..+85 mm), crisp flat top lip (Z = 51 mm), smooth concave scoop to ground edge (Y = 98.5, Z = 1.5 mm)
      - 4 countersunk silver M3 Phillips screws across upper concave face (X = -34, -7, +7, +34) + 2 subtle lower outer dimples
    """
    bm = bmesh.new()
    p0 = Vector((mm(75.0), mm(50.5)))
    p1 = Vector((mm(78.0), mm(14.0)))
    p2 = Vector((mm(98.5), mm(1.5)))

    segs = 20
    curve_pts = []
    for i in range(segs + 1):
        t = i / segs
        omt = 1.0 - t
        pt = (omt * omt) * p0 + (2.0 * omt * t) * p1 + (t * t) * p2
        curve_pts.append((pt.x, pt.y))

    profile_yz = [
        (mm(65.0), mm(10.0)),
        (mm(65.0), mm(51.0)),
        (mm(75.0), mm(51.0)),
    ] + curve_pts + [
        (mm(98.5), mm(0.8)),
        (mm(84.0), mm(2.0)),
        (mm(70.0), mm(6.0)),
    ]

    half_w = mm(85.0)
    v_left = [bm.verts.new((-half_w, y, z)) for (y, z) in profile_yz]
    v_right = [bm.verts.new((half_w, y, z)) for (y, z) in profile_yz]
    n = len(profile_yz)
    bm.faces.new(list(reversed(v_left)))
    bm.faces.new(v_right)
    for i in range(n):
        j = (i + 1) % n
        f = bm.faces.new((v_left[i], v_left[j], v_right[j], v_right[i]))
        if 3 <= i < 3 + segs:
            f.smooth = True

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.material_index = 0

    # Evaluate exact point & outward normal on the concave Bezier at t=0.22 (Z ≈ 36 mm) for flush countersunk Phillips screws
    t_s = 0.22
    omt = 1.0 - t_s
    pt_s = (omt * omt) * p0 + (2.0 * omt * t_s) * p1 + (t_s * t_s) * p2
    dp_s = 2.0 * omt * (p1 - p0) + 2.0 * t_s * (p2 - p1)  # tangent (dy, dz)
    # Outward normal in YZ plane: rotate tangent +90 deg -> (-dz, dy) normalized
    nrm_yz = Vector((-dp_s.y, dp_s.x)).normalized()
    tilt_x = math.atan2(nrm_yz.x, nrm_yz.y)  # angle from +Z toward +Y

    for sx in (-mm(34.0), -mm(7.0), mm(7.0), mm(34.0)):
        m_scr = Matrix.Translation((sx, pt_s.x + nrm_yz.x * mm(0.35), pt_s.y + nrm_yz.y * mm(0.35))) @ Matrix.Rotation(-tilt_x, 4, "X")
        # Countersunk silver head + dark Phillips '+' recess
        ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=18, radius1=mm(2.6), radius2=mm(2.4), depth=mm(0.9), matrix=m_scr)
        for f in {f for v in ret["verts"] for f in v.link_faces}:
            f.material_index = 1
        for arm_s in ((mm(2.6), mm(0.65), mm(0.35)), (mm(0.65), mm(2.6), mm(0.35))):
            ret_p = bmesh.ops.create_cube(bm, size=1.0, matrix=m_scr @ Matrix.Translation((0.0, 0.0, mm(0.42))) @ Matrix.Diagonal((arm_s[0], arm_s[1], arm_s[2], 1.0)))
            for f in {f for v in ret_p["verts"] for f in v.link_faces}:
                f.material_index = 2

    # 2 subtle lower outer mounting dimples on the lower scoop (visible at left & right bottom in front photo)
    t_b = 0.72
    omt_b = 1.0 - t_b
    pt_b = (omt_b * omt_b) * p0 + (2.0 * omt_b * t_b) * p1 + (t_b * t_b) * p2
    dp_b = 2.0 * omt_b * (p1 - p0) + 2.0 * t_b * (p2 - p1)
    nrm_b = Vector((-dp_b.y, dp_b.x)).normalized()
    tilt_b = math.atan2(nrm_b.x, nrm_b.y)
    for sx in (-mm(64.0), mm(64.0)):
        m_dim = Matrix.Translation((sx, pt_b.x + nrm_b.x * mm(0.2), pt_b.y + nrm_b.y * mm(0.2))) @ Matrix.Rotation(-tilt_b, 4, "X")
        ret_d = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=12, radius1=mm(1.5), radius2=mm(1.2), depth=mm(0.6), matrix=m_dim)
        for f in {f for v in ret_d["verts"] for f in v.link_faces}:
            f.material_index = 2

    return parts._finalize_bm_object(
        bm, "Sumo_Front_Blade", [mats["blade_black"], mats["metal_steel"], mats["header_black"]],
        collection, smooth=False
    )


def build_upright_blue_tt_motor(name: str, collection: bpy.types.Collection, mats: dict, side: int, mx: float, my: float) -> bpy.types.Object:
    """
    Build one upright blue TT gearmotor matching BOTH top-down and front 3/4 HD photos:
      - Authentic stepped cross/slotted blue top ring + open front/rear windows revealing the brushed-silver 130 DC motor can inside!
      - Circular recessed black DC motor endcap + raised center boss
      - 2 silver solder blobs on the INNER face (Z=72 mm) where red & black leads solder directly
    """
    bm = bmesh.new()
    # Mats: 0=cyan_pla, 1=metal_steel, 2=ic_dark, 3=jst_white, 4=metal_gold

    # Lower gearbox + wheel axle shaft
    parts._add_box_to_bm(bm, (mm(17.5), mm(21.5), mm(34.5)), (0.0, 0.0, mm(35.25)), mat_idx=0, bevel=mm(0.6))
    parts._add_cyl_to_bm(bm, mm(2.7), mm(26.0), 16, (side * mm(15.0), 0.0, mm(32.5)), rot_euler=(0.0, math.pi * 0.5, 0.0), mat_idx=3)

    # Recessed dark mounting frame collar at deck level (Z=52.5..55 mm)
    parts._add_box_to_bm(bm, (mm(21.0), mm(24.0), mm(2.2)), (0.0, 0.0, mm(53.4)), mat_idx=2, bevel=mm(0.3))

    # Brushed-silver 130 DC motor canister inside the blue shroud (clearly gleaming through the front/rear open windows!)
    parts._add_cyl_to_bm(bm, mm(7.8), mm(22.5), 22, (0.0, 0.0, mm(64.5)), mat_idx=1)

    # Upright blue TT motor shroud built with 4 corner pillars + top/bottom rings so front & rear windows are genuinely OPEN!
    # Left & right solid side walls (X = ±6.6 mm)
    for sx in (-mm(6.6), mm(6.6)):
        parts._add_box_to_bm(bm, (mm(4.2), mm(17.2), mm(25.0)), (sx, 0.0, mm(65.0)), mat_idx=0, bevel=mm(0.8))
    # Top blue cross cap ring (Z = 73.5..77.6 mm) + bottom blue base collar (Z = 52.5..57.5 mm)
    parts._add_box_to_bm(bm, (mm(17.2), mm(17.2), mm(4.2)), (0.0, 0.0, mm(75.5)), mat_idx=0, bevel=mm(0.9))
    parts._add_box_to_bm(bm, (mm(17.2), mm(17.2), mm(5.0)), (0.0, 0.0, mm(55.0)), mat_idx=0, bevel=mm(0.6))
    # Narrower front & rear blue clamping ears (+Y / -Y) with an OPEN center window revealing the silver motor can
    for ey in (-mm(9.4), mm(9.4)):
        parts._add_box_to_bm(bm, (mm(11.0), mm(3.8), mm(3.8)), (0.0, ey, mm(75.3)), mat_idx=0, bevel=mm(0.5))
        parts._add_box_to_bm(bm, (mm(11.0), mm(3.8), mm(4.8)), (0.0, ey, mm(55.0)), mat_idx=0, bevel=mm(0.5))
        for px in (-mm(4.3), mm(4.3)):
            parts._add_box_to_bm(bm, (mm(2.4), mm(3.8), mm(24.5)), (px, ey, mm(64.8)), mat_idx=0, bevel=mm(0.4))
    # Subtle side vertical cooling slot indents on outer & inner walls
    for sx in (-mm(8.5), mm(8.5)):
        parts._add_box_to_bm(bm, (mm(1.0), mm(5.5), mm(16.0)), (sx, 0.0, mm(65.0)), mat_idx=2)

    # Top circular black DC motor endcap + raised dark center button boss
    parts._add_cyl_to_bm(bm, mm(5.6), mm(1.6), 20, (0.0, 0.0, mm(77.8)), mat_idx=2)
    parts._add_cyl_to_bm(bm, mm(2.4), mm(1.4), 16, (0.0, 0.0, mm(78.9)), mat_idx=2)
    parts._add_cyl_to_bm(bm, mm(1.0), mm(0.6), 12, (0.0, 0.0, mm(79.7)), mat_idx=1)

    # 2 inner brass solder tabs with shiny silver solder blobs (Z=72 mm, facing centerline)
    in_s = -side
    for ty in (-mm(4.5), mm(4.5)):
        parts._add_box_to_bm(bm, (mm(2.0), mm(2.0), mm(2.4)), (in_s * mm(9.0), ty, mm(72.0)), mat_idx=4)
        ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=mm(1.3))
        bmesh.ops.translate(bm, vec=(in_s * mm(10.0), ty, mm(72.0)), verts=ret["verts"])
        for f in {f for v in ret["verts"] for f in v.link_faces}:
            f.material_index = 1

    # Twin small silver mounting bolt tips at front/back inner base
    for sy in (-mm(11.2), mm(11.2)):
        parts._add_cyl_to_bm(bm, mm(1.2), mm(4.0), 10, (in_s * mm(3.5), sy, mm(57.5)), rot_euler=(math.pi * 0.5, 0.0, 0.0), mat_idx=1)

    obj = parts._finalize_bm_object(
        bm, name, [mats["cyan_pla"], mats["metal_steel"], mats["ic_dark"], mats["jst_white"], mats["metal_gold"]],
        collection, smooth=False
    )
    obj.location = (mx, my, 0.0)
    return obj


def build_front_and_side_sensors(collection: bpy.types.Collection, mats: dict) -> bpy.types.Object:
    """
    Build the EXACT 3-facet front Sharp GP2Y0A21YK0F IR sensor wall & side sensors matching BOTH top-down and front 3/4 HD photos:
      1) 3-facet black vertical bezel wall (Left -22 deg, Center 0 deg, Right +22 deg) rising behind the plow top edge
      2) 3 authentic Sharp GP2Y0A21YK0F twin-lens black IR housings facing forward (+Y) with:
         - Recessed rectangular emitter window + circular convex receiver lens dome
         - 2 shiny silver M3 Phillips pan-head mounting screws per sensor (6 gleaming front Phillips screws total!)
         - Detailed white 3-pin JST-PH top connector with 3 tiny silver crimp slots
         - Green rear PCB + protruding rear silver M3 bolt tails on left & right facets
      3) 2 Blue cylindrical sleeves flanking the L298N heatsink
      4) Twin vertical mid-flank side Sharp IR sensors in black frames with white JST plugs
    """
    bm = bmesh.new()
    # Mats: 0=black_pla, 1=pcb_green, 2=jst_white, 3=metal_steel, 4=ic_dark, 5=sleeve_blue

    z_deck = mm(52.5)

    def add_sharp_ir_facet(cx: float, cy: float, yaw: float, has_rear_pcb: bool = True):
        piv = Matrix.Translation((cx, cy, z_deck + mm(7.2))) @ Matrix.Rotation(yaw, 4, "Z")

        def _box(sz, pos, mi):
            m = piv @ Matrix.Translation(pos) @ Matrix.Diagonal((sz[0], sz[1], sz[2], 1.0))
            ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
            for f in {f for v in ret["verts"] for f in v.link_faces}:
                f.material_index = mi

        def _cyl(r, d, pos, rot_x, mi, segs=16):
            m = piv @ Matrix.Translation(pos) @ Matrix.Rotation(rot_x, 4, "X")
            ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r, depth=d, matrix=m)
            for f in {f for v in ret["verts"] for f in v.link_faces}:
                f.material_index = mi

        # 1) Vertical black mounting bezel wall behind the Sharp sensor (37.5 x 3.6 x 14.5 mm)
        _box((mm(37.5), mm(3.6), mm(14.5)), (0.0, mm(1.6), 0.0), 0)
        # 2) Molded Sharp GP2Y0A21YK0F black rectangular optical body protruding forward (+Y)
        _box((mm(26.5), mm(7.2), mm(12.2)), (0.0, mm(5.6), -mm(0.2)), 4)
        # Front faceplate trim + recessed optical twin-lens pocket
        _box((mm(24.0), mm(1.2), mm(9.2)), (0.0, mm(9.2), -mm(0.2)), 0)
        # Left optical emitter window (rectangular dark glossy lens + inner recess)
        _box((mm(6.8), mm(1.5), mm(6.2)), (-mm(6.2), mm(9.5), -mm(0.2)), 4)
        _cyl(mm(2.1), mm(1.2), (-mm(6.2), mm(9.8), -mm(0.2)), math.pi * 0.5, 0, segs=14)
        # Right optical receiver lens (circular recessed bezel + protruding dark dome)
        _cyl(mm(3.4), mm(1.6), (mm(6.2), mm(9.4), -mm(0.2)), math.pi * 0.5, 4, segs=18)
        _cyl(mm(2.3), mm(1.8), (mm(6.2), mm(9.9), -mm(0.2)), math.pi * 0.5, 0, segs=16)
        # Center vertical bridge rib between the two Sharp lenses
        _box((mm(2.4), mm(1.4), mm(8.4)), (0.0, mm(9.4), -mm(0.2)), 4)

        # 3) 2 Shiny Silver M3 Phillips Pan-Head Mounting Screws flanking left & right ears (facing +Y!)
        for sx_e in (-mm(15.6), mm(15.6)):
            # Mounting ear tab
            _box((mm(5.4), mm(3.2), mm(7.6)), (sx_e, mm(4.2), -mm(0.2)), 4)
            # Pan-head silver screw facing +Y
            _cyl(mm(2.55), mm(1.6), (sx_e, mm(6.4), -mm(0.2)), math.pi * 0.5, 3, segs=16)
            # Crisp dark Phillips '+' cross slot on the front face of the screw head
            _box((mm(2.5), mm(0.55), mm(0.65)), (sx_e, mm(7.2), -mm(0.2)), 4)
            _box((mm(0.65), mm(0.55), mm(2.5)), (sx_e, mm(7.2), -mm(0.2)), 4)

        # 4) Detailed White 3-Pin JST-PH Connector plugged into the top of the Sharp sensor
        _box((mm(8.4), mm(5.6), mm(6.8)), (0.0, mm(2.4), mm(9.2)), 2)
        # 3 tiny dark/silver crimp-window slots on the front face of the white JST housing
        for jx in (-mm(2.1), 0.0, mm(2.1)):
            _box((mm(1.0), mm(0.7), mm(3.2)), (jx, mm(5.1), mm(9.0)), 3)

        # 5) Rear green PCB & long protruding silver M3 bolt tails (for 1:1 top-down match!)
        if has_rear_pcb:
            _box((mm(24.0), mm(8.0), mm(1.8)), (0.0, -mm(3.0), -mm(1.2)), 1)
            for bx in (-mm(15.6), mm(15.6)):
                _cyl(mm(1.3), mm(12.5), (bx, -mm(5.5), -mm(0.2)), math.pi * 0.5, 3, segs=12)

    # 3-Facet Front Sharp IR Array (Left angled, Center straight, Right angled)
    add_sharp_ir_facet(-mm(37.5), mm(61.5), math.radians(22.0),  has_rear_pcb=True)
    add_sharp_ir_facet(mm(1.0),   mm(68.2), 0.0,                 has_rear_pcb=False)
    add_sharp_ir_facet(mm(39.0),  mm(61.5), math.radians(-22.0), has_rear_pcb=True)

    # 3) Two blue cylinders/sleeves flanking the L298N heatsink at front (X=-16.5 / +19.5, Y=+56)
    for bx in (-mm(16.5), mm(19.5)):
        parts._add_cyl_to_bm(bm, mm(3.3), mm(14.5), 16, (bx, mm(57.5), z_deck + mm(6.5)), rot_euler=(math.pi * 0.5, 0.0, 0.0), mat_idx=5)

    # 4) Twin vertical mid-flank green side-sensor PCBs (X=±57, Y=-14) in black housings with white JST plugs
    for side in (-1, 1):
        sx, sy = side * mm(55.5), mm(-15.0)
        parts._add_box_to_bm(bm, (mm(7.0), mm(28.0), mm(12.0)), (sx, sy, z_deck + mm(6.0)), mat_idx=0, bevel=mm(0.3))
        parts._add_box_to_bm(bm, (mm(2.2), mm(20.0), mm(11.0)), (sx - side * mm(3.2), sy, z_deck + mm(7.0)), mat_idx=1)
        parts._add_box_to_bm(bm, (mm(6.0), mm(8.5), mm(6.5)), (sx - side * mm(1.5), sy - mm(6.0), z_deck + mm(12.5)), mat_idx=2, bevel=mm(0.2))

    return parts._finalize_bm_object(
        bm, "Sumo_IR_Sensors",
        [mats["black_pla"], mats["pcb_green"], mats["jst_white"], mats["metal_steel"], mats["ic_dark"], mats["sleeve_blue"]],
        collection, smooth=False
    )


def build_sumo_electronics_and_wires(collection: bpy.types.Collection, mats: dict) -> bpy.types.Object:
    """
    Build the EXACT top electronics & cabling from HD Photos #1, #2, #4:
      1) FRONT-CENTER (X=+2, Y=+32): Red L298N Dual H-Bridge (heatsink facing FORWARD +Y,
         2-pin blue OUT1/2 & OUT3/4 on left/right, 3-pin blue power at rear-left, 6-pin control at rear-right)
      2) REAR-CENTER (X=+3, Y=-24): Blue Arduino Nano Expansion Shield with Arduino Nano V3 lying
         HORIZONTALLY ALONG X (Mini-USB facing RIGHT +X!), front black female headers, red 2x2 block at front-right,
         left/right blue 2-pin terminals, TWIN rear-right blue 2-pin terminals, tactile button & cap.
      3) Exact wire bundles + black zip-ties matching the HD top view 1:1!
    """
    bm = bmesh.new()
    # Mats: 0=header_red, 1=heatsink_black, 2=terminal_blue, 3=pcb_blue, 4=metal_steel,
    #       5=ic_dark, 6=pcb_nano, 7=metal_gold, 8=jst_white, 9=led_green, 10=led_red

    z_deck = mm(52.5)

    # =========================================================================
    # 1) FRONT-CENTER: Red L298N Motor Driver (43 x 43 mm at X=+2, Y=+32, heatsink facing +Y)
    # =========================================================================
    l2_x, l2_y = mm(2.0), mm(32.0)
    l2_top = z_deck + mm(5.9)
    parts._add_box_to_bm(bm, (mm(43.0), mm(43.0), mm(1.8)), (l2_x, l2_y, z_deck + mm(5.0)), mat_idx=0, bevel=mm(0.3))
    for ox in (-mm(18.0), mm(18.0)):
        for oy in (-mm(18.0), mm(18.0)):
            parts._add_cyl_to_bm(bm, mm(1.8), mm(4.2), 8, (l2_x + ox, l2_y + oy, z_deck + mm(2.1)), mat_idx=4)
            parts._add_cyl_to_bm(bm, mm(3.0), mm(0.25), 14, (l2_x + ox, l2_y + oy, l2_top + mm(0.1)), mat_idx=7)
            parts.add_m3_screw_to_bm(bm, (l2_x + ox, l2_y + oy, l2_top + mm(0.15)), mat_idx=4, slot_mat_idx=5, countersunk=True)

    # Black U-Shaped 6-Fin Heatsink + Multiwatt-15 L298N IC facing -Y
    hs_x, hs_y = l2_x, l2_y + mm(9.5)
    parts._add_box_to_bm(bm, (mm(24.0), mm(2.4), mm(23.5)), (hs_x, hs_y + mm(2.5), l2_top + mm(11.75)), mat_idx=1)
    for side in (-1, 1):
        parts._add_box_to_bm(bm, (mm(2.2), mm(12.5), mm(23.5)), (hs_x + side * mm(11.0), hs_y + mm(1.2), l2_top + mm(11.75)), mat_idx=1)
    for fi in range(6):
        fx = hs_x - mm(8.5) + fi * mm(3.4)
        parts._add_box_to_bm(bm, (mm(1.3), mm(6.8), mm(23.5)), (fx, hs_y + mm(6.2), l2_top + mm(11.75)), mat_idx=1)

    parts._add_box_to_bm(bm, (mm(18.5), mm(1.6), mm(7.2)), (hs_x, hs_y + mm(0.5), l2_top + mm(16.8)), mat_idx=4)
    m_hs_scr = Matrix.Translation((hs_x, hs_y - mm(0.45), l2_top + mm(17.2))) @ Matrix.Rotation(math.radians(90.0), 4, "X")
    ret_h = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=16, radius1=mm(2.4), radius2=mm(2.4), depth=mm(1.0), matrix=m_hs_scr)
    for f in {f for v in ret_h["verts"] for f in v.link_faces}:
        f.material_index = 4
    parts._add_box_to_bm(bm, (mm(19.5), mm(4.5), mm(9.2)), (hs_x, hs_y - mm(0.8), l2_top + mm(8.8)), mat_idx=5, bevel=mm(0.25))
    for li in range(11):
        lx = hs_x - mm(8.5) + li * mm(1.7)
        ly_off = mm(1.4) if (li % 2 == 0) else mm(3.4)
        parts._add_box_to_bm(bm, (mm(0.65), mm(0.65), mm(4.6)), (lx, hs_y - mm(1.0) - ly_off, l2_top + mm(2.3)), mat_idx=4)
        parts._add_box_to_bm(bm, (mm(0.65), ly_off, mm(0.65)), (lx, hs_y - mm(1.0) - ly_off * 0.5, l2_top + mm(4.4)), mat_idx=4)

    # 8 SMD flyback diodes + 3 Blue KF301 terminals + 2 silver caps + 78M05 regulator + 6-pin control header
    for side in (-1, 1):
        for di in range(4):
            dy = l2_y + mm(13.5) - di * mm(3.6)
            parts._add_box_to_bm(bm, (mm(4.2), mm(2.2), mm(1.8)), (l2_x + side * mm(15.5), dy, l2_top + mm(0.9)), mat_idx=5)
            parts._add_box_to_bm(bm, (mm(5.0), mm(1.3), mm(0.5)), (l2_x + side * mm(15.5), dy, l2_top + mm(0.25)), mat_idx=4)

    for tx, ty, pins, axis, fdir in (
        (l2_x - mm(16.5), l2_y - mm(2.0),  2, "Y", -1),
        (l2_x + mm(16.5), l2_y - mm(2.0),  2, "Y",  1),
        (l2_x - mm(11.5), l2_y - mm(16.5), 3, "X", -1),
    ):
        parts.add_kf301_terminal_to_bm(bm, (tx, ty, l2_top), pins=pins, axis=axis, face_dir=fdir, mat_body=2, mat_metal=4, mat_dark=5)

    for cx, cy in ((l2_x - mm(5.5), l2_y - mm(4.0)), (l2_x + mm(3.5), l2_y - mm(10.5))):
        parts.add_elec_cap_to_bm(bm, (cx, cy, l2_top), radius=mm(3.9), height=mm(9.8), mat_metal=4, mat_dark=5)

    reg_x, reg_y = l2_x + mm(3.2), l2_y - mm(2.2)
    parts._add_box_to_bm(bm, (mm(6.5), mm(5.6), mm(2.2)), (reg_x, reg_y, l2_top + mm(1.1)), mat_idx=5, bevel=mm(0.15))
    parts._add_box_to_bm(bm, (mm(5.4), mm(1.8), mm(0.7)), (reg_x, reg_y + mm(3.4), l2_top + mm(0.35)), mat_idx=4)

    # 6-pin ENA/IN1-4/ENB control header + black Dupont plug at (l2_x + 8.5, l2_y - 17.5)
    l2_dup_x, l2_dup_y = l2_x + mm(8.5), l2_y - mm(17.5)
    parts._add_box_to_bm(bm, (mm(15.2), mm(3.0), mm(10.5)), (l2_dup_x, l2_dup_y, l2_top + mm(5.25)), mat_idx=5, bevel=mm(0.2))

    # =========================================================================
    # 2) REAR-CENTER: Blue Arduino Nano Expansion Shield (56 x 56 mm at X=+3, Y=-26)
    #    Matched 1:1 to HD Photo #1, #2, #4!
    # =========================================================================
    sh_x, sh_y = mm(3.0), mm(-26.0)
    sh_w, sh_l = mm(56.0), mm(56.0)
    sh_top = z_deck + mm(5.8)
    parts._add_box_to_bm(bm, (sh_w, sh_l, mm(1.8)), (sh_x, sh_y, z_deck + mm(4.9)), mat_idx=3, bevel=mm(0.3))
    for ox in (-mm(24.0), mm(24.0)):
        for oy in (-mm(24.0), mm(24.0)):
            parts._add_cyl_to_bm(bm, mm(2.0), mm(4.0), 8, (sh_x + ox, sh_y + oy, z_deck + mm(2.0)), mat_idx=4)
            parts.add_m3_screw_to_bm(bm, (sh_x + ox, sh_y + oy, sh_top), mat_idx=4, slot_mat_idx=5, countersunk=True)

    # Arduino Nano V3 plugged HORIZONTALLY ALONG X (45 x 18 mm, Mini-USB at RIGHT +X end, ICSP at LEFT -X end!)
    nano_x, nano_y = sh_x + mm(2.5), sh_y - mm(3.5)
    # Hyper-detailed Horizontal Arduino Nano V3 (Mini-USB facing RIGHT +X, 2x3 ICSP at LEFT -X)
    parts.add_arduino_nano_v3_to_bm(
        bm,
        center_xyz=(nano_x, nano_y, sh_top),
        rot_z=math.pi * 0.5,
        socket_h=mm(6.8),
        mat_pcb=6,
        mat_dark=5,
        mat_ic=5,
        mat_silver=4,
        mat_gold=7,
        mat_white=8,
        mat_led_g=9,
        mat_led_r=10,
    )

    # Shield Front Black Female Header Row + Dupont Plugs + front-left tactile button + right 2x5 header
    parts._add_box_to_bm(bm, (mm(22.0), mm(6.0), mm(9.5)), (sh_x + mm(2.0), sh_y + mm(14.0), sh_top + mm(4.75)), mat_idx=5, bevel=mm(0.2))
    parts._add_box_to_bm(bm, (mm(15.0), mm(3.2), mm(9.5)), (sh_x - mm(16.0), sh_y + mm(14.0), sh_top + mm(4.75)), mat_idx=5, bevel=mm(0.2))
    # Tiny silver+black tactile reset button right next to front-left header (visible in HD Photo #1 & #4!)
    parts._add_box_to_bm(bm, (mm(4.2), mm(4.2), mm(2.6)), (sh_x - mm(8.5), sh_y + mm(15.5), sh_top + mm(1.3)), mat_idx=4)
    parts._add_cyl_to_bm(bm, mm(1.1), mm(1.2), 10, (sh_x - mm(8.5), sh_y + mm(15.5), sh_top + mm(2.8)), mat_idx=5)

    # Red 2x2 DIP/JST block at front-right of Nano shield + Black 2x5 female header along far right edge
    parts._add_box_to_bm(bm, (mm(8.0), mm(7.5), mm(6.2)), (sh_x + mm(16.5), sh_y + mm(11.5), sh_top + mm(3.1)), mat_idx=0, bevel=mm(0.2))
    parts._add_box_to_bm(bm, (mm(4.8), mm(18.0), mm(7.2)), (sh_x + mm(24.8), sh_y + mm(11.0), sh_top + mm(3.6)), mat_idx=5, bevel=mm(0.15))

    # Shield Blue KF301 Screw Terminals: Left 2-pin, Right 2-pin, TWIN Rear-Right 2-pin (exact HD Photo #1 & #2!)
    parts.add_kf301_terminal_to_bm(bm, (sh_x - mm(23.5), sh_y - mm(3.5), sh_top), pins=2, axis="Y", face_dir=-1, mat_body=2, mat_metal=4, mat_dark=5)
    parts.add_kf301_terminal_to_bm(bm, (sh_x + mm(24.5), sh_y - mm(3.5), sh_top), pins=2, axis="Y", face_dir=1,  mat_body=2, mat_metal=4, mat_dark=5)
    parts.add_kf301_terminal_to_bm(bm, (sh_x + mm(5.5),  sh_y - mm(23.0), sh_top), pins=2, axis="X", face_dir=-1, mat_body=2, mat_metal=4, mat_dark=5)
    parts.add_kf301_terminal_to_bm(bm, (sh_x + mm(16.5), sh_y - mm(23.0), sh_top), pins=2, axis="X", face_dir=-1, mat_body=2, mat_metal=4, mat_dark=5)

    # Rear-left tactile START button + small black electrolytic cap + 2 tiny ICs (matching HD Photo #2!)
    parts._add_box_to_bm(bm, (mm(5.5), mm(5.5), mm(3.2)), (sh_x - mm(4.5), sh_y - mm(22.5), sh_top + mm(1.6)), mat_idx=4, bevel=mm(0.15))
    parts._add_cyl_to_bm(bm, mm(1.5), mm(1.5), 12, (sh_x - mm(4.5), sh_y - mm(22.5), sh_top + mm(3.6)), mat_idx=5)
    parts._add_cyl_to_bm(bm, mm(2.8), mm(7.5), 16, (sh_x - mm(23.0), sh_y - mm(15.5), sh_top + mm(3.75)), mat_idx=5)
    parts._add_cyl_to_bm(bm, mm(2.4), mm(0.4), 16, (sh_x - mm(23.0), sh_y - mm(15.5), sh_top + mm(7.6)), mat_idx=4)

    # Small black zip-tie collar rings around the main wire bundles (authentic HD Photo #1 & #2 detail!)
    for zloc, zrot in (
        ((l2_x + mm(6.5), mm(2.5), mm(76.5)), (0.0, 0.0, 0.2)),
        ((-mm(35.0), mm(52.0), mm(63.0)), (0.0, 0.0, 0.0)),
        ((-mm(35.0), mm(0.0), mm(60.0)), (0.0, 0.0, 0.3)),
        ((mm(42.0), mm(18.0), mm(61.0)), (0.0, 0.0, 0.0)),
    ):
        m_zt = Matrix.Translation(zloc) @ Matrix.Rotation(zrot[2], 4, "Z") @ Matrix.Diagonal((mm(7.5), mm(2.4), mm(4.2), 1.0))
        ret_z = bmesh.ops.create_cube(bm, size=1.0, matrix=m_zt)
        for f in {f for v in ret_z["verts"] for f in v.link_faces}:
            f.material_index = 5

    mat_list = [
        mats["header_red"], mats["heatsink_black"], mats["terminal_blue"], mats["pcb_blue"],
        mats["metal_steel"], mats["ic_dark"], mats["pcb_nano"], mats["metal_gold"], mats["jst_white"],
        mats["led_green"], mats["led_red"],
    ]
    elec_obj = parts._finalize_bm_object(bm, "Sumo_Electronics", mat_list, collection, smooth=False)

    # =========================================================================
    # 3) EXACT HD PHOTO CABLING (Matching Photos #1, #2, #4 1:1!)
    # =========================================================================
    wire_defs = [
        # --- Front-Left & Front-Right upright blue TT motors -> Straight inward into L298N Left/Right 2-pin KF301 ---
        ("Sumo_Mtr_FL_Red", mats["wire_red"], [
            (-mm(41.5), mm(24.5), mm(72.0)), (-mm(34.5), mm(27.0), mm(62.5)), (-mm(24.0), mm(31.5), mm(62.2)), (-mm(17.5), mm(32.5), mm(62.0)),
        ]),
        ("Sumo_Mtr_FL_Blk", mats["wire_black"], [
            (-mm(41.5), mm(15.5), mm(72.0)), (-mm(34.5), mm(21.0), mm(62.0)), (-mm(24.0), mm(27.0), mm(62.0)), (-mm(17.5), mm(27.5), mm(62.0)),
        ]),
        ("Sumo_Mtr_FR_Red", mats["wire_red"], [
            (mm(41.5), mm(24.5), mm(72.0)), (mm(35.0), mm(27.0), mm(62.5)), (mm(27.0), mm(31.5), mm(62.2)), (mm(21.5), mm(32.5), mm(62.0)),
        ]),
        ("Sumo_Mtr_FR_Blk", mats["wire_black"], [
            (mm(41.5), mm(15.5), mm(72.0)), (mm(35.0), mm(21.0), mm(62.0)), (mm(27.0), mm(27.0), mm(62.0)), (mm(21.5), mm(27.5), mm(62.0)),
        ]),

        # --- Rear-Right & Rear-Left upright blue TT motors (ZERO clipping into battery box!) ---
        ("Sumo_Mtr_RR_Red", mats["wire_red"], [
            (mm(41.5), mm(-53.5), mm(72.0)), (mm(36.0), mm(-55.5), mm(58.0)), (mm(26.0), mm(-59.5), mm(57.5)), (mm(11.0), mm(-52.5), mm(61.5)),
        ]),
        ("Sumo_Mtr_RR_Blk", mats["wire_black"], [
            (mm(41.5), mm(-62.5), mm(72.0)), (mm(36.0), mm(-63.0), mm(57.5)), (mm(24.0), mm(-62.5), mm(57.0)), (mm(6.0), mm(-52.5), mm(61.5)),
        ]),
        ("Sumo_Mtr_RL_Red", mats["wire_red"], [
            (-mm(41.5), mm(-53.5), mm(72.0)), (-mm(38.5), mm(-56.5), mm(60.0)), (-mm(37.5), mm(-61.5), mm(54.5)), (-mm(37.5), mm(-62.2), mm(46.5)),
        ]),
        ("Sumo_Mtr_RL_Blk", mats["wire_black"], [
            (-mm(41.5), mm(-62.5), mm(72.0)), (-mm(38.5), mm(-63.0), mm(60.0)), (-mm(37.5), mm(-64.5), mm(54.5)), (-mm(37.5), mm(-65.0), mm(46.5)),
        ]),

        # --- Front-Center Sharp IR -> exits TOP of center white JST (1.0, 70.6, 71.5) and arcs left into left oval hole ---
        ("Sumo_IR_C_Red", mats["wire_red"], [
            (mm(1.0), mm(70.6), mm(71.5)), (-mm(14.0), mm(72.0), mm(73.5)), (-mm(35.0), mm(55.0), mm(63.0)), (-mm(36.5), mm(10.0), mm(61.0)), (-mm(36.5), mm(-14.0), mm(48.0)),
        ]),
        ("Sumo_IR_C_Yel", mats["wire_yellow"], [
            (-mm(1.0), mm(70.6), mm(71.5)), (-mm(15.0), mm(73.5), mm(74.5)), (-mm(36.5), mm(55.0), mm(64.0)), (-mm(37.5), mm(10.0), mm(62.0)), (-mm(37.2), mm(-14.0), mm(48.0)),
        ]),
        ("Sumo_IR_C_Blk", mats["wire_black"], [
            (mm(3.0), mm(70.6), mm(71.5)), (-mm(13.0), mm(70.5), mm(72.5)), (-mm(33.5), mm(55.0), mm(62.0)), (-mm(35.2), mm(10.0), mm(60.0)), (-mm(35.5), mm(-14.0), mm(48.0)),
        ]),

        # --- Front-Left angled Sharp IR -> exits TOP of left white JST (-38.4, 63.7, 71.5) down left loom into left oval hole ---
        ("Sumo_IR_L_Red", mats["wire_red"], [
            (-mm(38.4), mm(63.7), mm(71.5)), (-mm(36.5), mm(48.0), mm(65.5)), (-mm(36.2), mm(12.0), mm(61.5)), (-mm(36.5), mm(-14.0), mm(48.0)),
        ]),
        ("Sumo_IR_L_Yel", mats["wire_yellow"], [
            (-mm(40.2), mm(64.4), mm(71.5)), (-mm(38.0), mm(48.0), mm(66.5)), (-mm(37.5), mm(12.0), mm(62.5)), (-mm(37.5), mm(-14.0), mm(48.0)),
        ]),
        ("Sumo_IR_L_Blk", mats["wire_black"], [
            (-mm(36.6), mm(63.0), mm(71.5)), (-mm(35.0), mm(48.0), mm(64.5)), (-mm(35.0), mm(12.0), mm(60.5)), (-mm(35.5), mm(-14.0), mm(48.0)),
        ]),

        # --- Front-Right angled Sharp IR -> exits TOP of right white JST (+39.9, 63.7, 71.5), cleanly INSIDE FR motor into right oval hole ---
        ("Sumo_IR_R_Yel", mats["wire_yellow"], [
            (mm(39.9), mm(63.7), mm(71.5)), (mm(37.5), mm(44.0), mm(65.5)), (mm(37.5), mm(12.0), mm(63.0)), (mm(38.5), mm(-16.0), mm(48.0)),
        ]),
        ("Sumo_IR_R_Red", mats["wire_red"], [
            (mm(41.7), mm(64.4), mm(71.5)), (mm(39.0), mm(44.0), mm(64.5)), (mm(39.0), mm(12.0), mm(62.0)), (mm(39.5), mm(-16.0), mm(48.0)),
        ]),
        ("Sumo_IR_R_Blk", mats["wire_black"], [
            (mm(38.1), mm(63.0), mm(71.5)), (mm(36.2), mm(44.0), mm(63.5)), (mm(36.2), mm(12.0), mm(61.0)), (mm(37.5), mm(-16.0), mm(48.0)),
        ]),

        # --- Mid-Flank Side Sensors -> cleanly into left/right oval holes, AND signal looms from oval holes into Nano Shield headers! ---
        ("Sumo_SideL_Red", mats["wire_red"], [
            (-mm(54.0), mm(-20.0), mm(65.0)), (-mm(45.0), mm(-12.0), mm(68.0)), (-mm(36.5), mm(-14.0), mm(49.0)),
        ]),
        ("Sumo_SideL_Yel", mats["wire_yellow"], [
            (-mm(54.0), mm(-18.0), mm(65.0)), (-mm(45.0), mm(-10.0), mm(69.5)), (-mm(37.5), mm(-14.0), mm(49.0)),
        ]),
        ("Sumo_SideL_Blk", mats["wire_black"], [
            (-mm(54.0), mm(-22.0), mm(65.0)), (-mm(45.0), mm(-14.0), mm(66.5)), (-mm(35.5), mm(-14.0), mm(49.0)),
        ]),
        # Right Side Sensor -> cleanly into RIGHT oval hole (X=+38.5, Y=-16)
        ("Sumo_SideR_Red", mats["wire_red"], [
            (mm(54.0), mm(-20.0), mm(65.0)), (mm(46.0), mm(-12.0), mm(67.5)), (mm(38.5), mm(-16.0), mm(49.0)),
        ]),
        ("Sumo_SideR_Yel", mats["wire_yellow"], [
            (mm(54.0), mm(-18.0), mm(65.0)), (mm(46.0), mm(-10.0), mm(69.0)), (mm(39.5), mm(-16.0), mm(49.0)),
        ]),
        ("Sumo_SideR_Blk", mats["wire_black"], [
            (mm(54.0), mm(-22.0), mm(65.0)), (mm(46.0), mm(-14.0), mm(66.0)), (mm(37.5), mm(-16.0), mm(49.0)),
        ]),
        # Right oval hole -> Nano Shield front-center header (NO mid-air wire termination!)
        ("Sumo_R_ToShield_Yel", mats["wire_yellow"], [
            (mm(38.5), mm(-16.0), mm(50.0)), (mm(31.0), mm(-2.0), mm(68.0)), (mm(20.0), mm(4.0), mm(70.0)), (sh_x + mm(8.0), sh_y + mm(14.0), mm(67.5)),
        ]),
        ("Sumo_R_ToShield_Red", mats["wire_red"], [
            (mm(38.5), mm(-16.0), mm(50.0)), (mm(30.0), mm(-3.5), mm(66.5)), (mm(19.0), mm(2.5), mm(68.5)), (sh_x + mm(6.0), sh_y + mm(14.0), mm(67.5)),
        ]),
        ("Sumo_R_ToShield_Blk", mats["wire_black"], [
            (mm(38.5), mm(-16.0), mm(50.0)), (mm(29.0), mm(-5.0), mm(65.0)), (mm(18.0), mm(1.0), mm(67.0)), (sh_x + mm(4.0), sh_y + mm(14.0), mm(67.5)),
        ]),
        # Extra Yellow/Red/Black looped sensor bundle from left oval hole -> Nano Shield front-left (matching HD Photo #2!)
        ("Sumo_L_Loop_Yel", mats["wire_yellow"], [
            (-mm(36.5), mm(-14.0), mm(50.0)), (-mm(26.0), mm(1.0), mm(73.0)), (-mm(12.0), mm(4.0), mm(72.0)), (sh_x - mm(6.0), sh_y + mm(14.0), mm(67.5)),
        ]),
        ("Sumo_L_Loop_Red", mats["wire_red"], [
            (-mm(36.5), mm(-14.0), mm(50.0)), (-mm(25.0), mm(-0.5), mm(71.5)), (-mm(11.0), mm(2.5), mm(70.5)), (sh_x - mm(4.0), sh_y + mm(14.0), mm(67.5)),
        ]),

        # --- Signature WHITE & BLACK twisted 6-wire Dupont bundle (cinched tight in the middle with zip-tie!) ---
        ("Sumo_WB_1", mats["wire_white"], [(l2_dup_x - mm(5.5), l2_dup_y, mm(69.0)), (l2_dup_x - mm(1.5), mm(4.0), mm(80.0)), (sh_x - mm(4.0), sh_y + mm(14.0), mm(67.5))]),
        ("Sumo_WB_2", mats["wire_black"], [(l2_dup_x - mm(3.3), l2_dup_y, mm(69.0)), (l2_dup_x - mm(0.5), mm(3.0), mm(78.5)), (sh_x - mm(1.5), sh_y + mm(14.0), mm(67.5))]),
        ("Sumo_WB_3", mats["wire_white"], [(l2_dup_x - mm(1.1), l2_dup_y, mm(69.0)), (l2_dup_x + mm(0.5), mm(2.5), mm(81.5)), (sh_x + mm(1.0), sh_y + mm(14.0), mm(67.5))]),
        ("Sumo_WB_4", mats["wire_black"], [(l2_dup_x + mm(1.1), l2_dup_y, mm(69.0)), (l2_dup_x + mm(0.0), mm(2.0), mm(77.5)), (sh_x + mm(3.5), sh_y + mm(14.0), mm(67.5))]),
        ("Sumo_WB_5", mats["wire_white"], [(l2_dup_x + mm(3.3), l2_dup_y, mm(69.0)), (l2_dup_x + mm(1.5), mm(2.0), mm(80.0)), (sh_x + mm(6.0), sh_y + mm(14.0), mm(67.5))]),
        ("Sumo_WB_6", mats["wire_black"], [(l2_dup_x + mm(5.5), l2_dup_y, mm(69.0)), (l2_dup_x + mm(2.5), mm(1.5), mm(77.0)), (sh_x + mm(8.5), sh_y + mm(14.0), mm(67.5))]),

        # --- Left Rainbow Dupont bundle (Red/Orange/Yellow/Green/Blue/Purple) arching into Nano Shield front-left! ---
        ("Sumo_Rb_Red", mats["wire_red"],    [(-mm(36.5), mm(-14.0), mm(50.0)), (-mm(26.0), mm(-3.0), mm(74.0)), (sh_x - mm(21.0), sh_y + mm(14.0), mm(67.5))]),
        ("Sumo_Rb_Org", mats["wire_orange"], [(-mm(36.5), mm(-14.0), mm(50.0)), (-mm(24.0), mm(-2.0), mm(75.0)), (sh_x - mm(18.5), sh_y + mm(14.0), mm(67.5))]),
        ("Sumo_Rb_Yel", mats["wire_yellow"], [(-mm(36.5), mm(-14.0), mm(50.0)), (-mm(22.0), mm(-1.0), mm(76.0)), (sh_x - mm(16.0), sh_y + mm(14.0), mm(67.5))]),
        ("Sumo_Rb_Grn", mats["wire_green"],  [(-mm(36.5), mm(-14.0), mm(50.0)), (-mm(20.0), mm(-2.0), mm(75.0)), (sh_x - mm(13.5), sh_y + mm(14.0), mm(67.5))]),
        ("Sumo_Rb_Blu", mats["wire_blue"],   [(-mm(36.5), mm(-14.0), mm(50.0)), (-mm(18.0), mm(-3.0), mm(74.0)), (sh_x - mm(11.0), sh_y + mm(14.0), mm(67.5))]),
        ("Sumo_Rb_Pur", mats["wire_purple"], [(-mm(36.5), mm(-14.0), mm(50.0)), (-mm(16.0), mm(-4.0), mm(73.0)), (sh_x - mm(8.5),  sh_y + mm(14.0), mm(67.5))]),
    ]

    wire_objs = [
        parts.build_wire_mesh(w_name, w_pts, w_mat, collection, radius=mm(0.85), resolution=12)
        for (w_name, w_mat, w_pts) in wire_defs
    ]

    bpy.context.view_layer.update()
    with bpy.context.temp_override(
        active_object=elec_obj,
        selected_objects=[elec_obj] + wire_objs,
        selected_editable_objects=[elec_obj] + wire_objs,
    ):
        res = bpy.ops.object.join()
        assert res == {"FINISHED"}, f"Sumo wire join failed: {res}"

    return elec_obj


def setup_studio_and_render(scene: bpy.types.Scene):
    """Set up neutral studio lighting and render BOTH Top-Ortho (Photo #1) and Nano-Shield Close-Up (Photo #2)."""
    studio_col = bpy.data.collections.new("Studio")
    scene.collection.children.link(studio_col)

    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=2.4)
    floor_mesh = bpy.data.meshes.new("Studio_Floor_Mesh")
    bm.to_mesh(floor_mesh)
    bm.free()
    floor_mat = parts.get_or_create_material("MAT_Studio_Floor", "#DCE0E8", metallic=0.0, roughness=0.78)
    floor_mesh.materials.append(floor_mat)
    floor_obj = bpy.data.objects.new("Studio_Floor", floor_mesh)
    floor_obj.location = (0.0, 0.0, -0.0002)
    studio_col.objects.link(floor_obj)

    world = bpy.data.worlds.new("Studio_World")
    scene.world = world
    nt = world.node_tree
    bg = next((n for n in nt.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs["Color"].default_value = parts.hex_to_linear_rgba("#E8ECF4")
        bg.inputs["Strength"].default_value = 0.45

    def add_area_light(name, loc, target, energy, size, color_hex="#FFFFFF"):
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.size = size
        ldata.color = parts.hex_to_linear_rgba(color_hex)[:3]
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = loc
        direction = Vector(target) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        studio_col.objects.link(lobj)

    add_area_light("Key_Light", (-0.35, 0.35, 0.65), (0.0, 0.0, 0.05), energy=42.0, size=0.55, color_hex="#FFF9F2")
    add_area_light("Fill_Light", (0.45, -0.25, 0.48), (0.0, 0.0, 0.05), energy=24.0, size=0.65, color_hex="#EEF4FF")
    add_area_light("Rim_Light", (0.0, -0.50, 0.45), (0.0, 0.0, 0.05), energy=20.0, size=0.45, color_hex="#FFFFFF")

    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 800
    scene.render.resolution_y = 800
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

    # 1) Straight Top-Down Orthographic Camera (matching HD Photo #1)
    cam_data = bpy.data.cameras.new("Studio_Camera")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 0.255
    cam_obj = bpy.data.objects.new("Studio_Camera", cam_data)
    cam_obj.location = (0.0, 0.0, 0.50)
    cam_obj.rotation_euler = (0.0, 0.0, 0.0)
    studio_col.objects.link(cam_obj)
    scene.camera = cam_obj

    os.makedirs(os.path.dirname(TOP_RENDER_OUT), exist_ok=True)
    scene.render.filepath = TOP_RENDER_OUT
    bpy.ops.render.render(write_still=True)

    # 2) Rear-Left 3/4 Close-Up of Arduino Nano Shield + Rear Motors + Battery Box (matching HD Photo #2)
    cam_data.type = "PERSP"
    cam_data.lens = 55.0
    cam_obj.location = (-0.085, -0.155, 0.165)
    direction = Vector((0.005, -0.022, 0.062)) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = CLOSEUP_RENDER_OUT
    bpy.ops.render.render(write_still=True)

    # 3) Front 3/4 Hero View matching user's HD front photo (plow blade + 3-facet Sharp IR wall + 6 Phillips screws + blue motor windows!)
    cam_data.type = "PERSP"
    cam_data.lens = 48.0
    cam_obj.location = (-0.115, 0.275, 0.165)
    direction = Vector((0.002, 0.032, 0.044)) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = FRONT_RENDER_OUT
    bpy.ops.render.render(write_still=True)


def build_sumo_robot_into(collection: bpy.types.Collection, mats: dict) -> list[bpy.types.Object]:
    chassis = build_sumo_chassis(collection, mats)
    blade = build_front_plow_blade(collection, mats)
    sensors = build_front_and_side_sensors(collection, mats)
    electronics = build_sumo_electronics_and_wires(collection, mats)

    # 4WD Wheels (65mm x 26mm) at X=±73, Y=+20 / -58
    wheels = []
    for wname, side, wx, wy in (
        ("Sumo_Wheel_FL", -1, mm(-73.0), mm(20.0)),
        ("Sumo_Wheel_FR",  1, mm(73.0),  mm(20.0)),
        ("Sumo_Wheel_RL", -1, mm(-73.0), mm(-58.0)),
        ("Sumo_Wheel_RR",  1, mm(73.0),  mm(-58.0)),
    ):
        w = parts.build_tt_wheel(wname, collection, mats, diameter=mm(65.0), width=mm(26.0), side=side)
        w.location = (wx, wy, mm(32.5))
        wheels.append(w)

    # 4 Upright Blue TT Gearmotors coaxial with the 4 wheels (X=±51.5 clearing wire looms cleanly!)
    motors = [
        build_upright_blue_tt_motor("Sumo_Motor_FL", collection, mats, -1, mm(-51.5), mm(20.0)),
        build_upright_blue_tt_motor("Sumo_Motor_FR", collection, mats,  1, mm(51.5),  mm(20.0)),
        build_upright_blue_tt_motor("Sumo_Motor_RL", collection, mats, -1, mm(-51.5), mm(-58.0)),
        build_upright_blue_tt_motor("Sumo_Motor_RR", collection, mats,  1, mm(51.5),  mm(-58.0)),
    ]

    return [chassis, blade, sensors, electronics] + wheels + motors


def main():
    clear_scene()
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    sumo_col = bpy.data.collections.new("E_Mega_Sumo_V1")
    scene.collection.children.link(sumo_col)
    mats = get_sumo_materials()

    sumo_objs = build_sumo_robot_into(sumo_col, mats)

    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in sumo_objs:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
    )

    setup_studio_and_render(scene)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

    total_polys = sum(len(o.data.polygons) for o in sumo_objs if o.type == "MESH")
    print("=== E-MEGA SUMO V1 (1:1 HD TOP-VIEW MATCH) BUILD SUMMARY ===")
    print(f"Objects ({len(sumo_objs)}): {[o.name for o in sumo_objs]}")
    print(f"Total Polygons: {total_polys}")
    print(f"GLB Output: {GLB_OUT} ({os.path.getsize(GLB_OUT) / 1024:.1f} KB)")
    print(f"Top Ortho Render: {TOP_RENDER_OUT} ({os.path.getsize(TOP_RENDER_OUT) / 1024:.1f} KB)")
    print(f"Shield Close-Up:  {CLOSEUP_RENDER_OUT} ({os.path.getsize(CLOSEUP_RENDER_OUT) / 1024:.1f} KB)")

    # Side-by-side lineup .blend: Phase 1 (X=-155mm) + Phase 2 (X=+155mm)
    for o in sumo_objs:
        o.location.x += mm(155.0)

    if os.path.exists(SOCCERBOT_BLEND):
        with bpy.data.libraries.load(SOCCERBOT_BLEND, link=False) as (data_from, data_to):
            if "E_SoccerBot_V1" in data_from.collections:
                data_to.collections = ["E_SoccerBot_V1"]
        for col in data_to.collections:
            if col is not None:
                scene.collection.children.link(col)
                for obj in col.objects:
                    obj.location.x += mm(-155.0)

    cam = bpy.data.objects.get("Studio_Camera")
    if cam:
        cam.data.type = "PERSP"
        cam.data.lens = 50.0
        cam.location = (0.0, 0.62, 0.36)
        direction = Vector((0.0, 0.01, 0.045)) - cam.location
        cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    bpy.ops.wm.save_as_mainfile(filepath=LINEUP_BLEND_OUT)
    print(f"Lineup Blend Saved: {LINEUP_BLEND_OUT}")


if __name__ == "__main__":
    main()
