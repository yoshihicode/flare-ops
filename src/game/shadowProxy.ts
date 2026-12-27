import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Layer of shadow-only meshes. The main camera renders layer 0 only; the sun's shadow camera also enables
 * this layer, so these meshes are drawn into the shadow map and nowhere else.
 */
export const SHADOW_ONLY_LAYER = 1;

/**
 * Static scenery casts its shadow through a few merged, shadow-only meshes instead of one draw call per
 * object. The sun's shadow camera covers the whole map, so every caster used to be drawn each frame.
 *
 * Every visible, non-instanced mesh under `root` that casts a shadow is baked (in root space) into a
 * merged geometry and stops casting itself. Meshes are grouped only by what changes how they are drawn
 * into the shadow map: the face side, and for alpha-tested cut-outs (leaves, foliage cards) their material.
 * The shadow map comes out the same. Only call this for scenery that never moves or toggles visibility.
 * Returns the merged meshes (already added to `root`) so their geometry, and materials marked
 * `userData.ownedByShadowProxy`, can be disposed with the map.
 */
export function buildStaticShadowProxies(root: THREE.Object3D): THREE.Mesh[] {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const buckets = new Map<string, { material: THREE.Material; geos: THREE.BufferGeometry[]; uv: boolean }>();
  const sources: THREE.Mesh[] = [];
  const m = new THREE.Matrix4();

  const add = (mesh: THREE.Mesh, mat: THREE.MeshStandardMaterial, start: number, count: number): boolean => {
    const geo = mesh.geometry;
    const pos = geo.getAttribute('position');
    if (!pos || !mat.visible) return true; // nothing drawn into the shadow map anyway
    if (mat.displacementMap || (mat.clippingPlanes && mat.clippingPlanes.length)) return false;
    const cutout = mat.alphaTest > 0 && Boolean(mat.map || mat.alphaMap);
    if (cutout && !geo.getAttribute('uv')) return false;
    const key = cutout ? `cut|${mat.uuid}` : `opaque|${mat.side}|${mat.shadowSide}`;

    // Only what the shadow pass reads: positions (and UVs for cut-outs), indexed, in root space.
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', pos.clone());
    if (cutout) g.setAttribute('uv', geo.getAttribute('uv').clone());
    const idx = geo.index ? Array.from(geo.index.array as ArrayLike<number>) : Array.from({ length: pos.count }, (_, i) => i);
    const s0 = Math.max(0, start, geo.drawRange.start);
    const e0 = Math.min(idx.length, start + count, geo.drawRange.start + geo.drawRange.count);
    let tri = idx.slice(s0, Math.max(s0, e0));
    m.multiplyMatrices(toRoot, mesh.matrixWorld);
    if (m.determinant() < 0) {
      // a mirroring transform flips the winding; restore it so the same faces face the sun
      const flipped: number[] = [];
      for (let i = 0; i + 2 < tri.length; i += 3) flipped.push(tri[i], tri[i + 2], tri[i + 1]);
      tri = flipped;
    }
    g.setIndex(tri);
    g.applyMatrix4(m);

    let b = buckets.get(key);
    if (!b) {
      let material: THREE.Material = mat;
      // same face side (and shadow side) as the originals; nothing else of an opaque material matters here
      if (!cutout) {
        material = new THREE.MeshBasicMaterial({ side: mat.side, shadowSide: mat.shadowSide, colorWrite: false });
        material.userData.ownedByShadowProxy = true;
      }
      buckets.set(key, (b = { material, geos: [], uv: cutout }));
    }
    b.geos.push(g);
    return true;
  };

  root.traverseVisible((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.castShadow || (mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (mesh.geometry.morphAttributes.position) return;
    // Multi-material meshes are drawn per geometry group, each with its material; bake them the same way.
    const parts: Array<[THREE.MeshStandardMaterial, number, number]> = Array.isArray(mesh.material)
      ? mesh.geometry.groups.map((gr) => [(mesh.material as THREE.Material[])[gr.materialIndex ?? 0] as THREE.MeshStandardMaterial, gr.start, gr.count])
      : [[mesh.material as THREE.MeshStandardMaterial, 0, Infinity]];
    if (parts.some(([mat]) => !mat)) return;
    // Check every part can be baked before baking any (a mesh is either fully proxied or left alone).
    const ok = parts.every(([mat]) => !mat.visible || (!mat.displacementMap && !(mat.clippingPlanes && mat.clippingPlanes.length) && !(mat.alphaTest > 0 && (mat.map || mat.alphaMap) && !mesh.geometry.getAttribute('uv'))));
    if (!ok) return;
    for (const [mat, start, count] of parts) add(mesh, mat, start, count);
    sources.push(mesh);
  });

  const out: THREE.Mesh[] = [];
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos, false);
    b.geos.forEach((g) => g.dispose());
    if (!merged) continue;
    merged.computeBoundingSphere();
    const proxy = new THREE.Mesh(merged, b.material);
    proxy.name = 'staticShadowProxy';
    proxy.layers.set(SHADOW_ONLY_LAYER);
    proxy.castShadow = true;
    proxy.receiveShadow = false;
    proxy.matrixAutoUpdate = false;
    root.add(proxy);
    out.push(proxy);
  }
  for (const s of sources) s.castShadow = false;
  return out;
}
