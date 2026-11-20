"""Toy sheep: faceted wool lumps on stick legs, dark face; ram (curled horns) or lamb.

Front is -Y (the game's +Z), feet on the ground at the origin.
"""
import math

from weld_kit import kinds, knob

KINDS = kinds("ram", "lamb")
KNOBS = [
    knob("length_m", 1.5, 0.5, 2.0, label="Length (nose to tail)", group="size"),
    knob("height_m", 1.2, 0.5, 1.6, label="Height (to the top of the horns or head)", group="size"),
    knob("width_m", 0.7, 0.3, 1.0, label="Width", group="size"),
    knob("legs_frac", 0.36, 0.2, 0.5, label="Leg length (of height)", group="size"),
    knob("wool.lumps_count", 5, 3, 8, label="Wool lumps"),
    knob("head.size_frac", 0.27, 0.15, 0.45, label="Head size (of height)"),
    knob("ears.size_frac", 1.0, 0.5, 2.0, label="Ear size"),
    knob("horns.on", True, label="Curled horns"),
    knob("horns.thickness_m", 0.07, 0.03, 0.1, label="Horn thickness"),
    knob("horns.turns", 1.15, 0.6, 1.6, label="Horn curl (turns)"),
    knob("wool.color", "wool", palette=True),
    knob("head.color", "sheep_face", palette=True),
    knob("horns.color", "horn", palette=True),
]


def _blob(b, c, rx, ry, rz, segs):
    """A faceted ellipsoid (lathe around Z, stretched along Y by an Y/X ratio)."""
    ring = [(0.0, -1.0), (0.5, -0.87), (0.87, -0.5), (1.0, 0.0), (0.87, 0.5), (0.5, 0.87), (0.0, 1.0)]
    if abs(ry - rx) < 1e-6:
        b.lathe([(rx * u, rz * v) for u, v in ring], segs=segs, loc=c)
    else:   # lie it along Y; the cross-section is round (rx), squashed to rz with a scale-free trick
        b.lathe([(rx * u, ry * v) for u, v in ring], segs=segs, loc=c, rot=(90, 0, 0))


def build(ctx):
    k, b = ctx.knob, ctx.builder()
    L, H, W = k("length_m"), k("height_m"), k("width_m")
    lamb = ctx.kind == "lamb"
    lo = ctx.lod > 0
    segs = 8 if not lo else 6
    leg_h = H * k("legs_frac")
    hsz = H * k("head.size_frac")
    horns = k("horns.on")
    # Body: from the rear (+Y) to the shoulders, the head out front (-Y).
    head_len = hsz * (0.9 if lamb else 1.15)
    body_len = L - head_len * 0.75
    by0 = L / 2 - body_len / 2            # body centre (y)
    body_h = (H - leg_h) * (0.74 if lamb else 0.68)
    bz = leg_h + body_h / 2 - 0.02
    rx = W / 2 * (0.86 if horns else 1.0)
    rng = ctx.rng

    with b.part("wool", role="body", color=k("wool.color"), shade="flat"):
        _blob(b, (0, by0, bz), rx, body_len / 2, body_h / 2, segs)
        n = k("wool.lumps_count") if not lo else 2
        for i in range(n):
            f = (i + 0.5) / n
            y = by0 + body_len * (f - 0.5) * 0.7
            side = 1 if i % 2 else -1
            r = body_h * (0.36 + 0.05 * rng.random())
            _blob(b, (side * rx * 0.3, y, bz + body_h * 0.12), r, r, r, 6 if not lo else 4)
        # tuft on the forehead
        _blob(b, (0, by0 - body_len / 2 + 0.02, bz + body_h * 0.32), hsz * 0.38, hsz * 0.38,
              hsz * 0.38, 6)
    lw = max(0.04, W * (0.12 if lamb else 0.16))
    with b.part("legs", role="body", color=k("head.color"), parent="wool", shade="flat"):
        for sx in (-1, 1):
            for sy in (-1, 1):
                y = by0 + sy * body_len * 0.3
                b.box((lw, lw, leg_h + body_h * 0.25), loc=(sx * rx * 0.5, y, 0), base=True,
                      taper=1.15)
    # Head: a dark wedge, nose down and forward
    hy = by0 - body_len / 2 - head_len * 0.25
    hz = bz + body_h * (0.42 if lamb else 0.4)
    with b.part("head", role="body", color=k("head.color"), parent="wool", shade="flat"):
        hr = hsz * 0.48
        _blob(b, (0, hy, hz), hr, hr * 1.15, hr, segs)                     # skull
        b.box((hr * 1.1, hr * 1.3, hr * 1.1), loc=(0, hy - hr * 0.95, hz - hr * 0.35),
              rot=(-25, 0, 0), taper=0.8)                                  # muzzle
        es = hsz * 0.28 * k("ears.size_frac")
        for sx in (-1, 1):   # ears out to the sides
            b.box((es * 1.6, es * 0.5, es * 0.7), loc=(sx * (hsz * 0.39 + es * 0.6), hy + head_len * 0.2,
                  hz + hsz * 0.22), rot=(0, sx * -20, 0))
    top = hz + hsz * 0.45
    if horns:
        t = k("horns.thickness_m")
        turns = k("horns.turns")
        with b.part("horns", role="body", color=k("horns.color"), parent="head", shade="flat",
                    min_thickness_m=0.03):
            for sx in (-1, 1):
                # Spiral in the YZ plane beside the head, drifting outwards, thick to thin.
                c = (sx * (hsz * 0.42), hy + head_len * 0.25, hz + hsz * 0.18)
                n = 14 if not lo else 8
                R0 = hsz * 0.48
                pts = []
                for i in range(n + 1):
                    f = i / n
                    a = math.radians(70) + 2 * math.pi * turns * f      # starts at the crown
                    r = R0 * (1 - 0.55 * f)
                    pts.append((c[0] + sx * (0.02 + t * 1.2 * f), c[1] + r * math.cos(a) * 1.0,
                                c[2] + r * math.sin(a)))
                b.tube(pts, t, segs=5 if not lo else 4, scale=[1.0 - 0.45 * i / n for i in range(n + 1)])
                top = max(top, max(p[2] for p in pts) + t)
    b.collider("box", size=(2 * rx, body_len, bz + body_h / 2), loc=(0, by0, (bz + body_h / 2) / 2))
    return b.finish(measure=True)
