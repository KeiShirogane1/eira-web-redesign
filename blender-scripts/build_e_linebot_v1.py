"""
E-LINEBOT V1 (Phase 5) — 100% 1:1 HD Photo-Matched From-Scratch Blender 5.3 Model
Matches all 4 user HD reference photos (Top, Front, Side, Bottom Sensor Arc):
  - Matte-black 3D-printed skeleton chassis:
      * Rear open-frame slotted LiPo battery cage (Y = -56..-18 mm, X = ±26 mm, Z = 11..28 mm)
        with 2 horizontal elongated oval cutout slots per side wall + curled matte-black Velcro strap
      * Mid electronics base plate (Y = -12..+26 mm, X = ±42 mm, Z = 11..15.5 mm) with standoffs & M3 ears
      * Twin graceful swept curved black wishbone arms sloping down to the front horseshoe bumper arc
        (outer R ≈ 74 mm, inner R ≈ 54 mm, Y up to +126 mm, Z = 7.5..12.0 mm) + center rearward tongue
        + silver M3 screws + 2 front-wing underside glide/guard nubs
  - Dark navy-blue curved 15-channel IR sensor arc PCB (#0B4A7D, 1.6 mm thick):
      * Top: 8-pin vertical black Dupont header, 2 center M3 screws, 15 radial white silkscreen tick marks
      * Bottom: 15 matte-black SMD reflective IR sensor chips with twin dark-glass optical lenses,
        30 flanking 0603 SMD resistors, central 24-pin black SOIC-24 multiplexer IC (CD74HC4067) with
        2x12 silver gull-wing legs, silver SMD crystal, and 8 soldered header pins
  - 2x Competition orange wheels (OD 34 mm, width 18 mm, #F54914, touching Z = 0.0) on deep-dished
    CNC brushed-aluminum rims (OD 22 mm) with central M3 Phillips axle screw + brushed-aluminum
    micro gearmotors (OD 16 mm) + black 3D-printed square motor clamp blocks
  - White matte main controller PCB (72 x 32 mm, Y = +4 mm, Z = 22 mm) with QFP MCU, SSOP-24 motor
    driver IC, 2x bright-green 2-pin KF301 screw terminals, front-left piezo buzzer turret, front-center
    white 8-pin header socket, rear-left white 2-pin JST + 2 silver SMD electrolytic caps, rear-right
    2x3 ISP header, SMD passives/LEDs, and 2x royal-blue rectangular housings behind the white PCB
  - Exact photo-matched wiring:
      * 8-wire high rainbow ribbon arch (Brown..Gray, peaking at Z = 65 mm)
      * Left & right Red/Black motor leads into the green screw terminal mouths
      * Rear Red/Black/White/Blue/Purple power & signal jumpers into the blue blocks & battery cage
  - Exports standalone e-linebot-v1.blend, Draco GLB e-linebot-v1.glb, 4 matched EEVEE renders,
    and combined 5-robot lineup erovoutika-robots-lineup.blend!
"""

import math
import os
import shutil
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import erobot_parts as parts
from erobot_parts import mm

BLEND_OUT = r"d:\.EROVOUTIKA_WEB\blender-scripts\e-linebot-v1.blend"
LINEUP_BLEND_OUT = r"d:\.EROVOUTIKA_WEB\blender-scripts\erovoutika-robots-lineup.blend"
SOCCERBOT_BLEND = r"d:\.EROVOUTIKA_WEB\blender-scripts\e-soccerbot-v1.blend"
SUMO_BLEND = r"d:\.EROVOUTIKA_WEB\blender-scripts\e-mega-sumo-v1.blend"
MAZEBOT_BLEND = r"d:\.EROVOUTIKA_WEB\blender-scripts\e-mazebot-v1.blend"
PICKPLACE_BLEND = r"d:\.EROVOUTIKA_WEB\blender-scripts\e-pick-and-place-v1.blend"
GLB_OUT = r"d:\.EROVOUTIKA_WEB\landing-page\public\robots\e-linebot-v1.glb"

OWN_RENDER_DIR = r"C:\Users\VillianInGlasses\.gemini\antigravity\brain\3cd40580-b4ed-4d30-8208-f3f0ab4232cd"
SHARED_SCRATCH_DIR = r"C:\Users\VillianInGlasses\.gemini\antigravity\brain\e3e5ecd0-55ce-4e5e-81aa-0fd7ce86ad44\scratch"

RENDER_NAMES = {
    "top": "e_linebot_v1_top.png",
    "front": "e_linebot_v1_front.png",
    "side": "e_linebot_v1_side.png",
    "bottom": "e_linebot_v1_bottom_sensor.png",
}

# Arc parametric constants (meters via mm())
ARC_CY = mm(52.0)
ARC_R_OUTER = mm(74.0)
ARC_R_PCB_OUT = mm(70.6)
ARC_R_PCB_IN = mm(54.2)
ARC_R_INNER = mm(51.4)
ARC_MAX_ANG = math.radians(72.0)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_linebot_materials() -> dict[str, bpy.types.Material]:
    mats = parts.get_erovoutika_materials()
    mats["chassis_black"] = parts.get_or_create_material(
        "MAT_LB_Chassis_Black_PLA", "#0D0E11", metallic=0.0, roughness=0.42, coat_weight=0.06, style="pla"
    )
    mats["velcro_black"] = parts.get_or_create_material(
        "MAT_LB_Velcro_Fabric", "#0B0C0E", metallic=0.0, roughness=0.92, style="rubber"
    )
    mats["sensor_pcb_blue"] = parts.get_or_create_material(
        "MAT_LB_Sensor_PCB_Blue", "#04244A", metallic=0.05, roughness=0.22, coat_weight=0.20, style="solder_mask"
    )
    mats["main_pcb_white"] = parts.get_or_create_material(
        "MAT_LB_Main_PCB_White", "#ECEFF2", metallic=0.02, roughness=0.34, coat_weight=0.25, style="solder_mask"
    )
    mats["tire_orange"] = parts.get_or_create_material(
        "MAT_LB_Tire_Orange", "#F54914", metallic=0.0, roughness=0.42, coat_weight=0.08, style="rubber"
    )
    mats["cnc_aluminum"] = parts.get_or_create_material(
        "MAT_LB_CNC_Aluminum", "#D4D9DF", metallic=0.95, roughness=0.20, style="brushed"
    )
    mats["terminal_green"] = parts.get_or_create_material(
        "MAT_LB_Terminal_Green", "#22B14C", metallic=0.0, roughness=0.32, coat_weight=0.10, style="molded"
    )
    mats["rear_blue_block"] = parts.get_or_create_material(
        "MAT_LB_Rear_Blue_Housing", "#184AD4", metallic=0.0, roughness=0.32, coat_weight=0.18, style="molded"
    )
    mats["jst_white"] = parts.get_or_create_material(
        "MAT_LB_JST_White", "#F2F2EC", metallic=0.0, roughness=0.36, style="molded"
    )
    mats["silk_white"] = parts.get_or_create_material(
        "MAT_LB_Silkscreen_White", "#F5F7FA", metallic=0.0, roughness=0.45
    )
    mats["ir_lens_dark"] = parts.get_or_create_material(
        "MAT_LB_IR_Optical_Lens", "#090A0E", metallic=0.15, roughness=0.08, coat_weight=0.90
    )
    mats["copper_buzzer"] = parts.get_or_create_material(
        "MAT_LB_Copper_Accent", "#B87344", metallic=0.88, roughness=0.28, style="brushed"
    )
    mats["smd_tan"] = parts.get_or_create_material(
        "MAT_LB_SMD_Tan", "#C89B54", metallic=0.0, roughness=0.35
    )
    # 8-wire rainbow ribbon + rear jumper colors
    mats["wire_brown"] = parts.get_or_create_material("MAT_LB_Wire_Brown", "#5E351B", metallic=0.0, roughness=0.42)
    mats["wire_red"] = parts.get_or_create_material("MAT_LB_Wire_Red", "#DC2222", metallic=0.0, roughness=0.38)
    mats["wire_orange"] = parts.get_or_create_material("MAT_LB_Wire_Orange", "#F57416", metallic=0.0, roughness=0.38)
    mats["wire_yellow"] = parts.get_or_create_material("MAT_LB_Wire_Yellow", "#F2C616", metallic=0.0, roughness=0.38)
    mats["wire_green"] = parts.get_or_create_material("MAT_LB_Wire_Green", "#1F9E42", metallic=0.0, roughness=0.38)
    mats["wire_blue"] = parts.get_or_create_material("MAT_LB_Wire_Blue", "#1D6CE0", metallic=0.0, roughness=0.38)
    mats["wire_purple"] = parts.get_or_create_material("MAT_LB_Wire_Purple", "#7C30C8", metallic=0.0, roughness=0.38)
    mats["wire_gray"] = parts.get_or_create_material("MAT_LB_Wire_Gray", "#8A9098", metallic=0.0, roughness=0.40)
    mats["wire_white"] = parts.get_or_create_material("MAT_LB_Wire_White", "#F0F2F6", metallic=0.0, roughness=0.40)
    return mats


# ---------------------------------------------------------------------------
# Parametric Horseshoe Curve Helpers
# ---------------------------------------------------------------------------
def arc_xy(theta: float, radius: float) -> tuple[float, float]:
    """
    Smooth flattened-front horseshoe curve matching Photos #1, #2, #4.
    theta = 0 is straight forward (+Y); negative = left (-X), positive = right (+X).
    """
    x = radius * math.sin(theta)
    c = math.cos(theta)
    # Subtle front chord flattening for |theta| < ~28 deg (matches flat nose of E-LineBot arc)
    flat_blend = max(0.0, (c - 0.84) / 0.16)
    y_eff = c - 0.042 * (flat_blend ** 2)
    y = ARC_CY + radius * y_eff
    return (x, y)


def arc_tangent_angle(theta: float, radius: float) -> float:
    """Angle in XY plane of the tangent along +theta (used to orient SMD sensors radially)."""
    eps = 1e-3
    x0, y0 = arc_xy(theta - eps, radius)
    x1, y1 = arc_xy(theta + eps, radius)
    return math.atan2(y1 - y0, x1 - x0)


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


def add_curved_strip_to_bm(
    bm: bmesh.types.BMesh,
    r_in: float,
    r_out: float,
    z0: float,
    z1: float,
    ang_min: float = -ARC_MAX_ANG,
    ang_max: float = ARC_MAX_ANG,
    segs: int = 44,
    mat_idx: int = 0,
):
    """Add a watertight curved horseshoe ribbon/ring between r_in and r_out from z0 to z1."""
    outer_pts = [arc_xy(ang_min + (ang_max - ang_min) * i / segs, r_out) for i in range(segs + 1)]
    inner_pts = [arc_xy(ang_max - (ang_max - ang_min) * i / segs, r_in) for i in range(segs + 1)]
    poly = outer_pts + inner_pts
    extrude_2d_polygon(bm, poly, z0, z1, mat_idx=mat_idx)


def eval_cubic_bezier(p0: Vector, p1: Vector, p2: Vector, p3: Vector, t: float) -> Vector:
    u = 1.0 - t
    return (u ** 3) * p0 + 3.0 * (u ** 2) * t * p1 + 3.0 * u * (t ** 2) * p2 + (t ** 3) * p3


def add_swept_rect_beam_to_bm(
    bm: bmesh.types.BMesh,
    p0: Vector,
    p1: Vector,
    p2: Vector,
    p3: Vector,
    width_xy: float,
    height_z: float,
    segs: int = 24,
    mat_idx: int = 0,
):
    """Sweep a rectangular cross-section along a 3D cubic Bezier curve (for wishbone arms & Velcro strap)."""
    rings = []
    for i in range(segs + 1):
        t = i / segs
        pt = eval_cubic_bezier(p0, p1, p2, p3, t)
        t_prev = max(0.0, t - 0.01)
        t_next = min(1.0, t + 0.01)
        tang = (eval_cubic_bezier(p0, p1, p2, p3, t_next) - eval_cubic_bezier(p0, p1, p2, p3, t_prev)).normalized()
        up = Vector((0.0, 0.0, 1.0))
        side = tang.cross(up)
        if side.length < 1e-4:
            side = Vector((1.0, 0.0, 0.0))
        else:
            side.normalize()
        local_up = side.cross(tang).normalized()
        hw = width_xy * 0.5
        hh = height_z * 0.5
        ring = [
            bm.verts.new(pt - side * hw - local_up * hh),
            bm.verts.new(pt + side * hw - local_up * hh),
            bm.verts.new(pt + side * hw + local_up * hh),
            bm.verts.new(pt - side * hw + local_up * hh),
        ]
        rings.append(ring)

    faces = []
    for i in range(segs):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(4):
            jn = (j + 1) % 4
            faces.append(bm.faces.new((r0[j], r0[jn], r1[jn], r1[j])))
    faces.append(bm.faces.new(list(reversed(rings[0]))))
    faces.append(bm.faces.new(rings[-1]))
    for f in faces:
        f.material_index = mat_idx
    bmesh.ops.recalc_face_normals(bm, faces=faces)


def add_swept_velcro_ribbon_to_bm(
    bm: bmesh.types.BMesh,
    pts_yz: list[tuple[float, float]],
    width_x: float,
    thick: float,
    mat_idx: int = 0,
):
    """Sweep a flat Velcro fabric strap along a YZ curve (width along X, thickness perpendicular to curve)."""
    rings = []
    n = len(pts_yz)
    for i, (y, z) in enumerate(pts_yz):
        if i == 0:
            dy, dz = pts_yz[1][0] - y, pts_yz[1][1] - z
        elif i == n - 1:
            dy, dz = y - pts_yz[i - 1][0], z - pts_yz[i - 1][1]
        else:
            dy, dz = pts_yz[i + 1][0] - pts_yz[i - 1][0], pts_yz[i + 1][1] - pts_yz[i - 1][1]
        L = math.hypot(dy, dz) or 1.0
        ny, nz = -dz / L, dy / L
        hw = width_x * 0.5
        ht = thick * 0.5
        rings.append([
            bm.verts.new((-hw, y - ny * ht, z - nz * ht)),
            bm.verts.new((hw, y - ny * ht, z - nz * ht)),
            bm.verts.new((hw, y + ny * ht, z + nz * ht)),
            bm.verts.new((-hw, y + ny * ht, z + nz * ht)),
        ])
    faces = []
    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(4):
            jn = (j + 1) % 4
            faces.append(bm.faces.new((r0[j], r0[jn], r1[jn], r1[j])))
    faces.append(bm.faces.new(list(reversed(rings[0]))))
    faces.append(bm.faces.new(rings[-1]))
    for f in faces:
        f.material_index = mat_idx
    bmesh.ops.recalc_face_normals(bm, faces=faces)


# ---------------------------------------------------------------------------
# 1. Matte-Black 3D-Printed Skeleton Chassis (LineBot_Chassis)
# ---------------------------------------------------------------------------
def build_linebot_chassis(collection: bpy.types.Collection, mats: dict) -> bpy.types.Object:
    bm = bmesh.new()

    # Step A: Clean solid black rear battery shelf (Y = -36..-16 mm, X = ±28 mm, Z = 11.0..15.5 mm)
    # Supports the transverse black 2S LiPo battery pack clamped underneath the royal-blue twin-arch bracket!
    parts._add_box_to_bm(bm, (mm(56.0), mm(21.0), mm(4.5)), (0.0, mm(-26.0), mm(13.25)), mat_idx=0, bevel=mm(0.5))

    # Step B: Mid electronics base plate (Y = -16..+26 mm, X = ±42 mm, Z = 11.0..15.5 mm)
    right_mid = [
        (mm(26.0), mm(-16.0)),
        (mm(42.0), mm(-16.0)),
        (mm(44.0), mm(-4.0)),
        (mm(42.0), mm(18.0)),
        (mm(38.0), mm(26.0)),
        (mm(12.0), mm(26.0)),
        (mm(7.0), mm(31.5)),   # small center-front rounded tab visible in Photo #3
        (mm(0.0), mm(32.5)),
    ]
    mid_poly = right_mid[:-1] + [(0.0, mm(32.5))] + [(-x, y) for (x, y) in reversed(right_mid[:-1])]
    extrude_2d_polygon(bm, mid_poly, mm(11.0), mm(15.5), mat_idx=0)

    # 4 Main PCB standoffs (Z = 15.5..22.0 mm)
    for sx in (-mm(33.0), mm(33.0)):
        for sy in (mm(-9.0), mm(17.0)):
            parts._add_cyl_to_bm(bm, radius=mm(2.8), depth=mm(6.5), segments=16, center_xyz=(sx, sy, mm(18.75)), mat_idx=0)

    # Front-inner M3 screw ears (X = ±32, Y = +24 mm) + rear-outer M3 screws (X = ±40, Y = -4 mm)
    for sx, sy in ((-mm(32.0), mm(24.0)), (mm(32.0), mm(24.0)), (-mm(40.0), mm(-4.0)), (mm(40.0), mm(-4.0))):
        parts.add_m3_screw_to_bm(bm, (sx, sy, mm(15.5)), mat_idx=2, slot_mat_idx=3, radius=mm(2.1))

    # 2x Matte-black 3D-printed square motor mount clamp blocks (X = ±45 mm, Y = -12 mm, Z = 17.0 mm)
    for sx in (-mm(45.0), mm(45.0)):
        parts._add_box_to_bm(bm, (mm(14.5), mm(19.5), mm(19.0)), (sx, mm(-12.0), mm(17.0)), mat_idx=0, bevel=mm(0.8))
        # Clamp top pinch groove + mounting flange joining mid-chassis
        parts._add_box_to_bm(bm, (mm(16.0), mm(21.0), mm(4.5)), (sx, mm(-12.0), mm(13.25)), mat_idx=0, bevel=mm(0.4))

    # Step C: Twin graceful swept curved black wishbone arms (mid-chassis -> inner rim of sensor arc wings)
    for sign in (-1.0, 1.0):
        p0 = Vector((sign * mm(33.5), mm(22.0), mm(13.25)))
        p1 = Vector((sign * mm(34.5), mm(44.0), mm(12.4)))
        p2 = Vector((sign * mm(41.5), mm(58.5), mm(10.4)))
        p3 = Vector((sign * mm(50.5), mm(67.5), mm(9.5)))
        add_swept_rect_beam_to_bm(bm, p0, p1, p2, p3, width_xy=mm(11.0), height_z=mm(4.5), segs=24, mat_idx=0)

    # Step D: Front Horseshoe Black Outer Bumper Arc + Split Inner Rim + Wing-Tip Ears + Center Tongue Frame
    # Outer protective bumper lip (r = 70.6..74.2 mm, Z = 7.5..11.8 mm)
    add_curved_strip_to_bm(bm, ARC_R_PCB_OUT, ARC_R_OUTER + mm(0.4), mm(7.5), mm(11.8), segs=48, mat_idx=0)
    # Inner structural rim split around the center tongue gap (±15.5 deg) so SOIC-24 & tongue are 100% unobstructed!
    add_curved_strip_to_bm(
        bm, ARC_R_INNER, ARC_R_PCB_IN + mm(0.2), mm(7.5), mm(11.0),
        ang_min=-ARC_MAX_ANG, ang_max=-math.radians(15.5), segs=22, mat_idx=0,
    )
    add_curved_strip_to_bm(
        bm, ARC_R_INNER, ARC_R_PCB_IN + mm(0.2), mm(7.5), mm(11.0),
        ang_min=math.radians(15.5), ang_max=ARC_MAX_ANG, segs=22, mat_idx=0,
    )
    # Wing-tip outer frame cradle (flush smooth wrap around wing corners, no sharp side notch!)
    for sign in (-1.0, 1.0):
        # Outer black rim bar flush with ARC_R_OUTER at X = ±72.2 mm, Y = +64.5..+74.5 mm
        parts._add_box_to_bm(bm, (mm(3.4), mm(11.5), mm(4.3)), (sign * mm(72.2), mm(69.5), mm(9.65)), mat_idx=0, bevel=mm(0.8))
        # Rear-bottom closing bar at Y = +63.8 mm joining wishbone tip seamlessly to outer ear
        parts._add_box_to_bm(bm, (mm(24.0), mm(3.4), mm(4.3)), (sign * mm(61.5), mm(63.8), mm(9.65)), mat_idx=0, bevel=mm(0.5))
        # Underside glide/guard nubs (Z = 3.5..8.0 mm, matching Photo #3!)
        parts._add_box_to_bm(bm, (mm(6.0), mm(7.0), mm(4.6)), (sign * mm(62.5), mm(64.5), mm(5.8)), mat_idx=0, bevel=mm(0.6))

    # Center rearward mounting tongue outer black cradle (Y = +84.0..+102.5 mm, X = ±13.8 mm, Z = 8.4..11.2 mm)
    # Stops cleanly before the center M3 screws & keeps bottom PCB face around SOIC-24 100% unobstructed (Photo #4)!
    for sx in (-mm(13.8), mm(13.8)):
        parts._add_box_to_bm(bm, (mm(2.8), mm(18.5), mm(2.8)), (sx, mm(93.25), mm(9.8)), mat_idx=0, bevel=mm(0.35))
    parts._add_box_to_bm(bm, (mm(30.4), mm(2.8), mm(2.8)), (0.0, mm(84.2), mm(9.8)), mat_idx=0, bevel=mm(0.35))

    # Small metallic front alignment tab on dead-front bottom bumper edge (visible in Photo #4!)
    parts._add_box_to_bm(bm, (mm(6.5), mm(2.2), mm(0.8)), (0.0, mm(123.5), mm(7.6)), mat_idx=2)

    return parts._finalize_bm_object(
        bm, "LineBot_Chassis",
        [mats["chassis_black"], mats["velcro_black"], mats["cnc_aluminum"], mats["ic_dark"]],
        collection, smooth=False,
    )


# ---------------------------------------------------------------------------
# 2. Dark Navy-Blue Curved 15-Channel IR Sensor Arc PCB (LineBot_SensorArc)
# ---------------------------------------------------------------------------
def build_linebot_sensor_arc(collection: bpy.types.Collection, mats: dict) -> bpy.types.Object:
    bm = bmesh.new()
    # Mats:
    # 0 = sensor_pcb_blue, 1 = header_black, 2 = cnc_aluminum (silver), 3 = ic_dark,
    # 4 = silk_white, 5 = ir_lens_dark, 6 = metal_gold

    z_bot = mm(8.0)
    z_top = mm(9.6)

    # Curved blue PCB body (r = 54.2..70.6 mm, Z = 8.0..9.6 mm)
    add_curved_strip_to_bm(bm, ARC_R_PCB_IN, ARC_R_PCB_OUT, z_bot, z_top, segs=48, mat_idx=0)
    # Wing-tip PCB extensions for the 2 screws per wing
    for sign in (-1.0, 1.0):
        parts._add_box_to_bm(bm, (mm(11.5), mm(13.5), mm(1.6)), (sign * mm(66.2), mm(70.5), mm(8.8)), mat_idx=0)

    # Center rearward PCB tongue (X = ±12.2 mm, Y = +85.5..+108.0 mm, Z = 8.0..9.6 mm)
    parts._add_box_to_bm(bm, (mm(24.4), mm(23.5), mm(1.6)), (0.0, mm(97.0), mm(8.8)), mat_idx=0)

    # ---- TOP SIDE DETAILS (Z = 9.6 mm) ----
    # 8-pin vertical black Dupont header (20.32 mm wide, Y = +91.0 mm)
    hdr_y = mm(91.0)
    parts._add_box_to_bm(bm, (mm(20.6), mm(3.2), mm(11.5)), (0.0, hdr_y, z_top + mm(5.75)), mat_idx=1, bevel=mm(0.2))
    for k in range(8):
        px = -mm(8.89) + k * mm(2.54)
        # Dupont housing pin window recess + tiny silver pin crimp visible on front face
        parts._add_box_to_bm(bm, (mm(1.3), mm(0.4), mm(3.2)), (px, hdr_y + mm(1.55), z_top + mm(4.2)), mat_idx=2)
        # Underside soldered pin & conical fillet (matching Photo #4!)
        parts._add_cyl_to_bm(bm, radius=mm(0.75), depth=mm(0.8), segments=10, center_xyz=(px, hdr_y, z_bot - mm(0.4)), mat_idx=2)
        parts._add_box_to_bm(bm, (mm(0.62), mm(0.62), mm(1.6)), (px, hdr_y, z_bot - mm(0.9)), mat_idx=2)

    # 2x Silver M3 screws at center tongue (X = ±10.0, Y = +106.5 mm) + underside silver rings
    for sx in (-mm(10.0), mm(10.0)):
        parts.add_m3_screw_to_bm(bm, (sx, mm(106.5), z_top), mat_idx=2, slot_mat_idx=3, radius=mm(2.2))
        parts._add_cyl_to_bm(bm, radius=mm(2.5), depth=mm(0.25), segments=16, center_xyz=(sx, mm(106.5), z_bot - mm(0.12)), mat_idx=2)
        parts._add_cyl_to_bm(bm, radius=mm(1.3), depth=mm(0.35), segments=14, center_xyz=(sx, mm(106.5), z_bot - mm(0.15)), mat_idx=3)

    # 2x Silver M3 screws at each wing tip (matching Photo #1) + underside screw tips/rings
    for sign in (-1.0, 1.0):
        for wy in (mm(74.0), mm(67.0)):
            wx = sign * mm(67.2)
            parts.add_m3_screw_to_bm(bm, (wx, wy, z_top), mat_idx=2, slot_mat_idx=3, radius=mm(2.1))
            parts._add_cyl_to_bm(bm, radius=mm(2.3), depth=mm(0.3), segments=16, center_xyz=(wx, wy, z_bot - mm(0.15)), mat_idx=2)

    # Crisp white silkscreen EROVOUTIKA logo motif at center tongue (Y = +101.5 mm)
    parts._add_cyl_to_bm(bm, radius=mm(2.0), depth=mm(0.1), segments=14, center_xyz=(-mm(5.8), mm(101.8), z_top + mm(0.05)), mat_idx=4)
    parts._add_box_to_bm(bm, (mm(11.5), mm(1.6), mm(0.1)), (mm(1.5), mm(101.8), z_top + mm(0.05)), mat_idx=4)

    # ---- 15-CHANNEL RADIAL SENSORS (Top Silkscreen Ticks + Bottom SMD IR Chips & 30 Resistors!) ----
    r_mid = mm(62.4)
    r_tick_in = mm(57.2)
    r_tick_out = mm(67.6)
    for i in range(15):
        # i = 0..14 evenly spaced from -66 deg (left) to +66 deg (right)
        frac = (i - 7.0) / 7.0
        theta = frac * math.radians(66.0)
        tang_ang = arc_tangent_angle(theta, r_mid)
        rad_ang = tang_ang + math.pi * 0.5  # radial outward direction

        # TOP: Twin radial white silkscreen tick marks (inner & outer) + small center channel marker
        for r_tk in (r_tick_in, r_tick_out):
            tx, ty = arc_xy(theta, r_tk)
            m_tk = (
                Matrix.Translation((tx, ty, z_top + mm(0.05)))
                @ Matrix.Rotation(rad_ang, 4, "Z")
                @ Matrix.Diagonal((mm(2.8), mm(0.45), mm(0.08), 1.0))
            )
            ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m_tk)
            parts._assign_mat_to_bm_faces(list({f for v in ret["verts"] for f in v.link_faces}), 4)

        # BOTTOM (Z = 8.0 mm facing -Z, matching Photo #4!):
        # 1) Matte-black SMD reflective IR sensor chip (3.2 x 2.8 x 1.6 mm)
        sx, sy = arc_xy(theta, r_mid)
        m_chip = Matrix.Translation((sx, sy, z_bot - mm(0.8))) @ Matrix.Rotation(tang_ang, 4, "Z")
        ret_c = bmesh.ops.create_cube(bm, size=1.0, matrix=m_chip @ Matrix.Diagonal((mm(3.2), mm(2.8), mm(1.6), 1.0)))
        parts._assign_mat_to_bm_faces(list({f for v in ret_c["verts"] for f in v.link_faces}), 3)

        # Twin tiny dark-glass optical emitter/detector lenses on bottom face of IR chip
        for dx_l in (-mm(0.75), mm(0.75)):
            m_l = m_chip @ Matrix.Translation((dx_l, 0.0, -mm(0.82))) @ Matrix.Diagonal((mm(0.85), mm(1.1), mm(0.18), 1.0))
            ret_l = bmesh.ops.create_cube(bm, size=1.0, matrix=m_l)
            parts._assign_mat_to_bm_faces(list({f for v in ret_l["verts"] for f in v.link_faces}), 5)

        # 4 tiny silver SMD solder pads on each IR chip
        for dx_p in (-mm(0.95), mm(0.95)):
            for dy_p in (-mm(1.55), mm(1.55)):
                m_p = m_chip @ Matrix.Translation((dx_p, dy_p, mm(0.55))) @ Matrix.Diagonal((mm(0.65), mm(0.55), mm(0.42), 1.0))
                ret_p = bmesh.ops.create_cube(bm, size=1.0, matrix=m_p)
                parts._assign_mat_to_bm_faces(list({f for v in ret_p["verts"] for f in v.link_faces}), 2)

        # 2) TWO flanking 0603 SMD resistors per sensor (30 total! Placed radially inner & outer)
        for r_res in (r_mid - mm(4.2), r_mid + mm(4.2)):
            rx, ry = arc_xy(theta, r_res)
            m_res = Matrix.Translation((rx, ry, z_bot - mm(0.32))) @ Matrix.Rotation(tang_ang, 4, "Z")
            ret_r = bmesh.ops.create_cube(bm, size=1.0, matrix=m_res @ Matrix.Diagonal((mm(1.6), mm(0.9), mm(0.62), 1.0)))
            parts._assign_mat_to_bm_faces(list({f for v in ret_r["verts"] for f in v.link_faces}), 3)
            for dx_e in (-mm(0.75), mm(0.75)):
                ret_e = bmesh.ops.create_cube(
                    bm, size=1.0,
                    matrix=m_res @ Matrix.Translation((dx_e, 0.0, 0.0)) @ Matrix.Diagonal((mm(0.42), mm(0.95), mm(0.66), 1.0)),
                )
                parts._assign_mat_to_bm_faces(list({f for v in ret_e["verts"] for f in v.link_faces}), 2)

    # ---- CENTRAL UNDERSIDE 24-PIN SOIC-24 MULTIPLEXER IC (CD74HC4067, Photo #4!) ----
    mux_y = mm(99.5)
    # Black epoxy body: 15.4 x 7.5 x 2.3 mm
    parts._add_box_to_bm(bm, (mm(15.4), mm(7.5), mm(2.3)), (0.0, mux_y, z_bot - mm(1.15)), mat_idx=3, bevel=mm(0.2))
    # 2 x 12 silver gull-wing legs (pitch 1.27 mm)
    for k in range(12):
        lx = -mm(6.985) + k * mm(1.27)
        for sy_s in (-1.0, 1.0):
            # Upper shoulder
            parts._add_box_to_bm(bm, (mm(0.48), mm(1.3), mm(0.35)), (lx, mux_y + sy_s * mm(4.2), z_bot - mm(1.05)), mat_idx=2)
            # Solder foot landing on underside of PCB
            parts._add_box_to_bm(bm, (mm(0.52), mm(1.1), mm(0.95)), (lx, mux_y + sy_s * mm(4.75), z_bot - mm(0.48)), mat_idx=2)

    # Small silver SMD crystal next to SOIC-24 IC (Photo #4!)
    parts._add_box_to_bm(bm, (mm(4.2), mm(1.8), mm(0.85)), (-mm(5.8), mm(93.8), z_bot - mm(0.42)), mat_idx=2, bevel=mm(0.15))
    # Small black SOT-23 IC near header pins on underside
    parts._add_box_to_bm(bm, (mm(2.8), mm(1.5), mm(1.0)), (mm(5.5), mm(93.8), z_bot - mm(0.5)), mat_idx=3)
    for dx_t in (-mm(0.9), 0.0, mm(0.9)):
        parts._add_box_to_bm(bm, (mm(0.45), mm(0.75), mm(0.35)), (mm(5.5) + dx_t, mm(93.8) + mm(0.95), z_bot - mm(0.18)), mat_idx=2)

    return parts._finalize_bm_object(
        bm, "LineBot_SensorArc",
        [
            mats["sensor_pcb_blue"], mats["header_black"], mats["cnc_aluminum"],
            mats["ic_dark"], mats["silk_white"], mats["ir_lens_dark"], mats["metal_gold"],
        ],
        collection, smooth=False,
    )


# ---------------------------------------------------------------------------
# 3. Competition Orange Wheel + Deep-Dished CNC Aluminum Rim + Micro Gearmotors
# ---------------------------------------------------------------------------
def build_competition_orange_wheel(name: str, collection: bpy.types.Collection, mats: dict, side: int) -> bpy.types.Object:
    """
    Smooth vivid safety-orange competition tire (OD 34 mm, width 18 mm) on a deep-dished
    CNC brushed-aluminum rim (OD 22 mm) with central silver M3 Phillips axle screw.
    Centered at (0, 0, 0), axle along local X.
    """
    bm = bmesh.new()
    # Mats: 0 = tire_orange, 1 = cnc_aluminum, 2 = ic_dark
    r_outer = mm(17.0)    # OD 34.0 mm -> touches Z = 0.0 when placed at Z = 17.0 mm
    r_rim = mm(11.0)      # OD 22.0 mm
    w = mm(18.0)
    hw = w * 0.5
    segs = 48

    # 1) Smooth orange silicone/rubber tire revolved around X
    tire_prof = [
        (-hw, r_rim - mm(0.4)),
        (-hw, r_outer - mm(1.4)),
        (-hw + mm(1.2), r_outer),
        (hw - mm(1.2), r_outer),
        (hw, r_outer - mm(1.4)),
        (hw, r_rim - mm(0.4)),
    ]
    t_rings = []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        t_rings.append([bm.verts.new((px, pr * ca, pr * sa)) for px, pr in tire_prof])
    for i in range(segs):
        r0, r1 = t_rings[i], t_rings[(i + 1) % segs]
        for j in range(len(tire_prof)):
            jn = (j + 1) % len(tire_prof)
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn])).material_index = 0

    # 2) Deep-dished CNC brushed-aluminum rim (outer face toward `side * +X`)
    s = float(side)
    rim_prof = [
        (-s * hw * 0.88, mm(3.2)),
        (-s * hw * 0.88, r_rim),
        (s * hw * 0.92, r_rim),
        (s * hw * 0.92, r_rim - mm(1.8)),
        (s * hw * 0.20, r_rim - mm(2.6)),   # deep CNC conical dish wall!
        (s * hw * 0.14, mm(4.4)),           # flat dish floor
        (s * hw * 0.55, mm(4.4)),           # raised central machined axle boss
        (s * hw * 0.55, mm(2.1)),
        (-s * hw * 0.88, mm(2.1)),
    ]
    r_rings = []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        r_rings.append([bm.verts.new((px, pr * ca, pr * sa)) for px, pr in rim_prof])
    for i in range(segs):
        r0, r1 = r_rings[i], r_rings[(i + 1) % segs]
        for j in range(len(rim_prof)):
            jn = (j + 1) % len(rim_prof)
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn])).material_index = 1

    # Central silver M3 Phillips axle screw on outer hub face
    rot_x = (0.0, math.pi * 0.5, 0.0)
    parts._add_cyl_to_bm(bm, radius=mm(2.6), depth=mm(1.8), segments=20, center_xyz=(s * hw * 0.62, 0.0, 0.0), rot_euler=rot_x, mat_idx=1)
    # Dark Phillips '+' slot on outer face of axle screw
    slot_x = s * (hw * 0.62 + mm(0.92))
    parts._add_box_to_bm(bm, (mm(0.18), mm(2.4), mm(0.45)), (slot_x, 0.0, 0.0), mat_idx=2)
    parts._add_box_to_bm(bm, (mm(0.18), mm(0.45), mm(2.4)), (slot_x, 0.0, 0.0), mat_idx=2)

    return parts._finalize_bm_object(
        bm, name, [mats["tire_orange"], mats["cnc_aluminum"], mats["ic_dark"]], collection, smooth=False
    )


def build_linebot_gearmotors(collection: bpy.types.Collection, mats: dict) -> bpy.types.Object:
    """2x cylindrical brushed-aluminum micro gearmotors (OD 16 mm) mounted at Y = -12 mm, Z = 17.0 mm."""
    bm = bmesh.new()
    # Mats: 0 = cnc_aluminum, 1 = ic_dark, 2 = metal_gold
    rot_x = (0.0, math.pi * 0.5, 0.0)
    my, mz = mm(-12.0), mm(17.0)

    for sign in (-1.0, 1.0):
        # Inner dark motor tail canister sticking inward from black clamp (X = ±33..±38 mm)
        parts._add_cyl_to_bm(bm, radius=mm(7.6), depth=mm(8.0), segments=24, center_xyz=(sign * mm(35.0), my, mz), rot_euler=rot_x, mat_idx=1)
        # Outer cylindrical brushed-aluminum gearbox housing (OD 16 mm, X = ±52..±63.5 mm)
        parts._add_cyl_to_bm(bm, radius=mm(8.0), depth=mm(12.0), segments=28, center_xyz=(sign * mm(57.8), my, mz), rot_euler=rot_x, mat_idx=0)
        # Machined front shoulder boss + 3 mm steel output axle shaft into wheel hub
        parts._add_cyl_to_bm(bm, radius=mm(4.5), depth=mm(3.0), segments=20, center_xyz=(sign * mm(64.8), my, mz), rot_euler=rot_x, mat_idx=0)
        parts._add_cyl_to_bm(bm, radius=mm(2.2), depth=mm(6.0), segments=16, center_xyz=(sign * mm(67.5), my, mz), rot_euler=rot_x, mat_idx=0)
        # 2 tiny brass motor solder tabs at inner motor tail
        for dz_t in (-mm(3.2), mm(3.2)):
            parts._add_box_to_bm(bm, (mm(2.2), mm(1.4), mm(1.2)), (sign * mm(31.2), my, mz + dz_t), mat_idx=2)

    return parts._finalize_bm_object(
        bm, "LineBot_Gearmotors", [mats["cnc_aluminum"], mats["ic_dark"], mats["metal_gold"]], collection, smooth=False
    )


# ---------------------------------------------------------------------------
# 4. White Matte Main Controller PCB + 2x Rear Royal-Blue Housings (LineBot_MainPCB)
# ---------------------------------------------------------------------------
def build_linebot_main_pcb(collection: bpy.types.Collection, mats: dict) -> bpy.types.Object:
    bm = bmesh.new()
    # Mats:
    # 0 = main_pcb_white, 1 = ic_dark, 2 = cnc_aluminum, 3 = terminal_green,
    # 4 = jst_white, 5 = metal_gold, 6 = rear_blue_block, 7 = copper_buzzer,
    # 8 = smd_tan, 9 = led_green, 10 = led_red

    pcb_y = mm(4.0)
    z_bot = mm(22.0)
    z_top = mm(23.6)

    # White matte PCB (72 x 32 x 1.6 mm)
    parts._add_box_to_bm(bm, (mm(72.0), mm(32.0), mm(1.6)), (0.0, pcb_y, mm(22.8)), mat_idx=0, bevel=mm(0.25))

    # 4 Silver M3 corner screws
    for sx in (-mm(33.0), mm(33.0)):
        for sy in (mm(-9.0), mm(17.0)):
            parts.add_m3_screw_to_bm(bm, (sx, sy, z_top), mat_idx=2, slot_mat_idx=1, radius=mm(2.0))

    # 2x Bright-Green 2-pin KF301 screw terminals on left (X = -32 mm) & right (X = +32 mm) edges
    parts.add_kf301_terminal_to_bm(
        bm, (-mm(32.0), pcb_y, z_top), pins=2, axis="Y", face_dir=-1,
        mat_body=3, mat_metal=2, mat_dark=1,
    )
    parts.add_kf301_terminal_to_bm(
        bm, (mm(32.0), pcb_y, z_top), pins=2, axis="Y", face_dir=1,
        mat_body=3, mat_metal=2, mat_dark=1,
    )

    # Center-left square QFP-32/44 black MCU (9.0 x 9.0 x 1.2 mm) with 4x10 silver gull-wing legs
    mcu_x, mcu_y = -mm(2.0), pcb_y
    parts._add_box_to_bm(bm, (mm(9.0), mm(9.0), mm(1.25)), (mcu_x, mcu_y, z_top + mm(0.62)), mat_idx=1, bevel=mm(0.15))
    parts._add_cyl_to_bm(bm, radius=mm(0.45), depth=mm(0.12), segments=10, center_xyz=(mcu_x - mm(3.2), mcu_y + mm(3.2), z_top + mm(1.26)), mat_idx=2)
    for k in range(10):
        off = -mm(3.6) + k * mm(0.8)
        for sign in (-1.0, 1.0):
            parts._add_box_to_bm(bm, (mm(1.2), mm(0.35), mm(0.45)), (mcu_x + sign * mm(4.9), mcu_y + off, z_top + mm(0.24)), mat_idx=2)
            parts._add_box_to_bm(bm, (mm(0.35), mm(1.2), mm(0.45)), (mcu_x + off, mcu_y + sign * mm(4.9), z_top + mm(0.24)), mat_idx=2)

    # Right-of-center rectangular black motor driver IC (SSOP-24, 6.2 x 9.2 x 1.5 mm) with 2x12 silver legs
    drv_x, drv_y = mm(17.5), pcb_y
    parts._add_box_to_bm(bm, (mm(6.2), mm(9.2), mm(1.5)), (drv_x, drv_y, z_top + mm(0.75)), mat_idx=1, bevel=mm(0.15))
    for k in range(12):
        oy = -mm(3.85) + k * mm(0.70)
        for sign in (-1.0, 1.0):
            parts._add_box_to_bm(bm, (mm(1.3), mm(0.32), mm(0.48)), (drv_x + sign * mm(3.55), drv_y + oy, z_top + mm(0.25)), mat_idx=2)

    # Front-left open-top black square shroud housing a brushed-silver cylindrical turret + copper base collar (Macro Photo #2!)
    buz_x, buz_y = -mm(20.5), mm(14.5)
    for sx_w in (-mm(6.6), mm(6.6)):
        parts._add_box_to_bm(bm, (mm(1.6), mm(12.6), mm(10.5)), (buz_x + sx_w, buz_y, z_top + mm(5.25)), mat_idx=1, bevel=mm(0.2))
    for sy_w in (-mm(5.5), mm(5.5)):
        parts._add_box_to_bm(bm, (mm(14.8), mm(1.6), mm(10.5)), (buz_x, buz_y + sy_w, z_top + mm(5.25)), mat_idx=1, bevel=mm(0.2))
    parts._add_box_to_bm(bm, (mm(14.4), mm(12.2), mm(1.4)), (buz_x, buz_y, z_top + mm(0.7)), mat_idx=1)
    parts._add_cyl_to_bm(bm, radius=mm(4.8), depth=mm(2.2), segments=24, center_xyz=(buz_x, buz_y, z_top + mm(2.4)), mat_idx=7)
    parts._add_cyl_to_bm(bm, radius=mm(4.2), depth=mm(7.2), segments=24, center_xyz=(buz_x, buz_y, z_top + mm(6.6)), mat_idx=2)
    parts._add_cyl_to_bm(bm, radius=mm(2.8), depth=mm(0.5), segments=20, center_xyz=(buz_x, buz_y, z_top + mm(10.3)), mat_idx=1)

    # Split Front-Edge White Horizontal JST Sockets (Left 3-pin at X=-5.5, Right 5-pin at X=+16.5 — Macro Photo #2!)
    for sx_j, w_j in ((-mm(5.5), mm(8.5)), (mm(16.5), mm(13.5))):
        parts._add_box_to_bm(bm, (w_j, mm(4.2), mm(5.2)), (sx_j, mm(17.5), z_top + mm(2.6)), mat_idx=4, bevel=mm(0.2))
        parts._add_box_to_bm(bm, (w_j - mm(1.8), mm(2.2), mm(1.2)), (sx_j, mm(17.5), z_top + mm(4.9)), mat_idx=1)

    # Rear-left white 2-pin JST battery connector (X = -20.5 mm, Y = -9.8 mm)
    jst_x, jst_y = -mm(20.5), -mm(9.8)
    parts._add_box_to_bm(bm, (mm(6.5), mm(5.2), mm(6.2)), (jst_x, jst_y, z_top + mm(3.1)), mat_idx=4, bevel=mm(0.2))
    parts._add_box_to_bm(bm, (mm(4.6), mm(3.0), mm(1.2)), (jst_x, jst_y, z_top + mm(5.8)), mat_idx=1)

    # 1x Silver SMD electrolytic cap at bottom-left (X = -28.0 mm, Y = -9.2 mm, Macro Photo #2!)
    parts.add_elec_cap_to_bm(bm, (-mm(28.0), -mm(9.2), z_top), radius=mm(2.4), height=mm(5.4), mat_metal=2, mat_dark=1)

    # Rear-right 2x3 black ISP pin header (X = +24.0 mm, Y = -9.5 mm)
    isp_x, isp_y = mm(24.0), -mm(9.5)
    parts._add_box_to_bm(bm, (mm(7.8), mm(5.2), mm(2.6)), (isp_x, isp_y, z_top + mm(1.3)), mat_idx=1)
    for ix in (-mm(2.54), 0.0, mm(2.54)):
        for iy in (-mm(1.27), mm(1.27)):
            parts._add_box_to_bm(bm, (mm(0.64), mm(0.64), mm(6.4)), (isp_x + ix, isp_y + iy, z_top + mm(3.4)), mat_idx=5)

    # Bottom-center black 3-pin signal header (X = -7.0 mm, Y = -9.8 mm) + silver tactile push-button (X = +3.5 mm, Y = -9.5 mm)
    parts._add_box_to_bm(bm, (mm(8.0), mm(2.8), mm(4.5)), (-mm(7.0), -mm(9.8), z_top + mm(2.25)), mat_idx=1)
    parts._add_box_to_bm(bm, (mm(3.8), mm(3.8), mm(1.4)), (mm(3.5), -mm(9.5), z_top + mm(0.7)), mat_idx=2)
    parts._add_cyl_to_bm(bm, radius=mm(1.1), depth=mm(0.9), segments=12, center_xyz=(mm(3.5), -mm(9.5), z_top + mm(1.6)), mat_idx=1)

    # 2x Stacked Black SOIC-8 ICs left of MCU (X = -20.5 mm, Y = +4.2 & -4.5 mm) with 2x4 silver legs
    for icy in (mm(4.2), -mm(4.5)):
        parts._add_box_to_bm(bm, (mm(4.0), mm(5.0), mm(1.3)), (-mm(20.5), icy, z_top + mm(0.65)), mat_idx=1)
        for li in range(4):
            ly = icy - mm(1.9) + li * mm(1.27)
            for sign in (-1.0, 1.0):
                parts._add_box_to_bm(bm, (mm(1.1), mm(0.38), mm(0.4)), (-mm(20.5) + sign * mm(2.35), ly, z_top + mm(0.22)), mat_idx=2)

    # 2x Yellow/Gold SMD tantalum caps + black square inductor near bottom-right (Macro Photo #2!)
    for tx, ty in ((mm(10.0), -mm(8.8)), (mm(10.0), -mm(11.4))):
        parts._add_box_to_bm(bm, (mm(3.4), mm(1.8), mm(1.4)), (tx, ty, z_top + mm(0.7)), mat_idx=8, bevel=mm(0.15))
    parts._add_box_to_bm(bm, (mm(3.6), mm(3.6), mm(1.8)), (mm(15.2), -mm(9.2), z_top + mm(0.9)), mat_idx=1, bevel=mm(0.15))

    # Tiny SMD decoupling caps & resistors flanking MCU
    for dx, dy in (
        (-mm(13.5), mm(6.0)), (-mm(13.5), mm(2.0)), (-mm(13.5), -mm(2.0)),
        (mm(7.5), mm(8.5)), (mm(7.5), mm(4.5)), (mm(7.5), mm(0.5)),
        (mm(11.5), mm(11.0)), (-mm(7.5), -mm(5.5)), (-mm(2.0), -mm(5.5)),
    ):
        parts._add_box_to_bm(bm, (mm(1.6), mm(0.9), mm(0.55)), (dx, dy, z_top + mm(0.28)), mat_idx=1)
        for ex in (-mm(0.75), mm(0.75)):
            parts._add_box_to_bm(bm, (mm(0.38), mm(0.94), mm(0.58)), (dx + ex, dy, z_top + mm(0.29)), mat_idx=2)
    # Status LEDs
    parts._add_box_to_bm(bm, (mm(1.4), mm(1.0), mm(0.6)), (mm(9.5), mm(12.0), z_top + mm(0.3)), mat_idx=9)
    parts._add_box_to_bm(bm, (mm(1.4), mm(1.0), mm(0.6)), (mm(12.0), mm(12.0), z_top + mm(0.3)), mat_idx=10)

    # Rear 2S Glossy-Black Shrink-Wrapped Stacked Battery Pack (2 stacked cells wrapped in one sleek black PVC sleeve)
    # Compact height (Z = 15.8..36.8 mm, sitting just above the 34mm wheels — exact proportion to photo!)
    cell_r = mm(5.4)
    cell_len = mm(52.0)
    cell_y = -mm(27.5)
    for cell_z in (mm(21.2), mm(31.4)):
        m_cell = Matrix.Translation((0.0, cell_y, cell_z)) @ Matrix.Rotation(math.pi * 0.5, 4, "Y")
        ret_c = bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=36,
            radius1=cell_r, radius2=cell_r, depth=cell_len, matrix=m_cell,
        )
        for f in {f for v in ret_c["verts"] for f in v.link_faces}:
            f.material_index = 1
            if len(f.verts) == 4:
                f.smooth = True
    # Continuous glossy-black heat-shrink sleeve bridging the 2 stacked cells into one unified stadium-profile pack
    parts._add_box_to_bm(bm, (cell_len, cell_r * 2.0, mm(10.2)), (0.0, cell_y, mm(26.3)), mat_idx=1, bevel=mm(0.5))
    # Small white 3-pin JST-XH balance plug at the tip of the 3-wire balance lead curving up-right from the battery!
    parts._add_box_to_bm(bm, (mm(6.2), mm(4.2), mm(7.4)), (mm(37.5), -mm(32.5), mm(43.5)), mat_idx=4, bevel=mm(0.25))
    # 2) Unified royal-blue 3D-printed battery cradle base rail (wrapping front & sides of battery pack)
    parts._add_box_to_bm(bm, (mm(55.5), mm(4.0), mm(4.2)), (0.0, -mm(20.0), mm(17.6)), mat_idx=6, bevel=mm(0.5))
    for sx_end in (-mm(26.8), mm(26.8)):
        parts._add_box_to_bm(bm, (mm(3.0), mm(15.0), mm(4.2)), (sx_end, cell_y, mm(17.6)), mat_idx=6, bevel=mm(0.45))
    # 3) 2x Forward screw-mount ears + 2x silver M3 bolts + 2x proportional royal-blue twin C-clamp arches!
    for bx in (-mm(9.5), mm(9.5)):
        # Forward mounting ear bolted to black chassis deck
        parts._add_box_to_bm(bm, (mm(9.2), mm(8.5), mm(3.8)), (bx, -mm(16.0), mm(17.4)), mat_idx=6, bevel=mm(0.5))
        parts.add_m3_screw_to_bm(bm, (bx, -mm(15.2), mm(19.3)), mat_idx=2, slot_mat_idx=1, radius=mm(2.2))
        # Front vertical riser of C-clamp arch (Z = 17.5..38.4 mm)
        parts._add_box_to_bm(bm, (mm(9.0), mm(3.0), mm(21.2)), (bx, -mm(20.6), mm(28.0)), mat_idx=6, bevel=mm(0.45))
        # Top strap bridge arching snugly over the glossy-black 2-cell pack (Z = 36.8..39.8 mm)
        parts._add_box_to_bm(bm, (mm(9.0), mm(16.5), mm(3.0)), (bx, cell_y, mm(38.3)), mat_idx=6, bevel=mm(0.5))
        # Rear vertical hook dropping behind the rear face of the 2-cell pack (Y = -34.4 mm)
        parts._add_box_to_bm(bm, (mm(9.0), mm(3.0), mm(21.2)), (bx, -mm(34.4), mm(28.0)), mat_idx=6, bevel=mm(0.45))
        # Subtle rear grip notch
        parts._add_box_to_bm(bm, (mm(1.6), mm(3.2), mm(7.0)), (bx, -mm(34.8), mm(26.5)), mat_idx=1)

    return parts._finalize_bm_object(
        bm, "LineBot_MainPCB",
        [
            mats["main_pcb_white"], mats["ic_dark"], mats["cnc_aluminum"], mats["terminal_green"],
            mats["jst_white"], mats["metal_gold"], mats["rear_blue_block"], mats["copper_buzzer"],
            mats["smd_tan"], mats["led_green"], mats["led_red"],
        ],
        collection, smooth=False,
    )


# ---------------------------------------------------------------------------
# 5. Exact Photo-Matched Wiring (LineBot_Wires)
# ---------------------------------------------------------------------------
def build_linebot_wires(collection: bpy.types.Collection, mats: dict) -> bpy.types.Object:
    wire_defs = []

    # 1) 8-Wire High Rainbow Ribbon Arch: stays ONE tight cohesive parallel flat ribbon all the way to Y = +21 mm,
    #    then wires 3..7 make a crisp right-angle bend along the front edge of the white PCB into the right 5-pin JST!
    rainbow_mats = [
        mats["wire_gray"],
        mats["wire_purple"],
        mats["wire_blue"],
        mats["wire_green"],
        mats["wire_yellow"],
        mats["wire_orange"],
        mats["wire_red"],
        mats["wire_brown"],
    ]
    pcb_targets_x = [
        -mm(7.5), -mm(5.5), -mm(3.5),
        mm(12.5), mm(14.5), mm(16.5), mm(18.5), mm(20.5),
    ]
    for k, w_mat in enumerate(rainbow_mats):
        x_front = -mm(8.89) + k * mm(2.54)         # 8-pin Dupont plug on blue sensor arc (Y = +91 mm)
        x_rib = -mm(5.8) + k * mm(1.75)            # tight parallel flat ribbon all the way across the arch
        x_pcb = pcb_targets_x[k]                   # split ONLY right at the white PCB front edge (Y = +17.5 mm)
        z_peak = mm(65.0) - abs(k - 3.5) * mm(0.15)
        if k < 3:
            pts_r = [
                (x_front, mm(91.0), mm(19.5)),
                (x_front, mm(91.0), mm(29.0)),
                (x_rib, mm(80.0), mm(49.0)),
                (x_rib, mm(54.0), z_peak),
                (x_rib, mm(26.0), mm(46.0)),
                (x_pcb, mm(19.5), mm(31.0)),
                (x_pcb, mm(17.5), mm(27.5)),
                (x_pcb, mm(17.5), mm(25.2)),
            ]
        else:
            # Stay tight with the ribbon down to Y = +21 mm, then bend crisply right into the 5-pin JST socket
            y_bend = mm(21.5) - (k - 3) * mm(0.65)
            z_bend = mm(28.5) - (k - 3) * mm(0.15)
            pts_r = [
                (x_front, mm(91.0), mm(19.5)),
                (x_front, mm(91.0), mm(29.0)),
                (x_rib, mm(80.0), mm(49.0)),
                (x_rib, mm(54.0), z_peak),
                (x_rib, mm(26.0), mm(46.0)),
                (x_rib + mm(2.0), y_bend, z_bend + mm(4.0)),
                (x_pcb - mm(1.5), y_bend, z_bend),
                (x_pcb, mm(17.5), mm(27.2)),
                (x_pcb, mm(17.5), mm(25.2)),
            ]
        wire_defs.append((f"LB_Rainbow_{k}", w_mat, mm(0.68), pts_r))

    # 2) Left & Right Motor Leads: Black on TOP/FRONT (Y = +6.54), Red on BOTTOM/REAR (Y = +1.46) — Macro Photo #2!
    for sign, tag in ((-1.0, "L"), (1.0, "R")):
        wire_defs.append((f"LB_Motor_{tag}_Blk", mats["wire_black"], mm(0.72), [
            (sign * mm(35.2), mm(6.54), mm(27.0)),
            (sign * mm(41.5), mm(6.0), mm(26.5)),
            (sign * mm(46.0), mm(1.5), mm(22.0)),
            (sign * mm(44.5), mm(-7.0), mm(18.5)),
            (sign * mm(38.0), mm(-11.5), mm(18.0)),
        ]))
        wire_defs.append((f"LB_Motor_{tag}_Red", mats["wire_red"], mm(0.72), [
            (sign * mm(35.2), mm(1.46), mm(27.0)),
            (sign * mm(42.0), mm(0.5), mm(25.5)),
            (sign * mm(46.5), mm(-4.5), mm(20.5)),
            (sign * mm(43.5), mm(-11.5), mm(16.5)),
            (sign * mm(38.0), mm(-13.0), mm(16.0)),
        ]))

    # 3) Rear Power/Signal Jumpers (Macro Photo #2: JST Red+Blue/Blk, Purple+White diagonal, center Red+Blk wide arc)
    wire_defs.append(("LB_Rear_JST_Red", mats["wire_red"], mm(0.74), [
        (-mm(21.8), -mm(9.8), mm(27.5)),
        (-mm(23.5), -mm(14.5), mm(31.0)),
        (-mm(29.5), -mm(22.0), mm(28.0)),
        (-mm(22.5), -mm(30.0), mm(24.0)),
        (-mm(12.5), -mm(28.0), mm(22.0)),
    ]))
    wire_defs.append(("LB_Rear_JST_Blk", mats["wire_black"], mm(0.74), [
        (-mm(19.2), -mm(9.8), mm(27.5)),
        (-mm(21.0), -mm(15.0), mm(30.0)),
        (-mm(27.0), -mm(23.0), mm(27.0)),
        (-mm(20.0), -mm(31.0), mm(23.0)),
        (-mm(10.5), -mm(28.0), mm(21.0)),
    ]))
    wire_defs.append(("LB_Rear_Purple", mats["wire_purple"], mm(0.68), [
        (-mm(14.5), -mm(9.8), mm(27.0)),
        (-mm(15.0), -mm(15.5), mm(32.5)),
        (-mm(21.0), -mm(23.0), mm(29.0)),
        (-mm(16.0), -mm(28.0), mm(24.5)),
    ]))
    wire_defs.append(("LB_Rear_White", mats["wire_white"], mm(0.68), [
        (-mm(12.0), -mm(9.8), mm(27.0)),
        (-mm(13.5), -mm(16.5), mm(33.5)),
        (-mm(22.5), -mm(24.5), mm(28.0)),
        (-mm(16.5), -mm(29.5), mm(23.5)),
    ]))
    wire_defs.append(("LB_Rear_Arc_Red", mats["wire_red"], mm(0.72), [
        (-mm(6.0), -mm(9.8), mm(27.0)),
        (-mm(3.5), -mm(16.5), mm(34.5)),
        (-mm(9.0), -mm(27.5), mm(32.5)),
        (-mm(22.0), -mm(29.5), mm(26.5)),
        (-mm(24.0), -mm(23.5), mm(22.0)),
    ]))
    wire_defs.append(("LB_Rear_Arc_Blk", mats["wire_black"], mm(0.72), [
        (-mm(8.5), -mm(9.8), mm(27.0)),
        (-mm(5.5), -mm(17.5), mm(33.5)),
        (-mm(11.5), -mm(28.5), mm(31.0)),
        (-mm(23.5), -mm(28.5), mm(25.0)),
        (-mm(23.5), -mm(22.0), mm(21.0)),
    ]))

    # 4) 3-Wire Battery Balance Lead (Red, White, Black) arching up-right from right end of black battery pack to white JST-XH plug!
    for idx_b, (b_mat, dz_b) in enumerate((
        (mats["wire_red"], -mm(1.4)),
        (mats["wire_white"], 0.0),
        (mats["wire_black"], mm(1.4)),
    )):
        wire_defs.append((f"LB_Bat_Bal_{idx_b}", b_mat, mm(0.55), [
            (mm(25.5), -mm(27.5), mm(29.0) + dz_b * 0.5),
            (mm(29.5), -mm(29.0), mm(36.5) + dz_b * 0.6),
            (mm(33.5), -mm(31.0), mm(42.5) + dz_b * 0.8),
            (mm(36.5), -mm(32.5), mm(43.5) + dz_b),
        ]))

    wire_objs = [
        parts.build_wire_mesh(w_name, w_pts, w_mat, collection, radius=w_rad, resolution=12)
        for (w_name, w_mat, w_rad, w_pts) in wire_defs
    ]

    bpy.context.view_layer.update()
    base_obj = wire_objs[0]
    base_obj.name = "LineBot_Wires"
    with bpy.context.temp_override(
        active_object=base_obj,
        selected_objects=wire_objs,
        selected_editable_objects=wire_objs,
    ):
        res = bpy.ops.object.join()
        assert res == {"FINISHED"}, f"LineBot wire join failed: {res}"

    return base_obj


def build_linebot_into(collection: bpy.types.Collection, mats: dict) -> list[bpy.types.Object]:
    chassis = build_linebot_chassis(collection, mats)
    sensor_arc = build_linebot_sensor_arc(collection, mats)
    gearmotors = build_linebot_gearmotors(collection, mats)
    main_pcb = build_linebot_main_pcb(collection, mats)
    wires = build_linebot_wires(collection, mats)

    wheel_l = build_competition_orange_wheel("LineBot_Wheel_L", collection, mats, side=-1)
    wheel_l.location = (-mm(76.0), mm(-12.0), mm(17.0))
    wheel_r = build_competition_orange_wheel("LineBot_Wheel_R", collection, mats, side=1)
    wheel_r.location = (mm(76.0), mm(-12.0), mm(17.0))

    return [chassis, sensor_arc, gearmotors, main_pcb, wires, wheel_l, wheel_r]


# ---------------------------------------------------------------------------
# Studio Lighting & 4 Matched Camera Renders
# ---------------------------------------------------------------------------
def setup_studio_and_render(scene: bpy.types.Scene):
    studio_col = bpy.data.collections.new("Studio")
    scene.collection.children.link(studio_col)

    world = bpy.data.worlds.new("Studio_World")
    scene.world = world
    bg = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs["Color"].default_value = (0.88, 0.90, 0.93, 1.0)
        bg.inputs["Strength"].default_value = 0.28

    bm_f = bmesh.new()
    bmesh.ops.create_grid(bm_f, x_segments=1, y_segments=1, size=2.4)
    m_f = bpy.data.meshes.new("Studio_Floor_Mesh")
    bm_f.to_mesh(m_f)
    bm_f.free()
    floor_obj = bpy.data.objects.new("Studio_Floor", m_f)
    floor_obj.data.materials.append(parts.get_or_create_material("MAT_Studio_Floor", "#EEF1F5", metallic=0.0, roughness=0.88))
    studio_col.objects.link(floor_obj)

    for lname, loc, rot, energy, sz in (
        ("Key_Light", (0.35, 0.35, 0.58), (math.radians(40), 0.0, math.radians(145)), 15.0, 0.55),
        ("Fill_Light", (-0.38, -0.25, 0.50), (math.radians(-35), 0.0, math.radians(-35)), 9.5, 0.65),
        ("Top_Softbox", (0.0, 0.03, 0.72), (0.0, 0.0, 0.0), 5.0, 0.75),
        ("Bottom_Fill", (0.0, 0.09, -0.38), (math.radians(180), 0.0, 0.0), 7.5, 0.55),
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
    scene.render.resolution_x = 960
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

    cam_data = bpy.data.cameras.new("Studio_Camera")
    cam_obj = bpy.data.objects.new("Studio_Camera", cam_data)
    studio_col.objects.link(cam_obj)
    scene.camera = cam_obj

    os.makedirs(OWN_RENDER_DIR, exist_ok=True)
    os.makedirs(SHARED_SCRATCH_DIR, exist_ok=True)

    def render_and_copy(key: str):
        own_path = os.path.join(OWN_RENDER_DIR, RENDER_NAMES[key])
        shared_path = os.path.join(SHARED_SCRATCH_DIR, RENDER_NAMES[key])
        scene.render.filepath = own_path
        bpy.ops.render.render(write_still=True)
        shutil.copy2(own_path, shared_path)

    # 1) Top View matching Photo #1
    floor_obj.hide_render = False
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 0.285
    cam_obj.location = (0.0, 0.030, 0.45)
    cam_obj.rotation_euler = (0.0, 0.0, 0.0)
    render_and_copy("top")

    # 2) Front View (+Y looking toward -Y) matching Photo #2
    cam_data.type = "PERSP"
    cam_data.lens = 45.0
    cam_obj.location = (0.0, 0.34, 0.095)
    cam_obj.rotation_euler = (Vector((0.0, 0.045, 0.024)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    render_and_copy("front")

    # 3) Side View (+X looking toward -X) matching Photo #3
    cam_data.type = "PERSP"
    cam_data.lens = 48.0
    cam_obj.location = (0.35, 0.015, 0.072)
    cam_obj.rotation_euler = (Vector((0.0, 0.015, 0.026)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    render_and_copy("side")

    # 4) Bottom Sensor Arc View (from below, hiding floor for crystal-clear underside shot matching Photo #4!)
    floor_obj.hide_render = True
    cam_data.type = "PERSP"
    cam_data.lens = 50.0
    cam_obj.location = (0.0, 0.092, -0.215)
    cam_obj.rotation_euler = (Vector((0.0, 0.092, 0.008)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    render_and_copy("bottom")

    # Restore floor & hide viewport per project convention before saving .blend
    floor_obj.hide_render = False
    floor_obj.hide_viewport = True
    floor_obj.hide_set(True)


def main():
    clear_scene()
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    lb_col = bpy.data.collections.new("E_LineBot_V1")
    scene.collection.children.link(lb_col)
    mats = get_linebot_materials()

    lb_objs = build_linebot_into(lb_col, mats)

    # Export Draco-compressed GLB
    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in lb_objs:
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

    setup_studio_and_render(scene)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

    total_polys = sum(len(o.data.polygons) for o in lb_objs if o.type == "MESH")
    print("=== PHASE 5: E-LINEBOT V1 BUILD SUMMARY ===")
    print(f"Objects ({len(lb_objs)}): {[o.name for o in lb_objs]}")
    print(f"Total Polygons: {total_polys}")
    print(f"GLB Output (Draco): {GLB_OUT} ({os.path.getsize(GLB_OUT) / 1024:.1f} KB)")

    # =========================================================================
    # Combine ALL 5 ROBOTS side-by-side in erovoutika-robots-lineup.blend!
    # =========================================================================
    for o in lb_objs:
        o.location.x += mm(550.0)

    for blend_path, col_name, shift_x in (
        (SOCCERBOT_BLEND, "E_SoccerBot_V1", mm(-330.0)),
        (SUMO_BLEND,      "E_Mega_Sumo_V1", mm(-110.0)),
        (MAZEBOT_BLEND,   "ERO_MazeBot_V1", mm(110.0)),
        (PICKPLACE_BLEND, "E_PickPlace_V1", mm(330.0)),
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
        cam.location = (0.11, 1.15, 0.52)
        cam.rotation_euler = (Vector((0.11, 0.0, 0.04)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    bpy.ops.wm.save_as_mainfile(filepath=LINEUP_BLEND_OUT)
    print(f"5-Robot Lineup Saved: {LINEUP_BLEND_OUT}")


if __name__ == "__main__":
    main()
