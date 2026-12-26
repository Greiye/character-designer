/**
 * What the realistic look puts on for each clothes and armor part: which
 * garments of the asset, and how they make room for each other.
 */
import type { CharacterData } from '../../core';

/** A place on the average body in the bind pose, which stands in for the same place on every other. */
export interface BodySpot {
  y: number;
  /** Forward. */
  z: number;
  /** 0 at the shoulder to 1 at the wrist on the arms, -1 elsewhere. */
  along: number;
}

export const ramp = (x: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** 1 within `half` of `at`, fading to 0 over `soft`. */
const band = (x: number, at: number, half: number, soft: number) => 1 - ramp(Math.abs(x - at), half, half + soft);

/** Skin the garments below always cover, as bits of the asset's `skin.keep`. */
const COVERS = { tee: 0, jacket: 1, robe: 2, armor: 3 } as const;

interface Garments {
  parts: readonly string[];
  covers?: keyof typeof COVERS;
}

const PLATE_SUIT = ['under', 'chest', 'gorget', 'paul0', 'paul1', 'paul2', 'bracer', 'belt', 'tasset', 'greave'];

const WEAR: Record<string, Garments> = {
  'top.tee': { parts: ['tee', 'teeRib'], covers: 'tee' },
  'top.jacket': { parts: ['teeS', 'jacket', 'jacketTrim', 'jacketCuff', 'jacketHem'], covers: 'jacket' },
  'top.robe': { parts: ['robeTop', 'robeTrim', 'robeCuff', 'belt'], covers: 'robe' },
  'top.padded': { parts: PLATE_SUIT, covers: 'armor' },
  'top.field': { parts: ['field', 'fieldCollar', 'fieldTrim', 'fieldCuff', 'fieldPocket', 'fieldFlap'], covers: 'jacket' },
  'bottom.pants': { parts: ['pants'] },
  'bottom.cargo': { parts: ['cargo', 'cargoPocket', 'cargoFlap', 'cargoKnee', 'cargoStrap'] },
  'bottom.robe': { parts: ['robeSkirt', 'pants'] },
  'shoes.basic': { parts: ['shoes', 'sole'] },
  'shoes.boots': { parts: ['boots', 'bootSole', 'bootToe', 'lace0', 'lace1', 'lace2', 'lace3', 'lace4', 'lace5', 'bootStrap'] },
  'gloves.fingerless': { parts: ['gloveHalf', 'gloveCuff'] },
  'gloves.full': { parts: ['gloveFull', 'gloveCuff'] },
  'chest.soldier': { parts: ['vest', 'breast', 'backplate'] },
  'shoulders.soldier': { parts: ['caps'] },
  'arms.soldier': { parts: ['elbow', 'guard', 'screen', 'armStrap0', 'armStrap1', 'armStrap2'] },
  'belt.soldier': { parts: ['webBelt', 'pouch', 'pouchFlap', 'buckle'] },
  'legs.soldier': { parts: ['knee', 'kneeStrap0', 'kneeStrap1'] },
  'back.pack': { parts: ['pack', 'packPocket', 'packLid', 'packStrap', 'packHarness'] },
};
/** Every clothes and armor part this look has. */
export const WORN_PARTS: readonly string[] = Object.keys(WEAR);

/** Slots the figure dresses itself in, bottom layer first. */
export const WORN_SLOTS = ['top', 'bottom', 'shoes', 'gloves', 'chest', 'shoulders', 'arms', 'belt', 'legs', 'back'] as const;

/** Pieces of the old plate suit that a piece of armor of its own takes the place of. */
const REPLACES: Partial<Record<(typeof WORN_SLOTS)[number], readonly string[]>> = {
  chest: ['chest', 'gorget', 'belt', 'tasset'],
  shoulders: ['paul0', 'paul1', 'paul2'],
  arms: ['bracer'],
  belt: ['belt', 'tasset'],
  legs: ['greave'],
};

export interface Outfit {
  garments: string[];
  /** Mask for the asset's `skin.keep`. */
  skin: number;
  /** Which triangles of a garment show, where another one always covers the rest. */
  seen: Record<string, (s: BodySpot) => boolean>;
  /** 0 to 1: how flat clothes lie under the armor here. */
  press(s: BodySpot): number;
  /** Metres a garment sits closer to the skin than it was cut for (negative: further out). */
  inset: Record<string, (s: BodySpot) => number>;
  /** Furthest a garment stands off the skin, in metres, for wide sleeves strapped down. */
  cap: Record<string, (s: BodySpot) => number>;
  /** Metres a stiff piece moves back. */
  back: Record<string, number>;
}

const HIPS = 0.923;
const WAIST = HIPS + 0.07;
const KNEE = 0.51;

/** What a character wears, bottom layer first. */
export function dress(parts: CharacterData['parts']): Outfit {
  const worn = (slot: (typeof WORN_SLOTS)[number]) => WEAR[parts[slot] ?? ''];
  const hidden = new Set<string>();
  for (const slot of WORN_SLOTS) if (worn(slot)) for (const name of REPLACES[slot] ?? []) hidden.add(name);
  const skirt = parts.bottom === 'bottom.robe';
  if (skirt) for (const name of [...WEAR['legs.soldier']!.parts, 'greave']) hidden.add(name); // no room under it
  if (parts.bottom === 'bottom.cargo') hidden.add('bootStrap'); // the trouser legs hang over it
  if (parts.top === 'top.robe' && worn('arms')) hidden.add('robeCuff');
  const layers = WORN_SLOTS.flatMap((slot) => worn(slot)?.parts ?? []);
  if (skirt) layers.push('belt'); // holds the skirt up, whatever is tucked into it
  const garments = [...new Set(layers)].filter((name) => !hidden.has(name));
  const has = (name: string) => garments.includes(name);
  const [boots, chest, belt, arms, shoulders, legs, pack] = [has('boots'), has('vest'), has('webBelt'), has('guard'), has('caps'), has('knee'), has('pack')];

  const seen: Outfit['seen'] = {};
  if (skirt) seen.pants = ({ y }) => y < KNEE;
  if (has('jacket')) seen.teeS = ({ y, z }) => z > 0.035 || y < WAIST;
  if (boots && has('cargo')) seen.cargo = ({ y }) => y > 0.19; // bloused over the boots, the ends inside them
  if (boots && has('pants')) for (const name of ['boots', 'bootStrap', ...WEAR['shoes.boots']!.parts.filter((n) => n.startsWith('lace'))]) seen[name] = ({ y }) => y < 0.11;

  if (skirt) for (const name of [...WEAR['top.tee']!.parts, ...WEAR['top.jacket']!.parts, ...WEAR['top.field']!.parts, 'under']) {
    const own = seen[name];
    seen[name] = (s) => (s.along >= 0 || s.y > HIPS + 0.045) && (own?.(s) ?? true); // tucked in
  }

  const cap: Outfit['cap'] = {};
  if (arms && parts.top === 'top.robe') cap.robeTop = ({ along }) => (along > 0 ? 0.03 - 0.014 * ramp(along, 0.2, 0.5) : Infinity);
  if (boots) cap.cargo = ({ y }) => (y < 0.25 ? 0.004 + 0.02 * ramp(y, 0.222, 0.25) : Infinity);

  // Armor is cut for the soldier's uniform; over thinner clothes it sits closer.
  const inset: Outfit['inset'] = {};
  const bare = parts.top === 'top.tee' || parts.top === 'top.padded';
  if (bare) for (const name of WEAR['arms.soldier']!.parts) inset[name] = () => 0.012;
  // Trousers stay under the hem of what hangs over them.
  if (!skirt && ['top.tee', 'top.jacket', 'top.field'].includes(parts.top ?? '')) inset.cargo = inset.pants = ({ y }) => 0.005 * ramp(y, 0.83, 0.86);
  if (!skirt) inset.under = ({ y, along }) => (along < 0 ? 0.006 * ramp(y, 0.99, 0.95) : 0); // tucked into the trousers
  // Shoulder straps run over the vest, then over the plate.
  if (chest) inset.packHarness = ({ y, z }) => (z > 0.03 ? -0.01 - 0.01 * ramp(y, 1.45, 1.4) : -0.01);

  return {
    garments,
    skin: 1 << COVERS[worn('top')?.covers ?? 'tee'],
    seen,
    inset,
    cap,
    back: chest && pack ? Object.fromEntries(['pack', 'packPocket', 'packLid', 'packStrap'].map((n) => [n, 0.024])) : {},
    press({ y, z, along }) {
      let k = 0;
      if (along >= 0) {
        if (arms) k = Math.max(k, ramp(along, 0.28, 0.4));
        if (shoulders) k = Math.max(k, 1 - ramp(along, 0.3, 0.45));
      } else {
        if (chest || (pack && z > -0.02)) k = Math.max(k, ramp(y, 0.98, 1.03));
        if (belt || skirt) k = Math.max(k, band(y, HIPS + 0.055, 0.035, 0.03));
        if (boots) k = Math.max(k, 1 - ramp(y, 0.222, 0.25));
        if (legs) k = Math.max(k, band(y, KNEE + 0.012, 0.09, 0.05));
      }
      return k;
    },
  };
}
