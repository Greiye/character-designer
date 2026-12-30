/**
 * What is worn: how far each garment stands off the body and where it ends.
 * The body stays one skin; a garment only changes its outline, with a step at
 * the hem, and `clothes.ts` paints it on the same layout for every character.
 */
import type { CharacterData } from '../../core';
import { bow } from '../alice/psx';
import { figureOf, type Figure, type PsxFigure } from './figures';
import { chain, type Joint, type PsxMesh, type Vec3, type Vertex, type Weights } from './mesh';
import { BODY, skirtRegion } from './regions';
import { raceOf } from '../placeholder/races';
import { ON_HEAD, add, ease, lerp, spot, torsoAt, type ArmTable, type LegTable, type TorsoTable } from './shapes';

/** Centimeters off the body, by height or by distance from the shoulder. */
type Grow = readonly (readonly [at: number, grow: number])[];

interface Top {
  hem: number;
  body: Grow;
  /** Distance from the shoulder. */
  cuff: number;
  sleeve: Grow;
  collar?: 'hood' | 'stand' | 'roll';
  /** Coat tails over the hips, and a pouch on them. */
  tails?: boolean;
  /** Hip plates that part in front, and which of the suit's plates are on: armor of their own takes the place of the others. */
  plates?: { shoulders: boolean; arms: boolean; legs: boolean };
  /** An open coat to the calf. */
  coat?: boolean;
  /** Tied at the collar. */
  bow?: boolean;
}
type SkirtKind = 'tails' | 'tasset' | 'coat' | 'long' | 'short' | 'wrap' | 'full' | 'pencil' | 'gown' | 'pleated' | 'midi';
interface Bottom {
  cuff: number;
  leg: Grow;
  skirt?: Exclude<SkirtKind, 'tails' | 'tasset' | 'coat'>;
  /** How high boots reach with it. */
  boots: number;
}

/** A cuff before the shoulder: no sleeve. */
export const BARE = -20;
export const TOPS: Record<string, Top> = {
  'top.tee': { hem: 92, body: [[92, 1.5], [104, 1.7], [115, 1.2], [128, 0.4], [149, 0.2]], cuff: 14, sleeve: [[-7, 0], [2, 0.8], [14, 1.5]] },
  'top.jacket': { hem: 88, body: [[88, 1], [92, 1.9], [104, 2.4], [115, 2], [128, 1.2], [149, 0.6]], cuff: 49, sleeve: [[-7, 0], [2, 1], [13, 1.2], [41, 1.4], [49, 1.2]] },
  'top.robe': { hem: 86, body: [[86, 2.8], [95, 2.2], [102, 1], [110, 1], [115, 1.5], [128, 0.9], [149, 0.4]], cuff: 51, sleeve: [[-7, 0], [2, 1], [13, 1.4], [23.5, 2], [33, 3], [51, 5.2]] },
  'top.laced': { hem: 104, body: [[104, 0.2], [149, 0]], cuff: 15, sleeve: [[-5, 0], [3, 1.3], [11, 2.2], [15, 0.4]], tails: true },
  // Steel over dark cloth: the shape steps in under the breastplate, the shoulder plates and above the bracers.
  'top.plates': { hem: 82, body: [[82, 0.4], [98, 1.4], [104, 1.6], [109, 2.6], [128, 2.4], [142, 1.8], [149, 1.2]], cuff: 49, sleeve: [[-7, 1], [2, 3.6], [13, 2.8], [23, 0.7], [31, 1.4], [41, 1.9], [49, 1.5]], collar: 'stand', plates: { shoulders: true, arms: true, legs: true } },
  'top.padded': { hem: 90, body: [[90, 1], [95, 2.2], [104, 2.8], [115, 2.4], [128, 1.8], [142, 1.2], [149, 0.8]], cuff: 50, sleeve: [[-7, 0], [2, 1.6], [13, 2.2], [31, 2], [46, 1.8], [50, 0.7]], collar: 'stand' },
  'top.field': { hem: 85, body: [[85, 2.6], [95, 1.9], [104, 1.9], [115, 1.5], [128, 0.9], [149, 0.5]], cuff: 49, sleeve: [[-7, 0], [2, 1], [13, 1.2], [31, 1.3], [49, 1.3]], collar: 'stand' },
  'top.shirt': { hem: 89, body: [[89, 1.8], [104, 1.8], [115, 1.3], [128, 0.6], [149, 0.3]], cuff: 16, sleeve: [[-7, 0], [2, 0.9], [16, 1.7]], collar: 'stand' },
  'top.sweater': { hem: 90, body: [[90, 1], [94, 1.7], [104, 1.7], [115, 1.4], [128, 0.8], [149, 0.5]], cuff: 50, sleeve: [[-7, 0], [2, 1], [31, 1.1], [46, 1.3], [50, 0.7]], collar: 'roll' },
  'top.hoodie': { hem: 88, body: [[88, 1], [92, 2.2], [104, 2.6], [115, 2.2], [128, 1.4], [149, 0.7]], cuff: 50, sleeve: [[-7, 0], [2, 1.2], [13, 1.5], [46, 1.7], [50, 0.7]], collar: 'hood' },
  'top.tank': { hem: 91, body: [[91, 1.4], [104, 1.5], [115, 1], [128, 0.4], [149, 0.1]], cuff: BARE, sleeve: [[-7, 0], [0, 0]] },
  'top.openShirt': { hem: 87, body: [[87, 2.2], [104, 1.6], [115, 1], [128, 0.5], [149, 0.3]], cuff: 17, sleeve: [[-7, 0], [2, 1], [17, 2]] },
  'top.tied': { hem: 113, body: [[113, 0.9], [121, 0.8], [128, 0.5], [149, 0.2]], cuff: 14, sleeve: [[-7, 0], [2, 0.8], [14, 1.6]] },
  'top.camisole': { hem: 96, body: [[96, 1.6], [104, 0.9], [115, 0.7], [128, 0.4], [149, 0.1]], cuff: BARE, sleeve: [[-7, 0], [0, 0]] },
  'top.halter': { hem: 96, body: [[96, 1.4], [104, 0.8], [115, 0.6], [128, 0.4], [149, 0.1]], cuff: BARE, sleeve: [[-7, 0], [0, 0]] },
  'top.suit': { hem: 85, body: [[85, 2.6], [95, 2], [104, 1.8], [115, 1.6], [128, 1.2], [142, 1], [149, 0.8]], cuff: 49, sleeve: [[-7, 0], [2, 1.2], [13, 1.2], [31, 1.1], [49, 1.1]], collar: 'stand' },
  'top.coat': { hem: 98, body: [[98, 0], [104, 1.2], [115, 1.7], [128, 1.3], [142, 1.1], [149, 0.8]], cuff: 50, sleeve: [[-7, 0], [2, 1.3], [13, 1.4], [31, 1.4], [44, 1.8], [50, 2.2]], collar: 'stand', coat: true },
  'top.tuxedo': { hem: 91, body: [[91, 2.2], [97, 1.9], [104, 1.8], [115, 1.6], [128, 1.2], [142, 1], [149, 0.8]], cuff: 49, sleeve: [[-7, 0], [2, 1.2], [13, 1.2], [31, 1.1], [49, 1.1]], collar: 'stand' },
  // Worn over the skirt, so it is wide at the hem.
  'top.cardigan': { hem: 84, body: [[84, 4.4], [95, 3.6], [104, 2.7], [115, 2], [128, 1.1], [149, 0.5]], cuff: 51, sleeve: [[-7, 0], [2, 1.2], [13, 1.6], [31, 1.9], [46, 2.3], [51, 1.5]], collar: 'stand', bow: true },
  // A vest over a wide shirt, gathered at the wrists.
  'top.vest': { hem: 88, body: [[88, 2.2], [95, 2], [104, 1], [115, 1.4], [128, 1.1], [149, 0.5]], cuff: 50, sleeve: [[-7, 0.3], [2, 1.1], [13, 1.9], [31, 2.8], [42, 3.5], [48, 2.4], [50, 0.5]], collar: 'stand' },
  // Swimwear is only painted: it takes the shape of the body.
  'top.bikini': { hem: 200, body: [[100, 0], [149, 0]], cuff: BARE, sleeve: [[-7, 0], [0, 0]] },
  'top.swimsuit': { hem: 200, body: [[100, 0], [149, 0]], cuff: BARE, sleeve: [[-7, 0], [0, 0]] },
  'top.none': { hem: 200, body: [[100, 0], [149, 0]], cuff: BARE, sleeve: [[-7, 0], [0, 0]] },
};
/** The sweater ends at a high waist, loose over the band. */
const BLOUSED: Top = { ...TOPS['top.sweater']!, hem: 97, body: [[97, 2.6], [101, 3.4], [108, 2.8], [115, 1.6], [128, 0.8], [149, 0.5]] };
export const BOTTOMS: Record<string, Bottom> = {
  'bottom.fitted': { cuff: 10, leg: [[93, 0.1], [10, 0.2]], boots: 46 },
  'bottom.pants': { cuff: 9, leg: [[93, 0.1], [62, 0.8], [38, 1.1], [22, 2.6], [9, 3.5]], boots: 9 },
  'bottom.cargo': { cuff: 11, leg: [[93, 0.3], [78, 1.2], [62, 2.2], [50, 1.9], [38, 2.4], [22, 3.6], [15, 3.4], [11, 1.4]], boots: 24 },
  // Bloused over the boots, with the ends rolled up.
  'bottom.patched': { cuff: 31, leg: [[93, 0.2], [78, 1.2], [62, 2], [50, 2.3], [38, 2.9], [31, 2.6]], boots: 31 },
  'bottom.shorts': { cuff: 55, leg: [[93, 0.2], [78, 1], [55, 2.5]], boots: 38 },
  'bottom.robe': { cuff: 46, leg: [[93, 0], [46, 0.1]], skirt: 'long', boots: 38 },
  'bottom.dress': { cuff: 8, leg: [[93, 0.2], [62, 1], [38, 1.2], [22, 1.7], [8, 2.2]], boots: 9 },
  'bottom.fullSkirt': { cuff: 60, leg: [[93, 0], [60, 0.04]], skirt: 'full', boots: 38 },
  'bottom.midi': { cuff: 60, leg: [[93, 0], [60, 0.04]], skirt: 'midi', boots: 38 },
  'bottom.pencil': { cuff: 60, leg: [[93, 0], [60, 0.04]], skirt: 'pencil', boots: 38 },
  'bottom.gown': { cuff: 46, leg: [[93, 0], [46, 0.1]], skirt: 'gown', boots: 24 },
  'bottom.skirt': { cuff: 60, leg: [[93, 0], [60, 0.04]], skirt: 'short', boots: 38 },
  'bottom.pleated': { cuff: 68, leg: [[93, 0], [68, 0.04]], skirt: 'pleated', boots: 38 },
  'bottom.trunks': { cuff: 60, leg: [[93, 0.3], [78, 1.3], [60, 2.8]], boots: 38 },
  'bottom.denim': { cuff: 74, leg: [[93, 0.2], [82, 0.9], [74, 1.7]], boots: 38 },
  'bottom.briefs': { cuff: 93, leg: [[93, 0], [80, 0]], boots: 38 },
  'bottom.sarong': { cuff: 93, leg: [[93, 0], [80, 0]], skirt: 'wrap', boots: 38 },
};
export const PSX_CLOTHES: readonly string[] = [...Object.keys(TOPS), ...Object.keys(BOTTOMS), 'shoes.basic', 'shoes.boots', 'shoes.leather', 'shoes.laced', 'shoes.loafers', 'shoes.penny', 'shoes.sandals', 'shoes.flipflops', 'shoes.barefoot', 'gloves.fingerless', 'gloves.full', 'gloves.long', 'acc.scarf'];

/** A character's clothes, with the edges both the shapes and the paint go by. */
export interface Outfit {
  figure: PsxFigure;
  hair: string | null;
  beard: string | null;
  /** Large drawn eyes go with a smoother face. */
  anime: boolean;
  top: (Top & { id: string }) | null;
  bottom: (Bottom & { id: string }) | null;
  shoes: { id: string; top: number } | null;
  gloves: { id: string; from: number } | null;
  /** What lies around the neck: a scarf goes over a hood or collar. */
  collar: 'scarf' | 'hood' | 'stand' | 'roll' | null;
  skirt: SkirtKind | null;
  bow: boolean;
  apron: boolean;
  horns: boolean;
  /** Tips of pointed ears. */
  ears: Vec3 | null;
}

export function outfitOf(parts: CharacterData['parts']): Outfit {
  const pick = <T,>(table: Record<string, T>, id: string | null | undefined) => (id && table[id] ? { ...table[id]!, id } : null);
  const bottom = pick(BOTTOMS, parts.bottom);
  const bloused = parts.top === 'top.sweater' && parts.bottom === 'bottom.midi';
  const top = pick(bloused ? { ...TOPS, 'top.sweater': BLOUSED } : TOPS, parts.top);
  if (top?.plates) {
    const plates = (top.plates = { shoulders: !parts.shoulders, arms: !parts.arms, legs: !parts.legs });
    top.sleeve = top.sleeve.map(([at, grow]) => [at, (at < 20 ? plates.shoulders : plates.arms) ? grow : Math.min(grow, 0.9)] as const);
  }
  /** Up to where a shoe closes around the leg. */
  const tall = bottom?.boots ?? 38;
  const closed = parts.shoes === 'shoes.boots' ? Math.min(24, tall) : parts.shoes === 'shoes.laced' || parts.shoes === 'shoes.leather' ? tall : parts.shoes === 'shoes.basic' ? 11 : 0;
  return {
    figure: figureOf(parts.body),
    hair: parts.hair ?? null,
    beard: parts.beard ?? null,
    anime: parts.eyes === 'eyes.anime',
    top,
    bottom,
    shoes: parts.shoes ? { id: parts.shoes, top: closed } : null,
    // Long ones go under a long sleeve.
    gloves: parts.gloves ? { id: parts.gloves, from: parts.gloves === 'gloves.long' && (top?.cuff ?? 0) < 24 ? 24 : 46 } : null,
    collar: parts.neck === 'acc.scarf' ? 'scarf' : (top?.collar ?? null),
    skirt: top?.coat ? 'coat' : (bottom?.skirt ?? (top?.tails ? 'tails' : top?.plates ? 'tasset' : null)),
    bow: !!top?.bow && parts.neck !== 'acc.scarf',
    apron: parts.chest === 'chest.apron',
    horns: parts.race === 'race.fiendkin',
    ears: raceOf({ parts }).ears ?? null,
  };
}

// ---------------------------------------------------------------- outlines

export const read = (table: Grow, at: number): number => {
  const rows = table[0]![0] > table[table.length - 1]![0] ? [...table].reverse() : table;
  let i = 1;
  while (i < rows.length - 1 && rows[i]![0] < at) i++;
  const [a, b] = [rows[i - 1]!, rows[i]!];
  return lerp(a[1], b[1], Math.min(1, Math.max(0, (at - a[0]) / (b[0] - a[0]))));
};

interface Layer {
  from: number;
  to: number;
  grow: Grow;
}

/** The body's rows with the clothes on: moved out by the thickest layer, and doubled where a layer ends. */
function dressed(rows: readonly number[], layers: readonly Layer[]): [at: number, grow: number][] {
  const [lo, hi] = [Math.min(...rows), Math.max(...rows)];
  const grow = (at: number) => Math.max(0, ...layers.filter((l) => at > l.from && at < l.to).map((l) => read(l.grow, at)));
  const edges = [...new Set(layers.flatMap((l) => [l.from, l.to]))].filter((e) => e > lo + 1 && e < hi - 1 && Math.abs(grow(e - 0.01) - grow(e + 0.01)) > 0.05);
  const kept = rows.filter((r) => edges.every((e) => Math.abs(r - e) > 2.6));
  return [...kept.map((r) => [r, grow(r === lo ? r + 0.01 : r === hi ? r - 0.01 : r + 0.001)] as [number, number]), ...edges.flatMap((e): [number, number][] => [[e, grow(e - 0.01)], [e, grow(e + 0.01)]])].sort((a, b) => a[0] - b[0]);
}

/** A row of a body table at any height. */
function between(table: readonly (readonly number[])[], at: number): number[] {
  return table[0]!.map((_, n) => (n ? read(table.map((row) => [row[0]!, row[n]!] as const), at) : at));
}

export function dressTorso({ torso }: Figure, { top }: Outfit): TorsoTable {
  return dressed(torso.map(([y]) => y), top ? [{ from: top.hem, to: 200, grow: top.body }] : []).map(([y, g]) => {
    const [, w, front, back] = between(torso, y) as Vec3 & number[];
    return [y, w! + g, front! + g, back! + g];
  });
}
export function dressArm({ arm }: Figure, { top, gloves }: Outfit): ArmTable {
  const layers: Layer[] = [];
  if (top) layers.push({ from: -50, to: top.cuff, grow: top.sleeve });
  // On a bare arm a short glove is only painted.
  if (gloves && (gloves.from < 46 || (top?.cuff ?? 0) >= 24)) layers.push({ from: gloves.from, to: 80, grow: [[24, 0], [31, 0.4], [50, 0.25]] });
  return dressed(arm.map(([d]) => d), layers).map(([d, g]) => {
    const [, h, z] = between(arm, d);
    return [d, h! + g, z! + g];
  });
}
/** The plate suit's greaves lie over whatever is on the legs. */
export const greaved = ({ top, skirt }: Pick<Outfit, 'top' | 'skirt'>): boolean => !!top?.plates?.legs && (!skirt || skirt === 'tasset');
export function dressLeg({ leg }: Figure, { top, bottom, shoes, skirt }: Outfit): LegTable {
  const layers: Layer[] = [];
  if (bottom) layers.push({ from: bottom.cuff, to: 200, grow: bottom.leg });
  if (shoes && shoes.top > (bottom?.cuff ?? 0)) layers.push({ from: 0, to: shoes.top, grow: shoes.id === 'shoes.leather' ? [[7, 1.7], [38, 1.3], [46, 1.8]] : shoes.top > 30 ? [[7, 0.9], [22, 0.7], [38, 1], [46, 1.7]] : [[7, 0.8], [24, 1]] });
  if (greaved({ top, skirt })) {
    // They end with the trouser legs, where those end close to the ankle.
    const cuff = bottom && bottom.cuff < 13 ? bottom.cuff : 12;
    layers.push({ from: cuff, to: 48.6, grow: [[12, 3.6], [22, 3], [38, 2.6], [47, 3.2]] });
  }
  // Under a long skirt nobody sees the thighs.
  // A leather boot's shaft is straight, and so are greaves.
  const steel = greaved({ top, skirt });
  const rows = leg.map(([y]) => y).filter((y) => !(steel && y > 12 && y < 49) && (y !== 22 || shoes?.id !== 'shoes.leather') && (!skirt || skirt === 'tails' || skirt === 'tasset' || skirt === 'coat' || skirt === 'wrap' || y < 52 || y > 90));
  return dressed(rows, layers)
    .map(([y, g]) => {
      const [, x, w, d, z] = between(leg, y);
      return [y, x!, w! + g, d! + g, z!] as const;
    })
    .reverse();
}

// ---------------------------------------------------------------- loose pieces

/** Rows: height, off the body, where the front edge is (0 the middle of the front), share of the upper and lower leg. */
type SkirtRow = readonly [y: number, grow: number, from: number, upper: number, lower: number];
const TAILS: readonly SkirtRow[] = [[108.5, 0.7, 0.06, 0, 0], [95, 2.2, 0.12, 0.25, 0], [79, 5.2, 0.19, 0.6, 0], [63, 7.4, 0.27, 0.8, 0]];
const TASSET: readonly SkirtRow[] = [[101, 2.2, 0.012, 0, 0], [91, 4.6, 0.016, 0.4, 0], [77, 5.8, 0.02, 0.8, 0]];
const COAT: readonly SkirtRow[] = [[104, 1.4, 0.13, 0, 0], [92, 2.8, 0.14, 0.4, 0], [62, 6.4, 0.18, 0.8, 0.03], [32, 10.5, 0.24, 0.45, 0.42]];
const LONG: readonly SkirtRow[] = [[106, 0.9, 0, 0, 0], [92, 2.8, 0, 0.5, 0], [54, 6.4, 0, 0.92, 0.04], [17, 10.4, 0, 0.36, 0.6]];
const SHORT: readonly SkirtRow[] = [[105, 0.8, 0, 0, 0], [92, 2.4, 0, 0.45, 0], [74, 4.4, 0, 0.85, 0], [54, 6.6, 0, 0.95, 0]];
const PLEATED: readonly SkirtRow[] = [[105, 0.8, 0, 0, 0], [92, 2.2, 0, 0.45, 0], [78, 5, 0, 0.82, 0], [62, 8.4, 0, 0.95, 0]];
const FULL: readonly SkirtRow[] = [[106, 0.8, 0, 0, 0], [92, 3, 0, 0.45, 0], [68, 8.6, 0, 0.85, 0], [41, 14, 0, 0.7, 0.2]];
const MIDI: readonly SkirtRow[] = [[106, 0.8, 0, 0, 0], [92, 2.6, 0, 0.45, 0], [68, 5.6, 0, 0.88, 0], [41, 8.4, 0, 0.66, 0.26]];
const PENCIL: readonly SkirtRow[] = [[106, 0.7, 0, 0, 0], [92, 1.6, 0, 0.5, 0], [68, 4.2, 0, 0.94, 0], [45, 5, 0, 0.6, 0.35]];
const GOWN: readonly SkirtRow[] = [[106, 0.7, 0, 0, 0], [90, 1.8, 0, 0.5, 0], [40, 5, 0, 0.45, 0.5], [4, 17, 0, 0.2, 0.75]];
/** Knotted at the left hip and open below it. */
const WRAP: readonly SkirtRow[] = [[101, 1.2, 0.2, 0, 0], [92, 2.8, 0.22, 0.45, 0], [64, 4.8, 0.29, 0.92, 0], [33, 6.6, 0.36, 0.6, 0.36]];
/** Where its right half ends, across the middle. */
export const WRAPPED = [-0.2, -0.19, -0.13, -0.04];
export const SKIRTS = { tails: TAILS, tasset: TASSET, coat: COAT, long: LONG, short: SHORT, wrap: WRAP, full: FULL, pencil: PENCIL, gown: GOWN, pleated: PLEATED, midi: MIDI };

/** How far a skirt stands off the body in front, at a height. Coat tails are open there. */
export const skirtGrow = (kind: Outfit['skirt'], y: number): number => (kind && kind !== 'tails' && kind !== 'coat' ? read(SKIRTS[kind].map(([at, grow]) => [at, grow] as const), y) : 0);

function skirt(m: PsxMesh, { torso, bust }: Figure, kind: keyof typeof SKIRTS, apron: boolean): void {
  const region = skirtRegion(apron);
  const rows = SKIRTS[kind];
  const long = kind !== 'tails';
  m.both((side) => {
    const columns = kind === 'wrap' && side < 0 ? 6 : kind === 'tasset' ? 3 : 4;
    m.loft(
      rows.map(([y, grow, from, thigh, shin], r) =>
        Array.from({ length: columns + 1 }, (_, i): Vertex => {
          const around = lerp(kind === 'wrap' && side < 0 ? WRAPPED[r]! : from, 1, i / columns);
          const p = torsoAt(torso, Math.max(y, 91), Math.abs(around), grow, bust);
          if (around < 0) p[0] *= -1;
          // The tails dip toward the back.
          p[1] = y - (long ? 0 : r === 3 ? 7 * around : r === 2 ? 3 * around : 0);
          // A closed skirt lies over both knees, and hangs between them behind.
          const other = 0.5 * (long ? Math.max(ease(around, 0.35, 1), 1 - ease(around, 0, 0.4)) : ease(around, 0.75, 1));
          const [upper, lower] = [thigh, shin].map((k) => k * (long ? 1 - 0.5 * ease(around, 0.45, 1) : 1)) as [number, number];
          return {
            p,
            t: spot(region, i / columns, r / (rows.length - 1)),
            w: [['hips', 1 - upper - lower], ['leftUpperLeg', upper * (1 - other)], ['rightUpperLeg', upper * other], ['leftLowerLeg', lower * (1 - other)], ['rightLowerLeg', lower * other]].filter(([, k]) => (k as number) > 0.01).slice(0, 4) as unknown as Weights,
          };
        }),
      ),
    );
  });
}

/** A loose roll around the neck, and two tails down the back. */
function scarf(m: PsxMesh, joints: Joint[]): void {
  const ROLL: [y: number, w: number, front: number, back: number][] = [[144, 9.8, 8.8, 9.2], [147.8, 9.8, 9.4, 9.6], [152, 6.4, 7.2, 7.2]];
  m.both(() =>
    m.loft(
      ROLL.map(([y, w, front, back], r) =>
        Array.from({ length: 5 }, (_, i): Vertex => {
          const a = (i / 4) * Math.PI;
          // Hangs lower in front.
          const drop = r < 2 ? 3 * Math.max(0, Math.cos(a)) : 1.4 * Math.max(0, Math.cos(a));
          return { p: [Math.sin(a) * w, y - drop, Math.cos(a) * (a < 1.6 ? front : back)], t: spot(BODY.scarf, i / 4, 1 - r / 2), w: [['chest', 0.75], ['neck', 0.25]] };
        }),
      ),
    ),
  );
  const ENDS: [string, Vec3[], number][] = [
    ['scarfL', [[5, 146.5, -9.4], [8, 134, -13], [9.6, 121, -14.4], [10.6, 108, -15.6]], 6.4],
    ['scarfR', [[3.2, 146, -9.6], [2.4, 136, -13], [1.8, 126.5, -14], [1.4, 118, -14.8]], 5.6],
  ];
  for (const [name, path, width] of ENDS) {
    // Limited, or a sudden turn throws them through the chest.
    const bones = chain(joints, name, 'chest', path, { stiffness: 8, drag: 0.2, gravity: 0.3, hitRadius: 0.02, maxAngle: 0.45 });
    m.loft(
      path.map((p, i) => {
        const w: Weights = i === 0 ? [['chest', 1]] : i === 3 ? [[bones[2]!, 1]] : [[bones[i - 1]!, 0.5], [bones[i]!, 0.5]];
        return [-0.5, 0.5].map((s): Vertex => ({ p: add(p, [1, 0, 0.12], s * width * (0.7 + 0.14 * i)), t: spot(BODY.tail, s + 0.5, i / 3), w }));
      }),
    );
  }
}

/** A hood lying on the shoulders, open at the throat. */
function hood(m: PsxMesh): void {
  const ROWS: [y: number, w: number, front: number, back: number][] = [[141, 12, 9.4, 11.5], [147.5, 12.4, 8.4, 15], [153.5, 8, 6.6, 9.6]];
  m.both(() =>
    m.loft(
      ROWS.map(([y, w, front, back], r) =>
        Array.from({ length: 6 }, (_, i): Vertex => {
          const u = i / 5;
          const a = (0.07 + 0.93 * u) * Math.PI;
          const c = Math.cos(a);
          // The front runs down to the zip.
          return { p: [Math.sin(a) * w, y - 5.5 * Math.max(0, c) ** 1.5, c * (c > 0 ? front : back)], t: spot(BODY.scarf, u, 1 - r / 2), w: [['chest', 0.85], ['neck', 0.15]] };
        }),
      ),
    ),
  );
}

/** A stand-up collar, open in front. */
function stand(m: PsxMesh, { neck }: Figure, low: boolean, popped: boolean): void {
  const [, w, front, back] = neck[0]!;
  const ROWS = popped ? ([[145.6, 3.8, 0.14], [155.4, 4.4, 0.2]] as const) : low ? ([[145.4, 3.6, 0.09], [150, 2, 0.2]] as const) : ([[146, 3.4, 0.05], [153, 2.2, 0.12]] as const);
  m.both(() =>
    m.loft(
      ROWS.map(([y, off, from], r) =>
        Array.from({ length: 5 }, (_, i): Vertex => {
          const a = (from + (1 - from) * (i / 4)) * Math.PI;
          const c = Math.cos(a);
          return { p: [Math.sin(a) * (w + off), y - 2.4 * Math.max(0, c), 0.2 + c * ((c > 0 ? front : back) + off)], t: spot(BODY.scarf, i / 4, 1 - r), w: [['chest', 0.6], ['neck', 0.4]] };
        }),
      ),
    ),
  );
}

/** A turtleneck, rolled over. */
function roll(m: PsxMesh, { neck }: Figure): void {
  const [, w, front, back] = neck[0]!;
  const ROWS = [[146.4, 2], [152.4, 1.2]] as const;
  m.both(() =>
    m.loft(
      ROWS.map(([y, off], r) =>
        Array.from({ length: 5 }, (_, i): Vertex => {
          const a = (i / 4) * Math.PI;
          const c = Math.cos(a);
          return { p: [Math.sin(a) * (w + off), y - 1.4 * Math.max(0, c), 0.2 + c * ((c > 0 ? front : back) + off)], t: spot(BODY.scarf, i / 4, 1 - r), w: [['chest', 0.4], ['neck', 0.6]] };
        }),
      ),
    ),
  );
}

/** A band around the ponytail's root and two loops. */
function ribbon(m: PsxMesh): void {
  const band = [0, 1].map((r) =>
    Array.from({ length: 6 }, (_, i): Vertex => {
      const a = (i / 5) * Math.PI * 2;
      return { p: [Math.sin(a) * 3, 173.4 + 0.5 * r + Math.cos(a) * 3, -9.4 - 2.2 * r], t: spot(BODY.ribbon, i / 5, 0.02 + 0.2 * r), w: ON_HEAD };
    }),
  );
  m.loft(band);
  m.both(() => m.loft([[[0.6, 175.4, -11], [0.6, 172.6, -11]], [[5.2, 175.4, -12.4], [4.6, 167.6, -13]]].map((pair, r) => (pair as Vec3[]).map((p, i): Vertex => ({ p, t: spot(BODY.ribbon, r, 0.3 + 0.7 * i), w: ON_HEAD })))));
}

/** On the right hip, on the coat's belt. */
function pouch(m: PsxMesh, { torso, bust }: Figure): void {
  const at = torsoAt(torso, 101, 0.36, 1.6, bust);
  const [cx, cy, cz] = [-at[0], at[1], at[2]];
  const out: Vec3 = [-0.8, 0, 0.6];
  const side: Vec3 = [0.6, 0, 0.8];
  const corner = (s: number, y: number, o: number): Vec3 => add(add([cx, cy + y, cz], side, s), out, o);
  const w: Weights = [['hips', 0.7], ['rightUpperLeg', 0.3]];
  const ring = (y: number, half: number, deep: number, v: number): Vertex[] =>
    ([[-half, 0], [-half * 0.9, deep], [half * 0.9, deep], [half, 0]] as const).map(([s, o], i) => ({ p: corner(s, y, o), t: spot(BODY.pouch, [0, 0.2, 0.8, 1][i]!, v), w }));
  const rows = [ring(5, 4.2, 2.6, 0.12), ring(-6, 4.8, 4, 0.98)];
  m.loft(rows);
  m.loft([[rows[0]![0]!, rows[0]![3]!], [rows[0]![1]!, rows[0]![2]!]].map((row, r) => row.map((v, i): Vertex => ({ ...v, t: spot(BODY.pouch, i, 0.12 * r) }))));
}

export function extras(m: PsxMesh, joints: Joint[], figure: Figure, outfit: Outfit): void {
  if (outfit.skirt) skirt(m, figure, outfit.skirt, outfit.apron);
  if (outfit.collar === 'scarf') scarf(m, joints);
  if (outfit.collar === 'hood') hood(m);
  if (outfit.collar === 'stand') stand(m, figure, outfit.top?.id === 'top.vest' || outfit.bow, !!outfit.top?.coat);
  if (outfit.bow) bow(m, figure);
  if (outfit.collar === 'roll') roll(m, figure);
  if (outfit.hair === 'hair.swept') ribbon(m);
  if (outfit.skirt === 'tails') pouch(m, figure);
}
