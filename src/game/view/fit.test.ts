import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { toHeight } from './models';

const box = (h: number, y0: number): THREE.Object3D => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, h, 1));
  m.position.y = y0 + h / 2;
  const g = new THREE.Group();
  g.add(m);
  return g;
};

describe('toHeight', () => {
  it('scales a metre-sized model up to the game height with its feet on the ground', () => {
    const fit = toHeight(box(2.08, 0), 20.8);
    const b = new THREE.Box3().setFromObject(fit);
    expect(b.max.y - b.min.y).toBeCloseTo(20.8, 5);
    expect(b.min.y).toBeCloseTo(0, 5);
  });
  it('leaves a model already at the game height the same size, and lifts a sunk one', () => {
    const fit = toHeight(box(20.8, -1), 20.8);
    const b = new THREE.Box3().setFromObject(fit);
    expect(b.max.y - b.min.y).toBeCloseTo(20.8, 5);
    expect(b.min.y).toBeCloseTo(0, 5);
  });
});
