/**
 * The PSX look: low-poly characters in the style of late-1990s games, on a
 * budget of 1,357 triangles, a 512 px texture for body and clothes and a
 * 256 px one for the hair, all painted in code. Two bodies share one texture
 * layout, so every garment and hairstyle fits both. They take the character's
 * colors, face parts, expression and face paint, and play every clip of the
 * Humanoid rig.
 */
import * as THREE from 'three';
import type { ThreePack } from '../../renderers/three/types';
import { drawFace } from '../placeholder/face';
import { PSX_HAIR } from './hair';
import { psxModel } from './model';
import { paintedPack } from './pack';
import { PSX_FACE_LAYOUT, PSX_MAN_LAYOUT, animeLayout, paintBody, paintHair, paintScalp } from './paint';
import { grainTexture, wornColors, wornGeometry } from './worn';

export { psxModel } from './model';
export { PSX_HAIR } from './hair';
export { PSX_CLOTHES } from './wear';

export const psxPack: ThreePack = paintedPack({
  id: 'psx',
  model: psxModel,
  hair: PSX_HAIR,
  // A slightly large head, as models of this size usually have. The Humanoid's neck is long for her.
  headScale: 1.08,
  headDrop: 0.06,
  material: (map) => new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.5 }),
  paintBody,
  paintHair,
  paintScalp,
  drawFace: (ctx, character, options, figure) => {
    const own = figure === 'man' ? PSX_MAN_LAYOUT : PSX_FACE_LAYOUT;
    const anime = character.parts.eyes === 'eyes.anime';
    drawFace(ctx, anime ? { ...character, parts: { ...character.parts, eyes: 'eyes.wide' } } : character, { ...options, layout: anime ? animeLayout(own) : own, features: ['eyes', 'brows', 'mouth'] });
  },
  worn: (sculpt, bones) => {
    const material = new THREE.MeshLambertMaterial({ map: grainTexture(), vertexColors: true, side: THREE.DoubleSide });
    const mesh = new THREE.SkinnedMesh(wornGeometry(sculpt, bones), material);
    material.addEventListener('dispose', () => mesh.geometry.dispose());
    let colored = '';
    return {
      mesh,
      paint: (character) => {
        const hexes = wornColors(sculpt, character.tints);
        if (colored !== (colored = hexes.join())) sculpt.colorCorners(mesh.geometry, hexes);
      },
    };
  },
});
