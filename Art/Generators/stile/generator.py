"""Wooden stile: two posts, two rails along X, a step plank either side (front -Y, back +Y)."""
from weld_kit import kinds, knob

KINDS = kinds("step")
KNOBS = [
    knob("width_m", 1.0, 0.6, 1.6, label="Width (post to post, outside)", group="size"),
    knob("depth_m", 0.6, 0.4, 1.0, label="Depth (step to step, outside)", group="size"),
    knob("height_m", 1.2, 0.9, 1.6, label="Post height", group="size"),
    knob("posts.size_m", 0.12, 0.08, 0.18, label="Post size"),
    knob("rails.count", 2, 1, 3),
    knob("rails.top_frac", 0.8, 0.6, 0.9, label="Top rail height (of post)"),
    knob("step.height_m", 0.38, 0.25, 0.5, label="Step height"),
    knob("step.width_m", 0.18, 0.12, 0.25, label="Step plank width"),
    knob("posts.color", "fence_post", palette=True),
    knob("rails.color", "rail", palette=True),
    knob("step.color", "wood_light", palette=True),
]


def build(ctx):
    k, b = ctx.knob, ctx.builder()
    W, D, H = k("width_m"), k("depth_m"), k("height_m")
    P = k("posts.size_m")
    px = W / 2 - P / 2
    with b.part("posts", role="body", color=k("posts.color"), shade="flat"):
        for sx in (-1, 1):
            b.box((P, P, H), loc=(sx * px, 0, 0), base=True)
            if ctx.lod == 0:
                b.box((P * 1.15, P * 1.15, 0.05), loc=(sx * px, 0, H - 0.04), base=True)   # cap
    n = k("rails.count")
    rt = H * k("rails.top_frac")
    with b.part("rails", role="body", color=k("rails.color"), parent="posts", shade="flat"):
        for j in range(n if ctx.lod < 2 else 1):
            z = rt - j * (rt - H * 0.3) / max(n - 1, 1) if n > 1 else rt
            b.box((W - P * 0.6, P * 0.45, P * 0.8), loc=(0, -P * 0.1, z - P * 0.4), base=True)
    sh, sw = k("step.height_m"), k("step.width_m")
    sy = D / 2 - sw / 2
    with b.part("step", role="body", color=k("step.color"), parent="posts", shade="flat"):
        for side in (-1, 1):
            # plank between the posts' sides, on two short stakes, tied into the posts by a bearer
            b.box((W * 0.9, sw, 0.05), loc=(0, side * sy, sh - 0.05), base=True)
            for sx in ((-1, 1) if ctx.lod < 2 else ()):
                b.box((0.07, 0.07, sh - 0.04), loc=(sx * W * 0.3, side * sy, 0), base=True,
                      color=k("posts.color"))
                if ctx.lod > 0:
                    continue
                b.box((0.06, D / 2 - sw * 0.2, 0.07), loc=(sx * px, side * (D / 4), sh - 0.12), base=True,
                      color=k("posts.color"))
    b.collider("box", size=(W, P, H), loc=(0, 0, H / 2))
    for side in (-1, 1):
        b.collider("box", size=(W * 0.9, sw, sh), loc=(0, side * sy, sh / 2))
    return b.finish(measure=True)
