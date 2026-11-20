import type { WebGLRenderer } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { assets, type AssetKey } from './manifest';

/**
 * One GLTFLoader wired for compressed glTF: Draco and Meshopt geometry, KTX2 (Basis) textures.
 * The Draco and Basis decoders are served from `decoders/` (vite.config.ts copies them out of
 * the pinned `three` package into public/decoders/); Meshopt's decoder is bundled.
 * Paths are relative, so they work under any base path.
 */
export interface Loaders {
  gltf: GLTFLoader;
  ktx2: KTX2Loader;
  draco: DRACOLoader;
  dispose(): void;
}

export function createLoaders(renderer: WebGLRenderer): Loaders {
  const draco = new DRACOLoader().setDecoderPath('decoders/draco/');
  const ktx2 = new KTX2Loader().setTranscoderPath('decoders/basis/').detectSupport(renderer);
  const gltf = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  return {
    gltf,
    ktx2,
    draco,
    dispose() {
      draco.dispose();
      ktx2.dispose();
    },
  };
}

/** Load a model from the asset manifest by key. */
export function loadModel(loaders: Loaders, key: AssetKey): Promise<GLTF> {
  const entry: { url: string; kind: string } = assets[key];
  if (entry.kind !== 'model') return Promise.reject(new Error(`asset ${String(key)} is a ${entry.kind}, not a model`));
  return loaders.gltf.loadAsync(entry.url);
}
