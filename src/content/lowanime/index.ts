/**
 * The low-poly anime look: a doll of about 350 triangles with everything else
 * painted on. Large eyes, hair in clumps, clothes with hard cel shadows, no
 * light, a thin dark outline. It wears what the PSX look wears, on the same
 * texture layout and the same bones.
 */
import * as THREE from 'three';
import type { ThreePack } from '../../renderers/three/types';
import { paintedPack } from '../psx/pack';
import { drawDollFace } from './face';
import { DOLL_HAIR } from './hair';
import { dollModel } from './model';
import { outline } from './outline';
import { paintBody, paintHair, paintScalp } from './paint';
import { wornMesh } from './worn';

export { dollModel } from './model';
export { DOLL_HAIR } from './hair';
export { WORN_BUDGET, slimReady } from './worn';

export const lowAnimePack: ThreePack = paintedPack({
  id: 'lowAnime',
  model: dollModel,
  hair: DOLL_HAIR,
  headScale: 1.4,
  headDrop: 0.07,
  material: (map) => Object.assign(new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.5 }), { userData: { unlit: true } }),
  paintBody,
  paintHair,
  paintScalp,
  drawFace: drawDollFace,
  worn: wornMesh,
  cheeks: 1.16,
  over: (meshes) => meshes.map(outline),
});
