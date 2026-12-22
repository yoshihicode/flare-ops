/**
 * Office furniture for the tower and the complex (review): desk clusters with monitors and chairs,
 * potted plants, ceiling light panels. Positions come from the *Layout.ts tables.
 */
import * as THREE from 'three';
import type { HarborBuildContext } from './harbor';
import type { createBuildKit } from './buildKit';

export function addOfficeFurniture(
  ctx: HarborBuildContext,
  kit: ReturnType<typeof createBuildKit>,
  o: { desks: number[][]; plants: number[][]; lights: number[][]; slab: number }
): void {
  const { group, trackGeo } = ctx;
  const { box } = kit;
  const mk = (p: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial(p);
    ctx.disposableMats.push(m);
    return m;
  };
  const deskTop = mk({ color: 0xc9b896, roughness: 0.6 });
  const deskLeg = mk({ color: 0x4a4e54, metalness: 0.5, roughness: 0.5 });
  const screen = mk({ color: 0x15191d, metalness: 0.3, roughness: 0.3, emissive: 0x0b1a26 });
  const chairMat = mk({ color: 0x2a2e33, roughness: 0.8 });
  const panelMat = mk({ color: 0x8a9096, roughness: 0.7 });
  const pot = mk({ color: 0x8c5a3c, roughness: 0.8 });
  const leaf = mk({ color: 0x3d6b38, roughness: 0.9 });
  const lightMat = mk({ color: 0xf4f6f2, emissive: 0xcfd6d0, emissiveIntensity: 0.9, roughness: 0.4 });
  const vis = { collide: false, shadow: false } as const;

  // desk clusters: two desks face to face with a low privacy panel between, one collider for the block
  for (const [x, y, z, ax] of o.desks) {
    const alongX = ax === 1;
    const [hw, hd] = alongX ? [1.6, 0.8] : [0.8, 1.6];
    ctx.colliders.push({ minX: x - hw, maxX: x + hw, minY: y, maxY: y + 0.78, minZ: z - hd, maxZ: z + hd });
    box(x - hw, x + hw, y + 0.72, y + 0.78, z - hd, z + hd, deskTop, vis);
    for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const px = x + lx * (hw - 0.08), pz = z + lz * (hd - 0.08);
      box(px - 0.04, px + 0.04, y, y + 0.72, pz - 0.04, pz + 0.04, deskLeg, vis);
    }
    // privacy panel down the middle
    if (alongX) box(x - hw, x + hw, y + 0.78, y + 1.22, z - 0.02, z + 0.02, panelMat, vis);
    else box(x - 0.02, x + 0.02, y + 0.78, y + 1.22, z - hd, z + hd, panelMat, vis);
    // two monitors per side and chairs (visual)
    for (const side of [-1, 1]) {
      for (const k of [-0.8, 0.8]) {
        const mx = alongX ? x + k : x + side * 0.3;
        const mz = alongX ? z + side * 0.3 : z + k;
        if (alongX) box(mx - 0.28, mx + 0.28, y + 0.82, y + 1.18, mz - 0.02, mz + 0.02, screen, vis);
        else box(mx - 0.02, mx + 0.02, y + 0.82, y + 1.18, mz - 0.28, mz + 0.28, screen, vis);
        const cx = alongX ? x + k : x + side * 1.25;
        const cz = alongX ? z + side * 1.25 : z + k;
        box(cx - 0.24, cx + 0.24, y + 0.42, y + 0.5, cz - 0.24, cz + 0.24, chairMat, vis);
        const bx = alongX ? cx : cx + side * 0.22, bz = alongX ? cz + side * 0.22 : cz;
        box(bx - (alongX ? 0.24 : 0.03), bx + (alongX ? 0.24 : 0.03), y + 0.5, y + 1.0, bz - (alongX ? 0.03 : 0.24), bz + (alongX ? 0.03 : 0.24), chairMat, vis);
        box(cx - 0.03, cx + 0.03, y, y + 0.42, cz - 0.03, cz + 0.03, deskLeg, vis);
      }
    }
  }

  // potted plants (collider for the pot)
  const potGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.22, 0.55, 12));
  const bushGeo = trackGeo(new THREE.IcosahedronGeometry(0.5, 1));
  for (const [x, y, z] of o.plants) {
    const p = new THREE.Mesh(potGeo, pot);
    p.position.set(x, y + 0.28, z);
    group.add(p);
    const b = new THREE.Mesh(bushGeo, leaf);
    b.position.set(x, y + 1.0, z);
    b.scale.set(1, 1.3, 1);
    group.add(b);
    ctx.colliders.push({ minX: x - 0.3, maxX: x + 0.3, minY: y, maxY: y + 1.4, minZ: z - 0.3, maxZ: z + 0.3 });
  }

  // ceiling light panels just under the slab above
  for (const [x, cy, z] of o.lights) {
    const y = cy - o.slab - 0.03;
    box(x - 0.6, x + 0.6, y, y + 0.03, z - 0.3, z + 0.3, lightMat, vis);
  }
}
