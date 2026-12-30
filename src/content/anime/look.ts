/** Head, face and hair of an anime character, hung on the stylized body's skeleton. */
import * as THREE from 'three';
import type { CharacterData } from '../../core';
import type { LiveState } from '../../renderers/three/types';
import { HUMANOID_BONES } from '../humanoid/rig';
import { isFemale, physiqueOf, type Physique } from '../placeholder/bodies';
import { raceOf } from '../placeholder/races';
import type { FaceFrame } from '../skin/chart';
import type { SkinLayer } from '../skin/layer';
import type { BodyInfo } from '../stylized/human';
import type { HairPinch } from '../stylized/materials';
import { atlasKey, baseKey, drawFaceAtlas, drawFaceBase, faceCells, type FaceCell } from './face';
import { hairGeometry, inkGeometry } from './hair';
import { EYE_X, EYE_Y, MOUTH_Y, TOP, headGeometry, paintArea, type HeadFrame } from './head';
import { animeShading, faceMaterial, hairMaterial, inkMaterial, innerShadow, strandTexture, type FaceUniforms, type Tone } from './shading';

const HEAD = HUMANOID_BONES.indexOf('head');
const NECK = HUMANOID_BONES.indexOf('neck');
const CHEST = HUMANOID_BONES.indexOf('chest');

/** Drawn size of the head, which makes grown figures 6.9 heads tall, hair included. */
const HEAD_SIZE = 1.17;
const CHIN_BELOW_EYES = 0.118;
const NECK_FORWARD = 0.01;
export function headFrame(info: BodyInfo): HeadFrame {
  const z = info.eye[2] - 0.072;
  return {
    chin: info.eye[1] - CHIN_BELOW_EYES,
    z,
    neck: { z: ((info.joints.neck![2] + NECK_FORWARD - z) * 100) / HEAD_SIZE, r: (info.sex === 'm' ? 4.7 : 4) / HEAD_SIZE },
    size: HEAD_SIZE,
    soft: info.sex === 'f',
  };
}

/** A spot of the head, in its centimeters, on the body. */
const onBody = ({ chin, z, size = 1 }: HeadFrame, x: number, y: number, depth: number): [number, number, number] => [(x * size) / 100, chin + (y * size) / 100, z + (depth * size) / 100];

/** What the anime look does to a build: long legs, narrow shoulders and hips, slim limbs. `least` keeps builds that are slim already from getting thin. */
const FIGURE = {
  male: { chest: [0.87, 0.92], waist: [0.94, 0.94], hips: [0.93, 0.94], neck: 1, arm: 0.88, leg: 0.92, armLength: 0.99, legLength: 1.1 },
  female: { chest: [0.95, 0.94], waist: [0.96, 0.96], hips: [0.85, 0.9], neck: 0.97, arm: 0.86, leg: 0.86, armLength: 0.98, legLength: 1.1 },
} as const;
const LEAST = { width: 0.78, limb: 0.74, reach: 1.16 };

/** The proportions of a character in the anime look. The sliders still work on top. */
export function animePhysique(character: CharacterData): Physique {
  const now = physiqueOf(character);
  const own = physiqueOf({ parts: character.parts });
  const by = FIGURE[isFemale(character.parts) ? 'female' : 'male'];
  /** The slider's share, on the build's own number after the look has changed it. */
  const slim = (v: number, build: number, k: number, least: number) => (v / build) * Math.max(build * k, Math.min(build, least));
  const wide = (part: 'chest' | 'waist' | 'hips'): [number, number] => [0, 1].map((i) => slim(now[part][i]!, own[part][i]!, by[part][i]!, LEAST.width)) as [number, number];
  return {
    chest: wide('chest'), waist: wide('waist'), hips: wide('hips'),
    neck: now.neck * by.neck,
    arm: slim(now.arm, own.arm, by.arm, LEAST.limb),
    leg: slim(now.leg, own.leg, by.leg, LEAST.limb),
    armLength: now.armLength * by.armLength,
    legLength: (now.legLength / own.legLength) * Math.max(own.legLength, Math.min(LEAST.reach, own.legLength * by.legLength)),
  };
}

/** Where the face-paint square is on the head. */
export const facePlace = (frame: HeadFrame): FaceFrame => {
  const k = frame.size ?? 1;
  return { unit: [(EYE_X * k) / 2160, ((EYE_Y - MOUTH_Y) * k) / 5900], at: [onBody(frame, 0, EYE_Y, 0)[1], 104] };
};

/** Measures of a body wearing the anime head, for hats, glasses and earrings. */
export function animeBody(info: BodyInfo): BodyInfo {
  const frame = headFrame(info);
  const side = info.eye[1] - 0.02;
  return {
    ...info,
    eye: onBody(frame, 0, EYE_Y, 8.8),
    top: onBody(frame, 0, TOP + 0.6, 0)[1],
    headMin: [-onBody(frame, 8.4, 0, 0)[0], side, onBody(frame, 0, 0, -10.3)[2]],
    headMax: [onBody(frame, 8.4, 0, 0)[0], side, onBody(frame, 0, 0, 10)[2]],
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
  relaxHands(info, p);
}

/**
 * Hands at rest instead of flat boards: fingers curl toward the palm, more
 * toward the little finger, and the thumb lies closer. The cage has no finger
 * bones, so this bends its points.
 */
function relaxHands(info: BodyInfo, p: Float32Array): void {
  const male = info.sex === 'm';
  const wrist = new THREE.Vector3(...(info.joints.leftHand as [number, number, number]));
  const along = new THREE.Vector3(...(info.joints.leftHandTip as [number, number, number])).sub(wrist);
  // In units in which the hand has its average size, cm.
  const unit = along.length() / (male ? 11.3 : 8.7);
  along.normalize();
  const palm = new THREE.Vector3(0, -0.94, -0.33);
  palm.addScaledVector(along, -palm.dot(along)).normalize();
  const thumbward = new THREE.Vector3().crossVectors(palm, along);
  const [knuckles, root] = male ? [11, [5.4, 4]] as const : [8, [3, 3.8]] as const;
  const d = new THREE.Vector3();
  for (let i = 0; i < p.length; i += 3) {
    const side = Math.sign(p[i]!);
    if (p[i]! * side < wrist.x) continue;
    d.set(p[i]! * side, p[i + 1]!, p[i + 2]!).sub(wrist).divideScalar(unit);
    let [a, s, h] = [d.dot(along), d.dot(thumbward), d.dot(palm)];
    const thumb = ease(s, root[1] + 0.1, root[1] + 1.6) * ease(a, root[0] - 3, root[0] + 0.5);
    if (thumb > 0) {
      const [sin, cos] = [Math.sin(-0.36 * thumb), Math.cos(0.36 * thumb)];
      [a, s] = [root[0] + (a - root[0]) * cos - (s - root[1]) * sin, root[1] + (a - root[0]) * sin + (s - root[1]) * cos];
      h += 0.7 * thumb;
    } else if (a > knuckles) {
      // An even bend from the knuckles on, along an arc.
      const curve = 0.088 - 0.007 * Math.max(-5, Math.min(3, s));
      const u = a - knuckles;
      const turn = curve * u;
      const r = 1 / curve - h * (1 - 0.1 * ease(u, 0, 4));
      a = knuckles + Math.sin(turn) * r;
      h = 1 / curve - Math.cos(turn) * r;
    } else continue;
    d.copy(wrist).addScaledVector(along, a * unit).addScaledVector(thumbward, s * unit).addScaledVector(palm, h * unit);
    p[i] = d.x * side;
    p[i + 1] = d.y;
    p[i + 2] = d.z;
  }
}

export interface AnimeOptions {
  /** A ready-made face atlas in the layout of `FACE_ATLAS`, instead of the one drawn in the character's colors. */
  faceAtlas?: string;
}

/** Seconds in which eyes, mouth and brows change over. */
const FADE = [0.05, 0.05, 0.08, 0.16, 0.16];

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
  /** The drawn line around the head and around every lock. */
  private readonly faceInk: THREE.SkinnedMesh;
  private readonly hairInk: THREE.Material;
  private readonly keys: Record<string, string> = {};
  private readonly hair = new Map<string, THREE.SkinnedMesh>();
  private readonly lag = { value: new THREE.Vector3() };
  private customAtlas: Promise<HTMLImageElement | null> | null = null;

  constructor(
    info: BodyInfo,
    private readonly add: AddMesh,
    private readonly sway: { value: THREE.Vector3 },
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
      faceWas: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, -99, 0, 1)) },
      faceNow: { value: [1, 1, 1, 1, 1] },
      faceGaze: { value: new THREE.Vector2() },
    };
    this.uniforms.facePaint.value!.needsUpdate = true;
    this.hairMaterial = hairMaterial(this.strands, sway, pinch, this.lag);
    this.face = this.add('face', this.skin(new THREE.BufferGeometry()), details.patch(faceMaterial(this.baseMap, this.uniforms)));
    this.face.userData.skin = details;
    this.face.customDepthMaterial = innerShadow();
    // Expressions are pictures, on the part that shows only the projected texture.
    this.face.userData.paintedFace = (geometry: THREE.BufferGeometry, vertex: number) => geometry.getAttribute('front').getX(vertex) > 0.7;
    this.faceInk = this.ink('face.ink', new THREE.BufferGeometry(), inkMaterial('skin'));
    this.hairInk = inkMaterial('hair', sway, pinch, this.lag);
  }

  private ink(name: string, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.SkinnedMesh {
    const mesh = this.add(name, geometry, material);
    mesh.castShadow = mesh.receiveShadow = false;
    mesh.raycast = () => {}; // the mesh it surrounds is there to be hit
    mesh.userData.pick = false; // a line, not a part: exports leave it out
    return mesh;
  }

  /** Everything rides on the head; long hair goes partly with the chest, and the neck with its own bone. */
  private skin(geometry: THREE.BufferGeometry, hanging = false): THREE.BufferGeometry {
    const position = geometry.getAttribute('position');
    const count = position?.count ?? 0;
    const index = new Uint8Array(count * 4);
    const weight = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {
      const y = ((position!.getY(i) - this.frame.chin) * 100) / (this.frame.size ?? 1);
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

  /** Where the eyes look, in the head's space, or null for straight ahead. */
  readonly gaze: { at: THREE.Vector3 | null } = { at: null };
  private readonly glance = { at: new THREE.Vector2(), next: 1.5 };
  private lastStep = -1e9;

  /** Moves the eyes and fades the last change of the face. Returns whether anything moved. */
  step(dt: number): boolean {
    this.lastStep = performance.now();
    let moving = false;
    const now = this.uniforms.faceNow.value;
    now.forEach((t, i) => {
      if (t >= 1) return;
      now[i] = Math.min(1, t + dt / FADE[i]!);
      moving = true;
    });
    // Nobody stares: now and then the eyes jump a little.
    const { glance } = this;
    if ((glance.next -= dt) < 0) {
      const away = Math.random() < 0.3 ? 0.2 : 0.06;
      glance.at.set((Math.random() * 2 - 1) * away, (Math.random() * 2 - 1) * away * 0.3);
      glance.next = 0.8 + Math.random() * 2.4;
    }
    const to = glance.at.clone();
    const { at } = this.gaze;
    if (at) {
      const eye = this.frame.chin + (EYE_Y * (this.frame.size ?? 1)) / 100;
      const [x, y, z] = [at.x, at.y - eye, Math.max(0.15, at.z - this.frame.z)];
      to.multiplyScalar(0.4);
      to.x += Math.max(-1, Math.min(1, Math.atan2(x, z) / 0.7)) * 0.42;
      to.y += Math.max(-1, Math.min(1, Math.atan2(y, z) / 0.6)) * 0.16;
    }
    // The ends of the hair come after the rest.
    const trail = this.sway.value.distanceToSquared(this.lag.value);
    this.lag.value.lerp(this.sway.value, 1 - Math.exp(-dt * 7));
    const eyes = this.uniforms.faceGaze.value;
    const before = eyes.clone();
    eyes.lerp(to, 1 - Math.exp(-dt * 22));
    return before.distanceToSquared(eyes) > 1e-7 || trail > 1e-5 || moving;
  }

  /** Sets which cells make the face. While frames are being drawn, changed features fade over. */
  private setCells(cells: readonly FaceCell[]): void {
    const { faceCells: now, faceWas: was, faceNow: t } = this.uniforms;
    const live = performance.now() - this.lastStep < 250;
    cells.forEach((cell, i) => {
      const old = now.value[i]!;
      if (old.z !== cell[2] || old.w !== cell[3]) {
        // Mid-fade, what shows most is where the next one starts.
        if (t.value[i]! >= 0.5) was.value[i]!.copy(old);
        t.value[i] = live ? 0 : 1;
      }
      old.set(...cell);
    });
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
      this.faceInk.geometry.dispose();
      this.faceInk.geometry = inkGeometry(this.face.geometry);
      this.details.prepare(this.face.geometry, HUMANOID_BONES, { measure: false });
    }
    for (const slot of ['hair', 'beard']) {
      const part = character.parts[slot] ?? '';
      if (!this.changed(slot, `${part}|${slot === 'hair' && hat}`)) continue;
      for (const name of [slot, `${slot}.ink`]) {
        const old = this.hair.get(name);
        old?.removeFromParent();
        old?.geometry.dispose();
        this.hair.delete(name);
      }
      const made = hairGeometry(part, slot === 'hair' && hat, this.frame);
      if (made) {
        this.hair.set(slot, this.add(slot, this.skin(made, true), this.hairMaterial));
        this.hair.set(`${slot}.ink`, this.ink(`${slot}.ink`, inkGeometry(made), this.hairInk));
      }
    }
    if (this.changed('base', baseKey(character))) {
      drawFaceBase(this.base.getContext('2d')!, character);
      this.baseMap.needsUpdate = true;
    }
    this.setCells(faceCells(character, state));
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

