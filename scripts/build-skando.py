"""Build Skando's rigid biped and motion clips as a self-contained glTF binary."""
import json
import math
import struct
from pathlib import Path

data = {
    "asset": {"version": "2.0", "generator": "Kortexa Skando asset builder"},
    "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [],
    "bufferViews": [], "accessors": [], "materials": [], "meshes": [], "animations": [],
}
binary = bytearray()


def accessor(values, shape, component=5126, bounds=False):
    width = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[shape]
    while len(binary) % 4:
        binary.append(0)
    offset = len(binary)
    binary.extend(struct.pack("<" + ("f" if component == 5126 else "H") * len(values), *values))
    view = len(data["bufferViews"])
    data["bufferViews"].append({"buffer": 0, "byteOffset": offset, "byteLength": len(binary) - offset})
    entry = {"bufferView": view, "componentType": component, "count": len(values) // width, "type": shape}
    if bounds:
        entry.update(min=[min(values[i::width]) for i in range(width)], max=[max(values[i::width]) for i in range(width)])
    data["accessors"].append(entry)
    return len(data["accessors"]) - 1


def linear(channel):
    value = channel / 255
    return value / 12.92 if value <= .04045 else ((value + .055) / 1.055) ** 2.4


positions, faces = [], []
for row in range(17):
    theta = math.pi * row / 16
    for column in range(25):
        phi = math.tau * column / 24
        positions.extend((math.sin(theta) * math.cos(phi), math.cos(theta), math.sin(theta) * math.sin(phi)))
for row in range(16):
    for column in range(24):
        a = row * 25 + column
        faces.extend((a, a+1, a+25, a+1, a+26, a+25))

vertices = accessor(positions, "VEC3", bounds=True)
indices = accessor(faces, "SCALAR", 5123)
palette = {
    "skin": ((175, 105, 70), .72, 0),
    "hair": ((37, 24, 32), .66, 0),
    "curl": ((51, 33, 40), .62, 0),
    "beard": ((76, 42, 43), .83, 0),
    "cream": ((246, 232, 205), .84, 0),
    "linen": ((223, 201, 169), .9, 0),
    "gold": ((231, 177, 77), .34, .48),
    "lens": ((38, 47, 69), .35, .1),
    "strap": ((43, 32, 49), .83, 0),
    "eye": ((36, 24, 34), .45, 0),
    "lip": ((118, 58, 56), .75, 0),
}
meshes = {}
for key, (color, rough, metallic) in palette.items():
    index = len(data["materials"])
    data["materials"].append({"name": key, "pbrMetallicRoughness": {
        "baseColorFactor": [*(linear(c) for c in color), 1], "roughnessFactor": rough, "metallicFactor": metallic,
    }})
    meshes[key] = len(data["meshes"])
    data["meshes"].append({"primitives": [{"attributes": {"POSITION": vertices, "NORMAL": vertices},
                                           "indices": indices, "material": index}]})


def quaternion(angles):
    x, y, z = (math.radians(angle) / 2 for angle in angles)
    a, b, c = math.cos(x), math.cos(y), math.cos(z)
    d, e, f = math.sin(x), math.sin(y), math.sin(z)
    return (d*b*c+a*e*f, a*e*c-d*b*f, a*b*f+d*e*c, a*b*c-d*e*f)


def node(name, parent=None, pos=(0, 0, 0), size=None, material=None, angles=None):
    result = len(data["nodes"])
    entry = {"name": name, "translation": pos}
    if size:
        entry["scale"] = size
    if material:
        entry["mesh"] = meshes[material]
    if angles:
        entry["rotation"] = quaternion(angles)
    data["nodes"].append(entry)
    if parent is not None:
        data["nodes"][parent].setdefault("children", []).append(result)
    return result


def part(name, parent, pos, size, material, angles=None):
    return node(name, parent, pos, size, material, angles)


root = node("Root")
hips = node("Hips", root, (0, 1.02, 0))
spine = node("Spine", hips, (0, .19, 0))
chest = node("Chest", spine, (0, .31, 0))
head = node("Head", chest, (0, .43, 0))
part("Linen trousers", hips, (0, .02, 0), (.36, .25, .23), "linen")
part("Cream shirt", spine, (0, .2, 0), (.42, .46, .255), "cream")
part("Open neckline", chest, (0, .16, .229), (.188, .237, .044), "skin")
for side in (-1, 1):
    part("Folded collar", chest, (side*.148, .22, .254), (.089, .173, .043), "cream", (0, 0, -side*26))
    for index in range(7):
        part("Chain link", chest, (side*(.126-.016*index), .235-.026*index, .274), (.014, .017, .012), "gold")
for index in range(3):
    part("Shirt button", spine, (.034, .21-.10*index, .254-.012*index), (.016, .02, .014), "linen")
part("Pendant", chest, (0, .054, .29), (.036, .042, .02), "gold")
part("Neck", chest, (0, .323, 0), (.181, .19, .164), "skin")
part("Face", head, (0, .445, .05), (.58, .57, .455), "skin")
part("Sculpted jaw", head, (0, .255, .12), (.462, .331, .382), "skin")
part("Light beard", head, (0, .147, .247), (.327, .158, .245), "beard")
part("Chin", head, (0, .155, .371), (.238, .116, .13), "skin")
part("Smile", head, (0, .244, .474), (.145, .027, .023), "lip", (0, 0, 5))
part("Nose", head, (0, .365, .502), (.105, .11, .101), "skin")
part("Dark swept hair", head, (0, .643, -.101), (.602, .43, .434), "hair", (0, 0, -9))
for index in range(17):
    angle = index * math.tau / 17
    x, z = math.cos(angle), math.sin(angle)
    part(f"Curl {index+1}", head, (.49*x, .737 + .13*max(0, z) + .07*(index%2), .37*z-.055),
         (.174+.026*(index%3), .177+.014*(index%4), .176), "hair" if index%3 else "curl",
         (12, 0, -32*x))
for index in range(6):
    part(f"Crown curl {index+1}", head, (-.37+index*.139, .996-.021*index, .163-.015*(index%2)),
         (.169, .162, .205), "curl" if index in (0, 3) else "hair", (4, 0, -28))
for side in (-1, 1):
    part("Ear", head, (side*.549, .373, .041), (.107, .157, .111), "skin")
    part("Eye", head, (side*.21, .451, .472), (.054, .077, .025), "eye")
    part("Brow", head, (side*.212, .557, .461), (.117, .036, .029), "hair", (0, 0, side*8))
    part("Mustache", head, (side*.073, .284, .478), (.102, .034, .03), "beard", (0, 0, -side*18))

glasses = node("Aviators", head, (0, .449, .485))
for side in (-1, 1):
    part("Gold aviator frame", glasses, (side*.206, -.025, .027), (.205, .154, .051), "gold", (0, side*10, side*11))
    part("Smoked lens", glasses, (side*.206, -.025, .044), (.184, .135, .048), "lens", (0, side*10, side*11))
    part("Temple arm", glasses, (side*.435, .034, -.159), (.016, .019, .225), "gold", (0, side*-13, 0))
part("Bridge", glasses, (0, .053, .045), (.112, .017, .029), "gold")

arms, elbows, hands, legs, knees, feet = [], [], [], [], [], []
for side in (-1, 1):
    shoulder = node(f"Shoulder {side}", chest, (side*.354, .152, .005))
    elbow = node(f"Elbow {side}", shoulder, (side*.107, -.26, 0))
    wrist = node(f"Wrist {side}", elbow, (side*.042, -.26, .028))
    part("Rolled sleeve", shoulder, (side*.067, -.112, -.005), (.145, .236, .154), "cream", (0, 0, side*20))
    part("Sleeve cuff", elbow, (0, .04, 0), (.114, .063, .125), "linen")
    part("Forearm", elbow, (side*.015, -.127, .016), (.095, .165, .104), "skin")
    part("Hand", wrist, (0, -.054, 0), (.092, .103, .076), "skin")
    part("Thumb", wrist, (-side*.067, -.021, .044), (.037, .058, .038), "skin")
    if side < 0:
        part("Watch strap", wrist, (0, .04, 0), (.094, .042, .096), "strap")
        part("Watch face", wrist, (0, .045, .086), (.067, .052, .032), "gold")
        part("Watch dial", wrist, (0, .046, .108), (.049, .037, .02), "lens")
    arms.append(shoulder)
    elbows.append(elbow)
    hands.append(wrist)
    leg = node(f"Thigh {side}", hips, (side*.182, -.06, 0))
    knee = node(f"Knee {side}", leg, (0, -.39, 0))
    foot = node(f"Ankle {side}", knee, (0, -.39, .012))
    part("Upper trousers", leg, (0, -.183, .005), (.182, .257, .17), "linen")
    part("Lower trousers", knee, (0, -.165, .014), (.158, .244, .158), "linen")
    part("Cream shoe", foot, (0, -.054, .083), (.173, .115, .225), "cream")
    legs.append(leg)
    knees.append(knee)
    feet.append(foot)


def motion(name, duration, tracks):
    clip = {"name": name, "samplers": [], "channels": []}
    for joint, property_name, frames in tracks:
        times = accessor([t * duration for t, _ in frames], "SCALAR", bounds=True)
        values = [number for _, value in frames for number in (quaternion(value) if property_name == "rotation" else value)]
        output = accessor(values, "VEC4" if property_name == "rotation" else "VEC3")
        clip["channels"].append({"sampler": len(clip["samplers"]), "target": {"node": joint, "path": property_name}})
        clip["samplers"].append({"input": times, "output": output, "interpolation": "LINEAR"})
    data["animations"].append(clip)


def rotate(joint, *poses):
    return pose_track(joint, "rotation", poses)


def move(joint, *poses):
    return pose_track(joint, "translation", poses)


def pose_track(joint, path, poses):
    return (joint, path, [(index / (len(poses)-1), pose) for index, pose in enumerate(poses)])


zero = (0, 0, 0)
motion("idle", 3.8, [rotate(spine, (0, 0, -3), (3, 0, 3), (0, 0, -3)),
                     rotate(head, (0, -10, 1), (-1, 7, -1), (0, -10, 1))])
motion("walking", .86, [
    rotate(legs[0], (27, 0, 0), zero, (-28, 0, 0), zero, (27, 0, 0)),
    rotate(legs[1], (-28, 0, 0), zero, (27, 0, 0), zero, (-28, 0, 0)),
    rotate(knees[0], (0, 0, 0), (27, 0, 0), (12, 0, 0), zero, zero),
    rotate(knees[1], (12, 0, 0), zero, zero, (27, 0, 0), (12, 0, 0)),
    rotate(arms[0], (-23, 0, 0), (23, 0, 0), (-23, 0, 0)),
    rotate(arms[1], (23, 0, 0), (-23, 0, 0), (23, 0, 0)),
])
motion("sitting", 3.4, [
    move(hips, (0, .67, 0), (0, .685, 0), (0, .67, 0)),
    rotate(legs[0], (-94, 0, -13), (-94, 0, -13)),
    rotate(knees[0], (92, 0, 0), (92, 0, 0)),
    rotate(legs[1], (-58, 0, 22), (-58, 0, 22)),
    rotate(knees[1], (78, 0, 0), (78, 0, 0)),
    rotate(elbows[0], (-68, 0, 0), (-68, 0, 0)),
    rotate(arms[1], (-24, 0, 23), (-24, 0, 23)),
    rotate(head, (1, -16, -4), (2, -8, -2), (1, -16, -4)),
])
motion("thinking", 1.6, [
    rotate(head, (-4, 5, -9), (2, 15, -8), (-4, 5, -9)),
    rotate(arms[1], (-66, -12, -32), (-66, -12, -32)),
    rotate(elbows[1], (-104, -8, -24), (-97, -8, -24), (-104, -8, -24)),
])
motion("listening", 2.1, [
    rotate(spine, (8, 0, -6), (12, 0, -7), (8, 0, -6)),
    rotate(head, (-8, -13, 13), (-8, 5, 12), (-8, -13, 13)),
    rotate(arms[0], (-75, -11, -37), (-75, -11, -37)),
    rotate(elbows[0], (-84, 0, 14), (-84, 0, 14)),
])
motion("greeting", 1.35, [
    move(root, zero, (0, .15, 0), zero, zero),
    rotate(arms[1], zero, (-12, 0, 122), (-10, 0, 128), zero),
    rotate(elbows[1], zero, (-18, 0, 8), (-12, 0, -23), zero),
    rotate(head, zero, (-4, -10, -9), (-3, 10, 3), zero),
])
off = (0.34, -.23, .35)
on = (0, .449, .485)
motion("sunglasses-off", 1.15, [
    move(glasses, on, on, (.16, .79, .64), off, off),
    rotate(glasses, zero, zero, (0, 12, 18), (72, 0, -28), (72, 0, -28)),
    rotate(arms[1], zero, (-91, -12, -22), (-74, 0, -34), (-31, 0, -37), zero),
    rotate(elbows[1], zero, (-91, 0, -18), (-110, 0, -25), (-48, 0, -18), zero),
])
motion("sunglasses-on", .86, [
    move(glasses, off, (.16, .79, .64), on, on),
    rotate(glasses, (72, 0, -28), (0, 12, 18), zero, zero),
    rotate(arms[1], zero, (-74, 0, -34), (-91, -12, -22), zero),
    rotate(elbows[1], zero, (-110, 0, -25), (-91, 0, -18), zero),
])

# Distinct toy gestures for the original companion's live poses and props.
def gesture(name, duration, head_poses, arm_poses, elbow_poses, side=1, extra=()):
    motion(name, duration, [
        rotate(head, *head_poses),
        rotate(arms[side], *arm_poses),
        rotate(elbows[side], *elbow_poses),
        *extra,
    ])


gesture("typing", .74, ((12, 0, 0), (14, 2, 0), (12, 0, 0)),
        ((-38, 0, 12), (-44, 0, 12), (-38, 0, 12)),
        ((-63, 0, 0), (-51, 0, 0), (-63, 0, 0)), extra=(
            rotate(arms[0], (-44, 0, -12), (-38, 0, -12), (-44, 0, -12)),
            rotate(elbows[0], (-51, 0, 0), (-63, 0, 0), (-51, 0, 0)),
        ))
gesture("scan", 1.4, ((4, -25, 0), (1, 25, 0), (4, -25, 0)),
        (zero, (-47, 0, 42), zero), (zero, (-28, 0, 0), zero))
gesture("alert", 1, (zero, (-12, 0, 9), zero),
        (zero, (-40, 0, 35), zero), (zero, (-47, 0, 0), zero))
gesture("reach", 1.1, (zero, (6, 16, -7), zero),
        (zero, (-75, -10, 15), zero), (zero, (-8, 0, 0), zero))
gesture("held", .8, ((-5, -6, 6), (2, 8, -5), (-5, -6, 6)),
        ((-20, 0, 26), (-8, 0, 43), (-20, 0, 26)), (zero, (-25, 0, 0), zero),
        extra=(rotate(arms[0], (-18, 0, -33), (-6, 0, -47), (-18, 0, -33)),))
gesture("land", .65, (zero, (14, 0, 4), zero),
        (zero, (-28, 0, 21), zero), (zero, (-28, 0, 0), zero), extra=(
            move(hips, (0, 1.02, 0), (0, .85, 0), (0, 1.02, 0)),
            rotate(knees[0], zero, (25, 0, 0), zero), rotate(knees[1], zero, (25, 0, 0), zero),
        ))
gesture("drink", 2, ((1, 0, 0), (-9, 0, 5), (1, 0, 0)),
        ((-12, 0, 5), (-62, 0, 12), (-12, 0, 5)),
        ((-64, 0, 0), (-114, 0, 0), (-64, 0, 0)))
gesture("read", 2.1, ((17, -9, 0), (21, 10, -3), (17, -9, 0)),
        ((-48, 0, 12), (-53, 0, 13), (-48, 0, 12)),
        ((-58, 0, -18), (-60, 0, -16), (-58, 0, -18)))
gesture("nap", 3, ((15, 0, 23), (20, 0, 25), (15, 0, 23)),
        ((-8, 0, 12), (-8, 0, 12)), (zero, zero),
        extra=(rotate(spine, (12, 0, 8), (16, 0, 8), (12, 0, 8)),))
gesture("stretch", 1.6, (zero, (-15, 0, -5), zero),
        (zero, (0, 0, 144), zero), (zero, (-25, 0, 0), zero),
        extra=(rotate(arms[0], zero, (0, 0, -144), zero),))
gesture("bow", 1.1, (zero, (16, 0, 2), zero),
        (zero, (-32, 0, -12), zero), (zero, (-43, 0, 12), zero),
        extra=(rotate(spine, zero, (29, 0, 0), zero),))
gesture("high-five", 1.1, (zero, (-5, 0, 8), zero),
        (zero, (-109, 0, 48), zero), (zero, (-28, 0, 0), zero))
gesture("watch", 1.7, (zero, (19, -19, -7), zero),
        (zero, (-34, 0, 17), zero), (zero, (-99, 0, 26), zero), side=0)
gesture("juggle", 1.2, ((0, -18, 0), (-10, 12, 0), (0, -18, 0)),
        ((-21, 0, 21), (-68, 0, 29), (-21, 0, 21)),
        ((-77, 0, 0), (-47, 0, 0), (-77, 0, 0)),
        extra=(rotate(arms[0], (-65, 0, -22), (-22, 0, -23), (-65, 0, -22)),))
motion("spin", 1.02, [rotate(root, zero, (0, 90, 0), (0, 180, 0), (0, 270, 0), (0, 360, 0))])

while len(binary) % 4:
    binary.append(0)
data["buffers"] = [{"byteLength": len(binary)}]
document = json.dumps(data, separators=(",", ":")).encode()
document += b" " * (-len(document) % 4)
glb = struct.pack("<4sII", b"glTF", 2, 28 + len(document) + len(binary))
glb += struct.pack("<I4s", len(document), b"JSON") + document
glb += struct.pack("<I4s", len(binary), b"BIN\0") + binary
target = Path(__file__).resolve().parents[1] / "frontend/public/mascots/skando.glb"
target.write_bytes(glb)
print(f"Wrote {target.name} ({len(glb):,} bytes)")
