/**
 * Anime face: large layered eyes, thin brows and mouth, a hint of a nose and
 * warm blush. Skin, nose and blush are one texture; eyes, brows and mouths are
 * cells of an atlas. Which cell an expression, viseme or blink uses comes from
 * the shared `resolveFace`. Drawn in centimeters on the head, y up.
 */
import type { CharacterData, MakeupValue } from '../../core';
import type { LiveState } from '../../renderers/three/types';
import { isFemale } from '../placeholder/bodies';
import { resolveFace, type BrowPose, type EyeKind, type MouthKind, type ResolvedFace } from '../placeholder/face';
import { mix, withAlpha } from '../placeholder/face-realistic';
import { drawFaceSkin, faceSkinKey, type FaceFit } from '../skin/face';
import { EYE_X, EYE_Y, FACE_BOTTOM, FACE_CM, MOUTH_Y, NOSE_Y, paintArea } from './head';

type G = CanvasRenderingContext2D;
type P = readonly [number, number];

const LASH = '#17101a';

/** A soft round spot of color. */
function spot(g: G, x: number, y: number, rx: number, ry: number, color: string, alpha: number): void {
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  const fill = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [at, k] of [[0, 1], [0.35, 0.78], [0.7, 0.24], [1, 0]] as const) fill.addColorStop(at, withAlpha(color, alpha * k));
  g.fillStyle = fill;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const cubic = (a: P, b: P, c: P, d: P, t: number): P => {
  const s = 1 - t;
  const f = (i: 0 | 1) => s * s * s * a[i] + 3 * s * s * t * b[i] + 3 * s * t * t * c[i] + t * t * t * d[i];
  return [f(0), f(1)];
};
/** A stroke that swells and thins: `width(t)` is its half width. */
function taper(g: G, at: (t: number) => P, width: (t: number) => number, steps = 28): void {
  const left: P[] = [];
  const right: P[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const [x, y] = at(t);
    const [ax, ay] = at(Math.max(0, t - 0.01));
    const [bx, by] = at(Math.min(1, t + 0.01));
    const l = Math.hypot(bx - ax, by - ay) || 1;
    const w = width(t);
    left.push([x - ((by - ay) / l) * w, y + ((bx - ax) / l) * w]);
    right.push([x + ((by - ay) / l) * w, y - ((bx - ax) / l) * w]);
  }
  g.beginPath();
  for (const [x, y] of [...left, ...right.reverse()]) g.lineTo(x, y);
  g.closePath();
  g.fill();
}

// ---------------------------------------------------------------- the atlas

const EYES = ['open', 'wide', 'half', 'low', 'shut', 'happy'] as const;
const MOUTHS: readonly MouthKind[] = ['line', 'smile', 'frown', 'smirk', 'o', 'open', 'laugh', 'grin', 'grit', 'shout'];
/** One per expression, two where the brows differ (`:left` is the character's left side). */
const BROWS = ['neutral', 'happy', 'laugh', 'angry', 'sad', 'surprised', 'smug', 'smug:left', 'wink', 'wink:left', 'shout', 'sleepy'] as const;

/**
 * The sheet every expression is picked from: eyes (right, then left), mouths
 * and brows, one per cell. Showing another expression, a blink or a viseme
 * only changes which cells the shader reads.
 */
export const FACE_ATLAS = {
  columns: 4,
  rows: 9,
  /** Pixels of a cell, and the centimeters of face it covers, centered on its feature. */
  cell: [512, 256] as const,
  cm: [9, 4.5] as const,
  /** What each cell holds, row by row. Brows are drawn for the left side and mirrored for the right. */
  names: [
    ...EYES.map((e) => `eye.right.${e}`),
    ...EYES.map((e) => `eye.left.${e}`),
    ...MOUTHS.map((m) => `mouth.${m}`),
    ...BROWS.map((b) => `brow.${b}`),
  ] as readonly string[],
};
const cellOf = new Map(FACE_ATLAS.names.map((name, i) => [name, i]));

/** A feature on the face: where its cell's middle goes (cm), which cell, and -1 to mirror it. */
export type FaceCell = [x: number, y: number, cell: number, flip: number];

const lidStep = (kind: EyeKind, blink: number): (typeof EYES)[number] => {
  if (kind === 'closedUp' || kind === 'wink') return 'happy';
  if (kind === 'closedDown' || blink > 0.8) return 'shut';
  if (blink > 0.5) return 'low';
  if (blink > 0.2) return kind === 'half' ? 'low' : 'half';
  return kind;
};

/** Which cells make the face right now: right eye, left eye, mouth, right brow, left brow. */
export function faceCells(character: CharacterData, state: LiveState): FaceCell[] {
  const shape = character.shape ?? {};
  const face = resolveFace(character, { expression: state.expression ?? undefined, mouth: state.mouth });
  const eyeX = EYE_X * (1 + 0.16 * (shape.eyeSpacing ?? 0));
  const browY = EYE_Y + BROW_UP + 0.55 * (shape.browHeight ?? 0);
  const expression = state.expression ?? 'neutral';
  const brow = cellOf.get(`brow.${expression}`) ?? cellOf.get('brow.neutral')!;
  return [
    [-eyeX, EYE_Y + EYE_UP, cellOf.get(`eye.right.${lidStep(face.eyes[0], state.blink)}`)!, 1],
    [eyeX, EYE_Y + EYE_UP, cellOf.get(`eye.left.${lidStep(face.eyes[1], state.blink)}`)!, 1],
    [0, MOUTH_Y + 0.6 * (shape.mouthHeight ?? 0), cellOf.get(`mouth.${face.mouth}`)!, 1],
    [-eyeX, browY, brow, -1],
    [eyeX, browY, cellOf.get(`brow.${expression}:left`) ?? brow, 1],
  ];
}

/** What the atlas's drawings depend on. */
export const atlasKey = ({ parts, tints, shape, skin }: CharacterData): string =>
  JSON.stringify([skin?.makeup?.lipstick, parts.eyes, parts.brows, parts.mouth, parts.body, tints.skin, tints.eyes, tints.hair, shape?.eyeSize, shape?.eyeOpen, shape?.eyeTilt, shape?.mouthWidth]);

/** Draws every cell for one character, on a transparent sheet. */
export function drawFaceAtlas(canvas: HTMLCanvasElement, character: CharacterData): void {
  const { columns, rows, cell: [w, h], cm, names } = FACE_ATLAS;
  canvas.width = columns * w;
  canvas.height = rows * h;
  const g = canvas.getContext('2d')!;
  g.lineCap = g.lineJoin = 'round';
  const skin = character.tints.skin ?? '#f2d0b5';
  const lashes = isFemale(character.parts);
  const browColor = mix(character.tints.hair ?? '#3b2a2a', '#241a22', 0.55);
  const neutral = resolveFace(character, { expression: 'neutral' });
  names.forEach((name, i) => {
    const k = w / cm[0];
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.save();
    g.beginPath();
    g.rect((i % columns) * w + 3, Math.floor(i / columns) * h + 3, w - 6, h - 6);
    g.clip();
    g.setTransform(k, 0, 0, -k, ((i % columns) + 0.5) * w, (Math.floor(i / columns) + 0.5) * h);
    const [feature, a, b] = name.split('.') as [string, string, string];
    if (feature === 'eye') {
      const side = a === 'left' ? 1 : -1;
      g.translate(0, -EYE_UP);
      g.scale(side, 1); // drawn as the left one: +x runs toward the ear
      const [kind, open] = ({ low: ['open', 0.34], shut: ['closedDown', 1], happy: ['closedUp', 1] } as Record<string, [EyeKind, number]>)[b] ?? [b as EyeKind, 1];
      drawEye(g, neutral, kind, side, open, character, skin, lashes);
    } else if (feature === 'mouth') {
      drawMouth(g, a as MouthKind, 0, neutral.mouthWidth, skin, character.skin?.makeup?.lipstick);
    } else {
      const [expression, side] = a.split(':');
      drawBrow(g, neutral, resolveFace(character, { expression }).brows[side ? 1 : 0], browColor);
    }
    g.restore();
  });
}

// ---------------------------------------------------------------- what stays put

export const baseKey = (character: CharacterData): string => {
  const { parts, tints, shape } = character;
  return JSON.stringify([faceSkinKey(character), tints.skin, parts.beard, parts.beard && tints.hair, shape?.eyeSpacing, shape?.mouthHeight, shape?.noseLength]);
};

/** Centimeters per unit of the paint square on this head, and its features in units. */
export function animeFit({ shape = {} }: CharacterData): FaceFit {
  const cm = [EYE_X / 21.6, (EYE_Y - MOUTH_Y) / 59] as const;
  return {
    cm,
    eye: { x: 21.6 * (1 + 0.16 * (shape.eyeSpacing ?? 0)), y: 104, w: 2.45 / cm[0], h: 1.55 / cm[1] },
    mouth: { y: 163 - (0.6 * (shape.mouthHeight ?? 0)) / cm[1], w: 1.65 / cm[0] },
  };
}

/** Skin, blush, nose and beard, under the features. */
export function drawFaceBase(g: G, character: CharacterData): void {
  const size = g.canvas.width;
  const shape = character.shape ?? {};
  const skin = character.tints.skin ?? '#f2d0b5';
  const warm = mix(skin, '#e2574a', 0.55);
  const eyeX = EYE_X * (1 + 0.16 * (shape.eyeSpacing ?? 0));
  const noseY = NOSE_Y - 0.5 * (shape.noseLength ?? 0);

  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = skin;
  g.fillRect(0, 0, size, size);
  const k = size / FACE_CM;
  g.setTransform(k, 0, 0, -k, size / 2, size + FACE_BOTTOM * k);
  for (const side of [-1, 1]) {
    spot(g, side * (eyeX + 0.9), EYE_Y - 2.5, 2.7, 1.5, warm, 0.2);
    spot(g, side * (eyeX + 0.6), EYE_Y - 0.9, 3, 1.7, warm, 0.26);
  }
  spot(g, 0, 0.7, 2.6, 1.1, warm, 0.16);
  // Nose: a short shadow beside the tip and a glint on it.
  spot(g, 0, noseY - 0.15, 0.8, 0.6, warm, 0.4);
  g.fillStyle = withAlpha(mix(skin, '#8a2f2a', 0.62), 0.8);
  taper(g, (t) => cubic([-0.2, noseY - 0.42], [0, noseY - 0.52], [0.2, noseY - 0.45], [0.3, noseY - 0.22], t), (t) => 0.05 * Math.sin(Math.PI * t));
  spot(g, -0.08, noseY + 0.28, 0.22, 0.26, '#ffffff', 0.5);
  // Freckles, scars and makeup, under the beard and the features.
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = faceSkinKey(character) ? size : 1;
  if (sheet.width > 1) {
    drawFaceSkin(sheet.getContext('2d')!, character, animeFit(character));
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(sheet, ...paintArea(size));
    g.restore();
  }
  drawBeard(g, character, MOUTH_Y + 0.6 * (shape.mouthHeight ?? 0));
}

/** Middle of the eye cells above the eyes: lashes and folds need the room there. */
const EYE_UP = 0.3;
/** Middle of the brow cells above the eyes, and the brows' resting height in them. */
const BROW_UP = 2.6;

function drawEye(g: G, face: ResolvedFace, kind: EyeKind, side: -1 | 1, awake: number, character: CharacterData, skin: string, lashes: boolean): void {
  const shape = character.shape ?? {};
  const style = face.eyeStyle;
  const scale = 1 + 0.17 * (shape.eyeSize ?? 0);
  g.scale(scale, scale);
  const tilt = style.tilt * 1.5 + 0.4 * (shape.eyeTilt ?? 0);
  const inner: P = [-2.15, -0.42 - tilt * 0.35];
  const outer: P = [2.3, 0.12 + tilt * 0.9];
  const crease = withAlpha(mix(skin, '#7a2f28', 0.62), 0.75);

  if (kind === 'closedUp' || kind === 'wink') {
    g.fillStyle = LASH;
    const arc = (t: number) => cubic([inner[0] + 0.1, -0.85], [-1.2, 0.95], [1.2, 1.05], [outer[0], -0.6], t);
    taper(g, arc, (t) => 0.07 + 0.13 * Math.sin(Math.PI * Math.min(1, t * 1.05) ** 1.2));
    taper(g, (t) => cubic([1.7, 0], [2.1, -0.15], [2.5, -0.2], [2.85, -0.1], t), (t) => 0.12 * (1 - t));
    return;
  }

  // How high the upper lid stands, and how far the lower one hangs.
  const height = (lashes ? 1.35 : 1.02) + (style.ry - 13) * 0.075;
  let open = { open: 1, wide: 1.16, half: 0.62, closedDown: 0 }[kind];
  if (style.lidded) open *= 0.76;
  open *= 1 + 0.2 * (shape.eyeOpen ?? 0);
  open *= awake;
  const low = -1.52;
  const lidY = (at: number, shut: number) => lerp(shut, at, open);
  const [u1, u2]: [P, P] = [[-1.55, lidY(height + 0.42, -1.5)], [1.05, lidY(height + 0.62 + tilt * 0.4, -1.75)]];
  const end: P = [outer[0], lerp(-0.62, outer[1], Math.min(1, open))];
  const begin: P = [inner[0], lerp(-0.85, inner[1], Math.min(1, open))];
  const upper = (t: number) => cubic(begin, u1, u2, end, t);
  const lower = (t: number) => cubic(end, [1.75, low - 0.1], [-0.9, low - 0.25], begin, t);

  if (open > 0.06) {
    g.save();
    g.beginPath();
    g.moveTo(...begin);
    g.bezierCurveTo(...u1, ...u2, ...end);
    g.bezierCurveTo(1.75, low - 0.1, -0.9, low - 0.25, ...begin);
    g.clip();
    const white = g.createLinearGradient(0, 1.6, 0, low);
    white.addColorStop(0, '#c9c3d2');
    white.addColorStop(0.45, '#f6f3f4');
    white.addColorStop(1, '#fdf6f2');
    g.fillStyle = white;
    g.fillRect(-3, -3, 6, 6);
    drawIris(g, character.tints.eyes ?? '#5a7fb0', side, kind === 'wide' ? 0.86 : 1);
    // Shadow the lid casts on the eye.
    g.strokeStyle = 'rgba(38,24,52,0.42)';
    g.lineWidth = 0.75;
    g.beginPath();
    g.moveTo(...begin);
    g.bezierCurveTo(...u1, ...u2, ...end);
    g.stroke();
    g.restore();
  }

  // Lower lid: only its outer half is inked.
  g.fillStyle = withAlpha(mix(skin, '#6a2422', 0.72), 0.85);
  taper(g, (t) => lower(0.02 + t * 0.62), (t) => 0.075 * (1 - t) ** 0.7);
  spot(g, 1.2, low + 0.1, 1.1, 0.35, mix(skin, '#d6483c', 0.6), 0.4);
  // Upper lash line, heavy toward the ear, ending in a wing.
  g.fillStyle = LASH;
  taper(g, (t) => {
    const [x, y] = upper(t);
    return [x, y + 0.1];
  }, (t) => 0.06 + 0.2 * Math.sin(Math.PI * 0.5 * Math.min(1, t * 1.25)) ** 1.5);
  const wing = open < 0.3 ? -0.35 : 0.42;
  taper(g, (t) => cubic([1.55, upper(0.86)[1] + 0.12], [2.05, end[1] + 0.3], [2.4, end[1] + 0.12], [2.95, end[1] + wing], t), (t) => 0.26 * (1 - t) ** 0.8);
  taper(g, (t) => cubic([2.05, end[1] + 0.18], [2.3, end[1] - 0.1], [2.45, end[1] - 0.2], [2.6, end[1] - 0.22], t), (t) => 0.16 * (1 - t));
  if (lashes) {
    for (const [t, dx, dy] of [[0.72, 0.45, 0.5], [0.84, 0.62, 0.48]] as const) {
      const [x, y] = upper(t);
      taper(g, (q) => cubic([x, y + 0.15], [x + dx * 0.4, y + 0.2], [x + dx * 0.8, y + dy * 0.7], [x + dx, y + dy * (open < 0.3 ? -0.6 : 1) + 0.12], q), (q) => 0.11 * (1 - q));
    }
    taper(g, (q) => cubic([1.75, -0.95], [1.95, -1.1], [2.1, -1.2], [2.2, -1.3], q), (q) => 0.07 * (1 - q));
  }
  // Fold of the lid.
  g.fillStyle = crease;
  const fold = 0.42 + 0.35 * (1 - Math.min(1, open));
  taper(g, (t) => {
    const [x, y] = upper(0.14 + t * 0.78);
    return [x, y + fold + 0.12 * Math.sin(Math.PI * t)];
  }, (t) => 0.045 * Math.sin(Math.PI * t) ** 0.6);
}

function drawIris(g: G, color: string, side: -1 | 1, size: number): void {
  const [x, y, rx, ry] = [-0.08, -0.08, 1.24 * size, 1.52 * size];
  const deep = mix(color, '#0b0716', 0.76);
  const oval = (cx: number, cy: number, a: number, b: number, fill: string | CanvasGradient) => {
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(cx, cy, a, b, 0, 0, Math.PI * 2);
    g.fill();
  };
  oval(x, y, rx, ry, deep);
  const body = g.createLinearGradient(0, y + ry, 0, y - ry);
  body.addColorStop(0, mix(color, '#0b0716', 0.72));
  body.addColorStop(0.42, mix(color, '#0b0716', 0.32));
  body.addColorStop(0.72, color);
  body.addColorStop(1, mix(color, '#ffffff', 0.45));
  oval(x, y, rx * 0.9, ry * 0.92, body);
  // Fibers, brighter low in the iris.
  g.save();
  g.beginPath();
  g.ellipse(x, y, rx * 0.88, ry * 0.9, 0, 0, Math.PI * 2);
  g.clip();
  for (let i = 0; i < 26; i++) {
    const a = Math.PI * (1.06 + (0.88 * i) / 25);
    g.strokeStyle = withAlpha(mix(color, '#ffffff', i % 2 ? 0.55 : 0.2), 0.32);
    g.lineWidth = 0.035;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * rx * 0.45, y + Math.sin(a) * ry * 0.45);
    g.lineTo(x + Math.cos(a) * rx * 0.86, y + Math.sin(a) * ry * 0.86);
    g.stroke();
  }
  spot(g, x, y - ry * 0.62, rx * 0.8, ry * 0.42, mix(color, '#ffffff', 0.65), 0.75);
  g.restore();
  oval(x, y + 0.08, rx * 0.44, ry * 0.46, mix(color, '#07040e', 0.9));
  // The light comes from the same side in both eyes.
  oval(x - side * rx * 0.36, y + ry * 0.42, rx * 0.25, ry * 0.2, '#ffffff');
  oval(x + side * rx * 0.42, y - ry * 0.42, rx * 0.11, ry * 0.1, 'rgba(255,255,255,0.85)');
}

function drawBrow(g: G, face: ResolvedFace, pose: BrowPose, color: string): void {
  const style = face.browStyle;
  const angle = pose.angle + style.angle * 0.8;
  const y = pose.lift * 0.075;
  const a: P = [-2, y - 0.1 - angle * 1.35];
  const d: P = [2.75, y - 0.1 + angle * 0.55];
  const arch = 0.32 + (pose.arch + style.arch) * 0.05;
  g.fillStyle = withAlpha(color, 0.95);
  taper(g, (t) => cubic(a, [-0.5, lerp(a[1], d[1], 0.33) + arch], [1.2, lerp(a[1], d[1], 0.66) + arch * 1.2], d, t), (t) => style.width * 0.024 * (0.45 + 0.55 * Math.min(1, t * 5)) * (1 - t ** 2.2) + 0.012);
}

function drawMouth(g: G, kind: MouthKind, y: number, width: number, skin: string, lipstick?: MakeupValue): void {
  const w = 1.65 * width;
  const ink = lipstick ? mix(mix(skin, '#6a1a1e', 0.78), mix(lipstick.color, '#1a0a10', 0.35), lipstick.strength) : mix(skin, '#6a1a1e', 0.78);
  /** Closed lips: a hint of the lower one, or both painted around the line. */
  const lip = (at: number, bend = 0) => {
    if (!lipstick) return spot(g, 0, at, 0.85, 0.2, mix(skin, '#e0503f', 0.7), 0.45);
    g.save();
    g.globalCompositeOperation = 'destination-over';
    g.fillStyle = withAlpha(lipstick.color, 0.25 + 0.7 * lipstick.strength);
    const h = w * 0.62;
    g.beginPath();
    g.moveTo(-h, y + bend);
    g.quadraticCurveTo(-h * 0.45, y + 0.36, 0, y + 0.2);
    g.quadraticCurveTo(h * 0.45, y + 0.36, h, y + bend);
    g.bezierCurveTo(h * 0.6, y - 0.62, -h * 0.6, y - 0.62, -h, y + bend);
    g.fill();
    g.restore();
    spot(g, -0.12, y - 0.26, 0.3, 0.09, '#ffffff', 0.4);
  };
  const line = (a: P, b: P, c: P, d: P) => {
    g.fillStyle = ink;
    taper(g, (t) => cubic(a, b, c, d, t), (t) => 0.035 + 0.035 * Math.abs(2 * t - 1) ** 3 + 0.03 * Math.sin(Math.PI * t));
  };
  /** An open mouth: `top` lip line, `depth` below it. */
  const open = (half: number, corner: number, dip: number, depth: number, teeth: number) => {
    const path = () => {
      g.beginPath();
      g.moveTo(-half, y + corner);
      g.quadraticCurveTo(0, y + dip, half, y + corner);
      g.bezierCurveTo(half * 0.95, y - depth * 0.75, half * 0.45, y - depth, 0, y - depth);
      g.bezierCurveTo(-half * 0.45, y - depth, -half * 0.95, y - depth * 0.75, -half, y + corner);
      g.closePath();
    };
    g.save();
    path();
    g.clip();
    g.fillStyle = '#7d2530';
    g.fillRect(-4, y - 4, 8, 8);
    spot(g, 0, y - depth * 1.05, half * 0.95, depth * 0.75, '#e27a7c', 1);
    if (teeth) {
      g.fillStyle = '#fffaf6';
      g.beginPath();
      g.moveTo(-half, y + corner + 1);
      g.lineTo(-half, y + corner - teeth * 0.4);
      g.quadraticCurveTo(0, y + dip - teeth * 1.6, half, y + corner - teeth * 0.4);
      g.lineTo(half, y + corner + 1);
      g.fill();
    }
    g.restore();
    path();
    if (lipstick) {
      g.strokeStyle = withAlpha(lipstick.color, 0.25 + 0.7 * lipstick.strength);
      g.lineWidth = 0.36;
      g.save();
      g.globalCompositeOperation = 'destination-over';
      g.stroke();
      g.restore();
    }
    g.strokeStyle = ink;
    g.lineWidth = 0.09;
    g.stroke();
  };
  switch (kind) {
    case 'line': line([-w, y], [-w * 0.4, y - 0.1], [w * 0.4, y - 0.1], [w, y]); return lip(y - 0.62);
    case 'smile': line([-w, y + 0.2], [-w * 0.45, y - 0.18], [w * 0.45, y - 0.18], [w, y + 0.2]); return lip(y - 0.66);
    case 'frown': line([-w * 0.85, y - 0.25], [-w * 0.35, y + 0.16], [w * 0.35, y + 0.16], [w * 0.85, y - 0.25]); return lip(y - 0.6);
    case 'smirk': line([-w * 0.8, y - 0.05], [-w * 0.1, y - 0.22], [w * 0.5, y - 0.1], [w * 1.05, y + 0.38]); return lip(y - 0.64);
    case 'o': return open(0.62, 0.05, 0.38, 0.85, 0);
    case 'open': return open(w * 0.72, 0.1, 0.12, 0.75, 0.16);
    case 'laugh': return open(w * 1.12, 0.4, 0.02, 1.5, 0.22);
    case 'grin': return open(w * 1.05, 0.32, -0.02, 0.72, 0.3);
    case 'shout': return open(w * 0.95, 0.25, 0.62, 1.6, 0.24);
    case 'grit':
      open(w * 0.95, 0.12, 0.3, 0.5, 2);
      g.strokeStyle = withAlpha(ink, 0.7);
      g.lineWidth = 0.05;
      g.beginPath();
      g.moveTo(-w * 0.85, y - 0.1);
      g.lineTo(w * 0.85, y - 0.1);
      g.stroke();
  }
}

function drawBeard(g: G, character: CharacterData, mouthY: number): void {
  const part = character.parts.beard;
  if (!part) return;
  const stubble = part === 'beard.stubble';
  g.save();
  g.beginPath();
  g.moveTo(-7.8, 7);
  g.bezierCurveTo(-6.8, 3.6, -4.6, mouthY + 1, -2.6, mouthY + 0.9);
  g.quadraticCurveTo(-1, mouthY + 1.9, 0, mouthY + 1.35);
  g.quadraticCurveTo(1, mouthY + 1.9, 2.6, mouthY + 0.9);
  g.bezierCurveTo(4.6, mouthY + 1, 6.8, 3.6, 7.8, 7);
  g.lineTo(8, 0);
  g.lineTo(-8, 0);
  g.closePath();
  g.ellipse(0, mouthY - 0.1, 2.1, 0.75, 0, 0, Math.PI * 2);
  g.fillStyle = withAlpha(mix(character.tints.hair ?? '#3b2a2a', '#241a22', 0.2), stubble ? 0.2 : 0.95);
  g.fill('evenodd');
  g.restore();
}
