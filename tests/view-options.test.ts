// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  PartRegistry,
  VIEW_OPTION_GROUPS,
  createCharacter,
  defaultViewOptions,
  hiddenSlots,
  hideableSlots,
  mergeViewOptions,
  resetViewOptions,
  visibleCharacter,
} from '../src/core';
import { placeholderPack2D, placeholderRegistry } from '../src/content/placeholder';
import { Layered2DRenderer } from '../src/renderers/layered2d';

const registry = new PartRegistry(placeholderRegistry);

describe('view options', () => {
  it('has a default inside its range for every control', () => {
    const defaults = defaultViewOptions();
    for (const group of VIEW_OPTION_GROUPS) {
      const values = defaults[group.id] as Record<string, unknown>;
      for (const c of group.controls) {
        expect(values[c.key], `${group.id}.${c.key}`).toBe(c.default);
        if (c.type === 'slider') expect(c.default >= c.min && c.default <= c.max, c.key).toBe(true);
        if (c.needs) expect(group.controls.some((o) => o.key === c.needs && o.type === 'toggle'), c.key).toBe(true);
      }
    }
  });

  it('merges a patch into a copy, clamps sliders and ignores junk', () => {
    const base = defaultViewOptions();
    const next = mergeViewOptions(base, {
      wind: { on: true, strength: 99, direction: 'east' },
      light: { brightness: Number.NaN },
      background: { color: 'red' },
      quality: { level: 'ultra' },
      camera: null,
      nonsense: { on: true },
    });
    expect(next.wind).toEqual({ on: true, strength: 2, direction: 90 });
    expect({ ...next, wind: base.wind }).toEqual(base);
    expect(base.wind.on).toBe(false);
    for (const junk of [null, undefined, 3, 'x', []]) expect(mergeViewOptions(base, junk)).toEqual(base);
  });

  it('resets one group or everything', () => {
    const changed = mergeViewOptions(defaultViewOptions(), { wind: { on: true }, motion: { speed: 2 }, show: { hat: false } });
    expect(resetViewOptions(changed, 'wind')).toEqual({ ...changed, wind: defaultViewOptions().wind });
    expect(resetViewOptions(changed)).toEqual(defaultViewOptions());
  });

  it('hides hair and extras, never the body, face or outfit', () => {
    expect(hideableSlots(registry).map((s) => s.id).sort()).toEqual(['beard', 'earrings', 'glasses', 'hair', 'hat', 'neck']);
    const show = mergeViewOptions(defaultViewOptions(), { show: { hair: false, outfit: false, body: false, hat: false } }).show;
    expect(hiddenSlots(registry, show).sort()).toEqual(['hair', 'hat']);
  });

  it('shows a character without the hidden parts and leaves the original alone', () => {
    const character = createCharacter(registry);
    const seen = visibleCharacter(character, ['hair']);
    expect(seen.parts.hair).toBeNull();
    expect(character.parts.hair).toBe('hair.crop');
    expect(visibleCharacter(character, [])).toBe(character);
  });

  it('offers only what the 2D look can use', () => {
    const renderer = new Layered2DRenderer(registry, placeholderPack2D);
    expect(renderer.optionGroups).toEqual(['show', 'background']);
  });
});
