"""
ERO-MAZEBOT V1 (Phase 3) — 100% 1:1 HD Photo-Matched From-Scratch Blender 5.3 Model
Matches all 3 user HD reference photos (Top View on 1cm cutting mat, Front/Side spec sheet, Rear motor close-up):
  - Compact hexagonal/octagonal matte-black 3D-printed chassis (~132W x 128L mm) with 3-facet front sensor wall
  - 2x Wide bright-orange textured high-grip racing wheels (34mm OD x 22mm W) on 6-hole machined silver aluminum hubs
  - 2x Rear inline brushed-silver 25mm DC gearmotors (JGA25-370) in black rectangular mounts + center wire loom
  - 3x Front Sharp GP2Y0A21YK0F twin-lens IR distance sensors (Left +45 deg, Center 0 deg, Right -45 deg)
    with silver M3 screws, brass inner hex nuts, and white 3-pin JST-PH plugs
  - Custom Blue EROVOUTIKA Main PCB Shield (72 x 54 mm) featuring:
      * Shared hyper-detailed horizontal Arduino Nano V3 (Mini-USB +X, 2x3 Gold ICSP -X)
      * Red TB6612FNG Dual Motor Driver breakout seated on dual black female headers (2x8 silver pins)
      * Red 3-position DIP switch block (with 3 white toggle sliders) + tactile START pushbutton
      * 4x Blue 2-pin KF301 screw terminals (2 rear, 1 left, 1 right) + 2x mini SPDT slide switches
      * Blue MPU-6050 / GY-521 IMU breakout module mounted on rear-right motor bay with white JST plug
      * Zip-tied Red/Yellow/Orange/Black sensor wire harness from all 3 Sharp IR sensors to the shield header bank
  - Saves standalone e-mazebot-v1.blend, Draco-compressed e-mazebot-v1.glb, fast EEVEE verification renders,
    AND combines all 3 robots side-by-side in erovoutika-robots-lineup.blend!
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import erobot_parts as parts
from erobot_parts import mm

BLEND_OUT = r"d:\.EROVOUTIKA_WEB\blender-scripts\e-mazebot-v1.blend"
LINEUP_BLEND_OUT = r"d:\.EROVOUTIKA_WEB\blender-scripts\erovoutika-robots-lineup.blend"
SOCCERBOT_BLEND = r"d:\.EROVOUTIKA_WEB\blender-scripts\e-soccerbot-v1.blend"
SUMO_BLEND = r"d:\.EROVOUTIKA_WEB\blender-scripts\e-mega-sumo-v1.blend"
GLB_OUT = r"d:\.EROVOUTIKA_WEB\landing-page\public\robots\e-mazebot-v1.glb"

TOP_RENDER_OUT = r"C:\Users\VillianInGlasses\.gemini\antigravity\brain\e3e5ecd0-55ce-4e5e-81aa-0fd7ce86ad44\scratch\e_mazebot_v1_top.png"
FRONT_RENDER_OUT = r"C:\Users\VillianInGlasses\.gemini\antigravity\brain\e3e5ecd0-55ce-4e5e-81aa-0fd7ce86ad44\scratch\e_mazebot_v1_front.png"
SIDE_RENDER_OUT = r"C:\Users\VillianInGlasses\.gemini\antigravity\brain\e3e5ecd0-55ce-4e5e-81aa-0fd7ce86ad44\scratch\e_mazebot_v1_side.png"
REAR_RENDER_OUT = r"C:\Users\VillianInGlasses\.gemini\antigravity\brain\e3e5ecd0-55ce-4e5e-81aa-0fd7ce86ad44\scratch\e_mazebot_v1_rear.png"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_erovoutika_silkscreen_material() -> bpy.types.Material:
    mat_name = "MAT_Maze_Erovoutika_Silkscreen"
    existing = bpy.data.materials.get(mat_name)
    if existing is not None:
        return existing

    logo_path = os.path.join(SCRIPT_DIR, "assets", "erovoutika_logo_silkscreen.png")
    assert os.path.exists(logo_path), f"Missing Erovoutika silkscreen PNG: {logo_path}"

    mat = bpy.data.materials.new(mat_name)
    mat.use_nodes = True
    mat.diffuse_color = (0.95, 0.96, 0.98, 1.0)
    if hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    if hasattr(mat, "surface_render_method"):
        mat.surface_render_method = "BLENDED"

    nt = mat.node_tree
    nt.nodes.clear()
    out_node = nt.nodes.new("ShaderNodeOutputMaterial")
    out_node.location = (400, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (100, 0)
    bsdf.inputs["Roughness"].default_value = 0.42
    bsdf.inputs["Metallic"].default_value = 0.0

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.location = (-250, 0)
    img = bpy.data.images.load(logo_path, check_existing=True)
    img.pack()
    tex.image = img
    tex.extension = "CLIP"

    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    nt.links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])
    return mat


def get_mazebot_materials() -> dict:
    mats = parts.get_erovoutika_materials()
    mats["black_pla"] = parts.get_or_create_material("MAT_Maze_Black_PLA", "#15171C", metallic=0.03, roughness=0.40, style="pla")
    mats["wheel_orange"] = parts.get_or_create_material("MAT_Maze_Orange_Tire", "#F25A18", metallic=0.0, roughness=0.72, style="rubber")
    mats["hub_aluminum"] = parts.get_or_create_material("MAT_Maze_Aluminum", "#C6CCD4", metallic=0.90, roughness=0.22, style="brushed")
    mats["pcb_shield"] = parts.get_or_create_material("MAT_Maze_PCB_Blue", "#174A98", metallic=0.05, roughness=0.24, style="solder_mask")
    mats["pcb_nano"] = parts.get_or_create_material("MAT_Maze_Nano_Blue", "#19539E", metallic=0.05, roughness=0.26, style="solder_mask")
    mats["pcb_tb6612"] = parts.get_or_create_material("MAT_Maze_TB6612_Red", "#B82924", metallic=0.04, roughness=0.28, style="solder_mask")
    mats["dip_red"] = parts.get_or_create_material("MAT_Maze_DIP_Red", "#D42B24", metallic=0.0, roughness=0.35, style="molded")
    mats["ic_dark"] = parts.get_or_create_material("MAT_Maze_IC_Dark", "#14161B", metallic=0.05, roughness=0.42)
    mats["terminal_blue"] = parts.get_or_create_material("MAT_Maze_Terminal_Blue", "#1E74D4", metallic=0.0, roughness=0.34, style="molded")
    mats["wire_brown"] = parts.get_or_create_material("MAT_Maze_Wire_Brown", "#5A331C", metallic=0.0, roughness=0.44)
    mats["wire_yellow"] = parts.get_or_create_material("MAT_Maze_Wire_Yellow", "#F2C418", metallic=0.0, roughness=0.40)
    mats["wire_orange"] = parts.get_or_create_material("MAT_Maze_Wire_Orange", "#F06418", metallic=0.0, roughness=0.40)
    mats["jst_white"] = parts.get_or_create_material("MAT_Maze_JST_White", "#ECEEE8", metallic=0.0, roughness=0.38, style="molded")
    mats["tape_black"] = parts.get_or_create_material("MAT_Maze_Tape_Black", "#0E1014", metallic=0.04, roughness=0.18, coat_weight=0.55)
    mats["battery_matte"] = parts.get_or_create_material("MAT_Maze_Battery_Matte", "#16181D", metallic=0.02, roughness=0.46)
    mats["rubber_black"] = parts.get_or_create_material("MAT_Maze_Rubber_Black", "#1A1C20", metallic=0.0, roughness=0.82, style="rubber")
    mats["hub_black"] = parts.get_or_create_material("MAT_Maze_Hub_Black", "#14161A", metallic=0.04, roughness=0.38, style="molded")
    mats["lipo_gold"] = parts.get_or_create_material("MAT_Maze_LiPo_Gold", "#D4A428", metallic=0.55, roughness=0.26)
    mats["kapton_amber"] = parts.get_or_create_material("MAT_Maze_Kapton_Amber", "#B48946", metallic=0.04, roughness=0.56)
    mats["wire_pink"] = parts.get_or_create_material("MAT_Maze_Wire_Pink", "#D43652", metallic=0.0, roughness=0.38)
    mats["standoff_metal"] = parts.get_or_create_material("MAT_Maze_Standoff_Steel", "#B8B2A4", metallic=0.90, roughness=0.26, style="brushed")
    mats["erovoutika_logo"] = get_erovoutika_silkscreen_material()
    return mats


def extrude_2d_polygon(bm: bmesh.types.BMesh, pts_xy: list[tuple[float, float]], z0: float, z1: float, mat_idx: int = 0):
    v_bot = [bm.verts.new((x, y, z0)) for (x, y) in pts_xy]
    v_top = [bm.verts.new((x, y, z1)) for (x, y) in pts_xy]
    n = len(pts_xy)
    faces = []
    faces.append(bm.faces.new(list(reversed(v_bot))))
    faces.append(bm.faces.new(v_top))
    for i in range(n):
        j = (i + 1) % n
        faces.append(bm.faces.new((v_bot[i], v_bot[j], v_top[j], v_top[i])))
    for f in faces:
        f.material_index = mat_idx
    bmesh.ops.recalc_face_normals(bm, faces=faces)


def build_mazebot_chassis(collection: bpy.types.Collection, mats: dict, variant: str = "v1", name: str = "Maze_Chassis") -> bpy.types.Object:
    """
    Hexagonal/octagonal matte-black 3D-printed chassis base (Z = 6..11 mm) +
    3-facet raised front perimeter wall (Z = 11..29 mm) + rear motor cradle + front nose screws & slider.
    Orientation: +Y = Front Nose, -Y = Rear Wheels, -X = Left, +X = Right.
    """
    bm = bmesh.new()
    # Mats: 0=black_pla, 1=metal_steel, 2=ic_dark, 3=metal_gold, 4=tape_black, 5=lipo_gold, 6=kapton_amber

    # 1) Main lower hexagonal base plate: front bumper skirt (Z = 5.5..11.0 mm) + rear motor bay step (Z = 8.0..12.0 mm)
    front_half = [
        (mm(46.0), mm(-18.0)),
        (mm(52.0), mm(-14.0)),
        (mm(52.0), mm(24.0)),
        (mm(24.0), mm(64.0)),
    ]
    extrude_2d_polygon(bm, front_half + [(-x, y) for (x, y) in reversed(front_half)], mm(5.5), mm(11.0), mat_idx=0)
    rear_half = [
        (mm(44.0), mm(-56.0)),
        (mm(44.0), mm(-16.0)),
    ]
    extrude_2d_polygon(bm, rear_half + [(-x, y) for (x, y) in reversed(rear_half)], mm(8.0), mm(12.0), mat_idx=0)

    # 2) Windowed 3-facet protective perimeter wall around front nose (Z = 11.0..32.5 mm, matching Front & Side Views!)
    # Each facet has left/right pillars + top visor hood bar framing a REAL rectangular window for the Sharp IR sensor!
    def add_windowed_wall_facet(cx: float, cy: float, yaw: float, width: float, ext_side: int = 0):
        piv = Matrix.Translation((cx, cy, mm(11.0))) @ Matrix.Rotation(yaw, 4, "Z")
        wall_t = mm(3.6)
        win_w = mm(27.5)
        pillar_w = (width - win_w) * 0.5

        def _wbox(sx, sy, sz, lx, ly, lz):
            m = piv @ Matrix.Translation((lx, ly, lz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
            ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
            for f in {f for v in ret["verts"] for f in v.link_faces}:
                f.material_index = 0

        # Left & Right vertical pillars (Z = 0..21.5 mm above deck)
        _wbox(pillar_w, wall_t, mm(21.5), -(win_w + pillar_w) * 0.5, 0.0, mm(10.75))
        _wbox(pillar_w, wall_t, mm(21.5),  (win_w + pillar_w) * 0.5, 0.0, mm(10.75))
        # Top protective visor hood bar spanning across the top of the Sharp IR window (Z = 16.5..21.5 mm)
        _wbox(width, wall_t, mm(5.0), 0.0, 0.0, mm(19.0))
        # Outer angled wing extension tab (visible in Top & Side Views!)
        if ext_side != 0:
            _wbox(mm(6.5), wall_t, mm(22.0), ext_side * (width * 0.5 + mm(3.0)), 0.0, mm(11.0))

    add_windowed_wall_facet(0.0, mm(57.5), 0.0, mm(47.0), ext_side=0)
    side_yaw = math.atan2(57.5 - 22.5, 49.5 - 23.5)
    add_windowed_wall_facet(-mm(36.5), mm(40.0), side_yaw, mm(43.8), ext_side=0)
    add_windowed_wall_facet(mm(36.5), mm(40.0), -side_yaw, mm(43.8), ext_side=0)

    # 3) 2 Front-nose corner silver M3 Phillips screws + rounded silver dome acorn skid nuts underneath (exact Front & Side Views!)
    for sx in (-mm(21.5), mm(21.5)):
        parts.add_m3_screw_to_bm(bm, (sx, mm(60.8), mm(11.0)), mat_idx=1, slot_mat_idx=2, radius=mm(2.3))
        parts._add_cyl_to_bm(bm, mm(2.6), mm(3.2), 12, (sx, mm(60.8), mm(3.9)), mat_idx=1)
        ret_dn = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=mm(2.4))
        bmesh.ops.translate(bm, vec=(sx, mm(60.8), mm(2.4)), verts=ret_dn["verts"])
        for f in {f for v in ret_dn["verts"] for f in v.link_faces}:
            f.material_index = 1

    # 3b) 2 shiny silver M3 rear-apron pan-head mounting screws cleanly clear behind motor clamp blocks (Z = 12.2 mm, Y = -53.8 mm)
    for sx in (-mm(36.0), mm(36.0)):
        parts.add_m3_screw_to_bm(bm, (sx, mm(-53.8), mm(12.2)), mat_idx=1, slot_mat_idx=2, radius=mm(2.35))

    # 4) 4 Six-sided hexagonal brushed-steel/brass metallic standoffs supporting the Blue EROVOUTIKA Main PCB (Z = 11.0..33.0 mm)
    for sx in (-mm(31.5), mm(31.5)):
        for sy in (mm(-26.0), mm(19.0)):
            parts._add_cyl_to_bm(bm, mm(2.85), mm(22.0), 6, (sx, sy, mm(22.0)), mat_idx=8)

    # 5) Elongated rear center battery pack tucked cleanly under the blue PCB (Y = -49.2 to -16.0 mm, ZERO gap!)
    # Realistic rounded glossy-black electrical tape wrap framing a recessed matte amber/tan Kapton cylindrical cell end.
    bat_x = mm(-2.8)
    bat_y_front = mm(-16.0)
    bat_y_rear = mm(-49.2)
    bat_len = bat_y_front - bat_y_rear
    bat_yc = 0.5 * (bat_y_front + bat_y_rear)
    bat_z = mm(22.2)

    # Main battery body (slightly rounded rectangular-pill shrink-wrap, matte black for V2 / semi-gloss black for V1)
    body_mat = 7 if variant == "v2" else 4
    prev_bat_f = set(bm.faces)
    parts._add_box_to_bm(bm, (mm(15.6), bat_len, mm(16.6)), (bat_x, bat_yc, bat_z), mat_idx=body_mat, bevel=mm(2.6))
    for f in (set(bm.faces) - prev_bat_f):
        f.material_index = body_mat
        if abs(f.normal.x) < 0.92 and abs(f.normal.y) < 0.92 and abs(f.normal.z) < 0.92:
            f.smooth = True

    if variant == "v2":
        # Sleek elongated metallic-gold diagonal/chevron graphic band flush on top face, running cleanly under the blue PCB edge!
        piv_lbl = Matrix.Translation((bat_x, mm(-36.5), bat_z + mm(8.34)))
        gold_pts = [
            (-mm(5.9), -mm(10.8)), (mm(5.9), -mm(10.8)), (mm(5.9), mm(11.2)), (-mm(5.9), mm(11.2)),
        ]
        v_gb = [bm.verts.new(piv_lbl @ Vector((px, py, -mm(0.10)))) for (px, py) in gold_pts]
        v_gt = [bm.verts.new(piv_lbl @ Vector((px, py,  mm(0.10)))) for (px, py) in gold_pts]
        ng = len(gold_pts)
        gfaces = [bm.faces.new(list(reversed(v_gb))), bm.faces.new(v_gt)]
        for i in range(ng):
            j = (i + 1) % ng
            gfaces.append(bm.faces.new((v_gb[i], v_gb[j], v_gt[j], v_gt[i])))
        for f in gfaces:
            f.material_index = 5
        bmesh.ops.recalc_face_normals(bm, faces=gfaces)
        # Crisp black diagonal stripe & chevron cut-in across the gold label matching real Erovoutika LiPo wrap!
        diag_pts = [
            (-mm(5.9), -mm(4.0)), (mm(5.9), mm(4.2)), (mm(5.9), mm(7.2)), (-mm(5.9), -mm(1.0)),
        ]
        v_db = [bm.verts.new(piv_lbl @ Vector((px, py, mm(0.06)))) for (px, py) in diag_pts]
        v_dt = [bm.verts.new(piv_lbl @ Vector((px, py, mm(0.18)))) for (px, py) in diag_pts]
        nd = len(diag_pts)
        dfaces = [bm.faces.new(list(reversed(v_db))), bm.faces.new(v_dt)]
        for i in range(nd):
            j = (i + 1) % nd
            dfaces.append(bm.faces.new((v_db[i], v_db[j], v_dt[j], v_dt[i])))
        for f in dfaces:
            f.material_index = 7
        bmesh.ops.recalc_face_normals(bm, faces=dfaces)
        # Secondary thin black diagonal accent near rear edge of gold band
        chev_pts = [
            (-mm(5.9), -mm(8.4)), (mm(5.9), -mm(0.2)), (mm(5.9), mm(1.0)), (-mm(5.9), -mm(7.2)),
        ]
        v_cb = [bm.verts.new(piv_lbl @ Vector((px, py, mm(0.06)))) for (px, py) in chev_pts]
        v_ct = [bm.verts.new(piv_lbl @ Vector((px, py, mm(0.18)))) for (px, py) in chev_pts]
        nc = len(chev_pts)
        cfaces = [bm.faces.new(list(reversed(v_cb))), bm.faces.new(v_ct)]
        for i in range(nc):
            j = (i + 1) % nc
            cfaces.append(bm.faces.new((v_cb[i], v_cb[j], v_ct[j], v_ct[i])))
        for f in cfaces:
            f.material_index = 7
        bmesh.ops.recalc_face_normals(bm, faces=cfaces)

    # Rounded glossy-black electrical-tape rear end collar (revolved hollow torus-like lip wrapping around recessed Kapton cell)
    tape_segs = 36
    tape_prof = [
        # (y_offset_from_rear, rx, rz) — smooth rounded electrical tape wrap curving inward around the recessed cell end
        ( mm(3.2), mm(7.80), mm(8.30)),
        ( mm(1.4), mm(8.18), mm(8.62)),
        (-mm(0.2), mm(8.12), mm(8.52)),
        (-mm(1.2), mm(7.52), mm(7.88)),
        (-mm(1.75), mm(6.72), mm(6.98)),
        (-mm(1.38), mm(6.10), mm(6.32)),
        (-mm(0.55), mm(5.80), mm(5.90)),
    ]
    t_rings = []
    for i in range(tape_segs):
        ang = (2.0 * math.pi * i) / tape_segs
        ca, sa = math.cos(ang), math.sin(ang)
        # Subtle organic hand-wrapped tape bulge around upper rim (zero floating bar!)
        wrap = 1.0 + 0.025 * math.sin(ang - 0.5)
        t_rings.append([
            bm.verts.new((bat_x + rx * wrap * ca, bat_y_rear + dy, bat_z + rz * wrap * sa))
            for (dy, rx, rz) in tape_prof
        ])
    for i in range(tape_segs):
        r0, r1 = t_rings[i], t_rings[(i + 1) % tape_segs]
        for j in range(len(tape_prof) - 1):
            f = bm.faces.new((r0[j], r1[j], r1[j + 1], r0[j + 1]))
            f.material_index = 4
            f.smooth = True

    # Recessed matte tan/amber Kapton-taped cylindrical cell end (r ≈ 6.3 mm) nested cleanly INSIDE the glossy-black tape lip
    kap_segs = 32
    kap_r = mm(6.30)
    kap_prof = [
        (-mm(0.15), kap_r * 1.00),
        (-mm(0.60), kap_r * 0.96),
        (-mm(0.84), kap_r * 0.80),
        (-mm(0.90), kap_r * 0.45),
        (-mm(0.82), mm(0.0)),
    ]
    k_rings = []
    for i in range(kap_segs):
        ang = (2.0 * math.pi * i) / kap_segs
        ca, sa = math.cos(ang), math.sin(ang)
        # Tiny organic crinkle variation so Kapton cell end doesn't read like a flat coin
        crinkle = 1.0 + 0.018 * math.sin(3.0 * ang + 0.4) + 0.012 * math.cos(5.0 * ang)
        ring = []
        for dy, rr in kap_prof[:-1]:
            ring.append(bm.verts.new((bat_x + rr * crinkle * ca, bat_y_rear + dy, bat_z - mm(0.55) + rr * crinkle * sa)))
        k_rings.append(ring)
    v_kcenter = bm.verts.new((bat_x, bat_y_rear + kap_prof[-1][0], bat_z - mm(0.55)))
    for i in range(kap_segs):
        r0, r1 = k_rings[i], k_rings[(i + 1) % kap_segs]
        for j in range(len(kap_prof) - 2):
            f = bm.faces.new((r0[j], r1[j], r1[j + 1], r0[j + 1]))
            f.material_index = 6
            f.smooth = True
        fc = bm.faces.new((r0[-1], r1[-1], v_kcenter))
        fc.material_index = 6
        fc.smooth = True

    return parts._finalize_bm_object(
        bm, name,
        [
            mats["black_pla"], mats["metal_steel"], mats["ic_dark"], mats["metal_gold"],
            mats["tape_black"], mats["lipo_gold"], mats["kapton_amber"], mats["battery_matte"],
            mats["standoff_metal"],
        ],
        collection, smooth=False,
    )


def build_mazebot_wheel(name: str, collection: bpy.types.Collection, mats: dict, side: int) -> bpy.types.Object:
    """
    Wide bright-orange smooth urethane racing wheel (34mm OD x 22mm W) matching the HD Side View photo:
      - Smooth 48-segment vivid orange tire barrel with beveled outer lip
      - Machined brushed-silver aluminum outer hub disc flush with tire sidewall
      - Silver center motor axle pin inside dark recessed center bore + 6 chamfered dark ring holes
      - Inner machined brushed-aluminum collar coupling to the 25mm DC motor shaft
    """
    bm = bmesh.new()
    # Mats: 0=wheel_orange, 1=hub_aluminum, 2=ic_dark

    r_outer = mm(17.0)
    r_hub = mm(12.6)
    width = mm(22.0)
    rot_x = (0.0, math.pi * 0.5, 0.0)

    # Smooth 48-segment bright-orange tire barrel
    m_tire = Matrix.Rotation(math.pi * 0.5, 4, "Y")
    ret_t = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=48, radius1=r_outer, radius2=r_outer, depth=width - mm(2.0), matrix=m_tire)
    for f in {f for v in ret_t["verts"] for f in v.link_faces}:
        f.material_index = 0
        if abs(f.normal.x) < 0.7:
            f.smooth = True
    for dx in (-width * 0.5 + mm(1.0), width * 0.5 - mm(1.0)):
        m_b = Matrix.Translation((dx, 0.0, 0.0)) @ Matrix.Rotation(math.pi * 0.5, 4, "Y")
        r1 = r_outer if dx * side < 0 else r_outer - mm(1.2)
        r2 = r_outer - mm(1.2) if dx * side < 0 else r_outer
        ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=48, radius1=r1, radius2=r2, depth=mm(2.0), matrix=m_b)
        for f in {f for v in ret["verts"] for f in v.link_faces}:
            f.material_index = 0
            if abs(f.normal.x) < 0.7:
                f.smooth = True

    # Subtle machined silver aluminum inner hub collar (visible from top & rear between wheel & motor!)
    parts._add_cyl_to_bm(bm, r_hub, mm(4.0), 32, (-side * (width * 0.5 - mm(1.2)), 0.0, 0.0), rot_euler=rot_x, mat_idx=1)

    # Machined brushed-silver aluminum outer hub disc flush with outer tire sidewall
    outer_x = side * (width * 0.5 - mm(0.15))
    disc_ret = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=48,
        radius1=r_hub, radius2=r_hub, depth=mm(0.8),
        matrix=Matrix.Translation((outer_x - side * mm(0.15), 0.0, 0.0)) @ Matrix.Rotation(math.pi * 0.5, 4, "Y"),
    )
    for f in {f for v in disc_ret["verts"] for f in v.link_faces}:
        f.material_index = 1
        if abs(f.normal.x) < 0.7:
            f.smooth = True

    # Dark recessed center bore + silver center motor axle pin
    face_x = outer_x + side * mm(0.25)
    parts._add_cyl_to_bm(bm, mm(2.35), mm(0.6), 24, (face_x - side * mm(0.18), 0.0, 0.0), rot_euler=rot_x, mat_idx=2)
    parts._add_cyl_to_bm(bm, mm(1.55), mm(0.8), 20, (face_x - side * mm(0.10), 0.0, 0.0), rot_euler=rot_x, mat_idx=1)

    # 6 crisp dark-recessed chamfered circular through-holes on machined aluminum face (every 60 deg)
    for k in range(6):
        ang = (2.0 * math.pi * k) / 6.0
        hy = math.cos(ang) * mm(7.2)
        hz = math.sin(ang) * mm(7.2)
        # Outer bevel chamfer collar transitioning from aluminum face into recessed dark bore
        m_ch = Matrix.Translation((face_x - side * mm(0.22), hy, hz)) @ Matrix.Rotation(math.pi * 0.5, 4, "Y")
        r_a, r_b = (mm(2.25), mm(2.55)) if side > 0 else (mm(2.55), mm(2.25))
        ret_ch = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=20, radius1=r_a, radius2=r_b, depth=mm(0.28), matrix=m_ch)
        for f in {f for v in ret_ch["verts"] for f in v.link_faces}:
            f.material_index = 2
        parts._add_cyl_to_bm(bm, mm(2.25), mm(0.6), 20, (face_x - side * mm(0.18), hy, hz), rot_euler=rot_x, mat_idx=2)

    return parts._finalize_bm_object(
        bm, name, [mats["wheel_orange"], mats["hub_aluminum"], mats["ic_dark"]],
        collection, smooth=False,
    )


def build_mazebot_v2_wheel(name: str, collection: bpy.types.Collection, mats: dict, side: int) -> bpy.types.Object:
    """
    Crowned, rounded-shoulder matte-black rubber racing wheel (34.4mm OD x 22mm W) matching MazeBot V2 photos:
      - Smooth revolved high-res tire profile with curved sidewalls & crowned shoulders
      - Sculpted continuous curved S-chevron tread ribs wrapping cleanly around the crown (no blocky teeth!)
      - Inner machined silver aluminum hub collar coupling to the 25mm DC motor shaft
      - Outer matte-black hub face with recessed 4-lobe clover center pocket + 4 shiny silver M3 Phillips screws
    """
    bm = bmesh.new()
    # Mats: 0=rubber_black, 1=hub_black, 2=hub_aluminum, 3=metal_steel, 4=ic_dark

    r_max = mm(17.2)
    r_hub = mm(11.8)
    width = mm(22.0)
    half_w = width * 0.5
    rot_x = (0.0, math.pi * 0.5, 0.0)

    def smoothstep(edge0: float, edge1: float, x: float) -> float:
        t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0))) if edge1 != edge0 else 0.0
        return t * t * (3.0 - 2.0 * t)

    # 1) High-res crowned rubber tire shell with sculpted curved S-chevron tread ribs wrapping over rounded shoulders
    n_circ = 144
    # (u in [-1..1], x_mm, r_base_mm, tread_weight)
    # Sidewalls rise smoothly from bead (r=11.0 at x=±10.6) -> rounded shoulder -> crowned tread base (r=16.05 at center)
    prof_rows = []
    # Inner/outer sidewall & bead rows
    side_pts = [
        (-10.45, 11.20, 0.0),
        (-10.90, 12.15, 0.0),
        (-11.00, 13.40, 0.0),
        (-10.85, 14.55, 0.08),
        (-10.35, 15.32, 0.35),
        (-9.60,  15.72, 0.72),
    ]
    for px, pr, tw in side_pts:
        prof_rows.append((px, pr, tw))
    # Crown tread zone: 17 evenly spaced rings across [-8.75..+8.75 mm]
    n_crown = 17
    for ci in range(n_crown):
        u = -1.0 + 2.0 * ci / (n_crown - 1)  # -1..+1
        px = u * 8.75
        # Gentle crown curve (~0.35 mm taller at center than shoulder edge)
        pr = 16.05 - 0.25 * (u * u)
        tw = 1.0 - 0.14 * (u ** 4)
        prof_rows.append((px, pr, tw))
    for px, pr, tw in reversed(side_pts):
        prof_rows.append((-px, pr, tw))

    n_ribs = 18
    groove_depth_mm = 1.15
    # Track max radius across tread so we normalize outer diameter precisely to 34.4 mm (Z = 0.0 flush)
    verts_grid = []
    raw_max_r = 0.0
    for i in range(n_circ):
        ang = (2.0 * math.pi * i) / n_circ
        ca, sa = math.cos(ang), math.sin(ang)
        row_v = []
        for px, pr_base, tw in prof_rows:
            if tw > 0.0:
                u = max(-1.0, min(1.0, px / 10.5))
                # Curved S-chevron phase sweep across width (smoothly echoing the real tire photo!)
                sweep = 0.38 * u + 0.11 * math.sin(u * math.pi * 1.15)
                phase = (ang * n_ribs / (2.0 * math.pi) + sweep) % 1.0
                # Distance from center of diagonal groove (narrow crisp channel with smooth beveled walls)
                d_groove = min(phase, 1.0 - phase)
                rib_mask = smoothstep(0.065, 0.165, d_groove)
                # Subtle center circumferential zigzag/split groove + outer shoulder notch channels
                c_groove = smoothstep(0.028, 0.075, abs(u))
                s_notch = smoothstep(0.020, 0.065, abs(abs(u) - 0.44))
                tread_h = groove_depth_mm * tw * rib_mask * (0.45 + 0.55 * c_groove) * (0.62 + 0.38 * s_notch)
            else:
                tread_h = 0.0
            r_final = pr_base + tread_h
            if r_final > raw_max_r:
                raw_max_r = r_final
            row_v.append((px, r_final, ca, sa))
        verts_grid.append(row_v)

    r_scale = (r_max / mm(1.0)) / raw_max_r if raw_max_r > 0.0 else 1.0
    bm_rings = []
    for i in range(n_circ):
        bm_rings.append([
            bm.verts.new((mm(px), mm(rf * r_scale) * ca, mm(rf * r_scale) * sa))
            for (px, rf, ca, sa) in verts_grid[i]
        ])

    n_rows = len(prof_rows)
    for i in range(n_circ):
        r0 = bm_rings[i]
        r1 = bm_rings[(i + 1) % n_circ]
        for j in range(n_rows - 1):
            f = bm.faces.new((r0[j], r1[j], r1[j + 1], r0[j + 1]))
            f.material_index = 0
            f.smooth = True

    # Close inner/outer tire bead faces cleanly into the hub cavity
    for end_idx in (0, n_rows - 1):
        sign_x = -1.0 if end_idx == 0 else 1.0
        inner_rim = [
            bm.verts.new((sign_x * mm(9.8), mm(10.8) * math.cos(2.0 * math.pi * i / n_circ), mm(10.8) * math.sin(2.0 * math.pi * i / n_circ)))
            for i in range(n_circ)
        ]
        for i in range(n_circ):
            inext = (i + 1) % n_circ
            va, vb = bm_rings[i][end_idx], bm_rings[inext][end_idx]
            vc, vd = inner_rim[inext], inner_rim[i]
            f = bm.faces.new((va, vb, vc, vd) if sign_x > 0 else (vd, vc, vb, va))
            f.material_index = 0
            f.smooth = True

    # 2) Inner machined silver aluminum hub collar coupling to motor shaft
    parts._add_cyl_to_bm(bm, mm(10.8), mm(4.0), 32, (-side * (half_w - mm(1.4)), 0.0, 0.0), rot_euler=rot_x, mat_idx=2)

    # 3) Outer matte-black hub face flush inside rounded rubber sidewall
    outer_x = side * (half_w - mm(0.85))
    disc_ret = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=48,
        radius1=r_hub, radius2=r_hub, depth=mm(1.2),
        matrix=Matrix.Translation((outer_x - side * mm(0.35), 0.0, 0.0)) @ Matrix.Rotation(math.pi * 0.5, 4, "Y"),
    )
    for f in {f for v in disc_ret["verts"] for f in v.link_faces}:
        f.material_index = 1
        if abs(f.normal.x) < 0.7:
            f.smooth = True

    face_x = outer_x + side * mm(0.25)

    # 4) Recessed dark 4-lobe clover center pocket + small black center boss
    parts._add_cyl_to_bm(bm, mm(4.2), mm(0.32), 24, (face_x - side * mm(0.08), 0.0, 0.0), rot_euler=rot_x, mat_idx=4)
    for k in range(4):
        ang = math.radians(45.0 + 90.0 * k)
        ly = math.cos(ang) * mm(3.2)
        lz = math.sin(ang) * mm(3.2)
        parts._add_cyl_to_bm(bm, mm(2.65), mm(0.32), 18, (face_x - side * mm(0.08), ly, lz), rot_euler=rot_x, mat_idx=4)
    parts._add_cyl_to_bm(bm, mm(2.25), mm(0.48), 20, (face_x + side * mm(0.02), 0.0, 0.0), rot_euler=rot_x, mat_idx=1)

    # 5) 4 shiny silver M3 Phillips pan-head mounting screws at 45, 135, 225, 315 deg (ring radius = 5.6 mm)
    for k in range(4):
        ang = math.radians(45.0 + 90.0 * k)
        sy = math.cos(ang) * mm(5.6)
        sz = math.sin(ang) * mm(5.6)
        parts._add_cyl_to_bm(bm, mm(2.25), mm(0.85), 18, (face_x + side * mm(0.34), sy, sz), rot_euler=rot_x, mat_idx=3)
        sx_slot = face_x + side * mm(0.78)
        parts._add_box_to_bm(bm, (mm(0.28), mm(2.1), mm(0.55)), (sx_slot, sy, sz), mat_idx=4)
        parts._add_box_to_bm(bm, (mm(0.28), mm(0.55), mm(2.1)), (sx_slot, sy, sz), mat_idx=4)

    return parts._finalize_bm_object(
        bm, name, [mats["rubber_black"], mats["hub_black"], mats["hub_aluminum"], mats["metal_steel"], mats["ic_dark"]],
        collection, smooth=False,
    )


def build_mazebot_rear_motors(collection: bpy.types.Collection, mats: dict, name: str = "Maze_Rear_Motors") -> bpy.types.Object:
    """
    2x Compact inline brushed-silver DC gearmotors mounted at Y = -41 mm, Z = 17.5 mm:
      - Outer black rectangular 3D-printed motor clamp blocks (X = ±36.25 mm) with stepped rear mounting flange
      - Compact rounded-square silver DC gearmotor housings (~11 mm silver body + ~2.5 mm dark plastic inner end-bell,
        inner face at X = ±16.8 mm) opening a realistic wide center bay (X = -16.8..+16.8 mm) for battery & wiring!
      - Small brass adjuster screw on top-inner edge of left motor mount + silver output collars into wheels
    """
    bm = bmesh.new()
    # Mats: 0=black_pla, 1=hub_aluminum, 2=ic_dark, 3=jst_white, 4=metal_gold

    my = mm(-41.0)
    mz = mm(17.5)
    rot_x = (0.0, math.pi * 0.5, 0.0)

    for side in (-1, 1):
        # Outer black rectangular motor clamp housing (14.5 x 17.6 x 18.0 mm, leaving rear apron clear for M3 screws at Y=-53.8 mm!)
        parts._add_box_to_bm(bm, (mm(14.5), mm(17.6), mm(18.0)), (side * mm(36.25), my, mm(21.0)), mat_idx=0, bevel=mm(0.5))
        # Stepped lower rear mounting flange lip extending back under the proud M3 rear-apron screws (top at Z = 12.2 mm)
        parts._add_box_to_bm(bm, (mm(14.5), mm(7.8), mm(2.2)), (side * mm(36.25), mm(-51.9), mm(11.1)), mat_idx=0, bevel=mm(0.25))
        # Compact rounded-square brushed-silver DC motor housing (X = ±19.0..±29.5 mm, Y = -47.9..-34.1 mm)
        prev_f = set(bm.faces)
        parts._add_box_to_bm(bm, (mm(10.5), mm(13.8), mm(11.8)), (side * mm(24.25), my, mz), mat_idx=1, bevel=mm(2.1))
        for f in (set(bm.faces) - prev_f):
            f.material_index = 1
            if abs(f.normal.x) < 0.8 and abs(f.normal.y) < 0.92 and abs(f.normal.z) < 0.92:
                f.smooth = True
        # Dark black plastic inner motor end-bell (X = ±16.6..±19.2 mm) + tiny rear brush nub + brass tab
        prev_f = set(bm.faces)
        parts._add_box_to_bm(bm, (mm(2.8), mm(11.6), mm(10.6)), (side * mm(17.9), my, mz), mat_idx=2, bevel=mm(1.2))
        for f in (set(bm.faces) - prev_f):
            f.material_index = 2
            if abs(f.normal.x) < 0.8 and abs(f.normal.y) < 0.92 and abs(f.normal.z) < 0.92:
                f.smooth = True
        prev_f = set(bm.faces)
        parts._add_box_to_bm(bm, (mm(1.6), mm(5.8), mm(4.2)), (side * mm(16.6), my - mm(0.4), mz), mat_idx=2, bevel=mm(0.4))
        for f in (set(bm.faces) - prev_f):
            f.material_index = 2
        parts._add_box_to_bm(bm, (mm(1.0), mm(1.4), mm(1.8)), (side * mm(17.1), my - mm(3.2), mz - mm(2.8)), mat_idx=4)
        # Extended brushed-silver motor output shaft & bearing collar spanning visibly across ~4 mm gap into wheel hub (X=±57.5 mm)
        parts._add_cyl_to_bm(bm, mm(4.8), mm(6.8), 24, (side * mm(45.5), my, mz), rot_euler=rot_x, mat_idx=1)
        parts._add_cyl_to_bm(bm, mm(3.1), mm(12.0), 16, (side * mm(48.0), my, mz), rot_euler=rot_x, mat_idx=1)

    # Small brass screw/adjuster seated cleanly on the front-inner shoulder of the -X silver motor housing (Y ≈ -35.0 mm)
    parts._add_cyl_to_bm(bm, mm(2.35), mm(0.35), 18, (mm(-25.8), mm(-35.6), mm(23.35)), mat_idx=4)
    parts.add_m3_screw_to_bm(bm, (mm(-25.8), mm(-35.6), mm(23.50)), mat_idx=4, slot_mat_idx=2, radius=mm(2.15))

    return parts._finalize_bm_object(
        bm, name,
        [mats["black_pla"], mats["hub_aluminum"], mats["ic_dark"], mats["jst_white"], mats["metal_gold"]],
        collection, smooth=False,
    )


def build_mazebot_sharp_sensors(collection: bpy.types.Collection, mats: dict, name: str = "Maze_Sharp_Sensors") -> bpy.types.Object:
    """
    ALL 5 Sharp GP2Y0A21YK0F twin-lens IR distance sensors (matching Front, Side, and Top Views!):
      1) 3 Front Sharp IR sensors RECESSED FLUSH inside the 3 windowed front wall facets (Center 0 deg, Left +48 deg, Right -48 deg)
         with recessed dark optical lenses, 6 shiny silver M3 Phillips pan-head screws (with '+' slots!), inner brass hex nuts,
         and white 3-pin JST-PH plugs peeking cleanly at the top-inside!
      2) 2 Side Sharp IR sensors (Left X=-44.5 facing -X, Right X=+44.5 facing +X, Y=-1 mm) tucked under the blue PCB
         between the front angled walls and the rear orange wheels (clearly visible in Side View!), each with a white 3-pin JST plug on top!
    """
    bm = bmesh.new()
    # Mats: 0=black_pla, 1=ic_dark, 2=metal_steel, 3=metal_gold, 4=jst_white

    def add_sharp(cx: float, cy: float, cz: float, yaw: float, recessed: bool = True, jst_on_top: bool = False):
        piv = Matrix.Translation((cx, cy, cz)) @ Matrix.Rotation(yaw, 4, "Z")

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

        y_off = -mm(2.2) if recessed else 0.0
        # Molded Sharp GP2Y0A21YK0F housing sitting FLUSH inside the wall window
        _box((mm(26.8), mm(8.2), mm(12.2)), (0.0, y_off, 0.0), 1)
        # Outward-facing twin optical lenses (recessed rectangular emitter + circular receiver dome)
        _box((mm(7.2), mm(1.4), mm(6.4)), (-mm(6.0), y_off + mm(4.1), 0.0), 0)
        _cyl(mm(1.8), mm(1.4), (-mm(6.0), y_off + mm(4.3), 0.0), math.pi * 0.5, 1, segs=12)
        _cyl(mm(3.4), mm(1.6), (mm(6.0), y_off + mm(4.1), 0.0), math.pi * 0.5, 0, segs=18)
        _cyl(mm(2.1), mm(2.0), (mm(6.0), y_off + mm(4.4), 0.0), math.pi * 0.5, 1, segs=14)
        # 2 Silver M3 Phillips Pan-Head Mounting Screws on the wall pillars (or mounting ears for side sensors!)
        for sx in (-mm(16.2), mm(16.2)):
            if not recessed:
                _box((mm(5.6), mm(3.8), mm(7.6)), (sx, y_off + mm(2.2), 0.0), 1)
            _cyl(mm(2.45), mm(1.4), (sx, y_off + mm(4.6), 0.0), math.pi * 0.5, 2, segs=16)
            # Crisp dark Phillips '+' cross slot on each front screw head
            _box((mm(2.3), mm(0.5), mm(0.6)), (sx, y_off + mm(5.3), 0.0), 1)
            _box((mm(0.6), mm(0.5), mm(2.3)), (sx, y_off + mm(5.3), 0.0), 1)
            if recessed:
                # Threaded bolt tail + brass hex nut inside the nose wall (exact Top View!)
                _cyl(mm(1.25), mm(11.0), (sx, y_off - mm(4.0), 0.0), math.pi * 0.5, 2, segs=10)
                _cyl(mm(2.6), mm(2.4), (sx, y_off - mm(6.2), 0.0), math.pi * 0.5, 3, segs=6)
        # White 3-pin JST-PH connector (peeking behind top gap on front sensors, or mounted on top of side sensors!)
        if jst_on_top:
            _box((mm(8.0), mm(5.6), mm(6.6)), (0.0, y_off - mm(0.5), mm(8.5)), 4)
        else:
            _box((mm(8.2), mm(5.8), mm(6.4)), (0.0, y_off - mm(3.2), mm(5.2)), 4)

    # 3 Recessed Front Sharp IR Sensors (aligned flush with exact 3-facet front wall)
    side_yaw = math.atan2(57.5 - 22.5, 49.5 - 23.5)
    add_sharp(0.0, mm(57.5), mm(17.8), 0.0, recessed=True, jst_on_top=False)
    add_sharp(-mm(36.5), mm(40.0), mm(17.8), side_yaw, recessed=True, jst_on_top=False)
    add_sharp(mm(36.5), mm(40.0), mm(17.8), -side_yaw, recessed=True, jst_on_top=False)

    # 2 Side Sharp IR Sensors (tucked flush inside left & right chassis flanks under blue PCB)
    add_sharp(-mm(41.5), mm(-2.0), mm(17.5), math.radians(90.0), recessed=False, jst_on_top=True)
    add_sharp(mm(41.5), mm(-2.0), mm(17.5), math.radians(-90.0), recessed=False, jst_on_top=True)

    return parts._finalize_bm_object(
        bm, name,
        [mats["black_pla"], mats["ic_dark"], mats["metal_steel"], mats["metal_gold"], mats["jst_white"]],
        collection, smooth=False,
    )


def build_mazebot_electronics_and_wires(collection: bpy.types.Collection, mats: dict, name: str = "Maze_Electronics", prefix: str = "Maze_") -> bpy.types.Object:
    """
    Custom Blue EROVOUTIKA Main PCB Shield (72 x 54 mm at Z = 33 mm) + Blue MPU-6050 IMU on rear motor +
    all exact components & zip-tied wire harnesses matching HD Photos #1, #2, #3!
    """
    bm = bmesh.new()
    # Mat indices:
    # 0=pcb_shield, 1=pcb_nano, 2=pcb_tb6612, 3=dip_red, 4=terminal_blue, 5=ic_dark,
    # 6=metal_steel, 7=metal_gold, 8=jst_white, 9=led_green, 10=led_red

    sh_x, sh_y = 0.0, mm(-3.5)
    sh_w, sh_l = mm(72.0), mm(54.0)
    sh_z = mm(33.5)
    sh_top = sh_z + mm(0.85)

    # 1) Main Blue EROVOUTIKA Shield PCB + 4 corner M3 mounting screws
    parts._add_box_to_bm(bm, (sh_w, sh_l, mm(1.7)), (sh_x, sh_y, sh_z), mat_idx=0, bevel=mm(0.8))
    # Crisp white silkscreen border/trace markings (matching EroboLab Erovoutika Erobot PCB)
    parts._add_box_to_bm(bm, (sh_w - mm(12.0), mm(0.45), mm(0.08)), (sh_x, sh_y + sh_l * 0.5 - mm(1.8), sh_top + mm(0.04)), mat_idx=8)
    parts._add_box_to_bm(bm, (sh_w - mm(12.0), mm(0.45), mm(0.08)), (sh_x, sh_y - sh_l * 0.5 + mm(1.8), sh_top + mm(0.04)), mat_idx=8)
    parts._add_box_to_bm(bm, (mm(0.45), sh_l - mm(12.0), mm(0.08)), (sh_x - sh_w * 0.5 + mm(1.8), sh_y, sh_top + mm(0.04)), mat_idx=8)
    parts._add_box_to_bm(bm, (mm(0.45), sh_l - mm(12.0), mm(0.08)), (sh_x + sh_w * 0.5 - mm(1.8), sh_y, sh_top + mm(0.04)), mat_idx=8)
    # Official EROVOUTIKA Robotics and Automation Solutions white silkscreen decal (UV-mapped, mat_idx=11)
    logo_img = mats["erovoutika_logo"].node_tree.nodes.get("Image Texture")
    logo_aspect = (logo_img.image.size[0] / logo_img.image.size[1]) if (logo_img and logo_img.image and logo_img.image.size[1] > 0) else (1024.0 / 443.0)
    logo_w = mm(20.5)
    logo_h = logo_w / logo_aspect
    if logo_h > mm(6.8):
        logo_h = mm(6.8)
        logo_w = logo_h * logo_aspect
    lx, ly, lz = sh_x - mm(20.8), sh_y + mm(5.2), sh_top + mm(0.08)
    uv_layer = bm.loops.layers.uv.verify()
    v0 = bm.verts.new((lx - logo_w * 0.5, ly - logo_h * 0.5, lz))
    v1 = bm.verts.new((lx + logo_w * 0.5, ly - logo_h * 0.5, lz))
    v2 = bm.verts.new((lx + logo_w * 0.5, ly + logo_h * 0.5, lz))
    v3 = bm.verts.new((lx - logo_w * 0.5, ly + logo_h * 0.5, lz))
    f_logo = bm.faces.new((v0, v1, v2, v3))
    f_logo.material_index = 11
    for loop, uv in zip(f_logo.loops, ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))):
        loop[uv_layer].uv = uv
    for cx in (-sh_w * 0.5 + mm(4.2), sh_w * 0.5 - mm(4.2)):
        for cy in (-sh_l * 0.5 + mm(4.2), sh_l * 0.5 - mm(4.2)):
            parts._add_cyl_to_bm(bm, mm(2.8), mm(0.18), 16, (sh_x + cx, sh_y + cy, sh_top + mm(0.08)), mat_idx=7)
            parts.add_m3_screw_to_bm(bm, (sh_x + cx, sh_y + cy, sh_top + mm(0.15)), mat_idx=6, slot_mat_idx=5, radius=mm(2.2))

    # 2) Shared Hyper-Detailed Horizontal Arduino Nano V3 (Mini-USB facing +X, 2x3 Gold ICSP at -X)
    nano_x, nano_y = sh_x + mm(1.0), sh_y - mm(8.0)
    parts.add_arduino_nano_v3_to_bm(
        bm,
        center_xyz=(nano_x, nano_y, sh_top),
        rot_z=math.pi * 0.5,
        socket_h=mm(6.5),
        mat_pcb=1,
        mat_dark=5,
        mat_ic=5,
        mat_silver=6,
        mat_gold=7,
        mat_white=8,
        mat_led_g=9,
        mat_led_r=10,
    )

    # 3) 4x Blue 2-Pin KF301 Screw Terminals (2 rear, 1 left, 1 right — matching Top View Photo #2!)
    parts.add_kf301_terminal_to_bm(bm, (sh_x + mm(22.5), sh_y - mm(22.5), sh_top), pins=2, axis="X", face_dir=-1, mat_body=4, mat_metal=6, mat_dark=5)
    parts.add_kf301_terminal_to_bm(bm, (sh_x + mm(3.5),  sh_y - mm(22.5), sh_top), pins=2, axis="X", face_dir=-1, mat_body=4, mat_metal=6, mat_dark=5)
    parts.add_kf301_terminal_to_bm(bm, (sh_x + mm(31.2), sh_y - mm(7.5),  sh_top), pins=2, axis="Y", face_dir=1,  mat_body=4, mat_metal=6, mat_dark=5)
    parts.add_kf301_terminal_to_bm(bm, (sh_x - mm(31.2), sh_y - mm(7.5),  sh_top), pins=2, axis="Y", face_dir=-1, mat_body=4, mat_metal=6, mat_dark=5)

    # 4) Clean Rear-Edge Layout: 2x Mini SPDT Slide Switches aligned along rear edge + upright 2-pin male header + 6-pin female header
    # Switch between center KF301 (+3.5) and -X 6-pin female header (-20.0)
    prev_f = set(bm.faces)
    parts._add_box_to_bm(bm, (mm(7.8), mm(4.0), mm(3.4)), (sh_x - mm(6.8), sh_y - mm(22.6), sh_top + mm(1.7)), mat_idx=6, bevel=mm(0.15))
    for f in (set(bm.faces) - prev_f):
        f.material_index = 6
    parts._add_box_to_bm(bm, (mm(2.2), mm(2.4), mm(2.2)), (sh_x - mm(5.6), sh_y - mm(22.6), sh_top + mm(4.2)), mat_idx=5)
    # Switch between +X KF301 (+22.5) and center KF301 (+3.5), cleanly along rear edge clear of BOTH Arduino Nano and 2-pin header!
    prev_f = set(bm.faces)
    parts._add_box_to_bm(bm, (mm(7.6), mm(3.2), mm(3.4)), (sh_x + mm(13.0), sh_y - mm(19.8), sh_top + mm(1.7)), mat_idx=6, bevel=mm(0.15))
    for f in (set(bm.faces) - prev_f):
        f.material_index = 6
    parts._add_box_to_bm(bm, (mm(2.2), mm(2.0), mm(2.2)), (sh_x + mm(14.2), sh_y - mm(19.8), sh_top + mm(4.2)), mat_idx=5)
    # Upright 2-pin black/silver male jumper header cleanly behind the switch with zero overlap
    mh_x, mh_y = sh_x + mm(13.0), sh_y - mm(25.1)
    prev_f = set(bm.faces)
    parts._add_box_to_bm(bm, (mm(5.1), mm(1.8), mm(2.5)), (mh_x, mh_y, sh_top + mm(1.25)), mat_idx=5, bevel=mm(0.1))
    for f in (set(bm.faces) - prev_f):
        f.material_index = 5
    for dx_p in (-mm(1.27), mm(1.27)):
        parts._add_box_to_bm(bm, (mm(0.64), mm(0.64), mm(8.4)), (mh_x + dx_p, mh_y, sh_top + mm(4.2)), mat_idx=6)
    # 6-pin empty female header with 6 crisp recessed square socket cavities + inner gold contact dots on top!
    fh_x, fh_y = sh_x - mm(20.0), sh_y - mm(23.2)
    prev_f = set(bm.faces)
    parts._add_box_to_bm(bm, (mm(16.2), mm(3.2), mm(8.0)), (fh_x, fh_y, sh_top + mm(4.0)), mat_idx=5, bevel=mm(0.15))
    for f in (set(bm.faces) - prev_f):
        f.material_index = 5
    for pi in range(6):
        px = fh_x - mm(6.35) + pi * mm(2.54)
        parts._add_box_to_bm(bm, (mm(1.55), mm(1.55), mm(0.28)), (px, fh_y, sh_top + mm(8.02)), mat_idx=6)
        parts._add_box_to_bm(bm, (mm(1.15), mm(1.15), mm(0.36)), (px, fh_y, sh_top + mm(8.08)), mat_idx=5)
        parts._add_cyl_to_bm(bm, mm(0.32), mm(0.38), 8, (px, fh_y, sh_top + mm(8.12)), mat_idx=7)

    # Black cylindrical electrolytic capacitor (Ø6.3 mm x 10.5 mm) in open -X rear pocket ahead of 6-pin header (zero Nano/KF301 overlap!)
    cap_x, cap_y = sh_x - mm(25.2), sh_y - mm(17.5)
    parts._add_cyl_to_bm(bm, mm(3.15), mm(10.5), 24, (cap_x, cap_y, sh_top + mm(5.25)), mat_idx=5)
    parts._add_cyl_to_bm(bm, mm(2.85), mm(0.30), 20, (cap_x, cap_y, sh_top + mm(10.55)), mat_idx=6)
    parts._add_box_to_bm(bm, (mm(4.2), mm(0.28), mm(0.14)), (cap_x, cap_y, sh_top + mm(10.72)), mat_idx=5)
    parts._add_box_to_bm(bm, (mm(0.28), mm(4.2), mm(0.14)), (cap_x, cap_y, sh_top + mm(10.72)), mat_idx=5)

    # 5) Red TB6612FNG Dual Motor Driver Breakout seated on dual black female headers (center-front, X=+2, Y=+11)
    tb_x, tb_y = sh_x + mm(2.5), sh_y + mm(11.0)
    tb_sock_h = mm(8.0)
    for sy in (tb_y - mm(7.8), tb_y + mm(7.8)):
        parts._add_box_to_bm(bm, (mm(20.5), mm(2.6), tb_sock_h), (tb_x, sy, sh_top + tb_sock_h * 0.5), mat_idx=5)
    tb_z = sh_top + tb_sock_h + mm(0.8)
    tb_top = tb_z + mm(0.8)
    parts._add_box_to_bm(bm, (mm(21.0), mm(20.5), mm(1.6)), (tb_x, tb_y, tb_z), mat_idx=2, bevel=mm(0.2))
    # 2x8 silver solder domes along top & bottom edges of TB6612FNG + central black SSOP-24 IC + 2 SMD decoupling caps
    for i in range(8):
        px = tb_x - mm(8.89) + i * mm(2.54)
        for sy in (tb_y - mm(7.8), tb_y + mm(7.8)):
            parts._add_cyl_to_bm(bm, mm(0.68), mm(0.8), 10, (px, sy, tb_top + mm(0.35)), mat_idx=6)
    parts._add_box_to_bm(bm, (mm(8.0), mm(4.8), mm(1.3)), (tb_x, tb_y, tb_top + mm(0.65)), mat_idx=5, bevel=mm(0.12))
    for cx_d in (-mm(6.2), mm(6.2)):
        parts._add_box_to_bm(bm, (mm(1.6), mm(3.0), mm(0.95)), (tb_x + cx_d, tb_y + mm(0.4), tb_top + mm(0.48)), mat_idx=7)
        for dy_d in (-mm(1.35), mm(1.35)):
            parts._add_box_to_bm(bm, (mm(1.68), mm(0.48), mm(1.0)), (tb_x + cx_d, tb_y + mm(0.4) + dy_d, tb_top + mm(0.50)), mat_idx=6)
    parts._add_box_to_bm(bm, (mm(8.5), mm(0.8), mm(0.08)), (tb_x, tb_y - mm(5.0), tb_top + mm(0.04)), mat_idx=8)

    # 6) Red 3-Position DIP Switch Block (X=+21, Y=+8) with 3 crisp white toggle sliders!
    dip_x, dip_y = sh_x + mm(21.5), sh_y + mm(8.0)
    parts._add_box_to_bm(bm, (mm(9.8), mm(10.5), mm(5.2)), (dip_x, dip_y, sh_top + mm(2.6)), mat_idx=3, bevel=mm(0.25))
    for dx in (-mm(2.54), 0.0, mm(2.54)):
        parts._add_box_to_bm(bm, (mm(1.5), mm(4.8), mm(0.8)), (dip_x + dx, dip_y, sh_top + mm(5.3)), mat_idx=5)
        parts._add_box_to_bm(bm, (mm(1.35), mm(2.1), mm(1.8)), (dip_x + dx, dip_y - mm(1.0), sh_top + mm(5.9)), mat_idx=8)

    # 7) Tactile START Pushbutton at front-right corner (X=+23.5, Y=+20)
    btn_x, btn_y = sh_x + mm(23.5), sh_y + mm(19.5)
    parts._add_box_to_bm(bm, (mm(6.0), mm(6.0), mm(3.4)), (btn_x, btn_y, sh_top + mm(1.7)), mat_idx=6, bevel=mm(0.18))
    parts._add_cyl_to_bm(bm, mm(1.7), mm(1.6), 14, (btn_x, btn_y, sh_top + mm(4.0)), mat_idx=5)

    # 8) Front-Left Sensor Header Bank: 3 compact 3-pin black Dupont plugs side-by-side (matching Photo #2!)
    hdr_x, hdr_y = sh_x - mm(17.5), sh_y + mm(13.5)
    for row_dy in (-mm(3.0), 0.0, mm(3.0)):
        parts._add_box_to_bm(bm, (mm(16.0), mm(2.5), mm(9.8)), (hdr_x, hdr_y + row_dy, sh_top + mm(4.9)), mat_idx=5, bevel=mm(0.15))

    # 9) Hyper-Detailed Blue GY-521 / MPU-6050 IMU Module on rear-right motor bay (exact Macro Photo #2 & #3!)
    imu_x, imu_y, imu_z = mm(13.5), mm(-41.5), mm(31.5)
    imu_top = imu_z + mm(0.8)
    parts._add_box_to_bm(bm, (mm(15.5), mm(20.5), mm(1.6)), (imu_x, imu_y, imu_z), mat_idx=1, bevel=mm(0.2))
    # 8 Plated silver through-hole solder rings (VCC, GND, SCL, SDA, XDA, XCL, AD0, INT) along inner (-X) edge + white silkscreen ticks
    for i in range(8):
        py = imu_y - mm(8.5) + i * mm(2.42)
        parts._add_cyl_to_bm(bm, mm(0.95), mm(0.22), 12, (imu_x - mm(6.2), py, imu_top + mm(0.10)), mat_idx=6)
        parts._add_cyl_to_bm(bm, mm(0.50), mm(0.28), 10, (imu_x - mm(6.2), py, imu_top + mm(0.12)), mat_idx=5)
        parts._add_box_to_bm(bm, (mm(2.2), mm(0.55), mm(0.08)), (imu_x - mm(3.8), py, imu_top + mm(0.04)), mat_idx=8)
    # Central QFN-24 MPU-6050 black IC (4.0 x 4.0 x 0.9 mm) + 4x6 silver perimeter solder pads + Pin-1 dot
    parts._add_box_to_bm(bm, (mm(4.0), mm(4.0), mm(0.9)), (imu_x + mm(0.4), imu_y + mm(0.2), imu_top + mm(0.45)), mat_idx=5, bevel=mm(0.08))
    parts._add_cyl_to_bm(bm, mm(0.28), mm(0.08), 8, (imu_x + mm(1.8), imu_y + mm(1.6), imu_top + mm(0.92)), mat_idx=6)
    for k in range(6):
        off = -mm(1.5) + k * mm(0.6)
        for sx_p in (-mm(2.15), mm(2.15)):
            parts._add_box_to_bm(bm, (mm(0.55), mm(0.28), mm(0.32)), (imu_x + mm(0.4) + sx_p, imu_y + mm(0.2) + off, imu_top + mm(0.16)), mat_idx=6)
        for sy_p in (-mm(2.15), mm(2.15)):
            parts._add_box_to_bm(bm, (mm(0.28), mm(0.55), mm(0.32)), (imu_x + mm(0.4) + off, imu_y + mm(0.2) + sy_p, imu_top + mm(0.16)), mat_idx=6)
    # SOT-23-5 3.3V Regulator IC at front (+Y) edge + 2 tiny SOT-23 black ICs above & below MPU-6050
    parts._add_box_to_bm(bm, (mm(1.8), mm(2.8), mm(1.0)), (imu_x + mm(0.2), imu_y + mm(7.2), imu_top + mm(0.5)), mat_idx=5)
    for ly in (-mm(0.9), 0.0, mm(0.9)):
        parts._add_box_to_bm(bm, (mm(0.7), mm(0.38), mm(0.35)), (imu_x - mm(1.0), imu_y + mm(7.2) + ly, imu_top + mm(0.18)), mat_idx=6)
    for ly in (-mm(0.8), mm(0.8)):
        parts._add_box_to_bm(bm, (mm(0.7), mm(0.38), mm(0.35)), (imu_x + mm(1.4), imu_y + mm(7.2) + ly, imu_top + mm(0.18)), mat_idx=6)
    for ic_y in (imu_y - mm(4.8), imu_y + mm(4.4)):
        parts._add_box_to_bm(bm, (mm(1.4), mm(2.2), mm(0.85)), (imu_x + mm(0.6), ic_y, imu_top + mm(0.42)), mat_idx=5)
        parts._add_box_to_bm(bm, (mm(2.2), mm(0.45), mm(0.32)), (imu_x + mm(0.6), ic_y, imu_top + mm(0.16)), mat_idx=6)
    # Larger 1206 tan/gold ceramic capacitor beside MPU-6050 + 5 tiny 0603 tan caps & 4 tiny 0603 black resistors!
    parts._add_box_to_bm(bm, (mm(1.6), mm(3.2), mm(1.1)), (imu_x + mm(4.6), imu_y + mm(0.2), imu_top + mm(0.55)), mat_idx=7)
    for dy_c in (-mm(1.45), mm(1.45)):
        parts._add_box_to_bm(bm, (mm(1.68), mm(0.55), mm(1.14)), (imu_x + mm(4.6), imu_y + mm(0.2) + dy_c, imu_top + mm(0.57)), mat_idx=6)
    for cx_s, cy_s, mi_s in (
        (imu_x + mm(4.8), imu_y - mm(5.6), 7), (imu_x + mm(3.2), imu_y - mm(5.6), 7),
        (imu_x + mm(1.8), imu_y - mm(7.8), 7), (imu_x - mm(0.8), imu_y - mm(8.4), 7),
        (imu_x + mm(2.6), imu_y + mm(3.8), 7),
        (imu_x - mm(1.8), imu_y - mm(4.6), 5), (imu_x + mm(2.6), imu_y - mm(4.0), 5),
        (imu_x - mm(1.4), imu_y + mm(3.8), 5), (imu_x + mm(2.6), imu_y + mm(7.4), 5),
    ):
        parts._add_box_to_bm(bm, (mm(0.95), mm(1.55), mm(0.55)), (cx_s, cy_s, imu_top + mm(0.28)), mat_idx=mi_s)
        for dy_e in (-mm(0.68), mm(0.68)):
            parts._add_box_to_bm(bm, (mm(1.0), mm(0.35), mm(0.58)), (cx_s, cy_s + dy_e, imu_top + mm(0.29)), mat_idx=6)
    # White 4-pin JST-PH connector positioned along outer (+X) edge of blue MPU-6050 IMU so it is clearly visible
    # in BOTH top-rear view (matching media_1797755424308_9c1c0a39.jpg!) AND rear close-up! Pure white bevels.
    piv_jst = Matrix.Translation((imu_x + mm(6.8), imu_y - mm(3.0), imu_z - mm(2.2))) @ Matrix.Rotation(math.radians(-8.0), 4, "Z")
    def _jbox(sz, pos, mi, bev=0.0):
        prev_jf = set(bm.faces)
        m = piv_jst @ Matrix.Translation(pos) @ Matrix.Diagonal((sz[0], sz[1], sz[2], 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        faces = list({f for v in ret["verts"] for f in v.link_faces})
        if bev > 0.0:
            edges = list({e for f in faces for e in f.edges})
            bmesh.ops.bevel(bm, geom=edges, offset=bev, offset_type="OFFSET", segments=1, profile=0.5, affect="EDGES", clamp_overlap=True)
        for f in (set(bm.faces) - prev_jf):
            f.material_index = mi
    # Main crisp white JST-PH housing body + stepped side wings + molded locking tab ribs
    _jbox((mm(9.6), mm(5.8), mm(4.2)), (0.0, 0.0, 0.0), 8, bev=mm(0.18))
    _jbox((mm(10.8), mm(2.2), mm(2.2)), (0.0, -mm(1.2), mm(0.9)), 8, bev=mm(0.12))
    _jbox((mm(1.8), mm(4.8), mm(4.6)), (mm(4.6), -mm(0.2), -mm(0.1)), 8, bev=mm(0.1))
    _jbox((mm(1.8), mm(4.8), mm(4.4)), (-mm(4.6), -mm(0.2), 0.0), 8, bev=mm(0.1))
    # Subtle rear molded vertical pin rib grooves + bottom pin-entry slots
    for jp in range(4):
        px = -mm(2.7) + jp * mm(1.8)
        _jbox((mm(0.55), mm(0.6), mm(1.8)), (px, -mm(2.85), -mm(0.8)), 5)
        _jbox((mm(0.45), mm(0.6), mm(1.0)), (px, -mm(2.75), -mm(0.8)), 6)
    parts._add_cyl_to_bm(bm, mm(3.2), mm(0.45), 18, (imu_x + mm(4.4), imu_y + mm(6.4), imu_top + mm(0.22)), mat_idx=6)
    parts.add_m3_screw_to_bm(bm, (imu_x + mm(4.4), imu_y + mm(6.4), imu_top + mm(0.45)), mat_idx=6, slot_mat_idx=5, radius=mm(2.4))

    # 10) White nylon zip-tie collar tightly wrapping the 9-wire front bundle at (-6, 31.5, 28) + 2 white side zip-ties!
    m_zt = Matrix.Translation((-mm(6.0), mm(31.5), mm(28.0))) @ Matrix.Rotation(math.radians(-30.0), 4, "Z")
    # Hollow zip-tie loop (4 slim walls around the bundle so wires pass cleanly through the middle!)
    for z_off in (-mm(3.4), mm(3.4)):
        ret_z = bmesh.ops.create_cube(bm, size=1.0, matrix=m_zt @ Matrix.Translation((0.0, 0.0, z_off)) @ Matrix.Diagonal((mm(9.2), mm(2.2), mm(0.9), 1.0)))
        for f in {f for v in ret_z["verts"] for f in v.link_faces}:
            f.material_index = 8
    for x_off in (-mm(4.3), mm(4.3)):
        ret_z = bmesh.ops.create_cube(bm, size=1.0, matrix=m_zt @ Matrix.Translation((x_off, 0.0, 0.0)) @ Matrix.Diagonal((mm(0.9), mm(2.2), mm(7.4), 1.0)))
        for f in {f for v in ret_z["verts"] for f in v.link_faces}:
            f.material_index = 8
    # Small zip-tie locking head
    ret_zh = bmesh.ops.create_cube(bm, size=1.0, matrix=m_zt @ Matrix.Translation((-mm(4.6), 0.0, mm(3.4))) @ Matrix.Diagonal((mm(2.2), mm(2.8), mm(2.2), 1.0)))
    for f in {f for v in ret_zh["verts"] for f in v.link_faces}:
        f.material_index = 8
    # 2 side white zip-ties right underneath the left & right KF301 terminals (exact HD Side View!)
    for side in (-1, 1):
        parts._add_box_to_bm(bm, (mm(3.4), mm(3.2), mm(4.2)), (side * mm(37.2), sh_y - mm(7.5), mm(30.5)), mat_idx=8, bevel=mm(0.25))

    mat_list = [
        mats["pcb_shield"], mats["pcb_nano"], mats["pcb_tb6612"], mats["dip_red"], mats["terminal_blue"],
        mats["ic_dark"], mats["metal_steel"], mats["metal_gold"], mats["jst_white"], mats["led_green"], mats["led_red"],
        mats["erovoutika_logo"],
    ]
    elec_obj = parts._finalize_bm_object(bm, name, mat_list, collection, smooth=False)

    # =========================================================================
    # EXACT PHOTO CABLING (Dramatic high-arching front bundle + downward side KF301 loops!)
    # =========================================================================
    plug_z = sh_top + mm(9.2)
    wire_defs = [
        # Front-Center Sharp IR -> zip-tie (-6, 31.5, 28) -> HIGH ARCH over front edge (Z=55..58) -> TOP of Dupont plug
        ("Maze_IR_C_Red", mats["wire_red"], [
            (-mm(2.0), mm(52.0), mm(21.5)), (-mm(5.0), mm(39.0), mm(24.5)), (-mm(7.0), mm(31.5), mm(28.5)),
            (-mm(11.0), mm(27.0), mm(55.5)), (hdr_x + mm(4.5), hdr_y + mm(3.0), mm(57.5)), (hdr_x + mm(4.5), hdr_y + mm(3.0), plug_z),
        ]),
        ("Maze_IR_C_Yel", mats["wire_yellow"], [
            (0.0, mm(52.0), mm(21.5)), (-mm(3.5), mm(39.0), mm(25.5)), (-mm(5.5), mm(31.5), mm(29.5)),
            (-mm(12.5), mm(27.0), mm(57.0)), (hdr_x + mm(2.0), hdr_y + mm(3.0), mm(58.5)), (hdr_x + mm(2.0), hdr_y + mm(3.0), plug_z),
        ]),
        ("Maze_IR_C_Blk", mats["wire_black"], [
            (mm(2.0), mm(52.0), mm(21.5)), (-mm(2.0), mm(39.0), mm(23.5)), (-mm(4.0), mm(31.5), mm(27.0)),
            (-mm(14.0), mm(27.0), mm(54.0)), (hdr_x - mm(0.5), hdr_y + mm(3.0), mm(56.0)), (hdr_x - mm(0.5), hdr_y + mm(3.0), plug_z),
        ]),

        # Front-Left angled Sharp IR -> starts solidly INSIDE white JST plug -> sweeps inward -> zip-tie -> HIGH ARCH -> TOP of middle Dupont plug
        ("Maze_IR_L_Yel", mats["wire_yellow"], [
            (-mm(35.0), mm(38.6), mm(23.0)), (-mm(21.0), mm(31.5), mm(25.5)), (-mm(8.2), mm(31.5), mm(29.2)),
            (-mm(17.5), mm(27.5), mm(56.5)), (hdr_x - mm(2.0), hdr_y, mm(58.0)), (hdr_x - mm(2.0), hdr_y, plug_z),
        ]),
        ("Maze_IR_L_Org", mats["wire_orange"], [
            (-mm(33.8), mm(37.4), mm(23.0)), (-mm(20.0), mm(30.5), mm(24.5)), (-mm(7.2), mm(31.5), mm(27.8)),
            (-mm(19.0), mm(27.5), mm(55.0)), (hdr_x - mm(4.5), hdr_y, mm(56.8)), (hdr_x - mm(4.5), hdr_y, plug_z),
        ]),
        ("Maze_IR_L_Brn", mats["wire_brown"], [
            (-mm(32.6), mm(36.2), mm(23.0)), (-mm(19.0), mm(29.5), mm(23.5)), (-mm(6.2), mm(31.5), mm(26.5)),
            (-mm(20.5), mm(27.5), mm(53.5)), (hdr_x - mm(6.8), hdr_y, mm(55.5)), (hdr_x - mm(6.8), hdr_y, plug_z),
        ]),

        # Front-Right angled Sharp IR -> sweeps across nose -> zip-tie -> HIGH ARCH -> TOP of rear Dupont plug
        ("Maze_IR_R_Red", mats["wire_red"], [
            (mm(33.9), mm(38.0), mm(21.5)), (mm(15.0), mm(32.0), mm(24.5)), (-mm(3.5), mm(31.5), mm(28.8)),
            (-mm(10.0), mm(27.5), mm(58.0)), (hdr_x + mm(6.5), hdr_y - mm(3.0), mm(59.8)), (hdr_x + mm(6.5), hdr_y - mm(3.0), plug_z),
        ]),
        ("Maze_IR_R_Yel", mats["wire_yellow"], [
            (mm(32.9), mm(37.0), mm(21.5)), (mm(14.0), mm(31.0), mm(25.5)), (-mm(4.5), mm(31.5), mm(30.0)),
            (-mm(11.5), mm(27.5), mm(59.2)), (hdr_x + mm(4.0), hdr_y - mm(3.0), mm(60.5)), (hdr_x + mm(4.0), hdr_y - mm(3.0), plug_z),
        ]),
        ("Maze_IR_R_Blk", mats["wire_black"], [
            (mm(31.9), mm(36.0), mm(21.5)), (mm(13.0), mm(30.0), mm(23.5)), (-mm(5.0), mm(31.5), mm(26.8)),
            (-mm(13.0), mm(27.5), mm(56.0)), (hdr_x + mm(1.5), hdr_y - mm(3.0), mm(57.8)), (hdr_x + mm(1.5), hdr_y - mm(3.0), plug_z),
        ]),

        # Left & Right Side Sharp IR Sensor Wires (exit tucked side JST -> through side white zip-tie at Z=30.5 -> sweep forward under PCB!)
        ("Maze_SideL_Red", mats["wire_red"], [
            (-mm(41.0), mm(-2.0), mm(26.8)), (-mm(37.5), sh_y - mm(7.5), mm(30.5)), (-mm(33.0), mm(18.0), mm(26.0)), (-mm(8.0), mm(31.5), mm(28.0)),
        ]),
        ("Maze_SideL_Yel", mats["wire_yellow"], [
            (-mm(41.0), mm(-0.5), mm(26.8)), (-mm(37.5), sh_y - mm(6.5), mm(31.2)), (-mm(33.0), mm(19.5), mm(27.0)), (-mm(7.0), mm(31.5), mm(29.0)),
        ]),
        ("Maze_SideL_Blk", mats["wire_black"], [
            (-mm(41.0), mm(-3.5), mm(26.8)), (-mm(37.5), sh_y - mm(8.5), mm(29.8)), (-mm(33.0), mm(16.5), mm(25.0)), (-mm(6.0), mm(31.5), mm(27.0)),
        ]),
        ("Maze_SideR_Red", mats["wire_red"], [
            (mm(41.0), mm(-2.0), mm(26.8)), (mm(37.5), sh_y - mm(7.5), mm(30.5)), (mm(33.0), mm(18.0), mm(26.0)), (-mm(4.0), mm(31.5), mm(28.0)),
        ]),
        ("Maze_SideR_Yel", mats["wire_yellow"], [
            (mm(41.0), mm(-0.5), mm(26.8)), (mm(37.5), sh_y - mm(6.5), mm(31.2)), (mm(33.0), mm(19.5), mm(27.0)), (-mm(5.0), mm(31.5), mm(29.0)),
        ]),
        ("Maze_SideR_Blk", mats["wire_black"], [
            (mm(41.0), mm(-3.5), mm(26.8)), (mm(37.5), sh_y - mm(8.5), mm(29.8)), (mm(33.0), mm(16.5), mm(25.0)), (-mm(6.0), mm(31.5), mm(27.0)),
        ]),

        # =====================================================================
        # COMPLETE REAR WIRING HARNESS (matching media_1797753777822_3c5ebe84.jpg!)
        # Every wire terminates cleanly inside its collar/connector/end-bell (NO open cut ends!).
        # =====================================================================
        # 1) Battery power leads (Pink/Red, Brown, Black) exiting deep from bottom-left of black tape collar,
        #    forming a graceful separated hanging U-loop down to Z ≈ 13.2 mm and sweeping upward-right INTO IMU's outer-+X white JST plug!
        ("Maze_Bat_Pink", mats["wire_pink"], [
            (-mm(6.8), mm(-47.4), mm(20.6)), (-mm(7.0), mm(-50.8), mm(18.0)),
            (-mm(5.4), mm(-52.8), mm(15.0)), (-mm(0.2), mm(-53.2), mm(13.2)),
            (mm(7.5), mm(-51.4), mm(16.0)), (mm(14.5), mm(-48.4), mm(22.2)), (mm(18.4), mm(-45.8), mm(28.0)),
        ]),
        ("Maze_Bat_Brn", mats["wire_brown"], [
            (-mm(5.4), mm(-47.6), mm(20.4)), (-mm(5.6), mm(-50.4), mm(17.8)),
            (-mm(3.6), mm(-52.0), mm(15.4)), (mm(1.2), mm(-51.8), mm(14.1)),
            (mm(8.0), mm(-49.8), mm(17.5)), (mm(14.2), mm(-47.4), mm(23.2)), (mm(17.2), mm(-45.6), mm(28.2)),
        ]),
        ("Maze_Bat_Blk", mats["wire_black"], [
            (-mm(3.9), mm(-47.8), mm(20.0)), (-mm(3.9), mm(-50.0), mm(17.4)),
            (-mm(1.8), mm(-51.0), mm(15.6)), (mm(2.8), mm(-50.8), mm(14.8)),
            (mm(9.4), mm(-49.0), mm(18.5)), (mm(15.8), mm(-46.8), mm(23.6)), (mm(19.6), mm(-45.6), mm(28.0)),
        ]),

        # 2) Left-side motor/power leads (Pink/Red + Black) — exit wide outside blue PCB, turn INWARD before Y=-31.2
        #    so |X| <= 27.2 mm before crossing the left black motor clamp (Y=-32.2..-49.8, X=-43.5..-29.0)!
        ("Maze_Mtr_L_Pink", mats["wire_pink"], [
            (sh_x - mm(34.5), sh_y - mm(5.0), sh_top + mm(3.8)), (-mm(41.2), mm(-10.5), mm(34.6)),
            (-mm(40.8), mm(-23.5), mm(32.8)), (-mm(35.5), mm(-29.2), mm(31.8)),
            (-mm(27.0), mm(-29.8), mm(30.2)), (-mm(26.2), mm(-33.2), mm(28.6)),
            (-mm(21.0), mm(-39.5), mm(25.8)), (-mm(14.5), mm(-43.5), mm(22.8)), (-mm(10.0), mm(-44.8), mm(19.6)),
        ]),
        ("Maze_Mtr_L_Blk", mats["wire_black"], [
            (sh_x - mm(34.5), sh_y - mm(10.0), sh_top + mm(3.8)), (-mm(42.0), mm(-14.5), mm(33.4)),
            (-mm(41.4), mm(-24.5), mm(32.0)), (-mm(36.2), mm(-28.8), mm(31.2)),
            (-mm(26.6), mm(-29.4), mm(29.4)), (-mm(25.6), mm(-33.5), mm(27.2)),
            (-mm(20.2), mm(-40.5), mm(24.4)), (-mm(14.2), mm(-44.2), mm(21.2)), (-mm(10.5), mm(-45.6), mm(18.2)),
        ]),
        # Short inner left motor stub connecting cleanly from left motor inner end-bell brass terminal INTO bottom-left behind battery collar
        ("Maze_Mtr_L_Stub", mats["wire_red"], [
            (-mm(17.0), mm(-41.5), mm(15.2)), (-mm(13.6), mm(-45.2), mm(13.6)),
            (-mm(9.0), mm(-46.8), mm(15.4)), (-mm(6.5), mm(-45.5), mm(18.0)),
        ]),

        # 3) Right-rear (+X) KF301 leads (Brown + Black) staying cleanly in X ∈ [22.6, 26.0] channel between
        #    IMU PCB/screw (X <= 21.25) and right black motor clamp (X >= 29.0)! ZERO contact with either!
        ("Maze_RearKF_Brn", mats["wire_brown"], [
            (sh_x + mm(19.96), sh_y - mm(25.0), sh_top + mm(3.6)), (sh_x + mm(22.6), mm(-30.0), mm(34.4)),
            (sh_x + mm(23.6), mm(-32.4), mm(29.2)), (sh_x + mm(23.2), mm(-33.4), mm(20.5)),
            (sh_x + mm(22.2), mm(-33.8), mm(14.5)),
        ]),
        ("Maze_RearKF_Blk", mats["wire_black"], [
            (sh_x + mm(25.04), sh_y - mm(25.0), sh_top + mm(3.6)), (sh_x + mm(25.6), mm(-30.0), mm(34.0)),
            (sh_x + mm(25.4), mm(-32.8), mm(28.4)), (sh_x + mm(24.8), mm(-33.8), mm(20.0)),
            (sh_x + mm(23.4), mm(-33.8), mm(14.2)),
        ]),

        # 4) Right-side motor leads (Pink/Red + Black) — exit wide outside blue PCB, turn INWARD before Y=-31.2
        #    so X <= +27.2 mm before crossing the right black motor clamp (Y=-32.2..-49.8, X=+29.0..+43.5)!
        ("Maze_Mtr_R_Pink", mats["wire_pink"], [
            (sh_x + mm(34.5), sh_y - mm(5.0), sh_top + mm(3.8)), (mm(41.2), mm(-10.5), mm(34.6)),
            (mm(40.8), mm(-23.5), mm(32.8)), (mm(35.5), mm(-29.2), mm(31.8)),
            (mm(27.0), mm(-29.8), mm(30.2)), (mm(26.2), mm(-33.2), mm(28.6)),
            (mm(23.5), mm(-39.5), mm(28.0)), (mm(20.6), mm(-44.6), mm(28.6)),
        ]),
        ("Maze_Mtr_R_Blk", mats["wire_black"], [
            (sh_x + mm(34.5), sh_y - mm(10.0), sh_top + mm(3.8)), (mm(42.0), mm(-14.5), mm(33.4)),
            (mm(41.4), mm(-24.5), mm(32.0)), (mm(36.2), mm(-28.8), mm(31.2)),
            (mm(26.6), mm(-29.4), mm(29.4)), (mm(25.6), mm(-33.5), mm(27.2)),
            (mm(23.2), mm(-40.2), mm(26.8)), (mm(21.2), mm(-45.0), mm(28.0)),
        ]),

        # 5) Left-side yellow & red sensor wire loop peeking cleanly under left rear of blue PCB (strictly Y >= -30.5 mm!)
        ("Maze_RearLoop_L_Yel", mats["wire_yellow"], [
            (-mm(29.5), mm(-18.5), mm(33.2)), (-mm(37.5), mm(-24.8), mm(27.2)),
            (-mm(34.5), mm(-29.5), mm(24.6)), (-mm(27.5), mm(-26.0), mm(33.2)),
        ]),
        ("Maze_RearLoop_L_Red", mats["wire_red"], [
            (-mm(28.5), mm(-20.0), mm(33.2)), (-mm(36.2), mm(-25.8), mm(26.0)),
            (-mm(33.2), mm(-29.0), mm(23.6)), (-mm(26.2), mm(-25.0), mm(33.2)),
        ]),
    ]

    wire_objs = [
        parts.build_wire_mesh(prefix + w_name[5:] if w_name.startswith("Maze_") else w_name, w_pts, w_mat, collection, radius=mm(0.82), resolution=10)
        for (w_name, w_mat, w_pts) in wire_defs
    ]

    # Mandatory programmatic 3D wire collision gate (0 colliding vertices allowed!)
    obstacles = [
        ("Left_Motor_Clamp",  (mm(-43.5), mm(-29.0)), (mm(-49.8), mm(-32.2)), (mm(12.0), mm(30.0))),
        ("Right_Motor_Clamp", (mm(29.0),  mm(43.5)),  (mm(-49.8), mm(-32.2)), (mm(12.0), mm(30.0))),
        ("IMU_PCB_And_Screw", (mm(5.75),  mm(21.25)), (mm(-51.75), mm(-31.25)), (mm(30.7), mm(34.5))),
    ]
    checked_tags = ("Mtr_", "RearKF_", "RearLoop_", "Bat_")
    collisions = []
    for wo in wire_objs:
        if not any(tag in wo.name for tag in checked_tags):
            continue
        mw = wo.matrix_world
        for v in wo.data.vertices:
            p = mw @ v.co
            for ob_name, (x0, x1), (y0, y1), (z0, z1) in obstacles:
                if x0 <= p.x <= x1 and y0 <= p.y <= y1 and z0 <= p.z <= z1:
                    collisions.append((wo.name, ob_name, (round(p.x * 1000, 2), round(p.y * 1000, 2), round(p.z * 1000, 2))))
                    break
    if collisions:
        sample = collisions[0]
        raise AssertionError(
            f"WIRE_COLLISION_CHECK FAIL ({len(collisions)} colliding verts): "
            f"wire={sample[0]} obstacle={sample[1]} pos_mm={sample[2]}"
        )
    print(f"WIRE_COLLISION_CHECK: PASS (0 colliding verts) [{prefix}]")

    bpy.context.view_layer.update()
    with bpy.context.temp_override(
        active_object=elec_obj,
        selected_objects=[elec_obj] + wire_objs,
        selected_editable_objects=[elec_obj] + wire_objs,
    ):
        res = bpy.ops.object.join()
        assert res == {"FINISHED"}, f"MazeBot wire join failed: {res}"

    return elec_obj


def build_mazebot_into(collection: bpy.types.Collection, mats: dict, variant: str = "v1", prefix: str = "Maze_") -> list[bpy.types.Object]:
    chassis = build_mazebot_chassis(collection, mats, variant=variant, name=f"{prefix}Chassis")
    motors = build_mazebot_rear_motors(collection, mats, name=f"{prefix}Rear_Motors")
    sensors = build_mazebot_sharp_sensors(collection, mats, name=f"{prefix}Sharp_Sensors")
    electronics = build_mazebot_electronics_and_wires(collection, mats, name=f"{prefix}Electronics", prefix=prefix)

    if variant == "v2":
        wheel_l = build_mazebot_v2_wheel(f"{prefix}Wheel_L", collection, mats, side=-1)
        wheel_l.location = (mm(-57.5), mm(-41.0), mm(17.2))
        wheel_r = build_mazebot_v2_wheel(f"{prefix}Wheel_R", collection, mats, side=1)
        wheel_r.location = (mm(57.5), mm(-41.0), mm(17.2))
    else:
        wheel_l = build_mazebot_wheel(f"{prefix}Wheel_L", collection, mats, side=-1)
        wheel_l.location = (mm(-57.5), mm(-41.0), mm(17.0))
        wheel_r = build_mazebot_wheel(f"{prefix}Wheel_R", collection, mats, side=1)
        wheel_r.location = (mm(57.5), mm(-41.0), mm(17.0))

    return [chassis, motors, sensors, electronics, wheel_l, wheel_r]


def setup_fast_studio_and_render(scene: bpy.types.Scene):
    """Fast EEVEE verification renders (~2 seconds each!) for Top, Front 3/4, and Rear Motor views."""
    studio_col = bpy.data.collections.new("Studio")
    scene.collection.children.link(studio_col)

    world = bpy.data.worlds.new("Studio_World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.94, 0.95, 0.97, 1.0)
        bg.inputs["Strength"].default_value = 0.9

    bm_f = bmesh.new()
    bmesh.ops.create_grid(bm_f, x_segments=1, y_segments=1, size=2.0)
    m_f = bpy.data.meshes.new("Studio_Floor_Mesh")
    bm_f.to_mesh(m_f)
    bm_f.free()
    floor_obj = bpy.data.objects.new("Studio_Floor", m_f)
    floor_obj.data.materials.append(parts.get_or_create_material("MAT_Studio_Floor", "#F4F6FA", metallic=0.0, roughness=0.85))
    studio_col.objects.link(floor_obj)

    for lname, loc, rot, energy, sz in (
        ("Key_Light", (0.28, 0.35, 0.52), (math.radians(42), 0.0, math.radians(145)), 38.0, 0.45),
        ("Fill_Light", (-0.35, -0.25, 0.48), (math.radians(-35), 0.0, math.radians(-35)), 24.0, 0.55),
        ("Top_Softbox", (0.0, 0.0, 0.65), (0.0, 0.0, 0.0), 22.0, 0.65),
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
    os.makedirs(os.path.dirname(TOP_RENDER_OUT), exist_ok=True)

    # 1) Top-Down Orthographic
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 0.185
    cam_obj.location = (0.0, 0.004, 0.45)
    cam_obj.rotation_euler = (0.0, 0.0, 0.0)
    scene.render.filepath = TOP_RENDER_OUT
    bpy.ops.render.render(write_still=True)

    # 2) Straight-On Low Front View (matching user's Front View close-up!)
    cam_data.type = "PERSP"
    cam_data.lens = 58.0
    cam_obj.location = (0.0, 0.245, 0.068)
    cam_obj.rotation_euler = (Vector((0.0, 0.010, 0.026)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = FRONT_RENDER_OUT
    bpy.ops.render.render(write_still=True)

    # 3) Straight Left-Side View (matching user's Side View close-up!)
    cam_data.lens = 60.0
    cam_obj.location = (-0.255, 0.002, 0.052)
    cam_obj.rotation_euler = (Vector((0.0, 0.002, 0.026)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = SIDE_RENDER_OUT
    bpy.ops.render.render(write_still=True)

    # 4) Rear Motor & Wheel View (matching Photo #3!)
    cam_obj.location = (0.0, -0.225, 0.088)
    cam_obj.rotation_euler = (Vector((0.0, -0.025, 0.024)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = REAR_RENDER_OUT
    bpy.ops.render.render(write_still=True)


def main():
    clear_scene()
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    maze_col = bpy.data.collections.new("ERO_MazeBot_V1")
    scene.collection.children.link(maze_col)
    mats = get_mazebot_materials()

    maze_objs = build_mazebot_into(maze_col, mats)

    # Export Draco-compressed GLB for instant web loading!
    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in maze_objs:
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

    total_polys = sum(len(o.data.polygons) for o in maze_objs if o.type == "MESH")
    print("=== PHASE 3: ERO-MAZEBOT V1 BUILD SUMMARY ===")
    print(f"Objects ({len(maze_objs)}): {[o.name for o in maze_objs]}")
    print(f"Total Polygons: {total_polys}")
    print(f"GLB Output (Draco): {GLB_OUT} ({os.path.getsize(GLB_OUT) / 1024:.1f} KB)")
    print(f"Top Render:   {TOP_RENDER_OUT}")
    print(f"Front Render: {FRONT_RENDER_OUT}")
    print(f"Rear Render:  {REAR_RENDER_OUT}")

    # =========================================================================
    # Combine ALL 3 ROBOTS side-by-side in erovoutika-robots-lineup.blend!
    #   Phase 1: E-SoccerBot V1 at X = -220 mm
    #   Phase 2: E-MEGA SUMO V1 at X =    0 mm
    #   Phase 3: ERO-MAZEBOT V1 at X = +220 mm
    # =========================================================================
    for o in maze_objs:
        o.location.x += mm(220.0)

    for blend_path, col_name, shift_x in (
        (SOCCERBOT_BLEND, "E_SoccerBot_V1", mm(-220.0)),
        (SUMO_BLEND,      "E_Mega_Sumo_V1", mm(0.0)),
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
        cam.location = (0.0, 0.78, 0.42)
        cam.rotation_euler = (Vector((0.0, 0.0, 0.04)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    bpy.ops.wm.save_as_mainfile(filepath=LINEUP_BLEND_OUT)
    print(f"3-Robot Lineup Saved: {LINEUP_BLEND_OUT}")


if __name__ == "__main__":
    main()
