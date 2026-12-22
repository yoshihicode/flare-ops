/**
 * Finishing details for the tower and the complex (review): visual dressing laid over the existing
 * furniture boxes (their colliders stay as they were) plus exit signs, facade glazing and
 * a few campus props. Coordinates mirror buildTower / buildComplex.
 */
import * as THREE from 'three';
import type { HarborBuildContext } from './harbor';
import type { createBuildKit } from './buildKit';

type Kit = ReturnType<typeof createBuildKit>;
const VIS = { collide: false, shadow: false } as const;

function mats(ctx: HarborBuildContext) {
  const mk = (p: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial(p);
    ctx.disposableMats.push(m);
    return m;
  };
  return {
    wood: mk({ color: 0x8a6440, roughness: 0.55 }),
    rackFace: mk({ color: 0x2b3036, metalness: 0.6, roughness: 0.45 }),
    ledG: mk({ color: 0x2aff7a, emissive: 0x18c050, emissiveIntensity: 1.2 }),
    ledB: mk({ color: 0x4ab8ff, emissive: 0x2a80d0, emissiveIntensity: 1.2 }),
    ledA: mk({ color: 0xffb03a, emissive: 0xc07a10, emissiveIntensity: 1.1 }),
    screen: mk({ color: 0x0f1a24, emissive: 0x1d4a66, emissiveIntensity: 0.9, roughness: 0.3 }),
    chart: mk({ color: 0x0f2418, emissive: 0x1f7a3a, emissiveIntensity: 0.8, roughness: 0.3 }),
    chair: mk({ color: 0x2a2e33, roughness: 0.8 }),
    leg: mk({ color: 0x4a4e54, metalness: 0.5, roughness: 0.5 }),
    exit: mk({ color: 0x1fbf5a, emissive: 0x18a048, emissiveIntensity: 1.3 }),
    exitMan: mk({ color: 0xf2fff4, emissive: 0xd8ffe0, emissiveIntensity: 0.8 }),
    glass: mk({ color: 0x8fb4c8, roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
    brand: mk({ color: 0xe8662a, emissive: 0x8a3010, emissiveIntensity: 0.6, roughness: 0.4 }),
    yellow: mk({ color: 0xe0b020, roughness: 0.6 }),
    white: mk({ color: 0xe8e8e4, roughness: 0.6 }),
    car: [mk({ color: 0xe6e6e2, metalness: 0.4, roughness: 0.4 }), mk({ color: 0x2a3a52, metalness: 0.5, roughness: 0.35 }), mk({ color: 0x8c1e22, metalness: 0.5, roughness: 0.35 }), mk({ color: 0x9aa0a6, metalness: 0.55, roughness: 0.35 })],
    tyre: mk({ color: 0x1a1a1a, roughness: 0.9 }),
    carGlass: mk({ color: 0x1e262c, metalness: 0.6, roughness: 0.2 }),
    planter: mk({ color: 0x8a8680, roughness: 0.9 }),
    bush: mk({ color: 0x3e6a36, roughness: 0.95 }),
  };
}

/** Chairs round a table (visual): table centre, half sizes along x / z, floor y. */
function chairsRound(kit: Kit, M: ReturnType<typeof mats>, x: number, z: number, hx: number, hz: number, y: number) {
  const alongX = hx >= hz;
  const n = Math.max(2, Math.round(((alongX ? hx : hz) * 2) / 1.0));
  for (let k = 0; k < n; k++) {
    const t = -1 + (2 * (k + 0.5)) / n;
    for (const side of [-1, 1]) {
      const cx = alongX ? x + t * (hx - 0.3) : x + side * (hx + 0.45);
      const cz = alongX ? z + side * (hz + 0.45) : z + t * (hz - 0.3);
      kit.box(cx - 0.22, cx + 0.22, y + 0.42, y + 0.5, cz - 0.22, cz + 0.22, M.chair, VIS);
      const bx = alongX ? cx : cx + side * 0.2, bz = alongX ? cz + side * 0.2 : cz;
      kit.box(bx - (alongX ? 0.22 : 0.03), bx + (alongX ? 0.22 : 0.03), y + 0.5, y + 0.98, bz - (alongX ? 0.03 : 0.22), bz + (alongX ? 0.03 : 0.22), M.chair, VIS);
      kit.box(cx - 0.03, cx + 0.03, y, y + 0.42, cz - 0.03, cz + 0.03, M.leg, VIS);
    }
  }
}

/** Hanging green exit sign facing ±z (sz) or ±x. */
function exitSign(kit: Kit, M: ReturnType<typeof mats>, x: number, y: number, z: number, facingZ: boolean) {
  if (facingZ) {
    kit.box(x - 0.36, x + 0.36, y, y + 0.24, z - 0.03, z + 0.03, M.exit, VIS);
    kit.box(x - 0.3, x - 0.1, y + 0.04, y + 0.2, z - 0.035, z + 0.035, M.exitMan, VIS);
  } else {
    kit.box(x - 0.03, x + 0.03, y, y + 0.24, z - 0.36, z + 0.36, M.exit, VIS);
    kit.box(x - 0.035, x + 0.035, y + 0.04, y + 0.2, z - 0.3, z - 0.1, M.exitMan, VIS);
  }
  kit.box(x - 0.01, x + 0.01, y + 0.24, y + 0.5, z - 0.01, z + 0.01, M.leg, VIS);
}

export function finishTower(ctx: HarborBuildContext, kit: Kit): void {
  const M = mats(ctx);
  const { box } = kit;
  const FH = 3.8;
  for (let f = 0; f < 10; f++) {
    const fy = f * FH;
    // exit signs hanging over the stairwell landings
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        exitSign(kit, M, sx * 23, fy + 2.85, sz * 9.6, true);
      }
    }
    // facade glazing between the sill (1.15 m) and the slab above, on the enclosed floors
    if (f < 9) {
      const y0 = fy + 1.15, y1 = fy + FH - 0.34;
      for (const wz of [-28.25, 28.25]) {
        if (f === 0 && wz > 0) {
          box(-28, -4, y0, y1, wz - 0.01, wz + 0.01, M.glass, VIS);
          box(4, 28, y0, y1, wz - 0.01, wz + 0.01, M.glass, VIS);
          box(-4, 4, fy + 2.6, y1, wz - 0.01, wz + 0.01, M.glass, VIS);
        } else box(-28, 28, y0, y1, wz - 0.01, wz + 0.01, M.glass, VIS);
      }
      for (const wx of [-28.25, 28.25]) box(wx - 0.01, wx + 0.01, y0, y1, -28, 28, M.glass, VIS);
    } else {
      // 10F: penthouse (north half) glazed, south terrace open
      const y0 = fy + 1.15, y1 = fy + FH - 0.34;
      box(-28, 28, y0, y1, -28.26, -28.24, M.glass, VIS);
      for (const wx of [-28.25, 28.25]) box(wx - 0.01, wx + 0.01, y0, y1, -28, -9, M.glass, VIS);
    }
    if (f === 0) {
      // reception counter (x ±4.3, z 18.8..20.2, 1.12 m): wood top, lit brand panel on its face;
      // glass wings on the turnstiles
      box(-4.35, 4.35, fy + 1.12, fy + 1.17, 18.75, 20.25, M.wood, VIS);
      box(-3.0, 3.0, fy + 0.35, fy + 0.85, 18.77, 18.8, M.brand, VIS);
      for (const tx of [-5.5, -2.0, 2.0, 5.5]) box(tx - 0.03, tx + 0.03, fy + 0.6, fy + 1.4, 13.15, 13.85, M.glass, VIS);
    } else if (f === 1 || f === 4 || f === 7) {
      for (const [cx, cz] of [[24.8, -19.9], [18.8, -25.3], [-24.8, 19.9], [-18.8, 25.3], [8.0, -19.9], [-8.0, 19.9]]) {
        box(cx - 1.32, cx + 1.32, fy + 0.85, fy + 0.89, cz - 0.6, cz + 0.6, M.wood, VIS);
        chairsRound(kit, M, cx, cz, 1.3, 0.58, fy);
      }
      for (const [rx, rz] of [[-24.8, -25.3], [-18.8, -25.3], [-24.8, -19.9], [-18.8, -19.9], [24.8, 25.3], [18.8, 25.3], [24.8, 19.9], [18.8, 19.9]]) {
        box(rx - 0.3, rx + 0.3, fy + 0.8, fy + 1.15, rz + 0.5, rz + 0.53, M.screen, VIS);
      }
    } else if (f === 2 || f === 5 || f === 8) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          for (const [x, z, w] of [[sx * 24.8, sz * 25.3, 1.8], [sx * 18.8, sz * 19.9, 1.8], [sx * 8.0, sz * 19.9, 2.2]]) {
            box(x - w / 2, x + w / 2, fy + 0.86, fy + 0.9, z - 0.48, z + 0.48, M.wood, VIS);
            box(x - 0.3, x + 0.3, fy + 0.92, fy + 1.3, z - 0.02, z + 0.02, M.screen, VIS);
          }
        }
      }
    } else if (f === 3 || f === 6) {
      // server racks: front/back panels with rows of status LEDs; trading desks: triple monitors
      let k = 0;
      for (const sx of [-24.8, -18.8, -8.0, 8.0, 18.8, 24.8]) {
        for (const rz of [-25.3, -19.9]) {
          for (const face of [-1, 1]) {
            const fz = rz + face * 0.485;
            box(sx - 0.85, sx + 0.85, fy + 0.1, fy + 2.15, fz - 0.005, fz + 0.005, M.rackFace, VIS);
            for (let row = 0; row < 6; row++) {
              const ly = fy + 0.35 + row * 0.3;
              const m = (row + k) % 3 === 0 ? M.ledB : (row + k) % 5 === 0 ? M.ledA : M.ledG;
              box(sx - 0.7, sx - 0.2, ly, ly + 0.03, fz - 0.008 * -face - 0.004, fz + 0.008 * face + 0.004, m, VIS);
              box(sx + 0.45, sx + 0.55, ly, ly + 0.03, fz - 0.008 * -face - 0.004, fz + 0.008 * face + 0.004, m, VIS);
            }
            k++;
          }
        }
      }
      for (const tx of [-24.8, -18.8, -8.0, 8.0, 18.8, 24.8]) {
        for (const tz of [19.9, 25.3]) {
          for (const o of [-0.75, 0, 0.75]) box(tx + o - 0.32, tx + o + 0.32, fy + 1.12, fy + 1.5, tz - 0.3, tz - 0.27, o === 0 ? M.chart : M.screen, VIS);
        }
      }
    } else {
      // 10F: war-room table top and wall screens; helipad markings on the pad (top at fy + 0.28)
      box(-2.2, 2.2, fy + 0.95, fy + 0.99, -23.4, -21.6, M.wood, VIS);
      chairsRound(kit, M, 0, -22.5, 2.2, 0.9, fy);
      box(-3, 3, fy + 1.4, fy + 2.9, -27.75, -27.72, M.screen, VIS);
      const py = fy + 0.29;
      for (let a = 0; a < 24; a++) {
        const t0 = (a / 24) * Math.PI * 2;
        const x = Math.cos(t0) * 5.0, z = 18.5 + Math.sin(t0) * 5.0;
        box(x - 0.3, x + 0.3, py, py + 0.01, z - 0.3, z + 0.3, M.yellow, VIS);
      }
      box(-1.8, -1.0, py, py + 0.01, 16.0, 21.0, M.white, VIS);
      box(1.0, 1.8, py, py + 0.01, 16.0, 21.0, M.white, VIS);
      box(-1.0, 1.0, py, py + 0.01, 18.1, 18.9, M.white, VIS);
    }
  }
}

export function finishComplex(ctx: HarborBuildContext, kit: Kit): void {
  const M = mats(ctx);
  const { box } = kit;
  const FH = 4.0;
  for (let f = 0; f < 3; f++) {
    const fy = f * FH;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        exitSign(kit, M, sx * 35, fy + 3.2, sz * 10.6, true);
      }
    }
    if (f === 0) {
      // reception desk (x ±5.25, z 23.7..25.3, 1.15 m): wood top, lit brand panel; cafeteria chairs
      box(-5.3, 5.3, fy + 1.15, fy + 1.2, 23.65, 25.35, M.wood, VIS);
      box(-3.5, 3.5, fy + 0.35, fy + 0.85, 23.67, 23.7, M.brand, VIS);
      for (const cz of [23.5, 31.5]) {
        box(27.0, 32.0, fy + 0.88, fy + 0.92, cz - 0.65, cz + 0.65, M.wood, VIS);
        chairsRound(kit, M, 29.5, cz, 2.6, 0.65, fy);
        box(-31.7, -27.3, fy + 0.9, fy + 0.94, cz - 0.6, cz + 0.6, M.wood, VIS);
        for (const o of [-1.2, 0, 1.2]) box(-29.5 + o - 0.28, -29.5 + o + 0.28, fy + 0.96, fy + 1.3, cz - 0.02, cz + 0.02, M.screen, VIS);
      }
    } else if (f === 1) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          box(sx * 39.5 - 1.8, sx * 39.5 + 1.8, fy + 0.88, fy + 0.92, sz * 25.2 - 0.65, sz * 25.2 + 0.65, M.wood, VIS);
          chairsRound(kit, M, sx * 39.5, sz * 25.2, 1.8, 0.65, fy);
          box(sx * 16.8 - 1.6, sx * 16.8 + 1.6, fy + 0.92, fy + 0.96, sz * 29.5 - 0.65, sz * 29.5 + 0.65, M.wood, VIS);
          chairsRound(kit, M, sx * 16.8, sz * 29.5, 1.6, 0.65, fy);
        }
      }
    }
  }
  // campus: parked cars in the north lot, planters and benches by the south entrance
  const cars: Array<[number, number]> = [[-44, -50], [-38.5, -50], [-7, -50], [7, -50], [38.5, -50], [44, -50]];
  cars.forEach(([x, z], i) => {
    const y = 0;
    ctx.colliders.push({ minX: x - 0.95, maxX: x + 0.95, minY: y, maxY: y + 1.45, minZ: z - 2.2, maxZ: z + 2.2 });
    box(x - 0.95, x + 0.95, y + 0.35, y + 0.95, z - 2.2, z + 2.2, M.car[i % 4], VIS);
    box(x - 0.85, x + 0.85, y + 0.95, y + 1.45, z - 1.1, z + 0.9, M.car[i % 4], VIS);
    box(x - 0.86, x + 0.86, y + 1.0, y + 1.38, z - 1.12, z + 0.92, M.carGlass, VIS);
    box(x - 1.0, x + 1.0, y, y + 0.36, z - 1.6, z - 1.0, M.tyre, VIS);
    box(x - 1.0, x + 1.0, y, y + 0.36, z + 1.0, z + 1.6, M.tyre, VIS);
  });
  // parking bay lines
  for (let x = -47; x <= 47; x += 5.5) {
    if (Math.abs(x) > 14 && Math.abs(x) < 35) continue;
    box(x - 0.06, x + 0.06, 0.005, 0.015, -53, -47.5, M.white, VIS);
  }
  const bushGeo = ctx.trackGeo(new THREE.IcosahedronGeometry(0.9, 1));
  for (const [x, z] of [[-20, 47], [20, 47], [-42, 47], [42, 47]]) {
    box(x - 1.2, x + 1.2, 0, 0.7, z - 1.2, z + 1.2, M.planter);
    const b = new THREE.Mesh(bushGeo, M.bush);
    b.position.set(x, 1.4, z);
    b.scale.set(1.2, 1.0, 1.2);
    ctx.group.add(b);
  }
  for (const x of [-16, 16, -38, 38]) {
    box(x - 1.0, x + 1.0, 0, 0.45, 50.8, 51.4, M.wood);
    box(x - 1.0, x + 1.0, 0.45, 0.95, 51.3, 51.4, M.wood, VIS);
  }
}
