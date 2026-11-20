// Injected by tools/export-assets.js at the end of web/sheep/3d-assault.html's render module, so it runs in
// that module's scope and can call the page's own builders (buildDog, buildBull, woolGeo, MAT, ...).
// It never runs on the real page. window.__exportAssets() resolves to
//   [{ name, kind, note, meta, files: { '<file name>': '<base64>' } }]
// Models are exported in the game's own units (1 unit = 1 sim px; a sheep is about 12 long), +x forward, +y up.
window.__exportAssets = async () => {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
  const exporter = new GLTFExporter()
  const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s) }
  const dataB64 = (url) => url.slice(url.indexOf(',') + 1)

  // glTF has no flat-shading flag and no Lambert material: bake the facets into the normals and
  // swap each material for a matte standard one of the same colour (basic materials stay unlit).
  const flatGeo = new Map(), stdMat = new Map()
  const flat = (g) => { if (!flatGeo.has(g)) { const f = g.index ? g.toNonIndexed() : g.clone(); f.computeVertexNormals(); flatGeo.set(g, f) } return flatGeo.get(g) }
  const std = (m) => {
    if (!stdMat.has(m)) {
      const o = m.isMeshBasicMaterial
        ? new THREE.MeshBasicMaterial({ color: m.color, side: m.side })
        : new THREE.MeshStandardMaterial({ color: m.color, roughness: 1, metalness: 0, vertexColors: m.vertexColors, side: m.side })
      o.name = (m.isMeshBasicMaterial ? 'unlit_' : 'matte_') + (m.vertexColors ? 'vertex_' : '') + m.color.getHexString()
      stdMat.set(m, o)
    }
    return stdMat.get(m)
  }
  const bake = (root) => {
    root.traverse((o) => { if (o.isMesh) { if (o.material.flatShading) o.geometry = flat(o.geometry); o.material = std(o.material) } })
    root.position.set(0, 0, 0); root.rotation.set(0, 0, 0)
    root.updateMatrixWorld(true)
    return root
  }

  // one review picture per model: three-quarter view on a plain backdrop
  const pr = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  pr.setSize(768, 768, false)
  const ps = new THREE.Scene()
  ps.background = new THREE.Color(0xdfe6ea)
  ps.add(new THREE.HemisphereLight(0xffffff, 0x8a94a0, 1.6))
  const key = new THREE.DirectionalLight(0xfff4dc, 2.4); key.position.set(-2, 4, 3); ps.add(key)
  const pc = new THREE.PerspectiveCamera(28, 1, 0.01, 10000)
  const preview = (root) => {
    ps.add(root)
    const sph = new THREE.Box3().setFromObject(root).getBoundingSphere(new THREE.Sphere())
    const dist = sph.radius / Math.sin(THREE.MathUtils.degToRad(14)) * 1.04
    pc.position.copy(sph.center).add(new V3(0.8, 0.5, 1).normalize().multiplyScalar(dist))
    pc.near = dist / 100; pc.far = dist * 4; pc.updateProjectionMatrix(); pc.lookAt(sph.center)
    pr.render(ps, pc)
    ps.remove(root)
    return dataB64(pr.domElement.toDataURL('image/png'))
  }
  const measure = (root) => {
    let tris = 0
    root.traverse((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 })
    const s = new THREE.Box3().setFromObject(root).getSize(new V3())
    return { triangles: Math.round(tris), size: [s.x, s.y, s.z].map((v) => Math.round(v * 100) / 100) }
  }

  const out = []
  const model = async (name, note, root) => {
    root.name = name
    bake(root)
    const glb = await exporter.parseAsync(root, { binary: true })
    out.push({ name, kind: 'static_mesh', note, meta: measure(root), files: { [name + '.glb']: b64(glb), 'preview.png': preview(root) } })
  }
  const group = (...kids) => { const g = new THREE.Group(); for (const k of kids) g.add(k); return g }
  const mesh = (name, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.position.set(x, y, z); m.scale.set(sx, sy, sz); return m }

  // ---- animals and people (the page's own builders, in their rest pose) ----------------------------------
  {
    // the page draws sheep as three instanced meshes; this assembles one, the way updateSheep() places them at rest
    const wool = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, color: C_WOOL })
    const head = mesh('Head', headGeo, MAT.vcol, 4.4, 9.0, 0); head.rotation.z = 0.14
    const root = group(mesh('Wool', woolGeo, wool), head, ...HIPS.map((h, k) => mesh('Leg' + (k + 1), legGeo, MAT.vcol, h.x, h.y, h.z)))
    root.scale.setScalar(params.L / 12 * 0.9)
    await model('Sheep', 'One sheep, assembled from the wool, head and four leg meshes the page instances. The game tints the wool per kind (golden, ram, black, bellwether, yearling) and scales lambs and rams.', root)
  }
  { const d = buildDog(); d.tail.rotation.z = -0.93; await model('Dog', 'The border collie, standing. Head, tail and legs are separate nodes the game animates.', d.root) }
  { const b = buildBull(); b.tail.rotation.z = -0.12; b.root.scale.setScalar(params.bullRadius); await model('Bull', 'A wandering bull at the default size (bullRadius ' + params.bullRadius + ').', b.root) }
  await model('Handler', 'The handler: open bathrobe, shades, long hair, beard, shorts, sandals and a crook.', buildHandler().root)
  { const w = buildWolf(); w.tail.rotation.z = -1.15; await model('Wolf', 'An assault-mode wolf in a tin hat, on all fours.', w.root) }

  // ---- assault-mode hardware --------------------------------------------------------------------------------
  await model('Mortar', 'The wolves\' mortar: base plate, leaning tube, bipod and ammunition crate.', buildMortar().root)
  await model('LaserGun', 'The fence-post laser rifle on its pintle (the swivel node turns it).', buildGun().root)
  await model('MortarShell', 'A mortar shell in flight.', group(mesh('Shell', AG.shell, STEEL)))
  await model('Star', 'The spinning star shown over a stunned animal.', group(mesh('Star', AG.star, new THREE.MeshBasicMaterial({ color: 0xffe14d }))))

  // ---- the course --------------------------------------------------------------------------------------------
  {
    const G = POST_GAP
    const root = group(mesh('PostA', postGeo, MAT.post), mesh('PostB', postGeo, MAT.post, G, 0, 0))
    for (let k = 0; k < 3; k++) root.add(mesh('Rail' + (k + 1), unitBox, MAT.rail, G / 2, 3 + k * 3, 0, G, 1.1, 0.7))
    await model('FencePanel', 'One span of the pasture fence: two posts ' + G + ' apart and three rails. The game tiles it round the pasture and the paddock.', root)
  }
  {
    // the pen gate as the course builder lays it: x runs along the fence, +z points out of the pasture
    const half = params.gateWidth / 2, W = params.gateWidth - 3, root = new THREE.Group()
    for (const u of [-half, half]) {
      root.add(mesh(u < 0 ? 'GatePostL' : 'GatePostR', gatePostGeo, MAT.gatePost, u, 0, 0))
      const flag = mesh(u < 0 ? 'FlagL' : 'FlagR', flagGeo, MAT.flag, u, 19.5, 0); flag.rotation.y = u < 0 ? Math.PI : 0
      root.add(flag)
    }
    const leaf = new THREE.Group(); leaf.name = 'Leaf'
    leaf.position.set(-half, 0, 2.5); leaf.rotation.y = -Math.atan2(0.259, -0.966) // swung open, 15 degrees off the fence line
    const bar = (x, y, sx, sy, rz = 0) => { const b = mesh('Bar', unitBox, MAT.gatePost, x, y, 0, sx, sy, 0.8); b.rotation.z = rz; leaf.add(b) }
    bar(W / 2, 2.4, W, 1); bar(W / 2, 6, W, 1); bar(W / 2, 9.6, W, 1)
    bar(0.6, 6, 1.2, 9); bar(W - 0.6, 6, 1.2, 9)
    bar(W / 2, 6, Math.hypot(W, 7.2), 0.9, Math.atan2(7.2, W))
    root.add(leaf)
    await model('PenGate', 'The pen gate at the default width (gateWidth ' + params.gateWidth + '): two flagged posts and the leaf swung open.', root)
  }
  {
    const size = 22, tone = 0.5, k = size / 22
    const crown = mesh('Crown', crownGeo, lam(new THREE.Color().setHSL(0.27 + tone * 0.08, 0.42, 0.26 + tone * 0.1)), 0, 20 * k + size * 0.75, 0, size, size * 1.2, size)
    crown.rotation.y = tone * 6
    await model('Tree', 'A tree at the middle of the game\'s size and tone range. The game scales each one and shifts the crown\'s green.', group(mesh('Trunk', trunkGeo, MAT.trunk, 0, 0, 0, k), crown))
  }
  {
    const r = 10, tone = 0.5, h = r * (0.55 + tone * 0.35)
    const rock = mesh('Rock', rockGeo, lam(new THREE.Color().setHSL(0.09, 0.06, 0.42 + tone * 0.16)), 0, h * 0.35, 0, r, h, r)
    rock.rotation.set(tone * 0.5 - 0.25, tone * 6, 0.2 - tone * 0.4)
    await model('Rock', 'A boulder at radius 10 and the middle of the tone range. The game scales, squashes and tilts each one.', group(rock))
  }
  {
    const len = params.driveGatePanel, paint = lam(0xd9b877), root = new THREE.Group()
    for (let k = 0; k < 3; k++) root.add(mesh('Bar' + (k + 1), unitBox, paint, 0, 3.5 + k * 4, 0, len, 1.5, 1.2))
    root.add(mesh('GapPost', unitBox, lam(0xf6ecd2), -len / 2, 9.5, 0, 2.4, 19, 2.4), mesh('EndPost', unitBox, lam(0x8a6f48), len / 2, 7, 0, 2.4, 14, 2.4))
    await model('Hurdle', 'One drive-gate hurdle panel (driveGatePanel ' + len + '): three bars, the tall pale post at the gap and a shorter end post. A drive gate is two of these; they turn green once the flock is through.', root)
  }

  // ---- ground textures (256 px tiles the page paints on a canvas with a fixed seed) ---------------------------
  out.push({ name: 'GrassGround', kind: 'texture', note: 'The speckled grass tile, repeated every ' + TILE + ' units over the pasture and the ground outside the fence.', meta: { size: [grassTex.image.width, grassTex.image.height] }, files: { 'GrassGround.png': dataB64(grassTex.image.toDataURL('image/png')) } })
  out.push({ name: 'StrawGround', kind: 'texture', note: 'The trodden straw tile on the paddock floor.', meta: { size: [strawTex.image.width, strawTex.image.height] }, files: { 'StrawGround.png': dataB64(strawTex.image.toDataURL('image/png')) } })

  pr.dispose()
  return out
}
