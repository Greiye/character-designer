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
  const eyeY = EYE_Y + EYE_LIFT * (shape.eyeLift ?? 0);
  const browY = EYE_Y + browUp(character) + 0.55 * (shape.browHeight ?? 0);
  const expression = state.expression ?? 'neutral';
  const brow = cellOf.get(`brow.${expression}`) ?? cellOf.get('brow.neutral')!;
  return [
    [-eyeX, eyeY + EYE_UP, cellOf.get(`eye.right.${lidStep(face.eyes[0], state.blink)}`)!, 1],
    [eyeX, eyeY + EYE_UP, cellOf.get(`eye.left.${lidStep(face.eyes[1], state.blink)}`)!, 1],
    [0, MOUTH_Y + 0.6 * (shape.mouthHeight ?? 0), cellOf.get(`mouth.${face.mouth}`)!, 1],
    [-eyeX, browY, brow, -1],
    [eyeX, browY, cellOf.get(`brow.${expression}:left`) ?? brow, 1],
  ];
}

/** The fine eye sliders the atlas is drawn with. `eyeLift` only moves the cells. */
const FINE_EYES = ['eyeWidth', 'eyeHeight', 'innerCorner', 'outerCorner', 'eyeDroop', 'upperLid', 'lowerLid', 'upperFlat', 'lowerFlat', 'irisSize'];

/** What the atlas's drawings depend on. */
export const atlasKey = ({ parts, tints, shape, skin }: CharacterData): string =>
  JSON.stringify([skin?.makeup?.lipstick, parts.eyes, parts.brows, parts.mouth, parts.body, tints.skin, tints.eyes, tints.hair, shape?.eyeSize, shape?.eyeOpen, shape?.eyeTilt, shape?.mouthWidth, FINE_EYES.map((id) => shape?.[id])]);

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
  const neutral = resolveFace(character, { expression: 'neutral', ownEyes: true });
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
  return JSON.stringify([faceSkinKey(character), tints.skin, parts.beard, parts.beard && tints.hair, shape?.eyeSpacing, shape?.mouthHeight, shape?.noseLength, shape?.eyeLift]);
};

/** Centimeters per unit of the paint square on this head, and its features in units. */
export function animeFit({ shape = {} }: CharacterData): FaceFit {
  const cm = [EYE_X / 21.6, (EYE_Y - MOUTH_Y) / 59] as const;
  return {
    cm,
    eye: { x: 21.6 * (1 + 0.16 * (shape.eyeSpacing ?? 0)), y: 104 - (EYE_LIFT * (shape.eyeLift ?? 0)) / cm[1], w: 2.1 / cm[0], h: 1.05 / cm[1] },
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
  const eyeY = EYE_Y + EYE_LIFT * (shape.eyeLift ?? 0);
  const noseY = NOSE_Y - 0.5 * (shape.noseLength ?? 0);

  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = skin;
  g.fillRect(0, 0, size, size);
  const k = size / FACE_CM;
  g.setTransform(k, 0, 0, -k, size / 2, size + FACE_BOTTOM * k);
  const female = isFemale(character.parts);
  for (const side of [-1, 1]) {
    spot(g, side * (eyeX + 0.5), eyeY - 2.4, 2.1, 1.1, warm, female ? 0.16 : 0.04);
    spot(g, side * (eyeX + 0.3), eyeY + 0.7, 2.6, 0.9, warm, 0.08);
  }
  // Nose: one flat shadow under the tip, with a nostril on each side.
  const k2 = female ? 0.75 : 1;
  g.fillStyle = mix(skin, '#b85a4c', 0.42);
  g.beginPath();
  g.moveTo(-0.72 * k2, noseY + 0.32);
  g.quadraticCurveTo(0, noseY + 0.62, 0.72 * k2, noseY + 0.32);
  g.quadraticCurveTo(0, noseY - 0.36, -0.72 * k2, noseY + 0.32);
  g.fill();
  g.fillStyle = mix(skin, '#3a1712', 0.8);
  for (const side of [-1, 1]) taper(g, (t) => cubic([side * 0.2 * k2, noseY + 0.14], [side * 0.36 * k2, noseY + 0.26], [side * 0.52 * k2, noseY + 0.28], [side * 0.66 * k2, noseY + 0.2], t), (t) => 0.06 * Math.sin(Math.PI * t));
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
/** How far the eye position slider moves the eyes, in centimeters. */
const EYE_LIFT = 0.6;
/** Middle of the brow cells above the eyes: close over a man's, higher over a woman's larger ones. */
const browUp = ({ parts }: Pick<CharacterData, 'parts'>): number => (isFemale(parts) ? 2.2 : 1.75);

/** Eye outlines in centimeters, from the inner corner: upper lid, lower lid, and the lash line's upper and lower edge. */
interface EyeShape { top: readonly P[]; bottom: readonly P[]; lash: readonly P[]; under: readonly P[]; iris: readonly [x: number, y: number, rx: number, ry: number] }
const EYE_SHAPES: Record<'female' | 'male', EyeShape> = {
  female: {
    top: [[-1.79, -0.45], [-1.31, 0.24], [-0.28, 0.76], [0.89, 0.79], [1.72, 0.41], [2.06, -0.14]],
    bottom: [[2.06, -0.2], [1.79, -0.96], [1.03, -1.44], [-0.14, -1.51], [-1.17, -1.17], [-1.79, -0.38]],
    lash: [[-2.13, -0.69], [-1.51, 0.38], [-0.31, 1.13], [0.96, 1.27], [1.93, 0.93], [2.82, 0.41]],
    under: [[2.82, 0.41], [2.41, -0.03], [2.2, -0.62], [1.79, 0.1], [0.89, 0.58], [-0.28, 0.55], [-1.31, 0.07], [-2.13, -0.69]],
    iris: [-0.05, 0, 1.17, 1.28],
  },
  // Long and narrow, higher at the outer end, the iris cut by both lids.
  male: {
    top: [[-1.86, -0.58], [-1.24, -0.03], [-0.21, 0.4], [0.93, 0.6], [1.75, 0.45], [2.1, 0.12]],
    bottom: [[2.1, 0.1], [1.82, -0.42], [1, -0.76], [-0.14, -0.88], [-1.17, -0.8], [-1.86, -0.6]],
    lash: [[-2.17, -0.78], [-1.34, 0.12], [-0.24, 0.64], [0.96, 0.92], [1.9, 0.82], [2.68, 0.5]],
    under: [[2.68, 0.5], [2.2, 0.1], [1.72, 0.28], [0.93, 0.42], [-0.21, 0.22], [-1.24, -0.2], [-2.17, -0.78]],
    iris: [-0.05, -0.12, 0.84, 0.92],
  },
};
/** A smooth run through points. */
function through(points: readonly P[], t: number): P {
  const f = Math.min(points.length - 1.0001, t * (points.length - 1));
  const i = Math.floor(f);
  const [a, b, c, d] = [-1, 0, 1, 2].map((k) => points[Math.min(points.length - 1, Math.max(0, i + k))]!) as [P, P, P, P];
  const q = f - i;
  const at = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * q + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * q * q + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * q ** 3);
  return [at(0), at(1)];
}
function outline(g: G, ...runs: (readonly P[])[]): void {
  g.beginPath();
  for (const run of runs) for (let i = 0; i <= 30; i++) g.lineTo(...through(run, i / 30));
  g.closePath();
}

/** The iris stays round when the eye is made wider or higher. */
const irisOf = ({ iris: [x, y, rx, ry] }: EyeShape, sx: number, sy: number): EyeShape['iris'] => {
  const size = Math.sqrt(sx * sy);
  return [x, y, (rx * size) / sx, (ry * size) / sy];
};

function drawEye(g: G, face: ResolvedFace, kind: EyeKind, side: -1 | 1, awake: number, character: CharacterData, skin: string, lashes: boolean): void {
  const shape = character.shape ?? {};
  const style = face.eyeStyle;
  const scale = 1 + 0.17 * (shape.eyeSize ?? 0);
  const s = (id: string) => shape[id] ?? 0;
  // As high as the cell has room for.
  const [sx, sy] = [scale * (1 + 0.22 * s('eyeWidth')), Math.min(1.2, scale * (1 + 0.28 * s('eyeHeight')))];
  g.scale(sx, sy);
  const eye = EYE_SHAPES[lashes ? 'female' : 'male'];
  const tilt = style.tilt * 0.55 + 0.17 * (shape.eyeTilt ?? 0);

  if (kind === 'closedUp' || kind === 'wink') {
    g.fillStyle = LASH;
    taper(g, (t) => cubic([-1.75, -0.85], [-1.2, 0.95], [1.2, 1.05], [2.05, -0.6], t), (t) => 0.07 + 0.13 * Math.sin(Math.PI * Math.min(1, t * 1.05) ** 1.2));
    taper(g, (t) => cubic([1.5, 0], [1.9, -0.15], [2.2, -0.2], [2.5, -0.1], t), (t) => 0.12 * (1 - t));
    return;
  }

  let open = { open: 1, wide: 1.2, half: 0.62, closedDown: 0 }[kind];
  if (style.lidded) open *= 0.8;
  open *= 1 - 0.5 * s('upperLid');
  open *= (1 + 0.2 * (shape.eyeOpen ?? 0)) * (1 + (style.ry - 13) * 0.05) * awake;
  // The upper lid comes down onto the line of the lower one.
  const rest = (x: number) => (lashes ? -1.35 : -0.8) + 0.18 * x * x * (lashes ? 1 : 0.5) + (lashes ? 0 : 0.08 * x);
  const [near, far] = [(x: number) => Math.max(0, -x / 1.8) ** 1.5, (x: number) => Math.max(0, x / 2) ** 1.5];
  const lean = (x: number, y: number): P => [x, y + tilt * x * 0.5 + 0.42 * s('innerCorner') * near(x) + (0.42 * s('outerCorner') - 0.6 * s('eyeDroop')) * far(x)];
  // Lids move by the same amount at the same place, so the lash line keeps its thickness.
  const arc = (x: number, power: number) => Math.max(0, 1 - Math.abs(x / 2.1) ** power);
  const sink = (x: number) => (lashes ? 0.5 : 0.34) * s('upperFlat') * open * arc(x, 2);
  const raise = (x: number) => open * (0.5 * s('lowerLid') * arc(x, 4) + (lashes ? 0.55 : 0.28) * s('lowerFlat') * arc(x, 2));
  const upper = (run: readonly P[], over = 0) => run.map(([x, y]) => lean(x, lerp(Math.min(rest(x) + over, y + 0.6), y, open) - sink(x)));
  const top = upper(eye.top);
  const bottom = eye.bottom.map(([x, y], i) => (i === 0 ? top.at(-1)! : i === eye.bottom.length - 1 ? top[0]! : lean(x, y + raise(x))));

  if (open > 0.06) {
    g.save();
    outline(g, top, bottom);
    g.clip();
    g.fillStyle = '#fdfbfa';
    g.fillRect(-3, -3, 6, 6);
    drawIris(g, character.tints.eyes ?? '#5a7fb0', side, irisOf(eye, sx, sy), (kind === 'wide' ? 0.86 : 1) * (1 + 0.25 * s('irisSize')));
    // Shadow the lid casts on the eye, with a hard edge.
    g.fillStyle = 'rgba(94,88,124,0.4)';
    outline(g, top.map(([x, y]) => [x, y + 0.6] as const), [...top].reverse().map(([x, y]) => [x, y - (lashes ? 0.4 : 0.26)] as const));
    g.fill();
    g.restore();
  }

  // Lower lid: a short line under the middle, and a few lashes.
  g.fillStyle = mix(skin, '#3a1712', 0.85);
  const low = (x: number) => lean(x, (lashes ? -1.5 : -0.92) + (lashes ? 0.09 : 0.05) * x * x + (lashes ? 0 : 0.05 * x) + raise(x));
  taper(g, (t) => low(-0.95 + 2.3 * t), (t) => (lashes ? 0.07 : 0.055) * Math.sin(Math.PI * t) ** 0.6);
  g.fillStyle = LASH;
  outline(g, upper(eye.lash, 0.32), upper(eye.under));
  g.fill();
  if (lashes) {
    const flick = (from: P, to: P, w: number) => taper(g, (t) => [lerp(from[0], to[0], t), lerp(from[1], to[1], t)], (t) => w * (1 - t));
    const [a, b] = [through(upper(eye.lash, 0.32), 0.8), through(upper(eye.lash, 0.32), 0.14)];
    flick([a[0], a[1] - 0.12], [a[0] + 0.95, a[1] + (open < 0.3 ? -0.35 : 0.08)], 0.14);
    flick([b[0] + 0.1, b[1] - 0.06], [b[0] - 0.55, b[1] + 0.02], 0.11);
    for (const x of [1.45, 1.76, 2.02]) flick(low(x), [x + 0.24, low(x)[1] - 0.26], 0.07);
  }
  // Fold of the lid.
  g.fillStyle = mix(skin, '#3a1712', 0.72);
  const fold = (lashes ? 0.36 : 0.26) + 0.3 * (1 - Math.min(1, open));
  taper(g, (t) => {
    const [x, y] = through(upper(eye.lash, 0.32), 0.18 + t * 0.6);
    return [x, y + fold];
  }, (t) => 0.06 * Math.sin(Math.PI * t) ** 0.6);
}

/** Flat tones with hard edges: rim, a dark upper half, a bright lower one, the pupil and one light. */
function drawIris(g: G, color: string, side: -1 | 1, [x, y, a, b]: EyeShape['iris'], size: number): void {
  const [rx, ry] = [a * size, b * size];
  const oval = (cx: number, cy: number, w: number, h: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(cx, cy, w, h, 0, 0, Math.PI * 2);
    g.fill();
  };
  const deep = mix(color, '#0b0a16', 0.78);
  oval(x, y, rx, ry, deep);
  g.save();
  g.beginPath();
  g.ellipse(x, y, rx * 0.87, ry * 0.88, 0, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = color;
  g.fillRect(-3, -3, 6, 6);
  oval(x, y - ry * 0.62, rx * 0.95, ry * 0.68, mix(color, '#ffffff', 0.42));
  oval(x, y + ry * 0.6, rx * 1.2, ry * 0.6, mix(color, '#12101f', 0.42));
  g.restore();
  oval(x, y, rx * 0.36, ry * 0.4, deep);
  // The light comes from the same side in both eyes.
  oval(x - side * rx * 0.34, y + ry * 0.32, rx * 0.22, ry * 0.16, '#ffffff');
}

function drawBrow(g: G, face: ResolvedFace, pose: BrowPose, color: string): void {
  const style = face.browStyle;
  const angle = pose.angle + style.angle * 0.8;
  const y = pose.lift * 0.075;
  const a: P = [-1.75, y - 0.16 - angle * 1.2];
  const d: P = [2.45, y + 0.12 + angle * 0.5];
  const arch = 0.2 + (pose.arch + style.arch) * 0.05;
  g.fillStyle = withAlpha(color, 0.95);
  taper(g, (t) => cubic(a, [-0.5, lerp(a[1], d[1], 0.33) + arch], [1.2, lerp(a[1], d[1], 0.66) + arch * 1.2], d, t), (t) => style.width * 0.033 * (0.6 + 0.4 * Math.min(1, t * 5)) * (1 - t ** 1.8) + 0.012);
}

function drawMouth(g: G, kind: MouthKind, y: number, width: number, skin: string, lipstick?: MakeupValue): void {
  const w = 1.65 * width;
  const ink = lipstick ? mix(mix(skin, '#6a1a1e', 0.78), mix(lipstick.color, '#1a0a10', 0.35), lipstick.strength) : mix(skin, '#6a1a1e', 0.78);
  /** Closed lips: a hint of the lower one, or both painted around the line. */
  const lip = (at: number, bend = 0) => {
    if (!lipstick) return spot(g, 0, at, 0.85, 0.2, mix(skin, '#8a2f2a', 0.5), 0.5);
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
  g.moveTo(-7.2, 9);
  g.bezierCurveTo(-5.9, 5, -4.4, mouthY + 1, -2.6, mouthY + 0.9);
  g.quadraticCurveTo(-1, mouthY + 1.9, 0, mouthY + 1.35);
  g.quadraticCurveTo(1, mouthY + 1.9, 2.6, mouthY + 0.9);
  g.bezierCurveTo(4.4, mouthY + 1, 5.9, 5, 7.2, 9);
  g.lineTo(8, 0);
  g.lineTo(-8, 0);
  g.closePath();
  g.ellipse(0, mouthY - 0.1, 2.1, 0.75, 0, 0, Math.PI * 2);
  g.fillStyle = withAlpha(mix(character.tints.hair ?? '#3b2a2a', '#241a22', 0.2), stubble ? 0.2 : 1);
  g.fill('evenodd');
  g.restore();
}
