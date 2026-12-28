/**
 * Eyes, brows and mouth as small solid shapes on the face, one set per
 * expression, viseme and blink. They sit last in the character's mesh, so a
 * new expression only rewrites the end of its buffers.
 */
import type { CharacterData } from '../../core';
import { faceUnitToCm } from '../humanoid';
import { resolveFace, type BrowPose, type BrowStyle, type EyeKind, type EyeStyle, type MouthKind } from '../placeholder/face';
import { HUMANOID_FACE_LAYOUT } from '../humanoid';
import { HEAD_ROWS, type Body } from './body';
import type { Corner, Paint, Sculpt } from './sculpt';

const DARK: Paint = { color: '#1b1518' };
const MOUTH: Paint = { color: '#571c26' };
const TONGUE: Paint = { color: '#b9566a' };
const TEETH: Paint = { color: '#f4f1ea' };
const GLINT: Paint = { color: '#ffffff' };
/** Lips and closed eyes: a darker line in the skin. */
const CREASE: Paint = { tint: 'skin', shade: 0.4 };

type Point = readonly [number, number];

/** Reused corner maker: a point seen from the front, `off` centimeters before the face. */
const front = (body: Body) => (x: number, y: number, off: number): Corner => body.onHead([x, y, body.faceZ(x, y) + off]);

function flat(s: Sculpt, body: Body, outline: readonly Point[], off: number, paint: Paint): void {
  const at = front(body);
  s.piece(() => {
    // Cut along the edges of the head's own faces, so it lies flat on every one of them.
    let cells: Point[][] = [[...outline]];
    for (const [axis, line] of [[0, 0], ...HEAD_ROWS.map((y) => [1, y] as const)] as const) cells = cells.flatMap((c) => [half(c, axis, line, 1), half(c, axis, line, -1)]);
    for (const cell of cells) if (cell.length > 2) s.fan(cell.map(([x, y]) => at(x, y, off)), paint);
  });
}

/** The part of a convex outline on one side of a line. */
function half(points: readonly Point[], axis: 0 | 1, line: number, side: 1 | -1): Point[] {
  const out: Point[] = [];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length]!;
    const [a, b] = [(p[axis] - line) * side, (q[axis] - line) * side];
    if (a >= 0) out.push(p);
    if (a * b < 0) out.push([p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]);
  });
  return out.length > 2 && out.some((p) => Math.abs(p[axis] - line) > 1e-6) ? out : [];
}

/** A bar along a line of points, with thickness `half` up and down and standing `out` off the face. */
function bar(s: Sculpt, body: Body, points: readonly Point[], half: readonly number[], out: number, paint: Paint): void {
  const at = front(body);
  const top = points.map(([x, y], i) => at(x, y + half[i]!, out));
  const low = points.map(([x, y], i) => at(x, y - half[i]!, out));
  s.piece(() => {
    s.loft([low, top], paint, { closed: false });
    if (out < 0.3) return;
    const wall: Paint = { ...paint, shade: (paint.shade ?? 1) * 0.75 };
    s.loft([top, points.map(([x, y], i) => at(x, y + half[i]!, -0.1))], wall, { closed: false });
    s.loft([low, points.map(([x, y], i) => at(x, y - half[i]!, -0.1))], wall, { closed: false });
  });
}

const oval = (cx: number, cy: number, rx: number, ry: number, n = 8, tilt = 0): Point[] =>
  Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    const [x, y] = [Math.cos(a) * rx, Math.sin(a) * ry];
    return [cx + x, cy + y + x * tilt];
  });

function eye(s: Sculpt, body: Body, kind: EyeKind, cx: number, cy: number, side: number, style: EyeStyle): void {
  const rx = style.rx * 0.105;
  let ry = style.ry * 0.082;
  const tilt = style.tilt * side * 0.6;
  if (kind === 'closedUp' || kind === 'closedDown' || kind === 'wink') {
    const bow = kind === 'closedDown' ? -0.35 : 0.45;
    const points = [-1, -0.5, 0, 0.5, 1].map((t): Point => [cx + t * rx * 1.35, cy + bow * (1 - t * t) - bow * 0.5]);
    return bar(s, body, points, [0.1, 0.2, 0.22, 0.2, 0.1], 0.14, DARK);
  }
  if (kind === 'wide') ry *= 1.2;
  const cut = kind === 'half' || style.lidded ? cy + ry * (kind === 'half' ? 0.15 : 0.35) : Infinity;
  const clip = (points: Point[]) => points.map(([x, y]): Point => [x, Math.min(y, cut)]);
  flat(s, body, clip(oval(cx, cy, rx, ry, 8, tilt)), 0.12, DARK);
  flat(s, body, clip(oval(cx, cy - ry * 0.28, rx * 0.66, ry * 0.5, 6, tilt)), 0.18, { tint: 'eyes' });
  if (cut === Infinity) flat(s, body, oval(cx - 0.24, cy + ry * 0.42, 0.17, 0.2, 4), 0.24, GLINT);
  else bar(s, body, [[cx - rx * 1.15, cut], [cx + rx * 1.15, cut]], [0.14, 0.14], 0.24, CREASE);
}

function brow(s: Sculpt, body: Body, pose: BrowPose, cx: number, cy: number, side: number, style: BrowStyle): void {
  const angle = -(pose.angle + style.angle) * 0.75;
  const arch = (style.arch + pose.arch) * 0.055;
  const y = cy + pose.lift * 0.05;
  const thick = 0.24 + style.width * 0.045;
  // t runs from the nose outward.
  const points = [-1, -0.35, 0.35, 1].map((t): Point => [cx + side * t * 1.75, y - t * angle * -1.3 + arch * (1 - t * t)]);
  bar(s, body, points, [thick, thick * 1.05, thick * 0.9, thick * 0.45], 0.75, { tint: 'hair', shade: 0.82, tile: 'hair' });
}

function mouth(s: Sculpt, body: Body, kind: MouthKind, cy: number, width: number): void {
  const w = 1.75 * width;
  const curve = (bend: number, lean = 0) => [-1, -0.5, 0, 0.5, 1].map((t): Point => [t * w, cy + bend * (t * t - 0.4) + lean * t]);
  const lips = (points: Point[]) => bar(s, body, points, [0.12, 0.2, 0.22, 0.2, 0.12], 0.14, CREASE);
  switch (kind) {
    case 'line': return lips(curve(0));
    case 'smile': return lips(curve(0.75));
    case 'frown': return lips(curve(-0.75));
    case 'smirk': return lips(curve(0.35, 0.35));
    case 'grin':
    case 'grit': {
      const up = kind === 'grin' ? 0.5 : -0.25;
      const at = (t: number, y: number): Point => [t * w, cy + y + up * (t * t - 0.4)];
      const ring = (k: number, h: number): Point[] => [at(-k, h * 0.4), at(-k * 0.5, h), at(k * 0.5, h), at(k, h * 0.4), at(k, -h * 0.4), at(k * 0.5, -h), at(-k * 0.5, -h), at(-k, -h * 0.4)];
      flat(s, body, ring(1.1, 0.8), 0.12, MOUTH);
      flat(s, body, ring(0.98, 0.56), 0.18, TEETH);
      return bar(s, body, [at(-0.98, 0), at(0, 0), at(0.98, 0)], [0.05, 0.05, 0.05], 0.22, MOUTH);
    }
    default: {
      // Open: round for "o", a wide bowl for a laugh or a shout.
      const [rx, up, down] = { o: [0.85, 0.95, 1.05], open: [1.3, 0.55, 1.2], laugh: [1.75, 0.5, 1.75], shout: [1.6, 1.15, 1.6] }[kind] as [number, number, number];
      const k = kind === 'o' ? 1 : width;
      const bowl = (f: number, lo = -1): Point[] =>
        ([[-1, 0.35], [-0.6, 1], [0.6, 1], [1, 0.35], [0.8, -0.5], [0.35, -1], [-0.35, -1], [-0.8, -0.5]] as const).map(([x, y]) => [x * rx * k * f, cy + (y > 0 ? y * up : Math.max(lo, y) * down) * f]);
      flat(s, body, bowl(1), 0.12, MOUTH);
      if (kind !== 'o') flat(s, body, [[-0.72, 0.42], [-0.5, 0.88], [0.5, 0.88], [0.72, 0.42]].map(([x, y]): Point => [x! * rx * k, cy + y! * up]), 0.18, TEETH);
      flat(s, body, oval(0, cy - down * 0.62, rx * k * 0.5, down * 0.24, 6), 0.18, TONGUE);
    }
  }
}

/** Most corners a face can take, for the room it gets in the mesh. */
export const FACE_ROOM = 1200;

export function features(s: Sculpt, body: Body, character: CharacterData, state: { expression?: string | null; mouth?: string | null; blink?: number }): void {
  const f = resolveFace(character, { expression: state.expression ?? undefined, mouth: state.mouth, blink: state.blink, layout: HUMANOID_FACE_LAYOUT });
  for (const [i, side] of [-1, 1].entries()) {
    const [x, y] = faceUnitToCm(128 + side * f.layout.eyeX, f.layout.eyeY);
    eye(s, body, f.eyes[i]!, x, y, side, f.eyeStyle);
    brow(s, body, f.brows[i]!, x + side * 0.25, faceUnitToCm(0, f.layout.browY)[1], side, f.browStyle);
  }
  mouth(s, body, f.mouth, faceUnitToCm(0, f.layout.mouthY)[1], f.mouthWidth);
}
