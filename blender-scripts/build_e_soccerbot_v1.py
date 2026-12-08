"""
build_e_soccerbot_v1.py — Headless Blender 5.3 procedural builder for Phase 1: E-SoccerBot EROBOT V1.

Run via:
  "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" -b --factory-startup --python-exit-code 1 -P "d:\\.EROVOUTIKA_WEB\\blender-scripts\\build_e_soccerbot_v1.py"

Outputs:
  - GLB:    d:\\.EROVOUTIKA_WEB\\landing-page\\public\\robots\\e-soccerbot-v1.glb
  - Render: C:\\Users\\VillianInGlasses\\.gemini\\antigravity\\brain\\692b44bc-3e71-4a4f-be8a-7b660364a5f1\\e_soccerbot_v1_render.png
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

GLB_OUT = r"d:\.EROVOUTIKA_WEB\landing-page\public\robots\e-soccerbot-v1.glb"
RENDER_OUT = r"C:\Users\VillianInGlasses\.gemini\antigravity\brain\692b44bc-3e71-4a4f-be8a-7b660364a5f1\e_soccerbot_v1_render.png"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def extrude_2d_polygon(
    bm: bmesh.types.BMesh,
    pts_xy: list[tuple[float, float]],
    z_bot: float,
    z_top: float,
    mat_idx: int = 0,
    bevel_offset: float = 0.0,
    bevel_segments: int = 2,
):
    """Create a clean manifold solid extruded from a 2D CCW polygon in XY."""
    bot_verts = [bm.verts.new((x, y, z_bot)) for (x, y) in pts_xy]
    top_verts = [bm.verts.new((x, y, z_top)) for (x, y) in pts_xy]
    n = len(pts_xy)

    f_bot = bm.faces.new(list(reversed(bot_verts)))
    f_top = bm.faces.new(top_verts)
    f_bot.material_index = mat_idx
    f_top.material_index = mat_idx

    side_faces = []
    for i in range(n):
        j = (i + 1) % n
        f = bm.faces.new((bot_verts[i], bot_verts[j], top_verts[j], top_verts[i]))
        f.material_index = mat_idx
        side_faces.append(f)

    all_faces = [f_bot, f_top] + side_faces
    if bevel_offset > 0.0:
        # Bevel top & bottom perimeter edges cleanly
        edges = list(f_top.edges) + list(f_bot.edges)
        bmesh.ops.bevel(
            bm,
            geom=edges,
            offset=bevel_offset,
            offset_type="OFFSET",
            segments=bevel_segments,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
    return all_faces


def build_chassis(collection: bpy.types.Collection, mats: dict) -> bpy.types.Object:
    """
    Build the signature orange 3D-printed EROBOT V1 chassis plate:
      - Y = -88..+52 mm (140 mm long), Z = 42.0..46.5 mm (4.5 mm thick)
      - Rear tapered tail tab (Y = -78..-88 mm)
      - Rear wheel-well cutouts (Y = -78..-22 mm, narrowing deck to 92 mm)
      - Twin side wire-routing notches flanking the Nano shield
      - Front waist (Y = -10..+52 mm, 80 mm wide) with raised cylindrical PLA standoff bosses,
        recessed ribs, and silver M3 pan-head screws
      - Underside 2x18650 battery holder + TT motor mounting rails
    """
    bm = bmesh.new()
    # Mats: 0 = orange_pla, 1 = metal_steel, 2 = header_black (battery holder)

    z_bot = mm(42.0)
    z_top = mm(46.5)

    # Symmetric CCW 2D outline (right side from protruding rear center bar -> slim wing behind tires -> front)
    right_half = [
        (mm(22.0), mm(-99.5)),   # protruding rear center bar outer corner (behind EROBOT text)
        (mm(34.0), mm(-95.5)),   # diagonal step forward into slim outer bumper wing
        (mm(73.5), mm(-95.5)),   # rear bumper wing outer rear corner
        (mm(75.5), mm(-93.8)),   # rear bumper wing tip rear fillet
        (mm(75.5), mm(-90.2)),   # rear bumper wing tip front fillet
        (mm(73.5), mm(-88.8)),   # rear bumper wing front edge (clears rear tires at Y=-87.5)
        (mm(48.0), mm(-88.8)),   # rear bumper wing meets rear wheel-well
        (mm(46.0), mm(-86.8)),   # rear wheel-well inner rear corner
        (mm(46.0), mm(-22.0)),   # rear wheel-well outer front
        (mm(47.0), mm(-19.0)),   # shoulder out
        (mm(47.0), mm(-12.0)),   # wire-routing notch rear edge
        (mm(41.0), mm(-12.0)),   # wire-routing notch inner
        (mm(41.0), mm(-4.0)),    # wire-routing notch front edge
        (mm(47.0), mm(-4.0)),    # outer shoulder ahead of notch
        (mm(47.0), mm(4.0)),     # taper start to front waist
        (mm(41.0), mm(14.0)),    # front waist side
        (mm(41.0), mm(50.0)),    # front corner chamfer start
        (mm(39.0), mm(52.0)),    # front edge flush with scoop
    ]
    left_half = [(-x, y) for (x, y) in reversed(right_half)]
    poly_xy = right_half + left_half

    extrude_2d_polygon(bm, poly_xy, z_bot, z_top, mat_idx=0, bevel_offset=mm(0.8), bevel_segments=2)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Cut REAL clean through-holes into the pure watertight orange plate ONLY (before adding ribs/bosses/screws)
    plate_mesh = bpy.data.meshes.new("Chassis_Plate_Temp_Mesh")
    bm.to_mesh(plate_mesh)
    bm.free()
    plate_obj = bpy.data.objects.new("Chassis_Plate_Temp", plate_mesh)
    collection.objects.link(plate_obj)

    bm_cut = bmesh.new()
    def _cut_cyl(x_mm: float, y_mm: float, d_mm: float, segs: int = 24):
        ret = bmesh.ops.create_cone(
            bm_cut, cap_ends=True, cap_tris=False, segments=segs,
            radius1=mm(d_mm * 0.5), radius2=mm(d_mm * 0.5), depth=mm(18.0),
        )
        bmesh.ops.translate(bm_cut, vec=(mm(x_mm), mm(y_mm), mm(44.25)), verts=ret["verts"])

    def _cut_rect(x_mm: float, y_mm: float, w_mm: float, l_mm: float):
        ret = bmesh.ops.create_cube(bm_cut, size=1.0)
        bmesh.ops.scale(bm_cut, vec=(mm(w_mm), mm(l_mm), mm(18.0)), verts=ret["verts"])
        bmesh.ops.translate(bm_cut, vec=(mm(x_mm), mm(y_mm), mm(44.25)), verts=ret["verts"])

    # 1. Twin circular wire pass-through holes (Ø9.5mm) flanking front corners of Arduino shield
    _cut_cyl(-34.0, -3.5, 9.5)
    _cut_cyl(34.0, -3.5, 9.5)
    # 2. Wide rectangular cable slot (36 x 6.5mm) directly in front of the shield
    _cut_rect(0.0, -2.0, 36.0, 6.5)
    # 3. Wide rear center battery-wire slot + left slim slot + rear side slots (exact match to back photo!)
    _cut_rect(0.0, -81.0, 44.0, 5.8)
    _cut_rect(-31.5, -81.0, 10.5, 4.8)
    _cut_rect(-38.0, -56.0, 5.5, 13.0)
    _cut_rect(38.0, -56.0, 5.5, 13.0)
    # 4. Small circular M3 mounting holes across the front edge (exact 4-hole front row + 2 side alignment holes)
    for hx, hy in [
        (-18.0, 45.5), (-6.0, 45.5), (6.0, 45.5), (18.0, 45.5),
        (-22.0, 40.0), (22.0, 40.0),
    ]:
        _cut_cyl(hx, hy, 2.8, segs=16)

    bmesh.ops.recalc_face_normals(bm_cut, faces=bm_cut.faces)
    cut_mesh = bpy.data.meshes.new("Chassis_Cut_Temp_Mesh")
    bm_cut.to_mesh(cut_mesh)
    bm_cut.free()
    cut_obj = bpy.data.objects.new("Chassis_Cut_Temp", cut_mesh)
    collection.objects.link(cut_obj)

    mod = plate_obj.modifiers.new(name="Cut_V1_Holes", type="BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.solver = "EXACT"
    mod.object = cut_obj
    bpy.context.view_layer.update()
    with bpy.context.temp_override(object=plate_obj, active_object=plate_obj, selected_objects=[plate_obj]):
        bpy.ops.object.modifier_apply(modifier=mod.name)

    # Load the cleanly perforated solid plate back into bm and remove temp objects
    bm = bmesh.new()
    bm.from_mesh(plate_obj.data)
    for f in bm.faces:
        f.material_index = 0
    bpy.data.objects.remove(cut_obj, do_unlink=True)
    bpy.data.meshes.remove(cut_mesh, do_unlink=True)
    bpy.data.objects.remove(plate_obj, do_unlink=True)
    bpy.data.meshes.remove(plate_mesh, do_unlink=True)

    # Subtle raised perimeter lip / detail rib along the front waist side edges
    for side in (-1, 1):
        parts._add_box_to_bm(
            bm, (mm(2.0), mm(34.0), mm(0.9)),
            (side * mm(37.5), mm(26.0), z_top + mm(0.4)), mat_idx=0, bevel=mm(0.25)
        )

    # Exact 6 HOLLOW orange PLA cylindrical standoff bosses (real open bore, no black cap — matching Image 1 & 3!)
    boss_positions = [
        (mm(26.5), mm(36.0)),  (mm(4.5), mm(33.0)),  (-mm(23.5), mm(35.0)),
        (mm(26.5), mm(5.0)),   (mm(4.5), mm(5.0)),   (-mm(25.5), mm(5.0)),
    ]
    for bx, by in boss_positions:
        segs = 20
        r_out = mm(2.55)
        r_in = mm(1.25)
        z0 = z_top
        z1 = z_top + mm(4.0)
        v_bot_out, v_bot_in, v_top_out, v_top_in = [], [], [], []
        for si in range(segs):
            ang = (2.0 * math.pi * si) / segs
            ca, sa = math.cos(ang), math.sin(ang)
            v_bot_out.append(bm.verts.new((bx + ca * r_out, by + sa * r_out, z0)))
            v_bot_in.append(bm.verts.new((bx + ca * r_in, by + sa * r_in, z0)))
            v_top_out.append(bm.verts.new((bx + ca * r_out, by + sa * r_out, z1)))
            v_top_in.append(bm.verts.new((bx + ca * r_in, by + sa * r_in, z1)))
        for si in range(segs):
            sj = (si + 1) % segs
            for quad in (
                (v_bot_out[si], v_bot_out[sj], v_top_out[sj], v_top_out[si]),  # outer wall
                (v_top_in[si], v_top_in[sj], v_bot_in[sj], v_bot_in[si]),      # inner hollow bore wall
                (v_top_out[si], v_top_out[sj], v_top_in[sj], v_top_in[si]),    # top rim
                (v_bot_in[si], v_bot_in[sj], v_bot_out[sj], v_bot_out[si]),    # bottom rim
            ):
                f = bm.faces.new(quad)
                f.material_index = 0

    # 2 Flush countersunk Phillips M3 screws bolting the front corners of Chassis down into Front_Scoop
    for sx, sy in ((-mm(30.0), mm(46.5)), (mm(30.0), mm(46.5))):
        parts.add_m3_screw_to_bm(bm, (sx, sy, z_top), mat_idx=1, slot_mat_idx=2, countersunk=True)

    # Exact 2x2 center square of 4 domed Phillips M3 pan-head screws (matching Image 1 spacing!)
    pan_screw_positions = [
        (mm(11.5), mm(34.0)), (-mm(9.5), mm(34.0)),
        (mm(11.5), mm(16.5)), (-mm(9.5), mm(16.5)),
    ]
    for sx, sy in pan_screw_positions:
        parts.add_m3_screw_to_bm(bm, (sx, sy, z_top), mat_idx=1, slot_mat_idx=2, countersunk=False)

    # Twin rear silver knurled/cylindrical M3 standoff posts flanking the rear wheels (exact match to back photo!)
    for rx in (-mm(40.0), mm(40.0)):
        parts._add_cyl_to_bm(
            bm, radius=mm(2.3), depth=mm(3.6), segments=16,
            center_xyz=(rx, mm(-82.5), z_top + mm(1.8)), mat_idx=1
        )
        parts._add_cyl_to_bm(
            bm, radius=mm(1.2), depth=mm(0.4), segments=12,
            center_xyz=(rx, mm(-82.5), z_top + mm(3.6)), mat_idx=2
        )

    # Raised circuit-trace decorative ribs + end pad rings along the rear bumper wing (matching back photo!)
    for side in (-1, 1):
        # Inner ring pad beside EROBOT text on protruding center bar
        parts._add_cyl_to_bm(
            bm, radius=mm(1.8), depth=mm(0.65), segments=14,
            center_xyz=(side * mm(19.5), mm(-94.8), z_top + mm(0.32)), mat_idx=0
        )
        # Outer ring pad at wing tip
        parts._add_cyl_to_bm(
            bm, radius=mm(1.9), depth=mm(0.65), segments=14,
            center_xyz=(side * mm(69.5), mm(-92.0), z_top + mm(0.32)), mat_idx=0
        )
        # Straight trace bar along slim outer wing out to tip ring
        parts._add_box_to_bm(
            bm, (mm(37.5), mm(1.4), mm(0.6)),
            (side * mm(50.5), mm(-92.0), z_top + mm(0.30)), mat_idx=0
        )
        # Diagonal trace segment stepping forward from center bar into outer wing trace
        seg_v = bmesh.ops.create_cube(bm, size=1.0)["verts"]
        bmesh.ops.scale(bm, vec=(mm(13.5), mm(1.4), mm(0.6)), verts=seg_v)
        bmesh.ops.rotate(bm, matrix=Matrix.Rotation(side * math.radians(14.0), 3, 'Z'), verts=seg_v)
        bmesh.ops.translate(bm, vec=(side * mm(26.0), mm(-93.4), z_top + mm(0.30)), verts=seg_v)

    # Underside integrated orange PLA motor mounting bracket cheeks
    for side in (-1, 1):
        parts._add_box_to_bm(
            bm, (mm(3.0), mm(44.0), mm(12.0)),
            (side * mm(25.5), mm(-46.0), z_bot - mm(6.0)), mat_idx=0, bevel=mm(0.4)
        )
        parts._add_box_to_bm(
            bm, (mm(3.0), mm(44.0), mm(12.0)),
            (side * mm(45.5), mm(-46.0), z_bot - mm(6.0)), mat_idx=0, bevel=mm(0.4)
        )

    chassis_obj = parts._finalize_bm_object(
        bm, "Chassis", [mats["orange_pla"], mats["metal_steel"], mats["header_black"]],
        collection, smooth=False
    )

    # Embossed "EROBOT" text on top of rear bumper center bar (readable from behind)
    fc = bpy.data.curves.new(name="Emb_EROBOT_Rear", type='FONT')
    fc.body = "EROBOT"
    fc.size = mm(6.4)
    fc.extrude = mm(0.35)
    fc.bevel_depth = mm(0.06)
    fc.align_x = 'CENTER'
    fc.align_y = 'CENTER'
    tobj = bpy.data.objects.new("Emb_EROBOT_Rear", fc)
    collection.objects.link(tobj)
    tobj.location = (0.0, mm(-94.8), z_top + mm(0.15))
    tobj.rotation_euler = (0.0, 0.0, 0.0)
    tobj.data.materials.append(mats["orange_pla"])

    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    tobj.select_set(True)
    bpy.context.view_layer.objects.active = tobj
    bpy.ops.object.convert(target='MESH')

    bpy.ops.object.select_all(action='DESELECT')
    chassis_obj.select_set(True)
    tobj.select_set(True)
    bpy.context.view_layer.objects.active = chassis_obj
    bpy.ops.object.join()

    return chassis_obj


def build_front_scoop(collection: bpy.types.Collection, mats: dict) -> bpy.types.Object:
    """
    Build the exact angular crab-claw orange front ball-catcher scoop ("E-Soccer Head V1"):
      - Sits flush underneath the chamfered chassis front nose (Z = 4.0..42.0 mm, 38 mm tall)
      - Completely STRAIGHT flat inner back wall (X = -42.5..+42.5 mm at Y = +72.0 mm)
      - Two straight-edged angled crab-claw arms flaring outward to elbows at (X = ±74, Y = +98)
        then angling inward to flat squared striker tips (X = ±63..±47 at Y = +132 mm)
      - Crisp 3D embossed EROVOUTIKA gear + robotic-arm logo on the flat inner back wall
    """
    bm = bmesh.new()
    # Mats: 0 = orange_pla

    z_bot = mm(4.0)
    z_top = mm(42.0)

    # Exact angular crab-claw 2D polygon (CCW) matching the official top-down & front photos:
    # 1) Flat straight rear edge (Y = 40 mm) overlapping 12 mm directly UNDER the chassis front lip (Y = 40..52 mm)
    #    bolted flush by the two front-corner M3 screws at (X = ±30, Y = +46.5 mm)!
    right_outer = [
        (mm(46.0), mm(40.0)),
        # Rounded rear-outer shoulder corner
        (mm(51.5), mm(41.2)),
        (mm(55.5), mm(45.0)),
        # Straight outer arm angling outward & forward
        (mm(71.8), mm(75.5)),
        # Rounded outer elbow
        (mm(74.0), mm(81.5)),
        (mm(73.6), mm(87.5)),
        # Straight outer forearm angling inward & forward to striker tip
        (mm(64.5), mm(114.5)),
        (mm(63.0), mm(116.0)),
        # Flat squared striker tip face
        (mm(47.8), mm(116.0)),
        (mm(46.6), mm(114.8)),
        # Straight inner forearm angling outward & back
        (mm(54.2), mm(86.0)),
        # Gentle inner elbow bend
        (mm(54.5), mm(81.2)),
        (mm(52.8), mm(76.5)),
        # Straight inner upper arm angling inward & back to flat back wall corner (Y = 56 mm)
        (mm(42.5), mm(56.0)),
    ]

    # Build full CCW loop:
    # Rear edge goes left-to-right (-46, 40) -> (+46, 40) => CCW!
    pts = right_outer + [(-x, y) for (x, y) in reversed(right_outer)]

    extrude_2d_polygon(bm, pts, z_bot, z_top, mat_idx=0, bevel_offset=mm(0.8), bevel_segments=2)

    # Embossed EROVOUTIKA gear + robotic arm relief on the flat inner back wall (Y = +56.0, facing +Y)
    # Note: Looking at the front wall from +Y toward -Y, viewer's LEFT is +X and viewer's RIGHT is -X.
    wall_y = mm(56.0)
    emb_d = mm(0.75)

    # Gear ring around the 'E' on viewer's LEFT of the flat inner wall (X = +23, Z = 20)
    gx, gz = mm(23.0), mm(20.0)
    parts._add_cyl_to_bm(
        bm, radius=mm(7.0), depth=emb_d, segments=20,
        center_xyz=(gx, wall_y + emb_d * 0.4, gz), rot_euler=(math.pi * 0.5, 0.0, 0.0), mat_idx=0
    )
    # 12 gear teeth around the gear ring
    for ti in range(12):
        ang = (2.0 * math.pi * ti) / 12.0
        tx = gx + math.cos(ang) * mm(7.6)
        tz = gz + math.sin(ang) * mm(7.6)
        parts._add_box_to_bm(
            bm, (mm(1.8), emb_d, mm(1.8)),
            (tx, wall_y + emb_d * 0.4, tz), mat_idx=0
        )

    # Subtle 3-link robotic arm silhouette arching above "ROVOUTIKA" (Z = 28..33)
    arm_segs = [
        (mm(11.0), mm(28.5), mm(8.5), mm(2.2), -0.42),
        (mm(2.5), mm(31.8), mm(9.0), mm(2.2), 0.05),
        (mm(-5.5), mm(29.0), mm(8.0), mm(2.2), 0.78),
    ]
    for ax, az, alen, ah, arot in arm_segs:
        seg_verts = bmesh.ops.create_cube(bm, size=1.0)["verts"]
        bmesh.ops.scale(bm, vec=(alen, emb_d, ah), verts=seg_verts)
        bmesh.ops.rotate(bm, matrix=Matrix.Rotation(arot, 3, 'Y'), verts=seg_verts)
        bmesh.ops.translate(bm, vec=(ax, wall_y + emb_d * 0.4, az), verts=seg_verts)

    scoop_obj = parts._finalize_bm_object(bm, "Front_Scoop", [mats["orange_pla"]], collection, smooth=False)

    # Add crisp 3D embossed "E" + "ROVOUTIKA" text on the flat inner wall and join into Front_Scoop
    text_specs = [
        ("E", (gx, wall_y + mm(0.55), gz - mm(2.7)), mm(8.2)),
        ("ROVOUTIKA", (mm(-6.0), wall_y + mm(0.35), mm(17.5)), mm(6.8)),
    ]
    text_objs = []
    for body, loc, size in text_specs:
        fc = bpy.data.curves.new(name=f"Emb_{body}", type='FONT')
        fc.body = body
        fc.size = size
        fc.extrude = mm(0.45)
        fc.bevel_depth = mm(0.08)
        fc.align_x = 'CENTER'
        fc.align_y = 'BOTTOM'
        tobj = bpy.data.objects.new(f"Emb_{body}", fc)
        collection.objects.link(tobj)
        tobj.location = loc
        # Rotate so text stands upright on XZ plane facing +Y (readable left-to-right from front)
        tobj.rotation_euler = (math.pi * 0.5, 0.0, math.pi)
        tobj.data.materials.append(mats["orange_pla"])
        text_objs.append(tobj)

    # Convert font objects to meshes and join cleanly into Front_Scoop
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    for tobj in text_objs:
        tobj.select_set(True)
    bpy.context.view_layer.objects.active = text_objs[0]
    bpy.ops.object.convert(target='MESH')

    bpy.ops.object.select_all(action='DESELECT')
    scoop_obj.select_set(True)
    for tobj in text_objs:
        tobj.select_set(True)
    bpy.context.view_layer.objects.active = scoop_obj
    bpy.ops.object.join()

    return scoop_obj


def build_electronics_with_wires(collection: bpy.types.Collection, mats: dict) -> bpy.types.Object:
    """
    Build the Electronics_Stack (Arduino Nano + Blue I/O Expansion Shield + Red Motor Driver)
    positioned at (0, -35 mm, 46.5 mm) AND route curved red/black 22 AWG motor wires cleanly
    from the shield edges into the chassis side wire-routing notches, joined cleanly into
    a single `Electronics_Stack` articulated object.
    """
    stack_obj = parts.build_arduino_nano_shield("Electronics_Stack", collection, mats)
    stack_obj.location = (0.0, mm(-35.0), mm(46.5))

    # Build 4 curved motor wires (red & black pair on left and right sides)
    # Plugged directly into the Left & Right Blue 2-pin KF301 screw terminals (X=±26.0, Y=-51/-56, Z=55.6),
    # sweeping forward along the shield flanks, dropping cleanly through the Ø9.5mm circular holes (X=±34, Y=-3.5),
    # and terminating directly onto the upper (Z=37) and lower (Z=28) brass motor solder tabs at (X=±35.5, Y=-1.5)
    wire_defs = [
        # Right side (+X) red wire: right blue screw terminal (front socket) -> right hole -> upper motor tab
        ("Wire_R_Red", mats["wire_red"], [
            (mm(26.0), mm(-51.0), mm(55.6)),
            (mm(33.5), mm(-46.0), mm(54.8)),
            (mm(36.0), mm(-26.0), mm(52.0)),
            (mm(33.2), mm(-3.5), mm(48.0)),
            (mm(33.4), mm(-3.0), mm(42.0)),
            (mm(35.0), mm(0.8), mm(38.2)),
            (mm(35.5), mm(-1.5), mm(37.0)),
        ]),
        # Right side (+X) black wire: right blue screw terminal (rear socket) -> right hole -> lower motor tab
        ("Wire_R_Black", mats["wire_black"], [
            (mm(26.0), mm(-56.0), mm(55.6)),
            (mm(35.0), mm(-50.0), mm(54.2)),
            (mm(37.5), mm(-27.0), mm(51.4)),
            (mm(35.2), mm(-4.0), mm(48.0)),
            (mm(35.4), mm(-3.5), mm(42.0)),
            (mm(36.2), mm(2.0), mm(32.5)),
            (mm(35.5), mm(-1.5), mm(28.0)),
        ]),
        # Left side (-X) red wire: left blue screw terminal (front socket) -> left hole -> upper motor tab
        ("Wire_L_Red", mats["wire_red"], [
            (mm(-26.0), mm(-51.0), mm(55.6)),
            (mm(-33.5), mm(-46.0), mm(54.8)),
            (mm(-36.0), mm(-26.0), mm(52.0)),
            (mm(-33.2), mm(-3.5), mm(48.0)),
            (mm(-33.4), mm(-3.0), mm(42.0)),
            (mm(-35.0), mm(0.8), mm(38.2)),
            (mm(-35.5), mm(-1.5), mm(37.0)),
        ]),
        # Left side (-X) black wire: left blue screw terminal (rear socket) -> left hole -> lower motor tab
        ("Wire_L_Black", mats["wire_black"], [
            (mm(-26.0), mm(-56.0), mm(55.6)),
            (mm(-35.0), mm(-50.0), mm(54.2)),
            (mm(-37.5), mm(-27.0), mm(51.4)),
            (mm(-35.2), mm(-4.0), mm(48.0)),
            (mm(-35.4), mm(-3.5), mm(42.0)),
            (mm(-36.2), mm(2.0), mm(32.5)),
            (mm(-35.5), mm(-1.5), mm(28.0)),
        ]),
        # Rear battery power wires: rear-center blue KF301 terminal -> down through rear slot (Y=-81) -> 18650 pack
        ("Wire_PWR_Red", mats["wire_red"], [
            (mm(6.0), mm(-64.5), mm(55.6)),
            (mm(3.0), mm(-74.5), mm(52.5)),
            (mm(2.0), mm(-80.5), mm(45.5)),
            (mm(3.0), mm(-79.0), mm(38.0)),
            (mm(6.0), mm(-50.0), mm(35.0)),
        ]),
        ("Wire_PWR_Black", mats["wire_black"], [
            (mm(11.0), mm(-64.5), mm(55.6)),
            (mm(14.5), mm(-74.5), mm(52.5)),
            (mm(16.0), mm(-80.5), mm(45.5)),
            (mm(15.0), mm(-79.0), mm(38.0)),
            (mm(10.0), mm(-50.0), mm(35.0)),
        ]),
    ]

    wire_objs = []
    for w_name, w_mat, w_pts in wire_defs:
        w_obj = parts.build_wire_mesh(w_name, w_pts, w_mat, collection, radius=mm(0.85), resolution=12)
        wire_objs.append(w_obj)

    # Join wires into Electronics_Stack cleanly using temp_override
    bpy.context.view_layer.update()
    with bpy.context.temp_override(
        active_object=stack_obj,
        selected_objects=[stack_obj] + wire_objs,
        selected_editable_objects=[stack_obj] + wire_objs,
    ):
        res = bpy.ops.object.join()
        assert res == {"FINISHED"}, f"Wire join failed: {res}"

    return stack_obj


def setup_studio_render(scene: bpy.types.Scene, robot_objs: list[bpy.types.Object]):
    """Set up a clean bright studio cyclorama, 3-point lighting, and poster-matching front-3/4 camera."""
    studio_col = bpy.data.collections.new("Studio")
    scene.collection.children.link(studio_col)

    # Neutral light-gray studio floor plane at Z = 0
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=2.0)
    floor_mesh = bpy.data.meshes.new("Studio_Floor_Mesh")
    bm.to_mesh(floor_mesh)
    bm.free()
    floor_mat = parts.get_or_create_material("MAT_Studio_Floor", "#DCDFE6", metallic=0.0, roughness=0.78)
    floor_mesh.materials.append(floor_mat)
    floor_obj = bpy.data.objects.new("Studio_Floor", floor_mesh)
    floor_obj.location = (0.0, 0.0, -0.0002)
    studio_col.objects.link(floor_obj)

    # Clean neutral world background (balanced so orange PLA & black rubber stay rich)
    world = bpy.data.worlds.new("Studio_World")
    scene.world = world
    nt = world.node_tree
    bg = next((n for n in nt.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs["Color"].default_value = parts.hex_to_linear_rgba("#E4E8F0")
        bg.inputs["Strength"].default_value = 0.32

    # 3-point soft studio area lights (calibrated for rich vibrant PLA & crisp shadows)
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
        return lobj

    target = (0.0, mm(18.0), mm(30.0))
    add_area_light("Key_Light", (-0.36, 0.40, 0.46), target, energy=9.5, size=0.38, color_hex="#FFFDF8")
    add_area_light("Fill_Light", (0.44, 0.20, 0.30), target, energy=4.2, size=0.55, color_hex="#EDF4FF")
    add_area_light("Rim_Light", (0.10, -0.45, 0.34), target, energy=6.5, size=0.38, color_hex="#FFFFFF")

    # Camera matching the exact front-3/4 angle of media_1796630644515_64e97c1f.jpg!
    # Front-left elevated 3/4: front U-scoop points toward bottom-left, rear wheels & electronics upper-right.
    cam_data = bpy.data.cameras.new("Studio_Camera")
    cam_data.lens = 52.0
    cam_obj = bpy.data.objects.new("Studio_Camera", cam_data)
    cam_obj.location = (-0.28, 0.31, 0.23)
    direction = Vector((0.0, mm(18.0), mm(28.0))) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    studio_col.objects.link(cam_obj)
    scene.camera = cam_obj

    # Fast crisp studio render (Cycles with low bounce limit + OIDN, 800x800)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.04
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.cycles.transmission_bounces = 2
    scene.cycles.transparent_max_bounces = 2
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    scene.render.resolution_x = 800
    scene.render.resolution_y = 800
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = RENDER_OUT

    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Punchy"
        scene.view_settings.exposure = -0.30
    except TypeError:
        scene.view_settings.view_transform = "Standard"


def export_robot_glb(robot_objs: list[bpy.types.Object], glb_path: str):
    """Export ONLY the 8 articulated robot objects to a web-ready GLB."""
    os.makedirs(os.path.dirname(glb_path), exist_ok=True)
    bpy.context.view_layer.update()

    # Deselect all, select only robot objects
    for ob in bpy.data.objects:
        ob.select_set(False)
    for ob in robot_objs:
        ob.select_set(True)

    bpy.context.view_layer.objects.active = robot_objs[0]
    res = bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
    )
    assert res == {"FINISHED"}, f"GLB export failed: {res}"


def compute_combined_bounds_mm(objs: list[bpy.types.Object]):
    xs, ys, zs = [], [], []
    for ob in objs:
        for corner in ob.bound_box:
            w = ob.matrix_world @ Vector(corner)
            xs.append(w.x * 1000.0)
            ys.append(w.y * 1000.0)
            zs.append(w.z * 1000.0)
    return (
        (min(xs), max(xs), max(xs) - min(xs)),
        (min(ys), max(ys), max(ys) - min(ys)),
        (min(zs), max(zs), max(zs) - min(zs)),
    )


def main():
    clear_scene()
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    robot_col = bpy.data.collections.new("E_SoccerBot_V1")
    scene.collection.children.link(robot_col)

    mats = parts.get_erovoutika_materials()

    # 1. Chassis
    chassis = build_chassis(robot_col, mats)

    # 2. Front_Scoop
    front_scoop = build_front_scoop(robot_col, mats)

    # 3. Wheel_L & Wheel_R (65mm dia x 26mm wide, axle at X=±63, Y=-55, Z=32.5)
    wheel_l = parts.build_tt_wheel("Wheel_L", robot_col, mats, diameter=mm(65.0), width=mm(26.0), side=-1)
    wheel_l.location = (mm(-63.0), mm(-55.0), mm(32.5))

    wheel_r = parts.build_tt_wheel("Wheel_R", robot_col, mats, diameter=mm(65.0), width=mm(26.0), side=1)
    wheel_r.location = (mm(63.0), mm(-55.0), mm(32.5))

    # 4. Motor_L & Motor_R (TT gearmotors tucked underneath, axle aligned with rear wheels)
    # Note: rotated/sized so height fits cleanly under Z=42mm chassis underside (Z=32.5 -> top 43.75 inside recess)
    motor_l = parts.build_tt_gearmotor("Motor_L", robot_col, mats, side=-1, forward_sign=1)
    motor_l.location = (mm(-35.5), mm(-55.0), mm(32.5))

    motor_r = parts.build_tt_gearmotor("Motor_R", robot_col, mats, side=1, forward_sign=1)
    motor_r.location = (mm(35.5), mm(-55.0), mm(32.5))

    # 5. Caster (front underside ball caster at X=0, Y=+28, top at Z=42mm, bottom at Z=0)
    caster = parts.build_swivel_caster("Caster", robot_col, mats, total_height=mm(42.0))
    caster.location = (0.0, mm(28.0), mm(42.0))

    # 6. Electronics_Stack (Nano + Expansion Shield + Red Driver + curved motor wires)
    electronics = build_electronics_with_wires(robot_col, mats)

    # 7. Battery_Pack_18650 (2-cell 18650 holder + 2x blue 18650 cells + power switch under mid-deck)
    mat_holder = parts.get_or_create_material("MAT_Battery_Holder", "#12151B", metallic=0.05, roughness=0.52)
    mat_cell = parts.get_or_create_material("MAT_18650_Cell_Blue", "#1D6FD8", metallic=0.15, roughness=0.28)
    mat_switch = parts.get_or_create_material("MAT_Power_Switch", "#C82820", metallic=0.05, roughness=0.38)
    bm_bat = bmesh.new()
    bmesh.ops.create_cube(bm_bat, size=1.0)
    bmesh.ops.scale(bm_bat, vec=(mm(41.0), mm(75.0), mm(18.5)), verts=bm_bat.verts[:])
    bmesh.ops.translate(bm_bat, vec=(0.0, mm(-12.0), mm(32.5)), verts=bm_bat.verts[:])
    for f in bm_bat.faces:
        f.material_index = 0
    for cx in (mm(-9.8), mm(9.8)):
        ret = bmesh.ops.create_cone(
            bm_bat, cap_ends=True, cap_tris=False, segments=24,
            radius1=mm(9.0), radius2=mm(9.0), depth=mm(65.0),
        )
        verts = ret["verts"]
        bmesh.ops.rotate(bm_bat, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2.0, 3, "X"), verts=verts)
        bmesh.ops.translate(bm_bat, vec=(cx, mm(-12.0), mm(31.5)), verts=verts)
        for f in set(f for v in verts for f in v.link_faces):
            f.material_index = 1
    ret_sw = bmesh.ops.create_cube(bm_bat, size=1.0)
    sw_verts = ret_sw["verts"]
    bmesh.ops.scale(bm_bat, vec=(mm(14.0), mm(9.0), mm(8.0)), verts=sw_verts)
    bmesh.ops.translate(bm_bat, vec=(mm(24.0), mm(-80.0), mm(38.0)), verts=sw_verts)
    for f in set(f for v in sw_verts for f in v.link_faces):
        f.material_index = 2
    bat_mesh = bpy.data.meshes.new("Battery_Pack_18650_Mesh")
    bm_bat.to_mesh(bat_mesh)
    bm_bat.free()
    bat_mesh.materials.append(mat_holder)
    bat_mesh.materials.append(mat_cell)
    bat_mesh.materials.append(mat_switch)
    battery_pack = bpy.data.objects.new("Battery_Pack_18650", bat_mesh)
    robot_col.objects.link(battery_pack)

    robot_objs = [
        chassis,
        front_scoop,
        wheel_l,
        wheel_r,
        motor_l,
        motor_r,
        caster,
        electronics,
        battery_pack,
    ]

    bpy.context.view_layer.update()

    # Export clean web-ready GLB (only the 8 articulated robot objects)
    export_robot_glb(robot_objs, GLB_OUT)

    # Set up studio lighting & camera, save editable .blend, and render verification PNG
    os.makedirs(os.path.dirname(RENDER_OUT), exist_ok=True)
    setup_studio_render(scene, robot_objs)
    blend_out = os.path.join(os.path.dirname(__file__), "e-soccerbot-v1.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_out)
    bpy.ops.render.render(write_still=True)

    # Report verification metrics
    total_tris = 0
    for ob in robot_objs:
        ob.data.calc_loop_triangles()
        total_tris += len(ob.data.loop_triangles)

    bx, by, bz = compute_combined_bounds_mm(robot_objs)
    glb_size_kb = os.path.getsize(GLB_OUT) / 1024.0 if os.path.exists(GLB_OUT) else 0.0
    png_size_kb = os.path.getsize(RENDER_OUT) / 1024.0 if os.path.exists(RENDER_OUT) else 0.0

    print("=== E-SOCCERBOT EROBOT V1 BUILD SUMMARY ===")
    print(f"Objects ({len(robot_objs)}): {[o.name for o in robot_objs]}")
    print(f"Total Triangles: {total_tris}")
    print(f"Materials: {len(bpy.data.materials)}")
    print(f"Bounds X (W): {bx[0]:.1f} .. {bx[1]:.1f} mm  (span {bx[2]:.1f} mm)")
    print(f"Bounds Y (L): {by[0]:.1f} .. {by[1]:.1f} mm  (span {by[2]:.1f} mm)")
    print(f"Bounds Z (H): {bz[0]:.1f} .. {bz[1]:.1f} mm  (span {bz[2]:.1f} mm)")
    print(f"GLB Output: {GLB_OUT} ({glb_size_kb:.1f} KB)")
    print(f"PNG Render: {RENDER_OUT} ({png_size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
