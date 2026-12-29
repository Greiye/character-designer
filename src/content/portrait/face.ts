/** Head, eyes, brows and mouth. All of it is numbers, so any two faces blend into each other. */
import type { Viseme } from '../../core/animator';
import type { CharacterData } from '../../core/types';
import { raceOf, racePieces } from '../placeholder/races';
import type { BodyLook } from './body';
import { CX, INK, clothRamp, ellipse, fill, inside, lerp, luma, mix, pen, poly, rgba, skinRamp, spline, stroke, vertical, edges, type Ctx, type Pt, type Shape } from './kit';
import { multiply } from '../../core/color';

export const EYE_Y = 350;
const EYE_X = 69;
const MOUTH_Y = 450;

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
  mouthW: 21, mouthOpen: 0, curve: 0.35, skew: 0, teeth: 0, blush: 0.35,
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
  'mouth.smile': { curve: 0.8, mouthW: 25 },
  'mouth.neutral': { curve: 0.08, mouthW: 18 },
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

interface EyeLook {
  /** Half width, height above and below the middle. */
  w: number;
  up: number;
  down: number;
  tilt: number;
  /** Lash thickness. */
  lash: number;
}

const EYES: Record<string, EyeLook> = {
  'eyes.round': { w: 36, up: 27, down: 17, tilt: 3, lash: 9 },
  'eyes.sharp': { w: 39, up: 22, down: 13, tilt: 11, lash: 10 },
  'eyes.sleepy': { w: 37, up: 18, down: 16, tilt: -3, lash: 9 },
  'eyes.wide': { w: 37, up: 32, down: 19, tilt: 4, lash: 10 },
  'eyes.narrow': { w: 39, up: 16, down: 11, tilt: 7, lash: 8 },
};

const BROWS: Record<string, { inner: number; outer: number; arch: number; width: number }> = {
  'brows.soft': { inner: 0, outer: 3, arch: 11, width: 6 },
  'brows.straight': { inner: 0, outer: 1, arch: 4, width: 7 },
  'brows.stern': { inner: 9, outer: -5, arch: 6, width: 9 },
  'brows.worried': { inner: -9, outer: 6, arch: 5, width: 5.5 },
};

const slider = (c: CharacterData, id: string) => c.shape?.[id] ?? 0;

/** Chin and jaw of this character. `grow` widens the outline, e.g. for beards. */
export function faceShape(c: CharacterData, body: BodyLook, grow = 0): Shape {
  const w = 118 + 7 * slider(c, 'faceWidth') + 3 * body.masc + grow;
  const jaw = 90 + 13 * body.masc + 11 * slider(c, 'jaw') + grow;
  const chin = 501 + 7 * body.masc + 10 * slider(c, 'chinLength') + grow;
  const tip = 13 + 15 * body.masc + 7 * slider(c, 'chinWidth');
  return (ctx) => {
    ctx.moveTo(CX - w, 290);
    ctx.bezierCurveTo(CX - w - 1, 355, CX - w + 3, 405, CX - jaw, 440);
    ctx.bezierCurveTo(CX - jaw + 24, 470, CX - tip - 24, chin - 3, CX - tip, chin);
    ctx.quadraticCurveTo(CX, chin + 4, CX + tip, chin);
    ctx.bezierCurveTo(CX + tip + 24, chin - 3, CX + jaw - 24, 470, CX + jaw, 440);
    ctx.bezierCurveTo(CX + w - 3, 405, CX + w + 1, 355, CX + w, 290);
    ctx.bezierCurveTo(CX + w + 6, 170, CX + 70, 122, CX, 122);
    ctx.bezierCurveTo(CX - 70, 122, CX - w - 6, 170, CX - w, 290);
    ctx.closePath();
  };
}

/** Drawing units per centimeter on the head. */
const CM = 15;

export function drawEars(ctx: Ctx, c: CharacterData): void {
  const { ears } = raceOf(c);
  if (ears === null) return;
  const skin = skinRamp(c.tints.skin!);
  const w = 118 + 7 * slider(c, 'faceWidth');
  // A pointed ear's tip, from where a round one ends.
  const [out, up] = ears ? [ears[0] * CM * 0.9, ears[1] * CM * 0.9] : [0, 0];
  for (const s of [-1, 1]) {
    const ear: Shape = (p) => {
      p.moveTo(CX + s * (w - 6), 334);
      if (ears) {
        p.quadraticCurveTo(CX + s * (w + 10 + out * 0.4), 322 - up * 0.35, CX + s * (w + 25 + out), 326 - up);
        p.quadraticCurveTo(CX + s * (w + 22 + out * 0.6), 366 - up * 0.3, CX + s * (w - 6), 402);
      } else {
        p.bezierCurveTo(CX + s * (w + 12), 314, CX + s * (w + 27), 326, CX + s * (w + 23), 354);
        p.bezierCurveTo(CX + s * (w + 20), 378, CX + s * (w + 10), 402, CX + s * (w - 6), 402);
      }
    };
    fill(ctx, ear, skin.base);
    fill(ctx, (p) => {
      p.moveTo(CX + s * (w - 2), 344);
      if (ears) {
        p.quadraticCurveTo(CX + s * (w + 11 + out * 0.35), 336 - up * 0.3, CX + s * (w + 15 + out * 0.75), 338 - up * 0.72);
        p.quadraticCurveTo(CX + s * (w + 11 + out * 0.4), 362 - up * 0.25, CX + s * (w - 2), 384);
      } else {
        p.bezierCurveTo(CX + s * (w + 13), 330, CX + s * (w + 17), 344, CX + s * (w + 13), 360);
        p.bezierCurveTo(CX + s * (w + 6), 356, CX + s * (w + 6), 374, CX + s * (w - 2), 384);
      }
    }, skin.shade);
    stroke(ctx, ear, skin.line, 2.4);
  }
}

/** Horns and cat ears (`top`) or tusks: the head pieces the 3D looks use, seen from the front. */
export function drawRacePieces(ctx: Ctx, c: CharacterData, top: boolean): void {
  for (const piece of racePieces(c)) {
    if (piece.on !== 'head' || !!piece.top !== top) continue;
    const tint = piece.color ?? c.tints[piece.tint!]!;
    const r = piece.tint === 'skin' ? skinRamp(tint) : clothRamp(tint);
    // Squeezed above the skull, to stay in the picture. Tusks are measured from the lips, which sit higher here than on the 3D heads.
    const y = (at: number) => (top ? EYE_Y - Math.min(1, at) * 214 - Math.max(0, at - 1) * 100 : MOUTH_Y + 6 - (at + 0.67) * 120);
    for (const s of piece.both ? [-1, 1] : [1]) {
      const line = spline(piece.path.map(([x, at]) => [CX + s * x * 118, y(at)] as Pt), 16);
      const last = piece.path.length - 1;
      const { left, right } = edges(line, (t) => {
        const i = Math.min(last - 1, Math.floor(t * last));
        return Math.max(0.5, lerp(piece.path[i]![3], piece.path[i + 1]![3], t * last - i) * 2 * CM);
      });
      const shape = poly([...left, ...[...right].reverse()]);
      fill(ctx, shape, r.base);
      fill(ctx, poly([...line, ...(s < 0 ? left : right).slice().reverse()]), r.shade);
      stroke(ctx, shape, r.line, 2.6);
    }
  }
}

/** Skin of the head with its soft shading. `cast` draws the hair's shadow, clipped to the face. */
export function drawHead(ctx: Ctx, c: CharacterData, body: BodyLook, cast: (color: string) => void): void {
  const skin = skinRamp(c.tints.skin!);
  const face = faceShape(c, body);
  fill(ctx, face, skin.base);
  inside(ctx, face, () => {
    cast(skin.shade);
    // Edge of the cheeks turns away from the light.
    for (const s of [-1, 1]) {
      const g = ctx.createLinearGradient(CX + s * 126, 0, CX + s * 92, 0);
      g.addColorStop(0, rgba(skin.shade, 0.75));
      g.addColorStop(1, rgba(skin.shade, 0));
      ctx.fillStyle = g;
      ctx.fillRect(CX + (s < 0 ? -130 : 0), 300, 130, 210);
    }
  });
  stroke(ctx, face, skin.line, 2.6);
}

export function drawBeard(ctx: Ctx, c: CharacterData, body: BodyLook): void {
  const id = c.parts.beard;
  if (!id) return;
  const hair = clothRamp(c.tints.hair!);
  const long = id === 'beard.full' ? 1 : 0;
  const outer = faceShape(c, body, 2 + long * 7);
  const inner: Shape = (p) => {
    p.moveTo(CX - 108, 340);
    p.lineTo(CX - 104, 372);
    p.bezierCurveTo(CX - 98, 420, CX - 72, 428, CX - 48, 428);
    p.quadraticCurveTo(CX - 20, 418, CX, 425);
    p.quadraticCurveTo(CX + 20, 418, CX + 48, 428);
    p.bezierCurveTo(CX + 72, 428, CX + 98, 420, CX + 104, 372);
    p.lineTo(CX + 108, 340);
    p.closePath();
  };
  const lips: Shape = (p) => p.ellipse(CX, 452, 34, 13, 0, 0, Math.PI * 2);
  ctx.save();
  ctx.beginPath();
  ctx.rect(CX - 160, 340, 320, 240);
  inner(ctx);
  ctx.clip('evenodd');
  if (id === 'beard.stubble') {
    fill(ctx, (p) => { faceShape(c, body)(p); lips(p); }, rgba(hair.base, 0.3));
    ctx.restore();
    return;
  }
  ctx.beginPath();
  outer(ctx);
  lips(ctx);
  ctx.fillStyle = vertical(ctx, 380, 515, [[0, hair.base], [1, hair.shade]]);
  ctx.fill('evenodd');
  stroke(ctx, outer, hair.line, 2.4);
  for (let i = -5; i <= 5; i++) {
    const x = CX + i * 15;
    const y = 497 - Math.abs(i) * 6;
    pen(ctx, [[x, y - 25], [x - i * 0.6, y - 10], [x - i * 1.5, y + 4 + long * 6]], 3, hair.shade);
  }
  ctx.restore();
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
}

export function drawEyes(ctx: Ctx, c: CharacterData, body: BodyLook, state: EyeState): void {
  const look = EYES[c.parts.eyes ?? ''] ?? EYES['eyes.round']!;
  const skin = skinRamp(c.tints.skin!);
  const color = c.tints.eyes!;
  const size = 1 + 0.18 * slider(c, 'eyeSize');
  const { face } = state;
  for (const s of [-1, 1] as const) {
    const open = Math.max(0, (s < 0 ? face.openL : face.openR) * (1 - state.blink) * (1 + 0.25 * slider(c, 'eyeOpen')));
    const cx = CX + s * (EYE_X + 7 * slider(c, 'eyeSpacing'));
    const w = look.w * size;
    const up = look.up * size * (1 - 0.17 * body.masc);
    const down = look.down * size * (1 - 0.5 * face.squint);
    const tilt = look.tilt + 6 * slider(c, 'eyeTilt');
    const at = (o: number, y: number): Pt => [cx + s * o, EYE_Y + y];
    const inner = at(-w * 0.92, 6);
    const outer = at(w, -2 - tilt);
    // The lid travels from its open curve down to the lower lid (or up into a happy arc).
    const joy = face.joy * (1 - Math.min(1, open * 1.5));
    const lid = (o: number, high: number) => at(o, lerp(lerp(down * 0.95, -up * 1.15, joy), -up * high, Math.min(1.2, open)));
    const t1 = lid(-w * 0.62, 1.35);
    const t2 = lid(w * 0.45, 1.5);
    const b1 = at(w * 0.6, down * 1.25);
    const b2 = at(-w * 0.45, down * 1.4);
    const eye: Shape = (p) => {
      p.moveTo(...inner);
      p.bezierCurveTo(...t1, ...t2, ...outer);
      p.bezierCurveTo(...b1, ...b2, ...inner);
      p.closePath();
    };
    if (open > 0.06) {
      fill(ctx, eye, '#fdfbff');
      inside(ctx, eye, () => {
        const r = 18.5 * size * face.iris;
        const ry = r * 1.32;
        const ix = cx + state.lookX * 7 - s * 1.5;
        const iy = EYE_Y - 1 + state.lookY * 4 + (look.up < 20 ? 3 : 0);
        const dark = mix(multiply(color, '#5a4468'), INK, 0.35);
        const iris = ellipse(ix, iy, r, ry);
        fill(ctx, iris, vertical(ctx, iy - ry, iy + ry, [[0, dark], [0.42, multiply(color, '#a998c0')], [0.72, color], [1, mix(color, '#ffffff', 0.5)]]));
        inside(ctx, iris, () => {
          fill(ctx, ellipse(ix, iy + ry * 0.92, r * 0.8, ry * 0.42), rgba(mix(color, '#ffffff', 0.62), 0.75));
          fill(ctx, ellipse(ix, iy - 1, r * 0.42, ry * 0.46), mix(dark, INK, 0.5));
        });
        stroke(ctx, iris, dark, 2.4);
        // Shadow of the upper lid.
        ctx.beginPath();
        ctx.moveTo(inner[0], inner[1] - 60);
        ctx.lineTo(inner[0], inner[1] + 5);
        ctx.bezierCurveTo(t1[0], t1[1] + 11, t2[0], t2[1] + 11, outer[0], outer[1] + 7);
        ctx.lineTo(outer[0], outer[1] - 60);
        ctx.fillStyle = 'rgba(62,38,84,0.3)';
        ctx.fill();
        fill(ctx, ellipse(ix - r * 0.38, iy - ry * 0.42, r * 0.3, ry * 0.27, 0.3), '#ffffff');
        fill(ctx, ellipse(ix + r * 0.4, iy + ry * 0.42, r * 0.15, ry * 0.13), 'rgba(255,255,255,0.92)');
      });
      // Lower lashes, only toward the outer corner.
      pen(ctx, [at(w * 0.94, -tilt * 0.5 + 1), at(w * 0.55, down * 0.86), at(0, down * 1.06)], 2.6, rgba(skin.line, 0.95));
    }
    // Upper lash: thick at the outer end, with a small wing.
    const lash = look.lash * (1 - 0.38 * body.masc) * (0.62 + 0.38 * Math.min(1, open));
    const under: Pt[] = [];
    const over: Pt[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const [x, y] = cubic(inner, t1, t2, outer, t);
      under.push([x, y + 1]);
      over.push([x, y - lash * (0.22 + 0.78 * t ** 0.8) * (t > 0.96 ? 0.8 : 1)]);
    }
    const wing = 9 * (1 - 0.6 * body.masc);
    const drop = joy > 0.5 ? 5 : -3;
    fill(ctx, poly([...under, [outer[0] + s * wing, outer[1] + drop - 3], ...over.reverse()]), INK);
    if (body.masc < 0.5 && open > 0.3) {
      pen(ctx, [[outer[0] - s * 3, outer[1] - 4], [outer[0] + s * 7, outer[1] - 9], [outer[0] + s * 13, outer[1] - 17]], 4, INK, 'end');
    }
    // Crease above the lid.
    if (open > 0.25) {
      const lift = 11 + lash * 0.55;
      const crease = [0.2, 0.45, 0.7, 0.95].map((t) => {
        const [x, y] = cubic(inner, t1, t2, outer, t);
        return [x, y - lift] as Pt;
      });
      pen(ctx, crease, 2.4, rgba(skin.line, 0.8 * Math.min(1, open)));
    }
  }
}

export function drawBrows(ctx: Ctx, c: CharacterData, body: BodyLook, face: FacePose): void {
  const look = BROWS[c.parts.brows ?? ''] ?? BROWS['brows.soft']!;
  const hair = clothRamp(c.tints.hair!);
  const color = luma(hair.base) > 0.6 ? multiply(hair.deep, '#c9a9a0') : hair.line;
  const y = 301 + 5 * body.masc - 9 * slider(c, 'browHeight');
  const width = look.width * (1 + 0.6 * body.masc);
  for (const s of [-1, 1]) {
    const x = (o: number) => CX + s * (o + 7 * slider(c, 'eyeSpacing'));
    const inner = y + look.inner - face.browIn;
    const outer = y + look.outer - face.browOut;
    const line = spline([[x(31), inner], [x(62), (inner + outer) / 2 - look.arch], [x(88), outer - look.arch * 0.45], [x(110), outer + 5]], 14);
    const { left, right } = edges(line, (t) => width * (0.55 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.3)) - 0.5 * t));
    fill(ctx, poly([...left, ...right.reverse()]), color);
  }
}

export function drawNose(ctx: Ctx, c: CharacterData, body: BodyLook): void {
  const skin = skinRamp(c.tints.skin!);
  const y = 408 + 6 * slider(c, 'noseLength');
  pen(ctx, [[CX + 3, y - 19 - 14 * body.masc], [CX + 1, y - 8], [CX + 4, y + 1], [CX - 2, y + 5]], 2.6 + body.masc, skin.line);
  fill(ctx, poly([[CX + 4, y - 10], [CX + 13 + 4 * body.masc, y + 5], [CX - 1, y + 6]]), rgba(skin.shade, 0.8));
}

export function drawBlush(ctx: Ctx, c: CharacterData, amount: number): void {
  const color = multiply(c.tints.skin!, '#ff8d86');
  for (const s of [-1, 1]) {
    const x = CX + s * 78;
    const g = ctx.createRadialGradient(x, 398, 2, x, 398, 34);
    g.addColorStop(0, rgba(color, 0.55 * amount));
    g.addColorStop(1, rgba(color, 0));
    ctx.save();
    ctx.translate(0, 398 * 0.45);
    ctx.scale(1, 0.55);
    ctx.fillStyle = g;
    ctx.fillRect(x - 36, 360, 72, 76);
    ctx.restore();
  }
}

export function drawMouth(ctx: Ctx, c: CharacterData, body: BodyLook, face: FacePose): void {
  const skin = skinRamp(c.tints.skin!);
  const w = face.mouthW * (1 + 0.28 * slider(c, 'mouthWidth') + 0.12 * body.masc);
  const y = MOUTH_Y + 3 * body.masc - 7 * slider(c, 'mouthHeight');
  const left: Pt = [CX - w, y - face.curve * 5 + face.skew * 4];
  const right: Pt = [CX + w, y - face.curve * 5 - face.skew * 5];
  const mid = y + face.curve * 5;
  const line = mix(multiply(skin.base, '#8f3f45'), INK, 0.25);
  if (face.mouthOpen < 2) {
    pen(ctx, [left, [CX - w * 0.4, mid], [CX + w * 0.4, mid - face.skew * 2], right], 3.4, line);
    // Tint and shadow of the lower lip.
    pen(ctx, [[CX - 9, y + 13], [CX, y + 15], [CX + 9, y + 13]], 3.2, rgba(multiply(skin.base, '#e8867f'), body.masc > 0.5 ? 0.4 : 0.75));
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
  stroke(ctx, shape, line, 2.5);
}
