"""
Build ONE combined Blender 5.3 studio file containing ALL 3 Erovoutika Virtual Arena 3D poster stages
side-by-side in separate named collections + dedicated cameras:
  - 01_ESoccer_Poster   (X = -8.0)  -> Cam_01_ESoccer   (e-soccerbot-v1.glb)
  - 02_EMazeBot_Poster  (X =  0.0)  -> Cam_02_EMazeBot  (e-mazebot-v2.glb)
  - 03_ESumo_Poster     (X = +8.0)  -> Cam_03_ESumo     (e-mega-sumo-v1.glb)

Saves:  D:\.EROVOUTIKA_WEB\blender-scripts\erovoutika-posters-studio.blend
Renders Cam_03_ESumo -> scratch/sumo_poster_3d_hero.png (1500x2000 EEVEE AgX)
"""
import bpy
import math
import os
import random
import re
from mathutils import Vector

SOCCER_GLB = r"D:\.EROVOUTIKA_WEB\landing-page\public\robots\e-soccerbot-v1.glb"
MAZE_GLB = r"D:\.EROVOUTIKA_WEB\landing-page\public\robots\e-mazebot-v2.glb"
SUMO_GLB = r"D:\.EROVOUTIKA_WEB\landing-page\public\robots\e-mega-sumo-v1.glb"

BLEND_OUT = r"D:\.EROVOUTIKA_WEB\blender-scripts\erovoutika-posters-studio.blend"
SUMO_RENDER_OUT = r"C:\Users\VillianInGlasses\.gemini\antigravity\brain\f3dde054-5d98-4612-97aa-cf15ae59413d\scratch\sumo_poster_3d_hero.png"
os.makedirs(os.path.dirname(SUMO_RENDER_OUT), exist_ok=True)

FLOOR_RE = re.compile(r"studio_floor", re.IGNORECASE)
ARM_RE = re.compile(r"front_scoop|scoop|arm|claw|prong|hand", re.IGNORECASE)
PLA_RE = re.compile(r"erovoutika_orange_pla", re.IGNORECASE)


def hex_to_linear(hex_str):
    h = hex_str.lstrip("#")
    r, g, b = (int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4))
    def s2l(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (s2l(r), s2l(g), s2l(b), 1.0)


def make_collection(name):
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def link_only_to(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def set_bsdf(mat, names, value):
    if not mat.use_nodes or not mat.node_tree:
        return
    for n in mat.node_tree.nodes:
        if n.type == "BSDF_PRINCIPLED":
            for nm in names:
                if nm in n.inputs:
                    n.inputs[nm].default_value = value
                    return


def make_std_mat(name, hex_color, roughness=0.45, metallic=0.1, emission_hex=None, emission_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    set_bsdf(m, ["Base Color"], hex_to_linear(hex_color))
    set_bsdf(m, ["Roughness"], roughness)
    set_bsdf(m, ["Metallic"], metallic)
    if emission_hex and emission_strength > 0:
        set_bsdf(m, ["Emission Color", "Emission"], hex_to_linear(emission_hex))
        set_bsdf(m, ["Emission Strength"], emission_strength)
    return m


def get_bbox(objs):
    bpy.context.view_layer.update()
    xs, ys, zs = [], [], []
    for o in objs:
        if o.type != "MESH":
            continue
        mw = o.matrix_world
        for c in o.bound_box:
            wc = mw @ Vector(c)
            xs.append(wc.x); ys.append(wc.y); zs.append(wc.z)
    if not xs:
        return Vector((0, 0, 0)), Vector((0, 0, 0))
    return Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs)))


def import_glb_to_collection(glb_path, col, tag, target_horiz_size):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    imported = [o for o in bpy.data.objects if o not in before]
    for o in list(imported):
        if FLOOR_RE.search(o.name):
            imported.remove(o)
            bpy.data.objects.remove(o, do_unlink=True)
    root = bpy.data.objects.new(tag, None)
    col.objects.link(root)
    imp_set = set(imported)
    for o in imported:
        link_only_to(o, col)
        if o.parent is None or o.parent not in imp_set:
            o.parent = root
    bpy.context.view_layer.update()
    bmin, bmax = get_bbox(imported)
    sz = bmax - bmin
    horiz = max(sz.x, sz.y, 0.001)
    s = target_horiz_size / horiz
    root.scale = (s, s, s)
    bpy.context.view_layer.update()
    return root, imported


def place_ground_root(root, imported, loc_xyz, yaw_rad):
    root.rotation_euler = (0.0, 0.0, yaw_rad)
    bpy.context.view_layer.update()
    bmin, bmax = get_bbox(imported)
    cx = (bmin.x + bmax.x) * 0.5
    cy = (bmin.y + bmax.y) * 0.5
    root.location = (
        root.location.x + (loc_xyz[0] - cx),
        root.location.y + (loc_xyz[1] - cy),
        root.location.z + (loc_xyz[2] - bmin.z),
    )
    bpy.context.view_layer.update()


def add_area_light(col, name, loc, target, energy, color_hex, size_x, size_y=None):
    ldata = bpy.data.lights.new(name, type="AREA")
    ldata.energy = energy
    ldata.color = hex_to_linear(color_hex)[:3]
    ldata.shape = "RECTANGLE" if size_y else "SQUARE"
    ldata.size = size_x
    if size_y:
        ldata.size_y = size_y
    lobj = bpy.data.objects.new(name, ldata)
    col.objects.link(lobj)
    lobj.location = loc
    lobj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return lobj


def add_camera(col, name, loc, target, lens=45.0):
    cdata = bpy.data.cameras.new(name)
    cdata.lens = lens
    cobj = bpy.data.objects.new(name, cdata)
    col.objects.link(cobj)
    cobj.location = loc
    cobj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return cobj


# =============================================================================
# STAGE 1: E-ROBOT SOCCER (X = -8.0)
# =============================================================================
def build_soccer_stage(ox=-8.0):
    col = make_collection("01_ESoccer_Poster")
    floor_mat = make_std_mat("Soccer_Floor", "#07101E", roughness=0.22, metallic=0.18)
    line_mat = make_std_mat("Soccer_Line", "#E2E8F0", roughness=0.3, emission_hex="#E2E8F0", emission_strength=0.6)
    rail_blue = make_std_mat("Soccer_Rail_Blue", "#0EA5E9", roughness=0.2, emission_hex="#0EA5E9", emission_strength=3.5)
    rail_orange = make_std_mat("Soccer_Rail_Orange", "#F05A1A", roughness=0.2, emission_hex="#F05A1A", emission_strength=3.5)

    bpy.ops.mesh.primitive_plane_add(size=5.6, location=(ox, 0.0, 0.0))
    fl = bpy.context.active_object; fl.name = "Soccer_Floor_Plane"; fl.data.materials.append(floor_mat); link_only_to(fl, col)

    # Center circle & halfway line
    bpy.ops.mesh.primitive_torus_add(major_radius=0.58, minor_radius=0.008, major_segments=64, location=(ox, 0.0, 0.003))
    cc = bpy.context.active_object; cc.name = "Soccer_Center_Circle"; cc.data.materials.append(line_mat); link_only_to(cc, col)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(ox, 0.0, 0.002))
    hl = bpy.context.active_object; hl.name = "Soccer_Halfway_Line"; hl.scale = (0.014, 2.2, 0.003); hl.data.materials.append(line_mat); link_only_to(hl, col)

    # Neon horizon rails
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(ox - 0.85, 0.85, 0.24))
    rb = bpy.context.active_object; rb.name = "Soccer_Rail_L"; rb.scale = (1.5, 0.018, 0.018); rb.data.materials.append(rail_blue); link_only_to(rb, col)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(ox + 0.85, 0.85, 0.24))
    ro = bpy.context.active_object; ro.name = "Soccer_Rail_R"; ro.scale = (1.5, 0.018, 0.018); ro.data.materials.append(rail_orange); link_only_to(ro, col)

    # Two real E-SoccerBots
    for tag, body_hex, arm_hex, pos, yaw in [
        ("Soccer_Bot_Blue", "#1D63ED", "#F05A1A", (ox - 0.44, -0.02, 0.0), math.radians(-18)),
        ("Soccer_Bot_Orange", "#F05A1A", "#1D63ED", (ox + 0.44, 0.05, 0.0), math.pi + math.radians(18)),
    ]:
        root, imp = import_glb_to_collection(SOCCER_GLB, col, tag, 0.56)
        b_mat = make_std_mat(f"{tag}_Body", body_hex, roughness=0.34, metallic=0.05)
        a_mat = make_std_mat(f"{tag}_Arm", arm_hex, roughness=0.34, metallic=0.05)
        for o in imp:
            if o.type != "MESH":
                continue
            is_arm = bool(ARM_RE.search(o.name)) or (o.parent and bool(ARM_RE.search(o.parent.name)))
            for idx, m in enumerate(o.data.materials):
                if m and PLA_RE.search(m.name):
                    o.data.materials[idx] = a_mat if is_arm else b_mat
        place_ground_root(root, imp, pos, yaw)

    # Soccer ball
    ball_mat = make_std_mat("Soccer_Ball_Mat", "#F8FAFC", roughness=0.28, metallic=0.05)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=0.108, location=(ox, 0.0, 0.108))
    ball = bpy.context.active_object; ball.name = "Soccer_Ball"; ball.data.materials.append(ball_mat); link_only_to(ball, col)

    add_area_light(col, "Soccer_Key", (ox, -1.8, 2.2), (ox, 0.0, 0.1), 110, "#E0F2FE", 2.0, 1.2)
    add_area_light(col, "Soccer_Rim_L", (ox - 1.8, 1.2, 1.0), (ox, 0.0, 0.1), 85, "#0EA5E9", 1.2)
    add_area_light(col, "Soccer_Rim_R", (ox + 1.8, 1.2, 1.0), (ox, 0.0, 0.1), 95, "#F05A1A", 1.2)
    return add_camera(col, "Cam_01_ESoccer", (ox, -2.82, 1.02), (ox, 0.04, 0.46), 45.0)


# =============================================================================
# STAGE 2: ERO-MAZEBOT LABYRINTH (X = 0.0)
# =============================================================================
def build_mazebot_stage(ox=0.0):
    col = make_collection("02_EMazeBot_Poster")
    floor_mat = make_std_mat("Maze_Floor", "#050B16", roughness=0.25, metallic=0.2)
    wall_mat = make_std_mat("Maze_Wall", "#0D1A2D", roughness=0.45, metallic=0.35)
    sonar_mat = make_std_mat("Maze_Sonar_Ring", "#06B6D4", roughness=0.2, emission_hex="#06B6D4", emission_strength=3.2)
    finish_mat = make_std_mat("Maze_Finish_Glow", "#10B981", roughness=0.2, emission_hex="#10B981", emission_strength=4.5)

    bpy.ops.mesh.primitive_plane_add(size=5.6, location=(ox, 0.0, 0.0))
    fl = bpy.context.active_object; fl.name = "Maze_Floor_Plane"; fl.data.materials.append(floor_mat); link_only_to(fl, col)

    # Tall dark thriller corridor walls
    for wname, loc, scale in [
        ("Maze_Wall_Back", (ox - 0.3, 1.15, 0.42), (2.2, 0.08, 0.84)),
        ("Maze_Wall_Left", (ox - 1.15, 0.2, 0.42), (0.08, 2.0, 0.84)),
        ("Maze_Wall_Right", (ox + 1.15, 0.55, 0.42), (0.08, 1.4, 0.84)),
    ]:
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
        w = bpy.context.active_object; w.name = wname; w.scale = scale; w.data.materials.append(wall_mat); link_only_to(w, col)

    # Ultrasonic sonar rings around MazeBot
    for i, rad in enumerate((0.46, 0.72, 0.98)):
        bpy.ops.mesh.primitive_torus_add(major_radius=rad, minor_radius=0.006, major_segments=64, location=(ox - 0.06, -0.05, 0.006))
        ring = bpy.context.active_object; ring.name = f"Maze_Sonar_{i+1}"; ring.data.materials.append(sonar_mat); link_only_to(ring, col)

    # Green finish goal beacon in distance
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(ox + 0.68, 0.72, 0.015))
    fg = bpy.context.active_object; fg.name = "Maze_Finish_Pad"; fg.scale = (0.42, 0.42, 0.02); fg.data.materials.append(finish_mat); link_only_to(fg, col)

    # Real Ero-MazeBot V2
    root, imp = import_glb_to_collection(MAZE_GLB, col, "MazeBot_Hero", 0.58)
    place_ground_root(root, imp, (ox - 0.06, -0.05, 0.0), math.radians(-28))

    add_area_light(col, "Maze_Key", (ox - 0.4, -1.6, 1.9), (ox, 0.0, 0.12), 95, "#CFFAFE", 1.6, 1.2)
    add_area_light(col, "Maze_Rim_Cyan", (ox - 1.5, 0.8, 0.9), (ox, 0.0, 0.1), 85, "#06B6D4", 1.1)
    add_area_light(col, "Maze_Rim_Green", (ox + 1.2, 1.1, 0.9), (ox + 0.4, 0.5, 0.1), 75, "#10B981", 0.9)
    return add_camera(col, "Cam_02_EMazeBot", (ox, -2.55, 0.96), (ox, 0.08, 0.44), 45.0)


# =============================================================================
# STAGE 3: E-SUMO AUTONOMOUS DOHYO (X = +8.0) — HERO RENDER SOURCE!
# =============================================================================
def build_sumo_stage(ox=8.0):
    col = make_collection("03_ESumo_Poster")

    # Dark reflective arena floor & studio backdrop wall (pure dark obsidian, zero violet)
    studio_floor_mat = make_std_mat("Sumo_Studio_Floor", "#050A14", roughness=0.22, metallic=0.25)
    bpy.ops.mesh.primitive_plane_add(size=9.0, location=(ox, 0.0, 0.0))
    sfl = bpy.context.active_object; sfl.name = "Sumo_Studio_Floor"; sfl.data.materials.append(studio_floor_mat); link_only_to(sfl, col)

    # Curved dark cyclorama backdrop behind Dohyo so upper poster space is deep clean charcoal-navy
    backdrop_mat = make_std_mat("Sumo_Backdrop", "#040812", roughness=0.92, metallic=0.0)
    bpy.ops.mesh.primitive_plane_add(size=10.0, location=(ox, 3.2, 2.5))
    bd = bpy.context.active_object; bd.name = "Sumo_Backdrop"; bd.rotation_euler = (math.radians(90), 0, 0); bd.data.materials.append(backdrop_mat); link_only_to(bd, col)

    # Official Raised Circular Competition Dohyo (1.54m scaled cleanly to 1.02m radius for dramatic hero framing)
    dohyo_r = 1.02
    tawara_inner_r = 0.92
    dohyo_h = 0.085

    # Industrial dark steel base collar
    collar_mat = make_std_mat("Sumo_Collar_Steel", "#0B1324", roughness=0.32, metallic=0.72)
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=dohyo_r + 0.09, depth=0.075, location=(ox, 0.0, 0.0375))
    collar = bpy.context.active_object; collar.name = "Sumo_Dohyo_Collar"; collar.data.materials.append(collar_mat); link_only_to(collar, col)

    # Glowing amber-gold competition perimeter trim ring
    trim_mat = make_std_mat("Sumo_Amber_Trim", "#F59E0B", roughness=0.22, metallic=0.4, emission_hex="#F59E0B", emission_strength=3.8)
    bpy.ops.mesh.primitive_torus_add(major_radius=dohyo_r + 0.025, minor_radius=0.011, major_segments=96, minor_segments=16, location=(ox, 0.0, dohyo_h - 0.008))
    trim = bpy.context.active_object; trim.name = "Sumo_Perimeter_Glow"; trim.data.materials.append(trim_mat); link_only_to(trim, col)

    # Crisp white outer Tawara ring cylinder
    tawara_mat = make_std_mat("Sumo_Tawara_White", "#EEF2F7", roughness=0.35, metallic=0.05, emission_hex="#E2E8F0", emission_strength=0.18)
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=dohyo_r, depth=dohyo_h, location=(ox, 0.0, dohyo_h * 0.5))
    tawara = bpy.context.active_object; tawara.name = "Sumo_Tawara_Ring"; tawara.data.materials.append(tawara_mat); link_only_to(tawara, col)

    # Matte-black scuffed inner Dohyo playing deck
    deck_mat = make_std_mat("Sumo_Deck_MatteBlack", "#0E1219", roughness=0.38, metallic=0.14)
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=tawara_inner_r, depth=dohyo_h + 0.004, location=(ox, 0.0, (dohyo_h + 0.004) * 0.5))
    deck = bpy.context.active_object; deck.name = "Sumo_Dohyo_Deck"; deck.data.materials.append(deck_mat); link_only_to(deck, col)

    # Parallel white Shikiri starting lines + subtle center seam
    shikiri_mat = make_std_mat("Sumo_Shikiri_Line", "#F8FAFC", roughness=0.35, emission_hex="#F8FAFC", emission_strength=0.45)
    seam_mat = make_std_mat("Sumo_Center_Seam", "#334155", roughness=0.4, emission_hex="#64748B", emission_strength=0.15)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(ox, 0.0, dohyo_h + 0.003))
    seam = bpy.context.active_object; seam.name = "Sumo_Center_Seam"; seam.scale = (0.008, tawara_inner_r * 1.92, 0.002); seam.data.materials.append(seam_mat); link_only_to(seam, col)

    for sname, sx in [("Sumo_Shikiri_L", -0.28), ("Sumo_Shikiri_R", 0.28)]:
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(ox + sx, 0.0, dohyo_h + 0.0035))
        sl = bpy.context.active_object; sl.name = sname; sl.scale = (0.022, 0.24, 0.002); sl.data.materials.append(shikiri_mat); link_only_to(sl, col)

    # Two real E-Mega Sumo V1 robots locked in dramatic angled front-blade clash!
    deck_top_z = dohyo_h + 0.002
    sumo_configs = [
        # Left Bot: Amber/Orange chassis + dark gunmetal brushed steel front blade
        ("Sumo_Bot_Amber", "#F05A1A", "#252F3F", (ox - 0.265, -0.02, deck_top_z), math.radians(-82)),
        # Right Bot: Electric Sky Blue chassis + dark titanium steel front blade
        ("Sumo_Bot_Cobalt", "#0EA5E9", "#1E293B", (ox + 0.265, 0.03, deck_top_z), math.radians(98)),
    ]
    for tag, body_hex, blade_hex, pos, yaw in sumo_configs:
        root, imp = import_glb_to_collection(SUMO_GLB, col, tag, 0.50)
        body_mat = make_std_mat(f"{tag}_Chassis_Mat", body_hex, roughness=0.30, metallic=0.12)
        blade_mat = make_std_mat(f"{tag}_Blade_Mat", blade_hex, roughness=0.22, metallic=0.78)
        for o in imp:
            if o.type != "MESH":
                continue
            oname = o.name.lower()
            for idx, m in enumerate(o.data.materials):
                if not m:
                    continue
                mname = m.name.lower()
                if "blade" in oname or "blade" in mname:
                    o.data.materials[idx] = blade_mat
                elif "chassis" in oname or "black_pla" in mname:
                    o.data.materials[idx] = body_mat
        place_ground_root(root, imp, pos, yaw)

    # Realistic Incandescent Metal-Welding Sparks bursting from the front-blade clash at (ox, 0.0, deck_top_z + 0.05)
    spark_hot = make_std_mat("Sumo_Spark_Hot", "#FFFBEB", roughness=0.1, emission_hex="#FEF08A", emission_strength=18.0)
    spark_gold = make_std_mat("Sumo_Spark_Gold", "#F59E0B", roughness=0.1, emission_hex="#F59E0B", emission_strength=12.0)
    spark_orange = make_std_mat("Sumo_Spark_Orange", "#F97316", roughness=0.1, emission_hex="#EA580C", emission_strength=8.5)
    rng = random.Random(42)
    for i in range(34):
        ang = rng.uniform(0, math.tau)
        elev = rng.uniform(0.18, 1.15)
        dist = rng.uniform(0.03, 0.44)
        sx = ox + math.cos(ang) * math.cos(elev) * dist
        sy = 0.01 + math.sin(ang) * math.cos(elev) * dist * 0.7
        sz = deck_top_z + 0.04 + math.sin(elev) * dist
        length = rng.uniform(0.025, 0.095)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sx, sy, sz))
        sp = bpy.context.active_object
        sp.name = f"Sumo_Weld_Spark_{i+1:02d}"
        sp.scale = (0.0035, 0.0035, length)
        vel = Vector((sx - ox, sy - 0.01, sz - (deck_top_z + 0.02)))
        if vel.length > 1e-4:
            sp.rotation_euler = vel.to_track_quat("Z", "Y").to_euler()
        sp.data.materials.append(spark_hot if dist < 0.14 else (spark_gold if dist < 0.28 else spark_orange))
        link_only_to(sp, col)

    # Clash incandescent point flash between the two front blades
    clash_ldata = bpy.data.lights.new("Sumo_Clash_Flash", type="POINT")
    clash_ldata.energy = 18.0
    clash_ldata.color = hex_to_linear("#FDE68A")[:3]
    clash_ldata.shadow_soft_size = 0.04
    clash_lobj = bpy.data.objects.new("Sumo_Clash_Flash", clash_ldata)
    col.objects.link(clash_lobj)
    clash_lobj.location = (ox, -0.02, deck_top_z + 0.09)

    # Dramatic 3-point + dual rim studio lighting (Amber-Gold Left + Electric Cyan Right + Crisp Overhead Key)
    add_area_light(col, "Sumo_Key_Top", (ox, -1.55, 2.35), (ox, 0.0, 0.12), 135, "#FFF7ED", 2.2, 1.4)
    add_area_light(col, "Sumo_Rim_Amber", (ox - 1.95, 1.15, 1.05), (ox - 0.1, 0.0, 0.12), 145, "#F59E0B", 1.4, 0.9)
    add_area_light(col, "Sumo_Rim_Cyan", (ox + 1.95, 1.15, 1.05), (ox + 0.1, 0.0, 0.12), 130, "#0EA5E9", 1.4, 0.9)
    add_area_light(col, "Sumo_Front_Fill", (ox, -2.35, 0.55), (ox, 0.0, 0.14), 38, "#E2E8F0", 2.4, 0.6)

    # Subtle glowing side horizon accent bars (matches Soccer & MazeBot visual family!)
    bar_amber = make_std_mat("Sumo_Horizon_Amber", "#F59E0B", roughness=0.2, emission_hex="#F59E0B", emission_strength=3.2)
    bar_cyan = make_std_mat("Sumo_Horizon_Cyan", "#0EA5E9", roughness=0.2, emission_hex="#0EA5E9", emission_strength=3.2)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(ox - 0.88, 1.25, 0.28))
    b1 = bpy.context.active_object; b1.name = "Sumo_Bar_L"; b1.scale = (1.3, 0.012, 0.012); b1.data.materials.append(bar_amber); link_only_to(b1, col)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(ox + 0.88, 1.25, 0.28))
    b2 = bpy.context.active_object; b2.name = "Sumo_Bar_R"; b2.scale = (1.3, 0.012, 0.012); b2.data.materials.append(bar_cyan); link_only_to(b2, col)

    return add_camera(col, "Cam_03_ESumo", (ox, -2.75, 1.18), (ox, 0.02, 0.46), 46.0)


def setup_world_and_render():
    scene = bpy.context.scene
    scene.name = "Erovoutika_3_Posters_Studio"

    world = bpy.data.worlds.new("Erovoutika_Dark_Studio")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = hex_to_linear("#040812")
        bg.inputs["Strength"].default_value = 0.25

    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        try:
            scene.render.engine = eng
            break
        except Exception:
            continue
    try:
        scene.eevee.taa_render_samples = 64
    except Exception:
        pass
    try:
        scene.eevee.use_raytracing = True
    except Exception:
        pass
    try:
        scene.eevee.use_shadows = True
    except Exception:
        pass

    scene.render.resolution_x = 1500
    scene.render.resolution_y = 2000
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = SUMO_RENDER_OUT

    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = 0.28


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_world_and_render()

    cam_soccer = build_soccer_stage(-8.0)
    cam_maze = build_mazebot_stage(0.0)
    cam_sumo = build_sumo_stage(8.0)

    # Overview camera framing all 3 poster stages together when opened in Blender
    overview_col = make_collection("00_Overview_Camera")
    add_camera(overview_col, "Cam_00_All_3_Overview", (0.0, -16.5, 5.2), (0.0, 0.0, 0.4), 35.0)

    # Set Cam_03_ESumo as active camera for rendering the new E-Sumo 3D poster plate
    bpy.context.scene.camera = cam_sumo

    # Pack external resources if any & save combined studio .blend file
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print("SAVED_COMBINED_BLEND:", BLEND_OUT)

    # Render the E-Sumo 3D studio plate
    bpy.ops.render.render(write_still=True)
    print("RENDERED_SUMO_PLATE:", SUMO_RENDER_OUT)


if __name__ == "__main__":
    main()
