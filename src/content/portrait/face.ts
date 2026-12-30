/** Head, eyes, brows and mouth. All of it is numbers, so any two faces blend into each other. */
import { carryEyes } from '../placeholder/eyes';
import type { Viseme } from '../../core/animator';
import type { CharacterData } from '../../core/types';
import { raceOf, racePieces } from '../placeholder/races';
import type { BodyLook } from './body';
import { CX, INK, clothRamp, hairRamp, ellipse, fill, inside, lerp, luma, mix, pen, poly, rgba, skinRamp, spline, stroke, vertical, edges, type Ctx, type Pt, type Shape } from './kit';
import { hexToRgb, multiply, rgbToHex } from '../../core/color';
import { ownLips, paintFace, paintIris, paintLash, paintNose, paintSparkles } from './paint';
import { Seen, around, curve, onto, project, remember, type Surface, type Vec3, type View } from './space';

export const EYE_Y = 350;
const EYE_X = 66;
export const NOSE_Y = 411;
const MOUTH_Y = 455;

/** Everything about a face that moves. */
export interface FacePose {
  /** Lids, 0 shut to 1 as drawn, by viewer's left and right. */
  openL: number;
  openR: number;
  /** Shut eyes curve up (1, joy) or down (0). */
  joy: number;
  /** Raises the lower lid. */
  squint: number;
  /** Iris size, 1 is normal. */
  iris: number;
  /** Brow height, inner end and outer end, up is positive. */
  browIn: number;
  browOut: number;
  /** Mouth half width, opening, corners up or down, one-sided smirk, teeth. */
  mouthW: number;
  mouthOpen: number;
  curve: number;
  skew: number;
  teeth: number;
  blush: number;
}

const REST: FacePose = {
  openL: 1, openR: 1, joy: 0, squint: 0, iris: 1, browIn: 0, browOut: 0,
  mouthW: 16, mouthOpen: 0, curve: 0.2, skew: 0, teeth: 0, blush: 0.3,
};

const EXPRESSIONS: Record<string, Partial<FacePose>> = {
  neutral: {},
  happy: { mouthW: 27, mouthOpen: 15, curve: 1, squint: 0.35, browIn: 5, browOut: 4, blush: 0.75, teeth: 0.7 },
  laugh: { openL: 0, openR: 0, joy: 1, mouthW: 31, mouthOpen: 30, curve: 1, browIn: 9, browOut: 5, blush: 0.9, teeth: 1 },
  angry: { browIn: -17, browOut: 9, openL: 0.84, openR: 0.84, squint: 0.35, mouthW: 20, curve: -0.9, blush: 0.2, iris: 0.94 },
  sad: { browIn: 15, browOut: -7, openL: 0.78, openR: 0.78, mouthW: 16, curve: -0.8, blush: 0.4 },
  surprised: { openL: 1.17, openR: 1.17, iris: 0.8, browIn: 17, browOut: 14, mouthW: 13, mouthOpen: 27, curve: 0, blush: 0.45 },
  smug: { openL: 0.66, openR: 0.66, squint: 0.3, browIn: -5, browOut: 7, mouthW: 23, curve: 0.75, skew: 1, blush: 0.4 },
  wink: { openR: 0, joy: 1, browIn: 5, browOut: 5, mouthW: 26, mouthOpen: 13, curve: 1, blush: 0.7, teeth: 0.7 },
  shout: { openL: 0.92, openR: 0.92, browIn: -17, browOut: 10, mouthW: 27, mouthOpen: 41, curve: -0.25, teeth: 1, blush: 0.3, iris: 0.92 },
  sleepy: { openL: 0.36, openR: 0.36, browIn: 5, browOut: -3, mouthW: 13, mouthOpen: 5, curve: 0, blush: 0.4 },
};

/** The character's own mouth; expressions other than neutral replace it. */
const MOUTHS: Record<string, Partial<FacePose>> = {
  'mouth.smile': { curve: 0.7, mouthW: 21 },
  'mouth.neutral': { curve: -0.1, mouthW: 15 },
  'mouth.open': { curve: 0.9, mouthW: 21, mouthOpen: 13, teeth: 0.5 },
  'mouth.smirk': { curve: 0.55, mouthW: 22, skew: 1 },
};

const VISEMES: Record<Exclude<Viseme, 'rest'>, Partial<FacePose>> = {
  closed: { mouthOpen: 0, mouthW: 18 },
  a: { mouthOpen: 27, mouthW: 21, teeth: 0.6 },
  e: { mouthOpen: 12, mouthW: 26, teeth: 1 },
  o: { mouthOpen: 21, mouthW: 12, teeth: 0 },
};

/** Where the face should be for an expression and a talking mouth. Blinking comes on top, when drawing. */
export function facePose(character: CharacterData, expression: string, viseme: Viseme | null = null): FacePose {
  const own = expression === 'neutral' ? MOUTHS[character.parts.mouth ?? ''] : undefined;
  const pose = { ...REST, ...own, ...EXPRESSIONS[expression] };
  if (viseme && viseme !== 'rest') Object.assign(pose, VISEMES[viseme], { skew: 0 });
  return pose;
}

export const mixPose = (a: FacePose, b: FacePose, t: number): FacePose =>
  Object.fromEntries((Object.keys(a) as (keyof FacePose)[]).map((k) => [k, lerp(a[k], b[k], t)])) as unknown as FacePose;

/** How an eye differs from the round one: its width, its height above and below the middle, and the lift of its outer corner. */
interface EyeLook {
  w: number;
  up: number;
  down: number;
  tilt: number;
}

const EYES: Record<string, EyeLook> = {
  'eyes.round': { w: 1, up: 1, down: 1, tilt: 0 },
  'eyes.sharp': { w: 1.06, up: 0.9, down: 0.8, tilt: 9 },
  'eyes.sleepy': { w: 1.02, up: 0.45, down: 0.95, tilt: -5 },
  'eyes.wide': { w: 1.04, up: 1.45, down: 1.08, tilt: 1 },
  'eyes.narrow': { w: 1.08, up: 0.6, down: 0.66, tilt: 6 },
};

const BROWS: Record<string, { inner: number; outer: number; arch: number; width: number }> = {
  'brows.soft': { inner: 0, outer: 1, arch: 11, width: 5.4 },
  'brows.straight': { inner: -3, outer: 0, arch: 5, width: 6 },
  'brows.stern': { inner: 8, outer: -4, arch: 11, width: 7.5 },
  'brows.worried': { inner: -10, outer: 6, arch: 5, width: 5 },
};

const slider = (c: CharacterData, id: string) => c.shape?.[id] ?? 0;

/** `chin` is its lowest height, `cheek` its relief without brow, nose, lips and sockets. */
export interface HeadSurface extends Surface {
  chin: number;
  cheek(x: number, y: number): number;
}

/** The head in the round, `grow` units off the skin, e.g. for beards. The drawn outline from ahead, and a profile from the side. */
export const headSurface = (c: CharacterData, body: BodyLook, grow = 0): HeadSurface => {
  const s = (id: string) => slider(c, id);
  return surfaceOf(body.masc, grow, s('faceWidth'), s('jaw'), s('chinLength'), s('chinWidth'), s('noseDepth'), s('noseLength'));
};

const surfaceOf = remember((m, grow, faceWidth, jawWidth, chinLength, chinWidth, noseDepth, noseLength): HeadSurface => {
  // Half the face's width at every height, from its outline as seen from ahead.
  const w = 109 + 7 * faceWidth + 3 * m + grow;
  const chin = 513 + 6 * m + 10 * chinLength + grow;
  const points: Pt[] = [];
  for (let i = 0; i <= 14; i++) points.push(cubic([0, 118], [68, 118], [w + 6, 166], [w - 1, 290], i / 14));
  // Full cheeks down to the mouth, then an even curve into a small chin.
  const low = (y: number) => 418 + ((y - 418) * (chin - 418)) / 97;
  points.push([w, 337], [w - 1.5, 377], [w - 8.5 + 2 * m + 5 * jawWidth, 418], [w * 0.76 + 9 * m + 10 * jawWidth, low(452)]);
  const [under, from] = [w * 0.535 + 11 * m + 8 * jawWidth + 3 * chinWidth, low(478)];
  for (let i = 0; i < 14; i++) {
    const t = 1 - (1 - i / 14) ** 2;
    points.push([under * (1 - t) ** (0.68 - 0.08 * m - 0.1 * chinWidth), lerp(from, chin + 3, t)]);
  }
  points.push([0, chin + 3]);
  // The top is round: a straight step from nothing would look pointed.
  points.splice(1, 0, [w * 0.2, 119.5]);
  const half = curve(points.map(([x, y]) => [y, x] as const).filter(([y], i, all) => !i || y > all[i - 1]![0] + 0.2));
  const nose = (21 + 7 * m) * (1 + 0.3 * noseDepth);
  const noseY = NOSE_Y + 6 * noseLength;
  // The cheeks' depth. Brow, nose, lips and chin stand on it.
  const front = curve([
    [118, 4], [124, 34], [140, 66], [170, 90], [210, 105], [260, 110], [300, 108 + 2 * m], [334, 107], [352, 104], [385, 106], [425, 103], [446, 99], [470, 93], [488, 92 + 2 * m], [chin - 9, 90 + 3 * m], [chin - 2, 84 + 3 * m], [chin + 1, 77 + 3 * m], [chin + 3, 66 + 3 * m],
  ]);
  // The jaw runs up from the chin to its corner under the ear, about the middle of the head.
  const back = curve([
    [118, -4], [124, -44], [140, -78], [170, -106], [220, -128], [290, -138], [340, -134], [380, -112], [410, -70], [440, -42], [454, -34], [464, -8], [480, 34], [chin - 6, 54], [chin + 3, 62],
  ]);
  const mid = curve([[380, 0], [430, -6], [454, 6], [470, 34], [484, 54], [chin + 3, 66]]);
  // The profile down the middle: brow, a dip between the eyes, the nose, two lips and the chin.
  const line = curve([
    [300, 0], [328, 3 + 3 * m], [352, -4], [360, -2], [noseY - 14, nose * 0.62], [noseY - 3, nose], [noseY + 1, nose * 0.94], [noseY + 9, 5], [noseY + 14, 2], [438, 7.5], [443, 6.5], [449, -1], [455, 5], [461, 4], [474, -3], [494, 3 + 2 * m], [chin - 8, 6 + 3 * m], [chin - 1, 5 + 2 * m], [chin + 3, 0],
  ]);
  const wide = curve([[300, 60], [335, 30], [358, 9], [noseY - 14, 8 + 2 * m], [noseY + 2, 12 + 3 * m], [noseY + 14, 14], [439, 21], [461, 19], [476, 24], [chin, 24 + 8 * m]]);
  const hill = (d: number, by: number) => Math.exp(-((d / by) ** 2));
  // Eye sockets, cheekbones over a slightly hollow cheek.
  const socket = (side: number, y: number) => -10 * hill(side - 66, 30) * hill(y - 356, 20);
  const cheek = (side: number, y: number) => 4 * hill(side - 70, 26) * hill(y - 396, 17) - (1 + 2 * m) * hill(side - 66, 24) * hill(y - 440, 20);
  return {
    half,
    cheek: (x, y) => cheek(Math.abs(x), y),
    front: (y) => front(y) + grow,
    back: (y) => back(y) - grow,
    mid,
    chin,
    bump: (x, y) => line(y) * hill(x, wide(y)) + socket(Math.abs(x), y) + cheek(Math.abs(x), y),
  };
});

export const seeHead = (c: CharacterData, body: BodyLook, view: View, grow = 0): Seen => new Seen(headSurface(c, body, grow), view);

/**
 * Where the eyes and brows lie: flatter than the head, so from the side they
 * stay on the front of the face.
 */
export function seeFace(c: CharacterData, body: BodyLook, view: View): Seen {
  const head = headSurface(c, body);
  return new Seen({ half: () => 126, front: (y) => head.front(y) - 12, back: () => -40 }, view);
}

/** Drawing units per centimeter on the head. */
const CM = 15;

/** How far behind the widest part of the head the ears sit. */
export const EAR_Z = -20;

/** Both ears, or only those nearer or further than the head. An ear is a flat shape beside the head. */
export function drawEars(ctx: Ctx, c: CharacterData, view: View, near: boolean): void {
  const { ears } = raceOf(c);
  if (ears === null) return;
  const skin = skinRamp(c.tints.skin!);
  const w = 109 + 7 * slider(c, 'faceWidth');
  // A pointed ear's tip: out, up and back from where a round one ends.
  const [out, up, behind] = ears ? [ears[0] * CM * 0.9, ears[1] * CM * 0.9, ears[2] * CM * 0.9] : [0, 0, 0];
  for (const s of [-1, 1]) {
    // Pointed ears stick out through the hair, so they count as near sooner.
    if (-s * view.sin > (ears ? -0.3 : 0.1) !== near) continue;
    const at = (o: number, y: number, z: number): Pt => {
      const [x, py] = project(view, [s * (w + o), y, z + EAR_Z] as Vec3);
      return [x, py];
    };
    const rim: Pt[] = ears
      ? [at(-5, 338, 10), at(6, 322, -4), at(out * 0.45 + 8, 326 - up * 0.45, behind * 0.4 - 12), at(out + 20, 330 - up, behind - 22), at(out * 0.4 + 18, 362 - up * 0.2, behind * 0.4 - 26), at(12, 386, -20), at(2, 402, -6), at(-5, 400, 6)]
      : [at(-5, 340, 8), at(5, 322, 0), at(12, 320, -14), at(17, 332, -30), at(16, 356, -34), at(11, 382, -24), at(5, 402, -10), at(-1, 409, 0), at(-6, 405, 7)];
    const ear = poly(spline(rim, 40));
    fill(ctx, ear, skin.base);
    const inner: Pt[] = ears
      ? [at(4, 344, 0), at(out * 0.5 + 12, 334 - up * 0.45, behind * 0.45 - 16), at(out * 0.85 + 18, 332 - up * 0.82, behind * 0.85 - 21), at(out * 0.3 + 14, 362 - up * 0.1, behind * 0.3 - 22), at(5, 384, -8)]
      : [at(4, 342, -2), at(10, 332, -16), at(13, 343, -26), at(10, 362, -20), at(7, 371, -14), at(3, 390, -4)];
    fill(ctx, poly(spline(inner, 24)), skin.shade);
    pen(ctx, inner.slice(0, 4), 2, rgba(skin.line, 0.7));
    stroke(ctx, ear, skin.line, 3.4);
  }
}

/** Horns and cat ears (`top`) or tusks: the head pieces the 3D looks use. `near` picks those before or behind the head. */
export function drawRacePieces(ctx: Ctx, c: CharacterData, view: View, top: boolean, near: boolean): void {
  for (const piece of racePieces(c)) {
    if (piece.on !== 'head' || !!piece.top !== top) continue;
    const tint = piece.color ?? c.tints[piece.tint!]!;
    const r = piece.tint === 'skin' ? skinRamp(tint) : clothRamp(tint);
    // Squeezed above the skull, to stay in the picture. Tusks are measured from the lips, which sit higher here than on the 3D heads.
    const y = (at: number) => (top ? EYE_Y - Math.min(1, at) * 214 - Math.max(0, at - 1) * 100 : MOUTH_Y + 6 - (at + 0.67) * 120);
    for (const s of piece.both ? [-1, 1] : [1]) {
      const placed = piece.path.map(([x, at, z]) => project(view, [s * x * 113, y(at), z * 118]));
      // Tusks stand on the front of the face; the top of the head hides nothing that is level with it.
      if (placed[0]![2] > (top ? -12 : 20) !== near) continue;
      const line = spline(placed.map(([x, py]) => [x, py] as Pt), 16);
      const last = piece.path.length - 1;
      const { left, right } = edges(line, (t) => {
        const i = Math.min(last - 1, Math.floor(t * last));
        const width = (k: 3 | 4) => lerp(piece.path[i]![k], piece.path[i + 1]![k], t * last - i);
        return Math.max(0.5, lerp(width(4), width(3), Math.abs(view.cos)) * 2 * CM);
      });
      const shape = poly([...left, ...[...right].reverse()]);
      fill(ctx, shape, r.base);
      fill(ctx, poly([...line, ...(s < 0 ? left : right).slice().reverse()]), r.shade);
      stroke(ctx, shape, r.line, 2);
    }
  }
}

/** Edge of the head, with heights close enough for nose and lips. */
export function headOutline(seen: Seen): Pt[] {
  const { chin } = seen.surface as Surface & { chin: number };
  const skull = seen.sides(118, 325, 6);
  const [left, right] = [skull.left, skull.right];
  // Closer together around the chin, which is round.
  for (let y = 329; y < chin + 3; y += y < chin - 6 ? 3 : 1) {
    const row = seen.row(y);
    left.push(seen.at(row.l, y));
    right.push(seen.at(row.r, y));
  }
  const last = seen.row(chin + 3);
  left.push(seen.at(last.l, chin + 3));
  right.push(seen.at(last.r, chin + 3));
  return [...left, ...right.reverse()];
}

/** Where the light comes from: the viewer's upper left. Down is positive. */
const LIGHT: Vec3 = [-0.55, -0.42, 0.72];

/**
 * The part of the head that faces away from the light, with one hard edge. It
 * is worked out from the shape, so it moves over the cheek and jaw as the head turns.
 */
function shadeHead(ctx: Ctx, seen: Seen, color: string): void {
  const { view } = seen;
  const head = seen.surface as HeadSurface;
  const { chin } = head;
  // Nose, lips and sockets have shadows of their own.
  const calm: Surface = { ...head, bump: undefined };
  // The light goes along part of the way, so the front of the face stays clear.
  const [cos, sin] = [Math.cos(view.yaw * 0.4), Math.sin(view.yaw * 0.4)];
  const [cols, rows] = [20, 40];
  const [y0, y1] = [150, chin + 2];
  const lit: number[][] = [];
  const spots: Pt[][] = [];
  for (let j = 0; j <= rows; j++) {
    const y = lerp(y0, y1, j / rows);
    const edge = seen.row(y);
    lit.push([]);
    spots.push([]);
    for (let i = 0; i <= cols; i++) {
      const b = lerp(edge.l, edge.r, i / cols);
      const a = b - view.yaw;
      const [p, q] = [around(calm, a - 0.06, y), around(calm, a + 0.06, y)];
      const [up, down] = [around(calm, a, y - 5), around(calm, a, y + 5)];
      const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]] as const;
      const v = [down[0] - up[0], down[1] - up[1], down[2] - up[2]] as const;
      const n = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]].map((k) => -k) as [number, number, number];
      const size = Math.hypot(...n) || 1;
      const nx = n[0] * cos + n[2] * sin;
      const nz = n[2] * cos - n[0] * sin;
      lit[j]!.push((nx * LIGHT[0] + n[1] * LIGHT[1] + nz * LIGHT[2]) / size + 0.24);
      spots[j]!.push(seen.at(b, y));
    }
  }
  // Each cell gives the piece of it that is in shadow; together they are one shape.
  fill(ctx, (path) => {
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const corners = [[j, i], [j, i + 1], [j + 1, i + 1], [j + 1, i]] as const;
      const values = corners.map(([r, k]) => lit[r]![k]!);
      if (values.every((v) => v >= 0)) continue;
      const piece: Pt[] = [];
      corners.forEach(([r, k], n) => {
        const [v, w] = [values[n]!, values[(n + 1) % 4]!];
        const here = spots[r]![k]!;
        if (v < 0) piece.push(here);
        if (v < 0 === w < 0) return;
        const [r2, k2] = corners[(n + 1) % 4]!;
        const there = spots[r2]![k2]!;
        const t = v / (v - w);
        piece.push([lerp(here[0], there[0], t), lerp(here[1], there[1], t)]);
      });
      poly(piece)(path);
    }
  }, color);
}

/** Skin of the head with its shading. `cast` draws the hair's shadow, clipped to the face. */
export function drawHead(ctx: Ctx, seen: Seen, c: CharacterData, body: BodyLook, cast: (color: string) => void, painted = false): void {
  const skin = skinRamp(c.tints.skin!);
  const face = poly(headOutline(seen));
  fill(ctx, face, skin.base);
  inside(ctx, face, () => {
    const front = onto(ctx, seen, 'front');
    if (painted) paintFace(front, c, body);
    shadeHead(ctx, seen, painted ? rgba(skin.shade, 0.55) : skin.shade);
    cast(skin.shade);
  });
  stroke(ctx, face, skin.line, 4);
}

export function drawBeard(ctx: Ctx, c: CharacterData, body: BodyLook, view: View): void {
  const id = c.parts.beard;
  if (!id) return;
  const hair = hairRamp(c.tints.hair!);
  const long = id === 'beard.full' ? 1 : 0;
  const stubble = id === 'beard.stubble';
  // It stands off the chin, and lies close by the cheeks and the nose.
  const [skin, full] = [headSurface(c, body), headSurface(c, body, stubble ? 0 : 3 + long * 8)];
  const thick = curve([[425, 0], [492, 1]]);
  const over = (a: (y: number) => number, b: (y: number) => number) => (y: number) => lerp(a(y), b(y), thick(y));
  const seen = new Seen({ ...full, half: over(skin.half, full.half), front: over(skin.front, full.front), back: over(skin.back, full.back) }, view);
  const front = onto(ctx, seen, 'front');
  const { chin } = seen.surface as Surface & { chin: number };
  // From the sideburns down, around the cheeks and the lips.
  const shape: Shape = (p) => {
    p.moveTo(CX - 200, 322);
    p.lineTo(CX - 106, 326);
    p.bezierCurveTo(CX - 104, 420, CX - 76, 430, CX - 48, 429);
    p.quadraticCurveTo(CX - 20, 419, CX, 426);
    p.quadraticCurveTo(CX + 20, 419, CX + 48, 429);
    p.bezierCurveTo(CX + 76, 430, CX + 104, 420, CX + 106, 326);
    p.lineTo(CX + 200, 322);
    p.lineTo(CX + 200, chin + 3);
    p.lineTo(CX - 200, chin + 3);
    p.closePath();
  };
  const mouth: Shape = (p) => { shape(p); p.ellipse(CX, 453, 32, 12, 0, 0, Math.PI * 2); };
  front.beginPath();
  mouth(front);
  front.fillStyle = stubble ? rgba(hair.base, 0.3) : vertical(ctx, 380, 515, [[0, hair.base], [1, hair.shade]]);
  front.fill('evenodd');
  if (stubble) return;
  stroke(front, shape, hair.line, 1.9);
  for (let i = -5; i <= 5; i++) {
    const x = CX + i * 14;
    const y = chin - 8 - Math.abs(i) * 7;
    pen(front, [[x, y - 30], [x - i * 0.6, y - 14], [x - i * 1.5, y]], 2.6, hair.deep);
  }
}

/** Point on a cubic curve. */
const cubic = (a: Pt, b: Pt, c: Pt, d: Pt, t: number): Pt => {
  const u = 1 - t;
  const f = (i: 0 | 1) => u ** 3 * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t ** 3 * d[i];
  return [f(0), f(1)];
};

export interface EyeState {
  face: FacePose;
  /** 0 open to 1 shut, from blinking. */
  blink: number;
  /** Where the eyes look, -1 to 1. */
  lookX: number;
  lookY: number;
  painted?: boolean;
  /** How far iris, lashes and lights are still swinging after the lids moved (see `PortraitFrame`). */
  iris?: number;
  lash?: number;
  sparkX?: number;
  sparkY?: number;
  /** Sine of the head's turn. */
  turn?: number;
  /** The eye on the side turned away, see `fitFarEye`. */
  far?: FarEye | null;
}

export interface FarEye {
  side: -1 | 1;
  /** How much of its width it keeps, so its outer corner stays on the face. */
  width: number;
  /** How far it slides toward the nose. */
  shift: number;
  /** False once it is behind the bridge of the nose. All or nothing: a half-faded eye looks like a ghost when the head stops there. */
  shown: boolean;
}

/**
 * As the head turns, the far eye slides toward the nose and gets narrower, so
 * it stays a whole eye until the bridge of the nose covers it.
 */
export function fitFarEye(c: CharacterData, flat: Seen, edge: Seen): FarEye | null {
  const { view } = flat;
  const turned = Math.min(1, Math.max(0, (Math.abs(view.sin) - 0.15) / 0.25));
  if (!turned) return null;
  const side = view.sin > 0 ? 1 : -1;
  const look = EYES[c.parts.eyes ?? ''] ?? EYES['eyes.round']!;
  const w = EYE_W * look.w * carryEyes(c.shape).wide * (1 + 0.18 * slider(c, 'eyeSize'));
  const shift = 20 * Math.min(1, Math.max(0, (Math.abs(view.sin) - 0.15) / 0.65));
  const inner = EYE_X + 7 * slider(c, 'eyeSpacing') - w * INNER - shift;
  const whole = w * (1 + INNER) + 3;
  const half = flat.surface.half(EYE_Y);
  const rim = (seen: Seen) => (side > 0 ? seen.row(EYE_Y).r : -seen.row(EYE_Y).l);
  // Distances toward the far side, as seen.
  const out = (o: number) => side * (flat.at(side * Math.asin(Math.min(1, o / half)) + view.yaw, EYE_Y)[0] - CX);
  const limit = side * (edge.at(side * rim(edge), EYE_Y)[0] - CX) - 1;
  let room = 0;
  for (let o = 0; o <= whole; o++) {
    const b = Math.asin(Math.min(1, (inner + o) / half)) + Math.abs(view.yaw);
    if (b > rim(flat) - 0.05 || out(inner + o) > limit) break;
    room = o + Math.min(1, whole - o);
  }
  const seen = room ? out(inner + room) - out(inner) : 0;
  return { side, shift, width: lerp(1, room / whole, turned), shown: seen > 12.5 };
}

/** One eye, a woman's and a man's, as `[x, y]`: x from the middle to the outer corner at 60, y down. */
type Line = readonly Pt[];
const LID: [Line, Line] = [
  [[-52, 13], [-38, -7], [-8, -22], [26, -23], [50, -12], [60, 4]],
  [[-52, 15], [-38, 0], [-8, -14], [26, -16], [50, -9], [60, 3]],
];
const LOWER: [Line, Line] = [
  [[60, 6], [52, 28], [30, 42], [-4, 44], [-34, 34], [-52, 13]],
  [[60, 5], [52, 21], [30, 31], [-4, 33], [-34, 27], [-52, 15]],
];
/** The upper lash is one solid shape, from the inner corner over the lid to a point past the outer corner. */
const LASH: [Line, Line] = [
  [[-62, 20], [-44, -11], [-9, -33], [28, -37], [56, -27], [82, -12]],
  [[-60, 21], [-42, -5], [-9, -24], [28, -29], [56, -22], [77, -13]],
];
const UNDER: [Line, Line] = [
  [[82, -12], [70, 1], [64, 18], [52, -3], [26, -17], [-8, -16], [-38, -2], [-62, 20]],
  [[77, -13], [68, -3], [62, 6], [50, -3], [26, -10], [-8, -8], [-38, 3], [-60, 21]],
];
const FOLD: [Line, Line] = [
  [[-44, -32], [-12, -48], [22, -51], [54, -42]],
  [[-36, -22], [-8, -36], [26, -40], [58, -32]],
];

/** Drawing units for one of those. */
const SCALE = 0.56;
/** Half an eye's width, and how much of that lies toward the nose. */
const EYE_W = 60 * SCALE;
const INNER = 52 / 60;
const LASH_INK = '#20120f';

export function drawEyes(ctx: Ctx, c: CharacterData, body: BodyLook, state: EyeState): void {
  const look = EYES[c.parts.eyes ?? ''] ?? EYES['eyes.round']!;
  const skin = skinRamp(c.tints.skin!);
  const color = c.tints.eyes!;
  const size = 1 + 0.18 * slider(c, 'eyeSize');
  const m = Math.min(1, body.masc);
  const fit = carryEyes(c.shape);
  const eyeY = EYE_Y - 7 * fit.lift;
  const { face } = state;
  const { painted, iris: jump = 0, lash: flick = 0, sparkX = 0, sparkY = 0 } = state;
  const { eyeshadow, eyeliner } = c.skin?.makeup ?? {};
  const liner = eyeliner?.strength ?? 0;
  const ink = eyeliner ? mix(LASH_INK, eyeliner.color, 0.3 + 0.7 * liner) : LASH_INK;
  // From the side the front of an eye is open: a wedge that narrows toward its outer corner.
  const wedge = Math.min(1, Math.max(0, (Math.abs(state.turn ?? 0) - 0.8) / 0.17));
  const front = (y: number, x: number, to: number) => lerp(y, to, wedge * Math.min(1, Math.max(0, (-14 - x) / 34)));
  const blend = ([a, b]: [Line, Line], n: number): Pt[] => a.map(([x, y], i) => {
    const [px, py] = [lerp(x, b[i]![0], m), lerp(y, b[i]![1], m)];
    return [px, front(py, px, [-19 + 6 * m, 38 - 9 * m, -31 + 8 * m, -13 + 6 * m, -40 + 10 * m][n]!)];
  });
  const [lidLine, lowLine, lashLine, underLine, foldLine] = [LID, LOWER, LASH, UNDER, FOLD].map(blend) as [Pt[], Pt[], Pt[], Pt[], Pt[]];
  const tilt = look.tilt + 9 * (slider(c, 'eyeTilt') + fit.tilt);
  for (const s of [-1, 1] as const) {
    const far = state.far?.side === s ? state.far : null;
    if (far && !far.shown) continue;
    const k = far?.width ?? 1;
    // A narrow eye is a little lower too, or it reads as a slit.
    const low = 0.8 + 0.2 * Math.min(1, k * 1.4);
    const open = Math.max(0, (s < 0 ? face.openL : face.openR) * (1 - state.blink) * (1 + 0.25 * slider(c, 'eyeOpen')));
    const wide = SCALE * look.w * fit.wide * size * (1 + 0.15 * wedge);
    const cx = CX + s * (EYE_X + 7 * slider(c, 'eyeSpacing') - 60 * INNER * wide * (1 - k) - (far?.shift ?? 0));
    const down = look.down * (1 - 0.35 * face.squint);
    const at = (x: number, y: number): Pt => [cx + s * x * wide * k, eyeY + (y * fit.high - (tilt * x) / 60) * SCALE * size * low];
    // Where the lid is at rest, and where it goes: down to the lower lid, or up into a happy arc.
    const rest = (x: number) => {
      const y = lidAtRest(lidLine, x);
      return y < 0 ? y * look.up : y;
    };
    const joy = face.joy * (1 - Math.min(1, open * 1.5));
    const shut = (x: number) => {
      const round = 1 - Math.min(1.3, (x / 60) ** 2);
      return lerp(12 + 20 * down * round, 14 - 30 * round, joy);
    };
    const lid = (x: number) => lerp(shut(x), rest(x), Math.min(1.25, open));
    const thick = 0.6 + 0.4 * Math.min(1, open);
    // A point that rides on the lid, given where it is on an open eye.
    const ride = ([x, y]: Pt): Pt => {
      const base = lidAtRest(lidLine, x);
      return at(x, lid(x) + (y - base) * thick);
    };
    const top = spline(lidLine.map(([x]) => at(x, lid(x))), 30);
    const bottom = spline(lowLine.map(([x, y]) => at(x, Math.max(y * down, lid(x)))), 30);
    const eye = poly([...top, ...bottom]);
    if (eyeshadow) for (const [rise, alpha] of [[1, 0.17], [0.72, 0.22], [0.42, 0.26]] as const) {
      // From the lid up to the crease and out past the corner. The lid carries it down when the eye shuts.
      const over = lashLine.map(([x, y]) => ride([x + (x > 40 ? 12 * rise : 0), y - 30 * rise * (x < -50 ? 0.2 : 1)]));
      fill(ctx, poly([...top, ...spline(over, 24).reverse()]), rgba(eyeshadow.color, (alpha + 0.12) * eyeshadow.strength));
    }
    if (open > 0.25) {
      // The fold over the lid, with the hollow above it in shadow.
      const fold = foldLine.map(ride);
      if (!painted) {
        const hollow = [[-66, -14], [-52, -40], [-10, -58], [38, -57], [62, -48], [24, -47], [-14, -43], [-46, -25]] as Pt[];
        fill(ctx, poly(spline([...hollow, hollow[0]!].map(([x, y]) => ride([x, y + 9 * m])), 40)), rgba(skin.shade, 0.85));
      }
      pen(ctx, fold, 2.8 * Math.min(1, open), skin.line);
    }
    if (open > 0.06) {
      fill(ctx, eye, painted ? vertical(ctx, eyeY - 14, eyeY + 24, [[0, '#d8cade'], [0.55, '#fdfbff'], [1, '#fdfbff']]) : '#ffffff');
      inside(ctx, eye, () => {
        // A blink squashes the iris for a moment, and it springs back.
        const full = (34 - 3 * m) * SCALE * size * face.iris * fit.iris * (1 + 0.1 * jump);
        // The iris keeps more of its width than the white does.
        const r = full * (0.45 + 0.55 * k);
        const ry = (full * low * 1.1 * (1 - 0.16 * jump)) / (1 + 0.1 * jump);
        const ix = cx + (state.lookX * 7 - s * (0.5 + 13 * wedge)) * k;
        const iy = eyeY + (1 - 2 * m) + state.lookY * 4 + jump * 1.5;
        const stone = { x: ix, y: iy, r, ry, color, shakeX: sparkX, shakeY: sparkY };
        const dark = mix(multiply(color, '#5b5a72'), INK, 0.25);
        const iris = ellipse(ix, iy, r, ry);
        const glow = lighter(color);
        if (painted) {
          paintIris(ctx, stone);
          stroke(ctx, iris, mix(dark, INK, 0.3), 2.6);
        } else {
          // Flat tones: a dark ring, the lid's shadow on top, light gathering below, a small pupil.
          const ring = mix(dark, '#141018', 0.6);
          const [a, b] = [r - 2.5 * (0.5 + 0.5 * k), ry - 2.5];
          fill(ctx, iris, ring);
          fill(ctx, ellipse(ix, iy, a, b), color);
          inside(ctx, ellipse(ix, iy, a, b), () => {
            fill(ctx, ellipse(ix, iy + ry * 0.62, r * 0.95, ry * 0.68), glow);
            fill(ctx, ellipse(ix, iy - ry * 0.58, r * 1.2, ry * 0.6), mix(multiply(color, '#8c86a6'), INK, 0.12));
          });
          fill(ctx, ellipse(ix, iy, r * 0.36, ry * 0.4), ring);
        }
        // Shadow of the upper lid across the white.
        const cast = spline(lidLine.map(([x]) => at(x, lid(x) + 15 - (x < 0 ? x * 0.06 : 0))), 24);
        fill(ctx, poly([...top, ...cast.reverse()]), 'rgba(110,108,150,0.4)');
        if (painted) return paintSparkles(ctx, stone);
        fill(ctx, ellipse(ix - r * 0.32 + sparkX, iy - ry * 0.3 + sparkY, r * 0.24, ry * 0.17), '#ffffff');
      });
      // The lower lid shows only in the middle, with a few lashes toward the outer corner.
      const under = (x: number, y: number): Pt => at(x, Math.max(y * down, lid(x) + 3));
      const drop = lerp(46, 35, m);
      pen(ctx, [under(40, drop - 6), under(18, drop), under(-6, drop), under(-28, drop - 7)], 3 + 1.8 * liner, eyeliner ? ink : LASH_INK);
      if (m < 0.5 && open > 0.3) for (const [x, y, x2, y2] of [[42, 43, 48, 52], [51, 36, 60, 44], [58, 27, 68, 33]] as const) pen(ctx, [under(x, y), under(x2, y2)], 3.2, LASH_INK, 'end');
    }
    // Lash ends overshoot when the lid stops.
    const tip = ([x, y]: Pt): Pt => [x, y + (x > 60 ? flick * 10 : 0) - (joy > 0.5 && x > 60 ? -10 : 0)];
    const grow = 1 + 0.35 * liner;
    const over = spline(lashLine.map(([x, y]) => ride(tip([x * (x > 60 ? 1 + 0.12 * liner : 1), y * (y < 0 ? grow : 1)]))), 30);
    const back = spline(underLine.map((q) => ride(tip(q))), 34);
    fill(ctx, poly([...over, ...back]), ink);
    if (painted) paintLash(ctx, [6, 11, 17, 23].map((i): Pt => [over[i]![0], over[i]![1] + 2.6]), 2, color);
    // Loose lashes at both corners.
    if (m < 0.5 && open > 0.3) for (const lash of ([[[54, -22], [72, -27 + flick * 8], [86, -30 + flick * 16]], [[-46, -4], [-56, -3], [-68, -7]], [[-54, 8], [-62, 10], [-71, 8]]] as Pt[][]).slice(0, wedge > 0.3 ? 1 : 3)) pen(ctx, lash.map(ride), 4.4, ink, 'end');
  }
}

/** Brighter without going grey, so brown eyes stay brown. */
function lighter(color: string): string {
  const { r, g, b } = hexToRgb(color);
  const up = Math.min(1 + Math.max(0, 0.5 - luma(color)), 250 / Math.max(r, g, b, 1));
  return mix(rgbToHex({ r: r * up, g: g * up, b: b * up }), '#ffffff', 0.1 + 0.42 * luma(color));
}

/** Height of a lid line at `x`, flat past its ends. */
function lidAtRest(line: Pt[], x: number): number {
  const i = line.findIndex((q) => q[0] >= x);
  if (i === 0) return line[0]![1];
  if (i < 0) return line[line.length - 1]![1];
  const [a, b] = [line[i - 1]!, line[i]!];
  return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
}

export function drawBrows(ctx: Ctx, c: CharacterData, body: BodyLook, face: FacePose, far?: FarEye | null): void {
  const look = BROWS[c.parts.brows ?? ''] ?? BROWS['brows.soft']!;
  const hair = hairRamp(c.tints.hair!);
  const color = luma(hair.base) > 0.6 ? multiply(hair.deep, '#c9a9a0') : hair.line;
  const y = 312 + 9 * Math.min(1, body.masc) - 9 * slider(c, 'browHeight');
  const width = look.width * (1 + 0.45 * body.masc);
  for (const s of [-1, 1]) {
    const x = (o: number) => CX + s * (o + 7 * slider(c, 'eyeSpacing'));
    if (far?.side === s && !far.shown) continue;
    const inner = y + look.inner - face.browIn;
    const outer = y + look.outer - face.browOut;
    const line = spline([[x(25), inner], [x(51), lerp(inner, outer, 0.4) - look.arch * 0.6], [x(77), lerp(inner, outer, 0.75) - look.arch], [x(103), outer - look.arch * 0.9]], 16);
    const { left, right } = edges(line, (t) => width * Math.min(1, 0.6 + 3 * t) * Math.max(0.05, 1 - t ** 2.4) ** 0.8);
    fill(ctx, poly([...left, ...right.reverse()]), color);
  }
}

/** A place on the face, `x` from its middle, as seen. */
function onFace(seen: Seen, x: number, y: number): Pt {
  const { surface: s, view } = seen;
  const mid = s.mid?.(y) ?? 0;
  const round = Math.sqrt(Math.max(0, 1 - (x / Math.max(1, s.half(y))) ** 2));
  const [px, py] = project(view, [x, y, mid + (s.front(y) - mid) * round + (s.bump?.(x, y) ?? 0)]);
  return [px, py];
}

/**
 * The nose stands off the face, so its ridge slides over the far cheek as the
 * head turns and becomes the outline from the side. Its shadow falls away from the light.
 */
export function drawNose(ctx: Ctx, seen: Seen, c: CharacterData, body: BodyLook, painted = false): void {
  const { view } = seen;
  if (view.cos < 0.05) return;
  const skin = skinRamp(c.tints.skin!);
  const y = NOSE_Y + 6 * slider(c, 'noseLength');
  const m = Math.min(1, body.masc);
  const at = (x: number, down: number) => onFace(seen, x, y + down);
  if (painted) paintNose(onto(ctx, seen, 'front'), c, body, y);
  const wing = 11 + 4 * m;
  const turned = Math.min(1, Math.abs(view.sin) / 0.45);
  const side = -Math.sign(view.sin) || 1;
  // The side away from the light, where it can be seen, and the underside.
  const top = -25 - 6 * m;
  const shadow: Pt[] = view.sin < 0.2
    ? [at(0.5, top), at(1, -8), at(0, 0), at(1, 8), at(wing * 0.62, 7), at(wing * 0.7, 0), at(wing * 0.45, -8)]
    : [at(0, 0), at(-wing * 0.75, 3), at(-wing * 0.55, 7), at(1, 9)];
  fill(ctx, poly(shadow), skin.shade);
  // Face on, only a short line beside the ridge. Turned, the ridge itself.
  const start = lerp(-18 - 5 * m, -27 - 7 * m, turned);
  if (Math.abs(view.sin) < 0.88) {
    // Thick at the tip, thin toward the bridge.
    pen(ctx, [at(0, 0), at(0, start * 0.5), at(0, start)], lerp(3.8, 4.4, turned) + 0.6 * m, skin.line, 'end');
    if (turned > 0.3) pen(ctx, [at(0, -2.5), at(0, 3), at(side * 2, 8)], 3.2, skin.line);
  }
  // Nostril.
  const near = view.sin > 0 ? -1 : 1;
  if (m > 0.4 || turned > 0.3) pen(ctx, [at(near * wing * 0.85, 4), at(near * wing * 0.6, 8), at(near * 3, 8)], 2.4 + 0.6 * m, skin.line);
}

export function drawBlush(ctx: Ctx, c: CharacterData, amount: number): void {
  const color = multiply(c.tints.skin!, '#ff8d86');
  const powder = c.skin?.makeup?.blush;
  // Swept up from the cheek toward the ear.
  if (powder) for (const s of [-1, 1]) for (const k of [1, 0.8, 0.6, 0.4]) fill(ctx, ellipse(CX + s * 78, 394, 34 * k, 17 * k, -s * 0.3), rgba(powder.color, 0.17 * powder.strength));
  for (const s of [-1, 1]) {
    const x = CX + s * 73;
    for (const k of [1, 0.78, 0.56, 0.34]) fill(ctx, ellipse(x, 396, 30 * k, 15 * k), rgba(color, 0.13 * amount));
    // Pencil ticks when the cheeks really glow.
    const ticks = Math.max(0, amount - 0.5) * 2;
    if (ticks > 0.05) for (let i = -1; i <= 1; i++) pen(ctx, [[x + i * 10 + 4, 390], [x + i * 10 - 4, 402]], 2, rgba(multiply(color, '#e89a94'), Math.min(1, ticks)));
  }
}

export function drawMouth(ctx: Ctx, c: CharacterData, body: BodyLook, face: FacePose, painted = false): void {
  const skin = skinRamp(c.tints.skin!);
  const w = face.mouthW * (1 + 0.28 * slider(c, 'mouthWidth') + 0.12 * body.masc);
  const y = MOUTH_Y + 3 * body.masc - 7 * slider(c, 'mouthHeight');
  const left: Pt = [CX - w, y - face.curve * 5 + face.skew * 4];
  const right: Pt = [CX + w, y - face.curve * 5 - face.skew * 5];
  const mid = y + face.curve * 5;
  const lipstick = c.skin?.makeup?.lipstick ?? (painted ? ownLips(c, body) : undefined);
  const plain = mix(multiply(skin.base, '#8f3f45'), INK, 0.25);
  const line = lipstick ? mix(plain, mix(lipstick.color, INK, 0.55), lipstick.strength) : plain;
  const lips = lipstick && rgba(lipstick.color, 0.2 + 0.75 * lipstick.strength);
  if (face.mouthOpen < 2) {
    if (lipstick) {
      const [l, r] = [w * 0.86, w * 0.86];
      fill(ctx, (p) => {
        p.moveTo(CX - l, left[1]);
        p.bezierCurveTo(CX - l * 0.6, mid - 7, CX - l * 0.3, mid - 10, CX, mid - 6.5);
        p.bezierCurveTo(CX + r * 0.3, mid - 10 - face.skew * 2, CX + r * 0.6, mid - 7 - face.skew * 2, CX + r, right[1]);
        p.bezierCurveTo(CX + r * 0.6, mid + 9, CX + r * 0.35, mid + 12, CX, mid + 12);
        p.bezierCurveTo(CX - l * 0.35, mid + 12, CX - l * 0.6, mid + 9, CX - l, left[1]);
        p.closePath();
      }, lips!);
      pen(ctx, [left, [CX - w * 0.4, mid], [CX + w * 0.4, mid - face.skew * 2], right], 2.7, line);
      return pen(ctx, [[CX - 8, mid + 6], [CX, mid + 7], [CX + 8, mid + 6]], 2.4, rgba(mix(lipstick.color, '#ffffff', 0.6), 0.6));
    }
    pen(ctx, [left, [CX - w * 0.4, mid], [CX + w * 0.4, mid - face.skew * 2], right], 3.4, skin.line);
    // Shadow under the lower lip.
    fill(ctx, (p) => {
      p.moveTo(CX - 9, y + 15);
      p.quadraticCurveTo(CX, y + 11, CX + 9, y + 15);
      p.quadraticCurveTo(CX, y + 22 - 2 * Math.min(1, body.masc), CX - 9, y + 15);
      p.closePath();
    }, skin.shade);
    return;
  }
  const o = face.mouthOpen;
  const round = Math.max(0, 1 - Math.abs(face.curve)) * 0.7;
  const top = lerp(mid - 1, y - 9, round);
  const shape: Shape = (p) => {
    p.moveTo(...left);
    p.bezierCurveTo(CX - w * 0.5, top, CX + w * 0.5, top, ...right);
    p.bezierCurveTo(CX + w * 1.02, y + o * 0.75, CX + w * 0.55, y + o * 1.12, CX, y + o * 1.12);
    p.bezierCurveTo(CX - w * 0.55, y + o * 1.12, CX - w * 1.02, y + o * 0.75, ...left);
    p.closePath();
  };
  if (lips) stroke(ctx, shape, lips, 11);
  fill(ctx, shape, '#8c2f3d');
  inside(ctx, shape, () => {
    fill(ctx, ellipse(CX, y + o * 1.12, w * 0.72, o * 0.52), '#ea8a86');
    if (face.teeth > 0.05) {
      const h = Math.min(7.5, 2 + o * 0.22) * face.teeth;
      ctx.beginPath();
      ctx.moveTo(left[0], left[1] - 12);
      ctx.lineTo(left[0], left[1] + h * 0.4);
      ctx.bezierCurveTo(CX - w * 0.5, top + h, CX + w * 0.5, top + h, right[0], right[1] + h * 0.4);
      ctx.lineTo(right[0], right[1] - 12);
      ctx.fillStyle = '#fffdf8';
      ctx.fill();
    }
  });
  stroke(ctx, shape, line, 3);
}
