import { describe, expect, it } from 'vitest';
import { PartRegistry } from '../src/core';
import { placeholderRegistry } from '../src/content/placeholder';
import {
  HUMANOID_CLOTHES,
  HUMANOID_CLOTHES_SLOTS,
  HUMANOID_FACE_LAYOUT,
  HUMANOID_TEXTURE_CHANNELS,
  HUMANOID_TRIANGLES,
  faceUnitToCm,
  humanoidData,
  humanoidTriangles,
} from '../src/content/humanoid';
import { above, below, clip, crossing, outside } from '../src/content/humanoid/planes';
import { humanoidGeometry, placeholderPackThree } from '../src/content/placeholder/three';

const registry = new PartRegistry(placeholderRegistry);

describe('Humanoid base mesh', () => {
  it('decodes 402 triangles with both UV sets in range', () => {
    const { positions, uv } = humanoidData();
    expect(HUMANOID_TRIANGLES).toBe(402);
    expect(positions.length).toBe(402 * 9);
    for (const set of [uv.nonOverlapping, uv.overlapping]) {
      expect(set.length).toBe(402 * 6);
      expect(Math.min(...set)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...set)).toBeLessThanOrEqual(1);
    }
    let maxY = 0;
    for (let i = 1; i < positions.length; i += 3) maxY = Math.max(maxY, positions[i]!);
    expect(maxY).toBeCloseTo(180, 0);
  });

  it('labels every triangle with the body region of its UV island', () => {
    const counts: Record<string, number> = {};
    for (const t of humanoidTriangles()) counts[t.region] = (counts[t.region] ?? 0) + 1;
    expect(counts).toEqual({ head: 78, torso: 80, armL: 30, armR: 30, handL: 34, handR: 34, legL: 32, legR: 32, foot: 44, sole: 8 });
    // The character's left is +x.
    for (const t of humanoidTriangles()) {
      if (t.region.endsWith('L')) expect(t.center[0]).toBeGreaterThan(0);
      if (t.region.endsWith('R')) expect(t.center[0]).toBeLessThan(0);
    }
  });

  it('places the face layout on the eye and mouth marks of the textures', () => {
    const [ex, ey] = faceUnitToCm(128 + HUMANOID_FACE_LAYOUT.eyeX, HUMANOID_FACE_LAYOUT.eyeY);
    expect(ex).toBeCloseTo(2.7, 1);
    expect(ey).toBeCloseTo(169, 0);
    expect(faceUnitToCm(128, HUMANOID_FACE_LAYOUT.mouthY)[1]).toBeCloseTo(161.6, 0);
  });

  it('builds geometry in meters and reshapes the body but not the head', () => {
    const avg = humanoidGeometry('nonOverlapping', 'body.average').getAttribute('position');
    const broad = humanoidGeometry('nonOverlapping', 'body.broad').getAttribute('position');
    expect(avg.count).toBe(402 * 3);
    let wider = 0;
    for (let i = 0; i < avg.count; i++) {
      if (avg.getY(i) > 1.5) expect(broad.getX(i)).toBe(avg.getX(i));
      else if (Math.abs(broad.getX(i)) > Math.abs(avg.getX(i)) + 1e-6) wider++;
    }
    expect(wider).toBeGreaterThan(100);
  });

  it('paints every piece of clothing, in registry tint channels', () => {
    for (const part of ['bottom', 'top', 'shoes', 'gloves'].flatMap((slot) => registry.partsFor(slot))) {
      const paints = HUMANOID_CLOTHES[part.id];
      expect(paints?.some((p) => 'fill' in p), part.id).toBe(true);
      expect(HUMANOID_CLOTHES_SLOTS).toContain(part.slot);
    }
    for (const channel of HUMANOID_TEXTURE_CHANNELS) expect(registry.channel(channel), channel).toBeDefined();
  });

  it('cuts triangles along planes, the same on both sides of the body', () => {
    const area = (polygon: number[][]) => {
      let sum = 0;
      polygon.forEach(([x, y], i) => {
        const [u, v] = polygon[(i + 1) % polygon.length]!;
        sum += x! * v! - u! * y!;
      });
      return Math.abs(sum) / 2;
    };
    // The 4th number stands for anything carried along, such as a texture coordinate.
    const right = [[0, 0, 0, 0], [4, 0, 0, 4], [0, 4, 0, 0]];
    const cut = clip(right, [outside(2)]);
    expect(area(cut)).toBeCloseTo(2);
    for (const p of cut) expect(p[3]).toBeCloseTo(p[0]!);
    expect(area(clip(right.map(([x, ...rest]) => [-x!, ...rest]), [outside(2)]))).toBeCloseTo(2);
    expect(area(clip(right, [below(1), above(0)]))).toBeCloseTo(3.5);
    expect(clip(right, [above(5)])).toEqual([]);
    expect(crossing(right, above(1))!.map((p) => p[0]).sort()).toEqual([0, 3]);
    expect(crossing(right, above(5))).toBeNull();
  });

  it('fits attach points onto the Humanoid head and neck', () => {
    const anchors = placeholderPackThree.anchors!;
    expect(anchors.crown!.position[1]).toBeGreaterThan(1.72);
    expect(anchors.crown!.position[1]).toBeLessThan(1.82);
    expect(anchors.eyes!.position[2]).toBeGreaterThan(0.1);
    expect(Math.abs(anchors.earL!.position[0])).toBeLessThan(0.09);
    expect(anchors.neck!.position[1]).toBeCloseTo(1.52, 2);
  });
});
