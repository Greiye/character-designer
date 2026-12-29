// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { IconQueue, PartRegistry, createCharacter, iconCharacter, setPart } from '../src/core';
import { placeholderRegistry } from '../src/content/placeholder';
import { OPTION_SHOTS } from '../src/content/placeholder/icons';
import { placeholderPackThree } from '../src/content/placeholder/three';

const registry = new PartRegistry(placeholderRegistry);
const wear = (parts: Record<string, string>) =>
  Object.entries(parts).reduce((c, [slot, part]) => setPart(registry, c, slot, part), createCharacter(registry));

describe('option icons', () => {
  it('has a picture for every slot, of slots and points that exist', () => {
    expect(Object.keys(OPTION_SHOTS).sort()).toEqual(registry.slots.map((s) => s.id).sort());
    const bones = ['hips', 'chest', 'leftHand', 'leftFoot', 'leftLowerArm', 'leftLowerLeg'];
    for (const shot of Object.values(OPTION_SHOTS)) {
      expect([...Object.keys(placeholderPackThree.anchors!), ...bones]).toContain(shot.at);
      for (const slot of [...shot.keep, ...Object.keys(shot.wear ?? {})]) expect(registry.slot(slot)).toBeDefined();
      for (const part of Object.values(shot.wear ?? {})) if (part) expect(registry.part(part)).toBeDefined();
    }
  });

  it('puts the option on and takes off what would cover it', () => {
    const character = { ...wear({ hat: 'hat.helmet', glasses: 'glasses.shades', hair: 'hair.long', body: 'body.female' }), face: { expression: 'wink', paint: 'data:x' } };
    const shown = iconCharacter(registry, character, 'hair', 'hair.bob', OPTION_SHOTS.hair!);
    expect(shown.parts).toMatchObject({ hair: 'hair.bob', hat: null, glasses: null, body: 'body.female' });
    expect(shown.face).toEqual({ expression: 'neutral' });
    expect(iconCharacter(registry, character, 'shoes', 'shoes.boots', OPTION_SHOTS.shoes!).parts).toMatchObject({ shoes: 'shoes.boots', bottom: null });
    const loose = { ...wear({ shoulders: 'shoulders.soldier' }), piecesOff: ['shoulders.left'] };
    expect(iconCharacter(registry, loose, 'shoulders', 'shoulders.soldier', OPTION_SHOTS.shoulders!).piecesOff).toBeUndefined();
    expect(character.parts.hat).toBe('hat.helmet');
  });

  it('shows a race in its own skin', () => {
    const shown = iconCharacter(registry, createCharacter(registry), 'race', 'race.orc', OPTION_SHOTS.race!);
    expect(shown.tints.skin).toBe(registry.part('race.orc')!.palettes!.skin![0]);
  });

  it('draws one at a time, keeps pictures, and drops what is no longer wanted', async () => {
    const queue = new IconQueue();
    const target = document.createElement('canvas');
    const c = createCharacter(registry);
    let busy = 0;
    const paint = vi.fn(async () => {
      expect(++busy).toBe(1);
      await new Promise((r) => setTimeout(r, 2));
      busy--;
      return document.createElement('canvas');
    });
    const draw = (character = c, style = '', signal?: AbortSignal) => queue.draw(target, character, 'hair', style, signal, paint);
    await Promise.all([draw(), draw(wear({ hair: 'hair.bob' }))]);
    expect(paint).toHaveBeenCalledTimes(2);
    await draw();
    expect(paint).toHaveBeenCalledTimes(2);
    await draw(c, 'patterned');
    expect(paint).toHaveBeenCalledTimes(3);
    const abort = new AbortController();
    const dropped = draw(c, 'painted', abort.signal);
    abort.abort();
    await dropped;
    await queue.stop();
    expect(paint).toHaveBeenCalledTimes(3);
  });

  it('goes on after a picture fails', async () => {
    const queue = new IconQueue();
    const target = document.createElement('canvas');
    const c = createCharacter(registry);
    await expect(queue.draw(target, c, 'hair', 'a', undefined, () => Promise.reject(new Error('no')))).rejects.toThrow('no');
    await expect(queue.draw(target, c, 'hair', 'b', undefined, async () => target)).resolves.toBe(true);
  });
});
