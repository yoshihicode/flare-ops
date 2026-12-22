import * as THREE from 'three';
import { MapId } from './types';

export function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function afterDraw(renderer: THREE.WebGLRenderer, cb: () => void): number {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if (!gl || typeof gl.fenceSync !== 'function') {
    return window.setTimeout(cb, 80);
  }
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  let timerId = 0;
  const poll = () => {
    const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
    if (state === gl.UNSIGNALED) {
      timerId = window.setTimeout(poll, 5);
    } else {
      if (sync) gl.deleteSync(sync);
      timerId = window.setTimeout(cb, 80);
    }
  };
  timerId = window.setTimeout(poll, 5);
  return timerId;
}

// =============================================================================
// DETERMINISTIC PROCEDURAL EARLY-2000s TACTICAL TEXTURE SYNTHESIS
// =============================================================================

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, Math.min(8, maxAnisotropy));
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function addTiledSpeckle(
  ctx: CanvasRenderingContext2D,
  size: number,
  rng: () => number,
  count: number,
  minA: number,
  maxA: number,
  lightBias = 0.5
): void {
  for (let i = 0; i < count; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1 + rng() * 3.5;
    const bright = rng() < lightBias;
    const v = bright ? Math.floor(200 + rng() * 55) : Math.floor(15 + rng() * 45);
    const a = minA + rng() * (maxA - minA);
    ctx.fillStyle = `rgba(${v},${v},${v},${a.toFixed(3)})`;
    // Wrap seamlessly across borders
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = x + ox;
        const py = y + oy;
        if (px + r < 0 || px - r > size || py + r < 0 || py - r > size) continue;
        ctx.fillRect(px, py, r, r);
      }
    }
  }
}

function createConcreteTexture(
  baseRgb: [number, number, number],
  seed: number,
  maxAniso: number,
  panelLines = true
): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;
  ctx.fillRect(0, 0, size, size);

  // Broad weathered blotches (seamless)
  for (let i = 0; i < 45; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 18 + rng() * 36;
    const dark = rng() < 0.55;
    const a = 0.04 + rng() * 0.06;
    const col = dark ? `rgba(18,22,26,${a})` : `rgba(235,238,242,${a * 0.7})`;
    ctx.fillStyle = col;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + rad < 0 || x + ox - rad > size || y + oy + rad < 0 || y + oy - rad > size) continue;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  addTiledSpeckle(ctx, size, rng, 1800, 0.03, 0.11, 0.45);

  if (panelLines) {
    ctx.strokeStyle = 'rgba(18,22,26,0.34)';
    ctx.lineWidth = 2;
    for (const p of [0, 128]) {
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1;
    for (const p of [2, 130]) {
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
    // Formwork tie holes
    ctx.fillStyle = 'rgba(20,24,28,0.42)';
    for (const x of [32, 96, 160, 224]) {
      for (const y of [32, 96, 160, 224]) {
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  return finalizeTexture(canvas, maxAniso, true);
}

function createCorrugatedMetalTexture(
  baseRgb: [number, number, number],
  seed: number,
  maxAniso: number
): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;
  ctx.fillRect(0, 0, size, size);

  // Vertical industrial ribs
  const ribW = 16;
  for (let x = 0; x < size; x += ribW) {
    const grad = ctx.createLinearGradient(x, 0, x + ribW, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0.28)');
    grad.addColorStop(0.28, 'rgba(255,255,255,0.14)');
    grad.addColorStop(0.6, 'rgba(0,0,0,0.04)');
    grad.addColorStop(1, 'rgba(0,0,0,0.25)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, ribW, size);
  }
  // Horizontal reinforcement seams + edge wear
  ctx.fillStyle = 'rgba(15,18,22,0.28)';
  ctx.fillRect(0, 0, size, 4);
  ctx.fillRect(0, 126, size, 3);
  addTiledSpeckle(ctx, size, rng, 1200, 0.03, 0.1, 0.42);
  return finalizeTexture(canvas, maxAniso, true);
}

function createSteelPlateTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = 'rgb(72, 79, 88)';
  ctx.fillRect(0, 0, size, size);

  // Brushed directional streaks
  for (let i = 0; i < 240; i++) {
    const y = rng() * size;
    const len = 30 + rng() * 90;
    const x = rng() * size;
    const bright = rng() < 0.5;
    ctx.fillStyle = bright ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, y, len, 1.5);
    if (x + len > size) ctx.fillRect(x - size, y, len, 1.5);
  }
  ctx.strokeStyle = 'rgba(15,18,24,0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(size, 128);
  ctx.stroke();

  // Rivets along seams
  ctx.fillStyle = 'rgba(220,226,234,0.35)';
  for (let p = 16; p < size; p += 32) {
    ctx.fillRect(p, 8, 3, 3);
    ctx.fillRect(p, 134, 3, 3);
  }
  return finalizeTexture(canvas, maxAniso, true);
}

function createOfficeInteriorTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  // Warm off-white / light putty architectural wall panels
  ctx.fillStyle = 'rgb(208, 211, 206)';
  ctx.fillRect(0, 0, size, size);
  addTiledSpeckle(ctx, size, rng, 1100, 0.015, 0.045, 0.5);

  // Subtle architectural panel joints & lower dado trim
  ctx.strokeStyle = 'rgba(92, 99, 108, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, size);
  ctx.stroke();

  ctx.fillStyle = 'rgba(72, 82, 94, 0.24)';
  ctx.fillRect(0, size - 22, size, 22);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.fillRect(0, size - 24, size, 2);
  return finalizeTexture(canvas, maxAniso, true);
}

function createOfficeFloorTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = 'rgb(112, 120, 130)';
  ctx.fillRect(0, 0, size, size);

  // Commercial carpet tiles (checkerboard subtle weave)
  const tile = 64;
  for (let gx = 0; gx < 4; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      const shade = (gx + gy) % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
      ctx.fillStyle = shade;
      ctx.fillRect(gx * tile, gy * tile, tile, tile);
      ctx.strokeStyle = 'rgba(20,24,30,0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(gx * tile, gy * tile, tile, tile);
    }
  }
  addTiledSpeckle(ctx, size, rng, 1600, 0.02, 0.07, 0.5);
  return finalizeTexture(canvas, maxAniso, true);
}

function createGrassTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = 'rgb(74, 96, 56)';
  ctx.fillRect(0, 0, size, size);

  // Patchy meadow variation
  for (let i = 0; i < 65; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 14 + rng() * 30;
    const tone = rng();
    const col =
      tone < 0.4
        ? 'rgba(52, 74, 38, 0.24)'
        : tone < 0.78
          ? 'rgba(98, 118, 64, 0.20)'
          : 'rgba(116, 106, 68, 0.16)';
    ctx.fillStyle = col;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + rad < 0 || x + ox - rad > size || y + oy + rad < 0 || y + oy - rad > size) continue;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Fine grass blades: dense, slanted strokes in light / dark / straw tones (late-90s painted look)
  for (let i = 0; i < 5200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const h = 3 + rng() * 7;
    const lean = (rng() - 0.5) * 3;
    const t = rng();
    ctx.strokeStyle = t < 0.38 ? 'rgba(140,164,84,0.34)' : t < 0.8 ? 'rgba(32,50,24,0.34)' : 'rgba(170,158,96,0.3)';
    ctx.lineWidth = 0.9 + rng() * 0.7;
    for (const oy of [0, -size, size]) {
      for (const ox of [0, -size, size]) {
        if (x + ox < -4 || x + ox > size + 4 || y + oy - h > size || y + oy < -1) continue;
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.lineTo(x + ox + lean, y + oy - h);
        ctx.stroke();
      }
    }
  }
  return finalizeTexture(canvas, maxAniso, true);
}

function createDirtTexture(
  baseRgb: [number, number, number],
  seed: number,
  maxAniso: number
): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 55; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 12 + rng() * 26;
    ctx.fillStyle = rng() < 0.5 ? 'rgba(48,36,24,0.14)' : 'rgba(210,192,160,0.11)';
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + rad < 0 || x + ox - rad > size || y + oy + rad < 0 || y + oy - rad > size) continue;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  addTiledSpeckle(ctx, size, rng, 2200, 0.04, 0.16, 0.45);
  return finalizeTexture(canvas, maxAniso, true);
}

function createRockTexture(
  baseRgb: [number, number, number],
  seed: number,
  maxAniso: number
): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;
  ctx.fillRect(0, 0, size, size);

  // Sedimentary strata & crags
  for (let i = 0; i < 42; i++) {
    const y = rng() * size;
    const h = 4 + rng() * 14;
    ctx.fillStyle = rng() < 0.5 ? 'rgba(20,22,24,0.16)' : 'rgba(220,216,208,0.10)';
    ctx.fillRect(0, y, size, h);
  }
  addTiledSpeckle(ctx, size, rng, 2000, 0.05, 0.18, 0.48);
  return finalizeTexture(canvas, maxAniso, true);
}

function createAsphaltTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = 'rgb(64, 68, 74)';
  ctx.fillRect(0, 0, size, size);
  addTiledSpeckle(ctx, size, rng, 2600, 0.05, 0.16, 0.52);
  return finalizeTexture(canvas, maxAniso, true);
}

function createCamoTexture(
  colors: string[],
  seed: number,
  maxAniso: number
): THREE.CanvasTexture {
  // Late-90s BDU style: large organic blobs grown from overlapping circles along a random walk,
  // with thin dark brush strokes on top (woodland), all wrapped so the tile is seamless.
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = colors[0];
  ctx.fillRect(0, 0, size, size);
  const wrapCircle = (x: number, y: number, r: number) => {
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  const blobsPer = [0, 15, 12, 10];
  for (let c = 1; c < colors.length; c++) {
    ctx.fillStyle = colors[c];
    const isLast = c === colors.length - 1;
    const count = blobsPer[c] ?? 10;
    for (let i = 0; i < count; i++) {
      let x = rng() * size;
      let y = rng() * size;
      let ang = rng() * Math.PI * 2;
      const steps = isLast ? 7 + Math.floor(rng() * 6) : 9 + Math.floor(rng() * 9);
      const baseR = isLast ? 3 + rng() * 3 : 8 + rng() * 9;
      for (let k = 0; k < steps; k++) {
        wrapCircle(x, y, baseR * (0.6 + rng() * 0.7));
        ang += (rng() - 0.5) * 1.3;
        const stepLen = baseR * (isLast ? 1.1 : 0.75);
        x += Math.cos(ang) * stepLen;
        y += Math.sin(ang) * stepLen * 0.7; // patterns run a little horizontal
      }
    }
  }
  // Fabric weave and wear.
  ctx.globalAlpha = 0.08;
  for (let y = 0; y < size; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? '#ffffff' : '#000000';
    ctx.fillRect(0, y, size, 1);
  }
  ctx.globalAlpha = 1;
  addTiledSpeckle(ctx, size, rng, 1400, 0.03, 0.1, 0.45);
  return finalizeTexture(canvas, maxAniso, true);
}

/** Nylon webbing for vests and packs: base colour from the material, stitched straps and pouch seams. */
function createWebbingTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = 'rgb(200,200,200)';
  ctx.fillRect(0, 0, size, size);
  // horizontal MOLLE-like straps
  for (let y = 6; y < size; y += 16) {
    ctx.fillStyle = 'rgba(0,0,0,0.11)';
    ctx.fillRect(0, y, size, 7);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, y, size, 1);
    // bar tacks
    for (let x = 4; x < size; x += 21) {
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.fillRect(x, y, 2, 7);
    }
  }
  // stitching dashes along seams
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  for (let x = 0; x < size; x += 4) {
    ctx.fillRect(x, 1, 2, 1);
    ctx.fillRect(x, size - 2, 2, 1);
  }
  addTiledSpeckle(ctx, size, rng, 900, 0.04, 0.12, 0.5);
  return finalizeTexture(canvas, maxAniso, true);
}

/** Parkerized steel / polymer finish: fine grain, machining streaks along the barrel axis and worn edges. */
function createGunFinishTexture(seed: number, maxAniso: number, streaks: boolean): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = 'rgb(205,205,205)';
  ctx.fillRect(0, 0, size, size);
  addTiledSpeckle(ctx, size, rng, 3200, 0.03, 0.14, 0.5);
  if (streaks) {
    for (let i = 0; i < 70; i++) {
      const y = rng() * size;
      ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.12)';
      ctx.fillRect(0, y, size, 0.6 + rng() * 1.2);
    }
  }
  // worn patches
  for (let i = 0; i < 10; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 6 + rng() * 10);
    g.addColorStop(0, 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 16, y - 16, 32, 32);
  }
  return finalizeTexture(canvas, maxAniso, true);
}

function createCrateTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(909);
  ctx.fillStyle = 'rgb(74, 86, 56)';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(26, 32, 20, 0.75)';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, size - 8, size - 8);
  ctx.strokeStyle = 'rgba(218, 178, 72, 0.72)';
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 16, size - 32, size - 32);
  // Stencil cross / supply band
  ctx.fillStyle = 'rgba(226, 186, 78, 0.78)';
  ctx.fillRect(54, 34, 20, 60);
  ctx.fillRect(34, 54, 60, 20);
  addTiledSpeckle(ctx, size, rng, 450, 0.03, 0.1, 0.4);
  return finalizeTexture(canvas, maxAniso, true);
}

/** Plain wooden crate (planks, frame boards and a diagonal brace) — no supply markings, so set
 * dressing never reads as a supply crate. */
function createWoodCrateTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(2424);
  ctx.fillStyle = 'rgb(150, 112, 70)';
  ctx.fillRect(0, 0, size, size);
  for (let py = 0; py < size; py += 21) {
    const sh = (rng() - 0.5) * 26;
    ctx.fillStyle = `rgb(${150 + sh | 0},${112 + sh * 0.85 | 0},${70 + sh * 0.6 | 0})`;
    ctx.fillRect(0, py, size, 21);
    ctx.fillStyle = 'rgba(40,26,14,0.5)';
    ctx.fillRect(0, py, size, 1.5);
  }
  // frame boards and the diagonal brace (darker, weathered)
  ctx.fillStyle = 'rgb(118, 86, 52)';
  ctx.fillRect(0, 0, size, 14); ctx.fillRect(0, size - 14, size, 14);
  ctx.fillRect(0, 0, 14, size); ctx.fillRect(size - 14, 0, 14, size);
  ctx.save(); ctx.translate(size / 2, size / 2); ctx.rotate(-Math.PI / 4);
  ctx.fillRect(-size * 0.7, -7, size * 1.4, 14); ctx.restore();
  ctx.strokeStyle = 'rgba(30,20,10,0.55)'; ctx.lineWidth = 1.5;
  ctx.strokeRect(14, 14, size - 28, size - 28);
  ctx.fillStyle = 'rgba(40,40,44,0.8)';
  for (const [x, y] of [[7, 7], [size - 7, 7], [7, size - 7], [size - 7, size - 7]]) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  addTiledSpeckle(ctx, size, rng, 500, 0.03, 0.1, 0.4);
  return finalizeTexture(canvas, maxAniso, true);
}

function createFoliageTexture(
  needleRgb: [number, number, number],
  seed: number,
  maxAniso: number
): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.clearRect(0, 0, size, size);

  // Center woody stem
  ctx.strokeStyle = 'rgb(64, 46, 30)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size);
  ctx.lineTo(size * 0.5, size * 0.14);
  ctx.stroke();

  // Layered conifer / scrub leaf clusters
  for (let i = 0; i < 180; i++) {
    const t = i / 180;
    const y = size * (0.12 + t * 0.78);
    const spread = (0.14 + t * 0.42) * size;
    const x = size * 0.5 + (rng() - 0.5) * spread * 2;
    const shade = 0.65 + rng() * 0.55;
    const r = Math.min(255, Math.round(needleRgb[0] * shade));
    const g = Math.min(255, Math.round(needleRgb[1] * shade));
    const b = Math.min(255, Math.round(needleRgb[2] * shade));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 5 + rng() * 8, 3 + rng() * 5, (rng() - 0.5) * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, Math.min(4, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

type TreeKind = 'broadleaf' | 'pine' | 'acacia' | 'bush' | 'palm';

/**
 * Painted tree billboard (late-90s style): trunk and branches, leaf clumps lit from the upper left with
 * dark undersides and light speckle on top, gaps showing the sky. Transparent background (alpha test).
 * Canvas is 256 x 512 for trees (fills a 3.8 x 6.2 m card), 256 x 256 for bushes.
 */
function createTreeTexture(kind: TreeKind, leafRgb: [number, number, number], seed: number, maxAniso: number): THREE.CanvasTexture {
  const W = 256;
  const H = kind === 'bush' ? 256 : 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(seed);
  ctx.clearRect(0, 0, W, H);
  const shade = (k: number, a = 1) => {
    const r = Math.min(255, Math.round(leafRgb[0] * k));
    const g = Math.min(255, Math.round(leafRgb[1] * k));
    const b = Math.min(255, Math.round(leafRgb[2] * k));
    return `rgba(${r},${g},${b},${a})`;
  };
  const bark = (k: number) => `rgb(${Math.round(78 * k)},${Math.round(60 * k)},${Math.round(44 * k)})`;
  const limb = (x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, bend = 0) => {
    const steps = 10;
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps;
      const t1 = (i + 1) / steps;
      const px = (t: number) => x0 + (x1 - x0) * t + Math.sin(t * Math.PI) * bend;
      const py = (t: number) => y0 + (y1 - y0) * t;
      ctx.strokeStyle = bark(0.75 + 0.35 * (1 - t0));
      ctx.lineWidth = w0 + (w1 - w0) * t0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px(t0), py(t0));
      ctx.lineTo(px(t1), py(t1));
      ctx.stroke();
    }
    // highlight on the lit (left) side of the limb
    ctx.strokeStyle = 'rgba(200,180,150,0.18)';
    ctx.lineWidth = Math.max(1, w1 * 0.4);
    ctx.beginPath();
    ctx.moveTo(x0 - w0 * 0.25, y0);
    ctx.lineTo(x1 - w1 * 0.25, y1);
    ctx.stroke();
  };
  /** One clump of leaves: dark mass, mid tone shifted up-left, light speckle on top. */
  const clump = (cx: number, cy: number, r: number, flat = 1) => {
    const blob = (x: number, y: number, rr: number, col: string) => {
      ctx.fillStyle = col;
      for (let k = 0; k < 7; k++) {
        const a = rng() * Math.PI * 2;
        const d = rng() * rr * 0.55;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d * flat, rr * (0.45 + rng() * 0.3), rr * (0.38 + rng() * 0.25) * flat, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    blob(cx, cy, r, shade(0.55));
    blob(cx - r * 0.12, cy - r * 0.14 * flat, r * 0.82, shade(0.85));
    blob(cx - r * 0.25, cy - r * 0.28 * flat, r * 0.5, shade(1.12));
    // leaf speckle (individual leaves catching light), denser up-left
    for (let k = 0; k < r * 2.2; k++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * r;
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d * flat;
      const lit = (cx - x) / r + (cy - y) / r;
      ctx.fillStyle = lit > 0.1 ? shade(1.3 + rng() * 0.2, 0.9) : shade(0.42, 0.8);
      ctx.beginPath();
      ctx.ellipse(x, y, 1.6 + rng() * 2.2, 1.0 + rng() * 1.4, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  if (kind === 'broadleaf') {
    limb(W * 0.5, H, W * 0.5, H * 0.42, 22, 11, 4);
    const branches = 6;
    for (let i = 0; i < branches; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const y0 = H * (0.72 - i * 0.05);
      limb(W * 0.5, y0, W * (0.5 + side * (0.22 + rng() * 0.16)), H * (0.3 + rng() * 0.18), 9 - i, 3, side * 6);
    }
    // crown: clumps in a rounded mass, back (darker) row first, then front
    const centres: Array<[number, number, number]> = [];
    for (let i = 0; i < 26; i++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng());
      centres.push([W * 0.5 + Math.cos(a) * d * W * 0.36, H * 0.33 + Math.sin(a) * d * H * 0.22, 22 + rng() * 18]);
    }
    centres.sort((p, q) => p[1] - q[1]);
    for (const [x, y, r] of centres) clump(x, y, r);
  } else if (kind === 'pine') {
    limb(W * 0.5, H, W * 0.5, H * 0.04, 14, 3);
    const tiers = 11;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const y = H * (0.08 + t * 0.72);
      const half = W * (0.06 + t * 0.4);
      for (const side of [-1, 1]) {
        // drooping branch with needle tufts along it
        for (let k = 0; k < 7; k++) {
          const u = k / 6;
          const x = W * 0.5 + side * half * u;
          const yy = y + u * u * 14 + (rng() - 0.5) * 4;
          clump(x, yy, 11 + (1 - u) * 6 + rng() * 4, 0.55);
        }
      }
    }
  } else if (kind === 'acacia') {
    // forked trunk, wide flat umbrella crown (savanna / desert tree)
    limb(W * 0.5, H, W * 0.48, H * 0.56, 18, 11, -6);
    limb(W * 0.48, H * 0.58, W * 0.2, H * 0.24, 10, 4, -10);
    limb(W * 0.48, H * 0.58, W * 0.78, H * 0.22, 10, 4, 10);
    limb(W * 0.5, H * 0.62, W * 0.55, H * 0.2, 7, 3, 4);
    const centres: Array<[number, number, number]> = [];
    for (let i = 0; i < 22; i++) {
      const x = W * (0.06 + rng() * 0.88);
      const y = H * (0.14 + rng() * 0.1) + Math.abs(x - W * 0.5) * 0.08;
      centres.push([x, y, 16 + rng() * 12]);
    }
    centres.sort((p, q) => p[1] - q[1]);
    for (const [x, y, r] of centres) clump(x, y, r, 0.55);
  } else if (kind === 'palm') {
    // date palm: slim ringed trunk leaning a little, crown of long arching fronds
    const topX = W * 0.56;
    const topY = H * 0.2;
    for (let i = 0; i < 26; i++) {
      const t0 = i / 26;
      const t1 = (i + 1) / 26;
      const x0 = W * 0.5 + (topX - W * 0.5) * t0 * t0;
      const x1 = W * 0.5 + (topX - W * 0.5) * t1 * t1;
      const y0 = H - (H - topY) * t0;
      const y1 = H - (H - topY) * t1;
      ctx.strokeStyle = bark(i % 2 === 0 ? 0.95 : 0.7);
      ctx.lineWidth = 13 - t0 * 4;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    const frond = (ang: number, len: number) => {
      const steps = 14;
      let px = topX;
      let py = topY;
      for (let k = 1; k <= steps; k++) {
        const u = k / steps;
        const nx = topX + Math.cos(ang) * len * u;
        const ny = topY + Math.sin(ang) * len * u + u * u * len * 0.55;
        // leaflets
        const perp = Math.atan2(ny - py, nx - px) + Math.PI / 2;
        for (const sgn of [-1, 1]) {
          ctx.strokeStyle = shade(sgn < 0 ? 1.15 : 0.7, 0.95);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(nx, ny);
          ctx.lineTo(nx + Math.cos(perp) * sgn * (16 * (1 - u * 0.6)), ny + Math.sin(perp) * sgn * (16 * (1 - u * 0.6)) + 8);
          ctx.stroke();
        }
        ctx.strokeStyle = shade(0.55);
        ctx.lineWidth = 2.5 * (1 - u) + 1;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        px = nx;
        py = ny;
      }
    };
    for (let i = 0; i < 14; i++) frond(-Math.PI + (i / 13) * Math.PI + (rng() - 0.5) * 0.2, 80 + rng() * 40);
  } else {
    // bush: low dome of clumps with a few twigs
    for (let i = 0; i < 4; i++) limb(W * (0.45 + rng() * 0.1), H, W * (0.25 + rng() * 0.5), H * 0.55, 5, 2, (rng() - 0.5) * 10);
    const centres: Array<[number, number, number]> = [];
    for (let i = 0; i < 18; i++) {
      const a = Math.PI + rng() * Math.PI;
      const d = Math.sqrt(rng());
      centres.push([W * 0.5 + Math.cos(a) * d * W * 0.38, H * 0.78 + Math.sin(a) * d * H * 0.42, 20 + rng() * 14]);
    }
    centres.sort((p, q) => p[1] - q[1]);
    for (const [x, y, r] of centres) clump(x, y, r, 0.8);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, Math.min(4, maxAniso));
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Ground grass tuft: a fan of thin blades in light / dark / straw tones on a transparent background. */
function createGrassTuftTexture(rgb: [number, number, number], seed: number, maxAniso: number): THREE.CanvasTexture {
  const W = 128;
  const H = 64;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(seed);
  ctx.clearRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) {
    const x0 = W * (0.2 + rng() * 0.6);
    const h = H * (0.45 + rng() * 0.55);
    const lean = (x0 - W / 2) * (0.4 + rng() * 0.6) + (rng() - 0.5) * 16;
    const k = 0.6 + rng() * 0.8;
    const straw = rng() < 0.18;
    ctx.strokeStyle = straw
      ? `rgb(${Math.round(176 * k)},${Math.round(160 * k)},${Math.round(98 * k)})`
      : `rgb(${Math.round(rgb[0] * k)},${Math.round(rgb[1] * k)},${Math.round(rgb[2] * k)})`;
    ctx.lineWidth = 1.2 + rng() * 1.3;
    ctx.beginPath();
    ctx.moveTo(x0, H);
    ctx.quadraticCurveTo(x0 + lean * 0.3, H - h * 0.6, x0 + lean, H - h);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, Math.min(4, maxAniso));
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createWoodPlankTexture(
  baseRgb: [number, number, number],
  seed: number,
  maxAniso: number
): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;
  ctx.fillRect(0, 0, size, size);

  const plankH = 32;
  for (let py = 0; py < size; py += plankH) {
    const shade = (rng() - 0.5) * 20;
    const r = Math.max(0, Math.min(255, Math.round(baseRgb[0] + shade)));
    const g = Math.max(0, Math.min(255, Math.round(baseRgb[1] + shade * 0.85)));
    const b = Math.max(0, Math.min(255, Math.round(baseRgb[2] + shade * 0.65)));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, py, size, plankH);

    // Fine wood grain streaks
    for (let k = 0; k < 22; k++) {
      const gy = py + rng() * plankH;
      ctx.fillStyle = rng() < 0.5 ? 'rgba(32,20,10,0.12)' : 'rgba(255,235,205,0.07)';
      ctx.fillRect(0, gy, size, 1.5);
    }
    ctx.fillStyle = 'rgba(24,16,10,0.42)';
    ctx.fillRect(0, py, size, 2);
  }
  addTiledSpeckle(ctx, size, rng, 900, 0.02, 0.07, 0.4);
  return finalizeTexture(canvas, maxAniso, true);
}

function createThatchTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = 'rgb(148, 126, 78)';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 620; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 14 + rng() * 24;
    const tone = rng();
    ctx.fillStyle =
      tone < 0.35
        ? 'rgba(72,56,28,0.34)'
        : tone < 0.7
          ? 'rgba(182,158,98,0.28)'
          : 'rgba(116,96,52,0.26)';
    ctx.fillRect(x, y, 2.2, len);
    if (y + len > size) ctx.fillRect(x, y - size, 2.2, len);
  }
  // Horizontal bamboo binding bands
  ctx.fillStyle = 'rgba(54,42,22,0.32)';
  for (let y = 24; y < size; y += 64) {
    ctx.fillRect(0, y, size, 4);
  }
  return finalizeTexture(canvas, maxAniso, true);
}

function createPlasterWallTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = 'rgb(228, 220, 204)';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 40; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 16 + rng() * 30;
    ctx.fillStyle = rng() < 0.5 ? 'rgba(164,148,124,0.08)' : 'rgba(255,252,244,0.10)';
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + rad < 0 || x + ox - rad > size || y + oy + rad < 0 || y + oy - rad > size) continue;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  addTiledSpeckle(ctx, size, rng, 1200, 0.02, 0.06, 0.45);
  // Traditional timber/stone dado band at base
  ctx.fillStyle = 'rgba(96, 84, 68, 0.25)';
  ctx.fillRect(0, size - 26, size, 26);
  return finalizeTexture(canvas, maxAniso, true);
}

/** Glazed station wall tiles: 16 × 16 off-white tiles, grout lines, slight tone and gloss variation. */
function createStationTileTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  const n = 16;
  const t = size / n;
  ctx.fillStyle = 'rgb(150, 146, 138)'; // grout
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const v = 226 + Math.round((rng() - 0.5) * 14);
      ctx.fillStyle = `rgb(${v}, ${v - 3}, ${v - 9})`;
      ctx.fillRect(i * t + 1, j * t + 1, t - 2, t - 2);
      // glaze highlight on the upper-left of each tile
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(i * t + 2, j * t + 2, t * 0.45, 2);
      if (rng() < 0.04) {
        // a stained or chipped tile now and then
        ctx.fillStyle = 'rgba(120,108,88,0.18)';
        ctx.fillRect(i * t + 1, j * t + 1, t - 2, t - 2);
      }
    }
  }
  addTiledSpeckle(ctx, size, rng, 500, 0.02, 0.05, 0.4);
  return finalizeTexture(canvas, maxAniso, true);
}

/** Station floor: grey terrazzo slabs (4 × 4) with dark and light chips and fine joints. */
function createStationFloorTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = 'rgb(150, 146, 140)';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const v = Math.round((rng() - 0.5) * 12);
      ctx.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v) / 120})`;
      ctx.fillRect(i * 64, j * 64, 64, 64);
    }
  }
  for (let k = 0; k < 2600; k++) {
    const c = rng();
    ctx.fillStyle = c < 0.45 ? 'rgba(60,58,56,0.55)' : c < 0.8 ? 'rgba(230,226,218,0.55)' : 'rgba(150,120,96,0.45)';
    const r = 0.6 + rng() * 1.4;
    ctx.fillRect(rng() * size, rng() * size, r, r);
  }
  ctx.strokeStyle = 'rgba(70,68,64,0.6)';
  ctx.lineWidth = 1;
  for (let k = 0; k <= 4; k++) {
    ctx.beginPath();
    ctx.moveTo(k * 64 + 0.5, 0);
    ctx.lineTo(k * 64 + 0.5, size);
    ctx.moveTo(0, k * 64 + 0.5);
    ctx.lineTo(size, k * 64 + 0.5);
    ctx.stroke();
  }
  return finalizeTexture(canvas, maxAniso, true);
}

/** Plaza paving: concrete flags with joints, weathering patches and a few gum / oil spots. */
function createPavingTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = 'rgb(168, 163, 154)';
  ctx.fillRect(0, 0, size, size);
  const n = 4;
  const t = size / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const v = Math.round((rng() - 0.5) * 22);
      ctx.fillStyle = `rgba(${v > 0 ? 255 : 40},${v > 0 ? 250 : 38},${v > 0 ? 240 : 34},${Math.abs(v) / 140})`;
      ctx.fillRect(i * t, j * t, t, t);
    }
  }
  for (let k = 0; k < 30; k++) {
    ctx.fillStyle = rng() < 0.5 ? 'rgba(70,66,60,0.10)' : 'rgba(250,246,238,0.08)';
    ctx.beginPath();
    ctx.ellipse(rng() * size, rng() * size, 8 + rng() * 26, 6 + rng() * 18, rng() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let k = 0; k < 40; k++) {
    ctx.fillStyle = 'rgba(40,38,36,0.35)';
    ctx.beginPath();
    ctx.arc(rng() * size, rng() * size, 0.8 + rng() * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  addTiledSpeckle(ctx, size, rng, 2400, 0.03, 0.08, 0.5);
  ctx.strokeStyle = 'rgba(80,76,70,0.7)';
  ctx.lineWidth = 2;
  for (let k = 0; k <= n; k++) {
    ctx.beginPath();
    ctx.moveTo(k * t, 0);
    ctx.lineTo(k * t, size);
    ctx.moveTo(0, k * t);
    ctx.lineTo(size, k * t);
    ctx.stroke();
  }
  return finalizeTexture(canvas, maxAniso, true);
}

/** Sun-baked mud plaster over adobe bricks: warm sand base, smears, cracks, patches of bare brick. */
function createAdobeTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = 'rgb(198, 166, 122)';
  ctx.fillRect(0, 0, size, size);
  const wrapDisc = (x: number, y: number, r: number) => {
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, r, r * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  // hand-smeared plaster: light and dark smears
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = rng() < 0.5 ? 'rgba(120,88,52,0.09)' : 'rgba(246,224,186,0.11)';
    wrapDisc(rng() * size, rng() * size, 10 + rng() * 34);
  }
  // a couple of patches where the plaster has fallen off, showing mud bricks
  for (let i = 0; i < 2; i++) {
    const px = rng() * size;
    const py = rng() * size;
    const pw = 30 + rng() * 40;
    const ph = 18 + rng() * 22;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(px, py, pw / 2, ph / 2, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgb(176, 140, 100)';
    ctx.fillRect(px - pw, py - ph, pw * 2, ph * 2);
    ctx.strokeStyle = 'rgba(110, 82, 54, 0.38)';
    ctx.lineWidth = 1;
    for (let y = py - ph; y < py + ph; y += 7) {
      ctx.beginPath();
      ctx.moveTo(px - pw, y);
      ctx.lineTo(px + pw, y);
      ctx.stroke();
      const off = (Math.round((y - py) / 7) % 2) * 9;
      for (let x = px - pw + off; x < px + pw; x += 18) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 7);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  // hairline cracks
  ctx.strokeStyle = 'rgba(92, 64, 38, 0.35)';
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 14; i++) {
    let x = rng() * size;
    let y = rng() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      x += (rng() - 0.5) * 14;
      y += 4 + rng() * 8;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  addTiledSpeckle(ctx, size, rng, 2600, 0.03, 0.1, 0.5);
  // dust and rain streaks darker toward the bottom of the tile
  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, 'rgba(255,240,210,0.06)');
  g.addColorStop(1, 'rgba(90,64,40,0.12)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finalizeTexture(canvas, maxAniso, true);
}

function createTileRoofTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.fillStyle = 'rgb(96, 74, 66)';
  ctx.fillRect(0, 0, size, size);

  const rowH = 32;
  const colW = 32;
  for (let row = 0; row < size / rowH; row++) {
    const offset = (row % 2) * (colW * 0.5);
    for (let col = -1; col < size / colW + 1; col++) {
      const rx = col * colW + offset;
      const ry = row * rowH;
      const shade = (rng() - 0.5) * 18;
      ctx.fillStyle = `rgb(${Math.round(98 + shade)},${Math.round(75 + shade * 0.7)},${Math.round(67 + shade * 0.7)})`;
      ctx.fillRect(rx + 1, ry + 1, colW - 2, rowH - 3);
      ctx.fillStyle = 'rgba(20,16,14,0.34)';
      ctx.fillRect(rx, ry + rowH - 3, colW, 3);
    }
  }
  addTiledSpeckle(ctx, size, rng, 900, 0.02, 0.08, 0.45);
  return finalizeTexture(canvas, maxAniso, true);
}

function createJungleFoliageTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.clearRect(0, 0, size, size);

  // Gnarled rainforest trunk with buttress base & dark bark moss
  ctx.strokeStyle = 'rgb(62, 48, 32)';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size);
  ctx.quadraticCurveTo(size * 0.47, size * 0.62, size * 0.5, size * 0.24);
  ctx.stroke();

  // Buttress roots
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.78);
  ctx.lineTo(size * 0.41, size);
  ctx.moveTo(size * 0.5, size * 0.78);
  ctx.lineTo(size * 0.59, size);
  ctx.stroke();

  // Upper spreading branches
  ctx.strokeStyle = 'rgb(58, 44, 28)';
  ctx.lineWidth = 5;
  for (const bx of [0.28, 0.38, 0.62, 0.72]) {
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.46);
    ctx.lineTo(size * bx, size * (0.24 + rng() * 0.14));
    ctx.stroke();
  }

  // Hanging tropical liana vines
  ctx.strokeStyle = 'rgb(42, 74, 34)';
  ctx.lineWidth = 2;
  for (let v = 0; v < 7; v++) {
    const vx = size * (0.22 + rng() * 0.56);
    const vy0 = size * (0.28 + rng() * 0.2);
    const vy1 = vy0 + size * (0.18 + rng() * 0.22);
    ctx.beginPath();
    ctx.moveTo(vx, vy0);
    ctx.quadraticCurveTo(vx + (rng() - 0.5) * 14, (vy0 + vy1) * 0.5, vx + (rng() - 0.5) * 8, vy1);
    ctx.stroke();
  }

  // Dense multi-layered broad rainforest canopy
  for (let i = 0; i < 290; i++) {
    const t = i / 290;
    const y = size * (0.06 + t * 0.52);
    const spread = (0.16 + Math.sin(t * Math.PI) * 0.34) * size;
    const x = size * 0.5 + (rng() - 0.5) * spread * 2.15;
    const shade = 0.62 + rng() * 0.58;
    const r = Math.min(255, Math.round(38 * shade));
    const g = Math.min(255, Math.round(92 * shade));
    const b = Math.min(255, Math.round(34 * shade));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 8 + rng() * 14, 4 + rng() * 6, (rng() - 0.5) * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, Math.min(4, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

function createBambooTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.clearRect(0, 0, size, size);

  // Cluster of 6 segmented golden-olive bamboo culms
  const stalks = [0.28, 0.38, 0.48, 0.55, 0.64, 0.74];
  for (const sx of stalks) {
    const baseX = size * sx;
    const topX = baseX + (sx - 0.5) * 18 + (rng() - 0.5) * 8;
    const topY = size * (0.08 + rng() * 0.14);
    ctx.strokeStyle = rng() < 0.5 ? 'rgb(96, 118, 54)' : 'rgb(76, 98, 44)';
    ctx.lineWidth = 3.2 + rng() * 1.6;
    ctx.beginPath();
    ctx.moveTo(baseX, size);
    ctx.quadraticCurveTo((baseX + topX) * 0.5, size * 0.55, topX, topY);
    ctx.stroke();

    // Bamboo node rings
    ctx.strokeStyle = 'rgb(48, 62, 28)';
    ctx.lineWidth = 1.4;
    for (let k = 1; k <= 6; k++) {
      const nt = k / 7;
      const nx = baseX + (topX - baseX) * nt;
      const ny = size + (topY - size) * nt;
      ctx.beginPath();
      ctx.moveTo(nx - 2.4, ny);
      ctx.lineTo(nx + 2.4, ny);
      ctx.stroke();
    }
  }

  // Feathery bamboo leaf sprays in upper two-thirds
  for (let i = 0; i < 160; i++) {
    const t = i / 160;
    const y = size * (0.06 + t * 0.68);
    const x = size * (0.16 + rng() * 0.68);
    const shade = 0.72 + rng() * 0.52;
    const r = Math.min(255, Math.round(62 * shade));
    const g = Math.min(255, Math.round(112 * shade));
    const b = Math.min(255, Math.round(40 * shade));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 5 + rng() * 9, 1.4 + rng() * 1.8, (rng() - 0.5) * 1.9, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, Math.min(4, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

function createJungleFernTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.clearRect(0, 0, size, size);

  // Broad radiating tropical ferns & elephant-ear leaves
  for (let frond = 0; frond < 14; frond++) {
    const ang = -Math.PI * 0.92 + (frond / 13) * Math.PI * 0.84 + (rng() - 0.5) * 0.14;
    const len = size * (0.58 + rng() * 0.34);
    const ex = size * 0.5 + Math.cos(ang) * len;
    const ey = size + Math.sin(ang) * len;

    ctx.strokeStyle = 'rgb(44, 68, 28)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size);
    ctx.quadraticCurveTo(size * 0.5 + Math.cos(ang) * len * 0.45, size + Math.sin(ang) * len * 0.65, ex, ey);
    ctx.stroke();

    for (let s = 2; s <= 9; s++) {
      const st = s / 10;
      const lx = size * 0.5 + Math.cos(ang) * len * st;
      const ly = size + Math.sin(ang) * len * st;
      const shade = 0.66 + rng() * 0.58;
      ctx.fillStyle = `rgb(${Math.min(255, Math.round(48 * shade))},${Math.min(255, Math.round(108 * shade))},${Math.min(255, Math.round(36 * shade))})`;
      ctx.beginPath();
      ctx.ellipse(lx, ly, 6 + (1 - st) * 7, 2.5 + rng() * 3, ang + (rng() - 0.5) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Broad elephant-ear leaves at base
  for (let k = 0; k < 18; k++) {
    const x = size * (0.18 + rng() * 0.64);
    const y = size * (0.48 + rng() * 0.44);
    const shade = 0.68 + rng() * 0.45;
    ctx.fillStyle = `rgb(${Math.min(255, Math.round(54 * shade))},${Math.min(255, Math.round(118 * shade))},${Math.min(255, Math.round(42 * shade))})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 8 + rng() * 10, 6 + rng() * 7, (rng() - 0.5) * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, Math.min(4, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

function createJungleGrassTexture(seed: number, maxAniso: number): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const rng = mulberry32(seed);
  ctx.clearRect(0, 0, size, size);

  // Dense clumps of tall tropical elephant grass, reeds & wild rainforest weeds
  for (let i = 0; i < 95; i++) {
    const bx = size * (0.12 + rng() * 0.76);
    const lean = (bx / size - 0.5) * 28 + (rng() - 0.5) * 22;
    const h = size * (0.48 + rng() * 0.46);
    const topX = bx + lean;
    const topY = size - h;
    const shade = 0.60 + rng() * 0.52;
    const isDryTip = rng() < 0.24;
    const r = Math.min(255, Math.round((isDryTip ? 86 : 44) * shade));
    const g = Math.min(255, Math.round((isDryTip ? 104 : 96) * shade));
    const b = Math.min(255, Math.round((isDryTip ? 42 : 34) * shade));
    ctx.strokeStyle = `rgb(${r},${g},${b})`;
    ctx.lineWidth = 1.6 + rng() * 2.2;
    ctx.beginPath();
    ctx.moveTo(bx, size);
    ctx.quadraticCurveTo(bx + lean * 0.35, size - h * 0.55, topX, topY);
    ctx.stroke();
  }

  // Lower dense dark weed leaf cluster near soil
  for (let k = 0; k < 28; k++) {
    const x = size * (0.16 + rng() * 0.68);
    const y = size * (0.64 + rng() * 0.30);
    const shade = 0.55 + rng() * 0.40;
    ctx.fillStyle = `rgb(${Math.round(42 * shade)},${Math.round(88 * shade)},${Math.round(32 * shade)})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 5 + rng() * 8, 2.5 + rng() * 4, (rng() - 0.5) * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, Math.min(4, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

// =============================================================================
// WORLD-SPACE TRIPLANAR TEXTURE MAPPING FOR BOXES, WALLS & RAMPS
// =============================================================================

function applyWorldTriplanarMapping(
  mat: THREE.MeshStandardMaterial,
  tileScale = 0.25
): THREE.MeshStandardMaterial {
  mat.customProgramCacheKey = () => 'tactical-world-triplanar-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWorldTileScale = { value: tileScale };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTriWorldPos;
        varying vec3 vTriWorldNormal;`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 triWp = vec4( transformed, 1.0 );
        vec3 triWn = objectNormal;
        #ifdef USE_INSTANCING
          triWp = instanceMatrix * triWp;
          triWn = mat3( instanceMatrix ) * triWn;
        #endif
        triWp = modelMatrix * triWp;
        triWn = normalize( mat3( modelMatrix ) * triWn );
        vTriWorldPos = triWp.xyz;
        vTriWorldNormal = triWn;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWorldTileScale;
        varying vec3 vTriWorldPos;
        varying vec3 vTriWorldNormal;`
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec3 an = abs( vTriWorldNormal );
          vec2 triUv = (an.y > 0.72) ? vTriWorldPos.xz : ((an.x > 0.72) ? vTriWorldPos.zy : vTriWorldPos.xy);
          vec4 sampledDiffuseColor = texture2D( map, triUv * uWorldTileScale );
          diffuseColor *= sampledDiffuseColor;
        #endif`
      );
  };
  return mat;
}

// =============================================================================
// MATERIAL PALETTE & ATMOSPHERE PRESETS
// =============================================================================

export interface WireframePalette {
  // Core structural surfaces (kept compatible with existing map builders)
  occluderDark: THREE.MeshStandardMaterial;
  occluderConcrete: THREE.MeshStandardMaterial;
  occluderMetal: THREE.MeshStandardMaterial;
  occluderInterior: THREE.MeshStandardMaterial;

  // Legacy accent tag identifiers (used to pick realistic variant materials)
  lineCyan: THREE.LineBasicMaterial;
  lineTeal: THREE.LineBasicMaterial;
  lineSlate: THREE.LineBasicMaterial;
  lineAmber: THREE.LineBasicMaterial;
  lineCrimson: THREE.LineBasicMaterial;
  lineBridge: THREE.LineBasicMaterial;
  lineInterior: THREE.LineBasicMaterial;

  // Early-2000s Tactical PBR Materials
  bridgeDeck: THREE.MeshStandardMaterial;
  stoneBlock: THREE.MeshStandardMaterial;
  asphaltRoad: THREE.MeshStandardMaterial;
  officeWall: THREE.MeshStandardMaterial;
  officeFloor: THREE.MeshStandardMaterial;
  officePartition: THREE.MeshStandardMaterial;
  containerOlive: THREE.MeshStandardMaterial;
  containerRust: THREE.MeshStandardMaterial;
  containerNavy: THREE.MeshStandardMaterial;
  containerHazard: THREE.MeshStandardMaterial;
  gunmetal: THREE.MeshStandardMaterial;
  polymerDark: THREE.MeshStandardMaterial;
  gunAccentTan: THREE.MeshStandardMaterial;
  woodlandCamo: THREE.MeshStandardMaterial;
  desertCamo: THREE.MeshStandardMaterial;
  vestAlly: THREE.MeshStandardMaterial;
  vestEnemy: THREE.MeshStandardMaterial;
  bootLeather: THREE.MeshStandardMaterial;
  crateMilitary: THREE.MeshStandardMaterial;
  /** Plain wooden crate for set dressing (crateMilitary is kept for the real supply crates). */
  crateWood: THREE.MeshStandardMaterial;
  foliagePine: THREE.MeshStandardMaterial;
  foliageScrub: THREE.MeshStandardMaterial;
  /** Painted tree / bush billboards and ground grass tufts. */
  foliageBroadleaf: THREE.MeshStandardMaterial;
  foliagePineTree: THREE.MeshStandardMaterial;
  foliageAcacia: THREE.MeshStandardMaterial;
  foliageBush: THREE.MeshStandardMaterial;
  foliageGrassTuft: THREE.MeshStandardMaterial;
  foliageDryTuft: THREE.MeshStandardMaterial;
  foliagePalm: THREE.MeshStandardMaterial;
  foliageJungle: THREE.MeshStandardMaterial;
  foliageBamboo: THREE.MeshStandardMaterial;
  foliageFern: THREE.MeshStandardMaterial;
  foliageJungleGrass: THREE.MeshStandardMaterial;
  timberWood: THREE.MeshStandardMaterial;
  darkTimber: THREE.MeshStandardMaterial;
  thatchRoof: THREE.MeshStandardMaterial;
  plasterWall: THREE.MeshStandardMaterial;
  /** Desert village: mud-plastered adobe walls (light and darker sun-faded variant). */
  adobeWall: THREE.MeshStandardMaterial;
  adobeDark: THREE.MeshStandardMaterial;
  /** Subway station: glazed wall tiles, terrazzo floor, plaza paving. */
  stationTile: THREE.MeshStandardMaterial;
  stationFloor: THREE.MeshStandardMaterial;
  plazaPaving: THREE.MeshStandardMaterial;
  tileRoof: THREE.MeshStandardMaterial;
  /** Desert citadel review: sand-filled barrier baskets (HESCO) and rock outcrops. */
  hescoFill: THREE.MeshStandardMaterial;
  rockOutcrop: THREE.MeshStandardMaterial;
  /** Sand-tinted precast concrete (desert blast walls, barriers). */
  desertConcrete: THREE.MeshStandardMaterial;
  /** Valley review: grey mountain rock (boulders, outcrops) and straw (hay bales). */
  rockGrey: THREE.MeshStandardMaterial;
  hayBale: THREE.MeshStandardMaterial;

  // Shared textures for terrain & cleanup
  textures: {
    grass: THREE.CanvasTexture;
    dirt: THREE.CanvasTexture;
    sandDirt: THREE.CanvasTexture;
    rock: THREE.CanvasTexture;
    asphalt: THREE.CanvasTexture;
    concrete: THREE.CanvasTexture;
    officeFloor: THREE.CanvasTexture;
  };
  dispose: () => void;
}

export function createWireframePalette(maxAnisotropy = 4): WireframePalette {
  const texConcrete = createConcreteTexture([146, 150, 152], 101, maxAnisotropy, true);
  const texStone = createConcreteTexture([172, 160, 140], 202, maxAnisotropy, true);
  const texMetalDark = createSteelPlateTexture(303, maxAnisotropy);
  const texContainer = createCorrugatedMetalTexture([166, 170, 172], 404, maxAnisotropy);
  const texOfficeWall = createOfficeInteriorTexture(505, maxAnisotropy);
  const texOfficeFloor = createOfficeFloorTexture(606, maxAnisotropy);
  const texGrass = createGrassTexture(707, maxAnisotropy);
  const texDirt = createDirtTexture([126, 106, 82], 808, maxAnisotropy);
  const texSandDirt = createDirtTexture([168, 146, 112], 818, maxAnisotropy);
  const texRock = createRockTexture([118, 114, 108], 909, maxAnisotropy);
  const texAsphalt = createAsphaltTexture(1010, maxAnisotropy);
  const texWoodland = createCamoTexture(['#5b5d3a', '#35472b', '#4f3c2b', '#1a1b16'], 1111, maxAnisotropy);
  const texDesert = createCamoTexture(['#b09a74', '#8a7353', '#c8b897', '#5a4632'], 1212, maxAnisotropy);
  const texWebbing = createWebbingTexture(1313, maxAnisotropy);
  const texGunSteel = createGunFinishTexture(1414, maxAnisotropy, true);
  const texGunPolymer = createGunFinishTexture(1515, maxAnisotropy, false);
  const texCrate = createCrateTexture(maxAnisotropy);
  const texWoodCrate = createWoodCrateTexture(maxAnisotropy);
  const texPine = createFoliageTexture([46, 74, 42], 1313, maxAnisotropy);
  const texScrub = createFoliageTexture([96, 104, 58], 1414, maxAnisotropy);
  const texBroadleaf = createTreeTexture('broadleaf', [74, 100, 52], 2101, maxAnisotropy);
  const texPineTree = createTreeTexture('pine', [50, 78, 50], 2102, maxAnisotropy);
  const texAcacia = createTreeTexture('acacia', [98, 106, 58], 2103, maxAnisotropy);
  const texBush = createTreeTexture('bush', [88, 104, 56], 2104, maxAnisotropy);
  const texGrassTuft = createGrassTuftTexture([92, 118, 60], 2105, maxAnisotropy);
  const texDryTuft = createGrassTuftTexture([150, 140, 90], 2106, maxAnisotropy);
  const texPalm = createTreeTexture('palm', [86, 110, 58], 2107, maxAnisotropy);
  const texJungle = createJungleFoliageTexture(1515, maxAnisotropy);
  const texBamboo = createBambooTexture(1565, maxAnisotropy);
  const texFern = createJungleFernTexture(1595, maxAnisotropy);
  const texJungleGrass = createJungleGrassTexture(1607, maxAnisotropy);
  const texTimber = createWoodPlankTexture([154, 118, 78], 1616, maxAnisotropy);
  const texDarkTimber = createWoodPlankTexture([92, 68, 46], 1717, maxAnisotropy);
  const texThatch = createThatchTexture(1818, maxAnisotropy);
  const texPlaster = createPlasterWallTexture(1919, maxAnisotropy);
  const texAdobe = createAdobeTexture(2020, maxAnisotropy);
  const texStationTile = createStationTileTexture(2031, maxAnisotropy);
  const texStationFloor = createStationFloorTexture(2032, maxAnisotropy);
  const texPaving = createPavingTexture(2033, maxAnisotropy);
  const texTileRoof = createTileRoofTexture(2020, maxAnisotropy);

  const worldMat = (
    color: number,
    map: THREE.Texture,
    roughness: number,
    metalness: number,
    tileScale = 0.24
  ) =>
    applyWorldTriplanarMapping(
      new THREE.MeshStandardMaterial({
        color,
        map,
        roughness,
        metalness,
      }),
      tileScale
    );

  const actorMat = (
    color: number,
    map: THREE.Texture | null,
    roughness: number,
    metalness: number
  ) =>
    new THREE.MeshStandardMaterial({
      color,
      map,
      roughness,
      metalness,
    });

  const occluderDark = worldMat(0x6e7680, texMetalDark, 0.56, 0.58, 0.45);
  const occluderConcrete = worldMat(0xc8ccc8, texConcrete, 0.90, 0.04, 0.22);
  const occluderMetal = worldMat(0x8c969e, texContainer, 0.52, 0.55, 0.34);
  const occluderInterior = worldMat(0xd4d8d6, texConcrete, 0.84, 0.06, 0.26);

  const bridgeDeck = worldMat(0x9ca4ac, texConcrete, 0.86, 0.12, 0.20);
  const stoneBlock = worldMat(0xd8cbb4, texStone, 0.92, 0.04, 0.22);
  const asphaltRoad = worldMat(0x969aa0, texAsphalt, 0.90, 0.05, 0.22);
  const officeWall = worldMat(0xf0f2ef, texOfficeWall, 0.86, 0.02, 0.32);
  const officeFloor = worldMat(0xdce0e4, texOfficeFloor, 0.88, 0.04, 0.30);
  const officePartition = worldMat(0x90a2b0, texOfficeWall, 0.72, 0.14, 0.36);

  const containerOlive = worldMat(0x6c7a58, texContainer, 0.62, 0.38, 0.34);
  const containerRust = worldMat(0x8e4c3e, texContainer, 0.64, 0.36, 0.34);
  const containerNavy = worldMat(0x526b82, texContainer, 0.58, 0.42, 0.34);
  const containerHazard = worldMat(0xb8863c, texContainer, 0.58, 0.38, 0.34);

  const gunmetal = actorMat(0x5a5f66, texGunSteel, 0.5, 0.35);
  const polymerDark = actorMat(0x383b40, texGunPolymer, 0.7, 0.06);
  const gunAccentTan = actorMat(0x8c7b5c, null, 0.68, 0.15);

  const woodlandCamo = actorMat(0xffffff, texWoodland, 0.9, 0.02);
  const desertCamo = actorMat(0xffffff, texDesert, 0.9, 0.02);
  const vestAlly = actorMat(0x55603f, texWebbing, 0.86, 0.04);
  const vestEnemy = actorMat(0x6d5c45, texWebbing, 0.86, 0.04);
  const bootLeather = actorMat(0x282420, null, 0.74, 0.08);
  const crateMilitary = actorMat(0xd6dcc8, texCrate, 0.72, 0.18);
  const crateWood = actorMat(0xffffff, texWoodCrate, 0.85, 0.02);

  const foliagePine = new THREE.MeshStandardMaterial({
    map: texPine,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
  });
  const foliageScrub = new THREE.MeshStandardMaterial({
    map: texScrub,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.90,
    metalness: 0.0,
  });
  const cardMat = (map: THREE.Texture, alphaTest = 0.45) =>
    new THREE.MeshStandardMaterial({ map, alphaTest, side: THREE.DoubleSide, roughness: 0.9, metalness: 0.0 });
  const foliageBroadleaf = cardMat(texBroadleaf);
  const foliagePineTree = cardMat(texPineTree);
  const foliageAcacia = cardMat(texAcacia);
  const foliageBush = cardMat(texBush);
  const foliageGrassTuft = cardMat(texGrassTuft, 0.5);
  const foliageDryTuft = cardMat(texDryTuft, 0.5);
  const foliagePalm = cardMat(texPalm);
  const foliageJungle = new THREE.MeshStandardMaterial({
    map: texJungle,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0.0,
  });
  const foliageBamboo = new THREE.MeshStandardMaterial({
    map: texBamboo,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.84,
    metalness: 0.0,
  });
  const foliageFern = new THREE.MeshStandardMaterial({
    map: texFern,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
  });
  const foliageJungleGrass = new THREE.MeshStandardMaterial({
    map: texJungleGrass,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.90,
    metalness: 0.0,
  });

  const timberWood = worldMat(0xdfccb4, texTimber, 0.88, 0.02, 0.34);
  const darkTimber = worldMat(0xc4b098, texDarkTimber, 0.90, 0.02, 0.34);
  const thatchRoof = worldMat(0xe8dec4, texThatch, 0.95, 0.0, 0.30);
  const plasterWall = worldMat(0xf4efe4, texPlaster, 0.90, 0.02, 0.28);
  const adobeWall = worldMat(0xffffff, texAdobe, 0.95, 0.0, 0.3);
  const adobeDark = worldMat(0xc9b39a, texAdobe, 0.95, 0.0, 0.3);
  const stationTile = worldMat(0xf2efe8, texStationTile, 0.35, 0.02, 0.3);
  const hescoFill = worldMat(0xd9c39a, texSandDirt, 0.96, 0.0, 0.35);
  const rockOutcrop = worldMat(0xd2b48e, texRock, 0.94, 0.0, 0.045);
  const desertConcrete = worldMat(0xe8c890, texConcrete, 0.92, 0.02, 0.22);
  const rockGrey = worldMat(0xa4a29a, texRock, 0.95, 0.0, 0.06);
  const hayBale = worldMat(0xe0c36e, texSandDirt, 0.98, 0.0, 0.6);
  const stationFloor = worldMat(0xd8d4cc, texStationFloor, 0.55, 0.02, 0.4);
  const plazaPaving = worldMat(0xb4afa6, texPaving, 0.92, 0.0, 0.33);
  const tileRoof = worldMat(0xd4c2ba, texTileRoof, 0.82, 0.06, 0.36);

  // Legacy tag materials (not rendered directly in world structures, kept for API parity)
  const lineCyan = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
  const lineTeal = new THREE.LineBasicMaterial({ color: 0x2dd4bf });
  const lineSlate = new THREE.LineBasicMaterial({ color: 0x64748b });
  const lineAmber = new THREE.LineBasicMaterial({ color: 0xf59e0b });
  const lineCrimson = new THREE.LineBasicMaterial({ color: 0xf43f5e });
  const lineBridge = new THREE.LineBasicMaterial({ color: 0x7dd3fc });
  const lineInterior = new THREE.LineBasicMaterial({ color: 0x22d3ee });

  const allMaterials: THREE.Material[] = [
    occluderDark,
    occluderConcrete,
    occluderMetal,
    occluderInterior,
    bridgeDeck,
    stoneBlock,
    asphaltRoad,
    officeWall,
    officeFloor,
    officePartition,
    containerOlive,
    containerRust,
    containerNavy,
    containerHazard,
    gunmetal,
    polymerDark,
    gunAccentTan,
    woodlandCamo,
    desertCamo,
    vestAlly,
    vestEnemy,
    bootLeather,
    crateMilitary,
    crateWood,
    foliagePine,
    foliageScrub,
    foliageBroadleaf,
    foliagePineTree,
    foliageAcacia,
    foliageBush,
    foliageGrassTuft,
    foliageDryTuft,
    foliagePalm,
    foliageJungle,
    foliageBamboo,
    foliageFern,
    foliageJungleGrass,
    timberWood,
    darkTimber,
    thatchRoof,
    plasterWall,
    adobeWall,
    adobeDark,
    stationTile,
    stationFloor,
    plazaPaving,
    tileRoof,
    hescoFill,
    rockOutcrop,
    desertConcrete,
    rockGrey,
    hayBale,
    lineCyan,
    lineTeal,
    lineSlate,
    lineAmber,
    lineCrimson,
    lineBridge,
    lineInterior,
  ];
  const allTextures: THREE.Texture[] = [
    texConcrete,
    texStone,
    texMetalDark,
    texContainer,
    texOfficeWall,
    texOfficeFloor,
    texGrass,
    texDirt,
    texSandDirt,
    texRock,
    texAsphalt,
    texWoodland,
    texDesert,
    texCrate,
    texWoodCrate,
    texPine,
    texScrub,
    texBroadleaf,
    texPineTree,
    texAcacia,
    texBush,
    texGrassTuft,
    texDryTuft,
    texPalm,
    texWebbing,
    texGunSteel,
    texGunPolymer,
    texJungle,
    texBamboo,
    texFern,
    texJungleGrass,
    texTimber,
    texDarkTimber,
    texThatch,
    texPlaster,
    texAdobe,
    texTileRoof,
  ];

  return {
    occluderDark,
    occluderConcrete,
    occluderMetal,
    occluderInterior,
    lineCyan,
    lineTeal,
    lineSlate,
    lineAmber,
    lineCrimson,
    lineBridge,
    lineInterior,
    bridgeDeck,
    stoneBlock,
    asphaltRoad,
    officeWall,
    officeFloor,
    officePartition,
    containerOlive,
    containerRust,
    containerNavy,
    containerHazard,
    gunmetal,
    polymerDark,
    gunAccentTan,
    woodlandCamo,
    desertCamo,
    vestAlly,
    vestEnemy,
    bootLeather,
    crateMilitary,
    crateWood,
    foliagePine,
    foliageScrub,
    foliageBroadleaf,
    foliagePineTree,
    foliageAcacia,
    foliageBush,
    foliageGrassTuft,
    foliageDryTuft,
    foliagePalm,
    foliageJungle,
    foliageBamboo,
    foliageFern,
    foliageJungleGrass,
    timberWood,
    darkTimber,
    thatchRoof,
    plasterWall,
    adobeWall,
    adobeDark,
    stationTile,
    stationFloor,
    plazaPaving,
    tileRoof,
    hescoFill,
    rockOutcrop,
    desertConcrete,
    rockGrey,
    hayBale,
    textures: {
      grass: texGrass,
      dirt: texDirt,
      sandDirt: texSandDirt,
      rock: texRock,
      asphalt: texAsphalt,
      concrete: texConcrete,
      officeFloor: texOfficeFloor,
    },
    dispose: () => {
      allMaterials.forEach((m) => m.dispose());
      allTextures.forEach((t) => t.dispose());
    },
  };
}

const paletteLookup = new WeakMap<THREE.Material, WireframePalette>();

export function registerPaletteContext(palette: WireframePalette): void {
  paletteLookup.set(palette.occluderDark, palette);
  paletteLookup.set(palette.occluderConcrete, palette);
  paletteLookup.set(palette.occluderMetal, palette);
  paletteLookup.set(palette.occluderInterior, palette);
  paletteLookup.set(palette.officeWall, palette);
  paletteLookup.set(palette.officeFloor, palette);
  paletteLookup.set(palette.stoneBlock, palette);
  paletteLookup.set(palette.asphaltRoad, palette);
}

export function resolveSurfaceMaterial(
  palette: WireframePalette,
  occluderMat: THREE.Material,
  lineMat: THREE.LineBasicMaterial,
  mapId?: MapId
): THREE.Material {
  if (mapId === 'tower' || mapId === 'complex') {
    if (occluderMat === palette.occluderDark) return palette.occluderDark;
    if (occluderMat === palette.occluderMetal) {
      if (lineMat === palette.lineAmber) return palette.containerHazard;
      return palette.occluderDark;
    }
    if (occluderMat === palette.occluderConcrete && lineMat === palette.lineSlate) {
      return palette.officeFloor;
    }
    if (occluderMat === palette.occluderInterior) {
      if (lineMat === palette.lineCyan || lineMat === palette.lineTeal) {
        return palette.officePartition;
      }
      return palette.officeWall;
    }
  }

  if (mapId === 'jungle') {
    if (occluderMat === palette.occluderDark) return palette.darkTimber;
    if (occluderMat === palette.occluderMetal) {
      if (lineMat === palette.lineAmber) return palette.thatchRoof;
      if (lineMat === palette.lineTeal) return palette.containerOlive;
      if (lineMat === palette.lineBridge) return palette.timberWood;
      return palette.darkTimber;
    }
    if (occluderMat === palette.occluderConcrete) {
      if (lineMat === palette.lineAmber) return palette.thatchRoof;
      if (lineMat === palette.lineSlate) return palette.stoneBlock;
      return palette.timberWood;
    }
    if (occluderMat === palette.occluderInterior) {
      if (lineMat === palette.lineTeal) return palette.plasterWall;
      if (lineMat === palette.lineAmber) return palette.thatchRoof;
      return palette.timberWood;
    }
  }

  if (mapId === 'town') {
    if (occluderMat === palette.occluderDark) {
      if (lineMat === palette.lineSlate) return palette.occluderDark;
      return palette.darkTimber;
    }
    if (occluderMat === palette.occluderMetal) {
      if (lineMat === palette.lineAmber) return palette.tileRoof;
      if (lineMat === palette.lineCrimson) return palette.containerRust;
      if (lineMat === palette.lineTeal) return palette.containerOlive;
      if (lineMat === palette.lineCyan) return palette.containerNavy;
      if (lineMat === palette.lineBridge) return palette.stoneBlock;
      return palette.occluderMetal;
    }
    if (occluderMat === palette.occluderConcrete) {
      if (lineMat === palette.lineAmber) return palette.tileRoof;
      if (lineMat === palette.lineSlate) return palette.asphaltRoad;
      if (lineMat === palette.lineTeal) return palette.timberWood;
      if (lineMat === palette.lineCyan) return palette.plasterWall;
      return palette.stoneBlock;
    }
    if (occluderMat === palette.occluderInterior) {
      if (lineMat === palette.lineTeal) return palette.timberWood;
      if (lineMat === palette.lineAmber) return palette.tileRoof;
      if (lineMat === palette.lineSlate) return palette.officeFloor;
      return palette.plasterWall;
    }
  }

  if (occluderMat === palette.occluderMetal) {
    if (lineMat === palette.lineBridge) return palette.bridgeDeck;
    if (lineMat === palette.lineAmber) return palette.containerHazard;
    if (lineMat === palette.lineCrimson) return palette.containerRust;
    if (lineMat === palette.lineTeal) return palette.containerOlive;
    if (lineMat === palette.lineCyan) return palette.containerNavy;
    return palette.occluderMetal;
  }

  if (occluderMat === palette.occluderConcrete) {
    if (mapId === 'citadel') return palette.stoneBlock;
    if (lineMat === palette.lineBridge) return palette.bridgeDeck;
    if (lineMat === palette.lineAmber) return palette.containerHazard;
    return palette.occluderConcrete;
  }

  if (occluderMat === palette.occluderInterior) {
    if (mapId === 'citadel') return palette.stoneBlock;
    return palette.occluderInterior;
  }

  return occluderMat;
}

export function createWireframeMesh(
  geometry: THREE.BufferGeometry,
  occluderMat: THREE.Material,
  lineMat: THREE.LineBasicMaterial,
  _edgeThresholdDeg = 16,
  castShadow = true,
  receiveShadow = true
): THREE.Group {
  const group = new THREE.Group();
  const palette = paletteLookup.get(occluderMat);
  const resolvedMat = palette ? resolveSurfaceMaterial(palette, occluderMat, lineMat) : occluderMat;
  const mesh = new THREE.Mesh(geometry, resolvedMat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  group.add(mesh);
  return group;
}

// =============================================================================
// EARLY-2000s MULTI-TEXTURE TERRAIN SHADER (GRASS / DIRT / ROCK / ASPHALT)
// =============================================================================

export function createTerrainMaterial(
  palette: WireframePalette,
  mapId: MapId,
  fadeStart = 110,
  fadeEnd = 220,
  /** plain town lawn (the metropolis park) instead of the town map's own ground (biome 10) */
  plainLawn = false
): THREE.MeshStandardMaterial {
  // the village reuses the desert ground (its own biome 3); the citadel has its own layout (biome 9)
  const isDesert = mapId === 'citadel' || mapId === 'village';
  const isCitadel = mapId === 'citadel';
  const isUrban = mapId === 'metropolis';
  const isHarbor = mapId === 'harbor';
  const isTower = mapId === 'tower' || mapId === 'complex';
  const isJungle = mapId === 'jungle';
  const isTown = mapId === 'town';
  const isPlant = mapId === 'plant';
  const isSubway = mapId === 'subway';

  const texPrimary = isPlant || isSubway
    ? palette.textures.concrete
    : isUrban
    ? palette.textures.asphalt
    : isHarbor
      ? palette.textures.concrete
      : isTower
        ? palette.textures.concrete
        : isDesert
          ? palette.textures.sandDirt
          : palette.textures.grass;

  const texSecondary = isPlant || isSubway
    ? palette.textures.asphalt
    : isUrban
    ? palette.textures.concrete
    : isHarbor
      ? palette.textures.asphalt
      : isTower
        ? palette.textures.asphalt
        : isTown
          ? palette.textures.asphalt
          : palette.textures.dirt;

  const texRock = palette.textures.rock;

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: isHarbor ? 0.84 : 0.94,
    metalness: 0.03,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });

  const biomeMode = isCitadel
    ? 9
    : isSubway
    ? 8
    : isPlant
    ? 7
    : isUrban
    ? 1
    : isHarbor
      ? 2
      : isDesert
        ? 3
        : isTower
          ? 4
          : isJungle
            ? 5
            : isTown
              ? plainLawn
                ? 6
                : 10
              : 0;
  mat.customProgramCacheKey = () => `tactical-terrain-v4-${biomeMode}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTexPrimary = { value: texPrimary };
    shader.uniforms.uTexSecondary = { value: texSecondary };
    shader.uniforms.uTexRock = { value: texRock };
    shader.uniforms.uFadeStart = { value: fadeStart };
    shader.uniforms.uFadeEnd = { value: fadeEnd };
    shader.uniforms.uBiomeMode = { value: biomeMode };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uTexPrimary;
        uniform sampler2D uTexSecondary;
        uniform sampler2D uTexRock;
        uniform float uFadeStart;
        uniform float uFadeEnd;
        uniform float uBiomeMode;
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;

        float terrainNoise(vec2 p) {
          float n1 = sin(p.x * 0.09) * cos(p.y * 0.09);
          float n2 = sin(p.x * 0.23 + p.y * 0.17) * 0.5;
          return clamp(0.5 + 0.36 * n1 + 0.22 * n2, 0.0, 1.0);
        }
        // Hash value noise + 4-octave fBm: irregular patches instead of the old sine grid.
        float tHash(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float tValue(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x), mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float tFbm(vec2 p) {
          float a = 0.5;
          float s = 0.0;
          for (int i = 0; i < 4; i++) {
            s += a * tValue(p);
            p = p * 2.03 + vec2(17.1, 9.7);
            a *= 0.5;
          }
          return s / 0.9375;
        }
        // distance from p to the segment a–b (roads and tracks drawn in the terrain shader)
        float tSeg(vec2 p, vec2 a, vec2 b) {
          vec2 ab = b - a;
          float t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
          return length(p - a - ab * t);
        }`
      )
      .replace(
        '#include <map_fragment>',
        `
        vec2 uvMain = vTerrainWorldPos.xz * 0.14;
        vec2 uvMacro = vTerrainWorldPos.xz * 0.035;
        // Two scales of each texture (the second rotated) so the tiling does not repeat visibly.
        vec2 uvFar = mat2(0.8, -0.6, 0.6, 0.8) * vTerrainWorldPos.xz * 0.043;
        vec3 colPrimary = mix(texture2D(uTexPrimary, uvMain).rgb, texture2D(uTexPrimary, uvFar).rgb, 0.42);
        vec3 colSecondary = mix(texture2D(uTexSecondary, uvMain).rgb, texture2D(uTexSecondary, uvFar).rgb, 0.42);
        // Rock is projected from three sides (triplanar) so cliffs are not smeared into stripes.
        vec3 tpW = pow(abs(vTerrainWorldNormal), vec3(4.0));
        tpW /= (tpW.x + tpW.y + tpW.z + 1e-4);
        vec3 tpP = vTerrainWorldPos * 0.11;
        vec3 rockTop = 0.5 * (texture2D(uTexRock, mat2(0.5, -0.866, 0.866, 0.5) * tpP.xz).rgb + texture2D(uTexRock, mat2(0.5, 0.866, -0.866, 0.5) * tpP.xz * 1.3).rgb);
        vec3 colRock = texture2D(uTexRock, tpP.zy).rgb * tpW.x + rockTop * tpW.y + texture2D(uTexRock, tpP.xy).rgb * tpW.z;
        colRock *= 0.86 + 0.28 * tFbm(vTerrainWorldPos.xz * 0.09 + vTerrainWorldPos.y * 0.21);

        float fbmMacro = tFbm(vTerrainWorldPos.xz / 38.0);
        float fbmPatch = tFbm(vTerrainWorldPos.xz / 13.0 + 7.3);
        float macroVar = 0.80 + 0.40 * fbmMacro;
        float patchMix = smoothstep(0.34, 0.70, fbmPatch);
        float slope = clamp(1.0 - vTerrainWorldNormal.y, 0.0, 1.0);
        float rockMask = smoothstep(0.08, 0.34, slope + (tFbm(vTerrainWorldPos.xz / 5.0) - 0.5) * 0.14);
        // Dry / sun-bleached patches for the grassland maps.
        float dryMask = smoothstep(0.46, 0.76, tFbm(vTerrainWorldPos.xz / 31.0 + 3.1));
        float fineDetail = 0.9 + 0.2 * tValue(vTerrainWorldPos.xz * 1.6);

        vec3 baseAlbedo = mix(colPrimary, colSecondary, patchMix * 0.55);

        if (uBiomeMode < 0.5) {
          // VALLEY: grass highlands, rocky ravine sides; pebble riverbed with a shallow stream; dirt roads
          // linking the bridges, buildings and outposts; gravel pads; a ploughed field by the farm; bare
          // earth and sawdust at the logging camp; helipad. Layout mirrors valleyLayout.ts.
          vec2 p = vTerrainWorldPos.xz;
          float y = vTerrainWorldPos.y;
          float canyonFloor = 1.0 - smoothstep(-3.8, -0.6, y);
          baseAlbedo = mix(baseAlbedo, baseAlbedo * vec3(1.16, 1.04, 0.70), dryMask * 0.6 * (1.0 - canyonFloor));
          // riverbed: grey-brown pebbles, a darker wet stream along the centre line
          float pebble = 0.78 + 0.34 * tValue(p * 4.3) * tValue(p * 1.7 + 3.0);
          vec3 bed = mix(colSecondary * 0.8, vec3(0.38, 0.37, 0.34), 0.6) * pebble * 0.85;
          baseAlbedo = mix(baseAlbedo, bed, canyonFloor * 0.85);
          float cc = sin(p.y * 0.032) * 4.5 + sin(p.y * 0.11) * 0.8;
          float stream = (1.0 - smoothstep(1.1, 1.9, abs(p.x - cc))) * (1.0 - smoothstep(-4.7, -4.2, y));
          float rippleW = 0.9 + 0.1 * sin(p.y * 2.3 + p.x * 1.1 + tValue(p * 0.7) * 4.0);
          baseAlbedo = mix(baseAlbedo, vec3(0.08, 0.13, 0.16) * rippleW, stream * 0.92);
          float wetEdge = (1.0 - smoothstep(1.8, 3.2, abs(p.x - cc))) * (1.0 - smoothstep(-4.8, -4.0, y));
          baseAlbedo = mix(baseAlbedo, baseAlbedo * 0.72, wetEdge * (1.0 - stream) * 0.6);
          // dirt roads (segments) with a grassy centre strip
          float edgeN = tFbm(p / 3.0) * 0.9;
          float d = 1e3;
          d = min(d, tSeg(p, vec2(36.0, 0.0), vec2(49.0, 0.0)));
          d = min(d, tSeg(p, vec2(-36.0, 0.0), vec2(-48.5, 0.0)));
          d = min(d, tSeg(p, vec2(40.0, -56.0), vec2(46.0, -40.0)));
          d = min(d, tSeg(p, vec2(46.0, -40.0), vec2(50.0, -26.0)));
          d = min(d, tSeg(p, vec2(-40.0, -56.0), vec2(-52.0, -36.0)));
          d = min(d, tSeg(p, vec2(-52.0, -36.0), vec2(-60.0, -28.0)));
          d = min(d, tSeg(p, vec2(34.0, 54.0), vec2(42.0, 38.0)));
          d = min(d, tSeg(p, vec2(42.0, 38.0), vec2(56.0, 22.0)));
          d = min(d, tSeg(p, vec2(-34.0, 54.0), vec2(-48.0, 38.0)));
          d = min(d, tSeg(p, vec2(-48.0, 38.0), vec2(-60.0, 24.0)));
          d = min(d, tSeg(p, vec2(34.0, 54.0), vec2(22.0, 70.0)));
          d = min(d, tSeg(p, vec2(-34.0, 54.0), vec2(-30.0, 70.0)));
          d = min(d, tSeg(p, vec2(44.0, -72.0), vec2(52.0, -58.0)));
          d = min(d, tSeg(p, vec2(52.0, -58.0), vec2(46.0, -40.0)));
          d = min(d, tSeg(p, vec2(56.0, 22.0), vec2(80.0, 40.0)));
          d = min(d, tSeg(p, vec2(80.0, 40.0), vec2(112.0, 50.0)));
          d = min(d, tSeg(p, vec2(-60.0, 24.0), vec2(-68.0, 50.0)));
          d = min(d, tSeg(p, vec2(-68.0, 50.0), vec2(-70.0, 67.0)));
          d = min(d, tSeg(p, vec2(-52.0, -36.0), vec2(-72.0, -62.0)));
          d = min(d, tSeg(p, vec2(-72.0, -62.0), vec2(-92.0, -82.0)));
          vec3 dirt = colSecondary * vec3(0.9, 0.82, 0.7) * (0.9 + 0.15 * fineDetail);
          float road = (1.0 - smoothstep(2.3 + edgeN, 3.1 + edgeN, d)) * (1.0 - canyonFloor);
          float centre = 1.0 - smoothstep(0.3, 0.6, d);
          baseAlbedo = mix(baseAlbedo, dirt, road * (1.0 - centre * 0.55) * 0.9);
          float rut = (1.0 - smoothstep(0.2, 0.45, abs(d - 1.15))) * road;
          baseAlbedo = mix(baseAlbedo, dirt * 0.72, rut * 0.6);
          // gravel pads round the buildings, the radar compound and the checkpoint
          float grit = 0.85 + 0.3 * tValue(p * 3.1);
          vec3 gravel = mix(colSecondary, vec3(0.4, 0.39, 0.36), 0.5) * grit * 0.7;
          float padE = step(46.5, p.x) * step(p.x, 85.5) * step(-23.5, p.y) * step(p.y, 19.5);
          float padW = step(-87.5, p.x) * step(p.x, -46.5) * step(-25.5, p.y) * step(p.y, 21.5);
          float padR = step(14.5, p.x) * step(p.x, 43.5) * step(-85.5, p.y) * step(p.y, -58.5);
          float padC = smoothstep(83.0, 86.0, p.x) * (1.0 - smoothstep(110.0, 113.0, p.x)) * smoothstep(29.0, 32.0, p.y) * (1.0 - smoothstep(68.0, 71.0, p.y));
          baseAlbedo = mix(baseAlbedo, gravel, max(max(padE, padW), max(padR, padC)) * 0.8);
          // ploughed field (south-west): furrows along z, alternating earth and young crop rows
          float field = smoothstep(-119.0, -117.0, p.x) * (1.0 - smoothstep(-93.0, -91.0, p.x)) * smoothstep(55.0, 57.0, p.y) * (1.0 - smoothstep(95.0, 97.0, p.y)) * (1.0 - smoothstep(126.0, 130.0, length(p)));
          float furrow = 0.5 + 0.5 * sin(p.x * 3.4);
          vec3 soil = colSecondary * vec3(0.72, 0.6, 0.46) * (0.8 + 0.3 * furrow);
          vec3 crop = colPrimary * vec3(0.85, 1.05, 0.7);
          baseAlbedo = mix(baseAlbedo, mix(soil, crop, step(0.72, furrow) * 0.8), field * 0.92);
          // logging camp: trampled bare earth patches and pale sawdust
          float camp = (1.0 - smoothstep(-52.0, -48.0, p.x)) * (1.0 - smoothstep(-42.0, -38.0, p.y)) * smoothstep(-112.0, -106.0, p.y);
          float bare = smoothstep(0.42, 0.62, tFbm(p / 6.0 + 2.2)) * camp;
          baseAlbedo = mix(baseAlbedo, dirt * 0.92, bare * 0.75);
          float dust = smoothstep(0.66, 0.8, tFbm(p / 2.5 + 5.1)) * camp;
          baseAlbedo = mix(baseAlbedo, vec3(0.78, 0.66, 0.48), dust * 0.55);
          // helipad (extraction, north-west)
          vec2 q = p - vec2(-24.0, -92.0);
          float rq = length(q);
          float disc = 1.0 - smoothstep(7.0, 7.3, rq);
          baseAlbedo = mix(baseAlbedo, vec3(0.3, 0.29, 0.28) * (0.9 + 0.15 * fineDetail), disc);
          float ring = 1.0 - smoothstep(0.0, 0.08, abs(rq - 6.3) - 0.22);
          float hBars = step(abs(abs(q.x) - 2.0), 0.4) * step(abs(q.y), 2.8);
          float hCross = step(abs(q.x), 2.0) * step(abs(q.y), 0.4);
          baseAlbedo = mix(baseAlbedo, vec3(0.85, 0.55, 0.04), clamp(ring + hBars + hCross, 0.0, 1.0) * disc);
          baseAlbedo = mix(baseAlbedo, colRock * vec3(1.22, 1.0, 0.74), rockMask * (1.0 - canyonFloor * 0.6));
        } else if (uBiomeMode < 1.5) {
          // METROPOLIS: E–W avenue (|z|<9) and N–S street (|x|<8) in asphalt, concrete pavement elsewhere
          float avenue = 1.0 - smoothstep(8.85, 9.15, abs(vTerrainWorldPos.z));
          float street = 1.0 - smoothstep(7.85, 8.15, abs(vTerrainWorldPos.x));
          float road = max(avenue, street);
          float curb = (1.0 - smoothstep(0.0, 0.25, abs(abs(vTerrainWorldPos.z) - 9.0))) * (1.0 - street)
                     + (1.0 - smoothstep(0.0, 0.25, abs(abs(vTerrainWorldPos.x) - 8.0))) * (1.0 - avenue);
          baseAlbedo = mix(colSecondary * 0.9, colPrimary * 0.72, road);
          baseAlbedo = mix(baseAlbedo, colSecondary * 1.05, clamp(curb, 0.0, 1.0) * 0.8);
        } else if (uBiomeMode < 2.5) {
          // HARBOR: weathered quay slabs with joints, yellow yard lanes / dock-edge line / crane rails,
          // asphalt at the truck gate, ballast on the rail sidings, a wet dock floor with puddles and
          // stains, grass and gravel on the hills beyond the pads. Positions mirror harborLayout.ts.
          vec2 p = vTerrainWorldPos.xz;
          float y = vTerrainWorldPos.y;
          vec2 slab = abs(fract(p / 5.0) - 0.5);
          float joint = smoothstep(0.485, 0.497, max(slab.x, slab.y));
          float tone = 0.62 + 0.08 * patchMix + 0.06 * (tFbm(floor(p / 5.0) * 0.37) - 0.5);
          baseAlbedo = colPrimary * tone * (1.0 - 0.32 * joint); // harbor moonlight is strong: keep slabs mid-grey
          float stain = smoothstep(0.6, 0.85, tFbm(p / 9.0 + 7.3));
          baseAlbedo = mix(baseAlbedo, baseAlbedo * vec3(0.6, 0.58, 0.55), stain * 0.5);
          // truck gate asphalt and rail ballast
          float gate = step(92.0, p.x) * (1.0 - smoothstep(38.0, 39.0, abs(p.y)));
          baseAlbedo = mix(baseAlbedo, colSecondary * 0.62, gate);
          float rail = smoothstep(-127.0, -126.0, p.x) * (1.0 - smoothstep(-94.0, -93.0, p.x)) * (1.0 - smoothstep(62.0, 64.0, abs(p.y)));
          baseAlbedo = mix(baseAlbedo, vec3(0.30, 0.28, 0.26) * (0.8 + 0.4 * fineDetail), rail * 0.9);
          // yellow markings: yard lanes (between the stack rows), dock-edge safety line, crane rails
          vec3 yellow = vec3(0.80, 0.64, 0.18);
          float lanes = 0.0;
          for (int k = 0; k < 4; k++) {
            float zr = -83.0 - 14.0 * float(k);
            lanes = max(lanes, (1.0 - smoothstep(0.08, 0.14, abs(p.y - zr - 4.6))) + (1.0 - smoothstep(0.08, 0.14, abs(p.y - zr + 4.6))));
          }
          lanes *= step(abs(p.x), 46.0) * step(-125.0, p.y) * step(p.y, -70.0);
          float edgeX = 1.0 - smoothstep(0.1, 0.18, abs(abs(p.x) - 51.0));
          float edgeZ = 1.0 - smoothstep(0.1, 0.18, abs(abs(p.y) - 65.5));
          float edge = max(edgeX * step(abs(p.y), 65.5), edgeZ * step(abs(p.x), 51.0)) * step(0.5, fract((p.x + p.y) / 3.0));
          float craneRails = 0.0;
          for (int k = 0; k < 2; k++) {
            float zc = k == 0 ? -70.0 : 68.0;
            craneRails = max(craneRails, (1.0 - smoothstep(0.05, 0.1, abs(abs(p.y - zc) - 4.0))) * step(abs(p.x), 50.0));
          }
          baseAlbedo = mix(baseAlbedo, yellow, clamp(lanes + edge, 0.0, 1.0) * 0.85);
          baseAlbedo = mix(baseAlbedo, vec3(0.32, 0.31, 0.30), craneRails * 0.9);
          // drydock floor: wet, darker, puddles, algae streaks near the foot of the walls
          float basin = 1.0 - smoothstep(-3.4, 0.4, y);
          vec3 dockCol = colSecondary * (0.58 + 0.1 * patchMix);
          float puddle = smoothstep(0.58, 0.66, tFbm(p / 6.0 + 2.1));
          dockCol = mix(dockCol, vec3(0.12, 0.14, 0.15), puddle * 0.7);
          float algae = (1.0 - smoothstep(-5.2, -3.6, y)) * smoothstep(-5.39, -5.0, y);
          dockCol = mix(dockCol, vec3(0.20, 0.26, 0.17), algae * 0.6);
          baseAlbedo = mix(baseAlbedo, dockCol, basin);
          baseAlbedo = mix(baseAlbedo, colRock * 0.85, rockMask * 0.85);
          // beyond the yard footprint: grass and gravel (the yard itself rolls ±1.2 m, so this goes by
          // footprint, not height)
          float outside = max(smoothstep(132.0, 138.0, abs(p.x)), smoothstep(130.0, 136.0, abs(p.y)));
          float hill = outside * (1.0 - basin);
          vec3 grassCol = mix(vec3(0.36, 0.42, 0.26), vec3(0.48, 0.46, 0.38), smoothstep(0.4, 0.7, tFbm(p / 11.0)));
          baseAlbedo = mix(baseAlbedo, grassCol * (0.85 + 0.25 * fineDetail), hill * 0.85);
        } else if (uBiomeMode < 3.5) {
          // CITADEL: Arid sandstone plateau + rocky cliff faces, wind ripples on the sand
          baseAlbedo = mix(colPrimary * 0.96, colSecondary * 0.92, patchMix * 0.5);
          float ripple = sin(dot(vTerrainWorldPos.xz, vec2(0.62, 0.28)) * 1.9 + tFbm(vTerrainWorldPos.xz / 9.0) * 6.0);
          baseAlbedo *= 0.96 + 0.05 * ripple;
          baseAlbedo = mix(baseAlbedo, baseAlbedo * vec3(0.86, 0.80, 0.74), smoothstep(0.55, 0.8, fbmMacro) * 0.5);
          baseAlbedo = mix(baseAlbedo, colRock * 0.98, rockMask);
        } else if (uBiomeMode < 4.5) {
          // TOWER SURROUND: Clean paved urban plaza
          baseAlbedo = mix(colPrimary * 0.88, colSecondary * 0.82, patchMix * 0.35);
        } else if (uBiomeMode < 5.5) {
          // JUNGLE (Vietnam Rainforest): damp mossy humus with leaf litter; red laterite trails linking the
          // village, bridges, outposts and the landmarks; packed earth round the building pads; muddy stream
          // banks and murky water; the burnt scar of the helicopter crash; broken paving round the temple.
          vec2 p = vTerrainWorldPos.xz;
          float y = vTerrainWorldPos.y;
          vec3 humusMoss = colPrimary * vec3(0.62, 0.94, 0.56);
          vec3 lateriteMud = colSecondary * vec3(1.06, 0.82, 0.64);
          baseAlbedo = mix(humusMoss, lateriteMud, patchMix * 0.48);
          float litter = smoothstep(0.7, 0.85, tValue(p * 1.9 + 2.3)) * smoothstep(0.3, 0.6, tValue(p * 0.4));
          baseAlbedo = mix(baseAlbedo, vec3(0.42, 0.26, 0.12) * (0.8 + 0.4 * tValue(p * 7.0)), litter * 0.55);
          float trailZ = abs(p.y - sin(p.x * 0.045) * 14.0);
          float d = trailZ;
          d = min(d, tSeg(p, vec2(-42.0, -4.0), vec2(-14.0, -18.0)));
          d = min(d, tSeg(p, vec2(12.0, -18.0), vec2(36.0, -22.0)));
          d = min(d, tSeg(p, vec2(36.0, -22.0), vec2(54.0, -48.0)));
          d = min(d, tSeg(p, vec2(16.0, -48.0), vec2(4.0, -76.0)));
          d = min(d, tSeg(p, vec2(-22.0, -76.0), vec2(-52.0, -44.0)));
          d = min(d, tSeg(p, vec2(-52.0, -44.0), vec2(-42.0, -4.0)));
          d = min(d, tSeg(p, vec2(-42.0, -4.0), vec2(-48.0, 40.0)));
          d = min(d, tSeg(p, vec2(-48.0, 40.0), vec2(-18.0, 60.0)));
          d = min(d, tSeg(p, vec2(-18.0, 60.0), vec2(0.0, 82.0)));
          d = min(d, tSeg(p, vec2(26.0, 82.0), vec2(30.0, 46.0)));
          d = min(d, tSeg(p, vec2(30.0, 46.0), vec2(27.0, 24.0)));
          d = min(d, tSeg(p, vec2(1.0, 24.0), vec2(-18.0, 60.0)));
          d = min(d, tSeg(p, vec2(27.0, 24.0), vec2(48.0, 14.0)));
          d = min(d, tSeg(p, vec2(48.0, 14.0), vec2(116.0, 12.0)));
          d = min(d, tSeg(p, vec2(-42.0, -4.0), vec2(-118.0, -16.0)));
          d = min(d, tSeg(p, vec2(-118.0, -16.0), vec2(-108.0, -96.0)));
          d = min(d, tSeg(p, vec2(-48.0, 40.0), vec2(-104.0, 98.0)));
          d = min(d, tSeg(p, vec2(54.0, -48.0), vec2(96.0, -102.0)));
          d = min(d, tSeg(p, vec2(30.0, 46.0), vec2(98.0, 96.0)));
          d = min(d, tSeg(p, vec2(30.0, 46.0), vec2(66.0, 60.0)));
          d = min(d, tSeg(p, vec2(-52.0, -44.0), vec2(-72.0, -72.0)));
          d = min(d, tSeg(p, vec2(-22.0, -76.0), vec2(-22.0, -108.0)));
          float wob = tFbm(p / 4.0) * 1.2;
          float trailMask = 1.0 - smoothstep(1.6 + wob, 2.8 + wob, d);
          baseAlbedo = mix(baseAlbedo, lateriteMud * (0.86 + 0.12 * fineDetail), trailMask * 0.75);
          float puddle = smoothstep(0.72, 0.82, tValue(p * 0.35 + 9.1)) * trailMask;
          baseAlbedo = mix(baseAlbedo, lateriteMud * 0.45, puddle * 0.6);
          // packed earth round the building pads (as flattened in groundHeightAt)
          float pad = 0.0;
          vec4 J[15] = vec4[15](
            vec4(-42.0, -4.0, 11.5, 14.5), vec4(16.0, -48.0, 7.0, 7.0), vec4(-48.0, 40.0, 10.0, 11.0),
            vec4(-52.0, -44.0, 10.0, 10.0), vec4(36.0, -22.0, 8.0, 9.0), vec4(48.0, 14.0, 9.0, 9.0),
            vec4(30.0, 46.0, 8.0, 8.0), vec4(-18.0, 60.0, 9.0, 8.0), vec4(54.0, -48.0, 8.0, 8.0),
            vec4(-118.0, -16.0, 11.0, 11.0), vec4(-108.0, -96.0, 9.0, 9.0), vec4(-104.0, 98.0, 10.0, 10.0),
            vec4(116.0, 12.0, 9.0, 9.0), vec4(96.0, -102.0, 9.0, 8.0), vec4(98.0, 96.0, 9.0, 9.0));
          for (int i = 0; i < 15; i++) {
            vec2 dq = abs(p - J[i].xy) - J[i].zw;
            pad = max(pad, 1.0 - smoothstep(-1.0, 2.5 + wob, max(dq.x, dq.y)));
          }
          baseAlbedo = mix(baseAlbedo, lateriteMud * 0.8 * (0.9 + 0.15 * tValue(p * 2.7)), pad * 0.7);
          // stream: murky water, dark wet mud banks
          float streamMask = 1.0 - smoothstep(-1.65, -0.20, y);
          float bankMask = (1.0 - smoothstep(-0.25, 0.25, y)) * (1.0 - streamMask);
          baseAlbedo = mix(baseAlbedo, lateriteMud * vec3(0.5, 0.42, 0.34), bankMask * 0.7);
          float rip = 0.9 + 0.1 * sin(p.y * 1.4 + p.x * 0.6 + tValue(p * 0.5) * 4.0);
          baseAlbedo = mix(baseAlbedo, vec3(0.1, 0.15, 0.11) * rip, streamMask * 0.85);
          // helicopter crash: burnt scar and a skid furrow
          vec2 cq = p - vec2(-72.0, -78.0);
          float scar = 1.0 - smoothstep(5.0, 10.0 + tFbm(p / 2.0) * 3.0, length(cq * vec2(0.8, 1.2)));
          baseAlbedo = mix(baseAlbedo, vec3(0.08, 0.07, 0.06) * (0.8 + 0.4 * tValue(p * 3.0)), scar * 0.8);
          float furrow = (1.0 - smoothstep(0.8, 1.6, abs(cq.y + cq.x * 0.08))) * smoothstep(-2.0, 2.0, cq.x) * (1.0 - smoothstep(14.0, 22.0, cq.x));
          baseAlbedo = mix(baseAlbedo, lateriteMud * 0.5, furrow * 0.7);
          // temple: broken paving round the platform
          vec2 tq = p - vec2(66.0, 72.0);
          float court = 1.0 - smoothstep(9.0, 11.0, max(abs(tq.x), abs(tq.y)));
          vec2 tf = abs(fract(p / 1.4) - 0.5);
          float tj = smoothstep(0.43, 0.49, max(tf.x, tf.y));
          float show = smoothstep(0.38, 0.55, tFbm(p / 3.0 + 4.4)) * court;
          baseAlbedo = mix(baseAlbedo, colRock * vec3(0.62, 0.66, 0.56) * (1.0 - 0.35 * tj), show * 0.85);
          baseAlbedo = mix(baseAlbedo, colRock * vec3(0.76, 0.84, 0.74), rockMask * 0.88);
        } else if (uBiomeMode > 9.5) {
          // TOWN (map): Japanese countryside. Asphalt streets with edge lines and a dashed centre line,
          // gravel yards round the houses, a concrete-lined canal with water; outside the basin rice
          // paddies (ridges, flooded / stubble / green cells), gravel farm roads, the shrine precinct with
          // its stone approach, bare soil at the greenhouses, gravel at the farmyard and warehouse.
          vec2 p = vTerrainWorldPos.xz;
          float y = vTerrainWorldPos.y;
          baseAlbedo = mix(colPrimary * vec3(0.95, 1.05, 0.88), colPrimary * vec3(1.08, 0.96, 0.72), patchMix * 0.34);
          baseAlbedo = mix(baseAlbedo, baseAlbedo * vec3(1.14, 1.04, 0.72), dryMask * 0.45);
          float grit = 0.85 + 0.3 * tValue(p * 3.1);
          vec3 gravel = mix(colSecondary, vec3(0.34, 0.33, 0.31), 0.5) * grit * 0.62;
          // gravel yards round the buildings (footprints + 2.5 m), as built by addTownBuilding
          float yard = 0.0;
          vec4 B[13] = vec4[13](
            vec4(0.0, -56.0, 13.0, 9.0), vec4(-32.0, -24.0, 9.0, 10.0), vec4(68.0, -19.0, 8.0, 9.0),
            vec4(-24.0, 18.0, 8.0, 7.0), vec4(24.0, -22.0, 9.0, 8.0), vec4(24.0, 20.0, 7.5, 7.5),
            vec4(-58.0, 22.0, 7.0, 7.0), vec4(-62.0, -22.0, 7.0, 7.0), vec4(-24.0, 46.0, 7.0, 6.0),
            vec4(24.0, 48.0, 7.0, 6.0), vec4(68.0, 22.0, 7.0, 7.0), vec4(-56.0, -54.0, 6.5, 6.0),
            vec4(26.0, -52.0, 6.5, 6.0));
          for (int i = 0; i < 13; i++) {
            vec2 dq = abs(p - B[i].xy) - B[i].zw;
            yard = max(yard, 1.0 - smoothstep(2.0, 3.2, max(dq.x, dq.y)));
          }
          baseAlbedo = mix(baseAlbedo, gravel, yard * 0.75);
          // streets: asphalt, white edge lines, dashed centre line
          float roadNS = (1.0 - smoothstep(5.4, 6.6, abs(p.x))) * (1.0 - smoothstep(66.0, 74.0, abs(p.y)));
          float roadEW = (1.0 - smoothstep(5.2, 6.4, abs(p.y))) * (1.0 - smoothstep(74.0, 82.0, abs(p.x)));
          float roadMask = clamp(max(roadNS, roadEW), 0.0, 1.0);
          vec3 asphalt = colSecondary * 0.62 * (0.92 + 0.1 * fineDetail);
          baseAlbedo = mix(baseAlbedo, asphalt, roadMask * 0.95);
          float edgeNS = (1.0 - smoothstep(0.06, 0.12, abs(abs(p.x) - 5.0))) * step(abs(p.y), 64.0) * step(6.6, abs(p.y));
          float edgeEW = (1.0 - smoothstep(0.06, 0.12, abs(abs(p.y) - 4.8))) * step(abs(p.x), 72.0) * step(6.6, abs(p.x));
          float dashNS = (1.0 - smoothstep(0.05, 0.1, abs(p.x))) * step(0.5, fract(p.y / 6.0)) * step(abs(p.y), 64.0) * step(6.6, abs(p.y));
          float dashEW = (1.0 - smoothstep(0.05, 0.1, abs(p.y))) * step(0.5, fract(p.x / 6.0)) * step(abs(p.x), 72.0) * step(6.6, abs(p.x));
          baseAlbedo = mix(baseAlbedo, vec3(0.86, 0.86, 0.82), clamp(edgeNS + edgeEW + dashNS + dashEW, 0.0, 1.0) * 0.85);
          // canal: concrete banks, water
          float canalBed = 1.0 - smoothstep(-1.8, -0.35, y);
          float bank = (1.0 - smoothstep(-0.3, -0.05, y)) * (1.0 - canalBed);
          baseAlbedo = mix(baseAlbedo, vec3(0.4, 0.39, 0.36) * (0.9 + 0.1 * fineDetail), bank * 0.8);
          float ripple = 0.9 + 0.1 * sin(p.y * 1.7 + tValue(p * 0.6) * 5.0);
          baseAlbedo = mix(baseAlbedo, vec3(0.05, 0.09, 0.1) * ripple, canalBed * 0.92);
          // outside the basin rim: rice paddies on a 16 × 12 m grid with ridges
          float outside = max(smoothstep(78.0, 84.0, abs(p.x)), smoothstep(72.0, 78.0, abs(p.y)));
          vec2 cellId = floor(p / vec2(16.0, 12.0));
          vec2 cf = fract(p / vec2(16.0, 12.0));
          vec2 ridgeD = min(cf, 1.0 - cf) * vec2(16.0, 12.0);
          float ridge = 1.0 - smoothstep(0.35, 0.6, min(ridgeD.x, ridgeD.y));
          float kind = tValue(cellId * 1.37 + 0.5);
          vec3 stubble = mix(vec3(0.42, 0.34, 0.18), vec3(0.32, 0.26, 0.15), 0.5 + 0.5 * sin(p.x * 3.2)) * (0.9 + 0.1 * fineDetail);
          vec3 flooded = vec3(0.08, 0.12, 0.13) * (0.9 + 0.12 * tValue(p * 0.9));
          vec3 young = colPrimary * vec3(0.62, 0.92, 0.45) * (0.8 + 0.25 * step(0.5, fract(p.x / 0.6)));
          vec3 paddy = kind < 0.4 ? stubble : (kind < 0.7 ? flooded : young);
          float paddyM = outside * (1.0 - smoothstep(122.0, 128.0, length(p)));
          baseAlbedo = mix(baseAlbedo, mix(paddy, colPrimary * vec3(0.9, 1.05, 0.8), ridge), paddyM * 0.9);
          // gravel farm roads continuing the streets out of town
          float farmNS = (1.0 - smoothstep(2.0, 2.8, abs(p.x))) * smoothstep(70.0, 74.0, abs(p.y)) * (1.0 - smoothstep(118.0, 124.0, abs(p.y)));
          float farmEW = (1.0 - smoothstep(2.0, 2.8, abs(p.y))) * smoothstep(80.0, 84.0, abs(p.x)) * (1.0 - smoothstep(118.0, 124.0, abs(p.x)));
          baseAlbedo = mix(baseAlbedo, gravel, max(farmNS, farmEW) * 0.85);
          // shrine precinct (gravel) and the stone approach from the torii to the hall
          float precinct = step(abs(p.x), 12.0) * smoothstep(84.0, 86.0, p.y) * (1.0 - smoothstep(110.0, 112.0, p.y));
          baseAlbedo = mix(baseAlbedo, gravel, precinct * 0.85);
          vec2 sf = abs(fract(p / vec2(1.0, 0.7)) - 0.5);
          float flagJ = smoothstep(0.44, 0.49, max(sf.x, sf.y));
          float approach = step(abs(p.x), 1.4) * step(85.0, p.y) * step(p.y, 97.0);
          baseAlbedo = mix(baseAlbedo, vec3(0.44, 0.43, 0.4) * (1.0 - 0.3 * flagJ), approach);
          // bare soil at the greenhouses; gravel at the farmyard and the rice warehouse apron
          float ghArea = step(80.0, p.x) * step(p.x, 108.0) * step(-95.0, p.y) * step(p.y, -51.0);
          baseAlbedo = mix(baseAlbedo, colSecondary * vec3(0.62, 0.5, 0.38) * (0.85 + 0.2 * fineDetail), ghArea * 0.85);
          float fy = step(76.0, p.x) * step(p.x, 104.0) * step(40.0, p.y) * step(p.y, 84.0);
          float wh = step(-110.0, p.x) * step(p.x, -86.0) * step(-12.0, p.y) * step(p.y, 12.0);
          baseAlbedo = mix(baseAlbedo, gravel, max(fy, wh) * 0.8);
          baseAlbedo = mix(baseAlbedo, colRock * 0.90, rockMask * 0.75 * (1.0 - paddyM));
        } else if (uBiomeMode > 8.5) {
          // CITADEL: wind-rippled sand; packed earth round the citadels and bastions; sandstone flags on the
          // sunken plaza floor; dirt tracks with tyre ruts; gravel yards (camp, depot), oil-stained motor
          // pool, broken old paving in the ruins, helipad. Layout mirrors citadelLayout.ts.
          vec2 p = vTerrainWorldPos.xz;
          float y = vTerrainWorldPos.y;
          baseAlbedo = mix(colPrimary * 0.96, colSecondary * 0.92, patchMix * 0.5);
          float ripple = sin(dot(p, vec2(0.62, 0.28)) * 1.9 + tFbm(p / 9.0) * 6.0);
          baseAlbedo *= 0.96 + 0.05 * ripple;
          baseAlbedo = mix(baseAlbedo, baseAlbedo * vec3(0.86, 0.80, 0.74), smoothstep(0.55, 0.8, fbmMacro) * 0.5);
          float edgeN = tFbm(p / 3.0) * 1.6;
          vec3 packed = colSecondary * vec3(0.86, 0.80, 0.72) * (0.92 + 0.12 * fineDetail);
          // packed earth pads (citadels, bastions)
          float padC = (1.0 - smoothstep(25.0 + edgeN, 28.0 + edgeN, abs(p.x))) * smoothstep(41.0 - edgeN, 44.0 - edgeN, abs(p.y)) * (1.0 - smoothstep(82.0 + edgeN, 85.0 + edgeN, abs(p.y)));
          float padB = smoothstep(53.0 - edgeN, 56.0 - edgeN, abs(p.x)) * (1.0 - smoothstep(92.0 + edgeN, 95.0 + edgeN, abs(p.x))) * (1.0 - smoothstep(25.0 + edgeN, 28.0 + edgeN, abs(p.y)));
          baseAlbedo = mix(baseAlbedo, packed, max(padC, padB) * 0.75);
          // dirt tracks: behind each citadel (z = ±90) and outside the catwalks (x = ±52), with tyre ruts
          float wob = sin(p.x * 0.07) * 2.0 + sin(p.y * 0.05) * 1.5;
          float dEW = abs(abs(p.y) - 90.0 - wob * 0.6);
          float dNS = abs(abs(p.x) - 52.0 - wob * 0.5);
          float tEW = (1.0 - smoothstep(2.6, 3.6 + edgeN * 0.4, dEW)) * (1.0 - smoothstep(110.0, 118.0, abs(p.x)));
          float tNS = (1.0 - smoothstep(2.6, 3.6 + edgeN * 0.4, dNS)) * (1.0 - smoothstep(104.0, 112.0, abs(p.y)));
          float track = max(tEW, tNS);
          float rutEW = 1.0 - smoothstep(0.18, 0.42, abs(dEW - 1.1));
          float rutNS = 1.0 - smoothstep(0.18, 0.42, abs(dNS - 1.1));
          baseAlbedo = mix(baseAlbedo, packed * 1.04, track * 0.8);
          baseAlbedo = mix(baseAlbedo, packed * 0.72, max(rutEW * tEW, rutNS * tNS) * 0.7);
          // gravel yards: camp (NE) and depot (SW); motor pool (SE) darker with oil stains
          float camp = smoothstep(48.0, 51.0, p.x) * (1.0 - smoothstep(112.0, 115.0, p.x)) * smoothstep(-112.0, -109.0, p.y) * (1.0 - smoothstep(-58.0, -55.0, p.y));
          float depot = (1.0 - smoothstep(-55.0, -52.0, p.x)) * smoothstep(-115.0, -112.0, p.x) * smoothstep(53.0, 56.0, p.y) * (1.0 - smoothstep(108.0, 111.0, p.y));
          float motor = smoothstep(51.0, 54.0, p.x) * (1.0 - smoothstep(108.0, 111.0, p.x)) * smoothstep(35.0, 38.0, p.y) * (1.0 - smoothstep(105.0, 108.0, p.y));
          float grit = 0.85 + 0.3 * tValue(p * 3.1);
          vec3 gravel = colSecondary * vec3(0.78, 0.74, 0.68) * grit;
          baseAlbedo = mix(baseAlbedo, gravel, max(camp, depot) * 0.7);
          baseAlbedo = mix(baseAlbedo, gravel * 0.82, motor * 0.75);
          float oil = smoothstep(0.64, 0.8, tFbm(p / 4.0 + 7.3)) * motor;
          baseAlbedo = mix(baseAlbedo, vec3(0.16, 0.15, 0.14), oil * 0.6);
          // ruins (NW): broken old flagstones showing through the sand
          float ruins = (1.0 - smoothstep(-52.0, -48.0, p.x)) * (1.0 - smoothstep(-38.0, -34.0, p.y));
          vec2 fl = abs(fract(p / 1.8) - 0.5);
          float flagJ = smoothstep(0.45, 0.49, max(fl.x, fl.y));
          float showing = smoothstep(0.5, 0.62, tFbm(p / 5.0 + 1.7)) * ruins;
          baseAlbedo = mix(baseAlbedo, colPrimary * vec3(0.95, 0.88, 0.78) * (1.0 - 0.25 * flagJ), showing * 0.8);
          // sunken plaza floor: 2 m sandstone flags with joints
          float floorM = 1.0 - smoothstep(-3.05, -2.6, y);
          vec2 sf = abs(fract(p / 2.0) - 0.5);
          float sJ = smoothstep(0.47, 0.495, max(sf.x, sf.y));
          vec3 flags = colPrimary * vec3(1.0, 0.92, 0.8) * (0.86 + 0.1 * patchMix + 0.06 * tValue(floor(p / 2.0) * 1.37)) * (1.0 - 0.22 * sJ);
          baseAlbedo = mix(baseAlbedo, flags, floorM);
          // helipad (extraction, camp): concrete disc, yellow ring and H
          vec2 q = p - vec2(74.0, -48.0);
          float rq = length(q);
          float disc = 1.0 - smoothstep(7.0, 7.3, rq);
          baseAlbedo = mix(baseAlbedo, vec3(0.3, 0.29, 0.28) * (0.9 + 0.15 * fineDetail), disc);
          float ring = (1.0 - smoothstep(0.0, 0.08, abs(rq - 6.3) - 0.22));
          float hBars = step(abs(abs(q.x) - 2.0), 0.4) * step(abs(q.y), 2.8);
          float hCross = step(abs(q.x), 2.0) * step(abs(q.y), 0.4);
          baseAlbedo = mix(baseAlbedo, vec3(0.85, 0.55, 0.04), clamp(ring + hBars + hCross, 0.0, 1.0) * disc);
          baseAlbedo = mix(baseAlbedo, colRock * 0.98, rockMask * (1.0 - floorM));
        } else if (uBiomeMode > 7.5) {
          // SUBWAY: paved plaza (1.5 m flags), asphalt roads north and south (|z| 22–34) with lane marks,
          // dark ballast in the station dig. Layout mirrors subwayLayout.ts.
          vec2 p = vTerrainWorldPos.xz;
          vec2 flag = abs(fract(p / 1.5) - 0.5);
          float flagJoint = smoothstep(0.47, 0.495, max(flag.x, flag.y));
          baseAlbedo = colPrimary * (0.86 + 0.08 * patchMix) * (1.0 - 0.14 * flagJoint);
          float road = (1.0 - smoothstep(33.8, 34.1, abs(p.y))) * smoothstep(21.9, 22.2, abs(p.y));
          baseAlbedo = mix(baseAlbedo, colSecondary * 0.6, road);
          float lane = (1.0 - smoothstep(0.06, 0.12, abs(abs(p.y) - 28.0))) * step(0.5, fract(p.x / 6.0));
          baseAlbedo = mix(baseAlbedo, vec3(0.86, 0.86, 0.82), lane * road * 0.9);
          float dig = 1.0 - smoothstep(-12.0, -1.0, vTerrainWorldPos.y);
          baseAlbedo = mix(baseAlbedo, vec3(0.22, 0.21, 0.19) * (0.85 + 0.3 * fineDetail), dig);
        } else if (uBiomeMode > 6.5) {
          // PLANT: weathered concrete slabs (expansion joints), asphalt roads, darker gravel inside the
          // tank bund, oil stains, wet stained drainage channel. Road layout mirrors plantLayout.ts.
          vec2 p = vTerrainWorldPos.xz;
          baseAlbedo = colPrimary * (0.80 + 0.10 * patchMix);
          vec2 joint = abs(fract(p / 6.0) - 0.5);
          float jointLine = smoothstep(0.488, 0.497, max(joint.x, joint.y));
          baseAlbedo *= 1.0 - 0.18 * jointLine;
          float rEW1 = (1.0 - smoothstep(2.8, 3.1, abs(p.y - 19.0)));
          float rEW2 = (1.0 - smoothstep(2.3, 2.6, abs(p.y + 39.5))) * (1.0 - smoothstep(58.0, 59.0, p.x));
          float rNS = (1.0 - smoothstep(2.8, 3.1, abs(p.x + 5.0))) * smoothstep(-42.0, -41.0, p.y);
          float rYard = smoothstep(19.0, 20.0, p.x) * smoothstep(25.0, 26.0, p.y);
          float road = clamp(max(max(rEW1, rEW2), max(rNS, rYard)), 0.0, 1.0);
          baseAlbedo = mix(baseAlbedo, colSecondary * 0.62, road);
          // centre line dashes on the through roads
          float dashEW = (1.0 - smoothstep(0.06, 0.12, abs(p.y - 19.0))) * step(0.5, fract(p.x / 6.0));
          float dashNS = (1.0 - smoothstep(0.06, 0.12, abs(p.x + 5.0))) * step(0.5, fract(p.y / 6.0)) * smoothstep(-42.0, -41.0, p.y);
          baseAlbedo = mix(baseAlbedo, vec3(0.78, 0.66, 0.30), clamp(dashEW + dashNS, 0.0, 1.0) * 0.85 * (1.0 - rYard));
          float bund = step(-44.0, p.x) * step(p.x, 44.0) * step(-84.0, p.y) * step(p.y, -42.0);
          baseAlbedo = mix(baseAlbedo, colPrimary * vec3(0.62, 0.60, 0.56) * (0.9 + 0.2 * fineDetail), bund * 0.85);
          float stain = smoothstep(0.62, 0.82, tFbm(p / 7.0 + 3.1));
          baseAlbedo = mix(baseAlbedo, baseAlbedo * vec3(0.55, 0.53, 0.5), stain * 0.55);
          float channel = 1.0 - smoothstep(-1.4, -0.15, vTerrainWorldPos.y);
          baseAlbedo = mix(baseAlbedo, vec3(0.20, 0.21, 0.19), channel * 0.75);
        } else {
          // TOWN: Peaceful countryside meadow + paved country main cross-streets + canal bed
          baseAlbedo = mix(colPrimary * vec3(0.95, 1.05, 0.88), colPrimary * vec3(1.08, 0.96, 0.72), patchMix * 0.34);
          baseAlbedo = mix(baseAlbedo, baseAlbedo * vec3(1.14, 1.04, 0.72), dryMask * 0.45);
          float roadNS = (1.0 - smoothstep(5.4, 6.6, abs(vTerrainWorldPos.x))) * (1.0 - smoothstep(66.0, 74.0, abs(vTerrainWorldPos.z)));
          float roadEW = (1.0 - smoothstep(5.2, 6.4, abs(vTerrainWorldPos.z))) * (1.0 - smoothstep(74.0, 82.0, abs(vTerrainWorldPos.x)));
          float roadMask = clamp(max(roadNS, roadEW), 0.0, 1.0);
          baseAlbedo = mix(baseAlbedo, colSecondary * 0.78, roadMask * 0.92);
          float canalBed = 1.0 - smoothstep(-1.8, -0.35, vTerrainWorldPos.y);
          baseAlbedo = mix(baseAlbedo, vec3(0.15, 0.22, 0.24), canalBed * 0.70);
          baseAlbedo = mix(baseAlbedo, colRock * 0.90, rockMask * 0.75);
        }

        // Subtle distance saturation softening (never darkens abruptly; fog blends horizon)
        float distFromOrigin = length(vTerrainWorldPos.xz);
        float distT = smoothstep(uFadeStart, uFadeEnd, distFromOrigin);
        float lum = dot(baseAlbedo, vec3(0.299, 0.587, 0.114));
        baseAlbedo = mix(baseAlbedo * macroVar * fineDetail, vec3(lum * 0.94), distT * 0.25);

        diffuseColor.rgb *= baseAlbedo;
        `
      );
  };

  return mat;
}

// =============================================================================
// PER-MAP ATMOSPHERE & NATURAL DAYLIGHT / CLOUD SKY DOME
// =============================================================================

export interface MapAtmosphere {
  skyTop: number;
  skyHorizon: number;
  sunColor: number;
  sunDirection: THREE.Vector3;
  cloudColor: number;
  cloudDensity: number;
  fogColor: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  keyPosition: THREE.Vector3;
  rimColor: number;
  rimIntensity: number;
  exposure: number;
}

export function getMapAtmosphere(mapId: MapId): MapAtmosphere {
  switch (mapId) {
    case 'village':
    case 'citadel':
      return {
        skyTop: 0x3f6fa1,
        skyHorizon: 0xd4be9c,
        sunColor: 0xfff0cc,
        sunDirection: new THREE.Vector3(0.52, 0.62, 0.58).normalize(),
        cloudColor: 0xf0e4cf,
        cloudDensity: 0.28,
        fogColor: 0xc8b392,
        fogDensity: 0.0044,
        hemiSky: 0xdbeafe,
        hemiGround: 0x7c684c,
        hemiIntensity: 0.78,
        keyColor: 0xffe8bd,
        keyIntensity: 2.1,
        keyPosition: new THREE.Vector3(78, 118, 72),
        rimColor: 0x9ec5e8,
        rimIntensity: 0.42,
        exposure: 1.05,
      };
    case 'harbor':
      return {
        skyTop: 0x3b5369,
        skyHorizon: 0x8ea0ae,
        sunColor: 0xedf4fa,
        sunDirection: new THREE.Vector3(0.45, 0.55, 0.70).normalize(),
        cloudColor: 0xc8d2da,
        cloudDensity: 0.58,
        fogColor: 0x8a9ba8,
        fogDensity: 0.0052,
        hemiSky: 0xc7d6e4,
        hemiGround: 0x3e4852,
        hemiIntensity: 0.85,
        keyColor: 0xe6eff7,
        keyIntensity: 1.65,
        keyPosition: new THREE.Vector3(68, 104, 82),
        rimColor: 0x84a5c2,
        rimIntensity: 0.40,
        exposure: 1.02,
      };
    case 'plant':
      return {
        skyTop: 0x56677a,
        skyHorizon: 0xc2b9a8,
        sunColor: 0xffe2b8,
        sunDirection: new THREE.Vector3(-0.5, 0.55, 0.62).normalize(),
        cloudColor: 0xd8d2c8,
        cloudDensity: 0.5,
        fogColor: 0xaaa497,
        fogDensity: 0.0032,
        hemiSky: 0xd0d8e0,
        hemiGround: 0x5a5852,
        hemiIntensity: 0.84,
        keyColor: 0xffdcb0,
        keyIntensity: 1.85,
        keyPosition: new THREE.Vector3(-90, 120, 86),
        rimColor: 0x8fa8c0,
        rimIntensity: 0.4,
        exposure: 1.02,
      };
    case 'subway':
    case 'metropolis':
      return {
        skyTop: 0x4b6a88,
        skyHorizon: 0xbcb09e,
        sunColor: 0xffe4be,
        sunDirection: new THREE.Vector3(0.58, 0.52, 0.62).normalize(),
        cloudColor: 0xe0d6c8,
        cloudDensity: 0.36,
        fogColor: 0xb4a796,
        fogDensity: 0.00145,
        hemiSky: 0xd4e2ef,
        hemiGround: 0x5c5852,
        hemiIntensity: 0.82,
        keyColor: 0xffdfb4,
        keyIntensity: 1.95,
        keyPosition: new THREE.Vector3(96, 128, 86),
        rimColor: 0x89aac9,
        rimIntensity: 0.42,
        exposure: 1.02,
      };
    case 'tower':
      return {
        skyTop: 0x4576a8,
        skyHorizon: 0xb4cde2,
        sunColor: 0xfff6e5,
        sunDirection: new THREE.Vector3(0.42, 0.72, 0.55).normalize(),
        cloudColor: 0xf2f6fa,
        cloudDensity: 0.34,
        fogColor: 0x9cb5c9,
        fogDensity: 0.0028,
        hemiSky: 0xeaf2fa,
        hemiGround: 0x7c8288,
        hemiIntensity: 1.28, // bright interior readability across all 10 floors
        keyColor: 0xfff4e0,
        keyIntensity: 1.65,
        keyPosition: new THREE.Vector3(64, 130, 74),
        rimColor: 0xbfd8f0,
        rimIntensity: 0.55,
        exposure: 1.06,
      };
    case 'complex':
      return {
        skyTop: 0x3f70a2,
        skyHorizon: 0xb6d0e4,
        sunColor: 0xfff5e2,
        sunDirection: new THREE.Vector3(0.46, 0.68, 0.56).normalize(),
        cloudColor: 0xf1f6fa,
        cloudDensity: 0.38,
        fogColor: 0xa2b9cc,
        fogDensity: 0.0026,
        hemiSky: 0xeaf2fa,
        hemiGround: 0x767c84,
        hemiIntensity: 1.24,
        keyColor: 0xfff3de,
        keyIntensity: 1.78,
        keyPosition: new THREE.Vector3(72, 124, 78),
        rimColor: 0xbfd8f0,
        rimIntensity: 0.52,
        exposure: 1.05,
      };
    case 'jungle':
      return {
        skyTop: 0x24525a,
        skyHorizon: 0x7e9d84,
        sunColor: 0xffe4b5,
        sunDirection: new THREE.Vector3(0.46, 0.64, 0.61).normalize(),
        cloudColor: 0xd6e4d8,
        cloudDensity: 0.72,
        fogColor: 0x5c7c63,
        fogDensity: 0.0112,
        hemiSky: 0xbad9c4,
        hemiGround: 0x1e2c16,
        hemiIntensity: 0.84,
        keyColor: 0xffe5c2,
        keyIntensity: 1.62,
        keyPosition: new THREE.Vector3(94, 134, 82),
        rimColor: 0x6ea687,
        rimIntensity: 0.36,
        exposure: 0.96,
      };
    case 'town':
      return {
        skyTop: 0x4174a6,
        skyHorizon: 0xc2d6e4,
        sunColor: 0xfff4dc,
        sunDirection: new THREE.Vector3(0.54, 0.62, 0.57).normalize(),
        cloudColor: 0xf4f7fa,
        cloudDensity: 0.40,
        fogColor: 0xb6cad8,
        fogDensity: 0.0036,
        hemiSky: 0xe2effa,
        hemiGround: 0x5c6848,
        hemiIntensity: 1.05,
        keyColor: 0xfff1d2,
        keyIntensity: 1.92,
        keyPosition: new THREE.Vector3(82, 122, 74),
        rimColor: 0xa4c8e6,
        rimIntensity: 0.46,
        exposure: 1.04,
      };
    case 'valley':
    default:
      return {
        skyTop: 0x3b6894,
        skyHorizon: 0x9eb5c7,
        sunColor: 0xfff2d6,
        sunDirection: new THREE.Vector3(0.55, 0.60, 0.58).normalize(),
        cloudColor: 0xe6edf2,
        cloudDensity: 0.46,
        fogColor: 0x9ab0c2,
        fogDensity: 0.0044,
        hemiSky: 0xcfe4f7,
        hemiGround: 0x4b563c,
        hemiIntensity: 0.82,
        keyColor: 0xfff0d4,
        keyIntensity: 1.9,
        keyPosition: new THREE.Vector3(78, 115, 68),
        rimColor: 0x8ab4d9,
        rimIntensity: 0.40,
        exposure: 1.03,
      };
  }
}

export function createTacticalSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(3600, 32, 20);
  const atmo = getMapAtmosphere('valley');
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(atmo.skyTop) },
      uHorizonColor: { value: new THREE.Color(atmo.skyHorizon) },
      uSunColor: { value: new THREE.Color(atmo.sunColor) },
      uSunDir: { value: atmo.sunDirection.clone() },
      uCloudColor: { value: new THREE.Color(atmo.cloudColor) },
      uCloudDensity: { value: atmo.cloudDensity },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform vec3 uCloudColor;
      uniform float uCloudDensity;
      varying vec3 vDir;

      float hash2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash2(i);
        float b = hash2(i + vec2(1.0, 0.0));
        float c = hash2(i + vec2(0.0, 1.0));
        float d = hash2(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.58));

        // Layered early-2000s skydome clouds
        if (dir.y > 0.02) {
          vec2 uv = dir.xz / (dir.y + 0.22) * 1.45;
          float n = vnoise(uv) * 0.55 + vnoise(uv * 2.3 + 4.1) * 0.30 + vnoise(uv * 5.1 - 1.7) * 0.15;
          float cloudMask = smoothstep(0.46, 0.80, n) * uCloudDensity * smoothstep(0.02, 0.22, dir.y);
          col = mix(col, uCloudColor, cloudMask);
        }

        // Sun disc & atmospheric glow
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 12.0) * 0.28;
        col += uSunColor * smoothstep(0.996, 0.9992, sunAmt) * 0.85;

        // Horizon haze match
        float horizBand = 1.0 - smoothstep(0.0, 0.10, abs(dir.y));
        col = mix(col, uHorizonColor, horizBand * 0.55);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  return new THREE.Mesh(geo, mat);
}

export function updateTacticalSkyDome(skyDome: THREE.Mesh, atmo: MapAtmosphere): void {
  const mat = skyDome.material as THREE.ShaderMaterial;
  if (!mat || !mat.uniforms) return;
  mat.uniforms.uTopColor.value.setHex(atmo.skyTop);
  mat.uniforms.uHorizonColor.value.setHex(atmo.skyHorizon);
  mat.uniforms.uSunColor.value.setHex(atmo.sunColor);
  mat.uniforms.uSunDir.value.copy(atmo.sunDirection);
  mat.uniforms.uCloudColor.value.setHex(atmo.cloudColor);
  mat.uniforms.uCloudDensity.value = atmo.cloudDensity;
}
