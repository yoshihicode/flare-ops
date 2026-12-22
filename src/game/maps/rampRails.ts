/**
 * Side rails for stair / escalator lanes (review fix shared by the tower and the complex). The nav grid
 * allows 0.8 m steps but a ramp's own colliders only let a walker step 0.3 m, so bots planned side
 * entries onto lanes they could not make and got stuck beside the escalators and in the stairwells.
 * Each lane gets stepped plates on both edges, from its base floor to 1 m above the ramp surface; lanes
 * are entered from their end landings, which stay open.
 */
import type * as THREE from 'three';
import type { createBuildKit } from './buildKit';

/** A lane running along z: x0..x1, z0..z1, surface height at z0 and at z1, base floor. */
export type ZLane = { x0: number; x1: number; z0: number; z1: number; yZ0: number; yZ1: number; floorY: number };

export function addLaneRails(box: ReturnType<typeof createBuildKit>['box'], lanes: ZLane[], mat: THREE.Material): void {
  for (const L of lanes) {
    const segs = Math.max(4, Math.round((L.z1 - L.z0) / 1.0));
    for (let k = 0; k < segs; k++) {
      const a = L.z0 + ((L.z1 - L.z0) * k) / segs;
      const b = L.z0 + ((L.z1 - L.z0) * (k + 1)) / segs;
      const top = Math.max(L.yZ0 + ((L.yZ1 - L.yZ0) * k) / segs, L.yZ0 + ((L.yZ1 - L.yZ0) * (k + 1)) / segs) + 1.0;
      box(L.x0 - 0.06, L.x0 + 0.04, L.floorY, top, a, b, mat, { shadow: false });
      box(L.x1 - 0.04, L.x1 + 0.06, L.floorY, top, a, b, mat, { shadow: false });
    }
  }
}
