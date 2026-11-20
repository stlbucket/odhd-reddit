"""Prize rosette standing upright: pleated rings around a button, two notched tails below."""
import math

from weld_kit import kinds, knob

KINDS = kinds("first")
KNOBS = [
    knob("diameter_m", 0.4, 0.2, 0.8, label="Rosette diameter", group="size"),
    knob("height_m", 0.6, 0.3, 1.2, label="Height with the tails", group="size"),
    knob("thickness_m", 0.042, 0.03, 0.1, label="Thickness", group="size"),
    knob("pleats.count", 16, 10, 24, label="Pleats per ring"),
    knob("tails.spread_deg", 16.0, 5.0, 30.0, label="Tail spread"),
    knob("tails.width_frac", 0.3, 0.2, 0.45, label="Tail width (of diameter)"),
    knob("outer.color", "gate_flag", palette=True),
    knob("inner.color", "golden_ewe", palette=True),
    knob("button.color", "wool", palette=True),
]


def build(ctx):
    k, b = ctx.knob, ctx.builder()
    Dm, H, T = k("diameter_m"), k("height_m"), k("thickness_m")
    R = Dm / 2
    zc = H - R
    lo = ctx.lod > 0
    n = k("pleats.count") if not lo else max(8, k("pleats.count") // 2)

    def ring(r_in, r_out, depth, y, color, count, phase):
        ln = r_out - r_in
        w = 2 * math.pi * (r_in + r_out) / 2 / count * 1.15
        for i in range(count):
            a = 2 * math.pi * (i + phase) / count
            rm = (r_in + r_out) / 2
            th = 90 - math.degrees(a)
            yo = y + (depth * 0.18 if i % 2 else -depth * 0.18)       # pleat in and out
            b.box((w, depth, ln), loc=(rm * math.cos(a), yo, zc + rm * math.sin(a)),
                  rot=(0, th, 0), taper=1.25, color=color)

    tw = Dm * k("tails.width_frac")
    tl = zc                                       # tails reach the ground
    with b.part("tails", role="body", color=k("outer.color"), shade="flat"):
        for side, col in ((-1, k("outer.color")), (1, k("inner.color"))):
            notch = tw * 0.45
            outline = [(-tw / 2, 0), (-tw / 2, -tl), (0, -tl + notch), (tw / 2, -tl), (tw / 2, 0)]
            ang = side * k("tails.spread_deg")
            # extrude along Y (thin), splayed outwards around the Y axis
            b.prism(outline, T * 0.3, loc=(side * R * 0.18, T * (0.15 + 0.1 * side), zc), rot=(90, ang, 0), color=col)
    with b.part("outer", role="body", color=k("outer.color"), parent="tails", shade="flat"):
        b.cylinder(R * 0.62, T * 0.5, loc=(0, 0, zc), rot=(90, 0, 0), segs=12 if not lo else 8)  # backing disc
        ring(R * 0.5, R, T * 0.55, -T * 0.05, k("outer.color"), n, 0.0)
    with b.part("inner", role="body", color=k("inner.color"), parent="outer", shade="flat"):
        ring(R * 0.3, R * 0.62, T * 0.6, -T * 0.3, k("inner.color"), max(8, n * 3 // 4), 0.5)
    with b.part("button", role="body", color=k("button.color"), parent="inner", shade="flat"):
        b.cylinder(R * 0.33, T * 0.5, loc=(0, -T * 0.45, zc), rot=(90, 0, 0), segs=10 if not lo else 6)
        b.cylinder(R * 0.24, T * 0.12, loc=(0, -T * 0.72, zc), rot=(90, 0, 0), segs=10 if not lo else 6,
                   color=k("inner.color"))
    return b.finish(measure=True)
