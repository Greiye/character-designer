/** Head, face and hair of an anime character, hung on the stylized body's skeleton. */
import * as THREE from 'three';
import type { CharacterData } from '../../core';
import type { LiveState } from '../../renderers/three/types';
import { HUMANOID_BONES } from '../humanoid/rig';
import { raceOf } from '../placeholder/races';
import type { FaceFrame } from '../skin/chart';
import type { SkinLayer } from '../skin/layer';
import type { BodyInfo } from '../stylized/human';
import type { HairPinch } from '../stylized/materials';
import { atlasKey, baseKey, drawFaceAtlas, drawFaceBase, faceCells } from './face';
import { hairGeometry } from './hair';
import { EYE_X, EYE_Y, MOUTH_Y, headGeometry, paintArea, type HeadFrame } from './head';
import { animeShading, faceMaterial, hairMaterial, strandTexture, type FaceUniforms, type Tone } from './shading';

const HEAD = HUMANOID_BONES.indexOf('head');
const NECK = HUMANOID_BONES.indexOf('neck');
const CHEST = HUMANOID_BONES.indexOf('chest');

/** The head is a little larger than the body's own, on the same neck. */
const CHIN_BELOW_EYES = 0.125;
const NECK_FORWARD = 0.01;
export function headFrame(info: BodyInfo): HeadFrame {
  const z = info.eye[2] - 0.072;
  return { chin: info.eye[1] - CHIN_BELOW_EYES, z, neck: { z: (info.joints.neck![2] + NECK_FORWARD - z) * 100, r: info.sex === 'm' ? 5.1 : 4.4 } };
}

/** Where the face-paint square is on the head. */
export const facePlace = ({ chin }: HeadFrame): FaceFrame => ({ unit: [EYE_X / 2160, (EYE_Y - MOUTH_Y) / 5900], at: [chin + EYE_Y / 100, 104] });

/** Measures of a body wearing the anime head, for hats, glasses and earrings. */
export function animeBody(info: BodyInfo): BodyInfo {
  const { chin, z } = headFrame(info);
  const side = info.eye[1] - 0.02;
  return {
    ...info,
    eye: [0, chin + EYE_Y / 100, z + 0.085],
    top: chin + 0.272,
    headMin: [-0.093, side, z - 0.107],
    headMax: [0.093, side, z + 0.095],
  };
}

/** Whether a point of the body's own skin stays: the body and neck, not the head. */
export function belowHead(info: BodyInfo, y: number, z: number): boolean {
  const { chin } = headFrame(info);
  return y < chin - 0.012 || (z < info.joints.neck![2] + 0.062 && y < chin + 0.01);
}

const ease = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Slimmer proportions, on the cage in its bind pose: neck (into the head's own), and on the male builds limbs and waist. */
export function slimBody(info: BodyInfo, p: Float32Array): void {
  const { chin } = headFrame(info);
  const { neck, leftUpperArm: arm, leftHand: hand, leftUpperLeg: leg, chest, hips } = info.joints as Record<string, [number, number, number]>;
  const male = info.sex === 'm';
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!];
    const side = Math.abs(x);
    const toward = (axis: number, v: number, k: number) => axis + (v - axis) * k;
    if (y > chin - 0.08 && y < chin + 0.06 && side < 0.13) {
      const k = 1 - (male ? 0.46 : 0.28) * ease(y, chin - 0.075, chin + 0.01);
      p[i] = x * k;
      p[i + 2] = toward(neck![2] + NECK_FORWARD * (1 - k) * 2, z, k);
    } else if (male && y > chest![1] + 0.05 && side > arm![0] - 0.06) {
      const k = 1 - 0.15 * ease(side, arm![0] - 0.06, arm![0] + 0.05) * (1 - ease(side, hand![0] - 0.1, hand![0] + 0.02));
      p[i + 1] = toward(arm![1], y, k);
      p[i + 2] = toward(arm![2], z, k);
    } else if (male && y < hips![1] + 0.1) {
      const k = 1 - 0.06 * ease(hips![1] - y, 0, 0.15) * ease(y, 0.08, 0.2);
      p[i] = Math.sign(x) * toward(leg![0], side, k);
      p[i + 2] = toward(leg![2], z, k);
    }
    if (male && side <= arm![0]) {
      const k = 1 - 0.03 * ease(y, hips![1] - 0.1, hips![1] + 0.1) * (1 - ease(y, chest![1] + 0.08, chest![1] + 0.26)) ;
      p[i] = p[i]! * k;
      p[i + 2] = toward(chest![2], p[i + 2]!, k);
    }
  }
}

export interface AnimeOptions {
  /** A ready-made face atlas in the layout of `FACE_ATLAS`, instead of the one drawn in the character's colors. */
  faceAtlas?: string;
}

type AddMesh = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material) => THREE.SkinnedMesh;

function sheet(canvas: HTMLCanvasElement | HTMLImageElement): THREE.Texture {
  const t = new THREE.Texture(canvas);
  // Mixed in sRGB by the shader, so soft edges come out as painted.
  t.colorSpace = THREE.NoColorSpace;
  t.premultiplyAlpha = true;
  t.anisotropy = 8;
  return t;
}

const loadImage = async (src: string): Promise<HTMLImageElement | null> => {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = src;
  return image.decode().then(() => image, () => null);
};

export class AnimeHead {
  private readonly frame: HeadFrame;
  private readonly base = document.createElement('canvas');
  private readonly atlas = document.createElement('canvas');
  private readonly paint = document.createElement('canvas');
  private readonly baseMap = new THREE.CanvasTexture(this.base);
  private readonly uniforms: FaceUniforms;
  private readonly strands = strandTexture();
  private readonly hairMaterial: THREE.MeshStandardMaterial;
  private readonly face: THREE.SkinnedMesh;
  private readonly keys: Record<string, string> = {};
  private readonly hair = new Map<string, THREE.SkinnedMesh>();
  private customAtlas: Promise<HTMLImageElement | null> | null = null;

  constructor(
    info: BodyInfo,
    private readonly add: AddMesh,
    sway: { value: THREE.Vector3 },
    pinch: HairPinch,
    private readonly options: AnimeOptions,
    /** Tattoos and the like, for the neck. */
    private readonly details: SkinLayer,
  ) {
    this.frame = headFrame(info);
    this.base.width = this.base.height = 1024;
    this.paint.width = this.paint.height = 1;
    this.baseMap.colorSpace = THREE.SRGBColorSpace;
    this.baseMap.anisotropy = 8;
    this.uniforms = {
      faceAtlas: { value: sheet(this.atlas) },
      facePaint: { value: sheet(this.paint) },
      faceCells: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, -99, 0, 1)) },
    };
    this.uniforms.facePaint.value!.needsUpdate = true;
    this.hairMaterial = hairMaterial(this.strands, sway, pinch);
    this.face = this.add('face', this.skin(new THREE.BufferGeometry()), details.patch(faceMaterial(this.baseMap, this.uniforms)));
    this.face.userData.skin = details;
    // Expressions are pictures, on the part that shows only the projected texture.
    this.face.userData.paintedFace = (geometry: THREE.BufferGeometry, vertex: number) => geometry.getAttribute('front').getX(vertex) > 0.7;
  }

  /** Everything rides on the head; long hair goes partly with the chest, and the neck with its own bone. */
  private skin(geometry: THREE.BufferGeometry, hanging = false): THREE.BufferGeometry {
    const position = geometry.getAttribute('position');
    const count = position?.count ?? 0;
    const index = new Uint8Array(count * 4);
    const weight = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {
      const y = (position!.getY(i) - this.frame.chin) * 100;
      const low = hanging ? 0.6 * ease(-y, 2, 14) : ease(-y, 0, 5);
      index[i * 4] = HEAD;
      index[i * 4 + 1] = hanging ? CHEST : NECK;
      weight[i * 4 + 1] = Math.round(255 * low);
      weight[i * 4] = 255 - weight[i * 4 + 1]!;
    }
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
    return geometry;
  }

  /** Whether this mesh is hair that can be pulled. */
  isHair(mesh: THREE.Object3D): boolean {
    return mesh === this.hair.get('hair');
  }

  private changed(what: string, key: string): boolean {
    if (this.keys[what] === key) return false;
    this.keys[what] = key;
    return true;
  }

  async update(character: CharacterData, state: LiveState, hat: boolean): Promise<void> {
    const { ears } = raceOf(character);
    if (this.changed('shape', JSON.stringify([character.shape ?? {}, ears === undefined ? 'round' : ears]))) {
      this.face.geometry.dispose();
      this.face.geometry = this.skin(headGeometry(this.frame, character.shape ?? {}, ears));
      this.details.prepare(this.face.geometry, HUMANOID_BONES, { measure: false });
    }
    for (const slot of ['hair', 'beard']) {
      const part = character.parts[slot] ?? '';
      if (!this.changed(slot, `${part}|${slot === 'hair' && hat}`)) continue;
      const old = this.hair.get(slot);
      old?.removeFromParent();
      old?.geometry.dispose();
      this.hair.delete(slot);
      const made = hairGeometry(part, slot === 'hair' && hat, this.frame);
      if (made) this.hair.set(slot, this.add(slot, this.skin(made, true), this.hairMaterial));
    }
    if (this.changed('base', baseKey(character))) {
      drawFaceBase(this.base.getContext('2d')!, character);
      this.baseMap.needsUpdate = true;
    }
    faceCells(character, state).forEach((cell, i) => this.uniforms.faceCells.value[i]!.set(...cell));
    if (this.changed('atlas', this.options.faceAtlas ?? atlasKey(character))) {
      if (this.options.faceAtlas) {
        const image = await (this.customAtlas ??= loadImage(this.options.faceAtlas));
        if (!image) throw new Error(`Couldn't load the face atlas ${this.options.faceAtlas}`);
        this.uniforms.faceAtlas.value!.image = image;
      } else drawFaceAtlas(this.atlas, character);
      this.uniforms.faceAtlas.value!.needsUpdate = true;
    }
    const paint = character.face?.paint ?? '';
    if (this.changed('paint', paint)) {
      const image = paint ? await loadImage(paint) : null;
      if (this.keys.paint !== paint) return;
      this.uniforms.facePaint.value!.dispose(); // its size changes
      this.paint.width = this.paint.height = image ? 1024 : 1;
      if (image) this.paint.getContext('2d')!.drawImage(image, ...paintArea(1024));
      this.uniforms.facePaint.value!.needsUpdate = true;
    }
  }
}

/** Gives a mesh of the body anime light. */
export function shadeAnime(material: THREE.Material, tone: Tone): void {
  if ((material as THREE.MeshStandardMaterial).isMeshStandardMaterial) animeShading(material, tone);
}

