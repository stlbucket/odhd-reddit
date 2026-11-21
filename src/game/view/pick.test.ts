import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { pickBall } from './pick';

const ray = (x: number, y: number, z: number, dx: number, dy: number, dz: number) => new THREE.Ray(new THREE.Vector3(x, y, z), new THREE.Vector3(dx, dy, dz).normalize());

describe('pickBall', () => {
  const balls = [
    { x: 0, y: 0, z: 100, r: 5 },
    { x: 0, y: 0, z: 50, r: 5 },
    { x: 30, y: 0, z: 50, r: 5 },
  ];
  it('picks the nearest ball the ray goes through', () => {
    expect(pickBall(ray(0, 0, 0, 0, 0, 1), balls)).toBe(1);
    expect(pickBall(ray(30, 0, 0, 0, 0, 1), balls)).toBe(2);
  });
  it('picks nothing when the ray goes through none, and nothing behind the camera', () => {
    expect(pickBall(ray(15, 0, 0, 0, 0, 1), balls)).toBe(-1);
    expect(pickBall(ray(0, 0, 0, 0, 0, -1), balls)).toBe(-1);
  });
  it('with slack, a near miss picks the ball it passes closest to', () => {
    expect(pickBall(ray(8, 0, 0, 0, 0, 1), balls, 0.1)).toBe(0); // 3 outside both: the far one is the smaller miss on the screen
    expect(pickBall(ray(8, 0, 0, 0, 0, 1), balls.slice(1), 0.1)).toBe(0);
    expect(pickBall(ray(21, 0, 0, 0, 0, 1), balls, 0.1)).toBe(2);
    expect(pickBall(ray(15, 0, 0, 0, 0, 1), balls, 0.05)).toBe(-1);
  });
  it('a ball the ray goes through beats a nearer one it only passes', () => {
    expect(pickBall(ray(0, 8, 0, 0, 0, 1), [{ x: 0, y: 0, z: 50, r: 5 }, { x: 0, y: 8, z: 100, r: 5 }], 0.2)).toBe(1);
  });
});
