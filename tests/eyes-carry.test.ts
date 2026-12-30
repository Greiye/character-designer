import { describe, expect, it } from 'vitest';
import { PLACEHOLDER_SHAPE, PLACEHOLDER_SHAPE_PRESETS, carryEyes } from '../src/content/placeholder';

describe('carryEyes', () => {
  it('changes nothing on a face without eye sliders', () => {
    expect(carryEyes({})).toEqual(carryEyes({ eyeWidth: 0, upperLid: 0 }));
  });
  it('gives the other looks wider, taller and tilted eyes', () => {
    const plain = carryEyes({});
    expect(carryEyes({ eyeWidth: 1 }).wide).toBeGreaterThan(plain.wide);
    expect(carryEyes({ eyeHeight: 1 }).high).toBeGreaterThan(plain.high);
    expect(carryEyes({ outerCorner: 1 }).tilt).not.toBe(plain.tilt);
  });
  it('presets only set sliders that exist', () => {
    const ids = new Set(PLACEHOLDER_SHAPE.map((s) => s.id));
    for (const preset of PLACEHOLDER_SHAPE_PRESETS) for (const id of Object.keys(preset.values)) expect(ids).toContain(id);
  });
});
