/**
 * Face shape sliders and the optional face scan a character uses.
 *
 * Slider values are plain numbers, -1 to 1 with 0 as the art's own shape, so
 * they mean the same thing to every look: the stylized view moves the mesh,
 * the low-poly and 2D views move and scale the features they can. The core
 * only stores the values.
 */

import type { CategoryId, SlotId } from './types';

export type ShapeId = string;

export interface ShapeSliderDef {
  id: ShapeId;
  label: string;
  /** Heading the UI shows it under. */
  group: string;
  /** Lowest value (default -1). The highest is always 1. */
  min?: number;
  /** Looks that show this slider, for a hint in the UI. Omit when all do. */
  looks?: string[];
  /** The slot it adjusts. The UI shows it with that slot's parts when both are on one tab. */
  slot?: SlotId;
  /** UI tab it shows under, e.g. body proportions on the body tab. Omit for the face shape tab. */
  category?: CategoryId;
}

/** Ready-made settings for the sliders of one group; the group's sliders it doesn't name go to 0. */
export interface ShapePresetDef {
  group: string;
  label: string;
  values: Record<ShapeId, number>;
}

/** Slider id -> value. Sliders at 0 are left out. */
export type ShapeData = Record<ShapeId, number>;

/**
 * A personal face scan the character wears in the stylized view. The scan
 * itself is a private file that never travels in the character JSON; this is
 * only its id. Without the file the character shows its slider face.
 */
export interface LikenessData {
  id: string;
  name: string;
  /** Use the scan's own hair and beard instead of the hair and beard parts (default true). */
  hair?: boolean;
}

export function clampShape(def: ShapeSliderDef, value: number): number {
  const v = Math.min(1, Math.max(def.min ?? -1, value));
  return Math.round(v * 100) / 100;
}

/** Sets one slider. Returns a new object; 0 removes the entry. */
export function setShapeValue(defs: ShapeSliderDef[], shape: ShapeData | undefined, id: ShapeId, value: number): ShapeData {
  const def = defs.find((d) => d.id === id);
  if (!def) throw new Error(`Unknown slider "${id}"`);
  if (!Number.isFinite(value)) throw new Error(`Not a number: ${value}`);
  const next = { ...(shape ?? {}) };
  const v = clampShape(def, value);
  if (v === 0) delete next[id];
  else next[id] = v;
  return next;
}

/** Mild random face: values stay near the middle, so faces look like people. */
export function randomShape(defs: ShapeSliderDef[], rng: () => number, amount = 0.55): ShapeData {
  let shape: ShapeData = {};
  for (const def of defs) {
    const v = (rng() + rng() - 1) * amount; // triangular, centered on 0
    shape = setShapeValue(defs, shape, def.id, (def.min ?? -1) < 0 ? v : Math.max(0, v));
  }
  return shape;
}

export function readShape(raw: unknown, defs: ShapeSliderDef[] | undefined, warnings: string[]): ShapeData | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    warnings.push('Face shape was not an object, reset it');
    return undefined;
  }
  const out: ShapeData = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      warnings.push(`Bad value for face slider "${id}", dropped it`);
      continue;
    }
    const def = defs?.find((d) => d.id === id);
    if (defs && !def) {
      warnings.push(`Dropped unknown face slider "${id}"`);
      continue;
    }
    const v = clampShape(def ?? { id, label: id, group: '' }, value);
    if (v !== 0) out[id] = v;
  }
  return out;
}

export function readLikeness(raw: unknown, warnings: string[]): LikenessData | undefined {
  if (raw === undefined || raw === null) return undefined;
  const obj = raw as Record<string, unknown>;
  if (typeof raw !== 'object' || typeof obj.id !== 'string' || !obj.id) {
    warnings.push('Dropped a face scan reference that was not readable');
    return undefined;
  }
  return {
    id: obj.id,
    name: typeof obj.name === 'string' && obj.name ? obj.name.slice(0, 60) : 'Face scan',
    ...(obj.hair === false ? { hair: false } : {}),
  };
}
