import type { AABB } from './types';

/**
 * Coarse 2 m grid of where a soldier is concealed: inside/beside foliage (any sight occluder, padded),
 * under a camouflage net, or on grass. Built once per map; queried by the bots' spotting.
 */
export class ConcealGrid {
  private readonly n: number;
  private readonly occMin: Float32Array;
  private readonly occMax: Float32Array;
  private readonly netMin: Float32Array;
  private readonly netMax: Float32Array;
  private readonly grass: Uint8Array;

  constructor(
    private readonly half: number,
    private readonly cell: number,
    occluders: AABB[],
    nets: AABB[],
    grassXZ: number[]
  ) {
    this.n = Math.ceil((half * 2) / cell);
    const nn = this.n * this.n;
    this.occMin = new Float32Array(nn).fill(Infinity);
    this.occMax = new Float32Array(nn).fill(-Infinity);
    this.netMin = new Float32Array(nn).fill(Infinity);
    this.netMax = new Float32Array(nn).fill(-Infinity);
    for (const b of occluders) this.raster(b, 0.8, this.occMin, this.occMax);
    for (const b of nets) this.raster(b, 0, this.netMin, this.netMax);
    // grass: a cell counts when its 3×3 neighbourhood has at least 3 tufts
    const counts = new Uint16Array(nn);
    for (let i = 0; i + 1 < grassXZ.length; i += 2) {
      const k = this.idx(grassXZ[i], grassXZ[i + 1]);
      if (k >= 0) counts[k]++;
    }
    this.grass = new Uint8Array(nn);
    for (let z = 0; z < this.n; z++) {
      for (let x = 0; x < this.n; x++) {
        let c = 0;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, zz = z + dz;
          if (xx >= 0 && zz >= 0 && xx < this.n && zz < this.n) c += counts[zz * this.n + xx];
        }
        if (c >= 3) this.grass[z * this.n + x] = 1;
      }
    }
  }

  private idx(x: number, z: number): number {
    const ix = Math.floor((x + this.half) / this.cell);
    const iz = Math.floor((z + this.half) / this.cell);
    if (ix < 0 || iz < 0 || ix >= this.n || iz >= this.n) return -1;
    return iz * this.n + ix;
  }

  private raster(b: AABB, pad: number, mn: Float32Array, mx: Float32Array): void {
    const x0 = Math.max(0, Math.floor((b.minX - pad + this.half) / this.cell));
    const x1 = Math.min(this.n - 1, Math.floor((b.maxX + pad + this.half) / this.cell));
    const z0 = Math.max(0, Math.floor((b.minZ - pad + this.half) / this.cell));
    const z1 = Math.min(this.n - 1, Math.floor((b.maxZ + pad + this.half) / this.cell));
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 400) return; // big blockers (steam, buildings' shells) aren't "cover to hide in"
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const k = z * this.n + x;
        if (b.minY < mn[k]) mn[k] = b.minY;
        if (b.maxY > mx[k]) mx[k] = b.maxY;
      }
    }
  }

  /** In or right beside foliage at this point's height. */
  inFoliage(x: number, y: number, z: number): boolean {
    const k = this.idx(x, z);
    return k >= 0 && y >= this.occMin[k] - 0.4 && y <= this.occMax[k];
  }

  /** Under (or inside) a camouflage net. */
  underNet(x: number, y: number, z: number): boolean {
    const k = this.idx(x, z);
    return k >= 0 && y >= this.netMin[k] - 0.4 && y <= this.netMax[k];
  }

  onGrass(x: number, z: number): boolean {
    const k = this.idx(x, z);
    return k >= 0 && this.grass[k] === 1;
  }
}
