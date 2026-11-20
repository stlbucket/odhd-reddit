"""Galvanised field water trough along X, water showing a little below the rim."""
from weld_kit import kinds, knob

KINDS = kinds("galvanised")
KNOBS = [
    knob("length_m", 1.8, 0.8, 3.0, label="Length", group="size"),
    knob("width_m", 0.6, 0.3, 1.0, label="Width", group="size"),
    knob("height_m", 0.5, 0.3, 0.8, label="Height", group="size"),
    knob("body.wall_m", 0.04, 0.02, 0.08, label="Wall thickness"),
    knob("body.taper_frac", 0.86, 0.7, 1.0, label="Bottom size (of the top)"),
    knob("rim.radius_m", 0.03, 0.015, 0.05, label="Rolled rim radius"),
    knob("water.depth_frac", 0.18, 0.05, 0.4, label="Water below the rim (of height)"),
    knob("feet.height_m", 0.06, 0.03, 0.12, label="Skid height"),
    knob("body.color", "galvanised", palette=True),
    knob("feet.color", "fence_post", palette=True),
    knob("water.color", "water", palette=True),
]


def build(ctx):
    k, b = ctx.knob, ctx.builder()
    L, W, H = k("length_m"), k("width_m"), k("height_m")
    t, rr, fh = k("body.wall_m"), k("rim.radius_m"), k("feet.height_m")
    tp = k("body.taper_frac")
    lo = ctx.lod > 0
    z0 = fh - 0.01
    bh = H - z0 - rr
    with b.part("feet", role="body", color=k("feet.color"), shade="flat"):
        for sx in (-1, 1):   # two wooden skids across the width
            b.box((0.1, W * tp * 0.95, fh), loc=(sx * L * 0.32, 0, 0), base=True)
    with b.part("body", role="body", color=k("body.color"), parent="feet", shade="flat",
                min_thickness_m=0.02):
        # floor + four tapered walls (open top)
        Lb, Wb = L * tp, W * tp
        b.box((Lb - 0.006, Wb - 0.006, t), loc=(0, 0, z0 + 0.003), base=True)
        lt, wt = L - 2 * rr, W - 2 * rr
        for sy in (-1, 1):
            b.box((lt, t, bh), loc=(0, sy * (wt - t) / 2, z0), base=True, taper=1.0)
        for sx in (-1, 1):
            b.box((t, wt - 0.006, bh - 0.004), loc=(sx * (lt - t - 0.004) / 2, 0, z0 + 0.002), base=True)
        # slope the long walls with a skirt at the base so the taper reads
        for sy in (-1, 1):
            b.box((lt * 0.97, t * 1.2, bh * 0.35), loc=(0, sy * (Wb - t) / 2, z0 + 0.005), base=True)
    with b.part("rim", role="body", color=k("body.color"), parent="body", shade="flat",
                collide=False):
        zr = H - rr
        pts = [(-lt / 2, -wt / 2, zr), (lt / 2, -wt / 2, zr), (lt / 2, wt / 2, zr), (-lt / 2, wt / 2, zr)]
        b.tube(pts, rr, closed=True, segs=6 if not lo else 4)
        if not lo:   # pressed ribs on the long sides
            for i in (-1, 0, 1):
                for sy in (-1, 1):
                    b.box((0.05, t * 0.6, bh * 0.75), loc=(i * lt * 0.3, sy * (wt / 2 + t * 0.05), z0 + bh * 0.1),
                          base=True)
    with b.part("water", role="body", color=k("water.color"), parent="body", shade="flat",
                collide=False):
        wz = H - k("water.depth_frac") * H
        b.box((lt - 2 * t + 0.01, wt - 2 * t + 0.01, 0.02), loc=(0, 0, wz - 0.02), base=True)
    b.collider("box", size=(L, W, H), loc=(0, 0, H / 2))
    return b.finish(measure=True)
