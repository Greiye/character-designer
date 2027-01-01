/**
 * What the stylized look puts on for each clothes and armor part: which
 * garments of the asset, and how they make room for each other.
 */
import type { CharacterData, PieceId } from '../../core';
import { isFemale } from '../placeholder/bodies';

/** A place on the average body in the bind pose, which stands in for the same place on every other. */
export interface BodySpot {
  /** Sideways, the character's left is positive. */
  x: number;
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

interface Garments {
  parts: readonly string[];
  /** Worn under them on the female bodies. */
  female?: readonly string[];
}

const PLATE_SUIT = ['under', 'chest', 'gorget', 'paul0', 'paul1', 'paul2', 'bracer', 'belt', 'tasset', 'greave'];

const WEAR: Record<string, Garments> = {
  'top.tee': { parts: ['tee', 'teeRib'] },
  'top.jacket': { parts: ['teeS', 'jacket', 'jacketTrim', 'jacketCuff', 'jacketHem'] },
  'top.robe': { parts: ['robeTop', 'robeTrim', 'robeCuff', 'belt', 'robeWaist', 'robeHem'] },
  'top.padded': { parts: ['padded', 'paddedCuff', 'paddedCollar', 'paddedPad', 'paddedSeam'] },
  'top.plates': { parts: PLATE_SUIT },
  'top.laced': { parts: ['lacedCoat', 'lacedLinen', 'lacedEdge', 'lacedCuff', 'corset', 'corsetTrim', 'corsetFront', 'corsetLace', 'lacedTails', 'lacedTailsTrim', 'pouch', 'pouchFlap'] },
  'top.field': { parts: ['field', 'fieldCollar', 'fieldTrim', 'fieldCuff', 'fieldPocket', 'fieldFlap'] },
  'top.vest': { parts: ['vestShirt', 'vestShirtCollar', 'vestShirtCuff', 'waistcoat', 'waistcoatSeam', 'waistcoatButton'] },
  'top.shirt': { parts: ['shirt', 'shirtTrim', 'shirtCollar'] },
  'top.sweater': { parts: ['sweater', 'sweaterNeck', 'sweaterRoll', 'sweaterThroat', 'sweaterCuff', 'sweaterHem', 'sweaterLoose', 'sweaterBand'] },
  'top.hoodie': { parts: ['hoodie', 'hoodieHem', 'hoodieCuff', 'hoodiePouch', 'hood', 'hoodCord'] },
  'top.tank': { parts: ['tank', 'tankMark'] },
  // The female bodies have something on under what is open in front.
  'top.openShirt': { parts: ['openShirt', 'openShirtTrim'], female: ['swimBandTrim'] },
  'top.tied': { parts: ['tied', 'tiedEdge', 'tiedKnot'], female: ['swimBandTrim'] },
  'top.bikini': { parts: ['bikini', 'bikiniCord', 'bikiniKnot'] },
  'top.swimsuit': { parts: ['suitTop', 'suitEdge'] },
  'top.camisole': { parts: ['camisole'] },
  'top.halter': { parts: ['halter'], female: ['swimBand'] },
  'top.suit': { parts: ['suitShirt', 'suitTie', 'suitJacket', 'suitButton'] },
  'top.tuxedo': { parts: ['tuxShirt', 'tuxBow', 'tuxJacket', 'tuxLapel', 'tuxButton'] },
  'top.coat': { parts: ['knit', 'knitBase', 'knitNeck', 'knitThroat', 'coat', 'coatCuff', 'coatLapel', 'coatCollar', 'coatTail', 'coatLining', 'coatFlap', 'coatBelt', 'coatButton0', 'coatButton1'] },
  'top.none': { parts: [], female: ['swimBand'] },
  'bottom.pants': { parts: ['pants'] },
  'bottom.patched': { parts: ['patched', 'patchedCuff', 'patchedPatch'] },
  'bottom.cargo': { parts: ['cargo', 'cargoPocket', 'cargoFlap', 'cargoKnee', 'cargoStrap'] },
  // Cut from the trousers above.
  'bottom.fitted': { parts: ['pants'] },
  'bottom.shorts': { parts: ['cargo'] },
  'bottom.robe': { parts: ['robeSkirt', 'pants'] },
  'bottom.skirt': { parts: ['briefs', 'skirt', 'skirtWaist'] },
  'bottom.trunks': { parts: ['trunks', 'trunksWaist', 'trunksStripe', 'trunksCord'] },
  'bottom.briefs': { parts: ['briefs'] },
  'bottom.denim': { parts: ['denim', 'denimCuff', 'denimWaist'] },
  'bottom.sarong': { parts: ['briefs', 'sarong', 'sarongHem', 'sarongKnot'] },
  'bottom.dress': { parts: ['suitPants'] },
  'bottom.fullSkirt': { parts: ['briefs', 'fullSkirt'] },
  'bottom.midi': { parts: ['briefs', 'midi', 'midiWaist'] },
  'bottom.pencil': { parts: ['pencil'] },
  'bottom.gown': { parts: ['gown'] },
  'shoes.barefoot': { parts: [] },
  'shoes.flipflops': { parts: ['sandalSole', 'flipStraps'] },
  'shoes.sandals': { parts: ['sandalSole', 'sandalStraps'] },
  'shoes.basic': { parts: ['shoes', 'sole'] },
  'shoes.penny': { parts: ['penny', 'pennyStrap', 'sole'] },
  'shoes.boots': { parts: ['boots', 'bootSole', 'bootToe', 'lace0', 'lace1', 'lace2', 'lace3', 'lace4', 'lace5', 'bootStrap'] },
  'shoes.leather': { parts: ['boots', 'bootSole', 'leatherShaft', 'leatherTop'] },
  'shoes.laced': { parts: ['boots', 'bootSole', 'lacedShaft', 'lacedShaftTop', 'lacedTongue', 'lacedStrap', 'shaftLace0', 'shaftLace1', 'shaftLace2', 'shaftLace3', 'shaftLace4'] },
  'gloves.fingerless': { parts: ['gloveHalf', 'gloveCuff'] },
  'gloves.full': { parts: ['gloveFull', 'gloveCuff'] },
  'gloves.long': { parts: ['gloveHalf', 'gloveCuff', 'gloveLong', 'gloveLongTop', 'gloveLongStrap'] },
  'chest.soldier': { parts: ['vest', 'breast', 'backplate'] },
  'chest.apron': { parts: ['apronBib', 'apronLap', 'apronPatch', 'apronPatchLow', 'apronStrap', 'apronCord', 'apronBow', 'apronTie'] },
  'chest.plates': { parts: ['plateSide', 'plateStrap', 'plateBack', 'plateFront', 'plateClasp', 'collarGuard'] },
  'shoulders.tiered': { parts: ['tier2', 'tier1', 'tier0'] },
  'arms.bracers': { parts: ['bracerCuff', 'bracerPlate'] },
  'legs.tassets': { parts: ['hip1', 'hip0'] },
  'shoulders.soldier': { parts: ['caps'] },
  'arms.soldier': { parts: ['elbow', 'guard', 'screen', 'armStrap0', 'armStrap1', 'armStrap2'] },
  'belt.soldier': { parts: ['webBelt', 'pouch', 'pouchFlap', 'buckle'] },
  'legs.soldier': { parts: ['knee', 'kneeStrap0', 'kneeStrap1'] },
  'back.pack': { parts: ['pack', 'packPocket', 'packLid', 'packStrap', 'packHarness'] },
  // The bag and the tools themselves are solid objects, see `gear.ts`.
  'back.salvager': { parts: ['packHarness'] },
  'belt.tools': { parts: ['webBelt', 'buckle'] },
};
/** Every clothes and armor part this look has. */
export const WORN_PARTS: readonly string[] = Object.keys(WEAR);

/** The slot whose part a garment belongs to, looking at what is worn first. */
export function garmentSlot(garment: string, parts: CharacterData['parts']): string | undefined {
  const has = (part: string | null | undefined) => !!part && [...(WEAR[part]?.parts ?? []), ...(WEAR[part]?.female ?? [])].includes(garment);
  return WORN_SLOTS.find((slot) => has(parts[slot])) ?? Object.keys(WEAR).find(has)?.split('.')[0];
}

/** Whether the clothes leave more of the body bare than its painted underwear allows for. */
export const showsSkin = (parts: CharacterData['parts']): boolean =>
  /^top\.(none|bikini|swimsuit|tank|openShirt|tied|camisole|halter|laced)$/.test(parts.top ?? '') || /^bottom\.(trunks|briefs|denim|sarong)$/.test(parts.bottom ?? '');

const SHORT_SLEEVES = /^(top\.(none|bikini|swimsuit|tank|openShirt|shirt|tee|tied|camisole|halter|laced))?$/;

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
  /** Which triangles of a garment show, where another one always covers the rest. */
  seen: Record<string, (s: BodySpot) => boolean>;
  /** Garments of `seen` that are left out only where another one hides the same skin. */
  lined: readonly string[];
  /** Which separate shapes of a garment are worn, by their middle, when some of its pieces are off. */
  kept: Record<string, (middle: BodySpot) => boolean>;
  /** 0 to 1: how flat clothes lie under the armor here. */
  press(s: BodySpot): number;
  /** Metres a garment sits closer to the skin than it was cut for (negative: further out). */
  inset: Record<string, (s: BodySpot) => number>;
  /** Furthest a garment stands off the skin, in metres, for wide sleeves strapped down. */
  cap: Record<string, (s: BodySpot) => number>;
  /** Metres a stiff piece moves back. */
  back: Record<string, number>;
  /** 0 to 1: how much soft weight on the chest and hips may move under what is worn. */
  give: { chest: number; hips: number };
}

const HIPS = 0.923;
const WAIST = HIPS + 0.07;
const KNEE = 0.51;

/** Garments with a piece on each side. */
const SIDED: Record<string, readonly string[]> = {
  shoulders: ['caps'],
  elbows: ['elbow', 'armStrap0'],
  forearms: ['guard', 'screen', 'armStrap1', 'armStrap2'],
  knees: WEAR['legs.soldier']!.parts,
  'belt.pouches': ['pouch', 'pouchFlap'],
  'plates.collar': ['collarGuard'],
  tiers: WEAR['shoulders.tiered']!.parts,
  bracers: WEAR['arms.bracers']!.parts,
  tassets: WEAR['legs.tassets']!.parts,
};
/** Height between the breastplate and the belly plates, which are one garment. */
const BELLY = 1.22;

/** What a character wears, bottom layer first, without the pieces in `off`. */
export function dress(parts: CharacterData['parts'], off: readonly PieceId[] = []): Outfit {
  const worn = (slot: (typeof WORN_SLOTS)[number]) => WEAR[parts[slot] ?? ''];
  const hidden = new Set<string>();
  const on = (piece: PieceId) => !off.includes(piece);
  const onSide = (pair: string, x: number) => on(`${pair}.${x > 0 ? 'left' : 'right'}`);
  const kept: Outfit['kept'] = {};
  for (const [pair, names] of Object.entries(SIDED)) {
    const sides = [1, -1].filter((x) => onSide(pair, x)).length;
    for (const name of names) {
      if (!sides) hidden.add(name);
      else if (sides === 1) kept[name] = ({ x }) => onSide(pair, x);
    }
  }
  if (!on('chest.back')) hidden.add('backplate');
  const [front, belly] = [on('chest.front'), on('chest.belly')];
  if (!front && !belly) hidden.add('breast');
  else if (!front || !belly) kept.breast = ({ y }) => (y > BELLY ? front : belly);
  if (!on('plates.front')) for (const name of ['plateFront', 'plateStrap', 'plateClasp']) hidden.add(name);
  if (!on('plates.back')) hidden.add('plateBack');
  if (!on('plates.front') && !on('plates.back')) hidden.add('plateSide');
  const [bracers, tiered, tassets] = [parts.arms === 'arms.bracers', parts.shoulders === 'shoulders.tiered', parts.legs === 'legs.tassets'];
  const elbowOn = (x: number) => !bracers && onSide('elbows', x);
  const forearmOn = (x: number) => onSide(bracers ? 'bracers' : 'forearms', x);
  const shoulderOn = (x: number) => onSide(tiered ? 'tiers' : 'shoulders', x);
  /** Whether a piece of the arms or legs is worn on this side. */
  const armed = (x: number) => elbowOn(x) || forearmOn(x);
  for (const slot of WORN_SLOTS) if (worn(slot) && parts[slot] !== 'chest.apron') for (const name of (slot === 'legs' && tassets ? ['tasset'] : REPLACES[slot]) ?? []) {
    // On a side without the new piece, the old one stays.
    const covers = slot === 'shoulders' ? shoulderOn : slot === 'arms' ? armed : slot === 'legs' ? (x: number) => onSide(tassets ? 'tassets' : 'knees', x) : () => true;
    if (covers(1) && covers(-1)) hidden.add(name);
    else kept[name] = ({ x }) => !covers(x);
  }
  const skirt = parts.bottom === 'bottom.robe';
  /** Short skirts, which other tops are tucked into. */
  const dressSkirt = ['bottom.fullSkirt', 'bottom.midi', 'bottom.pencil', 'bottom.gown'].includes(parts.bottom ?? '');
  const wrapped = parts.bottom === 'bottom.skirt' || parts.bottom === 'bottom.sarong' || dressSkirt;
  if (skirt || wrapped) for (const name of [...WEAR['legs.soldier']!.parts, ...WEAR['legs.tassets']!.parts, 'greave']) hidden.add(name); // no room under it
  // Hip guards lie where cargo pants have their pockets.
  if (tassets) for (const name of ['cargoPocket', 'cargoFlap', 'cargoStrap', 'cargoKnee']) {
    if (onSide('tassets', 1) && onSide('tassets', -1)) hidden.add(name);
    else kept[name] = ({ x }) => !onSide('tassets', x);
  }
  // The thigh pouch lies over one of them.
  if (parts.belt === 'belt.tools' && on('tools.thigh')) for (const name of ['cargoPocket', 'cargoFlap', 'cargoStrap']) {
    const own = kept[name];
    kept[name] = (at) => at.x < 0 && (own?.(at) ?? true);
  }
  if (parts.bottom === 'bottom.cargo') hidden.add('bootStrap'); // the trouser legs hang over it
  if (parts.top === 'top.robe' && worn('arms')) {
    if (forearmOn(1) && forearmOn(-1)) hidden.add('robeCuff');
    else kept.robeCuff = ({ x }) => !forearmOn(x);
  }
  const layers = WORN_SLOTS.flatMap((slot) => [...((isFemale(parts) && worn(slot)?.female) || []), ...(worn(slot)?.parts ?? [])]);
  if (parts.top === 'top.swimsuit' && layers.includes('briefs')) {
    // One piece of cloth, not two.
    layers.splice(layers.indexOf('suitTop'), 1, 'suit');
    layers.splice(layers.indexOf('briefs'), 1);
  }
  // Other skirts take the place of the coat's tails; its pouch is on the right hip only.
  if (skirt || wrapped) hidden.add('lacedTails').add('lacedTailsTrim');
  if (parts.top === 'top.laced' && !worn('belt')) for (const name of ['pouch', 'pouchFlap']) kept[name] = ({ x, z }) => x < 0 && z > 0.05;
  if ((skirt || wrapped) && layers.includes('robeHem')) layers.splice(layers.indexOf('robeHem'), 1);
  if (skirt && parts.top !== 'top.laced') layers.push('belt'); // holds the skirt up, whatever is tucked into it
  // A sweater falls over a high waist, and its own hem is for the others.
  const bloused = parts.top === 'top.sweater' && parts.bottom === 'bottom.midi';
  for (const name of bloused ? ['sweater', 'sweaterHem'] : ['sweaterLoose', 'sweaterBand']) hidden.add(name);
  if (skirt || (wrapped && !bloused)) hidden.add('sweaterHem');
  const garments = [...new Set(layers)].filter((name) => !hidden.has(name));
  const has = (name: string) => garments.includes(name);
  const [boots, chest, belt, shoulders, legs, pack] = [has('boots'), has('vest') || has('plateSide'), has('webBelt'), has('caps') || has('tier0'), has('knee'), has('packHarness')];
  const arms = !!worn('arms');
  const laced = has('lacedShaft');
  const tall = laced || has('leatherShaft');

  const seen: Outfit['seen'] = {};
  const inset: Outfit['inset'] = {};
  const lined: string[] = [];
  if (skirt) seen.pants = ({ y }) => y < KNEE;
  if (has('jacket')) seen.teeS = ({ y, z }) => z > 0.035 || y < WAIST;
  const [fitted, shorts] = [parts.bottom === 'bottom.fitted', parts.bottom === 'bottom.shorts'];
  if (shorts) seen.cargo = ({ y }) => y > KNEE + 0.03;
  else if (boots && has('cargo')) {
    seen.cargo = ({ y }) => y > 0.19; // bloused over the boots, the ends inside them
    lined.push('cargo'); // the boots cover the rest of the leg
  }
  if (boots && fitted) seen.pants = ({ y }) => y > (laced ? 0.405 : tall ? 0.35 : 0.212); // tucked into the boots
  else if (boots && has('pants')) for (const name of ['boots', 'bootStrap', ...WEAR['shoes.boots']!.parts.filter((n) => n.startsWith('lace'))]) seen[name] = ({ y }) => y < 0.11;

  // Only short trousers and skirts leave the shaft of a tall boot to be seen.
  if (tall && (has('cargo') && !shorts || has('suitPants') || (has('pants') && !fitted && !skirt))) for (const name of [...WEAR['shoes.leather']!.parts, ...WEAR['shoes.laced']!.parts]) if (name !== 'boots' && name !== 'bootSole') hidden.add(name);
  // Long gloves go under a long sleeve, and under armor.
  if (parts.gloves === 'gloves.long' && (worn('arms') || !SHORT_SLEEVES.test(parts.top ?? ''))) for (const name of ['gloveLong', 'gloveLongTop', 'gloveLongStrap']) hidden.add(name);

  // A level line on the bodies is higher at the sides here.
  const [low, rise] = isFemale(parts) ? [0.03, 0.42] : [0.01, 0.5];
  const waistline = ({ x }: BodySpot) => dressSkirt ? HIPS : HIPS - low + rise * Math.max(0, Math.abs(x) - 0.03);
  // A camisole hangs loose over a plain skirt.
  const loose = wrapped && !dressSkirt && parts.top === 'top.camisole';
  if (loose) for (const name of ['skirt', 'skirtWaist', 'sarong', 'sarongHem']) inset[name] = ({ y }) => 0.012 * ramp(y, 0.84, 0.9);
  if ((skirt || wrapped) && !loose) for (const name of ['shirt', 'shirtTrim', 'sweater', 'hoodie', 'hoodieHem', 'hoodiePouch', 'tank', 'openShirt', 'openShirtTrim', ...WEAR['top.tee']!.parts, ...WEAR['top.jacket']!.parts, ...WEAR['top.field']!.parts, ...WEAR['top.padded']!.parts, ...WEAR['top.vest']!.parts, 'under', 'camisole', 'halter']) {
    const own = seen[name];
    seen[name] = (s) => (s.along >= 0 || s.y > (skirt ? HIPS + 0.045 : waistline(s))) && (own?.(s) ?? true); // tucked in
    const cutTogether = dressSkirt && (name === 'camisole' || name === 'halter');
    if (cutTogether) lined.push(name);
    else if (wrapped) inset[name] = (s) => (s.along >= 0 ? 0 : (/^(waistcoat|padded)/.test(name) ? 0.034 : name === 'vestShirt' ? 0.036 : name === 'sweater' ? 0.02 : 0.012) * (dressSkirt ? ramp(s.y - waistline(s), 0.12, 0.08) : ramp(s.y - waistline(s), 0.1, 0.04)));
  }

  if (has('midi')) inset.briefs = () => 0.013;
  if (has('fullSkirt')) inset.briefs = () => 0.0025; // hangs close at the hips
  // Nothing shows under a buttoned jacket until just above its hem.
  const coat = parts.top === 'top.suit' ? HIPS - 0.02 : parts.top === 'top.tuxedo' ? HIPS + 0.12 : 0;
  if (coat && !skirt) for (const name of worn('bottom')?.parts ?? []) {
    const own = seen[name];
    seen[name] = (s) => s.y < coat && (own?.(s) ?? true);
    if (!own) lined.push(name);
    const flared = name === 'pencil' || name === 'gown' || name === 'skirt' || name === 'sarong' || name === 'fullSkirt' || name === 'midi';
    inset[name] = ({ y }) => (flared ? 0.02 : 0.011) * ramp(y, coat - 0.18, coat - 0.1);
  }

  // The jacket is cut close over the shoulders, where the female bodies are rounder.
  if (isFemale(parts)) inset.tuxJacket = inset.tuxLapel = ({ along, x }) => -0.012 * (along >= 0 ? ramp(along, 0.35, 0.2) : ramp(Math.abs(x), 0.125, 0.16));
  const cap: Outfit['cap'] = {};
  if (arms && parts.top === 'top.robe') cap.robeTop = ({ along, x }) => (along > 0 && armed(x) ? 0.03 - 0.014 * ramp(along, 0.2, 0.5) : Infinity);
  if (boots) cap.cargo = ({ y }) => (y < 0.25 ? 0.004 + 0.02 * ramp(y, 0.222, 0.25) : Infinity);

  // Armor is cut for the soldier's uniform; over thinner clothes it sits closer.
  const bare = parts.top === 'top.tee' || parts.top === 'top.plates';
  if (bare) for (const name of WEAR['arms.soldier']!.parts) inset[name] = () => 0.012;
  // Trousers stay under the hem of what hangs over them.
  if (!skirt && ['top.tee', 'top.jacket', 'top.field', 'top.padded', 'top.vest', 'top.robe', 'top.camisole', 'top.halter'].includes(parts.top ?? '')) inset.cargo = inset.pants = inset.patched = ({ y }) => 0.005 * ramp(y, 0.83, 0.86);
  if (fitted) {
    const hem = inset.pants;
    inset.pants = (s) => (hem?.(s) ?? 0) + 0.006 * ramp(s.y, 0.8, 0.45) * ramp(s.y, 0.12, 0.25);
  }
  // Shorts too, with a waistband of their own.
  if (!skirt && !wrapped && ['top.tee', 'top.jacket', 'top.field', 'top.padded', 'top.vest', 'top.robe', 'top.shirt', 'top.hoodie', 'top.sweater', 'top.tank', 'top.openShirt', 'top.camisole', 'top.halter'].includes(parts.top ?? '')) {
    inset.suitPants = ({ y }) => 0.008 * ramp(y, 0.83, 0.86);
    for (const name of ['trunksWaist', 'denimWaist', 'trunksCord']) inset[name] = () => 0.006;
    inset.trunks = inset.denim = ({ y }) => 0.005 * ramp(y, 0.83, 0.86);
    if (parts.top !== 'top.openShirt') seen.trunksCord = () => false; // under the top
  }
  if (!skirt) inset.under = ({ y, along }) => (along < 0 ? 0.006 * ramp(y, 0.99, 0.95) : 0); // tucked into the trousers
  if (skirt) inset.belt = () => -0.017; // around the skirt, not under it
  // Shoulder straps run over the vest, then over the plate.
  if (chest) inset.packHarness = ({ y, z }) => (z > 0.03 && (parts.chest === 'chest.plates' ? on('plates.front') : front) ? -0.01 - 0.01 * ramp(y, 1.45, 1.4) : -0.01);

  // A corset closes over the skirt, and the apron goes over all of it.
  if (parts.top === 'top.laced' && skirt) seen.robeSkirt = ({ y }) => y < 0.98;
  if (parts.top === 'top.laced' && (skirt || wrapped)) for (const name of ['corset', 'corsetTrim', 'corsetFront', 'corsetLace']) inset[name] = ({ y }) => -0.016 * ramp(y, 1.03, 0.97);
  if (parts.chest === 'chest.apron') {
    inset.apronLap = inset.apronPatchLow = () => (skirt || wrapped ? -0.024 : has('lacedTails') ? -0.012 : 0);
    if (skirt) {
      inset.apronBib = ({ y }) => -0.024 * ramp(y, 1.13, 1.07);
      for (const name of ['apronCord', 'apronBow', 'apronTie']) inset[name] = () => -0.024;
    }
  }

  return {
    garments: garments.filter((name) => !hidden.has(name)),
    seen,
    lined,
    kept,
    inset,
    cap,
    back: chest && pack ? Object.fromEntries(['pack', 'packPocket', 'packLid', 'packStrap'].map((n) => [n, (parts.chest === 'chest.plates' ? on('plates.back') : on('chest.back')) ? 0.024 : 0.008])) : {},
    // Plates hold what is under them; pack straps hold some of it.
    give: { chest: chest || has('chest') ? 0 : pack ? 0.5 : 1, hips: has('tasset') ? 0 : 1 },
    press({ x, y, z, along }) {
      let k = 0;
      if (along >= 0) {
        const [elbow, forearm] = arms ? [elbowOn(x), forearmOn(x)] : [false, false];
        if (elbow) k = Math.max(k, forearm ? ramp(along, 0.28, 0.4) : band(along, 0.48, 0.12, 0.08));
        else if (forearm) k = Math.max(k, bracers ? ramp(along, 0.42, 0.52) : ramp(along, 0.5, 0.62));
        if (shoulders && shoulderOn(x)) k = Math.max(k, 1 - ramp(along, 0.3, 0.45));
      } else {
        if (chest || (pack && z > -0.02)) k = Math.max(k, ramp(y, 0.98, 1.03));
        if (belt || skirt) k = Math.max(k, band(y, HIPS + 0.055, 0.035, 0.03));
        if (boots) k = Math.max(k, 1 - ramp(y, 0.222, 0.25));
        if (legs && onSide('knees', x)) k = Math.max(k, band(y, KNEE + 0.012, 0.09, 0.05));
      }
      return k;
    },
  };
}
