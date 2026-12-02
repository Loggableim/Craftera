#!/usr/bin/env python3
"""Generate modular bunker cutaway room scenes (Godot 4.x .tscn)."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ROOMS = ROOT / "scenes" / "rooms"
MATS = ROOT / "materials"

ROOMS.mkdir(parents=True, exist_ok=True)
MATS.mkdir(parents=True, exist_ok=True)


def write(path: Path, text: str) -> None:
    path.write_text(text.replace("\r\n", "\n"), encoding="utf-8")
    print(f"wrote {path.relative_to(ROOT)}")


# --- accent materials ---
write(
    MATS / "warm_emissive.tres",
    """[gd_resource type="StandardMaterial3D" format=3]

[resource]
resource_name = "warm_emissive"
albedo_color = Color(1, 0.78, 0.45, 1)
metallic = 0.1
roughness = 0.55
emission_enabled = true
emission = Color(1, 0.72, 0.35, 1)
emission_energy_multiplier = 1.8
""",
)

write(
    MATS / "water_tank.tres",
    """[gd_resource type="StandardMaterial3D" format=3]

[resource]
resource_name = "water_tank"
albedo_color = Color(0.28, 0.55, 0.72, 1)
metallic = 0.35
roughness = 0.28
emission_enabled = true
emission = Color(0.2, 0.45, 0.65, 1)
emission_energy_multiplier = 0.35
""",
)

write(
    MATS / "plant_grow.tres",
    """[gd_resource type="StandardMaterial3D" format=3]

[resource]
resource_name = "plant_grow"
albedo_color = Color(0.28, 0.55, 0.22, 1)
metallic = 0.0
roughness = 0.75
emission_enabled = true
emission = Color(0.25, 0.7, 0.2, 1)
emission_energy_multiplier = 0.55
""",
)

write(
    MATS / "fabric_bunk.tres",
    """[gd_resource type="StandardMaterial3D" format=3]

[resource]
resource_name = "fabric_bunk"
albedo_color = Color(0.42, 0.34, 0.28, 1)
metallic = 0.0
roughness = 0.92
""",
)

write(
    MATS / "panel_console.tres",
    """[gd_resource type="StandardMaterial3D" format=3]

[resource]
resource_name = "panel_console"
albedo_color = Color(0.12, 0.14, 0.16, 1)
metallic = 0.55
roughness = 0.4
emission_enabled = true
emission = Color(0.35, 0.75, 0.95, 1)
emission_energy_multiplier = 0.9
""",
)

write(
    MATS / "medical_white.tres",
    """[gd_resource type="StandardMaterial3D" format=3]

[resource]
resource_name = "medical_white"
albedo_color = Color(0.86, 0.88, 0.9, 1)
metallic = 0.05
roughness = 0.55
""",
)


# Ext resource ids shared across rooms
EXT = {
    "concrete": ('ExtResource("1_concrete")', 'res://materials/concrete_placeholder.tres', "Material"),
    "steel": ('ExtResource("2_steel")', 'res://materials/steel_placeholder.tres', "Material"),
    "warm": ('ExtResource("3_warm")', 'res://materials/warm_emissive.tres', "Material"),
    "water": ('ExtResource("4_water")', 'res://materials/water_tank.tres', "Material"),
    "plant": ('ExtResource("5_plant")', 'res://materials/plant_grow.tres', "Material"),
    "fabric": ('ExtResource("6_fabric")', 'res://materials/fabric_bunk.tres', "Material"),
    "panel": ('ExtResource("7_panel")', 'res://materials/panel_console.tres', "Material"),
    "medical": ('ExtResource("8_medical")', 'res://materials/medical_white.tres', "Material"),
}


def ext_block(keys):
    lines = []
    id_map = {
        "concrete": "1_concrete",
        "steel": "2_steel",
        "warm": "3_warm",
        "water": "4_water",
        "plant": "5_plant",
        "fabric": "6_fabric",
        "panel": "7_panel",
        "medical": "8_medical",
    }
    for i, k in enumerate(keys, start=1):
        rid = id_map[k]
        path = EXT[k][1]
        typ = EXT[k][2]
        lines.append(f'[ext_resource type="{typ}" path="{path}" id="{rid}"]')
    return "\n".join(lines)


def mat_ref(key: str) -> str:
    id_map = {
        "concrete": "1_concrete",
        "steel": "2_steel",
        "warm": "3_warm",
        "water": "4_water",
        "plant": "5_plant",
        "fabric": "6_fabric",
        "panel": "7_panel",
        "medical": "8_medical",
    }
    return f'ExtResource("{id_map[key]}")'


def shell_nodes(parent=".") -> str:
    """Open-front cutaway shell: floor, ceiling, back, left, right + front lip."""
    # Room envelope ~7x4x6; open toward +Z (camera).
    return f"""
[node name="Shell" type="CSGCombiner3D" parent="{parent}"]

[node name="Floor" type="CSGBox3D" parent="Shell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, -1.9, 0)
size = Vector3(6.9, 0.2, 5.9)
material = {mat_ref("concrete")}

[node name="Ceiling" type="CSGBox3D" parent="Shell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1.9, 0)
size = Vector3(6.9, 0.2, 5.9)
material = {mat_ref("concrete")}

[node name="BackWall" type="CSGBox3D" parent="Shell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, -2.9)
size = Vector3(6.9, 3.8, 0.2)
material = {mat_ref("concrete")}

[node name="LeftWall" type="CSGBox3D" parent="Shell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, -3.35, 0, 0)
size = Vector3(0.2, 3.8, 5.8)
material = {mat_ref("concrete")}

[node name="RightWall" type="CSGBox3D" parent="Shell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 3.35, 0, 0)
size = Vector3(0.2, 3.8, 5.8)
material = {mat_ref("concrete")}

[node name="FrontLip" type="CSGBox3D" parent="Shell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, -1.7, 2.85)
size = Vector3(6.9, 0.35, 0.2)
material = {mat_ref("steel")}

[node name="DoorFrameL" type="CSGBox3D" parent="Shell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, -1.4, -0.2, 2.85)
size = Vector3(0.18, 2.8, 0.18)
material = {mat_ref("steel")}

[node name="DoorFrameR" type="CSGBox3D" parent="Shell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 1.4, -0.2, 2.85)
size = Vector3(0.18, 2.8, 0.18)
material = {mat_ref("steel")}

[node name="DoorHeader" type="CSGBox3D" parent="Shell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1.15, 2.85)
size = Vector3(3.0, 0.18, 0.18)
material = {mat_ref("steel")}
"""


def light_node(parent, color, energy, rang=7.5, y=1.2) -> str:
    return f"""
[node name="RoomLight" type="OmniLight3D" parent="{parent}"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, {y}, 0.4)
light_color = {color}
light_energy = {energy}
omni_range = {rang}
omni_attenuation = 1.2
"""


def mesh_box(name, parent, x, y, z, sx, sy, sz, mat_key, sub_id=None) -> str:
    # Prefer CSG for simplicity when no shared mesh needed
    return f"""
[node name="{name}" type="CSGBox3D" parent="{parent}"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, {x}, {y}, {z})
size = Vector3({sx}, {sy}, {sz})
material = {mat_ref(mat_key)}
"""


def mesh_cyl(name, parent, x, y, z, r, h, mat_key, rot="identity") -> str:
    if rot == "identity":
        xf = f"Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, {x}, {y}, {z})"
    elif rot == "x90":
        # rotate 90 deg around X so cylinder lies horizontal along Z
        xf = f"Transform3D(1, 0, 0, 0, 0, -1, 0, 1, 0, {x}, {y}, {z})"
    elif rot == "z90":
        xf = f"Transform3D(0, -1, 0, 1, 0, 0, 0, 0, 1, {x}, {y}, {z})"
    else:
        xf = rot
    return f"""
[node name="{name}" type="CSGCylinder3D" parent="{parent}"]
transform = {xf}
radius = {r}
height = {h}
sides = 16
material = {mat_ref(mat_key)}
"""


ROOM_DEFS = []


def add_room(node_name, file_stem, mats, light, props_fn):
    ROOM_DEFS.append((node_name, file_stem, mats, light, props_fn))


def props_generator(p):
    return (
        mesh_cyl("GeneratorBody", p, 0, -0.35, -0.6, 1.05, 2.6, "steel")
        + mesh_cyl("GeneratorCap", p, 0, 1.05, -0.6, 0.85, 0.35, "warm")
        + mesh_box("ControlPanel", p, -2.2, -0.4, 0.6, 0.35, 1.4, 1.6, "panel")
        + mesh_box("CableRiser", p, 2.1, 0.2, -1.8, 0.25, 3.0, 0.25, "steel")
        + mesh_box("FloorGrate", p, 0, -1.75, 1.2, 3.5, 0.08, 2.0, "steel")
        + mesh_cyl("ExhaustPipe", p, 2.1, 1.4, -0.2, 0.18, 2.2, "steel", "x90")
    )


def props_water(p):
    return (
        mesh_cyl("TankA", p, -1.6, -0.3, -0.8, 0.9, 2.8, "water")
        + mesh_cyl("TankB", p, 0.3, -0.3, -0.8, 0.9, 2.8, "water")
        + mesh_cyl("TankC", p, 1.9, -0.55, -0.4, 0.65, 2.2, "steel")
        + mesh_cyl("PipeMain", p, 0.1, -1.2, 1.0, 0.12, 4.2, "steel", "z90")
        + mesh_box("FilterUnit", p, -2.3, -0.8, 1.2, 1.2, 1.4, 1.0, "steel")
        + mesh_box("GaugePanel", p, 2.4, 0.2, 1.0, 0.2, 1.0, 1.2, "panel")
    )


def props_vent(p):
    return (
        mesh_box("DuctMain", p, 0, 1.2, -0.5, 5.2, 0.7, 1.4, "steel")
        + mesh_box("DuctDrop", p, -2.0, 0.2, 0.8, 1.2, 2.4, 1.0, "steel")
        + mesh_box("DuctDrop2", p, 2.0, 0.2, 0.8, 1.2, 2.4, 1.0, "steel")
        + mesh_cyl("FanHub", p, 0, 0.1, 1.2, 0.85, 0.35, "steel", "x90")
        + mesh_box("FilterBank", p, 0, -1.2, -1.6, 3.5, 1.0, 1.2, "steel")
        + mesh_box("VentConsole", p, 2.5, -0.5, 1.4, 0.25, 1.2, 1.0, "panel")
    )


def props_storage(p):
    crates = ""
    positions = [
        (-2.2, -1.2, -1.5, 1.2, 1.2, 1.2),
        (-0.8, -1.2, -1.5, 1.2, 1.2, 1.2),
        (0.6, -1.2, -1.5, 1.2, 1.2, 1.2),
        (-2.2, 0.05, -1.5, 1.2, 1.2, 1.2),
        (-0.8, 0.05, -1.5, 1.2, 1.2, 1.2),
        (2.0, -1.35, -0.4, 1.5, 0.9, 2.4),
        (2.0, -0.35, -0.4, 1.5, 0.9, 2.4),
        (-1.5, -1.35, 1.2, 2.0, 0.9, 1.2),
        (0.5, -1.35, 1.2, 1.4, 0.9, 1.2),
    ]
    for i, (x, y, z, sx, sy, sz) in enumerate(positions):
        mat = "steel" if i % 3 else "concrete"
        crates += mesh_box(f"Crate{i}", p, x, y, z, sx, sy, sz, mat)
    crates += mesh_box("ShelfFrame", p, -2.4, 0.4, 1.2, 0.15, 3.0, 2.4, "steel")
    return crates


def props_workshop(p):
    return (
        mesh_box("Workbench", p, -0.5, -1.15, 0.6, 3.6, 1.1, 1.6, "steel")
        + mesh_box("WorkbenchTop", p, -0.5, -0.55, 0.6, 3.7, 0.12, 1.7, "concrete")
        + mesh_box("ToolCabinet", p, 2.3, -0.7, -1.4, 1.2, 2.2, 1.4, "steel")
        + mesh_box("ViceBlock", p, 0.8, -0.35, 0.9, 0.5, 0.35, 0.5, "steel")
        + mesh_box("PartsBin", p, -2.4, -1.35, -1.5, 1.0, 0.9, 1.2, "concrete")
        + mesh_box("WallRack", p, -2.8, 0.4, -1.0, 0.2, 1.8, 2.5, "steel")
        + mesh_box("SparksLamp", p, -0.5, 1.35, 0.6, 0.4, 0.15, 0.4, "warm")
    )


def props_dorm(p):
    beds = ""
    for i, x in enumerate([-2.2, -0.4, 1.4]):
        beds += mesh_box(f"BedFrame{i}", p, x, -1.45, -0.8, 1.4, 0.55, 2.4, "steel")
        beds += mesh_box(f"Mattress{i}", p, x, -1.1, -0.8, 1.3, 0.25, 2.2, "fabric")
        beds += mesh_box(f"Pillow{i}", p, x, -0.9, -1.7, 0.55, 0.2, 0.45, "fabric")
        beds += mesh_box(f"UpperBunk{i}", p, x, 0.15, -0.8, 1.4, 0.45, 2.4, "steel")
        beds += mesh_box(f"UpperMat{i}", p, x, 0.45, -0.8, 1.3, 0.22, 2.2, "fabric")
    beds += mesh_box("LockerRow", p, 2.5, -0.4, 0.4, 0.8, 2.6, 3.5, "steel")
    beds += mesh_box("Footlocker", p, -2.2, -1.55, 1.5, 1.2, 0.55, 0.7, "steel")
    return beds


def props_canteen(p):
    out = ""
    for i, z in enumerate([-1.2, 0.4, 1.6]):
        out += mesh_box(f"Table{i}", p, -0.4, -1.05, z, 3.2, 0.7, 0.9, "steel")
        out += mesh_box(f"TableTop{i}", p, -0.4, -0.65, z, 3.3, 0.1, 1.0, "concrete")
        out += mesh_box(f"BenchL{i}", p, -0.4, -1.35, z - 0.85, 3.0, 0.45, 0.4, "fabric")
        out += mesh_box(f"BenchR{i}", p, -0.4, -1.35, z + 0.85, 3.0, 0.45, 0.4, "fabric")
    out += mesh_box("ServingCounter", p, 2.4, -0.9, 0.0, 1.2, 1.6, 4.5, "steel")
    out += mesh_box("WarmTray", p, 2.4, 0.0, 0.0, 1.0, 0.15, 3.5, "warm")
    out += mesh_box("KitchenStack", p, 2.4, 0.7, -1.6, 1.0, 1.5, 1.2, "steel")
    return out


def props_hydro(p):
    out = ""
    for i, x in enumerate([-2.2, -0.7, 0.8, 2.3]):
        out += mesh_box(f"RackFrame{i}", p, x, -0.2, -0.4, 0.9, 3.0, 2.8, "steel")
        for j, y in enumerate([-1.2, -0.2, 0.8]):
            out += mesh_box(f"Tray{i}_{j}", p, x, y, -0.4, 0.75, 0.12, 2.5, "plant")
            out += mesh_box(f"GrowBar{i}_{j}", p, x, y + 0.35, -0.4, 0.7, 0.06, 2.4, "warm")
    out += mesh_cyl("NutrientTank", p, 0, -1.2, 1.8, 0.55, 1.2, "water")
    out += mesh_box("HydroPanel", p, -2.8, 0.3, 1.6, 0.2, 1.4, 1.0, "panel")
    return out


def props_clinic(p):
    return (
        mesh_box("ExamBed", p, -0.8, -1.15, 0.2, 2.4, 0.85, 1.3, "medical")
        + mesh_box("ExamPillow", p, -1.7, -0.65, 0.2, 0.45, 0.2, 0.7, "fabric")
        + mesh_box("MedCabinet", p, 2.3, -0.2, -1.4, 1.3, 2.8, 1.5, "medical")
        + mesh_box("SupplyShelf", p, 2.3, -0.4, 1.2, 1.2, 2.4, 1.4, "steel")
        + mesh_box("IVStand", p, 0.8, -0.4, 1.3, 0.12, 2.4, 0.12, "steel")
        + mesh_box("MonitorArm", p, -2.5, 0.3, -0.5, 0.25, 1.6, 0.8, "panel")
        + mesh_box("FloorMat", p, -0.8, -1.78, 0.2, 2.6, 0.06, 1.6, "concrete")
        + mesh_box("RedCrossPlate", p, 0, 1.35, -2.7, 0.7, 0.7, 0.08, "warm")
    )


def props_security(p):
    return (
        mesh_box("ConsoleDesk", p, 0, -1.1, 0.8, 4.5, 1.0, 1.6, "steel")
        + mesh_box("ConsoleTop", p, 0, -0.55, 0.8, 4.6, 0.12, 1.7, "panel")
        + mesh_box("ScreenWall", p, 0, 0.6, -2.4, 5.0, 2.0, 0.25, "panel")
        + mesh_box("ScreenA", p, -1.5, 0.6, -2.25, 1.4, 1.0, 0.08, "warm")
        + mesh_box("ScreenB", p, 0.2, 0.6, -2.25, 1.4, 1.0, 0.08, "panel")
        + mesh_box("ScreenC", p, 1.8, 0.6, -2.25, 1.2, 1.0, 0.08, "warm")
        + mesh_box("WeaponLocker", p, 2.6, -0.5, -0.6, 1.0, 2.4, 1.4, "steel")
        + mesh_box("AlertBeacon", p, 0, 1.55, 0.2, 0.35, 0.25, 0.35, "warm")
        + mesh_box("ChairBlock", p, 0, -1.35, 1.7, 0.9, 0.7, 0.7, "fabric")
    )


add_room(
    "room.generator",
    "room_generator",
    ["concrete", "steel", "warm", "panel"],
    ('Color(1, 0.78, 0.45, 1)', 2.4),
    props_generator,
)
add_room(
    "room.water-treatment",
    "room_water_treatment",
    ["concrete", "steel", "water", "panel"],
    ('Color(0.55, 0.78, 0.95, 1)', 2.0),
    props_water,
)
add_room(
    "room.ventilation",
    "room_ventilation",
    ["concrete", "steel", "panel"],
    ('Color(0.7, 0.85, 0.95, 1)', 1.9),
    props_vent,
)
add_room(
    "room.storage",
    "room_storage",
    ["concrete", "steel"],
    ('Color(1, 0.85, 0.7, 1)', 1.7),
    props_storage,
)
add_room(
    "room.workshop",
    "room_workshop",
    ["concrete", "steel", "warm"],
    ('Color(1, 0.8, 0.55, 1)', 2.1),
    props_workshop,
)
add_room(
    "room.dormitory",
    "room_dormitory",
    ["concrete", "steel", "fabric"],
    ('Color(1, 0.82, 0.62, 1)', 1.6),
    props_dorm,
)
add_room(
    "room.canteen",
    "room_canteen",
    ["concrete", "steel", "fabric", "warm"],
    ('Color(1, 0.84, 0.65, 1)', 1.8),
    props_canteen,
)
add_room(
    "room.hydroponics",
    "room_hydroponics",
    ["concrete", "steel", "plant", "warm", "water", "panel"],
    ('Color(0.55, 0.95, 0.55, 1)', 2.2),
    props_hydro,
)
add_room(
    "room.clinic",
    "room_clinic",
    ["concrete", "steel", "medical", "fabric", "panel", "warm"],
    ('Color(0.9, 0.92, 1, 1)', 2.0),
    props_clinic,
)
add_room(
    "room.security",
    "room_security",
    ["concrete", "steel", "panel", "warm", "fabric"],
    ('Color(1, 0.75, 0.4, 1)', 2.0),
    props_security,
)


for node_name, stem, mats, light, props_fn in ROOM_DEFS:
    color, energy = light
    # Ensure concrete+steel always present for shell
    mat_keys = []
    for k in ["concrete", "steel", "warm", "water", "plant", "fabric", "panel", "medical"]:
        if k in mats or k in ("concrete", "steel"):
            if k not in mat_keys and (k in mats or k in ("concrete", "steel")):
                mat_keys.append(k)
    # rebuild properly
    mat_keys = ["concrete", "steel"]
    for k in mats:
        if k not in mat_keys:
            mat_keys.append(k)

    load_steps = len(mat_keys) + 1
    body = f"""[gd_scene load_steps={load_steps} format=3]

{ext_block(mat_keys)}

[node name="{node_name}" type="Node3D"]
{shell_nodes(".")}
[node name="Props" type="Node3D" parent="."]
{props_fn("Props")}
{light_node(".", color, energy)}
"""
    write(ROOMS / f"{stem}.tscn", body)


# --- bunker_cutaway.tscn ---
room_ext = []
room_nodes = []
placements = [
    ("room_generator", "room.generator", -18, 2, 0),
    ("room_water_treatment", "room.water-treatment", -10, 2, 0),
    ("room_ventilation", "room.ventilation", -2, 2, 0),
    ("room_storage", "room.storage", 6, 2, 0),
    ("room_workshop", "room.workshop", 14, 2, 0),
    ("room_dormitory", "room.dormitory", -18, 7.2, 0),
    ("room_canteen", "room.canteen", -10, 7.2, 0),
    ("room_hydroponics", "room.hydroponics", -2, 7.2, 0),
    ("room_clinic", "room.clinic", 6, 7.2, 0),
    ("room_security", "room.security", 14, 7.2, 0),
]

for i, (stem, _nid, _x, _y, _z) in enumerate(placements, start=12):
    rid = f"{i}_room"
    room_ext.append(
        f'[ext_resource type="PackedScene" path="res://scenes/rooms/{stem}.tscn" id="{rid}"]'
    )

for i, (stem, nid, x, y, z) in enumerate(placements, start=12):
    rid = f"{i}_room"
    # Instance keeps the room id as the node name for overlay clarity
    room_nodes.append(
        f"""
[node name="{nid}" parent="BunkerShell/Rooms" instance=ExtResource("{rid}")]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, {x}, {y}, {z})
""".rstrip()
    )

cutaway = f"""[gd_scene load_steps=25 format=3]

[ext_resource type="Script" path="res://scripts/presentation_root.gd" id="1_root"]
[ext_resource type="Script" path="res://scripts/bunker_camera.gd" id="2_cam"]
[ext_resource type="PackedScene" path="res://scenes/hud.tscn" id="3_hud"]
[ext_resource type="Environment" path="res://environments/bunker_env.tres" id="4_env"]
[ext_resource type="Material" path="res://materials/concrete_placeholder.tres" id="5_concrete"]
[ext_resource type="Material" path="res://materials/steel_placeholder.tres" id="6_steel"]
[ext_resource type="Material" path="res://materials/rock_placeholder.tres" id="7_rock"]
[ext_resource type="PackedScene" path="res://scenes/network_overlay.tscn" id="8_overlay"]
[ext_resource type="PackedScene" path="res://scenes/flow_chrome.tscn" id="9_flow"]
[ext_resource type="Script" path="res://scripts/host_report_stub.gd" id="10_report"]
[ext_resource type="Script" path="res://scripts/scavenge_demo_launch.gd" id="11_scavenge"]
{chr(10).join(room_ext)}

[sub_resource type="BoxMesh" id="BoxMesh_cable"]
size = Vector3(22, 0.12, 0.18)

[sub_resource type="CylinderMesh" id="CylinderMesh_pipe"]
top_radius = 0.12
bottom_radius = 0.12
height = 20.0

[node name="BunkerCutaway" type="Node3D"]
script = ExtResource("1_root")

[node name="WorldEnvironment" type="WorldEnvironment" parent="."]
environment = ExtResource("4_env")

[node name="WarmKeyLight" type="DirectionalLight3D" parent="."]
transform = Transform3D(0.866025, -0.353553, 0.353553, 0, 0.707107, 0.707107, -0.5, -0.612372, 0.612372, 6, 16, 10)
light_color = Color(1, 0.86, 0.7, 1)
light_energy = 1.15
shadow_enabled = true

[node name="FillLight" type="OmniLight3D" parent="."]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 6, 8)
light_color = Color(1, 0.82, 0.62, 1)
light_energy = 2.4
omni_range = 28.0

[node name="CameraRig" type="Node3D" parent="."]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 32)
script = ExtResource("2_cam")

[node name="Camera3D" type="Camera3D" parent="CameraRig"]
projection = 1
current = true
size = 24.0
near = 0.05
far = 400.0

[node name="BunkerShell" type="Node3D" parent="."]

[node name="SurfaceLandscape" type="CSGBox3D" parent="BunkerShell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 13.5, 0)
size = Vector3(56, 3, 18)
material = ExtResource("7_rock")

[node name="RockOverburden" type="CSGBox3D" parent="BunkerShell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 11.2, -6)
size = Vector3(56, 2, 6)
material = ExtResource("7_rock")

[node name="SteelFrame" type="CSGBox3D" parent="BunkerShell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 4.6, -3.6)
size = Vector3(48, 10.2, 0.3)
material = ExtResource("6_steel")

[node name="Corridor" type="CSGBox3D" parent="BunkerShell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 4.4, 0)
size = Vector3(46, 1.2, 3.2)
material = ExtResource("5_concrete")

[node name="CorridorDeckLower" type="CSGBox3D" parent="BunkerShell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0.05, 2.4)
size = Vector3(46, 0.15, 1.6)
material = ExtResource("5_concrete")

[node name="CorridorDeckUpper" type="CSGBox3D" parent="BunkerShell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 5.15, 2.4)
size = Vector3(46, 0.15, 1.6)
material = ExtResource("5_concrete")

[node name="CorridorRail" type="CSGBox3D" parent="BunkerShell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1.0, 3.05)
size = Vector3(46, 0.08, 0.08)
material = ExtResource("6_steel")

[node name="CorridorRailUpper" type="CSGBox3D" parent="BunkerShell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 6.1, 3.05)
size = Vector3(46, 0.08, 0.08)
material = ExtResource("6_steel")

[node name="Rooms" type="Node3D" parent="BunkerShell"]
{chr(10).join(room_nodes)}

[node name="CableTray" type="MeshInstance3D" parent="BunkerShell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, -2, 3.2, 2.4)
mesh = SubResource("BoxMesh_cable")
surface_material_override/0 = ExtResource("6_steel")

[node name="WaterPipe" type="MeshInstance3D" parent="BunkerShell"]
transform = Transform3D(0, 0, 1, 0, 1, 0, -1, 0, 0, -2, 1.1, 2.2)
mesh = SubResource("CylinderMesh_pipe")
surface_material_override/0 = ExtResource("6_steel")

[node name="AirDuctRun" type="CSGBox3D" parent="BunkerShell"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, -2, 8.6, 2.0)
size = Vector3(22, 0.45, 0.7)
material = ExtResource("6_steel")

[node name="NetworkOverlay" parent="." instance=ExtResource("8_overlay")]

[node name="HUD" parent="." instance=ExtResource("3_hud")]

; Scene-flow bar. Back opens the crew shell scene. Next stays disabled.
[node name="FlowChrome" parent="." instance=ExtResource("9_flow")]

[node name="HostReportStub" type="CanvasLayer" parent="."]
layer = 15
script = ExtResource("10_report")

[node name="BridgeLabel" type="Label" parent="HostReportStub"]
offset_left = 16.0
offset_top = 16.0
offset_right = 720.0
offset_bottom = 64.0
mouse_filter = 2
autowrap_mode = 3
text = "JS bridge missing. No host report JSON. Not a playable game."

[node name="DesktopDemoRow" type="HBoxContainer" parent="HostReportStub"]
offset_left = 16.0
offset_top = 72.0
offset_right = 520.0
offset_bottom = 120.0
theme_override_constants/separation = 8

[node name="AdvanceButton" type="Button" parent="HostReportStub/DesktopDemoRow"]
custom_minimum_size = Vector2(140, 48)
layout_mode = 2
disabled = true
text = "Advance"
tooltip_text = "Desktop sidecar: advance one kernel tick. Android cannot run the sidecar."

[node name="AcceptCrewButton" type="Button" parent="HostReportStub/DesktopDemoRow"]
custom_minimum_size = Vector2(160, 48)
layout_mode = 2
disabled = true
text = "Accept crew"
tooltip_text = "Desktop sidecar: accept founding crew (mixed) via Node host. Android cannot run the sidecar."

[node name="ScavengeDemo" type="CanvasLayer" parent="."]
layer = 18
script = ExtResource("11_scavenge")

[node name="ScavengeButton" type="Button" parent="ScavengeDemo"]
offset_left = 16.0
offset_top = 128.0
offset_right = 220.0
offset_bottom = 176.0
text = "Scavenge"
tooltip_text = "Opens the Scavenge Sweep presentation demo. Rewards are local HUD text only."
"""

write(ROOT / "scenes" / "bunker_cutaway.tscn", cutaway)
print("done")
