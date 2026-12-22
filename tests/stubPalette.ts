// Headless palette for tests: plain materials instead of canvas/WebGL textures.
import * as THREE from 'three';
export function makeStubPalette(): any {
  const cache = new Map<string | symbol, unknown>();
  return new Proxy({}, {
    get(_t, k) {
      if (k === 'textures') return new Proxy({}, { get: () => new THREE.Texture() });
      if (!cache.has(k)) cache.set(k, String(k).startsWith('line') ? new THREE.LineBasicMaterial() : new THREE.MeshStandardMaterial());
      return cache.get(k);
    },
  });
}
