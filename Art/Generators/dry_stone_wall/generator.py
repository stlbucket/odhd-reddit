"""Dry-stone wall segment along X, ends flush at x = +-L/2 so segments tile end to end."""
from weld_kit import kinds, knob

KINDS = kinds("straight")
KNOBS = [
    knob("length_m", 3.2, 1.0, 6.0, label="Length", group="size"),
    knob("height_m", 0.9, 0.5, 1.5, label="Height (with coping)", group="size"),
    knob("thickness_m", 0.4, 0.25, 0.7, label="Thickness at the base", group="size"),
    knob("batter_frac", 0.8, 0.6, 1.0, label="Top width (of the base)"),
    knob("stones.courses_count", 5, 2, 7, label="Courses"),
    knob("stones.length_m", 0.38, 0.2, 0.7, label="Stone length"),
    knob("stones.proud_m", 0.025, 0.01, 0.05, label="How far stones stand proud"),
    knob("coping.height_m", 0.2, 0.1, 0.3, label="Coping stone height"),
    knob("coping.spacing_m", 0.16, 0.1, 0.3, label="Coping spacing"),
    knob("stones.color", "stone", palette=True),
    knob("stones.dark", "stone_dark", palette=True),
    knob("stones.light", "stone_light", palette=True),
]


def build(ctx):
    k, b = ctx.knob, ctx.builder()
    L, H, T = k("length_m"), k("height_m"), k("thickness_m")
    rng = ctx.rng
    lo = ctx.lod > 0
    ch = k("coping.height_m")
    body_h = H - ch * 0.85
    tt = T * k("batter_frac")
    pr = k("stones.proud_m")
    cols = [k("stones.color"), k("stones.dark"), k("stones.light")]
    with b.part("core", role="body", color=k("stones.dark"), shade="flat"):
        # battered core the stones sit on (never floating), ends flush for tiling
        # a trapezoid section swept along X: battered sides, square ends (a box taper would
        # also shorten the top in X and leave the end stones hanging)
        a0, a1 = T / 2 - pr, tt / 2 - pr
        b.sweep([(-L / 2, 0, 0), (L / 2, 0, 0)], [(0, -a0), (body_h, -a1), (body_h, a1), (0, a0)],
                up=(0, 0, 1))
    lod = ctx.lod
    n = max(2, k("stones.courses_count") - lod)          # fewer, longer stones per LOD
    sl = k("stones.length_m") * (1.0, 1.5, 2.8)[min(lod, 2)]
    with b.part("stones", role="body", color=k("stones.color"), parent="core", shade="flat"):
        z = 0.0
        for row in range(n):
            ch_row = body_h / n
            frac = (z + ch_row / 2) / body_h
            w = T + (tt - T) * frac                    # wall width at this height
            for face in (-1, 1):
                x = -L / 2
                first = True
                while x < L / 2 - 1e-4:
                    ln = sl * rng.uniform(0.7, 1.3) * (0.5 if first and row % 2 else 1.0)
                    first = False
                    if L / 2 - (x + ln) < sl * 0.35:
                        ln = L / 2 - x                  # last stone ends flush
                    hh = ch_row * rng.uniform(0.72, 0.97)
                    d = pr * 3.5 + rng.uniform(0, pr)
                    y = face * (w / 2 - d / 2 + pr * 0.3)
                    tilt = 0.0 if lo else rng.uniform(-4, 4)
                    b.box((ln - 0.015, d, hh), loc=(x + ln / 2, y, z + (ch_row - hh) * rng.uniform(0.2, 0.8)),
                          base=True, rot=(0, tilt, 0), color=cols[rng.randrange(3)])
                    x += ln
            z += ch_row
    with b.part("coping", role="body", color=k("stones.color"), parent="core", shade="flat"):
        sp = k("coping.spacing_m") * (1.0 + 0.6 * lod)
        m = max(2, int(round(L / sp)))
        step = L / m
        for i in range(m):
            x = -L / 2 + step * (i + 0.5)
            hh = ch * rng.uniform(0.85, 1.0)
            tilt = rng.uniform(-8, 8)
            b.box((step * 0.8, tt * 1.05, hh), loc=(x, 0, body_h - 0.03), base=True,
                  rot=(0, tilt, 0), color=cols[rng.randrange(3)])
    b.socket("start", (-L / 2, 0, 0))
    b.socket("end", (L / 2, 0, 0))
    b.collider("box", size=(L, T, H), loc=(0, 0, H / 2))
    return b.finish(measure=True)
