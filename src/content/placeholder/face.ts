/**
 * Placeholder face decals, drawn with the 2D canvas API so the same code
 * feeds the 3D face texture, the paint editor and option thumbnails.
 *
 * Style: thick dark outlines, solid pill eyes with a glint, separate angled
 * brows, cartoon mouths with a dark red inside, pink tongue and white teeth.
 *
 * The face parts the character picks (eye, brow and mouth styles) set the
 * shapes; the expression picks which decal each feature uses. Every
 * expression has its own eyes, brows and mouth.
 *
 * Face space: a square canvas over the front of the head. Its center is the
 * head center and its edges are the head's silhouette (see `FACE_LAYOUT`).
 */
import { carryEyes, type EyeCarry } from './eyes';
import type { CharacterData, ExpressionDef, PartId } from '../../core';
import { drawFaceSkin, lipColor } from '../skin/face';
import { drawAnimeFace } from './face-anime';
import { drawRealisticFace } from './face-realistic';

/**
 * `cartoon`: thick outlines, pill eyes. `anime`: large glossy eyes, bold lashes, small nose and mouth, soft shading.
 * `realistic`: shaded eyes, hair-stroke brows, nose, lips.
 */
export type FaceStyle = 'cartoon' | 'anime' | 'realistic';

export const PLACEHOLDER_EXPRESSIONS: ExpressionDef[] = [
  { id: 'neutral', label: 'Neutral' },
  { id: 'happy', label: 'Happy' },
  { id: 'laugh', label: 'Laugh' },
  { id: 'angry', label: 'Angry' },
  { id: 'sad', label: 'Sad' },
  { id: 'surprised', label: 'Surprised' },
  { id: 'smug', label: 'Smug' },
  { id: 'wink', label: 'Wink' },
  { id: 'shout', label: 'Shout' },
  { id: 'sleepy', label: 'Sleepy' },
];

/** Where the features sit in face space. Each head shape (3D pack) can bring its own. */
export interface FaceLayout {
  /** Face square size in units (positions below are in these units). */
  units: number;
  /** Eye distance from the center line. */
  eyeX: number;
  eyeY: number;
  browY: number;
  mouthY: number;
  /** Size of eyes, brows and mouths relative to the default layout (default 1). */
  featureScale?: number;
  /** Head silhouette for `background` (default: a circle filling the square). */
  head?: { cx: number; cy: number; rx: number; ry: number };
  /** Decal style for this head (default 'cartoon'). */
  style?: FaceStyle;
}

/** Default feature positions in a 256-unit face canvas. */
export const FACE_LAYOUT: FaceLayout = {
  units: 256,
  eyeX: 43,
  eyeY: 130,
  browY: 98,
  mouthY: 172,
};

const INK = '#1a1416';
const MOUTH_INSIDE = '#6e2236';
const MOUTH_SHADE = '#561a2b';
const TONGUE = '#c45a76';
const TEETH = '#f4fbff';

export type EyeKind = 'open' | 'wide' | 'half' | 'closedUp' | 'closedDown' | 'wink';
export type MouthKind = 'line' | 'smile' | 'frown' | 'smirk' | 'o' | 'open' | 'laugh' | 'grin' | 'grit' | 'shout';

export interface BrowPose {
  /** Positive lowers the inner end (angry), negative raises it (worried). */
  angle: number;
  /** Units up from the rest line. */
  lift: number;
  /** Arch height. */
  arch: number;
}

interface ExpressionDecals {
  /** [screen-left, screen-right] */
  eyes: [EyeKind, EyeKind];
  brows: [BrowPose, BrowPose];
  /** `null` uses the mouth part's own resting shape. */
  mouth: MouthKind | null;
}

const brow = (angle = 0, lift = 0, arch = 0): BrowPose => ({ angle, lift, arch });
const both = <T>(value: T): [T, T] => [value, value];

const EXPRESSIONS: Record<string, ExpressionDecals> = {
  neutral: { eyes: both('open'), brows: both(brow()), mouth: null },
  happy: { eyes: both('open'), brows: both(brow(-0.05, 4, 4)), mouth: 'smile' },
  laugh: { eyes: both('closedUp'), brows: both(brow(-0.1, 7, 5)), mouth: 'laugh' },
  angry: { eyes: both('half'), brows: both(brow(0.5, -4, -2)), mouth: 'grit' },
  sad: { eyes: both('open'), brows: both(brow(-0.45, 3, 0)), mouth: 'frown' },
  surprised: { eyes: both('wide'), brows: both(brow(0, 12, 6)), mouth: 'o' },
  smug: { eyes: both('half'), brows: [brow(0.1, 0, 0), brow(-0.15, 9, 5)], mouth: 'smirk' },
  wink: { eyes: ['open', 'wink'], brows: [brow(0, 5, 4), brow(0.15, -2, 0)], mouth: 'grin' },
  shout: { eyes: both('open'), brows: both(brow(0.45, -2, 0)), mouth: 'shout' },
  sleepy: { eyes: both('closedDown'), brows: both(brow(-0.1, -2, 2)), mouth: 'line' },
};

// Shapes from the character's face parts.
export interface EyeStyle {
  rx: number;
  ry: number;
  tilt: number;
  lidded?: boolean;
}
const EYE_STYLES: Record<PartId, EyeStyle> = {
  'eyes.round': { rx: 8, ry: 13, tilt: 0 },
  'eyes.sharp': { rx: 7, ry: 12, tilt: 0.28 },
  'eyes.sleepy': { rx: 8.5, ry: 11, tilt: 0, lidded: true },
  'eyes.wide': { rx: 9.5, ry: 15, tilt: 0.05 },
  'eyes.narrow': { rx: 7, ry: 8, tilt: 0.12 },
};

export interface BrowStyle {
  angle: number;
  width: number;
  arch: number;
}
const BROW_STYLES: Record<PartId, BrowStyle> = {
  'brows.soft': { angle: -0.05, width: 5, arch: 4 },
  'brows.straight': { angle: 0, width: 6, arch: 0 },
  'brows.stern': { angle: 0.25, width: 7, arch: -1 },
  'brows.worried': { angle: -0.25, width: 5, arch: 2 },
};

interface MouthStyle {
  rest: MouthKind;
  width: number;
}
const MOUTH_STYLES: Record<PartId, MouthStyle> = {
  'mouth.smile': { rest: 'smile', width: 1 },
  'mouth.neutral': { rest: 'line', width: 0.95 },
  'mouth.open': { rest: 'open', width: 1.05 },
  'mouth.smirk': { rest: 'smirk', width: 0.9 },
};

export type FaceFeature = 'eyes' | 'brows' | 'mouth' | 'beard';

export interface DrawFaceOptions {
  /** Expression to show (default: the character's own). */
  expression?: string;
  /** Painted layer, already decoded. Drawn last. */
  paint?: CanvasImageSource | null;
  /** Fill the head silhouette with skin first (for editors and thumbnails). Default false. */
  background?: boolean;
  /** Which features to draw (default all). */
  features?: FaceFeature[];
  /** Feature positions (default `FACE_LAYOUT`). */
  layout?: FaceLayout;
  /** Overrides `layout.style`. */
  style?: FaceStyle;
  /** Talking: a viseme (`closed`, `a`, `e`, `o`) or a mouth shape that replaces the expression's mouth. `rest` or none keeps it. */
  mouth?: string | null;
  /** Blink amount, 0 (open) to 1 (shut). */
  blink?: number;
  /** The caller draws the fine eye sliders itself, so leave them out of the eye style. */
  ownEyes?: boolean;
  /** Freckles, scars and the like on the face, and makeup (default true). */
  skin?: boolean;
}

/** Mouth shape for each viseme the face animator sends. */
const VISEME_MOUTH: Record<string, MouthKind> = { closed: 'line', a: 'open', e: 'grin', o: 'o' };
const MOUTH_KINDS = new Set<string>(['line', 'smile', 'frown', 'smirk', 'o', 'open', 'laugh', 'grin', 'grit', 'shout']);

/** The expression's decals with talking and blinking applied. */
function animated(expression: ExpressionDecals, options: DrawFaceOptions): ExpressionDecals {
  const blink = options.blink ?? 0;
  const mouth = options.mouth && options.mouth !== 'rest' ? (VISEME_MOUTH[options.mouth] ?? (MOUTH_KINDS.has(options.mouth) ? (options.mouth as MouthKind) : null)) : null;
  const eyes = expression.eyes.map((eye) =>
    eye === 'closedUp' || eye === 'closedDown' || eye === 'wink' ? eye : blink >= 0.6 ? 'closedDown' : blink >= 0.25 ? 'half' : eye,
  ) as [EyeKind, EyeKind];
  return { ...expression, eyes, mouth: mouth ?? expression.mouth };
}

export interface ResolvedFace {
  /** Feature positions with the face sliders applied. */
  layout: FaceLayout;
  /** [screen-left, screen-right] */
  eyes: [EyeKind, EyeKind];
  brows: [BrowPose, BrowPose];
  mouth: MouthKind;
  eyeStyle: EyeStyle;
  /** What the fine sliders do to the eyes, for styles that draw them at a size of their own. */
  eyeFit: EyeCarry;
  browStyle: BrowStyle;
  mouthWidth: number;
}

/** What a character's face looks like right now: its parts and sliders, the expression, talking and blinking. */
export function resolveFace(character: CharacterData, options: DrawFaceOptions = {}): ResolvedFace {
  const shape = character.shape ?? {};
  const expression = animated(EXPRESSIONS[options.expression ?? character.face?.expression ?? 'neutral'] ?? EXPRESSIONS.neutral!, options);
  const eye = EYE_STYLES[character.parts.eyes ?? ''] ?? EYE_STYLES['eyes.round']!;
  const eyeScale = 1 + 0.25 * (shape.eyeSize ?? 0);
  const fit = carryEyes(options.ownEyes ? undefined : shape);
  const mouth = MOUTH_STYLES[character.parts.mouth ?? ''] ?? MOUTH_STYLES['mouth.smile']!;
  return {
    layout: shapedLayout(options.layout ?? FACE_LAYOUT, character.shape),
    eyes: expression.eyes,
    brows: expression.brows,
    mouth: expression.mouth ?? mouth.rest,
    eyeStyle: { ...eye, rx: eye.rx * eyeScale * fit.wide, ry: eye.ry * eyeScale * fit.high, tilt: eye.tilt + 0.3 * fit.tilt },
    eyeFit: fit,
    browStyle: BROW_STYLES[character.parts.brows ?? ''] ?? BROW_STYLES['brows.soft']!,
    mouthWidth: mouth.width * (1 + 0.28 * (shape.mouthWidth ?? 0)),
  };
}

/** Draws the face decals for `character` over the whole of `ctx`'s canvas. */
export function drawFace(ctx: CanvasRenderingContext2D, character: CharacterData, options: DrawFaceOptions = {}): void {
  const size = Math.min(ctx.canvas.width, ctx.canvas.height);
  const resolved = resolveFace(character, options);
  const layout = resolved.layout;
  const u = size / layout.units;
  /** Size unit for features; `u` places them. */
  const f = u * (layout.featureScale ?? 1);
  const c = size / 2;
  const tints = character.tints;
  const expression = resolved;
  const features = new Set<FaceFeature>(options.features ?? ['beard', 'eyes', 'brows', 'mouth']);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const style = options.style ?? layout.style ?? 'cartoon';
  if (options.background) {
    ctx.fillStyle = tints.skin ?? '#f2d0b5';
    ctx.strokeStyle = style !== 'cartoon' ? mix(tints.skin ?? '#f2d0b5', INK, 0.4) : INK;
    ctx.lineWidth = (style !== 'cartoon' ? 1.5 : 4) * u;
    ctx.beginPath();
    const head = layout.head;
    if (head) ctx.ellipse(head.cx * u, head.cy * u, head.rx * u, head.ry * u, 0, 0, Math.PI * 2);
    else ctx.arc(c, c, c - 3 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  const { eyeStyle, browStyle, mouthWidth, mouth } = resolved;
  if (options.skin !== false) {
    const k = 256 / layout.units;
    const s = k * (layout.featureScale ?? 1);
    const realistic = style === 'realistic';
    drawFaceSkin(ctx, character, {
      cm: [0.125, 0.125],
      eye: { x: layout.eyeX * k, y: layout.eyeY * k, w: (realistic ? 25 : eyeStyle.rx * 1.25) * s, h: (realistic ? 10 : eyeStyle.ry) * s },
      mouth: { y: layout.mouthY * k, w: 30 * s * mouthWidth },
      lips: !realistic,
    }, size);
  }
  const eyeColor = mix(tints.eyes ?? '#5a7fb0', INK, 0.55);
  const browColor = mix(tints.hair ?? '#3b2a2a', INK, 0.5);

  if (features.has('beard') && character.parts.beard) drawBeard(ctx, character.parts.beard, layout, u, mix(tints.hair ?? '#3b2a2a', INK, 0.2));

  if (style !== 'cartoon') {
    (style === 'anime' ? drawAnimeFace : drawRealisticFace)(ctx, {
      c,
      u,
      f,
      eyeX: layout.eyeX,
      eyeY: layout.eyeY,
      browY: layout.browY,
      mouthY: layout.mouthY,
      eyes: expression.eyes,
      brows: expression.brows,
      mouth,
      eyeStyle,
      eyeFit: resolved.eyeFit,
      browStyle,
      mouthWidth,
      skin: tints.skin ?? '#f2d0b5',
      iris: tints.eyes ?? '#5a7fb0',
      hair: mix(tints.hair ?? '#3b2a2a', INK, 0.25),
      lips: options.skin === false ? undefined : (own) => lipColor(own, character),
      features,
    });
    if (options.paint) ctx.drawImage(options.paint, 0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
    return;
  }

  ([-1, 1] as const).forEach((side, i) => {
    const ex = c + side * layout.eyeX * u;
    const ey = layout.eyeY * u;
    if (features.has('eyes')) drawEye(ctx, expression.eyes[i]!, ex, ey, side, eyeStyle, eyeColor, f);
    if (features.has('brows')) drawBrow(ctx, expression.brows[i]!, ex, layout.browY * u, side, browStyle, browColor, f);
  });
  if (features.has('mouth')) {
    drawMouth(ctx, mouth, c, layout.mouthY * u, 30 * f * mouthWidth, f);
  }
  if (options.paint) ctx.drawImage(options.paint, 0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}

/** Moves the features by the shared face sliders. */
function shapedLayout(layout: FaceLayout, shape: CharacterData['shape']): FaceLayout {
  if (!shape) return layout;
  const f = layout.featureScale ?? 1;
  return {
    ...layout,
    eyeX: layout.eyeX * (1 + 0.16 * (shape.eyeSpacing ?? 0)),
    eyeY: layout.eyeY - 7 * f * carryEyes(shape).lift,
    browY: layout.browY - 9 * f * (shape.browHeight ?? 0),
    mouthY: layout.mouthY - 10 * f * (shape.mouthHeight ?? 0),
  };
}

/** Chin beard with a mustache, open around the lips. */
function drawBeard(ctx: CanvasRenderingContext2D, part: PartId, layout: FaceLayout, u: number, color: string): void {
  const eyeToMouth = layout.mouthY - layout.eyeY;
  const c = (layout.units / 2) * u;
  const s = eyeToMouth * u;
  const my = layout.mouthY * u;
  // Only the front of the head takes decals, so it stays a chin beard.
  const side = s * 0.5;
  const drop = s * (part === 'beard.full' ? 0.56 : 0.5);
  const top = my - s * 0.12;
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha *= part === 'beard.stubble' ? 0.28 : 0.94;
  ctx.beginPath();
  ctx.moveTo(c - side, top);
  ctx.bezierCurveTo(c - side, my + drop * 0.6, c - side * 0.6, my + drop, c, my + drop);
  ctx.bezierCurveTo(c + side * 0.6, my + drop, c + side, my + drop * 0.6, c + side, top);
  ctx.quadraticCurveTo(c + side * 0.5, my - s * 0.28, c, my - s * 0.2);
  ctx.quadraticCurveTo(c - side * 0.5, my - s * 0.28, c - side, top);
  ctx.closePath();
  ctx.ellipse(c, my + s * 0.04, s * 0.32, s * 0.14, 0, 0, Math.PI * 2);
  ctx.fill('evenodd');
  ctx.restore();
}

function drawEye(
  ctx: CanvasRenderingContext2D,
  kind: EyeKind,
  ex: number,
  ey: number,
  side: -1 | 1,
  style: EyeStyle,
  color: string,
  u: number,
): void {
  const rx = style.rx * u;
  const ry = style.ry * u;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5 * u;
  if (kind === 'closedUp' || kind === 'closedDown') {
    const dir = kind === 'closedUp' ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(ex - rx * 1.7, ey + dir * -3 * u);
    ctx.quadraticCurveTo(ex, ey + dir * ry * 1.1, ex + rx * 1.7, ey + dir * -3 * u);
    ctx.stroke();
    return;
  }
  if (kind === 'wink') {
    // A chevron pointing at the nose, like a squeezed-shut eye.
    const tip = ex - side * rx * 1.3;
    const back = ex + side * rx * 1.5;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(back, ey - ry * 0.9);
    ctx.lineTo(tip, ey);
    ctx.lineTo(back, ey + ry * 0.6);
    ctx.stroke();
    ctx.lineJoin = 'round';
    return;
  }
  const scale = kind === 'wide' ? 1.2 : 1;
  const ex2 = rx * scale;
  const ey2 = ry * (kind === 'wide' ? 1.18 : 1);
  ctx.save();
  ctx.translate(ex, ey);
  ctx.rotate(side * style.tilt);
  const lidded = kind === 'half' || (kind === 'open' && style.lidded);
  if (lidded) {
    // Upper lid cuts the top of the pill.
    ctx.beginPath();
    ctx.rect(-ex2 * 3, -ey2 * 0.25, ex2 * 6, ey2 * 3);
    ctx.clip();
  }
  ctx.beginPath();
  ctx.ellipse(0, 0, ex2, ey2, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 3 * u;
  ctx.stroke();
  ctx.beginPath();
  ctx.fillStyle = '#ffffff';
  ctx.arc(-ex2 * 0.3, lidded ? ey2 * 0.05 : -ey2 * 0.45, Math.max(1.5 * u, ex2 * 0.32), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (lidded) {
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(side * style.tilt);
    ctx.lineWidth = 5 * u;
    ctx.beginPath();
    ctx.moveTo(-ex2 * 1.5, -ey2 * 0.25);
    ctx.lineTo(ex2 * 1.5, -ey2 * 0.25);
    ctx.stroke();
    ctx.restore();
  }
}

function drawBrow(
  ctx: CanvasRenderingContext2D,
  pose: BrowPose,
  ex: number,
  restY: number,
  side: -1 | 1,
  style: BrowStyle,
  color: string,
  u: number,
): void {
  const angle = pose.angle + style.angle;
  const y = restY - pose.lift * u;
  const inner = { x: ex - side * 17 * u, y: y + angle * 22 * u };
  const outer = { x: ex + side * 19 * u, y: y - angle * 14 * u };
  const arch = (pose.arch + style.arch) * u;
  const mid = { x: (inner.x + outer.x) / 2, y: (inner.y + outer.y) / 2 - arch * 1.6 };
  // Tapered stroke: a thick inner end narrowing toward the temple.
  const w = style.width * u;
  ctx.fillStyle = color;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5 * u;
  ctx.beginPath();
  ctx.moveTo(inner.x, inner.y - w * 0.6);
  ctx.quadraticCurveTo(mid.x, mid.y - w * 0.5, outer.x, outer.y - w * 0.15);
  ctx.quadraticCurveTo(mid.x, mid.y + w * 0.45, inner.x, inner.y + w * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawMouth(ctx: CanvasRenderingContext2D, kind: MouthKind, mx: number, my: number, w: number, u: number): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5 * u;
  const stroke = (draw: () => void) => {
    ctx.beginPath();
    draw();
    ctx.stroke();
  };
  /**
   * Fills an open-mouth shape with the inside, then teeth and tongue clipped
   * to it, then outlines it. Upper teeth reach down to `my + upper`, lower
   * teeth start at `my + lower` (units, `null` for none).
   */
  const open = (shape: () => void, upper: number | null = null, lower: number | null = null, tongue = true) => {
    ctx.save();
    ctx.beginPath();
    shape();
    ctx.fillStyle = MOUTH_INSIDE;
    ctx.fill();
    ctx.clip();
    const bounds = 60 * u;
    ctx.fillStyle = MOUTH_SHADE;
    ctx.fillRect(mx - bounds, my - bounds, bounds * 0.9, bounds * 2);
    if (tongue) {
      ctx.fillStyle = TONGUE;
      ctx.beginPath();
      ctx.ellipse(mx - w * 0.25, my + 30 * u, w * 0.55, 16 * u, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = TEETH;
    if (upper !== null) ctx.fillRect(mx - bounds, my - bounds, bounds * 2, bounds + upper * u);
    if (lower !== null) ctx.fillRect(mx - bounds, my + lower * u, bounds * 2, bounds);
    ctx.restore();
    ctx.beginPath();
    shape();
    ctx.lineWidth = 4.5 * u;
    ctx.stroke();
  };

  switch (kind) {
    case 'line':
      stroke(() => {
        ctx.moveTo(mx - w * 0.6, my);
        ctx.quadraticCurveTo(mx, my + 2 * u, mx + w * 0.6, my - 1 * u);
      });
      return;
    case 'smile':
      stroke(() => {
        ctx.moveTo(mx - w, my - 7 * u);
        ctx.quadraticCurveTo(mx, my + 14 * u, mx + w, my - 7 * u);
      });
      return;
    case 'frown':
      stroke(() => {
        ctx.moveTo(mx - w * 0.75, my + 7 * u);
        ctx.quadraticCurveTo(mx, my - 9 * u, mx + w * 0.75, my + 7 * u);
      });
      return;
    case 'smirk':
      stroke(() => {
        ctx.moveTo(mx - w * 0.6, my + 2 * u);
        ctx.quadraticCurveTo(mx + w * 0.2, my + 7 * u, mx + w * 0.95, my - 9 * u);
      });
      return;
    case 'o':
      open(() => ctx.ellipse(mx, my + 2 * u, 9 * u, 12 * u, 0, 0, Math.PI * 2));
      return;
    case 'open':
      open(() => {
        ctx.moveTo(mx - w * 0.7, my - 4 * u);
        ctx.lineTo(mx + w * 0.7, my - 4 * u);
        ctx.quadraticCurveTo(mx, my + 24 * u, mx - w * 0.7, my - 4 * u);
      });
      return;
    case 'laugh':
      open(() => {
        ctx.moveTo(mx - w * 1.05, my - 12 * u);
        ctx.quadraticCurveTo(mx, my - 6 * u, mx + w * 1.05, my - 12 * u);
        ctx.quadraticCurveTo(mx + w * 0.8, my + 34 * u, mx, my + 34 * u);
        ctx.quadraticCurveTo(mx - w * 0.8, my + 34 * u, mx - w * 1.05, my - 12 * u);
      }, -3);
      return;
    case 'shout':
      open(() => {
        ctx.moveTo(mx - w * 0.75, my - 14 * u);
        ctx.quadraticCurveTo(mx, my - 20 * u, mx + w * 0.75, my - 14 * u);
        ctx.quadraticCurveTo(mx + w * 0.9, my + 30 * u, mx, my + 32 * u);
        ctx.quadraticCurveTo(mx - w * 0.9, my + 30 * u, mx - w * 0.75, my - 14 * u);
      }, -8);
      return;
    case 'grin':
      open(
        () => {
          ctx.moveTo(mx - w * 1.05, my - 8 * u);
          ctx.quadraticCurveTo(mx, my + 2 * u, mx + w * 1.05, my - 8 * u);
          ctx.quadraticCurveTo(mx + w * 0.6, my + 26 * u, mx, my + 26 * u);
          ctx.quadraticCurveTo(mx - w * 0.6, my + 26 * u, mx - w * 1.05, my - 8 * u);
        },
        6,
        12,
        false,
      );
      return;
    case 'grit':
      open(
        () => {
          ctx.moveTo(mx - w * 0.85, my - 9 * u);
          ctx.lineTo(mx + w * 0.85, my - 11 * u);
          ctx.lineTo(mx + w * 0.8, my + 9 * u);
          ctx.lineTo(mx - w * 0.85, my + 10 * u);
          ctx.closePath();
        },
        20,
        null,
        false,
      );
      // Gap between the rows of teeth.
      ctx.lineWidth = 2.5 * u;
      stroke(() => {
        ctx.moveTo(mx - w * 0.8, my);
        ctx.lineTo(mx + w * 0.78, my - 1 * u);
      });
      return;
  }
}

/** Blend two #rrggbb colors; t=0 is a, t=1 is b. */
function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

/** Thumbnail crop per face slot, in 256-unit face space. */
const FACE_FOCUS: Record<string, { x: number; y: number; w: number; feature: 'eyes' | 'brows' | 'mouth' }> = {
  eyes: { x: 56, y: 76, w: 144, feature: 'eyes' },
  brows: { x: 56, y: 56, w: 144, feature: 'brows' },
  mouth: { x: 78, y: 122, w: 100, feature: 'mouth' },
};

/** Crops around a layout's own eye, brow and mouth lines. */
function focusFor(layout: FaceLayout, slot: string): (typeof FACE_FOCUS)[string] | undefined {
  const mid = layout.units / 2;
  const w = (layout.eyeX * 2 + 24 * (layout.featureScale ?? 1) * 2) * 1.1;
  if (slot === 'eyes') return { x: mid - w / 2, y: layout.eyeY - w / 2, w, feature: 'eyes' };
  if (slot === 'brows') return { x: mid - w / 2, y: layout.browY - w / 2, w, feature: 'brows' };
  if (slot === 'mouth') return { x: mid - w * 0.4, y: layout.mouthY - w * 0.4, w: w * 0.8, feature: 'mouth' };
  return undefined;
}

export interface FaceThumbnailSource {
  drawThumbnail(target: HTMLCanvasElement, character: CharacterData, slot: string, part: PartId | null): Promise<void>;
}

/**
 * Option thumbnails that show eye, brow and mouth parts as face decals and
 * hand every other slot to `fallback` (the 2D renderer).
 */
export function faceThumbnails(fallback: FaceThumbnailSource | null, layout: FaceLayout = FACE_LAYOUT): FaceThumbnailSource {
  const scratch = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  return {
    async drawThumbnail(target, character, slot, part) {
      const focus = layout === FACE_LAYOUT ? FACE_FOCUS[slot] : focusFor(layout, slot);
      if (!focus || !scratch) return fallback?.drawThumbnail(target, character, slot, part);
      scratch.width = scratch.height = 512;
      const sctx = scratch.getContext('2d');
      const tctx = target.getContext('2d');
      if (!sctx || !tctx) return;
      sctx.clearRect(0, 0, 512, 512);
      const preview = { ...character, parts: { ...character.parts, [slot]: part } };
      drawFace(sctx, preview, { background: true, skin: false, features: [focus.feature], expression: 'neutral', layout });
      const k = 512 / layout.units;
      tctx.clearRect(0, 0, target.width, target.height);
      tctx.drawImage(scratch, focus.x * k, focus.y * k, focus.w * k, focus.w * k, 0, 0, target.width, target.height);
    },
  };
}
