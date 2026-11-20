"""Judges' hut: open front (-Y), plank walls, mono-pitch roof, bench, counter, red flag."""
from weld_kit import kinds, knob

KINDS = kinds("open")
KNOBS = [
    knob("width_m", 3.0, 2.0, 4.5, label="Width", group="size"),
    knob("depth_m", 2.0, 1.4, 3.0, label="Depth", group="size"),
    knob("walls.height_m", 2.05, 1.8, 2.6, label="Eaves height at the front"),
    knob("roof.pitch_m", 0.3, 0.1, 0.6, label="Roof fall to the back"),
    knob("roof.overhang_m", 0.18, 0.05, 0.4, label="Roof overhang"),
    knob("walls.planks_count", 7, 4, 12, label="Planks per wall"),
    knob("counter.height_m", 1.0, 0.0, 1.2, label="Front counter height (0 = none)"),
    knob("bench.height_m", 0.45, 0.35, 0.6),
    knob("flag.height_m", 0.6, 0.3, 1.0, label="Flag pole above the roof"),
    knob("walls.color", "rail", palette=True),
    knob("frame.color", "fence_post", palette=True),
    knob("roof.color", "roof_slate", palette=True),
    knob("flag.color", "gate_flag", palette=True),
]


def build(ctx):
    k, b = ctx.knob, ctx.builder()
    W, D = k("width_m"), k("depth_m")
    oh = k("roof.overhang_m")
    wx, wy = W - 2 * oh, D - 2 * oh * 0.5        # walls inside the roof's overhang
    hf = k("walls.height_m")
    hb = hf - k("roof.pitch_m")
    fl = 0.15
    T = 0.06
    lo = ctx.lod > 0
    with b.part("floor", role="body", color=k("frame.color"), shade="flat"):
        b.box((wx + 0.1, wy + 0.1, fl), loc=(0, 0, 0), base=True)
    n = k("walls.planks_count") if not lo else 3
    with b.part("walls", role="body", color=k("walls.color"), parent="floor", shade="flat"):
        y_back = wy / 2 - T / 2
        # back wall: vertical planks, alternating shade
        for i in range(n * 2):
            pw = wx / (n * 2)
            x = -wx / 2 + pw * (i + 0.5)
            b.box((pw + 0.004, T, hb - fl + 0.02), loc=(x, y_back, fl - 0.01), base=True,
                  color=k("walls.color") if i % 2 == 0 else k("frame.color"))
        # side walls: height falls from front to back with the roof
        for sx in (-1, 1):
            for i in range(n):
                pw = wy / n
                y = -wy / 2 + pw * (i + 0.5)
                f = (y + wy / 2) / wy
                h = hf + (hb - hf) * f
                b.box((T, pw + 0.004, h - fl + 0.02), loc=(sx * (wx / 2 - T / 2), y, fl - 0.01), base=True,
                      color=k("walls.color") if i % 2 == 0 else k("frame.color"))
    with b.part("frame", role="body", color=k("frame.color"), parent="walls", shade="flat"):
        for sx in (-1, 1):          # front corner posts and the front lintel
            b.box((0.12, 0.12, hf - fl + 0.02), loc=(sx * (wx / 2 - 0.06), -wy / 2 + 0.06, fl - 0.01),
                  base=True)
        b.box((wx, 0.12, 0.16), loc=(0, -wy / 2 + 0.06, hf - 0.16), base=True)
        ch = k("counter.height_m")
        if ch > fl + 0.2:
            b.box((wx, 0.3, 0.06), loc=(0, -wy / 2 + 0.15, ch), base=True)    # counter top
            b.box((wx, 0.05, ch - fl + 0.01), loc=(0, -wy / 2 + 0.03, fl - 0.005), base=True,
                  color=k("walls.color"))                                     # counter front
    with b.part("bench", role="body", color=k("walls.color"), parent="walls", shade="flat"):
        bh = k("bench.height_m")
        by = wy / 2 - T - 0.2
        b.box((wx * 0.7, 0.36, 0.06), loc=(0, by + 0.02, fl + bh - 0.06), base=True)
        for sx in (-1, 1):
            b.box((0.08, 0.3, bh - 0.06), loc=(sx * wx * 0.3, by + 0.02, fl), base=True,
                  color=k("frame.color"))
        b.box((wx * 0.7, 0.05, 0.08), loc=(0, by + 0.2, fl + bh - 0.04), base=True,
              color=k("frame.color"))                                         # brace into the wall
    # Mono-pitch roof slab: high at the front, low at the back, overhanging all round.
    rt = 0.1
    with b.part("roof", role="body", color=k("roof.color"), parent="walls", shade="flat"):
        zf, zb = hf, hb
        yf, yb = -D / 2, D / 2
        ext = oh * 0.5
        s = (zf - zb) / (wy)
        pts = [(-W / 2, yf, zf + s * ext - 0.01), (W / 2, yf, zf + s * ext - 0.01),
               (W / 2, yb, zb - s * ext - 0.01), (-W / 2, yb, zb - s * ext - 0.01)]
        prof = [(0, 0), (rt, 0), (rt, 1), (0, 1)]
        # a sloped box: two triangles' worth via a swept rectangle along the slope
        mid_z = (zf + zb) / 2
        import math
        ang = math.degrees(math.atan2(zf - zb, wy))
        b.box((W, math.hypot(D, (zf - zb) * D / wy), rt), loc=(0, 0, mid_z + rt / 2 - 0.02), rot=(-ang, 0, 0))
    with b.part("flag", role="body", color=k("frame.color"), parent="roof", shade="flat",
                collide=False, min_thickness_m=0.03):
        fx = W / 2 - 0.35
        fy = -D / 2 + 0.45
        zr = hf - (fy + D / 2) * (hf - hb) / wy + rt * 0.5
        top = zr + k("flag.height_m")
        b.cylinder(0.03, top - (zr - 0.3), loc=(fx, fy, zr - 0.3), base=True, segs=6)
        b.box((0.035, 0.5, 0.32), loc=(fx, fy + 0.25 + 0.02, top - 0.18), color=k("flag.color"))
    b.collider("box", size=(wx + 0.1, wy + 0.1, fl), loc=(0, 0, fl / 2))
    b.collider("box", size=(wx, T, hb), loc=(0, wy / 2 - T / 2, hb / 2))
    for sx in (-1, 1):
        b.collider("box", size=(T, wy, hf), loc=(sx * (wx / 2 - T / 2), 0, hf / 2))
    b.collider("box", size=(W, D, rt + (hf - hb)), loc=(0, 0, (hf + hb) / 2 + rt / 2))
    return b.finish(measure=True)
