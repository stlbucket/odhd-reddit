"""The four who come to the gate for their sheep: Mary, Bo, Red and Mod.

Standalone Blender script (bpy only, no kit): low-poly, flat-shaded figures in the style of
the Dude (Art/Generators/handler), built facing +X with their feet at the origin, one mesh per
colour under a root empty, exported as .glb (+Y up) with plain material colours and no textures.

Run:  Blender -b --python Art/Generators/gate_friends/build.py -- <out_dir> [preview_dir]
Writes <out_dir>/<Name>/<Name>.glb for each; with preview_dir, a PNG of each as well.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

# Art/palette.toml's where one fits (the Dude's robe, trim, skin, crook, boot), the rest picked for these four.
C = {
    "skin": "#e0b090", "crook": "#c8a66a", "robe": "#b9a27c", "robe_trim": "#8c7652", "boot": "#5a4030",
    "eye": "#2b2622", "eye_blue": "#2f7fd6", "white": "#f4f2ea", "black": "#1d1d22",
    "mary_blue": "#4f86d9", "mary_hair": "#7a5236", "bo_blond": "#f0d264", "bo_sash": "#8fb8e8",
    "red_hair": "#c2401c", "red_jacket": "#c4242b", "red_pants": "#7a5234", "mod_hair": "#e0964a", "gold": "#e2b54a",
}


def lin(h):
    h = h.lstrip("#")
    out = []
    for i in (0, 2, 4):
        v = int(h[i:i + 2], 16) / 255
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return out + [1.0]


class Figure:
    def __init__(self, name):
        self.name = name
        self.bm = {}

    def _bm(self, color):
        if color not in self.bm:
            self.bm[color] = bmesh.new()
        return self.bm[color]

    def box(self, color, size, loc, base=True, taper=1.0):
        """A box `size` (x, y, z) at `loc`: on its base when `base`, else centred. `taper` scales the top face."""
        bm = self._bm(color)
        z = loc[2] + (size[2] / 2 if base else 0)
        r = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((loc[0], loc[1], z)) @ Matrix.Diagonal((*size, 1)))
        if taper != 1.0:
            for v in r["verts"]:
                if v.co.z > z:
                    v.co.x = loc[0] + (v.co.x - loc[0]) * taper
                    v.co.y = loc[1] + (v.co.y - loc[1]) * taper

    def cone(self, color, r0, r1, z0, z1, segs=8, sy=1.0, loc=(0, 0), sx=1.0):
        """A frustum about +Z from radius r0 at z0 to r1 at z1, squashed by (sx, sy)."""
        bm = self._bm(color)
        m = Matrix.Translation((loc[0], loc[1], (z0 + z1) / 2)) @ Matrix.Diagonal((sx, sy, 1, 1)) @ Matrix.Rotation(math.pi / segs, 4, "Z")
        bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r0, radius2=r1, depth=z1 - z0, matrix=m)

    def tube(self, color, pts, r, segs=6):
        """Straight tubes of radius r through `pts`."""
        bm = self._bm(color)
        for a, b in zip(pts, pts[1:]):
            a, b = Vector(a), Vector(b)
            d = b - a
            rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
            bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r, radius2=r, depth=d.length + r * 0.6,
                                  matrix=Matrix.Translation((a + b) / 2) @ rot)

    def crook(self, x, y, height, r=0.026, hook=0.09):
        top = height - hook - r
        pts = [(x, y, 0.0), (x, y, top)]
        for i in range(1, 8):
            a = math.radians(180 - i * 200 / 7)
            pts.append((x + hook + hook * math.cos(a), y, top + hook * math.sin(a)))
        self.tube("crook", pts, r, segs=5)

    def head(self, z0, hs, eye="eye"):
        """Skin block with a nose and two eyes; returns (depth, front x)."""
        hd = hs * 0.92
        self.box("skin", (hd, hs * 0.86, hs), (0.01, 0, z0))
        self.box("skin", (0.035, 0.04, 0.045), (hd / 2 + 0.02, 0, z0 + hs * 0.36), base=False)
        fx = 0.01 + hd / 2
        for side in (-1, 1):
            self.box(eye, (0.016, hs * 0.16, hs * 0.16), (fx + 0.002, side * hs * 0.2, z0 + hs * 0.56), base=False)
        return hd, fx

    def finish(self):
        root = bpy.data.objects.new(self.name, None)
        bpy.context.scene.collection.objects.link(root)
        for color, bm in self.bm.items():
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            me = bpy.data.meshes.new(f"{self.name}_{color}")
            bm.to_mesh(me)
            bm.free()
            mat = bpy.data.materials.get(color)
            if not mat:
                mat = bpy.data.materials.new(color)
                mat.use_nodes = True
                bsdf = mat.node_tree.nodes.get("Principled BSDF")
                bsdf.inputs["Base Color"].default_value = lin(C[color])
                bsdf.inputs["Roughness"].default_value = 0.85
                mat.diffuse_color = lin(C[color])
            me.materials.append(mat)
            ob = bpy.data.objects.new(f"{self.name}_{color}", me)
            ob.parent = root
            bpy.context.scene.collection.objects.link(ob)
        return root


def mary():
    """A little girl, 1.25 m: blue dress and bonnet, white collar and stockings, a small crook."""
    f = Figure("Mary")
    for s in (-1, 1):
        f.box("black", (0.15, 0.08, 0.06), (0.03, s * 0.07, 0))
        f.box("white", (0.07, 0.07, 0.36), (0, s * 0.07, 0.05))
    f.cone("mary_blue", 0.30, 0.13, 0.34, 0.72, segs=8)
    f.cone("white", 0.31, 0.30, 0.325, 0.35, segs=8)                       # petticoat edge
    f.box("mary_blue", (0.17, 0.26, 0.22), (0, 0, 0.71))
    f.box("white", (0.19, 0.28, 0.035), (0, 0, 0.9))                        # collar
    f.box("skin", (0.07, 0.07, 0.06), (0, 0, 0.92))
    hs, z0 = 0.27, 0.955
    hd, fx = f.head(z0, hs)
    f.box("mary_hair", (0.03, hs * 0.8, 0.05), (fx - 0.01, 0, z0 + hs * 0.83))   # fringe under the brim
    # bonnet: a hood over the top, back and sides, a brim standing out round the face, a bow under the chin
    f.box("mary_blue", (hd * 0.9, hs * 1.0, hs * 1.02), (-hd * 0.14, 0, z0 + 0.02))
    f.box("mary_blue", (0.045, hs * 1.22, 0.05), (fx - 0.03, 0, z0 + hs * 0.98))
    for s in (-1, 1):
        f.box("mary_blue", (0.045, 0.05, hs * 0.8), (fx - 0.03, s * hs * 0.585, z0 + hs * 0.2))
    f.box("white", (0.03, 0.11, 0.04), (fx - 0.04, 0, z0 - 0.035))
    # arms: short blue sleeves, the right one out to the crook
    cx, cy, gz = 0.2, -0.25, 0.66
    f.tube("mary_blue", [(0, -0.14, 0.88), (0.04, -0.2, 0.76)], 0.045)
    f.tube("skin", [(0.04, -0.2, 0.76), (cx - 0.03, cy, gz)], 0.032)
    f.tube("mary_blue", [(0, 0.14, 0.88), (-0.01, 0.2, 0.75)], 0.045)
    f.tube("skin", [(-0.01, 0.2, 0.75), (0.02, 0.2, 0.58)], 0.032)
    f.box("skin", (0.06, 0.055, 0.065), (cx - 0.01, cy, gz), base=False)
    f.crook(cx, cy, 1.38, r=0.022, hook=0.075)
    return f.finish()


def bo():
    """Tall and slender, 1.95 m: long white dress, blond hair, blue eyes, a tall crook."""
    f = Figure("Bo")
    for s in (-1, 1):
        f.box("boot", (0.2, 0.08, 0.06), (0.06, s * 0.08, 0))
    f.cone("white", 0.36, 0.125, 0.05, 1.18, segs=8, sy=0.92)
    f.cone("bo_sash", 0.135, 0.13, 1.14, 1.22, segs=8, sy=0.95)
    f.box("bo_sash", (0.03, 0.07, 0.3), (-0.12, 0.05, 0.86))                 # the sash's tail at the back
    f.box("white", (0.19, 0.32, 0.42), (0, 0, 1.2), taper=1.06)
    f.box("skin", (0.08, 0.08, 0.08), (0, 0, 1.6))
    hs, z0 = 0.27, 1.66
    hd, fx = f.head(z0, hs, eye="eye_blue")
    # hair: over the top, a fringe, long down the back and in front of each shoulder
    f.box("bo_blond", (hd * 1.06, hs * 0.96, 0.07), (0.0, 0, z0 + hs - 0.03))
    f.box("bo_blond", (0.03, hs * 0.86, 0.06), (fx - 0.005, 0, z0 + hs * 0.8))
    f.box("bo_blond", (hd * 0.5, hs * 0.98, hs * 0.9), (-hd * 0.32, 0, z0 + 0.06))
    f.box("bo_blond", (0.09, hs * 0.9, 0.62), (-0.13, 0, z0 - 0.52), taper=1.0)
    for s in (-1, 1):
        f.box("bo_blond", (0.07, 0.05, 0.5), (0.03, s * hs * 0.46, z0 - 0.3))
    cx, cy, gz = 0.27, -0.3, 1.1
    f.tube("white", [(0, -0.17, 1.56), (0.03, -0.24, 1.3), (cx - 0.05, cy, gz)], 0.045)
    f.tube("white", [(0, 0.17, 1.56), (-0.02, 0.24, 1.28), (0.03, 0.23, 1.02)], 0.045)
    f.box("skin", (0.07, 0.065, 0.08), (cx - 0.01, cy, gz), base=False)
    f.box("skin", (0.065, 0.06, 0.09), (0.04, 0.23, 0.96), base=False)
    f.crook(cx, cy, 2.08)
    return f.finish()


def red():
    """Tall and slender, 1.95 m: red hair, a red riding jacket, brown riding trousers, tall black boots."""
    f = Figure("Red")
    for s in (-1, 1):
        f.box("black", (0.24, 0.1, 0.08), (0.05, s * 0.09, 0))
        f.box("black", (0.115, 0.115, 0.5), (0, s * 0.09, 0.06))             # boots to the knee
        f.box("red_pants", (0.135, 0.135, 0.5), (0, s * 0.09, 0.54), taper=1.1)   # breeches, fuller at the thigh
    f.box("red_jacket", (0.25, 0.39, 0.22), (0, 0, 0.9), taper=0.84)         # the jacket's flared skirt
    f.box("red_jacket", (0.2, 0.33, 0.5), (0, 0, 1.1), taper=1.08)
    f.box("black", (0.21, 0.2, 0.05), (0.0, 0, 1.585))                        # collar
    f.box("white", (0.03, 0.1, 0.14), (0.095, 0, 1.44))                       # stock at the throat
    for i in range(3):
        f.box("gold", (0.02, 0.035, 0.035), (0.106, 0, 1.33 - i * 0.1), base=False)
    f.box("skin", (0.08, 0.08, 0.08), (0, 0, 1.6))
    hs, z0 = 0.27, 1.66
    hd, fx = f.head(z0, hs)
    # hair: over the top, swept across the brow, and a long tail down the back
    f.box("red_hair", (hd * 1.08, hs * 0.98, 0.08), (0.0, 0, z0 + hs - 0.035))
    f.box("red_hair", (0.035, hs * 0.9, 0.07), (fx - 0.005, 0.01, z0 + hs * 0.78))
    f.box("red_hair", (hd * 0.5, hs * 1.0, hs * 0.8), (-hd * 0.32, 0, z0 + 0.1))
    f.box("black", (0.05, 0.07, 0.05), (-hd * 0.62, 0, z0 + hs * 0.55), base=False)      # the tie
    f.box("red_hair", (0.09, 0.11, 0.6), (-hd * 0.68, 0, z0 - 0.4), taper=0.6)
    for s in (-1, 1):                                                         # and a lock in front of each shoulder
        f.box("red_hair", (0.07, 0.05, 0.42), (0.03, s * hs * 0.47, z0 - 0.2))
    f.tube("red_jacket", [(0, -0.18, 1.55), (0.0, -0.25, 1.28), (0.05, -0.24, 1.04)], 0.048)
    f.tube("red_jacket", [(0, 0.18, 1.55), (-0.02, 0.25, 1.28), (0.03, 0.24, 1.04)], 0.048)
    for s in (-1, 1):
        f.box("black", (0.07, 0.065, 0.1), (0.05, s * 0.24, 0.98), base=False)   # riding gloves
    return f.finish()


def mod():
    """An ordinary-height woman, 1.72 m: reddish-yellow hair and the Dude's robe, but closed, the belt tied."""
    f = Figure("Mod")
    for s in (-1, 1):
        f.box("robe_trim", (0.22, 0.1, 0.06), (0.05, s * 0.09, 0))            # slippers
        f.box("skin", (0.09, 0.09, 0.34), (0, s * 0.09, 0.05))
    # the robe: one closed shell from mid-shin to the shoulders, wider at the hem, a darker band round it
    f.box("robe", (0.36, 0.5, 1.07), (0, 0, 0.32), taper=0.76)
    f.box("robe_trim", (0.375, 0.515, 0.07), (0, 0, 0.31))
    f.box("robe_trim", (0.335, 0.455, 0.07), (0, 0, 0.93))                    # the belt, tied at the front
    f.box("robe_trim", (0.05, 0.1, 0.08), (0.18, 0.03, 0.925))
    f.box("robe_trim", (0.03, 0.045, 0.24), (0.185, 0.0, 0.7))
    f.box("robe_trim", (0.03, 0.045, 0.2), (0.185, 0.07, 0.74))
    # the wrap: one front panel over the other, a darker facing down its edge, skin showing at the throat
    f.box("robe_trim", (0.03, 0.05, 0.42), (0.152, -0.015, 0.99))
    f.box("skin", (0.03, 0.13, 0.1), (0.128, 0, 1.3))
    for s in (-1, 1):
        f.box("robe_trim", (0.035, 0.05, 0.16), (0.135, s * 0.085, 1.26))
    f.box("robe_trim", (0.08, 0.26, 0.09), (-0.08, 0, 1.36))                  # the collar, standing behind the neck
    f.box("skin", (0.09, 0.09, 0.08), (0, 0, 1.38))
    hs, z0 = 0.28, 1.44
    hd, fx = f.head(z0, hs)
    # hair: a full bob, over the top and down to the jaw at the sides and back
    f.box("mod_hair", (hd * 1.1, hs * 1.02, 0.09), (0.0, 0, z0 + hs - 0.04))
    f.box("mod_hair", (0.035, hs * 0.92, 0.075), (fx - 0.005, 0, z0 + hs * 0.78))
    f.box("mod_hair", (hd * 0.55, hs * 1.08, hs * 0.95), (-hd * 0.3, 0, z0 + 0.03))
    for s in (-1, 1):
        f.box("mod_hair", (hd * 0.5, 0.045, hs * 0.62), (0.03, s * hs * 0.47, z0 + hs * 0.22))
    for s in (-1, 1):
        pts = [(0, s * 0.22, 1.33), (-0.01, s * 0.3, 1.08), (0.05, s * 0.29, 0.86)]
        f.tube("robe", pts, 0.062)
        f.tube("robe_trim", [(0.035, s * 0.293, 0.915), (0.05, s * 0.29, 0.86)], 0.07)
        f.box("skin", (0.075, 0.065, 0.09), (0.06, s * 0.29, 0.8), base=False)
    return f.finish()


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = argv[0]
    preview = argv[1] if len(argv) > 1 else None
    for builder in (mary, bo, red, mod):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        root = builder()
        bpy.ops.object.select_all(action="DESELECT")
        root.select_set(True)
        for ch in root.children:
            ch.select_set(True)
        folder = os.path.join(out, root.name)
        os.makedirs(folder, exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=os.path.join(folder, root.name + ".glb"), export_format="GLB", use_selection=True,
                                  export_yup=True, export_apply=True, export_texcoords=False, export_animations=False)
        if preview:
            shot(root.name, preview)


def shot(name, folder):
    """Two views side by side would need compositing: one three-quarter front view is enough to judge the figure."""
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "MATERIAL"
    sc.display.shading.show_shadows = True
    sc.render.resolution_x, sc.render.resolution_y = 560, 760
    sc.render.film_transparent = False
    world = bpy.data.worlds.new("w")
    sc.world = world
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 2.6
    for tag, pos in (("front", (4, -2.6, 1.9)), ("back", (-4, 2.6, 1.9))):
        cam.location = pos
        d = Vector((0, 0, 1.0)) - Vector(pos)
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        sc.camera = cam
        sc.render.filepath = os.path.join(folder, f"{name}_{tag}.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
