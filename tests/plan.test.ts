import { describe, expect, it } from 'vitest';
import { checkCoverage, createCharacter, setPart, setTint } from '../src/core';
import { planLayers, type Layered2DPack } from '../src/renderers/layered2d';
import { tiny } from './helpers';

const pack: Layered2DPack = {
  registry: 'tiny',
  renderer: '2d',
  canvas: { width: 10, height: 10 },
  parts: {
    'body.a': { layers: [{ src: 'body-a.png', z: 20, tint: 'skin' }] },
    'body.b': { layers: [{ src: 'body-b.png', z: 20, tint: 'skin' }] },
    'hair.short': {
      layers: [
        { src: 'short-front.png', z: 60, tint: 'hair' },
        { src: 'short-back.png', z: 10, tint: 'hair' },
      ],
    },
    'hair.long': {
      layers: [{ src: 'long.png', z: 60, tint: 'hair' }],
      variantsBy: 'body',
      variants: { 'body.b': [{ src: 'long-for-b.png', z: 60, tint: 'hair' }] },
    },
    'hat.cap': { layers: [{ src: 'cap.png', z: 70 }, { src: 'cap-band.png', z: 70, tint: 'hair' }] },
  },
};

describe('planLayers', () => {
  it('sorts back to front and resolves tints', () => {
    const r = tiny();
    const c = setTint(r, createCharacter(r), 'hair', '#ff0000');
    expect(planLayers(r, pack, c)).toEqual([
      { slot: 'hair', part: 'hair.short', src: 'short-back.png', z: 10, tint: '#ff0000' },
      { slot: 'body', part: 'body.a', src: 'body-a.png', z: 20, tint: '#f0c8a0' },
      { slot: 'hair', part: 'hair.short', src: 'short-front.png', z: 60, tint: '#ff0000' },
    ]);
  });

  it('picks the variant for the equipped body', () => {
    const r = tiny();
    let c = setPart(r, createCharacter(r), 'hair', 'hair.long');
    expect(planLayers(r, pack, c).map((l) => l.src)).toEqual(['body-a.png', 'long.png']);
    c = setPart(r, c, 'body', 'body.b');
    expect(planLayers(r, pack, c).map((l) => l.src)).toEqual(['body-b.png', 'long-for-b.png']);
  });

  it('keeps layer order on equal z and leaves untinted layers alone', () => {
    const r = tiny();
    const c = setPart(r, createCharacter(r), 'hat', 'hat.cap');
    const top = planLayers(r, pack, c).filter((l) => l.z === 70);
    expect(top).toEqual([
      { slot: 'hat', part: 'hat.cap', src: 'cap.png', z: 70, tint: null },
      { slot: 'hat', part: 'hat.cap', src: 'cap-band.png', z: 70, tint: '#222222' },
    ]);
  });

  it('skips parts the pack has no art for', () => {
    const r = tiny();
    const partial = { ...pack, parts: { 'body.a': pack.parts['body.a']! } };
    expect(planLayers(r, partial, createCharacter(r)).map((l) => l.src)).toEqual(['body-a.png']);
    expect(checkCoverage(r, partial).missing).toEqual(['body.b', 'hair.short', 'hair.long', 'hat.cap']);
  });

  it('reports pack entries the registry does not know', () => {
    const r = tiny();
    const extra = { ...pack, parts: { ...pack.parts, 'hair.ghost': { layers: [] } } };
    expect(checkCoverage(r, extra)).toEqual({ missing: [], unknown: ['hair.ghost'] });
  });
});
