/**
 * Realistic face decals: almond eyes with sclera, shaded iris, pupil, lids,
 * lashes and crease; brows made of hair strokes; a shaded nose; lips with a
 * cupid's bow, teeth and tongue; soft socket, cheek and chin shading.
 *
 * Shares expressions, face parts and layout with the cartoon decals in
 * `face.ts`, which resolves them and calls `drawRealisticFace`.
 *
 * Sizes are in "face centimeters" (`cm`): 20 feature units, so on the
 * Humanoid head (featureScale 0.5, 0.125 cm per face unit) features are
 * 1.25x life size, which reads better on a low-poly head.
 */
import type { EyeCarry } from './eyes';
import type { BrowPose, BrowStyle, EyeKind, EyeStyle, MouthKind } from './face';

export interface RealisticFaceInput {
  c: number;
  /** Placement unit (face units -> pixels). */
  u: number;
  /** Feature size unit. */
  f: number;
  eyeX: number;
  eyeY: number;
  browY: number;
  mouthY: number;
  eyes: [EyeKind, EyeKind];
  brows: [BrowPose, BrowPose];
  mouth: MouthKind;
  eyeStyle: EyeStyle;
  eyeFit?: EyeCarry;
  browStyle: BrowStyle;
  mouthWidth: number;
  skin: string;
  iris: string;
  hair: string;
  /** Turns the lips' own color into what is worn on them. */
  lips?: (own: string) => string;
  features: ReadonlySet<string>;
}

interface Point {
  x: number;
  y: number;
}

/** Draws an eye wider or higher around its own middle, as the fine sliders ask. */
export function fitted(ctx: CanvasRenderingContext2D, x: number, y: number, { eyeFit }: RealisticFaceInput, draw: () => void): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(eyeFit?.wide ?? 1, eyeFit?.high ?? 1);
  ctx.translate(-x, -y);
  draw();
  ctx.restore();
}

export function drawRealisticFace(ctx: CanvasRenderingContext2D, input: RealisticFaceInput): void {
  const { c, u, f } = input;
  const cm = 20 * f;
  const skin = input.skin;
  const shade = mix(skin, '#4a2418', 0.45);
  const eyeY = input.eyeY * u;
  const mouthY = input.mouthY * u;
  const noseY = eyeY + (mouthY - eyeY) * 0.54;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Soft modelling under the features: sockets, cheeks, under the nose and lip.
  if (input.features.has('eyes')) {
    for (const side of [-1, 1] as const) {
      const ex = c + side * input.eyeX * u;
      glow(ctx, ex + side * 0.15 * cm, eyeY - 0.2 * cm, 2.3 * cm, 1.6 * cm, shade, 0.32);
      glow(ctx, ex + side * 0.4 * cm, eyeY + 2.4 * cm, 1.9 * cm, 1.3 * cm, mix(skin, '#d0505e', 0.55), 0.2);
    }
    // Nose: bridge sides, the shadow under the tip, nostrils, a tip highlight.
    for (const side of [-1, 1] as const) {
      glow(ctx, c + side * 0.75 * cm, eyeY + 1.4 * cm, 0.45 * cm, 1.9 * cm, shade, 0.22);
    }
    glow(ctx, c, noseY + 0.3 * cm, 1.1 * cm, 0.45 * cm, shade, 0.45);
    ctx.fillStyle = withAlpha(mix(skin, '#2a1410', 0.65), 0.75);
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.ellipse(c + side * 0.42 * cm, noseY + 0.18 * cm, 0.24 * cm, 0.12 * cm, side * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = withAlpha(shade, 0.55);
      ctx.lineWidth = 0.09 * cm;
      ctx.beginPath();
      ctx.arc(c + side * 0.62 * cm, noseY - 0.02 * cm, 0.4 * cm, side < 0 ? Math.PI * 0.55 : -Math.PI * 0.25, side < 0 ? Math.PI * 1.25 : Math.PI * 0.45);
      ctx.stroke();
    }
    glow(ctx, c, noseY - 0.45 * cm, 0.45 * cm, 0.35 * cm, '#ffffff', 0.22);
  }

  if (input.features.has('mouth')) drawLips(ctx, input, c, mouthY, cm);

  ([-1, 1] as const).forEach((side, i) => {
    const ex = c + side * input.eyeX * u;
    if (input.features.has('eyes')) fitted(ctx, ex, eyeY, input, () => drawEye(ctx, input.eyes[i]!, ex, eyeY, side, input, cm));
    if (input.features.has('brows')) drawBrow(ctx, input.brows[i]!, ex, input.browY * u, side, input, cm, f);
  });
  ctx.restore();
}

// Eyes.

function drawEye(
  ctx: CanvasRenderingContext2D,
  kind: EyeKind,
  ex: number,
  ey: number,
  side: -1 | 1,
  input: RealisticFaceInput,
  cm: number,
): void {
  const style = input.eyeStyle;
  const w = (0.95 + style.rx * 0.03) * cm;
  const lidLine = mix(input.skin, '#1c0f0c', 0.8);
  const crease = withAlpha(mix(input.skin, '#3a1a12', 0.6), 0.5);
  const inner = { x: ex - side * w, y: ey + 0.05 * cm };
  const outer = { x: ex + side * w, y: ey - (0.1 + style.tilt * 0.6) * cm };

  if (kind === 'closedUp' || kind === 'closedDown' || kind === 'wink') {
    const lift = kind === 'closedDown' ? -0.35 : kind === 'wink' ? 0.4 : 0.32;
    ctx.strokeStyle = lidLine;
    ctx.lineWidth = 0.16 * cm;
    ctx.beginPath();
    ctx.moveTo(inner.x, inner.y);
    ctx.quadraticCurveTo(ex, ey - lift * 2 * cm, outer.x, outer.y);
    ctx.stroke();
    if (kind === 'closedDown') {
      // Lashes hanging from the closed lid.
      ctx.lineWidth = 0.07 * cm;
      for (let t = 0.35; t <= 0.95; t += 0.15) {
        const p = quad(inner, { x: ex, y: ey - lift * 2 * cm }, outer, t);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + side * 0.12 * cm, p.y + 0.28 * cm);
        ctx.stroke();
      }
    } else {
      // Squeezed cheek below a smiling or winking eye.
      ctx.strokeStyle = crease;
      ctx.lineWidth = 0.09 * cm;
      ctx.beginPath();
      ctx.moveTo(inner.x + side * 0.3 * cm, ey + 0.55 * cm);
      ctx.quadraticCurveTo(ex, ey + 0.2 * cm, outer.x - side * 0.1 * cm, ey + 0.35 * cm);
      ctx.stroke();
    }
    ctx.strokeStyle = crease;
    ctx.lineWidth = 0.1 * cm;
    ctx.beginPath();
    ctx.moveTo(inner.x + side * 0.25 * cm, inner.y - 0.55 * cm);
    ctx.quadraticCurveTo(ex, ey - (lift * 2 + 0.9) * cm, outer.x, outer.y - 0.45 * cm);
    ctx.stroke();
    return;
  }

  let up = (0.42 + style.ry * 0.012) * cm;
  if (style.lidded) up *= 0.72;
  if (kind === 'wide') up *= 1.35;
  if (kind === 'half') up *= 0.5;
  const low = 0.42 * cm * (kind === 'wide' ? 1.1 : 1);
  const upper = (path: Path2D | CanvasRenderingContext2D) => {
    path.moveTo(inner.x, inner.y);
    path.bezierCurveTo(inner.x + side * w * 0.45, ey - up * 1.3, outer.x - side * w * 0.35, outer.y - up * 1.15, outer.x, outer.y);
  };
  const almond = new Path2D();
  upper(almond);
  almond.bezierCurveTo(outer.x - side * w * 0.3, ey + low * 1.05, inner.x + side * w * 0.45, ey + low * 1.1, inner.x, inner.y);
  almond.closePath();

  const irisR = 0.58 * cm;
  const iy = ey + 0.04 * cm;
  ctx.save();
  ctx.clip(almond);
  // Nearly white eyes glow: white all over, with only a faint rim and pupil.
  const glowing = parseInt(input.iris.slice(1, 3), 16) + parseInt(input.iris.slice(3, 5), 16) + parseInt(input.iris.slice(5, 7), 16) > 690;
  ctx.fillStyle = glowing ? '#ffffff' : '#f1ebe4';
  ctx.fillRect(ex - 2 * w, ey - 2 * w, 4 * w, 4 * w);
  // Pink corners and a rounded eyeball.
  glow(ctx, inner.x, inner.y, 0.5 * cm, 0.4 * cm, '#d88a86', glowing ? 0.3 : 0.7);
  glow(ctx, outer.x, outer.y, 0.6 * cm, 0.5 * cm, '#a88c84', glowing ? 0.15 : 0.5);
  const iris = ctx.createRadialGradient(ex - 0.1 * cm, iy - 0.15 * cm, irisR * 0.1, ex, iy, irisR);
  iris.addColorStop(0, mix(input.iris, '#ffffff', 0.35));
  iris.addColorStop(0.55, input.iris);
  iris.addColorStop(0.92, mix(input.iris, '#0c0a10', glowing ? 0.06 : 0.55));
  iris.addColorStop(1, glowing ? mix(input.iris, '#0c0a10', 0.25) : '#1a1418');
  ctx.fillStyle = iris;
  ctx.beginPath();
  ctx.arc(ex, iy, irisR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = glowing ? mix(input.iris, '#0c0a10', 0.14) : '#0b0809';
  ctx.beginPath();
  ctx.arc(ex, iy, irisR * (kind === 'wide' ? 0.32 : 0.4), 0, Math.PI * 2);
  ctx.fill();
  // Shadow of the upper lid on the eyeball.
  const lidShadow = ctx.createLinearGradient(0, ey - up * 1.1, 0, ey + 0.1 * cm);
  lidShadow.addColorStop(0, `rgba(50,25,18,${glowing ? 0.1 : 0.6})`);
  lidShadow.addColorStop(1, 'rgba(50,25,18,0)');
  ctx.fillStyle = lidShadow;
  ctx.fillRect(ex - 2 * w, ey - 2 * w, 4 * w, 2 * w + 0.1 * cm);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(ex - 0.2 * cm, iy - 0.22 * cm, 0.13 * cm, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Lash line, heavier toward the outer corner, with a small flick.
  ctx.strokeStyle = lidLine;
  ctx.lineWidth = 0.17 * cm;
  ctx.beginPath();
  upper(ctx);
  ctx.lineTo(outer.x + side * 0.22 * cm, outer.y - 0.12 * cm);
  ctx.stroke();
  // Lower lid and crease.
  ctx.strokeStyle = withAlpha(mix(input.skin, '#3a1a12', 0.55), 0.45);
  ctx.lineWidth = 0.07 * cm;
  ctx.beginPath();
  ctx.moveTo(outer.x, outer.y);
  ctx.bezierCurveTo(outer.x - side * w * 0.3, ey + low * 1.05, inner.x + side * w * 0.45, ey + low * 1.1, inner.x, inner.y);
  ctx.stroke();
  ctx.strokeStyle = crease;
  ctx.lineWidth = 0.09 * cm;
  ctx.beginPath();
  ctx.moveTo(inner.x + side * 0.25 * cm, inner.y - 0.45 * cm);
  ctx.bezierCurveTo(inner.x + side * w * 0.5, ey - up * 1.3 - 0.5 * cm, outer.x - side * w * 0.3, outer.y - up - 0.45 * cm, outer.x + side * 0.05 * cm, outer.y - 0.3 * cm);
  ctx.stroke();
}

// Brows: a faint base plus many short hairs, thick at the inner end.

function drawBrow(
  ctx: CanvasRenderingContext2D,
  pose: BrowPose,
  ex: number,
  restY: number,
  side: -1 | 1,
  input: RealisticFaceInput,
  cm: number,
  f: number,
): void {
  const style = input.browStyle;
  const angle = (pose.angle + style.angle) * 0.6;
  const y = restY - pose.lift * f * 0.8;
  const inner = { x: ex - side * 1.25 * cm, y: y + angle * 1.2 * cm };
  const outer = { x: ex + side * 1.6 * cm, y: y - angle * 0.6 * cm + 0.15 * cm };
  const arch = (pose.arch + style.arch) * f * 0.8 + 0.25 * cm;
  const mid = { x: (inner.x + outer.x) / 2, y: (inner.y + outer.y) / 2 - arch * 1.6 };
  const thick = style.width * 0.075 * cm;
  const color = input.hair;

  ctx.fillStyle = withAlpha(color, 0.55);
  ctx.beginPath();
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const p = quad(inner, mid, outer, t);
    const h = thick * (1 - 0.7 * t) * 0.6;
    if (i === 0) ctx.moveTo(p.x, p.y - h);
    else ctx.lineTo(p.x, p.y - h);
  }
  for (let i = 16; i >= 0; i--) {
    const t = i / 16;
    const p = quad(inner, mid, outer, t);
    ctx.lineTo(p.x, p.y + thick * (1 - 0.7 * t) * 0.5);
  }
  ctx.closePath();
  ctx.fill();

  const rand = mulberry32(side > 0 ? 7 : 13);
  ctx.strokeStyle = withAlpha(color, 0.5);
  ctx.lineWidth = 0.045 * cm;
  for (let i = 0; i < 60; i++) {
    const t = rand();
    const p = quad(inner, mid, outer, t);
    const h = thick * (1 - 0.7 * t);
    const across = (rand() - 0.5) * h * 0.8;
    // Inner hairs grow upward, the rest sweep toward the temple.
    const dir = { x: side * (0.5 + t * 1.2), y: -(1 - t) * 0.7 - 0.1 };
    const len = (0.2 + rand() * 0.14) * cm;
    const n = Math.hypot(dir.x, dir.y);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y + across);
    ctx.lineTo(p.x + (dir.x / n) * len, p.y + across + (dir.y / n) * len);
    ctx.stroke();
  }
}

// Lips.

interface LipShape {
  /** Corner lift in cm, [screen-left, screen-right]. */
  corners: [number, number];
  /** Opening height in cm. */
  open: number;
  width: number;
  teethUp?: boolean;
  teethDown?: boolean;
  tongue?: boolean;
  round?: boolean;
  cheekLines?: boolean;
}

const LIPS: Record<MouthKind, LipShape> = {
  line: { corners: [0, 0], open: 0, width: 1 },
  smile: { corners: [0.32, 0.32], open: 0, width: 1.06, cheekLines: true },
  frown: { corners: [-0.3, -0.3], open: 0, width: 0.95 },
  smirk: { corners: [-0.05, 0.38], open: 0, width: 1 },
  o: { corners: [0, 0], open: 0.95, width: 0.42, round: true },
  open: { corners: [0, 0], open: 0.5, width: 1, teethUp: true },
  laugh: { corners: [0.45, 0.45], open: 1.15, width: 1.12, teethUp: true, tongue: true, cheekLines: true },
  grin: { corners: [0.4, 0.4], open: 0.4, width: 1.1, teethUp: true, teethDown: true, cheekLines: true },
  grit: { corners: [-0.05, -0.05], open: 0.34, width: 1.02, teethUp: true, teethDown: true },
  shout: { corners: [-0.1, -0.1], open: 1.35, width: 0.85, teethUp: true, tongue: true },
};

function drawLips(ctx: CanvasRenderingContext2D, input: RealisticFaceInput, mx: number, my: number, cm: number): void {
  const shape = LIPS[input.mouth];
  const W = 1.5 * cm * shape.width * input.mouthWidth;
  const L = { x: mx - W, y: my - shape.corners[0] * cm };
  const R = { x: mx + W, y: my - shape.corners[1] * cm };
  const upMid = my - shape.open * 0.32 * cm;
  const lowMid = my + shape.open * 0.68 * cm;
  const yAt = (x: number, mid: number): number => {
    const s = (x - mx) / W;
    if (shape.round) return my + (mid - my) * Math.sqrt(Math.max(0, 1 - s * s));
    const t = (s + 1) / 2;
    const cy = 2 * mid - (L.y + R.y) / 2;
    return (1 - t) ** 2 * L.y + 2 * t * (1 - t) * cy + t * t * R.y;
  };
  const stretch = 1 - Math.min(0.3, shape.open * 0.15);
  const tu = 0.36 * cm * stretch;
  const tl = 0.5 * cm * stretch;
  const N = 28;
  const ring = shape.round ? 0.28 * cm : 0;
  const xs = Array.from({ length: N + 1 }, (_, i) => mx - W + (2 * W * i) / N);
  const profile = (x: number, power: number) => {
    const s = (x - mx) / W;
    return shape.round ? 0.75 + 0.25 * (1 - s * s) : Math.pow(Math.max(0, 1 - s * s), power);
  };
  const innerUp = xs.map((x) => ({ x, y: yAt(x, upMid) }));
  const innerLow = xs.map((x) => ({ x, y: yAt(x, lowMid) }));
  const outerUp = xs.map((x) => {
    const s = (x - mx) / W;
    const bow = 1 - 0.3 * Math.exp(-((s / 0.13) ** 2));
    return { x: x + Math.sign(s) * ring * Math.abs(s), y: yAt(x, upMid) - tu * profile(x, 0.55) * bow };
  });
  const outerLow = xs.map((x) => {
    const s = (x - mx) / W;
    return { x: x + Math.sign(s) * ring * Math.abs(s), y: yAt(x, lowMid) + tl * profile(x, 0.75) };
  });
  if (shape.round) {
    outerUp[0] = outerLow[0] = { x: L.x - ring, y: my };
    outerUp[N] = outerLow[N] = { x: R.x + ring, y: my };
  }

  const own = mix(mix(input.skin, '#b8424f', 0.42), '#000000', 0.06);
  const lip = input.lips?.(own) ?? own;
  const lipDark = mix(lip, '#3a1218', 0.28);
  const lipLine = mix(input.skin, '#2a0c0e', 0.78);

  // Shadow under the lower lip, philtrum, smile folds.
  glow(ctx, mx, outerLow[N / 2]!.y + 0.4 * cm, W * 0.65, 0.32 * cm, mix(input.skin, '#4a2418', 0.5), 0.4);
  for (const side of [-1, 1]) glow(ctx, mx + side * 0.22 * cm, upMid - tu - 0.55 * cm, 0.12 * cm, 0.45 * cm, mix(input.skin, '#4a2418', 0.45), 0.25);
  if (shape.cheekLines) {
    ctx.strokeStyle = withAlpha(mix(input.skin, '#3a1a12', 0.6), 0.25);
    ctx.lineWidth = 0.07 * cm;
    for (const [p, side] of [[L, -1], [R, 1]] as const) {
      ctx.beginPath();
      ctx.moveTo(p.x + side * 0.3 * cm, p.y - 0.75 * cm);
      ctx.quadraticCurveTo(p.x + side * 0.5 * cm, p.y - 0.1 * cm, p.x + side * 0.2 * cm, p.y + 0.3 * cm);
      ctx.stroke();
    }
  }

  const poly = (a: Point[], b: Point[]) => {
    ctx.beginPath();
    a.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    for (let i = b.length - 1; i >= 0; i--) ctx.lineTo(b[i]!.x, b[i]!.y);
    ctx.closePath();
  };

  // Upper lip (in shadow) and lower lip (catching light).
  poly(outerUp, innerUp);
  ctx.fillStyle = lipDark;
  ctx.fill();
  poly(innerLow, outerLow);
  const lowGrad = ctx.createLinearGradient(0, lowMid, 0, lowMid + tl);
  lowGrad.addColorStop(0, lipDark);
  lowGrad.addColorStop(0.45, lip);
  lowGrad.addColorStop(1, mix(lip, input.skin, 0.35));
  ctx.fillStyle = lowGrad;
  ctx.fill();
  ctx.save();
  ctx.clip();
  glow(ctx, mx - 0.15 * cm, lowMid + tl * 0.45, W * 0.35, tl * 0.25, '#ffffff', 0.28);
  ctx.restore();

  if (shape.open > 0) {
    poly(innerUp, innerLow);
    ctx.fillStyle = '#3a1316';
    ctx.fill();
    ctx.save();
    ctx.clip();
    const top = Math.min(...innerUp.map((p) => p.y));
    const bottom = Math.max(...innerLow.map((p) => p.y));
    if (shape.tongue) {
      const tg = ctx.createRadialGradient(mx, bottom, 0, mx, bottom, W * 0.8);
      tg.addColorStop(0, '#c0606a');
      tg.addColorStop(1, '#7a2a32');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.ellipse(mx, bottom + 0.05 * cm, W * 0.62, (bottom - top) * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const tooth = (y0: number, y1: number, fromTop: boolean) => {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(fromTop ? 0 : 1, '#efe9de');
      g.addColorStop(fromTop ? 1 : 0, '#c9bfb2');
      ctx.fillStyle = g;
      ctx.fillRect(mx - W * 1.2, y0, W * 2.4, y1 - y0);
      ctx.strokeStyle = 'rgba(90,70,60,0.22)';
      ctx.lineWidth = 0.04 * cm;
      for (let x = -3; x <= 3; x++) {
        const tx = mx + x * 0.34 * cm;
        ctx.beginPath();
        ctx.moveTo(tx, y0);
        ctx.lineTo(tx, y1);
        ctx.stroke();
      }
    };
    if (shape.teethUp) tooth(top - 0.1 * cm, Math.min(upMid + 0.38 * cm, (top + bottom) / 2 + (shape.teethDown ? 0.02 * cm : 0)), true);
    if (shape.teethDown) tooth(Math.max(lowMid - 0.3 * cm, (top + bottom) / 2), bottom + 0.1 * cm, false);
    // Darker toward the corners and the back of the mouth.
    const side = ctx.createLinearGradient(mx - W, 0, mx + W, 0);
    side.addColorStop(0, 'rgba(30,8,10,0.85)');
    side.addColorStop(0.28, 'rgba(30,8,10,0)');
    side.addColorStop(0.72, 'rgba(30,8,10,0)');
    side.addColorStop(1, 'rgba(30,8,10,0.85)');
    ctx.fillStyle = side;
    ctx.fillRect(mx - W * 1.2, top - cm, W * 2.4, bottom - top + 2 * cm);
    ctx.restore();
  }

  // Line between the lips, and the corners.
  ctx.strokeStyle = withAlpha(lipLine, shape.open > 0 ? 0.5 : 0.85);
  ctx.lineWidth = 0.09 * cm;
  ctx.beginPath();
  innerUp.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.stroke();
  if (!shape.round) {
    ctx.fillStyle = withAlpha(lipLine, 0.45);
    for (const p of [L, R]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 0.09 * cm, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// Helpers.

/** A soft elliptical spot of `color` fading out from `alpha` at its center. */
export function glow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string, alpha: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, withAlpha(color, alpha));
  g.addColorStop(1, withAlpha(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
  ctx.restore();
}

export function quad(a: Point, b: Point, c: Point, t: number): Point {
  const s = 1 - t;
  return { x: s * s * a.x + 2 * s * t * b.x + t * t * c.x, y: s * s * a.y + 2 * s * t * b.y + t * t * c.y };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}
