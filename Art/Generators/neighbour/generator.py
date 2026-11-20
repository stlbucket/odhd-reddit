"""The neighbour: a scruffy middle-aged man running mid-stride (static mesh).

Built in a local frame facing +X (left = +Y), then turned to face the kit's front (-Y,
the game's +Z). Feet on the ground at the origin.
"""
from weld_kit import kinds, knob

KINDS = kinds("running")
KNOBS = [
    knob("height_m", 2.1, 1.6, 2.4, label="Overall height (cap top)", group="size"),
    knob("body.width_m", 0.5, 0.38, 0.62, label="Shoulder width", group="size"),
    knob("body.belly_m", 0.07, 0.0, 0.14, label="Belly"),
    knob("legs.stride_m", 0.29, 0.15, 0.45, label="Stride (each foot from the hips)"),
    knob("arms.spread_m", 0.13, 0.05, 0.3, label="Arms flung out"),
    knob("head.size_m", 0.37, 0.24, 0.4, label="Head size"),
    knob("body.color", "shirt_check", palette=True, label="Shirt"),
    knob("legs.color", "fence_post", palette=True, label="Trousers"),
    knob("wellies.color", "wellie", palette=True, label="Wellies"),
    knob("head.color", "skin", palette=True),
    knob("hair.color", "hair_brown", palette=True),
    knob("cap.color", "cap_tweed", palette=True),
]


def build(ctx):
    k, b = ctx.knob, ctx.builder()
    H = k("height_m")
    s = H / 2.1
    W = k("body.width_m")
    hw = W / 2
    hs = k("head.size_m")
    st = k("legs.stride_m") * s
    lo = ctx.lod > 0
    g = b.sub()

    hip = 0.98 * s
    shoulder = 1.62 * s
    depth = 0.28 * s
    ly = hw * 0.45
    lw = 0.16 * s
    # Leg joints (front leg +Y side forward, back leg kicked up behind)
    fk, fa = (st * 0.55, ly, 0.58 * s), (st * 0.8, ly, 0.1 * s)
    bk, ba = (-st * 0.45, -ly, 0.56 * s), (-st, -ly, 0.3 * s)

    with g.part("wellies", role="body", color=k("wellies.color"), shade="flat"):
        # tall boots from below the knee to the foot
        for knee, ank, lift in ((fk, fa, 0.0), (bk, ba, 1.0)):
            top = tuple(knee[i] + (ank[i] - knee[i]) * 0.3 for i in range(3))
            g.bar(top, ank, lw * 1.12, lw * 1.12, up=(0, 1, 0))
            # foot: flat on the ground (front), toe pointing down-back (back leg)
            fz = ank[2] - 0.07 * s
            g.box((0.3 * s, lw * 1.12, 0.12 * s), loc=(ank[0] + 0.07 * s, ank[1], max(fz, 0.0)),
                  base=True, rot=(0, 25 * lift, 0))
    with g.part("legs", role="body", color=k("legs.color"), parent="wellies", shade="flat"):
        for side, knee, ank in ((1, fk, fa), (-1, bk, ba)):
            hipj = (0, side * ly, hip)
            g.bar(hipj, knee, lw, lw, up=(0, 1, 0))
            mid = tuple(knee[i] + (ank[i] - knee[i]) * 0.4 for i in range(3))
            g.bar(knee, mid, lw * 0.95, lw * 0.95, up=(0, 1, 0))
        g.box((depth * 0.9, W * 0.8, 0.14 * s), loc=(0, 0, hip - 0.08 * s), base=True)   # seat
    with g.part("body", role="body", color=k("body.color"), parent="legs", shade="flat"):
        lean = 0.06 * s
        g.box((depth, W, shoulder - hip + 0.04 * s), loc=(lean * 0.5, 0, hip - 0.02 * s), base=True,
              taper=0.92)
        # untucked shirt tail flaring over the hips
        g.box((depth * 1.12, W * 1.06, 0.16 * s), loc=(0, 0, hip - 0.12 * s), base=True, taper=0.9)
        if k("body.belly_m") > 0:
            g.box((k("body.belly_m") * 2, W * 0.7, 0.3 * s), loc=(depth / 2, 0, hip + 0.02 * s),
                  base=True, taper=0.8)
        g.box((0.12 * s, 0.12 * s, 0.1 * s), loc=(lean, 0, shoulder - 0.02 * s), base=True)  # neck
    # Arms flung out: left (+Y) forward and up, right (-Y) back; rolled sleeves.
    sp = k("arms.spread_m") * s
    aw = 0.13 * s
    arms = [
        ((lean * 0.5, hw - 0.02 * s, shoulder - 0.06 * s), (0.2 * s, hw + sp * 0.7, 1.3 * s),
         (0.42 * s, hw + sp, 1.42 * s)),
        ((lean * 0.5, -(hw - 0.02 * s), shoulder - 0.06 * s), (-0.2 * s, -(hw + sp * 0.6), 1.28 * s),
         (-0.3 * s, -(hw + sp), 1.0 * s)),
    ]
    with g.part("arms", role="body", color=k("body.color"), parent="body", shade="flat"):
        for sh, el, wr in arms:
            g.bar(sh, el, aw, aw)
    with g.part("forearms", role="body", color=k("head.color"), parent="arms", shade="flat"):
        for sh, el, wr in arms:
            back = tuple(el[i] - (wr[i] - el[i]) * 0.12 for i in range(3))
            g.bar(back, wr, aw * 0.8, aw * 0.8)
            g.box((0.1 * s, 0.1 * s, 0.11 * s), loc=wr)                       # hand
    hz = shoulder + 0.04 * s
    hx = 0.06 * s
    with g.part("head", role="body", color=k("head.color"), parent="body", shade="flat"):
        g.box((hs * 0.9, hs * 0.86, hs), loc=(hx, 0, hz - 0.02 * s), base=True)
        g.box((0.08 * s, 0.07 * s, 0.09 * s), loc=(hx + hs * 0.45 + 0.03 * s, 0, hz + hs * 0.42))   # big nose
        if not lo:
            for side in (-1, 1):
                g.box((0.05 * s, 0.04 * s, 0.08 * s), loc=(hx, side * hs * 0.45, hz + hs * 0.48))
    fx = hx + hs * 0.45
    with g.part("hair", role="body", color=k("hair.color"), parent="head", shade="flat"):
        # scruffy tufts at the sides and back, a startled mouth and eyes
        g.box((hs * 0.55, hs * 0.98, hs * 0.5), loc=(hx - hs * 0.22, 0, hz + hs * 0.4), base=True)
        for side in (-1, 1):
            g.box((0.1 * s, 0.07 * s, 0.07 * s), loc=(hx - hs * 0.1, side * hs * 0.5, hz + hs * 0.78),
                  rot=(side * 25, 0, 0))
            g.box((0.02 * s, 0.05 * s, 0.05 * s), loc=(fx + 0.005 * s, side * hs * 0.2, hz + hs * 0.6))
        g.box((0.02 * s, hs * 0.22, 0.06 * s), loc=(fx + 0.005 * s, 0, hz + hs * 0.2))
    top = hz - 0.02 * s + hs
    with g.part("cap", role="body", color=k("cap.color"), parent="head", shade="flat"):
        g.box((hs * 1.02, hs * 0.96, 0.1 * s), loc=(hx - 0.01 * s, 0, top - 0.04 * s), base=True,
              taper=0.86)
        g.box((0.12 * s, hs * 0.88, 0.03 * s), loc=(fx + 0.04 * s, 0, top - 0.035 * s), base=True,
              rot=(0, -8, 0))
    b.merge(g, rot=(0, 0, -90))           # face the kit's front (-Y, the game's +Z)
    b.collider("capsule", radius=0.3 * s, height=H * 0.96, loc=(0, 0, H * 0.48))
    return b.finish(measure=True)
