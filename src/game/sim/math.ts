// Ported from web/sheep/lib/sheep-sim.js (§1 SIM helpers: vec2, PRNG, hull, obstacle items) (the prototype, a classic script) to an ES module.
// Behaviour is byte-for-byte the prototype's: only `export`, imports and type annotations were added.
import { DMath } from '../../core/dmath'; // the maths every engine rounds alike: never Math.sin and its relatives here (eslint)
// ============================================================================
// §1 SIM  ◀── PURE, DOM-FREE — ports to Godot FlockSim 1:1.
//   NOTHING here may touch canvas / document / window / lil-gui.
//   Phase 0: vec2 helpers only.
// ============================================================================
export const vec2 = {
  add:  (a: any, b: any) => ({ x: a.x + b.x, y: a.y + b.y }),
  sub:  (a: any, b: any) => ({ x: a.x - b.x, y: a.y - b.y }),
  scale:(a: any, s: any) => ({ x: a.x * s,   y: a.y * s   }),
  len:  (a: any)    => DMath.hypot(a.x, a.y),
  norm: (a: any) => {
    const l = DMath.hypot(a.x, a.y)
    return l > 1e-9 ? { x: a.x / l, y: a.y / l } : { x: 0, y: 0 }
  },
  dist: (a: any, b: any) => DMath.hypot(a.x - b.x, a.y - b.y),
}

export function clampLen(v: any, max: any) {
  const l = DMath.hypot(v.x, v.y)
  if (l > max && l > 1e-9) return { x: (v.x / l) * max, y: (v.y / l) * max }
  return v
}

// Hermite smoothstep; returns 0 at e0 → 1 at e1 (params may be reversed).
export function angleDiff(a: any, b: any) { // signed smallest difference a−b, wrapped to [−π, π]
  let d = (a - b) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}
export function smoothstep(e0: any, e1: any, x: any) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

// POC-v9 (E6/D3): a cone's FULL width in degrees — measured where the cos^k
// falloff crosses HALF strength, the same contour §2's drawEye draws — to
// the equivalent cos^k exponent: k = ln ½ / ln cos(width/2).
export function coneKFromDeg(deg: any) {
  const c = DMath.cos(Math.min(178, Math.max(1, deg)) / 2 * Math.PI / 180)
  return DMath.log(0.5) / DMath.log(Math.max(1e-6, c))
}

// Distance from point p to segment a→b (for path-deviation scoring).
export function distToSeg(p: any, a: any, b: any) {
  const abx = b.x - a.x, aby = b.y - a.y
  const len2 = abx * abx + aby * aby
  let t = len2 > 1e-9 ? ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2 : 0
  t = Math.max(0, Math.min(1, t))
  return DMath.hypot(p.x - (a.x + t * abx), p.y - (a.y + t * aby))
}

// Tiny seeded PRNG (mulberry32) — pure & reproducible so P7 reseed replays a run.
export function makePRNG(seed: any) {
  let a = seed >>> 0
  return function () {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Convex hull (Andrew's monotone chain) — POC-v6 P0: the herd PERIMETER is a
// sim concept now (the dog flanks along it, C8), so the hull lives here and §2
// only draws it. Pure math, DOM-free. — returns vertices in cross>0 order
// (algebraic CCW; collinear points dropped). 0/1/2-point inputs pass through.
export function convexHull(pts: any) {
  if (pts.length < 3) return pts.slice()
  const p = pts.slice().sort((a: any, b: any) => a.x - b.x || a.y - b.y)
  const cross = (o: any, a: any, b: any) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower = []
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop()
    lower.push(q)
  }
  const upper = []
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop()
    upper.push(q)
  }
  lower.pop(); upper.pop()
  return lower.concat(upper)
}

// Distance from a point to the hull: 0 inside; else the nearest edge (1 vertex
// → point distance, 2 → segment). Hull order is the cross>0 chain above.
export function distToHull(hull: any, pt: any) {
  const n = hull.length
  if (n === 0) return Infinity
  if (n === 1) return DMath.hypot(pt.x - hull[0].x, pt.y - hull[0].y)
  const segDist = (a: any, b: any) => {
    const vx = b.x - a.x, vy = b.y - a.y, L2 = vx * vx + vy * vy
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((pt.x - a.x) * vx + (pt.y - a.y) * vy) / L2)) : 0
    return DMath.hypot(pt.x - (a.x + t * vx), pt.y - (a.y + t * vy))
  }
  if (n === 2) return segDist(hull[0], hull[1])
  let inside = true, best = Infinity
  for (let i = 0; i < n; i++) {
    const a = hull[i], b = hull[(i + 1) % n]
    if ((b.x - a.x) * (pt.y - a.y) - (b.y - a.y) * (pt.x - a.x) < 0) inside = false // cross>0 order → inside is left
    best = Math.min(best, segDist(a, b))
  }
  return inside ? 0 : best
}

// What an obstacle LOOKS like, derived from its own seed — the trees of a stand
// or the boulders of a rock, as discs {x, y, r, tone} inside the obstacle's
// collision circle. Pure data (no DOM), so all three pages draw the same
// stand; the sim itself never reads it.
export function obstacleItems(o: any) {
  if (o.kind === 'hurdle') return [] // a drive-gate panel disc (POC-v14) — pages draw the panels from sim.driveGates
  const rnd = makePRNG(o.seed), items = []
  if (o.kind === 'rocks') {
    items.push({ x: o.x, y: o.y, r: o.r * 0.95, tone: rnd() })
    const extra = Math.floor(rnd() * 3)
    for (let k = 0; k < extra; k++) {
      const a = rnd() * Math.PI * 2, r = o.r * (0.25 + rnd() * 0.2)
      items.push({ x: o.x + DMath.cos(a) * (o.r - r), y: o.y + DMath.sin(a) * (o.r - r), r, tone: rnd() })
    }
    return items
  }
  const n = Math.max(2, Math.min(9, Math.round((o.r / 14) * (o.r / 14) * 0.9)))
  for (let k = 0; k < n; k++) {
    const r = Math.min(o.r * 0.75, 9 + rnd() * 6)
    let best = null, bestD = -1
    for (let t = 0; t < 8; t++) { // best-of-8: spread the crowns over the stand
      const a = rnd() * Math.PI * 2, d = (o.r - r * 0.8) * Math.sqrt(rnd())
      const c = { x: o.x + DMath.cos(a) * d, y: o.y + DMath.sin(a) * d }
      const near = items.length ? Math.min(...items.map((q) => DMath.hypot(q.x - c.x, q.y - c.y))) : Infinity
      if (near > bestD) { bestD = near; best = c }
    }
    items.push({ x: best!.x, y: best!.y, r, tone: rnd() })
  }
  return items
}

