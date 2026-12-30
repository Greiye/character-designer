/**
 * The low-poly 3D pack: simple, softly shaded characters in the spirit of
 * Quaternius' modular people, keyed by the same part ids as the 2D pack.
 *
 * Every part a character wears is drawn into one skinned mesh with one
 * material (`../lowpoly`), so a character is a single draw call. The bones,
 * clips and props are the Humanoid rig's (`../humanoid`).
 */
import * as THREE from 'three';
import type { ThreeBinding, ThreePack } from '../../renderers/three/types';
import { HUMANOID_ANIMATIONS, HUMANOID_CLIP_SHOULDERS, humanoidAnimations } from '../humanoid/animations';
import { HUMANOID_ARMOR } from '../humanoid/armor';
import { humanoidRig } from '../humanoid/physique';
import { HUMANOID_PROPS } from '../humanoid/props';
import { ACCESSORIES, BODIES, FIT_HEAD, Figure } from '../lowpoly/figure';
import { CLOTHES, NECK_PARTS } from '../lowpoly/clothes';
import { GEAR_PARTS } from '../lowpoly/gear';
import { BEARD_PARTS, HAIR_PARTS } from '../lowpoly/hair';
import { bodyKey, physiqueOf } from './bodies';
import { ANCHORS } from './design';
import { OPTION_SHOTS } from './icons';
import { HERITAGE, RACES, raceStature } from './races';

const FACE_PARTS = [
  'eyes.round', 'eyes.sharp', 'eyes.sleepy', 'eyes.wide', 'eyes.narrow',
  'brows.soft', 'brows.straight', 'brows.stern', 'brows.worried',
  'mouth.smile', 'mouth.neutral', 'mouth.open', 'mouth.smirk',
];

/** Attach points on the head, for games to hang their own things on. */
const onHead = (p: THREE.Vector3Tuple): THREE.Vector3Tuple => new THREE.Vector3(...p).sub(FIT_HEAD.from).multiply(FIT_HEAD.scale).add(FIT_HEAD.to).toArray();

const parts: Record<string, ThreeBinding> = {};
for (const id of BODIES) {
  parts[id] = {
    kind: 'procedural',
    variantKey: bodyKey,
    build: (ctx) => {
      const figure = new Figure(id, ctx.faceMaterial(), ctx.character.shape);
      figure.update(ctx.character);
      return figure.mesh;
    },
  };
}
for (const id of [...FACE_PARTS, ...HAIR_PARTS, ...BEARD_PARTS, ...CLOTHES, ...HUMANOID_ARMOR, ...Object.keys(ACCESSORIES), ...GEAR_PARTS, ...NECK_PARTS, ...Object.keys(RACES), ...Object.keys(HERITAGE)]) parts[id] = { kind: 'merged' };

const anchors: Record<string, { position: THREE.Vector3Tuple; bone: string }> = {
  ...Object.fromEntries((['head', 'crown', 'eyes', 'earL', 'earR'] as const).map((k) => [k, { position: onHead(ANCHORS[k]), bone: 'head' }])),
  neck: { position: [0, 1.52, 0.01], bone: 'neck' },
};

export const placeholderPackThree: ThreePack = {
  registry: 'placeholder',
  renderer: 'three',
  // Soft light from the upper left of the picture, as on a character sheet.
  setup: (scene) => {
    scene.add(new THREE.HemisphereLight(0xfbfaf8, 0xbdb4b2, 1.75));
    const key = new THREE.DirectionalLight(0xfdf6f2, 2);
    key.position.set(-1.9, 1.9, 3.1);
    scene.add(key);
  },
  camera: { position: [0, 1.15, 4.6], target: [0, 1.0, 0], fov: 30, minDistance: 0.6, head: { position: [0.18, 1.68, 1.25], target: [0, 1.65, 0] } },
  anchors,
  icons: OPTION_SHOTS,
  // Bones from the rig; the renderer plays `idle` and these clips by name.
  animations: humanoidAnimations(),
  animationInfo: HUMANOID_ANIMATIONS,
  props: HUMANOID_PROPS,
  clipShoulders: HUMANOID_CLIP_SHOULDERS,
  idleAnimation: 'idle',
  tPoseAnimation: 'tPose',
  // The face is geometry; the texture only carries what people paint on it.
  face: {
    size: 512,
    draw: (ctx, _character, { paint }) => {
      if (paint) ctx.drawImage(paint, 0, 0, ctx.canvas.width, ctx.canvas.height);
    },
    slots: [],
    tintChannels: [],
  },
  // Head and shoulders, for hair locks and dangling accessories (meters).
  springColliders: [
    { position: FIT_HEAD.to.toArray(), radius: 0.09, bone: 'head' },
    { position: [0, 1.36, -0.005], radius: 0.13, bone: 'chest' },
    { position: [0.13, 1.42, -0.01], radius: 0.075, bone: 'chest' },
    { position: [-0.13, 1.42, -0.01], radius: 0.075, bone: 'chest' },
  ],
  stature: raceStature,
  rig: (character) => humanoidRig(physiqueOf(character), anchors),
  viewOptions: ['textureStyle', 'bodyPhysics', 'bodySoftness'],
  parts,
  update: (root, character, state) => (Figure.of(root)?.update(character, state) ? 'springs' : undefined),
  grab: (root, hit) => Figure.of(root)?.grab(hit) ?? null,
  simulate: (root, dt, frame) => Figure.of(root)?.simulate(dt, frame) ?? false,
  setOptions: (root, options) => {
    const figure = Figure.of(root);
    figure?.setStyle(options.textureStyle);
    figure?.setSoftness(options.bodyPhysics ? options.bodySoftness : 0);
  },
};

export { layerClips } from '../humanoid/actions';
export { addAnimation } from '../humanoid/animations';
export { mixamoClip, readMixamo, type MixamoClip } from '../humanoid/mixamo';
