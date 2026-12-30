/** Glasses, earrings and the headband, cut to the low-poly head. Hats and the helmet are solid objects baked in (`figure.ts`). */
import { faceUnitToCm } from '../humanoid';
import { lowPolyLayout } from './features';
import { HEAD_SIDES, ON_HEAD, strip, wrap, type Body } from './body';
import type { Corner, Paint, Sculpt, Vec3, Weights } from './sculpt';

/** A wire ring: `at(turn, radius)` gives its points, `out` is across the ring. */
function ring(s: Sculpt, at: (turn: number, radius: number) => Vec3, out: Vec3, r: number, thick: number, sides: number, w: Weights, paint: Paint): void {
  const rows = Array.from({ length: sides + 1 }, (_, i) =>
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]): Corner => {
      const p = at((i % sides) / sides, r + u! * thick);
      return { p: [p[0] + out[0] * v! * thick, p[1] + out[1] * v! * thick, p[2] + out[2] * v! * thick], w };
    }),
  );
  s.piece(() => s.loft(rows, paint));
}

function glasses(s: Sculpt, body: Body, frame: Paint, lens: Paint | null): void {
  const [x] = faceUnitToCm(128 + lowPolyLayout(body.female).eyeX, 0);
  const y = faceUnitToCm(0, lowPolyLayout(body.female).eyeY)[1] - 0.2;
  const z = body.onHead([0, y, body.faceZ(0, y) + 1.1]).p[2];
  const cx = body.onHead([x + 0.25, y, 0]).p[0];
  const r = 2.35;
  s.both(() => {
    // Turned back a little toward the temples.
    const at = (turn: number, radius: number): Vec3 => {
      const dx = Math.cos(turn * Math.PI * 2) * radius;
      return [cx + dx, y + Math.sin(turn * Math.PI * 2) * radius * 0.92, z - Math.max(0, dx + 1) * 0.3];
    };
    ring(s, at, [0, 0, 1], r, 0.2, 8, ON_HEAD, frame);
    if (lens) s.piece(() => s.fan(Array.from({ length: 8 }, (_, i) => ({ p: at(i / 8, r), w: ON_HEAD })), lens));
    const hinge = at(0, r);
    const temple = [body.head(1 / HEAD_SIDES + 0.03, y, 1.1).p, body.head(2 / HEAD_SIDES, y, 0.9).p, body.head(0.245, y, 0.7).p];
    s.tube([hinge, ...temple].map((p) => ({ p, w: ON_HEAD, size: [0.24, 0.16] })), [1, 0, 0.3], [[-1, -1], [1, -1], [1, 1], [-1, 1]], frame, true);
  });
  s.piece(() => s.tube([-1, 0, 1].map((k) => ({ p: [k * (cx - r), y + 0.5 - Math.abs(k) * 0.3, z + 0.1], w: ON_HEAD, size: [0.2, 0.2] })), [0, 0, 1], [[-1, -1], [1, -1], [1, 1], [-1, 1]], frame));
}

/** Just under the ear. */
const LOBE: Vec3 = [7.7, 163.2, 1.2];
const GOLD: Paint = { tint: 'accent', tile: 'metal' };

const GEAR: Record<string, (s: Sculpt, body: Body) => void> = {
  'acc.headband': (s, b) => {
    // Clear of the fullest hair.
    const paint: Paint = { tint: 'accent', tile: 'knit' };
    wrap(s, b, 'head', { from: 173.4, to: 176.6, grow: 3.7, hem: 'both', paint });
    // The knot, with two short ends.
    strip(s, b.head, [[[0.465, 173.6], [0.535, 173.6]], [[0.465, 176.2], [0.535, 176.2]]], 3.6, 1.5, { ...paint, shade: 0.85 });
    for (const side of [1, -1]) strip(s, b.head, [[[0.5 + side * 0.012, 174], [0.5 + side * 0.045, 174]], [[0.5 + side * 0.04, 167.4], [0.5 + side * 0.085, 168.4]]], 3.9, 0.5, paint);
  },
  'acc.glasses': (s, b) => glasses(s, b, { color: '#26262b' }, null),
  'glasses.shades': (s, b) => glasses(s, b, { color: '#17171c' }, { color: '#101016', shade: 1 }),
  'earrings.studs': (s, b) => {
    const [x, y, z] = b.onHead(LOBE).p;
    s.both(() => s.tube([[-0.8, 0], [0, 0.8], [0.8, 0]].map(([d, k]) => ({ p: [x + 0.4, y + d!, z], w: ON_HEAD, size: [k!, k!] })), [1, 0, 0], [[-1, 0], [0, 1], [1, 0], [0, -1]], GOLD));
  },
  'earrings.hoops': (s, b) => {
    const [x, y, z] = b.onHead(LOBE).p;
    s.both(() => {
      // Swings from the lobe.
      const joint = s.joint('hoop', 'head', [x + 0.3, y + 0.4, z], [x + 0.3, y - 3.4, z], { stiffness: 6, drag: 0.1, gravity: 0.8 });
      ring(s, (t, r) => [x + 0.3, y - 1.4 + Math.sin(t * Math.PI * 2) * r, z + Math.cos(t * Math.PI * 2) * r], [1, 0, 0], 1.7, 0.24, 8, [[joint, 1]], GOLD);
    });
  },
};
export const GEAR_PARTS: readonly string[] = Object.keys(GEAR);
export const gear = (s: Sculpt, body: Body, id: string): void => GEAR[id]?.(s, body);
