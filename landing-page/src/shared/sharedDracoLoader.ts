import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

let sharedDraco: DRACOLoader | null = null;
let sharedGltf: GLTFLoader | null = null;
const glbTemplateCache = new Map<string, Promise<THREE.Group>>();

function getSharedGltfLoader(): GLTFLoader {
  if (!sharedDraco) {
    sharedDraco = new DRACOLoader();
    sharedDraco.setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
    // Cap to 1 shared WASM decoder worker so multi-tab/multi-mount arenas never hit WebAssembly OOM
    sharedDraco.setWorkerLimit(1);
  }
  if (!sharedGltf) {
    sharedGltf = new GLTFLoader();
    sharedGltf.setDRACOLoader(sharedDraco);
  }
  return sharedGltf;
}

/**
 * Downloads & Draco-decodes each robot GLB at most once per tab, returning a fresh
 * scene clone per mount with zero extra WebAssembly instantiations.
 */
export function loadCachedGlbScene(url: string): Promise<THREE.Group> {
  let pending = glbTemplateCache.get(url);
  if (!pending) {
    const loader = getSharedGltfLoader();
    pending = new Promise<THREE.Group>((resolve, reject) => {
      loader.load(
        url,
        (gltf) => resolve(gltf.scene),
        undefined,
        (err) => {
          glbTemplateCache.delete(url);
          reject(err);
        },
      );
    });
    glbTemplateCache.set(url, pending);
  }
  return pending.then((template) => template.clone(true));
}
