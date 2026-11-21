import * as THREE from 'three';
import { decal } from './course';

/** The sim's `goldTurn` as the view reads it (flock.ts, THE TURN). */
export interface TurnState {
  pos: { x: number; y: number };
  green: number;
  phase: 'ring' | 'turn' | 'bolt';
}

/** The ring's outer edge and its width, and the marker's reach either side of it, in body lengths. */
const RING = { outer: 1.3, inner: 1.0, markIn: 0.9, markOut: 1.4, markArc: 0.16 };
const arc = (r0: number, r1: number, from: number, len: number) => new THREE.RingGeometry(r0, r1, 64, 1, from, len).rotateX(-Math.PI / 2);

/**
 * The golden ewe's turn (owner 2026-11-21): the ring on the ground round her. Part of it is green, centred on
 * the way away from her herdlet, the rest red, and a white marker goes round it. It is part of the game, not
 * a debug overlay: O does not hide it.
 */
export class TurnRing {
  readonly group = new THREE.Group();
  private readonly red: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly green: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly mark: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private fracKey = -1;

  constructor(scene: THREE.Object3D) {
    this.group.name = 'turn_ring';
    this.group.visible = false;
    scene.add(this.group);
    const mk = (name: string, geo: THREE.BufferGeometry, color: number, opacity: number, y: number, order: number) => {
      const m = new THREE.Mesh(geo, decal(color, opacity));
      m.name = name;
      m.position.y = y;
      m.renderOrder = order;
      this.group.add(m);
      return m;
    };
    this.red = mk('turn_red', new THREE.BufferGeometry(), 0xd0402e, 0.92, 0, 8);
    this.green = mk('turn_green', new THREE.BufferGeometry(), 0x1fa64a, 0.95, 0.02, 9);
    this.mark = mk('turn_mark', arc(RING.markIn, RING.markOut, -RING.markArc / 2, RING.markArc), 0xffffff, 1, 0.06, 10);
  }

  /** `gt`: the sim's game (null: none). `L`: a body length in sim px. `greenFrac`: the green share of the ring. `angle`: where the marker is (rad, sim axes). */
  update(gt: TurnState | null, L: number, greenFrac: number, angle: number): void {
    this.group.visible = !!gt;
    if (!gt) return;
    const key = Math.round(greenFrac * 1000);
    if (key !== this.fracKey) {
      // both arcs are built with the green one centred on angle 0: the group's turn puts it where the sim has it
      const half = Math.PI * Math.min(1, Math.max(0, greenFrac));
      this.red.geometry.dispose();
      this.green.geometry.dispose();
      this.green.geometry = arc(RING.inner, RING.outer, -half, 2 * half);
      this.red.geometry = arc(RING.inner, RING.outer, half, 2 * Math.PI - 2 * half);
      this.fracKey = key;
    }
    this.group.position.set(gt.pos.x, 0.74, gt.pos.y);
    this.group.scale.set(L, 1, L);
    // a turn of -a about y takes the geometry's angle 0 to the sim's angle a (x east, y south)
    this.red.rotation.y = this.green.rotation.y = -gt.green;
    this.mark.rotation.y = -angle;
    // once it is settled the arc that was hit stays bright and the other fades
    this.green.material.opacity = gt.phase === 'bolt' ? 0.3 : 0.95;
    this.red.material.opacity = gt.phase === 'turn' ? 0.3 : 0.92;
  }
}
