import { describe, expect, it } from 'vitest';
import { PartRegistry, RegistryError, validateRegistry } from '../src/core';
import { tiny, tinyDef } from './helpers';

describe('registry', () => {
  it('accepts a valid definition', () => {
    expect(validateRegistry(tinyDef)).toEqual([]);
  });

  it('looks things up', () => {
    const r = tiny();
    expect(r.partsFor('hair').map((p) => p.id)).toEqual(['hair.short', 'hair.long']);
    expect(r.slotsIn('look').map((s) => s.id)).toEqual(['body', 'hair']);
    expect(r.fits('hair', 'hair.long')).toBe(true);
    expect(r.fits('hair', 'body.a')).toBe(false);
    expect(r.fits('hair', 'nope')).toBe(false);
  });

  it('picks defaults', () => {
    const r = tiny();
    expect(r.defaultPartFor('body')).toBe('body.a'); // explicit default
    expect(r.defaultPartFor('hair')).toBe('hair.short'); // first part of a required slot
    expect(r.defaultPartFor('hat')).toBeNull(); // optional without default
  });

  it('reports every problem', () => {
    const bad = structuredClone(tinyDef);
    bad.parts.push({ id: 'hair.short', slot: 'hair', label: 'Dupe' });
    bad.parts.push({ id: 'wing.x', slot: 'wings', label: 'X' });
    bad.slots.push({ id: 'cape', label: 'Cape', category: 'nowhere', tintChannels: ['gold'] });
    bad.slots[0]!.defaultPart = 'hair.long';
    bad.tintChannels[0]!.default = 'pink';
    const problems = validateRegistry(bad);
    expect(problems).toEqual(
      expect.arrayContaining([
        'duplicate part id "hair.short"',
        'part "wing.x" uses unknown slot "wings"',
        'slot "cape" uses unknown category "nowhere"',
        'slot "cape" uses unknown tint channel "gold"',
        'required slot "cape" has no parts',
        'slot "body" default part "hair.long" is not one of its parts',
        'tint channel "skin" default is not a hex color',
      ]),
    );
    expect(() => new PartRegistry(bad)).toThrow(RegistryError);
  });

  it('checks sets and replacements for retired parts', () => {
    const bad = structuredClone(tinyDef);
    bad.sets = [{ id: 'x', label: 'X', category: 'nowhere', parts: { hair: null, hat: 'body.a', wings: null }, tints: { gold: '#fff', skin: 'pink' } }];
    bad.retired = { 'hat.cap': {}, 'hat.old': { hat: 'hat.gone' } };
    expect(validateRegistry(bad)).toEqual([
      'set "x" uses unknown category "nowhere"',
      'set "x" empties required slot "hair"',
      'set "x" has no part "body.a" for slot "hat"',
      'set "x" uses unknown slot "wings"',
      'set "x" uses unknown tint channel "gold"',
      'set "x" has bad color "pink"',
      'retired part "hat.cap" is still a part',
      'retired part "hat.old" has no part "hat.gone" for slot "hat"',
    ]);
  });
});
