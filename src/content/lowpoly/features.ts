/**
 * Eyes, brows, nostrils and lips as thin shapes on the face, one set per
 * expression, viseme and blink. They sit last in the character's mesh, so a
 * new expression only rewrites the end of its buffers.
 *
 * Every shape is a `band`: what lies between two curves over a stretch of x,
 * seen from the front and laid on the face.
 */
import type { CharacterData } from '../../core';
import { HUMANOID_FACE_LAYOUT, faceUnitToCm } from '../humanoid';
import { isFemale } from '../placeholder/bodies';
import { resolveFace, type BrowPose, type BrowStyle, type EyeKind, type EyeStyle, type FaceLayout, type MouthKind } from '../placeholder/face';
import { raceOf } from '../placeholder/races';
import { mix } from '../placeholder/face-realistic';
import { lipColor } from '../skin/face';
import { earHollow, type Body } from './body';
import { EYE_LINE, MOUTH_LINE } from './skull';
import { lerp, type Corner, type Paint, type Sculpt } from './sculpt';

const unit = (y: number) => HUMANOID_FACE_LAYOUT.units / 2 - (y - 166) / 0.125;
/** Where the features sit on this head, in face units. */
export const lowPolyLayout = (female: boolean): FaceLayout => ({
  ...HUMANOID_FACE_LAYOUT, eyeX: 26, eyeY: unit(EYE_LINE), browY: unit(female ? 169.25 : 168.95), mouthY: unit(MOUTH_LINE),
});

type Curve = (x: number) => number;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const arch = (t: number, power = 0.75) => Math.max(0, 1 - t * t) ** power;

class Face {
  constructor(
    private readonly s: Sculpt,
    private readonly body: Body,
  ) {}

  /** `ease` puts the columns closer together at the ends, for round shapes. */
  band(x0: number, x1: number, low: Curve, high: Curve, off: number, paint: Paint, o: { columns?: number; rows?: number; ease?: boolean; shade?: (down: number, along: number) => number; out?: number } = {}): void {
    const { columns = 8, rows = 3, ease = true } = o;
    const grid: Corner[][] = [];
    for (let i = 0; i <= columns; i++) {
      const u = i / columns;
      const x = lerp(x0, x1, ease ? 0.5 - 0.5 * Math.cos(u * Math.PI) : u);
      const [lo, hi] = [low(x), Math.max(low(x), high(x))];
      grid.push(Array.from({ length: rows + 1 }, (_, r) => {
        const y = lerp(lo, hi, r / rows);
        // The middle row can stand out: lips, brows.
        const swell = o.out && rows > 1 ? o.out * Math.sin((r / rows) * Math.PI) * arch(u * 2 - 1, 0.5) : 0;
        return { ...this.body.onHead([x, y, this.body.faceZ(x, y) + off + swell]), k: o.shade?.(1 - r / rows, u) ?? 1 };
      }));
    }
    this.s.piece(() => {
      for (let i = 1; i <= columns; i++) {
        for (let r = 0; r < rows; r++) {
          const [a, b, c, d] = [grid[i - 1]![r]!, grid[i]![r]!, grid[i]![r + 1]!, grid[i - 1]![r + 1]!];
          const tri = (p: Corner, q: Corner, v: Corner) => {
            if (Math.min(gap(p, q), gap(q, v), gap(v, p)) > 1e-4) this.s.tri(paint, p, q, v);
          };
          tri(a, b, c);
          tri(a, c, d);
        }
      }
    });
  }
}
const gap = (a: Corner, b: Corner) => Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]);

interface Look {
  female: boolean;
  skin: string;
  iris: string;
  hair: string;
}
const LASH = '#1f1418';
const ROUND = { crease: 80 };

function eye(face: Face, kind: EyeKind, cx: number, cy: number, side: number, style: EyeStyle, look: Look): void {
  const half = (look.female ? 2.02 : 1.72) * (style.rx / 8);
  const size = Math.sqrt((style.rx / 8) * (style.ry / 13));
  const slant = style.tilt * 0.55;
  const shut = kind === 'closedUp' || kind === 'closedDown' || kind === 'wink';
  const open = (kind === 'half' ? 0.42 : kind === 'wide' ? 1.22 : 1) * (style.lidded ? 0.55 : 1);
  const [up, down] = [1.1 * (style.ry / 13) * open * (look.female ? 0.98 : 0.84), 0.88 * (style.ry / 13) * (kind === 'wide' ? 1.12 : 1) * (look.female ? 0.9 : 0.9)];
  /** -1 at the inner corner, 1 at the outer one. */
  const t = (x: number) => ((x - cx) * side) / half;
  const at = (v: number) => cx + side * v * half;
  const base = (v: number) => cy + lerp(-0.26, 0.16, (v + 1) / 2) + slant * v;
  // Fullest a little inside the middle above, a little outside it below.
  const top: Curve = (x) => { const v = clamp(t(x), -1, 1); return base(v) + up * arch(v, look.female ? 0.8 : 0.62) * (1 - 0.1 * v); };
  const bottom: Curve = (x) => { const v = clamp(t(x), -1, 1); return base(v) - down * arch(v, look.female ? 0.85 : 0.7) * (1 + 0.12 * v); };
  const ends = (a: number, b: number): [number, number] => (side > 0 ? [at(a), at(b)] : [at(b), at(a)]);
  const line = mix(look.skin, '#7a2a1e', 0.6);
  const dark: Paint = { color: LASH, ...ROUND };
  const wing = look.female ? 0.42 : 0.1;
  const thick = look.female ? 1 : 0.5;

  /** The lash line over `edge`, drawn out into a wing. */
  const lashes = (edge: Curve, weight: number) => {
    const corner = edge(at(1));
    const tip = corner + (look.female ? 0.66 : 0.12);
    const low: Curve = (x) => { const v = t(x); return v <= 1 ? edge(x) - 0.03 : lerp(corner - 0.03, tip, (v - 1) / wing); };
    const high: Curve = (x) => { const v = t(x); return v <= 1 ? edge(x) + weight * lerp(0.2, 0.7, clamp((v + 1) / 2) ** 0.8) : lerp(corner + weight * 0.7, tip, ((v - 1) / wing) ** 0.8); };
    face.band(...ends(-1.03, 1), low, high, 0.2, dark, { columns: 12, ease: false });
    face.band(...ends(1, 1 + wing), low, high, 0.2, dark, { columns: 3, rows: 1, ease: false });
  };

  if (shut) {
    const bow = kind === 'closedDown' ? -0.5 : 0.55;
    const edge: Curve = (x) => { const v = clamp(t(x), -1, 1); return base(v) - 0.12 + bow * arch(v, 0.8); };
    lashes(edge, thick * 0.8);
    if (kind === 'closedDown') face.band(...ends(-0.8, 0.95), (x) => edge(x) + 1.35, (x) => edge(x) + 1.41, 0.12, { color: line }, { columns: 7 });
    return;
  }

  face.band(...ends(-1, 1), bottom, top, 0.08, { color: '#f3eeea', ...ROUND }, { columns: 12, rows: 3, shade: (d) => (d < 0.2 ? 0.8 : d < 0.5 ? 0.95 : 1) });
  const [ix, iy] = [cx - side * 0.04, cy + 0.08];
  const disc = (x: number, y: number, r: number, off: number, paint: Paint, o: { columns?: number; ceiling?: number; shade?: (down: number, along: number) => number; rows?: number; tall?: number } = {}) => {
    const reach = (v: number) => Math.sqrt(Math.max(0, 1 - ((v - x) / r) ** 2)) * r * (o.tall ?? 1);
    face.band(x - r, x + r, (v) => Math.max(bottom(v), y - reach(v)), (v) => Math.min(top(v), y + reach(v), o.ceiling ?? Infinity), off, { ...paint, ...ROUND }, { columns: o.columns ?? 10, shade: o.shade, rows: o.rows });
  };
  const r = 0.98 * size;
  disc(ix, iy, r, 0.11, { color: mix(look.iris, '#140a0c', 0.78) });
  disc(ix, iy, r * 0.84, 0.125, { color: look.iris }, { rows: 3, shade: (d) => lerp(0.7, 1.15, d) });
  disc(ix, iy - r * 0.06, r * 0.7, 0.145, { color: mix(look.iris, '#f0a060', 0.3) }, { ceiling: iy - r * 0.3 });
  disc(ix, iy + r * 0.04, r * 0.56, 0.16, { color: '#150c10' });
  disc(ix - 0.2 * size, iy + r * 0.42, r * 0.22, 0.225, { color: '#ffffff' }, { columns: 6, tall: 1.15 });
  disc(ix + 0.34 * size, iy - r * 0.5, r * 0.09, 0.18, { color: '#fff4e6' }, { columns: 4 });

  face.band(...ends(-0.55, 1.02), (x) => bottom(x) - 0.08, (x) => bottom(x) + 0.01, 0.15, { color: line, ...ROUND }, { columns: 9 });
  lashes(top, thick);
  // The fold of the lid.
  const fold = look.female ? 0.72 : 0.5;
  face.band(...ends(-0.72, 0.98), (x) => top(x) + fold - 0.035, (x) => top(x) + fold + 0.035, 0.1, { color: mix(look.skin, '#7a2a1e', 0.5) }, { columns: 8 });
}

function brow(face: Face, pose: BrowPose, cx: number, cy: number, side: number, style: BrowStyle, look: Look): void {
  const angle = -(pose.angle + style.angle) * 0.8;
  const bend = 0.22 + (style.arch + pose.arch) * 0.025;
  const y = cy + pose.lift * 0.045;
  const thick = (look.female ? 0.33 : 0.38) * (0.6 + style.width * 0.08);
  // -1 at the nose, 1 at the temple. The tail runs out thin.
  const t = (x: number) => clamp((((x - cx) * side) / 1.78), -1, 1);
  const middle = (v: number) => y - v * angle * 1.2 + bend * (1 - (v - 0.35) ** 2) + 0.1 * v;
  const size = (v: number) => thick * (v < 0.1 ? 1 : lerp(1, 0.26, ((v - 0.1) / 0.9) ** 1.6)) * (v < -0.94 ? 0.86 : 1);
  const [a, b] = [cx - 1.78, cx + 1.78];
  face.band(a, b, (x) => middle(t(x)) - size(t(x)), (x) => middle(t(x)) + size(t(x)), 0.1, { color: mix(look.hair, '#3a100e', 0.32), ...ROUND }, { columns: 9, rows: 2, ease: false, out: 0.14 });
}

interface MouthPose { curl: number; lean?: number; width?: number; up?: number; down?: number; teeth?: 'top' | 'all' }
const MOUTHS: Record<MouthKind, MouthPose> = {
  line: { curl: 0.12 },
  smile: { curl: 0.42, width: 1.02 },
  frown: { curl: -0.45 },
  smirk: { curl: 0.24, lean: 0.3 },
  grin: { curl: 0.62, width: 1.12, up: 0.18, down: 0.5, teeth: 'all' },
  grit: { curl: -0.2, width: 1.05, up: 0.36, down: 0.36, teeth: 'all' },
  o: { curl: 0, width: 0.5, up: 0.55, down: 0.7 },
  open: { curl: 0.25, width: 0.86, up: 0.28, down: 0.85, teeth: 'top' },
  laugh: { curl: 0.7, width: 1.14, up: 0.18, down: 1.4, teeth: 'top' },
  shout: { curl: -0.15, width: 1, up: 0.65, down: 1.2, teeth: 'top' },
};

function mouth(face: Face, kind: MouthKind, cy: number, width: number, look: Look, lips: string): void {
  const pose = MOUTHS[kind];
  const w = 2.08 * width * (pose.width ?? 1) * (look.female ? 1 : 1.08);
  const t = (x: number) => clamp(x / w, -1, 1);
  const middle = (v: number) => cy + pose.curl * (Math.abs(v) ** 1.7 - 0.2) + (pose.lean ?? 0) * v;
  const [up, down] = [pose.up ?? 0, pose.down ?? 0];
  const above: Curve = (x) => middle(t(x)) + up * arch(t(x), 0.55);
  const below: Curve = (x) => middle(t(x)) - down * arch(t(x), 0.6);
  const full = look.female ? 1 : 0.72;
  const open = up + down > 0;
  if (open) {
    face.band(-w, w, below, above, 0.09, { color: '#4a1720', ...ROUND }, { columns: 12 });
    if (pose.teeth) {
      const drop = pose.teeth === 'all' ? 1 : 0.36;
      face.band(-w * 0.9, w * 0.9, (x) => lerp(above(x), below(x), drop * 0.94), above, 0.12, { color: '#f4efe8', ...ROUND }, { columns: 10, shade: (d) => (d ? 1 : 0.86) });
      if (pose.teeth === 'all') face.band(-w * 0.9, w * 0.9, (x) => lerp(above(x), below(x), 0.52) - 0.025, (x) => lerp(above(x), below(x), 0.52) + 0.025, 0.14, { color: '#b9a39c' }, { columns: 8 });
    }
    if (down > 0.6) face.band(-w * 0.55, w * 0.55, below, (x) => below(x) + down * 0.42 * arch(x / (w * 0.55), 0.7), 0.13, { color: '#b9566a', ...ROUND }, { columns: 8 });
  }
  const paint: Paint = { color: lips, ...ROUND };
  // Upper lip with its bow, and the fuller lower one.
  face.band(-w * 0.97, w * 0.97, above, (x) => above(x) + 0.44 * full * arch(t(x), 0.75) * (1 - 0.24 * Math.exp(-((x / 0.32) ** 2))), 0.1, paint, { columns: 14, rows: 2, out: 0.1, shade: () => 0.9 });
  face.band(-w * 0.86, w * 0.86, (x) => below(x) - 0.92 * full * arch(x / (w * 0.86), 0.62), below, 0.1, paint, { columns: 12, rows: 2, out: 0.16, shade: (d) => (d > 0.9 ? 0.92 : 1.04) });
  if (!open) face.band(-w * 1.04, w * 1.04, (x) => above(x) - 0.085 * arch(x / (w * 1.04), 0.4), (x) => above(x) + 0.05, 0.22, { color: mix(lips, '#2a0c12', 0.72), ...ROUND }, { columns: 12 });
}

/** Most corners a face can take, for the room it gets in the mesh. */
export const FACE_ROOM = 5400;

export function features(s: Sculpt, body: Body, character: CharacterData, state: { expression?: string | null; mouth?: string | null; blink?: number }): void {
  const female = isFemale(character.parts);
  const f = resolveFace(character, { expression: state.expression ?? undefined, mouth: state.mouth, blink: state.blink, layout: lowPolyLayout(female) });
  const skin = character.tints.skin ?? '#f2d0b5';
  const look: Look = { female, skin, iris: character.tints.eyes ?? '#5a7fb0', hair: character.tints.hair ?? '#5b3a22' };
  const face = new Face(s, body);
  for (const [i, side] of [-1, 1].entries()) {
    const [x, y] = faceUnitToCm(128 + side * f.layout.eyeX, f.layout.eyeY);
    eye(face, f.eyes[i]!, x, y, side, f.eyeStyle, look);
    brow(face, f.brows[i]!, x - side * 0.02, faceUnitToCm(0, f.layout.browY)[1], side, f.browStyle, look);
    // Nostrils.
    face.band(side * 0.72 - 0.42, side * 0.72 + 0.42, (v) => 162.3 + 0.12 * Math.abs(v), (v) => 162.42 + 0.2 * Math.abs(v), 0.06, { color: mix(skin, '#5a1f1a', 0.72) }, { columns: 5 });
  }
  if (raceOf(character).ears === undefined) earHollow(s, body, mix(skin, '#c2402c', 0.42));
  mouth(face, f.mouth, faceUnitToCm(0, f.layout.mouthY)[1], f.mouthWidth, look, lipColor(mix(skin, '#8e2a30', female ? 0.62 : 0.34), character));
}
