import { describe, expect, it } from 'vitest';
import {
  CHARACTER_VERSION,
  CharacterFormatError,
  createCharacter,
  importCharacter,
  serializeCharacter,
  setPart,
} from '../src/core';
import schema from '../schema/character.v3.schema.json';
import { tiny } from './helpers';

describe('schema', () => {
  it('round-trips through JSON', () => {
    const r = tiny();
    const c = setPart(r, createCharacter(r, { name: 'Wren', meta: { loreId: 'lore/wren', stats: { hp: 9 } } }), 'hat', 'hat.cap');
    const { character, warnings } = importCharacter(serializeCharacter(c), r);
    expect(warnings).toEqual([]);
    expect(character).toEqual(c);
  });

  it('keeps meta from other tools untouched', () => {
    const r = tiny();
    const c = createCharacter(r, { meta: { ttrpg: { class: 'ranger' } } });
    expect(importCharacter(JSON.parse(serializeCharacter(c)), r).character.meta).toEqual({ ttrpg: { class: 'ranger' } });
  });

  it('falls back to defaults with warnings for content it does not know', () => {
    const r = tiny();
    const raw = {
      ...createCharacter(r),
      registry: 'other-pack',
      parts: { body: 'body.b', hair: 'hair.mohawk', wings: 'wings.big', hat: null },
      tints: { skin: '#ABC', hair: 'green', eyes: '#00ff00' },
    };
    const { character, warnings } = importCharacter(raw, r);
    expect(character.parts).toEqual({ body: 'body.b', hair: 'hair.short', hat: null });
    expect(character.tints).toEqual({ skin: '#aabbcc', hair: '#222222' });
    expect(character.registry).toBe('tiny');
    expect(warnings).toEqual([
      'Made with registry "other-pack", loading into "tiny"',
      'Part "hair.mohawk" isn\'t available for "hair", kept the default',
      'Dropped unknown slot "wings"',
      'Bad color for "hair", kept the default',
      'Dropped unknown tint channel "eyes"',
    ]);
  });

  it('refuses to empty a required slot', () => {
    const r = tiny();
    const raw = { ...createCharacter(r), parts: { hair: null } };
    const { character, warnings } = importCharacter(raw, r);
    expect(character.parts.hair).toBe('hair.short');
    expect(warnings).toEqual(['Slot "hair" can\'t be empty, kept the default']);
  });

  it('rejects files that are not characters', () => {
    const r = tiny();
    expect(() => importCharacter('{nope', r)).toThrow(CharacterFormatError);
    expect(() => importCharacter('[]', r)).toThrow(/object/);
    expect(() => importCharacter({ format: 'other', version: 1 }, r)).toThrow(/Not a character file/);
    expect(() => importCharacter({ format: 'greiye.character' }, r)).toThrow(/version/);
    expect(() => importCharacter({ format: 'greiye.character', version: CHARACTER_VERSION + 1 }, r)).toThrow(
      /Update the designer/,
    );
  });

  it('fills in an id when missing', () => {
    const r = tiny();
    const { character } = importCharacter({ format: 'greiye.character', version: 1 }, r);
    expect(character.id).toBeTruthy();
    expect(character.parts.body).toBe('body.a');
  });
});

describe('JSON Schema file', () => {
  it('matches what the designer writes', () => {
    const c = JSON.parse(serializeCharacter(createCharacter(tiny())));
    expect(Object.keys(c).sort()).toEqual([...schema.required, 'check'].sort());
    expect(Object.keys(schema.properties).sort()).toEqual([...schema.required, 'piecesOff', 'outfits', 'outfit', 'pose', 'personality', 'stats', 'face', 'shape', 'likeness', 'model', 'skin', 'check'].sort());
    expect(c.check).toMatch(new RegExp(schema.properties.check.pattern));
    const traitShape = schema.properties.personality.properties.traits.additionalProperties;
    expect([...traitShape.required].sort()).toEqual(['entry', 'roll', 'text']);
    expect(schema.properties.version.const).toBe(CHARACTER_VERSION);
    for (const color of Object.values(c.tints) as string[]) {
      expect(color).toMatch(new RegExp(schema.properties.tints.additionalProperties.pattern));
    }
  });
});
