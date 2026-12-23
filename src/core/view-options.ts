import type { PartRegistry } from './registry';
import type { CharacterData, HexColor, SlotDef, SlotId } from './types';

/**
 * View options: how a character is shown (motion, physics, wind, light,
 * camera...), never what it is. They are not part of the character file.
 *
 * `VIEW_OPTION_GROUPS` describes every control, so the designer's panel, the
 * defaults and the clean-up of saved settings all come from one list.
 */
export type ViewQuality = 'low' | 'medium' | 'high';

export interface ViewOptions {
  motion: { idle: boolean; blink: boolean; speed: number };
  hair: { physics: boolean; bounce: number };
  /** Clothes and what hangs from the character: scarf, pendant, earrings. */
  cloth: { physics: boolean; looseness: number };
  /** `direction` is where the wind comes from, in degrees: 0 is the character's front, 90 its left. */
  wind: { on: boolean; strength: number; direction: number };
  /** Slots switched off (`{ hat: false }`). Only slots `hideableSlots` lists can be hidden. */
  show: Record<SlotId, boolean>;
  detail: { fabric: boolean; skin: boolean; shadows: boolean };
  /** `direction` turns the lights around the character, in degrees. */
  light: { brightness: number; direction: number };
  camera: { autoRotate: boolean; rotateSpeed: number; zoom: number };
  background: { custom: boolean; color: HexColor };
  quality: { level: ViewQuality };
}

export type ViewOptionGroupId = keyof ViewOptions;

/** Any part of the options: what `setOptions` takes. */
export type ViewOptionsPatch = { [G in ViewOptionGroupId]?: Partial<ViewOptions[G]> };

interface ControlBase {
  key: string;
  label: string;
  /** Toggle in the same group that must be on for this control to matter. */
  needs?: string;
}
export type ViewOptionControl =
  | (ControlBase & { type: 'toggle'; default: boolean })
  | (ControlBase & { type: 'slider'; default: number; min: number; max: number; step: number; unit?: '×' | '°' })
  | (ControlBase & { type: 'color'; default: HexColor })
  | (ControlBase & { type: 'choice'; default: string; choices: { id: string; label: string }[] });

export interface ViewOptionGroup {
  id: ViewOptionGroupId;
  label: string;
  /** Empty for `show`: its switches are the registry's hideable slots. */
  controls: ViewOptionControl[];
}

export const VIEW_OPTION_GROUPS: readonly ViewOptionGroup[] = [
  {
    id: 'motion',
    label: 'Motion',
    controls: [
      { key: 'idle', label: 'Idle movement', type: 'toggle', default: true },
      { key: 'blink', label: 'Blinking', type: 'toggle', default: true },
      { key: 'speed', label: 'Animation speed', type: 'slider', default: 1, min: 0.25, max: 2, step: 0.05, unit: '×' },
    ],
  },
  {
    id: 'hair',
    label: 'Hair physics',
    controls: [
      { key: 'physics', label: 'Hair moves', type: 'toggle', default: true },
      { key: 'bounce', label: 'Bounce', type: 'slider', default: 1, min: 0, max: 2, step: 0.05, unit: '×', needs: 'physics' },
    ],
  },
  {
    id: 'cloth',
    label: 'Clothing physics',
    controls: [
      { key: 'physics', label: 'Clothes move', type: 'toggle', default: true },
      { key: 'looseness', label: 'Looseness', type: 'slider', default: 1, min: 0, max: 2, step: 0.05, unit: '×', needs: 'physics' },
    ],
  },
  {
    id: 'wind',
    label: 'Wind',
    controls: [
      { key: 'on', label: 'Wind', type: 'toggle', default: false },
      { key: 'strength', label: 'Strength', type: 'slider', default: 1, min: 0.1, max: 2, step: 0.05, unit: '×', needs: 'on' },
      { key: 'direction', label: 'Comes from', type: 'slider', default: 90, min: 0, max: 360, step: 5, unit: '°', needs: 'on' },
    ],
  },
  { id: 'show', label: 'Show', controls: [] },
  {
    id: 'detail',
    label: 'Detail',
    controls: [
      { key: 'fabric', label: 'Fabric weave and seams', type: 'toggle', default: true },
      { key: 'skin', label: 'Skin detail', type: 'toggle', default: true },
      { key: 'shadows', label: 'Shadows', type: 'toggle', default: true },
    ],
  },
  {
    id: 'light',
    label: 'Lighting',
    controls: [
      { key: 'brightness', label: 'Brightness', type: 'slider', default: 1, min: 0.2, max: 2, step: 0.05, unit: '×' },
      { key: 'direction', label: 'Light direction', type: 'slider', default: 0, min: -180, max: 180, step: 5, unit: '°' },
    ],
  },
  {
    id: 'camera',
    label: 'Camera',
    controls: [
      { key: 'autoRotate', label: 'Auto-rotate', type: 'toggle', default: false },
      { key: 'rotateSpeed', label: 'Rotate speed', type: 'slider', default: 1, min: 0.25, max: 4, step: 0.25, unit: '×', needs: 'autoRotate' },
      { key: 'zoom', label: 'Zoom', type: 'slider', default: 1, min: 0.5, max: 3, step: 0.05, unit: '×' },
    ],
  },
  {
    id: 'background',
    label: 'Background',
    controls: [
      { key: 'custom', label: 'Custom color', type: 'toggle', default: false },
      { key: 'color', label: 'Color', type: 'color', default: '#24344a', needs: 'custom' },
    ],
  },
  {
    id: 'quality',
    label: 'Quality',
    controls: [
      {
        key: 'level',
        label: 'Level',
        type: 'choice',
        default: 'high',
        choices: [
          { id: 'low', label: 'Low' },
          { id: 'medium', label: 'Medium' },
          { id: 'high', label: 'High' },
        ],
      },
    ],
  },
];

export function defaultViewOptions(): ViewOptions {
  return Object.fromEntries(
    VIEW_OPTION_GROUPS.map((g) => [g.id, Object.fromEntries(g.controls.map((c) => [c.key, c.default]))]),
  ) as unknown as ViewOptions;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function clean(control: ViewOptionControl, value: unknown): unknown {
  switch (control.type) {
    case 'toggle':
      return typeof value === 'boolean' ? value : undefined;
    case 'slider':
      return typeof value === 'number' && Number.isFinite(value) ? Math.min(control.max, Math.max(control.min, value)) : undefined;
    case 'color':
      return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : undefined;
    case 'choice':
      return control.choices.some((c) => c.id === value) ? value : undefined;
  }
}

/** `base` with `patch` on top, as a new object. Sliders are clamped; anything unknown or of the wrong type is ignored, so saved settings are safe to pass. */
export function mergeViewOptions(base: ViewOptions, patch: unknown): ViewOptions {
  const out = Object.fromEntries(VIEW_OPTION_GROUPS.map((g) => [g.id, { ...base[g.id] }])) as Record<ViewOptionGroupId, Record<string, unknown>>;
  if (!isObject(patch)) return out as unknown as ViewOptions;
  for (const group of VIEW_OPTION_GROUPS) {
    const values = Object.hasOwn(patch, group.id) ? patch[group.id] : undefined;
    if (!isObject(values)) continue;
    if (group.id === 'show') {
      for (const [slot, on] of Object.entries(values)) {
        if (on === false) out.show[slot] = false;
        else if (on === true) delete out.show[slot];
      }
      continue;
    }
    for (const control of group.controls) {
      const value = clean(control, values[control.key]);
      if (value !== undefined) out[group.id][control.key] = value;
    }
  }
  return out as unknown as ViewOptions;
}

/** `base` with one group (or everything) back at its defaults. */
export function resetViewOptions(base: ViewOptions, group?: ViewOptionGroupId): ViewOptions {
  const defaults = defaultViewOptions();
  return group ? { ...mergeViewOptions(base, null), [group]: defaults[group] } : defaults;
}

/** Slots that can be hidden. Body, face and outfit can't, so a character is always dressed. */
export function hideableSlots(registry: PartRegistry): SlotDef[] {
  return registry.slots.filter((slot) => slot.optional || slot.hideable);
}

/** Slots switched off in `show`. */
export function hiddenSlots(registry: PartRegistry, show: Record<SlotId, boolean>): SlotId[] {
  return hideableSlots(registry).filter((slot) => show[slot.id] === false).map((slot) => slot.id);
}

/** The character as drawn, with the hidden slots empty. The one passed in is never changed. */
export function visibleCharacter(character: CharacterData, hidden: readonly SlotId[]): CharacterData {
  if (!hidden.length) return character;
  return { ...character, parts: { ...character.parts, ...Object.fromEntries(hidden.map((slot) => [slot, null])) } };
}
