import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CubismCore } from '../src/demo/live2d/core';
import { Live2dModel, modelsIn } from '../src/demo/live2d/model';
import { readCurve } from '../src/demo/live2d/motion';
import { unzip, type Files } from '../src/demo/live2d/zip';
import { zip } from '../src/sprites/zip';
import { standInCore, standInModel } from './live2d-stand-in';

const text = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const files = (): Files =>
  new Map([...Object.entries(standInModel).map(([path, value]) => [path, async () => text(value)] as const), ['Stand In/textures/colors.png', async () => new Uint8Array([1])] as const]);

async function open(from = files()) {
  vi.stubGlobal('createImageBitmap', async () => ({ width: 4, height: 4, close() {} }));
  return Live2dModel.open(standInCore() as unknown as CubismCore, from, modelsIn(from)[0]!);
}
const run = (model: Live2dModel, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) model.update(1 / 60);
};

afterEach(() => vi.unstubAllGlobals());

describe('Live2D files', () => {
  it('reads a .zip', async () => {
    const read = await unzip(new Blob([zip({ 'a/b.model3.json': text({ hi: 1 }), 'c.txt': text('c') })]));
    expect(modelsIn(read)).toEqual(['a/b.model3.json']);
    expect(new TextDecoder().decode(await read.get('a/b.model3.json')!())).toBe('{"hi":1}');
    await expect(unzip(new Blob(['no']))).rejects.toThrow('not a .zip');
  });

  it('follows every kind of curve', () => {
    const curve = readCurve([0, 0, 0, 1, 10, 2, 2, 20, 3, 3, 5, 1, 3.3, 5, 3.6, 8, 4, 8]);
    expect([-1, 0.5, 1.5, 2.5, 4, 9].map(curve)).toEqual([0, 5, 10, 5, 8, 8]);
    expect(curve(3.5)).toBeGreaterThan(5);
    expect(curve(3.5)).toBeLessThan(8);
  });

  it('says which file is missing, and does without extras', async () => {
    const some = files();
    some.delete('Stand In/hair.physics3.json');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await open(some);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    some.delete('Stand In/Stand In.moc3');
    await expect(open(some)).rejects.toThrow('Stand In.moc3 is missing');
  });
});

describe('a Live2D model', () => {
  it('blinks, looks, talks and makes faces', async () => {
    const model = await open();
    run(model, 1);
    expect(model.value('ParamEyeLOpen')).toBeCloseTo(1);
    model.face = { blink: 1 };
    model.look = [1, 0];
    run(model, 1);
    expect(model.value('ParamEyeLOpen')).toBe(0);
    expect(model.value('ParamAngleX')).toBeCloseTo(30, 0);
    model.face = { blink: 0, mouth: 'a' };
    run(model, 0.5);
    expect(model.value('ParamMouthOpenY')).toBeCloseTo(1, 1);
    model.face = { mouth: 'rest' };
    model.express('Squint');
    run(model, 1);
    expect(model.value('ParamMouthOpenY')).toBeCloseTo(0, 1);
    expect(model.value('ParamEyeLOpen')).toBeCloseTo(0.5, 1);
    // It has no file for this one.
    model.express('surprised');
    run(model, 1);
    expect(model.value('ParamEyeLOpen')).toBeCloseTo(1.3, 1);
    model.express(null);
    run(model, 1);
    expect(model.value('ParamEyeLOpen')).toBeCloseTo(1, 1);
  });

  it('plays a motion, swaps arms for it, and goes back to idling', async () => {
    const model = await open();
    const { opacities } = model.cubism.parts;
    run(model, 1);
    await new Promise((r) => setTimeout(r));
    expect([...opacities]).toEqual([1, 0]);
    expect(model.motions.map((m) => m.label)).toEqual(['rest', 'wave']);
    await model.play('Tap/0');
    run(model, 0.9);
    expect(model.value('ParamWave')).toBeGreaterThan(0.8);
    expect(opacities[1]).toBeGreaterThan(0.9);
    run(model, 0.2);
    await new Promise((r) => setTimeout(r));
    run(model, 2);
    expect(model.value('ParamWave')).toBeCloseTo(0, 1);
    expect(opacities[0]).toBeGreaterThan(0.9);
  });

  it('swings hair behind the head, then hangs still', async () => {
    const model = await open();
    run(model, 1);
    expect(model.value('ParamHair')).toBeCloseTo(0, 2);
    model.look = [1, 0];
    let most = 0;
    for (let i = 0; i < 60; i++) {
      model.update(1 / 60);
      most = Math.max(most, Math.abs(model.value('ParamHair')));
    }
    expect(most).toBeGreaterThan(0.1);
    run(model, 8);
    expect(Math.abs(model.value('ParamHair'))).toBeLessThan(0.05);
  });
});
