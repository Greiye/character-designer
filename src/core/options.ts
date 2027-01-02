import type { PartRegistry } from './registry';
import type { CharacterData, SlotDef, SlotId } from './types';

/** How the low-poly look colors its shapes, plainest first. */
export const TEXTURE_STYLES = ['flat', 'gradient', 'patterned', 'painted'] as const;
export type TextureStyle = (typeof TEXTURE_STYLES)[number];

/** How portraits are shaded: in flat tones with hard shadows, or soft and glossy. */
export const PORTRAIT_FINISHES = ['cel', 'painted'] as const;
export type PortraitFinish = (typeof PORTRAIT_FINISHES)[number];

/** How the 3D looks are drawn: `none` is each look's own light. */
export const CHARACTER_FILTERS = ['none', 'flat', 'cel', 'comic', 'sketch', 'wash', 'pixel'] as const;
export type CharacterFilter = (typeof CHARACTER_FILTERS)[number];

/** The mesh itself: lines `over` the look, over plain `clay`, or `lines` alone, seen through. */
export const WIREFRAMES = ['off', 'over', 'clay', 'lines'] as const;
export type Wireframe = (typeof WIREFRAMES)[number];

/**
 * How a character is shown, as opposed to what it is: motion, physics, wind,
 * light, camera and quality. Belongs to the viewer (a browser, a game's
 * settings), so it is never written into the character file.
 */
export interface ViewOptions {
  /** Breathing and swaying while nothing else plays. */
  idle: boolean;
  blink: boolean;
  /** Stand in a T-pose instead of the idle clip. Clips still play, then come back to it. */
  tPose: boolean;
  /** Animation speed, 1 is normal. */
  speed: number;
  /** Spring bones: hair locks and dangling accessories. */
  hairPhysics: boolean;
  /** 0 is stiff, 1 as designed, 2 very springy. */
  hairBounce: number;
  clothPhysics: boolean;
  /** How far cloth may swing: 1 as designed. */
  clothLooseness: number;
  /** Pulling hair, accessories and clothes with the mouse or a finger. */
  drag: boolean;
  /** Eyes and head follow the mouse, in views that can. */
  lookAtPointer: boolean;
  /** Soft weight on the chest and hips of bodies that have it. */
  bodyPhysics: boolean;
  /** 1 as designed; higher swings further and slower. */
  bodySoftness: number;
  wind: boolean;
  /** 0 to 1. */
  windStrength: number;
  /** Where the wind comes from, in degrees: 0 the front, 90 the viewer's right. */
  windDirection: number;
  /** Slots left out of the picture. Only optional or `hideable` slots can be, unless they are `hideable: false`. */
  hidden: SlotId[];
  /** Weave, seams and stitching. */
  fabricDetail: boolean;
  /** Fine relief on the skin. */
  skinDetail: boolean;
  shadows: boolean;
  textureStyle: TextureStyle;
  portraitFinish: PortraitFinish;
  filter: CharacterFilter;
  /** Thickness of the ink lines of the cel, comic, sketch and pixel filters: 0 is none, 1 as designed. */
  outline: number;
  wireframe: Wireframe;
  /** The skeleton drawn over the character, in 3D views. */
  bones: boolean;
  /** Rim light, soft shade where surfaces meet, glow and color grading, in views that have them. Filters and wireframes go without. */
  cinematic: boolean;
  /** 1 is normal. */
  brightness: number;
  /** Turns the lights around the character, in degrees. */
  lightAngle: number;
  rotate: boolean;
  rotateSpeed: number;
  zoom: number;
  /** Surroundings: the id of one of the renderer's `scenes`, or null for none. */
  scene: string | null;
  /** Things standing around the character: ids of the renderer's `elements`. */
  elements: string[];
  /** `#rrggbb`, or null for the page behind the character. */
  background: string | null;
  quality: 'low' | 'medium' | 'high';
}

export type ViewOptionKey = keyof ViewOptions;

export const DEFAULT_VIEW_OPTIONS: Readonly<ViewOptions> = {
  idle: true, blink: true, tPose: false, speed: 1,
  hairPhysics: true, hairBounce: 1,
  clothPhysics: true, clothLooseness: 1,
  drag: true, lookAtPointer: true,
  bodyPhysics: true, bodySoftness: 1,
  wind: false, windStrength: 0.5, windDirection: 45,
  hidden: [],
  fabricDetail: true, skinDetail: true, shadows: true, textureStyle: 'flat', portraitFinish: 'cel',
  filter: 'none', outline: 1, wireframe: 'off', bones: false, cinematic: true,
  brightness: 1, lightAngle: 0,
  rotate: false, rotateSpeed: 1, zoom: 1,
  scene: null, elements: [], background: null, quality: 'high',
};

/** Lowest and highest value of every numeric option. */
export const VIEW_OPTION_RANGES = {
  speed: [0.25, 2],
  hairBounce: [0, 2],
  clothLooseness: [0.25, 1.75],
  bodySoftness: [0.25, 1.5],
  windStrength: [0, 1],
  windDirection: [-180, 180],
  outline: [0, 2],
  brightness: [0.4, 1.8],
  lightAngle: [-180, 180],
  rotateSpeed: [0.25, 4],
  zoom: [0.6, 2.5],
} as const satisfies Partial<Record<ViewOptionKey, readonly [number, number]>>;

/** `changes` over `base`; values of the wrong type are ignored and numbers kept in range. */
export function mergeViewOptions(base: Readonly<ViewOptions>, changes: unknown): ViewOptions {
  const next: Record<string, unknown> = { ...base, hidden: [...base.hidden], elements: [...base.elements] };
  const from = (changes && typeof changes === 'object' ? changes : {}) as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_VIEW_OPTIONS) as ViewOptionKey[]) {
    const value = from[key];
    if (value === undefined) continue;
    if (key === 'hidden' || key === 'elements') {
      if (Array.isArray(value)) next[key] = [...new Set(value.filter((v) => typeof v === 'string'))];
    } else if (key === 'scene') {
      if (value === null || typeof value === 'string') next.scene = value;
    } else if (key === 'background') {
      if (value === null || (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value))) next.background = value;
    } else if (key === 'quality') {
      if (value === 'low' || value === 'medium' || value === 'high') next.quality = value;
    } else if (key === 'textureStyle') {
      if ((TEXTURE_STYLES as readonly unknown[]).includes(value)) next.textureStyle = value;
    } else if (key === 'portraitFinish') {
      if ((PORTRAIT_FINISHES as readonly unknown[]).includes(value)) next.portraitFinish = value;
    } else if (key === 'filter') {
      if ((CHARACTER_FILTERS as readonly unknown[]).includes(value)) next.filter = value;
    } else if (key === 'wireframe') {
      if ((WIREFRAMES as readonly unknown[]).includes(value)) next.wireframe = value;
    } else if (key in VIEW_OPTION_RANGES) {
      const [min, max] = VIEW_OPTION_RANGES[key as keyof typeof VIEW_OPTION_RANGES];
      if (typeof value === 'number' && Number.isFinite(value)) next[key] = Math.min(max, Math.max(min, value));
    } else if (typeof value === 'boolean') next[key] = value;
  }
  return next as unknown as ViewOptions;
}

/** Slots people may hide. Bodies, faces and clothes that must be worn always show. */
export function hideableSlots(registry: PartRegistry): SlotDef[] {
  return registry.slots.filter((s) => s.hideable ?? s.optional);
}

/** The character as drawn with some slots hidden. The original is left alone. */
export function withHidden(registry: PartRegistry, character: CharacterData, hidden: SlotId[]): CharacterData {
  const off = hideableSlots(registry).filter((s) => hidden.includes(s.id));
  if (!off.length) return character;
  const next = { ...character, parts: { ...character.parts, ...Object.fromEntries(off.map((s) => [s.id, null])) } };
  // A face scan can bring its own hair and beard.
  if (next.likeness && hidden.includes('hair')) next.likeness = { ...next.likeness, hair: false };
  return next;
}
