import { FRIENDS, FRIENDS_SHOWN } from '../sim/friends';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadModel, type Loaders } from '../../assets/loaders';
import { assets, type AssetKey } from '../../assets/manifest';

/**
 * The 16 asset-library assets (public/assets/, exported from the prototype's own code-built
 * meshes by tools/export-assets.hook.js), loaded once and prepared for the view:
 *
 *  · materials: the export swapped the prototype's flat Lambert for matte Standard (glTF has no
 *    Lambert); the view swaps back to Lambert of the same colour so the look matches (the facet
 *    normals are already baked into the geometry).
 *  · draw calls: every group the prototype animates (the dog's head, tail, each leg …) keeps its
 *    node, but its mesh children are merged into ONE mesh with the colours baked into vertex
 *    colours. A dog is 7 draws instead of 19, a bull 7 instead of 17.
 *  · instanced pieces (sheep wool / head / leg, fence post / rail, tree trunk / crown, rock,
 *    hurdle bar, gun parts, star) are taken out as bare geometries.
 *
 * Model units are the game's (1 unit = 1 sim px), +x forward, +y up, as the exporter wrote them.
 */
export interface SheepParts {
  wool: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
  /** Where the four legs hang (hip joints), in the sheep's own frame. */
  hips: THREE.Vector3[];
}

export interface Models {
  sheep: SheepParts;
  /** Templates: clone() them. Child order is the prototype builders' (see the view's rigs). */
  dog: THREE.Object3D;
  bull: THREE.Object3D;
  handler: THREE.Object3D;
  /** The gate friends (sim/friends.ts), by id, each at her own height. */
  friends: Record<string, THREE.Object3D>;
  wolf: THREE.Object3D;
  mortar: THREE.Object3D;
  gun: { pin: THREE.BufferGeometry; body: THREE.BufferGeometry; glow: THREE.BufferGeometry; pinMatrix: THREE.Matrix4; swivelY: number };
  shell: THREE.BufferGeometry;
  star: THREE.BufferGeometry;
  fence: { post: THREE.BufferGeometry; rail: THREE.BufferGeometry; postColor: THREE.Color; railColor: THREE.Color; gap: number };
  gate: { post: THREE.BufferGeometry; flag: THREE.BufferGeometry; leaf: THREE.Object3D; postColor: THREE.Color; flagColor: THREE.Color; leafWidth: number };
  tree: { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry; trunkColor: THREE.Color };
  rock: THREE.BufferGeometry;
  hurdle: { bar: THREE.BufferGeometry };
  grass: THREE.Texture;
  straw: THREE.Texture;
}

const lambertCache = new Map<string, THREE.MeshLambertMaterial>();
/** One shared vertex-coloured Lambert per (side, fog) for every baked mesh. */
export function vcolMaterial(side: THREE.Side = THREE.FrontSide, fog = true): THREE.MeshLambertMaterial {
  const key = `${side}|${fog}`;
  let m = lambertCache.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ vertexColors: true, side, fog });
    m.name = `baked_vcol${side === THREE.DoubleSide ? '_double' : ''}${fog ? '' : '_nofog'}`;
    lambertCache.set(key, m);
  }
  return m;
}
const unlitCache = new Map<string, THREE.MeshBasicMaterial>();
function vcolUnlit(fog: boolean): THREE.MeshBasicMaterial {
  const key = String(fog);
  let m = unlitCache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ vertexColors: true, fog });
    m.name = 'baked_unlit';
    unlitCache.set(key, m);
  }
  return m;
}

function firstMesh(root: THREE.Object3D, name?: string): THREE.Mesh {
  let found: THREE.Mesh | null = null;
  root.traverse((o) => {
    if (!found && o instanceof THREE.Mesh && (name === undefined || o.name === name)) found = o;
  });
  if (!found) throw new Error(`model has no mesh${name ? ` named ${name}` : ''}`);
  return found;
}

function matOf(m: THREE.Mesh): THREE.MeshStandardMaterial | THREE.MeshBasicMaterial {
  return (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
}

/** The geometry, non-indexed, with only position / normal / colour, colour = material colour × vertex colour. */
function colouredGeometry(mesh: THREE.Mesh, matrix: THREE.Matrix4 | null): THREE.BufferGeometry {
  const src = mesh.geometry as THREE.BufferGeometry;
  const g0 = src.index ? src.toNonIndexed() : src.clone();
  const g = new THREE.BufferGeometry();
  const pos = g0.getAttribute('position');
  g.setAttribute('position', pos);
  if (g0.getAttribute('normal')) g.setAttribute('normal', g0.getAttribute('normal'));
  else g.computeVertexNormals();
  const c = matOf(mesh).color;
  const vc = g0.getAttribute('color');
  const n = pos.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r * (vc ? vc.getX(i) : 1);
    col[i * 3 + 1] = c.g * (vc ? vc.getY(i) : 1);
    col[i * 3 + 2] = c.b * (vc ? vc.getZ(i) : 1);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (matrix) g.applyMatrix4(matrix);
  return g;
}

/** A mesh's geometry in its parent's frame, colours baked (for instancing). */
export function bakedGeometry(mesh: THREE.Mesh, withLocal = true): THREE.BufferGeometry {
  mesh.updateMatrix();
  return colouredGeometry(mesh, withLocal ? mesh.matrix : null);
}

/**
 * Merge each node's direct mesh children into one vertex-coloured mesh (lit / unlit and
 * single / double sided kept apart), recursively. Nodes keep their transforms and order of
 * non-mesh children, so an animation rig that indexes `children` must index the result.
 */
export function bakeParts(root: THREE.Object3D, fog = true): THREE.Object3D {
  const visit = (node: THREE.Object3D) => {
    for (const c of [...node.children]) if (!(c instanceof THREE.Mesh)) visit(c);
    const meshes = node.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.children.length === 0);
    if (meshes.length === 0) return;
    const buckets = new Map<string, { geos: THREE.BufferGeometry[]; unlit: boolean; side: THREE.Side }>();
    for (const m of meshes) {
      const mat = matOf(m);
      const unlit = mat instanceof THREE.MeshBasicMaterial;
      const key = `${unlit}|${mat.side}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { geos: [], unlit, side: mat.side }));
      b.geos.push(bakedGeometry(m));
      node.remove(m);
    }
    for (const b of buckets.values()) {
      const geo = b.geos.length === 1 ? b.geos[0]! : mergeGeometries(b.geos);
      if (!geo) throw new Error('could not merge model parts');
      const mesh = new THREE.Mesh(geo, b.unlit ? vcolUnlit(fog) : vcolMaterial(b.side, fog));
      mesh.name = `${node.name || 'part'}_baked`;
      mesh.castShadow = !b.unlit;
      node.add(mesh);
    }
  };
  visit(root);
  return root;
}

function loadTexture(key: AssetKey, renderer: THREE.WebGLRenderer): Promise<THREE.Texture> {
  return new THREE.TextureLoader().loadAsync(assets[key].url).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  });
}

/** The gate friends' models (sim/friends.ts). */
const FRIEND_MODEL = { mary: 'Mary/Mary.glb', bo: 'Bo/Bo.glb', red: 'Red/Red.glb', mod: 'Mod/Mod.glb' } as const;

/** The handler's height in game units (1 unit = 0.1 m): the shepherd in his spacesuit, to the top of his helmet. */
export const HANDLER_HEIGHT = 20.8;

/**
 * Extra yaw for the handler model. The shepherd (Art/Generators/astronaut_shepherd) faces +X, which
 * is what the view's yaw assumes, so none: from the handler camera (over his shoulder toward the
 * field) you see his back.
 */
export const HANDLER_YAW = 0;

/** `obj` turned `yaw` radians about +Y. */
export function turned(obj: THREE.Object3D, yaw: number): THREE.Object3D {
  obj.rotation.y += yaw;
  obj.updateMatrixWorld(true);
  return obj;
}

/**
 * `obj` scaled to stand `height` tall with its feet at y = 0, whatever units its model was made
 * in: library versions can come in game units (the prototype exports) or metres (Blender
 * generators), and the view places the result at a game-unit position.
 */
export function toHeight(obj: THREE.Object3D, height: number): THREE.Object3D {
  const box = new THREE.Box3().setFromObject(obj);
  const h = box.max.y - box.min.y;
  if (!(h > 0)) return obj;
  const holder = new THREE.Group();
  holder.name = `${obj.name || 'model'}_fit`;
  obj.position.y -= box.min.y;
  holder.add(obj);
  holder.scale.setScalar(height / h);
  return holder;
}

const sceneOf = async (loaders: Loaders, key: AssetKey) => (await loadModel(loaders, key)).scene;

/** The model's root node (the scene's only child), detached and un-scaled at the origin. */
function rootOf(scene: THREE.Group): THREE.Object3D {
  const r = scene.children[0];
  if (!r) throw new Error('empty model');
  scene.remove(r);
  return r;
}

/** `count`, when given, is told how many files are waited for and of each as it arrives (the loading screen's bar). */
export async function loadModels(loaders: Loaders, renderer: THREE.WebGLRenderer, count?: { expect(files: number): void; arrived(): void }): Promise<Models> {
  const keys = [
    'Sheep/Sheep.glb', 'Dog/Dog.glb', 'Bull/Bull.glb', 'Shepherd/Shepherd.glb', 'Wolf/Wolf.glb', 'Mortar/Mortar.glb',
    'LaserGun/LaserGun.glb', 'MortarShell/MortarShell.glb', 'Star/Star.glb', 'FencePanel/FencePanel.glb',
    'PenGate/PenGate.glb', 'Tree/Tree.glb', 'Rock/Rock.glb', 'Hurdle/Hurdle.glb',
    ...(FRIENDS_SHOWN ? (['Mary/Mary.glb', 'Bo/Bo.glb', 'Red/Red.glb', 'Mod/Mod.glb'] as const) : []), // kept, not loaded (owner 2026-11-27)
  ] as const satisfies readonly AssetKey[];
  count?.expect(keys.length + 2);
  const counted = <T>(p: Promise<T>): Promise<T> => p.then((v) => {
    count?.arrived();
    return v;
  });
  const [scenes, grass, straw] = await Promise.all([
    Promise.all(keys.map((k) => counted(sceneOf(loaders, k)))),
    counted(loadTexture('GrassGround/GrassGround.png', renderer)),
    counted(loadTexture('StrawGround/StrawGround.png', renderer)),
  ]);
  const byKey = new Map(keys.map((k, i) => [k, scenes[i]!]));
  const get = (k: (typeof keys)[number]) => byKey.get(k)!;

  // white-coloured bare geometry (the instance colour paints it)
  const bare = (m: THREE.Mesh) => {
    const g = (m.geometry as THREE.BufferGeometry).clone();
    g.deleteAttribute('uv');
    if (g.getAttribute('color')) g.deleteAttribute('color');
    return g;
  };

  // Sheep: Wool / Head / Leg1-4 under a root scaled to the default body length (the view scales it itself)
  const sheepRoot = rootOf(get('Sheep/Sheep.glb'));
  const legs = [1, 2, 3, 4].map((k) => firstMesh(sheepRoot, `Leg${k}`));
  const sheep: SheepParts = {
    wool: bare(firstMesh(sheepRoot, 'Wool')), // white: the instance colour is the wool (kind, alarm, score flash)
    head: bakedGeometry(firstMesh(sheepRoot, 'Head'), false),
    leg: bakedGeometry(legs[0]!, false),
    hips: legs.map((l) => l.position.clone()),
  };

  const rig = (k: (typeof keys)[number], fog = true) => {
    const r = rootOf(get(k));
    r.scale.set(1, 1, 1); // the export's root scale (dog 1.25, bull 13, wolf 1.45): the view sets its own
    return bakeParts(r, fog);
  };

  // LaserGun: pin + swivel (lit body, unlit glow): instanced, so take the pieces out
  const gunRoot = rootOf(get('LaserGun/LaserGun.glb'));
  const pin = gunRoot.children.find((c) => c instanceof THREE.Mesh) as THREE.Mesh;
  const swivel = gunRoot.children.find((c) => !(c instanceof THREE.Mesh))!;
  const swMeshes = swivel.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
  const lit = swMeshes.filter((m) => !(matOf(m) instanceof THREE.MeshBasicMaterial)).map((m) => bakedGeometry(m));
  const glow = swMeshes.filter((m) => matOf(m) instanceof THREE.MeshBasicMaterial).map((m) => bakedGeometry(m));
  pin.updateMatrix();

  const fenceRoot = rootOf(get('FencePanel/FencePanel.glb'));
  const postA = firstMesh(fenceRoot, 'PostA');
  const postB = firstMesh(fenceRoot, 'PostB');
  const rail = firstMesh(fenceRoot, 'Rail1');

  const gateRoot = rootOf(get('PenGate/PenGate.glb'));
  const leaf = gateRoot.getObjectByName('Leaf')!;
  const leafBar = firstMesh(leaf, 'Bar');
  gateRoot.remove(leaf);
  const leafW = leafBar.scale.x; // the export's leaf: gateWidth − 3 long
  leaf.position.set(0, 0, 0);
  leaf.rotation.set(0, 0, 0);
  bakeParts(leaf);

  const treeRoot = rootOf(get('Tree/Tree.glb'));
  const trunk = firstMesh(treeRoot, 'Trunk');
  const shellMesh = firstMesh(get('MortarShell/MortarShell.glb'));
  const starMesh = firstMesh(get('Star/Star.glb'));
  const hurdleBar = firstMesh(get('Hurdle/Hurdle.glb'), 'Bar1');
  const rockMesh = firstMesh(get('Rock/Rock.glb'));

  return {
    sheep,
    dog: rig('Dog/Dog.glb'),
    bull: rig('Bull/Bull.glb'),
    handler: toHeight(turned(rig('Shepherd/Shepherd.glb'), HANDLER_YAW), HANDLER_HEIGHT),
    // built facing +X, as the handler is (Art/Generators/gate_friends)
    friends: FRIENDS_SHOWN ? Object.fromEntries(FRIENDS.map((f) => [f.id, toHeight(rig(FRIEND_MODEL[f.id]), f.height)])) : {},
    wolf: rig('Wolf/Wolf.glb', false),
    mortar: rig('Mortar/Mortar.glb'),
    gun: {
      pin: bakedGeometry(pin),
      body: mergeGeometries(lit)!,
      glow: mergeGeometries(glow)!,
      pinMatrix: pin.matrix.clone(),
      swivelY: swivel.position.y,
    },
    shell: bare(shellMesh),
    star: bare(starMesh),
    fence: {
      post: bare(postA),
      rail: bare(rail),
      postColor: matOf(postA).color.clone(),
      railColor: matOf(rail).color.clone(),
      gap: postB.position.x - postA.position.x,
    },
    gate: {
      post: bare(firstMesh(gateRoot, 'GatePostL')),
      flag: bare(firstMesh(gateRoot, 'FlagL')),
      leaf,
      postColor: matOf(firstMesh(gateRoot, 'GatePostL')).color.clone(),
      flagColor: matOf(firstMesh(gateRoot, 'FlagL')).color.clone(),
      leafWidth: leafW,
    },
    tree: { trunk: bare(trunk), crown: bare(firstMesh(treeRoot, 'Crown')), trunkColor: matOf(trunk).color.clone() },
    rock: bare(rockMesh),
    hurdle: { bar: bare(hurdleBar) },
    grass,
    straw,
  };
}
