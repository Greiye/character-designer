/**
 * What is worn on top of a PSX character or grown on it, as solid shapes in a
 * mesh of their own: armor, hats, glasses, jewelry, tusks, cat ears and tails.
 * The shapes are the low-poly look's, so a character wears the same things in
 * both; the coarse grain and the lighting are this look's.
 */
import * as THREE from 'three';
import type { CharacterData } from '../../core';
import { HUMANOID_ARMOR, buildArmor } from '../humanoid/armor';
import { Body, type Surface } from '../lowpoly/body';
import { layers, neckwear } from '../lowpoly/clothes';
import { ACCESSORIES, accessory, skinTriangles, type Shaping } from '../lowpoly/figure';
import { GEAR_PARTS, gear } from '../lowpoly/gear';
import { raceGear } from '../lowpoly/race';
import { Sculpt, type Vec3 } from '../lowpoly/sculpt';
import { placeholderRegistry } from '../placeholder/registry';
import { FIGURES } from './figures';
import { ease, torsoAt, trunk, type TorsoTable } from './shapes';
import { dressTorso, outfitOf } from './wear';

const ARMOR_SLOTS = ['chest', 'shoulders', 'arms', 'belt', 'legs', 'back'] as const;
const HEAD_SLOTS = ['mask', 'hat', 'glasses', 'earrings'] as const;
const NECKWEAR = ['neck.pendant', 'neck.choker'];
/** Slots whose parts are in this mesh; `race` and `neck` are only partly. */
export const WORN_SLOTS = [...ARMOR_SLOTS, ...HEAD_SLOTS] as const;
export const PSX_WORN: readonly string[] = [...HUMANOID_ARMOR, ...Object.keys(ACCESSORIES), ...GEAR_PARTS, ...NECKWEAR];

const DEFAULTS: Record<string, string> = Object.fromEntries(placeholderRegistry.tintChannels.map((c) => [c.id, c.default]));

/** Centimeters armor stands further off than on the low-poly body: garments are rounder here. */
const ROOM = 0.9;

/** Half the width of the skull, against the low-poly one. */
const NARROW = 0.87;
/** Things that don't just get narrower with the head, by slot or part. The ears sit lower and closer. */
type Fits = Record<string, { by: Vec3; move: Vec3 }>;
const FIT: Fits = {
  earrings: { by: [0.77, 1, 1], move: [0, -1.8, -1.4] },
  'acc.headband': { by: [0.8, 1, 0.9], move: [0, 0, 0] },
};
/** Centimeters shoulder armor moves in and down. */
const PADS = [3, 3.2] as const;
const NECK_DROP = 3.6;

/** `cheeks`: how much wider masks are in a look with a fuller face. `fits`: what sits elsewhere on that look's head. */
export function wornSculpt(character: CharacterData, reshape: Shaping['reshape'], cheeks = 1, fits: Fits = {}): Sculpt {
  const { parts } = character;
  const s = new Sculpt();
  const body = new Body(reshape);
  const under = layers(parts);
  const lift = { torso: under.torso + ROOM, hips: under.hips + ROOM, legs: under.legs + ROOM, arms: under.arms + ROOM };
  for (const slot of ARMOR_SLOTS) {
    const id = parts[slot];
    if (!id || !HUMANOID_ARMOR.includes(id)) continue;
    const from = s.corners;
    buildArmor(id, { positions: skinTriangles(), reshape, lift }, s, character);
    // The shoulders are lower and narrower than the low-poly ones.
    if (slot === 'shoulders') for (let i = from; i < s.corners; i++) {
      s.position[i * 3]! -= Math.sign(s.position[i * 3]!) * PADS[0];
      s.position[i * 3 + 1]! -= PADS[1];
    }
  }
  // Shoulders slope down from a lower neck here, so what lies across them comes down too.
  for (let i = 0; i < s.corners; i++) {
    const [x, y] = [Math.abs(s.position[i * 3]!), s.position[i * 3 + 1]!];
    s.position[i * 3 + 1] = y - 4.2 * ease(y, 138, 151) * (1 - ease(x, 11, 19));
  }
  if (parts.neck && NECKWEAR.includes(parts.neck)) {
    const plate = HUMANOID_ARMOR.includes(parts.chest ?? '') && !character.piecesOff?.includes('chest.front');
    neckwear(s, onThis(body, parts), parts.neck, 0.2);
  }
  // The fiendkin's horns are painted ones, in the body's own mesh.
  raceGear(s, body, character, (piece) => !(parts.race === 'race.fiendkin' && piece.on === 'head'));
  for (const slot of HEAD_SLOTS) {
    const id = parts[slot];
    if (!id) continue;
    const [from, joints] = [s.corners, s.joints.length];
    gear(s, body, id);
    accessory(s, id, character);
    const { by, move } = fits[id] ?? FIT[slot === 'earrings' ? slot : id] ?? { by: [NARROW * (slot === 'mask' ? cheeks : 1), 1, 1], move: [0, 0, 0] };
    for (let i = from * 3; i < s.corners * 3; i++) s.position[i] = s.position[i]! * by[i % 3]! + move[i % 3]!;
    for (const joint of s.joints.slice(joints)) joint.at = joint.at.map((v, i) => v * by[i]! + move[i]!) as Vec3;
  }
  return s;
}

/** The same body with this look's own chest and neck, clothes included, for what hangs there. */
function onThis(body: Body, parts: CharacterData['parts']): Body {
  const outfit = outfitOf(parts);
  const figure = FIGURES[outfit.figure];
  const surface = (table: TorsoTable, lower: number, bust: boolean): Surface => (turn, y, grow = 0) => {
    const around = turn - Math.round(turn);
    const [x, h, z] = torsoAt(table, y - lower, Math.min(1, Math.abs(around) * 2), grow, bust);
    return { p: [x * Math.sign(around), h, z], w: trunk(h), uv: [around * 60, y] };
  };
  // The large head sits low, so the chin covers the upper half of the neck.
  return Object.assign(Object.create(body) as Body, { torso: surface(dressTorso(figure, outfit), 0, figure.bust), neck: surface(figure.neck, NECK_DROP, false) });
}

export const wornColors = (s: Sculpt, tints: CharacterData['tints']): string[] => s.swatches.map(({ tint, color }) => color ?? tints[tint!] ?? DEFAULTS[tint!] ?? '#888888');

let grain: THREE.DataTexture | null = null;
/** Worn metal and leather in coarse pixels: light and dark specks and a few scratches. It repeats. */
export function grainTexture(): THREE.DataTexture {
  if (grain) return grain;
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tone = Array.from({ length: size * size }, () => 214 + Math.round(random() * 30));
  for (let n = 0; n < 9; n++) {
    let [x, y] = [Math.floor(random() * size), Math.floor(random() * size)];
    const dark = random() < 0.6;
    for (let k = 3 + random() * 6; k > 0; k--) {
      tone[y * size + x] = dark ? 168 : 255;
      x = (x + 1) % size;
      if (random() < 0.4) y = (y + 1) % size;
    }
  }
  tone.forEach((v, i) => data.set([v, v, v, 255], i * 4));
  grain = new THREE.DataTexture(data, size, size);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.magFilter = THREE.NearestFilter;
  grain.minFilter = THREE.LinearMipmapLinearFilter;
  grain.generateMipmaps = true;
  grain.colorSpace = THREE.SRGBColorSpace;
  grain.needsUpdate = true;
  return grain;
}

/** Points the mesh's texture at the grain: the trim coordinates the shapes already have. */
export function wornGeometry(s: Sculpt, bones: readonly string[]): THREE.BufferGeometry {
  const g = s.geometry(bones);
  g.setAttribute('uv', g.getAttribute('uv1'));
  g.deleteAttribute('uv1');
  g.deleteAttribute('look');
  return g;
}
