/**
 * Skin details (tattoos, scars, freckles, moles) and makeup.
 *
 * A detail is a design placed on an area of the body. Positions are measured
 * on the area itself, not in any model's units, so a tattoo stays on the same
 * spot of the arm in every look:
 *
 * - `face`: across the front of the face and down it, on the same square as
 *   the face paint.
 * - Everywhere else: `x` is how far around, in turns from the middle of the
 *   area (the front; for an arm the outside, facing up in the T-pose), to the
 *   viewer's right when looking straight at it. `y` runs from the top of the
 *   area (0) to its end (1): shoulder to fingertips, hip to sole, neck to
 *   crotch.
 *
 * Which designs exist belongs to the art pack. The core stores and checks.
 */
import { normalizeHex } from './color';
import type { HexColor } from './types';

export const SKIN_AREAS = ['face', 'neck', 'torso', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'] as const;
export type SkinArea = (typeof SKIN_AREAS)[number];

export type SkinDesignId = string;
export type SkinKind = 'tattoo' | 'scar' | 'freckles' | 'mole';

export interface SkinDetail {
  design: SkinDesignId;
  area: SkinArea;
  /** -0.5 to 0.5, 0 is the middle. */
  x: number;
  /** 0 (top) to 1 (end). */
  y: number;
  /** Width and height of the design's square in centimeters. */
  size: number;
  /** Degrees clockwise, as the viewer sees it. Left out when 0. */
  angle?: number;
  /** Only for designs that take a color. Left out for the design's own. */
  color?: HexColor;
  /** 0.1 to 1. Left out when 1. */
  opacity?: number;
}

export interface MakeupValue {
  color: HexColor;
  /** 0 to 1. */
  strength: number;
}
export type MakeupId = string;

export interface SkinData {
  /** Later ones are drawn over earlier ones. */
  details?: SkinDetail[];
  makeup?: Record<MakeupId, MakeupValue>;
}

export interface SkinDesignDef {
  id: SkinDesignId;
  label: string;
  kind: SkinKind;
  /** Usual size in centimeters. */
  size: number;
  /** Default color of designs that can be recolored. Omit when it follows the skin (scars, freckles). */
  color?: HexColor;
  /** A pattern that repeats all the way around a limb; `size` is its height. */
  around?: boolean;
  /** Where a new one goes, and where randomize puts it. The first is the default. */
  places: readonly SkinPlace[];
}
export type SkinPlace = Pick<SkinDetail, 'area' | 'x' | 'y'> & Partial<Pick<SkinDetail, 'size' | 'angle'>>;

export interface MakeupDef {
  id: MakeupId;
  label: string;
  /** Colors to offer. The first is the default. */
  palette: readonly HexColor[];
}

/** What an art pack can draw on the skin. */
export interface SkinDef {
  designs: readonly SkinDesignDef[];
  makeup: readonly MakeupDef[];
}

export const MAX_SKIN_DETAILS = 40;
export const SKIN_SIZE = { min: 0.5, max: 40 } as const;

const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Puts every number in range; around a limb or the torso `x` wraps. */
export function tidyDetail(detail: SkinDetail): SkinDetail {
  const { design, area } = detail;
  const wrapped = area === 'face' ? clamp(detail.x, -0.5, 0.5) : detail.x - Math.round(detail.x);
  const angle = round(((((detail.angle ?? 0) + 180) % 360) + 360) % 360, 0) - 180;
  const opacity = round(clamp(detail.opacity ?? 1, 0.1, 1), 2);
  return {
    design,
    area,
    x: round(wrapped, 4) + 0,
    y: round(clamp(detail.y, 0, 1), 4),
    size: round(clamp(detail.size, SKIN_SIZE.min, SKIN_SIZE.max), 1),
    ...(angle ? { angle } : {}),
    ...(detail.color ? { color: detail.color } : {}),
    ...(opacity < 1 ? { opacity } : {}),
  };
}

/** A new detail at the design's usual place. */
export function newDetail(design: SkinDesignDef, place: SkinPlace = design.places[0]!): SkinDetail {
  return tidyDetail({ design: design.id, size: design.size, ...place });
}

/** The same detail on the other side of the body. */
export function mirrorDetail(detail: SkinDetail): SkinDetail {
  const other: Partial<Record<SkinArea, SkinArea>> = { leftArm: 'rightArm', rightArm: 'leftArm', leftLeg: 'rightLeg', rightLeg: 'leftLeg' };
  return tidyDetail({ ...detail, area: other[detail.area] ?? detail.area, x: -detail.x, angle: -(detail.angle ?? 0) });
}

/** Drops what is empty, so a character without skin details has no `skin` at all. */
export function tidySkin(skin: SkinData | undefined): SkinData | undefined {
  const details = skin?.details?.length ? skin.details : undefined;
  const makeup = skin?.makeup && Object.keys(skin.makeup).length ? skin.makeup : undefined;
  return details || makeup ? { ...(details ? { details } : {}), ...(makeup ? { makeup } : {}) } : undefined;
}

/** Sometimes freckles, a mole, a scar, a tattoo or makeup. Often nothing. */
export function randomSkin(def: SkinDef, rng: () => number): SkinData | undefined {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)]!;
  const details: SkinDetail[] = [];
  const maybe = (kind: SkinKind, chance: number) => {
    const designs = def.designs.filter((d) => d.kind === kind);
    if (!designs.length || rng() >= chance) return;
    const design = pick(designs);
    details.push(newDetail(design, pick(design.places)));
  };
  maybe('freckles', 0.2);
  maybe('mole', 0.2);
  maybe('scar', 0.15);
  maybe('tattoo', 0.2);
  const makeup: Record<MakeupId, MakeupValue> = {};
  if (rng() < 0.25) {
    for (const item of def.makeup) if (rng() < 0.6) makeup[item.id] = { color: pick(item.palette), strength: round(0.3 + rng() * 0.5, 2) };
  }
  return tidySkin({ details, makeup });
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Reads saved skin details. Entries that can't be used are dropped with a warning; with a `def` that includes unknown designs. */
export function readSkin(raw: unknown, def: SkinDef | undefined, warnings: string[]): SkinData | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!isObject(raw)) {
    warnings.push('Skin details were not an object, dropped them');
    return undefined;
  }
  const details: SkinDetail[] = [];
  if (raw.details !== undefined && !Array.isArray(raw.details)) warnings.push('Skin details were not a list, dropped them');
  for (const item of Array.isArray(raw.details) ? (raw.details as unknown[]) : []) {
    if (details.length >= MAX_SKIN_DETAILS) {
      warnings.push(`Kept the first ${MAX_SKIN_DETAILS} skin details`);
      break;
    }
    const d = isObject(item) ? item : {};
    const numbers = [d.x, d.y, d.size];
    if (typeof d.design !== 'string' || !d.design || !SKIN_AREAS.includes(d.area as SkinArea) || !numbers.every((n) => Number.isFinite(n))) {
      warnings.push('Dropped a skin detail that was not readable');
      continue;
    }
    if (def && !def.designs.some((x) => x.id === d.design)) {
      warnings.push(`Dropped unknown skin detail "${d.design}"`);
      continue;
    }
    const color = typeof d.color === 'string' ? normalizeHex(d.color) : null;
    if (d.color !== undefined && !color) warnings.push(`Bad color for skin detail "${d.design}", used its own`);
    details.push(
      tidyDetail({
        design: d.design,
        area: d.area as SkinArea,
        x: d.x as number,
        y: d.y as number,
        size: d.size as number,
        ...(Number.isFinite(d.angle) ? { angle: d.angle as number } : {}),
        ...(color ? { color } : {}),
        ...(Number.isFinite(d.opacity) ? { opacity: d.opacity as number } : {}),
      }),
    );
  }
  const makeup: Record<MakeupId, MakeupValue> = {};
  if (raw.makeup !== undefined && !isObject(raw.makeup)) warnings.push('Makeup was not an object, dropped it');
  for (const [id, value] of Object.entries(isObject(raw.makeup) ? raw.makeup : {})) {
    if (def && !def.makeup.some((m) => m.id === id)) {
      warnings.push(`Dropped unknown makeup "${id}"`);
      continue;
    }
    const color = isObject(value) && typeof value.color === 'string' ? normalizeHex(value.color) : null;
    if (!color || !isObject(value) || !Number.isFinite(value.strength)) {
      warnings.push(`Dropped makeup "${id}" that was not readable`);
      continue;
    }
    const strength = round(clamp(value.strength as number, 0, 1), 2);
    if (strength) makeup[id] = { color, strength };
  }
  return tidySkin({ details, makeup });
}
