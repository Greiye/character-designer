import { describe, expect, it } from 'vitest';
import { DEFAULT_VIEW_OPTIONS, PartRegistry, WIREFRAMES, applySet, createCharacter, hideableSlots, mergeViewOptions, withHidden } from '../src/core';
import { placeholderRegistry } from '../src/content/placeholder';

const registry = new PartRegistry(placeholderRegistry);

describe('view options', () => {
  it('merges changes, ignores wrong types and keeps numbers in range', () => {
    const next = mergeViewOptions(DEFAULT_VIEW_OPTIONS, {
      idle: false, speed: 99, hairBounce: 'x', background: 'red', quality: 'ultra', hidden: ['hat', 3, 'hat'], nonsense: 1,
    });
    expect(next).toEqual({ ...DEFAULT_VIEW_OPTIONS, idle: false, speed: 2, hidden: ['hat'] });
    expect(mergeViewOptions(next, null)).toEqual(next);
    expect(DEFAULT_VIEW_OPTIONS.hidden).toEqual([]);
  });

  it('takes known filters only and keeps the outline in range', () => {
    const next = mergeViewOptions(DEFAULT_VIEW_OPTIONS, { filter: 'cel', outline: 9 });
    expect([next.filter, next.outline]).toEqual(['cel', 2]);
    expect(mergeViewOptions(next, { filter: 'sepia' }).filter).toBe('cel');
  });

  it('takes known wireframes only', () => {
    for (const wireframe of WIREFRAMES) expect(mergeViewOptions(DEFAULT_VIEW_OPTIONS, { wireframe }).wireframe).toBe(wireframe);
    expect(mergeViewOptions(DEFAULT_VIEW_OPTIONS, { wireframe: 'x' as never }).wireframe).toBe('off');
    expect(mergeViewOptions(DEFAULT_VIEW_OPTIONS, { cinematic: 1 as never }).cinematic).toBe(DEFAULT_VIEW_OPTIONS.cinematic);
  });

  it('hides hair, gloves, armor and extras, never the body, face or clothes that must be worn', () => {
    expect(hideableSlots(registry).map((s) => s.id)).toEqual([
      'hair', 'beard', 'gloves', 'chest', 'shoulders', 'arms', 'belt', 'legs', 'back', 'hat', 'glasses', 'mask', 'earrings', 'neck',
    ]);
    const character = { ...applySet(registry, createCharacter(registry), 'soldier'), likeness: { id: 'x', name: 'X' } };
    const shown = withHidden(registry, character, ['hair', 'top', 'chest', 'body', 'eyes']);
    expect(shown.parts).toEqual({ ...character.parts, hair: null, chest: null });
    expect(shown.likeness?.hair).toBe(false);
    expect(character.parts.hair).toBe('hair.crop');
    expect(withHidden(registry, character, [])).toBe(character);
  });
});

describe('surroundings options', () => {
  it('keeps the scene and elements only when they are ids', () => {
    const on = mergeViewOptions(DEFAULT_VIEW_OPTIONS, { scene: 'white', elements: ['chest', 4, 'chest', 'tree'], tPose: true });
    expect([on.scene, on.elements, on.tPose]).toEqual(['white', ['chest', 'tree'], true]);
    expect(mergeViewOptions(on, { scene: 5, elements: 'tree', tPose: 'no' })).toEqual(on);
    expect(mergeViewOptions(on, { scene: null }).scene).toBeNull();
    expect(DEFAULT_VIEW_OPTIONS.elements).toEqual([]);
  });
});
