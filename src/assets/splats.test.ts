import { describe, expect, it, vi } from 'vitest';

// The manifest a game with one splat and one model would generate (`pnpm manifest`).
vi.mock('./manifest', () => ({
  assets: {
    'Yard/yard.spz': { url: 'assets/Yard/yard.spz', kind: 'splat' },
    'Crate/crate.glb': { url: 'assets/Crate/crate.glb', kind: 'model' },
  },
}));

// Spark decodes in Web Workers with WebGL at render time; in Node the test checks what the
// helper hands it.
const made: { url?: string }[] = [];
vi.mock('@sparkjsdev/spark', () => ({
  SplatMesh: class {
    name = '';
    initialized: Promise<unknown>;
    constructor(opts: { url?: string }) {
      made.push(opts);
      this.initialized = Promise.resolve(this);
    }
  },
}));

const { loadSplat, splatUrl } = await import('./splats');

describe('splats', () => {
  it('loads a splat from the manifest through Spark', async () => {
    const mesh = await loadSplat('Yard/yard.spz' as never);
    expect(made).toEqual([{ url: 'assets/Yard/yard.spz' }]);
    expect(mesh.name).toBe('Yard/yard.spz');
  });

  it('refuses an asset that is not a splat', () => {
    expect(() => splatUrl('Crate/crate.glb' as never)).toThrow(/is a model, not a splat/);
  });

  it('the pinned Spark loads in Node and exports what the helper uses', async () => {
    const real = await vi.importActual<typeof import('@sparkjsdev/spark')>('@sparkjsdev/spark');
    expect(typeof real.SplatMesh).toBe('function');
    expect(typeof real.SparkRenderer).toBe('function');
  });
});
