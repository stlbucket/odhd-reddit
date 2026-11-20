import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { cameraPose, dumpScene, framePreview } from './bridge';
import { fingerprint, frameTimeStats, percentile, smokeParams } from './stats';

describe('stats', () => {
  it('computes nearest-rank percentiles', () => {
    const xs = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(xs, 50)).toBe(50);
    expect(percentile(xs, 95)).toBe(95);
    expect(percentile(xs, 100)).toBe(100);
    expect(percentile([], 50)).toBe(0);
  });

  it('summarizes frame times and drops junk samples', () => {
    const s = frameTimeStats([16, 17, 15, Number.NaN, -1, 40]);
    expect(s.count).toBe(4);
    expect(s.min).toBe(15);
    expect(s.max).toBe(40);
    expect(s.p50).toBe(16);
    expect(frameTimeStats([]).count).toBe(0);
  });

  it('fingerprints are stable 8-hex strings', () => {
    expect(fingerprint('abc')).toMatch(/^[0-9a-f]{8}$/);
    expect(fingerprint('abc')).toBe(fingerprint('abc'));
    expect(fingerprint('abc')).not.toBe(fingerprint('abd'));
  });

  it('parses smoke params with sane defaults and limits', () => {
    expect(smokeParams('')).toEqual({ smoke: false, frames: 300, warmup: 10 });
    expect(smokeParams('?smoke=1&frames=120&warmup=0')).toEqual({ smoke: true, frames: 120, warmup: 0 });
    expect(smokeParams('?smoke=1&frames=-5').frames).toBe(300);
    expect(smokeParams('?smoke=1&frames=0').frames).toBe(1);
    expect(smokeParams('?frames=99999999').frames).toBe(100_000);
  });
});

describe('bridge', () => {
  it('dumps the scene graph as JSON with depth and node limits', () => {
    const scene = new THREE.Scene();
    scene.name = 'World';
    const group = new THREE.Group();
    group.name = 'Props';
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ name: 'Wood' }));
    mesh.name = 'crate';
    mesh.userData = { kind: 'crate', fn: () => 1 };
    group.add(mesh);
    scene.add(group);

    const full = dumpScene(scene);
    expect(JSON.parse(JSON.stringify(full))).toEqual(full);
    const crate = full.children?.[0]?.children?.[0];
    expect(crate?.name).toBe('crate');
    expect(crate?.mesh).toMatchObject({ geometry: 'BoxGeometry', vertices: 24, material: 'Wood' });
    expect(crate?.userData).toEqual({ kind: 'crate' });

    const shallow = dumpScene(scene, { maxDepth: 1 });
    expect(shallow.children?.[0]?.children).toBeUndefined();
    expect(shallow.children?.[0]?.truncated).toBe(1);
    expect(dumpScene(scene, { maxNodes: 1 }).truncated).toBe(1);
  });

  it('reports the camera pose', () => {
    const cam = new THREE.PerspectiveCamera(60, 2, 0.1, 100);
    cam.position.set(0, 0, 5);
    cam.lookAt(0, 0, 0);
    const pose = cameraPose(cam);
    expect(pose.position).toEqual([0, 0, 5]);
    expect(pose.direction[2]).toBeCloseTo(-1, 4);
    expect(pose.fov).toBe(60);
  });

  it('frames a previewed asset along the camera direction', () => {
    const f = framePreview([0, 0.5, 0], [1, 1, 1], [0, 0, -1], 60, 1);
    expect(f.lookAt).toEqual([0, 0.5, 0]);
    expect(f.position[0]).toBeCloseTo(0, 4);
    expect(f.position[1]).toBeCloseTo(0.5, 4);
    // The bounding sphere (radius ~0.87) fits the 60 degree view with a margin.
    expect(f.position[2]).toBeGreaterThan(1.9);
    expect(f.position[2]).toBeLessThan(2.2);
    // A narrow window backs off further; a zero direction still gives a usable view.
    expect(framePreview([0, 0, 0], [1, 1, 1], [0, 0, -1], 60, 0.5).position[2]).toBeGreaterThan(f.position[2]);
    const fallback = framePreview([0, 0, 0], [2, 2, 2], [0, 0, 0], 55, 1.5);
    expect(fallback.position.every(Number.isFinite)).toBe(true);
    expect(fallback.position[1]).toBeGreaterThan(0);
  });
});
