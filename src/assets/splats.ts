import type { SplatMesh } from '@sparkjsdev/spark';
import { assets, type AssetKey } from './manifest';

/**
 * Gaussian splats (a scanned room, a captured statue) through Spark (`@sparkjsdev/spark`, MIT,
 * pinned in package.json), the splat renderer for three.js. Weld's asset import puts a splat
 * asset's file (`.spz` preferred, `.ply`, `.splat`) in public/assets/<Asset>/, and the manifest
 * lists it with kind `splat`.
 *
 *   const yard = await loadSplat('Yard/yard.spz');
 *   scene.add(yard);            // a THREE.Object3D: position, rotate and scale it like a mesh
 *   ...
 *   yard.dispose();             // when the level unloads
 *
 * Spark is imported on first use, so a game without splats never ships it. Splats have NO
 * collision: pair each one with a simple collision proxy (a hidden box or convex-hull mesh asset)
 * in the physics world. Splats are heavy: keep them inside the splat budget (budgets.json
 * `bundle.splatFileKB`; Weld checks the point count when the asset is added).
 */
export function splatUrl(key: AssetKey): string {
  const entry: { url: string; kind: string } = assets[key];
  if (entry.kind !== 'splat') throw new Error(`asset ${String(key)} is a ${entry.kind}, not a splat`);
  return entry.url;
}

/** Load a splat from the asset manifest by key; resolves once its splats are decoded. */
export async function loadSplat(key: AssetKey): Promise<SplatMesh> {
  const url = splatUrl(key);
  const { SplatMesh } = await import('@sparkjsdev/spark');
  const mesh = new SplatMesh({ url });
  await mesh.initialized;
  mesh.name = String(key);
  return mesh;
}
