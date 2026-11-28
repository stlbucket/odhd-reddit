"""The shepherd: a man in a spacesuit with a shepherd's crook (owner 2026-11-27; he took the Dude's place).

Standalone Blender script in the manner of the gate friends' (Art/Generators/gate_friends/build.py, whose
`Figure` it uses): low-poly and flat-shaded, built facing +X with his feet at the origin and the crook in his
right hand (-Y), one mesh per colour under a root empty, exported as .glb (+Y up) with plain material colours
and no textures. 2.08 m to the top of the helmet, the height the game stands its handler at. The suit is a
generic one: no agency's badge, flag or lettering.

Run:  Blender -b --python Art/Generators/astronaut_shepherd/build.py -- <out_dir> [preview_dir]
Writes <out_dir>/Shepherd/Shepherd.glb; with preview_dir, a PNG of him from the front and the back as well.
"""
import os
import sys

import bmesh
import bpy
from mathutils import Matrix

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "gate_friends"))
import build as kit  # noqa: E402  (the gate friends' script: Figure, the colour table, the preview shot)

kit.C.update({
    "suit": "#eef1f3", "suit_joint": "#aab4bd", "pack": "#d3dae0", "visor": "#e2a93a",
    "glove": "#7d8791", "stripe": "#c4242b", "panel": "#3d4650", "lamp": "#5fd08a",
})


def ball(f, color, r, loc, scale=(1, 1, 1)):
    """A faceted ball: 80 triangles."""
    bm = f._bm(color)
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r, matrix=Matrix.Translation(loc) @ Matrix.Diagonal((*scale, 1)))


def shepherd():
    f = kit.Figure("Shepherd")
    for s in (-1, 1):
        f.box("suit_joint", (0.32, 0.19, 0.15), (0.045, s * 0.14, 0))                  # moon boots
        f.box("suit", (0.2, 0.2, 0.8), (0, s * 0.14, 0.14), taper=1.12)                # legs
        f.box("suit_joint", (0.215, 0.215, 0.06), (0, s * 0.14, 0.5))                  # knee rings
    f.box("suit", (0.36, 0.56, 0.64), (0, 0, 0.9), taper=1.06)                         # the suit's body
    f.box("suit_joint", (0.375, 0.575, 0.07), (0, 0, 0.92))                            # belt
    f.box("pack", (0.2, 0.46, 0.7), (-0.27, 0, 0.96))                                  # life support on his back
    f.box("suit_joint", (0.03, 0.3, 0.1), (-0.375, 0, 1.4))
    f.tube("suit_joint", [(-0.3, 0.17, 1.62), (-0.3, 0.17, 1.98)], 0.012, segs=4)      # aerial
    f.box("stripe", (0.045, 0.045, 0.045), (-0.3, 0.17, 2.0), base=False)
    f.box("panel", (0.07, 0.28, 0.2), (0.2, 0, 1.17))                                  # chest panel and its lamps
    for y, c in ((-0.08, "stripe"), (0.0, "lamp"), (0.08, "visor")):
        f.box(c, (0.02, 0.045, 0.045), (0.24, y, 1.3), base=False)
    f.tube("suit_joint", [(0.2, 0.1, 1.2), (0.16, 0.26, 1.05), (-0.2, 0.25, 1.1)], 0.022, segs=4)   # hose round to the pack
    f.cone("suit_joint", 0.19, 0.19, 1.53, 1.6, segs=8)                                # neck ring
    ball(f, "suit", 0.25, (0, 0, 1.83))                                                # helmet
    ball(f, "visor", 0.2, (0.085, 0, 1.84), scale=(1.0, 1.0, 0.92))                    # gold visor
    # arms: the right (-Y) out to the crook, the left hanging; a red band on each upper arm
    cx, cy, gz = 0.3, -0.43, 1.1
    right = [(0, -0.3, 1.47), (0.04, -0.4, 1.22), (cx - 0.07, cy, gz)]
    left = [(0, 0.3, 1.47), (-0.03, 0.39, 1.2), (0.04, 0.38, 0.95)]
    for pts in (right, left):
        f.tube("suit", pts, 0.085)
        a, b = pts[0], pts[1]
        mid = [tuple(a[i] + (b[i] - a[i]) * t for i in range(3)) for t in (0.5, 0.68)]
        f.tube("stripe", mid, 0.092)
    f.box("glove", (0.13, 0.12, 0.14), (cx - 0.02, cy, gz), base=False)
    f.box("glove", (0.12, 0.11, 0.15), (0.05, 0.38, 0.87), base=False)
    f.crook(cx, cy, 2.08, r=0.03, hook=0.1)
    return f.finish()


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = argv[0]
    preview = argv[1] if len(argv) > 1 else None
    bpy.ops.wm.read_factory_settings(use_empty=True)
    root = shepherd()
    bpy.ops.object.select_all(action="DESELECT")
    root.select_set(True)
    for ch in root.children:
        ch.select_set(True)
    folder = os.path.join(out, root.name)
    os.makedirs(folder, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(folder, root.name + ".glb"), export_format="GLB", use_selection=True,
                              export_yup=True, export_apply=True, export_texcoords=False, export_animations=False)
    if preview:
        kit.shot(root.name, preview)


if __name__ == "__main__":
    main()
