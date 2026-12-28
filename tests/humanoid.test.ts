import { describe, expect, it } from 'vitest';
import { HUMANOID_FACE_LAYOUT, faceUnitToCm } from '../src/content/humanoid';
import { above, below, clip, crossing, outside } from '../src/content/humanoid/planes';
import { placeholderPackThree } from '../src/content/placeholder/three';

describe('Humanoid head and planes', () => {
  it('places the face layout on the eyes and mouth of the head', () => {
    const [ex, ey] = faceUnitToCm(128 + HUMANOID_FACE_LAYOUT.eyeX, HUMANOID_FACE_LAYOUT.eyeY);
    expect(ex).toBeCloseTo(2.7, 1);
    expect(ey).toBeCloseTo(169, 0);
    expect(faceUnitToCm(128, HUMANOID_FACE_LAYOUT.mouthY)[1]).toBeCloseTo(161.6, 0);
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
