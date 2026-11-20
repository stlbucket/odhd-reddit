"""The Dude: a chunky low-poly shepherd with a long open coat and a crook.

Built facing +X (the game yaws the handler with rotation.y = -atan2(dy, dx)), so his right
side is -Y and the crook stands there. Feet on the ground at the origin.
"""
import math

from weld_kit import arc_points, kinds, knob

KINDS = kinds("standing")
KNOBS = [
    knob("height_m", 2.08, 1.6, 2.4, label="Overall height (cap top)", group="size"),
    knob("body.width_m", 0.5, 0.38, 0.62, label="Shoulder width", group="size"),
    knob("head.size_m", 0.33, 0.22, 0.38, label="Head size"),
    knob("coat.hem_frac", 0.22, 0.1, 0.4, label="Coat hem height (of height)"),
    knob("coat.flare_frac", 0.14, 0.0, 0.3, label="Coat flare at the hem"),
    knob("coat.thickness_m", 0.05, 0.03, 0.09, label="Coat thickness"),
    knob("arms.radius_m", 0.07, 0.05, 0.1, label="Sleeve radius"),
    knob("crook.radius_m", 0.03, 0.02, 0.05, label="Crook thickness"),
    knob("crook.hook_m", 0.1, 0.06, 0.16, label="Crook hook radius"),
    knob("cap.on", True, label="Flat cap"),
    knob("coat.color", "handler_robe", palette=True),
    knob("trim.color", "robe_trim", palette=True),
    knob("body.color", "shirt", palette=True),
    knob("legs.color", "trousers", palette=True),
    knob("boots.color", "boot", palette=True),
    knob("head.color", "skin", palette=True),
    knob("hair.color", "hair_brown", palette=True),
    knob("cap.color", "cap_tweed", palette=True),
    knob("glasses.color", "lens", palette=True),
    knob("crook.color", "crook", palette=True),
]


def _ccw(pts):
    a = sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]))
    return pts if a > 0 else pts[::-1]


def build(ctx):
    k, b = ctx.knob, ctx.builder()
    H = k("height_m")
    s = H / 2.08                      # everything is laid out for 2.08 m, then scaled
    W = k("body.width_m")
    hw = W / 2
    lo = ctx.lod > 0
    seg = 6 if not lo else 4

    # Heights (ground up)
    boot_h = 0.13 * s
    hip = 0.95 * s
    shoulder = 1.55 * s
    hs = k("head.size_m")
    head_z0 = shoulder + 0.04 * s
    head_top = head_z0 + hs
    depth = 0.30 * s                   # torso front-back (X)

    leg_w = 0.17 * s
    foot_y = hw * 0.48
    with b.part("boots", role="body", color=k("boots.color"), shade="flat"):
        for side in (-1, 1):
            b.box((0.3 * s, 0.16 * s, boot_h), loc=(0.04 * s, side * foot_y, 0), base=True)
    with b.part("legs", role="body", color=k("legs.color"), parent="boots", shade="flat"):
        for side in (-1, 1):
            b.box((leg_w, leg_w, hip - boot_h + 0.04 * s), loc=(0, side * foot_y, boot_h - 0.02 * s),
                  base=True, taper=1.12)
    with b.part("body", role="body", color=k("body.color"), parent="legs", shade="flat"):
        b.box((depth, W, shoulder - hip + 0.06 * s), loc=(0, 0, hip - 0.04 * s), base=True)
        b.box((0.12 * s, 0.12 * s, 0.1 * s), loc=(0, 0, shoulder - 0.02 * s), base=True)   # neck

    # Coat: one open shell, a U-shaped section swept up the body, flaring at the hem.
    t = k("coat.thickness_m")
    ix, iy = depth / 2 + 0.005, hw + 0.005     # inner faces touch the torso
    ox, oy = ix + t, iy + t
    lap = 0.10 * s                              # lapel half-gap: the shirt shows between
    sec = _ccw([(ox, -oy), (ox, -lap), (ix, -lap), (ix, -iy), (-ix, -iy), (-ix, iy),
                (ix, iy), (ix, lap), (ox, lap), (ox, oy), (-ox + 0.03, oy), (-ox, oy - 0.03),
                (-ox, -oy + 0.03), (-ox + 0.03, -oy)])
    hem = k("coat.hem_frac") * H
    top = shoulder + 0.03 * s
    fl = 1 + k("coat.flare_frac")
    with b.part("coat", role="body", color=k("coat.color"), parent="body", shade="flat",
                min_thickness_m=0.03):
        b.sweep([(0, 0, hem), (0, 0, hip), (0, 0, top)], sec, up=(1, 0, 0),
                scale=[fl, 1.0, 1.0])
        # Shoulder yoke closing the top of the shell around the neck
        b.box((2 * ox, 2 * oy, 0.07 * s), loc=(0, 0, top - 0.05 * s), base=True)
        # Collar standing up behind the neck
        b.box((0.08 * s, 0.26 * s, 0.12 * s), loc=(-0.08 * s, 0, top - 0.01 * s), base=True,
              color=k("trim.color"))
    with b.part("trim", role="body", color=k("trim.color"), parent="coat", shade="flat",
                collide=False, lod_max=1):
        # Hem band and the two front facings (darker trim)
        b.sweep([(0, 0, hem - 0.01 * s), (0, 0, hem + 0.06 * s)],
                [(x * 1.03, y * 1.03) for x, y in sec], up=(1, 0, 0), scale=[fl * 1.01, fl * 0.99])
        for side in (-1, 1):
            b.box((0.025 * s, 0.07 * s, top - hem - 0.05 * s),
                  loc=(ox + 0.004, side * (lap + 0.035 * s), hem + 0.04 * s), base=True)

    # Arms: sleeves as tubes from the shoulders; right (-Y) arm forward to hold the crook.
    ar = k("arms.radius_m") * s
    sy = oy + ar * 0.55
    crook_x, crook_y = 0.26 * s, -(sy + 0.07 * s)
    grip_z = 1.06 * s
    right = [(0.0, -(oy - 0.02), shoulder - 0.05 * s), (0.02 * s, -(sy + 0.02 * s), 1.24 * s),
             (crook_x - 0.07 * s, crook_y, grip_z)]
    left = [(0.0, oy - 0.02, shoulder - 0.05 * s), (-0.03 * s, sy + 0.03 * s, 1.2 * s),
            (0.03 * s, sy + 0.02 * s, 0.9 * s)]
    with b.part("arms", role="body", color=k("coat.color"), parent="coat", shade="flat"):
        for path in (right, left):
            b.tube(path, ar, segs=seg)
    with b.part("cuffs", role="body", color=k("trim.color"), parent="arms", shade="flat",
                collide=False, lod_max=0):
        for a, c in ((right[1], right[2]), (left[1], left[2])):
            f = 0.8
            p = tuple(a[i] + (c[i] - a[i]) * f for i in range(3))
            b.tube([p, c], ar * 1.12, segs=seg)
    with b.part("hands", role="body", color=k("head.color"), parent="arms", shade="flat",
                collide=False):
        hsz = 0.1 * s
        b.box((hsz, hsz * 0.9, hsz * 1.1), loc=(crook_x - 0.02 * s, crook_y, grip_z))
        b.box((hsz * 0.9, hsz * 0.8, hsz * 1.2), loc=(left[2][0] + 0.01 * s, left[2][1], left[2][2] - 0.05 * s))

    # Crook: planted pole in the right hand with a hook at the top.
    cr = k("crook.radius_m")
    R = k("crook.hook_m")
    pole_top = H - R - cr
    hook = arc_points((crook_x + R, crook_y, pole_top), R, 180, -20, n=5 if lo else 9, plane="xz")
    with b.part("crook", role="body", color=k("crook.color"), parent="hands", shade="flat",
                collide=False, min_thickness_m=0.03):
        b.tube([(crook_x, crook_y, 0.0)] + hook, cr, segs=5 if not lo else 4)

    # Head: skin block, beard, hair, cap, glasses.
    hd = hs * 0.92
    with b.part("head", role="body", color=k("head.color"), parent="body", shade="flat"):
        b.box((hd, hs * 0.86, hs), loc=(0.01 * s, 0, head_z0 - 0.02 * s), base=True)
        b.box((0.05 * s, 0.06 * s, 0.07 * s), loc=(hd / 2 + 0.02 * s, 0, head_z0 + hs * 0.42))  # nose
        for side in (-1, 1) if not lo else ():   # ears
            b.box((0.05 * s, 0.03 * s, 0.07 * s), loc=(0, side * hs * 0.44, head_z0 + hs * 0.48))
    fx = 0.01 * s + hd / 2
    with b.part("hair", role="body", color=k("hair.color"), parent="head", shade="flat"):
        # beard wrapping the jaw, moustache, messy hair at the back and sides
        b.box((0.1 * s, hs * 0.9, hs * 0.42), loc=(fx - 0.03 * s, 0, head_z0 - 0.05 * s), base=True,
              taper=1.15)
        b.box((0.04 * s, hs * 0.4, 0.035 * s), loc=(fx + 0.012 * s, 0, head_z0 + hs * 0.33))
        b.box((hd * 0.5, hs * 0.94, hs * 0.75), loc=(-hd * 0.3, 0, head_z0 + hs * 0.18), base=True)
        if not k("cap.on"):
            b.box((hd * 1.06, hs * 0.94, 0.08 * s), loc=(0.0, 0, head_top - 0.04 * s), base=True)
    if k("cap.on"):
        with b.part("cap", role="body", color=k("cap.color"), parent="head", shade="flat"):
            b.box((hd * 1.12, hs * 0.98, 0.09 * s), loc=(-0.005 * s, 0, head_top - 0.04 * s),
                  base=True, taper=0.88)
            b.box((0.11 * s, hs * 0.9, 0.03 * s), loc=(fx + 0.04 * s, 0, head_top - 0.035 * s),
                  base=True)
    gz = head_z0 + hs * 0.56
    with b.part("glasses", role="body", color=k("glasses.color"), parent="head", shade="flat",
                collide=False):
        lw = hs * 0.3
        for side in (-1, 1):
            b.box((0.03 * s, lw, hs * 0.2), loc=(fx + 0.008 * s, side * hs * 0.19, gz))
            if not lo:                            # temples back to the ears
                b.box((hd * 0.6, 0.015 * s, 0.018 * s), loc=(fx - hd * 0.28, side * hs * 0.44, gz + 0.02 * s))
        b.box((0.025 * s, hs * 0.12, 0.022 * s), loc=(fx + 0.008 * s, 0, gz + 0.02 * s))
    # One capsule for the body; the crook never collides.
    b.collider("capsule", radius=hw + t, height=H * 0.96, loc=(0, 0, H * 0.48))
    return b.finish(measure=True)
