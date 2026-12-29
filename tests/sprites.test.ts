import { describe, expect, it } from 'vitest';
import { DIRECTIONS, SpritePlayer, directionAngle, directionFrom, frameRect, frameTimes, layoutSheet, sheetData, turnDirection, type ClipFrames } from '../src/sprites';
import { zip } from '../src/sprites/zip';

const clip = (more: Partial<ClipFrames> = {}): ClipFrames => ({ width: 40, height: 60, origin: { x: 20, y: 50 }, frames: 4, frameMs: 100, loop: true, ...more });
const sheet = (clips: Record<string, ClipFrames>) => sheetData(layoutSheet(clips), { name: 'Wren', style: 'pixel', image: 'wren.png' });
const image = {} as CanvasImageSource;

describe('directions', () => {
  it('follows movement on the screen, y down', () => {
    const moves = [[0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1]] as const;
    expect(moves.map(([x, y]) => directionFrom(x, y))).toEqual([...DIRECTIONS]);
    expect(directionFrom(0.2, 5)).toBe('S');
    expect(directionFrom(0, 0)).toBeNull();
    expect(directionFrom(NaN, 1)).toBeNull();
  });

  it('turns the character towards the side it is named for', () => {
    // The body faces +z, the viewer; a turn about y moves its front to (sin, cos).
    for (const d of DIRECTIONS) expect(directionFrom(Math.sin(directionAngle(d)), Math.cos(directionAngle(d)))).toBe(d);
    expect(turnDirection('S', -1)).toBe('SE');
    expect(turnDirection('SE', 9)).toBe('S');
  });
});

describe('sheets', () => {
  it('keeps every frame on the image and apart from the others', () => {
    const { clips, width, height } = layoutSheet({ a: clip({ frames: 12, width: 200 }), b: clip({ frames: 12, width: 200, height: 90 }), c: clip() });
    const rects = Object.values(clips).flatMap((c) => DIRECTIONS.flatMap((d) => Array.from({ length: c.frames }, (_, i) => frameRect(c, d, i))));
    expect(width).toBeLessThanOrEqual(4096);
    for (const [i, r] of rects.entries()) {
      expect(r.x + r.w <= width && r.y + r.h <= height).toBe(true);
      for (const o of rects.slice(i + 1)) expect(r.x + r.w <= o.x || o.x + o.w <= r.x || r.y + r.h <= o.y || o.y + o.h <= r.y).toBe(true);
    }
  });

  it('names frames by clip, direction and number', () => {
    const data = sheet({ walk: clip() });
    expect(data.animations['walk/W']).toEqual(['walk/W/0', 'walk/W/1', 'walk/W/2', 'walk/W/3']);
    expect(data.frames['walk/W/1']).toEqual({ frame: { x: 40, y: 120, w: 40, h: 60 }, anchor: { x: 0.5, y: 50 / 60 } });
  });

  it('samples loops without their end, and other clips up to it', () => {
    expect(frameTimes(1, true, 4)).toEqual({ times: [0, 0.25, 0.5, 0.75], frameMs: 250 });
    const once = frameTimes(1, false, 5).times;
    expect(once).toHaveLength(5);
    expect(once[4]).toBeGreaterThan(0.98);
    expect(once[4]).toBeLessThan(1);
    expect(frameTimes(0, true, 8).times).toEqual([0]);
  });
});

describe('SpritePlayer', () => {
  const data = sheet({ idle: clip(), walk: clip(), draw: clip({ loop: false, next: 'aim' }), aim: clip(), hit: clip({ loop: false }), death: clip({ loop: false, hold: true }) });

  it('loops, follows up, returns to rest and holds', () => {
    const p = new SpritePlayer(image, data);
    p.play('walk');
    p.update(0.25);
    p.play('walk'); // every tick: carries on
    expect(p.frame).toBe(2);
    p.update(0.3);
    expect([p.playing, p.frame]).toEqual(['walk', 1]);
    p.play('draw');
    p.update(0.41);
    expect(p.playing).toBe('aim');
    p.play('hit');
    p.update(0.41);
    expect(p.playing).toBe('idle');
    p.play('death');
    p.update(9);
    expect([p.playing, p.frame]).toEqual(['death', 3]);
    expect(p.play('fly')).toBe(false);
  });

  it('starts over when the only clip ends', () => {
    const p = new SpritePlayer(image, sheet({ wave: clip({ loop: false }) }));
    p.update(1.25);
    expect([p.playing, p.frame]).toEqual(['wave', 0]);
  });

  it('draws the facing row with the feet on the spot', () => {
    const p = new SpritePlayer(image, data);
    p.face(1, 0);
    const calls: unknown[][] = [];
    p.draw({ drawImage: (...a: unknown[]) => calls.push(a) } as unknown as CanvasRenderingContext2D, 100, 200, 2);
    expect(calls).toEqual([[image, 0, 360, 40, 60, 60, 100, 80, 120]]);
  });
});

it('zips files so standard tools read them', () => {
  const file = zip({ 'a.txt': new TextEncoder().encode('123456789') });
  const view = new DataView(file.buffer);
  expect(view.getUint32(0, true)).toBe(0x04034b50);
  expect(view.getUint32(14, true)).toBe(0xcbf43926); // the CRC-32 check value
  expect(new TextDecoder().decode(file.subarray(35, 44))).toBe('123456789');
  expect(view.getUint32(file.length - 22, true)).toBe(0x06054b50);
  expect(view.getUint32(file.length - 6, true)).toBe(44); // where the directory starts
});
