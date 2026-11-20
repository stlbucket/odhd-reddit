"""Round hay bale lying on its side (axis along X), spiral wrap on the flat ends."""
import math

from weld_kit import kinds, knob

KINDS = kinds("round")
KNOBS = [
    knob("diameter_m", 1.2, 0.6, 2.0, label="Diameter", group="size"),
    knob("width_m", 1.0, 0.5, 1.8, label="Width (along the axis)", group="size"),
    knob("body.sides_count", 12, 8, 20, label="Facets around"),
    knob("body.bulge_frac", 0.06, 0.0, 0.15, label="Barrel bulge (of radius)"),
    knob("body.color", "straw", palette=True, label="Straw"),
    knob("wrap.turns_count", 3, 1, 5, label="Spiral turns"),
    knob("wrap.thickness_m", 0.045, 0.02, 0.1, label="Spiral thickness"),
    knob("wrap.color", "straw_dark", palette=True, label="Spiral colour"),
]


def build(ctx):
    k, b = ctx.knob, ctx.builder()
    R = k("diameter_m") / 2
    W = k("width_m")
    n = k("body.sides_count") if ctx.lod == 0 else max(8, k("body.sides_count") * 2 // 3)
    bul = k("body.bulge_frac")
    hw = W / 2
    # Barrel profile (radius, z) revolved around local Z, then laid on its side along X.
    prof = [(0.0, -hw), (R * (1 - bul), -hw), (R * (1 - bul * 0.2), -hw * 0.5),
            (R, 0.0), (R * (1 - bul * 0.2), hw * 0.5), (R * (1 - bul), hw), (0.0, hw)]
    rmax = R
    with b.part("body", role="body", collide="hull", color=k("body.color"), shade="flat"):
        b.lathe(prof, segs=n, loc=(0, 0, rmax), rot=(0, 90, 0))
    # Spiral wrap: a flat tube spiralling in on each end face, sunk 1 cm into the face.
    t = k("wrap.thickness_m")
    turns = k("wrap.turns_count")
    r_end = R * (1 - bul)
    steps = (10 if ctx.lod == 0 else 6) * turns
    with b.part("wrap", role="body", collide=False, color=k("wrap.color"), parent="body",
                min_thickness_m=0.02, shade="flat"):
        for side in (-1, 1):
            x = side * (hw - t * 0.25)
            pts = []
            for i in range(steps + 1):
                f = i / steps
                a = 2 * math.pi * turns * f * side
                r = r_end * (0.88 - 0.78 * f)
                pts.append((x, r * math.cos(a), rmax + r * math.sin(a)))
            b.tube(pts, t, segs=4 if ctx.lod == 0 else 3)
    return b.finish(expect=(W + t * 1.5, 2 * R, 2 * R))
