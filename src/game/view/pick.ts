import type * as THREE from 'three';

/** Something a click can land on: a sphere at (x, y, z) world, radius `r`. */
export interface Ball {
  x: number;
  y: number;
  z: number;
  r: number;
}

/**
 * Which ball a ray picks, or -1. A ray through a ball picks the nearest such ball; a ray that only
 * passes close picks the one it misses by the smallest angle. `slack` is how much wider a ball
 * counts for every unit of distance from the ray's origin (a finger's width on the screen).
 */
export function pickBall(ray: THREE.Ray, balls: readonly Ball[], slack = 0): number {
  const o = ray.origin;
  const d = ray.direction;
  let hit = -1;
  let hitT = Infinity;
  let near = -1;
  let nearMiss = Infinity;
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i]!;
    const vx = b.x - o.x;
    const vy = b.y - o.y;
    const vz = b.z - o.z;
    const t = vx * d.x + vy * d.y + vz * d.z;
    if (t <= 0) continue; // behind the camera
    const off = Math.sqrt(Math.max(0, vx * vx + vy * vy + vz * vz - t * t));
    if (off <= b.r) {
      if (t < hitT) {
        hitT = t;
        hit = i;
      }
    } else if (off <= b.r + slack * t) {
      const miss = (off - b.r) / t;
      if (miss < nearMiss) {
        nearMiss = miss;
        near = i;
      }
    }
  }
  return hit >= 0 ? hit : near;
}
