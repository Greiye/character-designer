/**
 * The standard for ultra low poly characters: about 1,900 triangles, a little
 * over eight heads tall, hands with fingers. Everything else is painted in
 * hard pixels, light included; eyes, brows and mouth are finer than the rest.
 * No outline. It wears what the PSX look wears, on the same texture layout
 * and the same bones.
 */
import * as THREE from 'three';
import type { ThreePack } from '../../renderers/three/types';
import { paintedPack } from '../psx/pack';
import { FACE_PIXELS, drawDollFace } from './face';
import { onDoll } from './figures';
import { DOLL_HAIR } from './hair';
import { dollModel } from './model';
import { paintBody, paintHair, paintScalp } from './paint';
import { wornMesh } from './worn';

export { dollModel } from './model';
export { DOLL_HAIR } from './hair';
export { WORN_BUDGET, slimReady } from './worn';

export const lowAnimePack: ThreePack = paintedPack({
  id: 'lowAnime',
  model: dollModel,
  hair: DOLL_HAIR,
  headScale: 1,
  headDrop: 0.042,
  // About six heads tall, like the swimmer she is measured from.
  heads: { 'body.female-swimmer': 1.3 },
  onHead: onDoll,
  hard: true,
  faceSize: FACE_PIXELS,
  material: (map) => Object.assign(new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.5 }), { userData: { unlit: true } }),
  paintBody,
  paintHair,
  paintScalp,
  drawFace: drawDollFace,
  worn: wornMesh,
  cheeks: 1,
  // The eyes are higher up and larger.
  fits: {
    'acc.glasses': { by: [1, 1.3, 1], move: [0, -47.2, 0.3] },
    'glasses.shades': { by: [1, 1.3, 1], move: [0, -47.2, 0.3] },
    'glasses.goggles': { by: [0.87, 1, 1], move: [0, 0.7, 0] },
  },
});
