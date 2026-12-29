/**
 * Hairstyles as lists of tapered locks. A lock is a line from root to tip and
 * a width; the tips lag behind the head, so hair sways without any images.
 */
import type { CharacterData } from '../../core/types';
import { CX, clothRamp, edges, fill, inside, mix, pen, poly, rgba, spline, stroke, vertical, type Ctx, type Pt, type Ramp, type Shape } from './kit';

/** How far hair is pushed right now, in drawing units. */
export interface HairMotion {
  /** Sideways push along the lock and extra at its tip. */
  x: number;
  tip: number;
  /** Size of the ripple running through the locks, and its clock. */
  wave: number;
  clock: number;
}

interface Lock {
  p: Pt[];
  w: number;
  /** How freely it swings: about 1 for a long lock, less for bangs. */
  free?: number;
  /** Blunt end, for straight-cut hair. */
  cut?: boolean;
  /** Straight-sided point that is widest at the root. */
  spike?: boolean;
}

interface HairStyle {
  /** Solid hair behind the head, and the locks at its edge. */
  mass?: Pt[];
  back: Lock[];
  /** Spikes that stand off the top of the head, one shape with it. */
  crown?: Lock[];
  /** Over the forehead, then beside the face. */
  bangs: Lock[];
  sides: Lock[];
  /** Bobbles holding tails. */
  ties?: Pt[];
  /** The back locks catch the light: tails and spikes, not hair in the head's shadow. */
  lit?: boolean;
  /** Hair ends where the ears are, so they stay visible. */
  short?: boolean;
  /** Outline of the hair on top of the head, instead of the plain cap. */
  top?: Shape;
  /** Drawn over that outline instead of strands and a ring of light. */
  grain?: 'curls' | 'stubble';
}

const flip = (l: Lock): Lock => ({ ...l, p: l.p.map(([x, y]) => [-x, y] as Pt) });
const both = (...locks: Lock[]): Lock[] => locks.flatMap((l) => [l, flip(l)]);
const sym = (half: Pt[]): Pt[] => [...half, ...half.map(([x, y]) => [-x, y] as Pt).reverse()];

/** Round hair: small bumps around an oval, down to a hairline over the face. */
const AFRO_TOP: Shape = (ctx) => {
  const at = (i: number, r = 1): Pt => {
    const a = -2.1 + (i / 15) * 4.2; // from straight up
    return [CX + 206 * r * Math.sin(a), 226 - 194 * r * Math.cos(a)];
  };
  ctx.moveTo(...at(0));
  for (let i = 1; i <= 15; i++) ctx.quadraticCurveTo(...at(i - 0.5, 1.1), ...at(i));
  ctx.quadraticCurveTo(CX + 150, 400, CX + 122, 344);
  // Along the hairline, back to the other side.
  const line: Pt[] = [[112, 268], [88, 226], [48, 206], [0, 202], [-48, 206], [-88, 226], [-112, 268], [-122, 344]];
  let from: Pt = [122, 344];
  for (const to of line) {
    ctx.quadraticCurveTo(CX + (from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + 13, CX + to[0], to[1]);
    from = to;
  }
  ctx.quadraticCurveTo(CX - 150, 400, ...at(0));
  ctx.closePath();
};

/** Close-cut hair: the skull itself, with a square hairline. */
const BUZZ_TOP: Shape = (ctx) => {
  ctx.moveTo(CX - 121, 322);
  ctx.bezierCurveTo(CX - 134, 178, CX - 76, 110, CX, 110);
  ctx.bezierCurveTo(CX + 76, 110, CX + 134, 178, CX + 121, 322);
  ctx.lineTo(CX + 109, 318);
  ctx.quadraticCurveTo(CX + 108, 262, CX + 86, 222);
  ctx.quadraticCurveTo(CX, 200, CX - 86, 222);
  ctx.quadraticCurveTo(CX - 108, 262, CX - 109, 318);
  ctx.closePath();
};

// x is measured from the center line.
const STYLES: Record<string, HairStyle> = {
  'hair.crop': {
    short: true,
    mass: sym([[0, 130], [-84, 150], [-136, 200], [-138, 300], [-126, 380], [-96, 440], [-50, 462]]),
    back: both(
      { p: [[-118, 330], [-140, 390], [-136, 430], [-150, 452]], w: 40, free: 0.2 },
      { p: [[-90, 380], [-108, 430], [-100, 468], [-110, 488]], w: 40, free: 0.2 },
    ),
    bangs: [
      { p: [[44, 128], [92, 190], [112, 250], [106, 312]], w: 52, free: 0.2 },
      { p: [[40, 124], [66, 190], [80, 250], [68, 306]], w: 54, free: 0.24 },
      { p: [[34, 122], [30, 190], [34, 250], [16, 312]], w: 58, free: 0.26 },
      { p: [[30, 122], [-14, 180], [-28, 240], [-50, 300]], w: 60, free: 0.26 },
      { p: [[26, 124], [-52, 172], [-80, 230], [-98, 296]], w: 58, free: 0.24 },
      { p: [[20, 126], [-82, 164], [-116, 222], [-126, 288]], w: 50, free: 0.2 },
    ],
    sides: both(
      { p: [[-116, 210], [-134, 270], [-128, 330], [-120, 372]], w: 36, free: 0.2 },
      { p: [[-122, 200], [-144, 260], [-146, 308], [-154, 344]], w: 34, free: 0.2 },
    ),
  },
  'hair.spiky': {
    short: true,
    mass: sym([[0, 130], [-84, 150], [-130, 215], [-138, 300], [-120, 390], [-60, 440]]),
    back: both(
      { p: [[-100, 330], [-140, 356], [-152, 392], [-172, 424]], w: 66, free: 0.18 },
      { p: [[-90, 380], [-116, 420], [-122, 452], [-134, 484]], w: 54, free: 0.2 },
    ),
    crown: both(
      { p: [[-80, 290], [-136, 288], [-168, 296], [-204, 322]], w: 78, free: 0.14, spike: true },
      { p: [[-70, 240], [-136, 216], [-176, 212], [-220, 226]], w: 88, free: 0.12, spike: true },
      { p: [[-60, 200], [-118, 146], [-154, 122], [-196, 114]], w: 92, free: 0.12, spike: true },
      { p: [[-40, 180], [-78, 104], [-102, 66], [-138, 40]], w: 92, free: 0.12, spike: true },
      { p: [[-14, 170], [-26, 84], [-34, 46], [-60, 12]], w: 88, free: 0.12, spike: true },
    ).concat({ p: [[8, 170], [14, 84], [26, 44], [22, 4]], w: 80, free: 0.12, spike: true }),
    bangs: [
      { p: [[70, 140], [112, 200], [124, 256], [138, 300]], w: 52, free: 0.18 },
      { p: [[56, 130], [84, 200], [88, 256], [104, 314]], w: 56, free: 0.2 },
      { p: [[34, 124], [48, 200], [42, 260], [56, 326]], w: 58, free: 0.22 },
      { p: [[6, 122], [6, 200], [-4, 270], [8, 344]], w: 58, free: 0.24 },
      { p: [[-26, 124], [-36, 196], [-52, 256], [-44, 322]], w: 58, free: 0.22 },
      { p: [[-52, 130], [-78, 196], [-92, 250], [-90, 312]], w: 56, free: 0.2 },
      { p: [[-72, 140], [-114, 200], [-126, 250], [-142, 296]], w: 50, free: 0.18 },
    ],
    sides: both({ p: [[-116, 220], [-136, 280], [-128, 340], [-134, 396]], w: 38, free: 0.2 }),
  },
  'hair.bob': {
    mass: sym([[0, 130], [-84, 150], [-130, 215], [-154, 320], [-156, 430], [-150, 505], [-90, 520]]),
    back: both(
      { p: [[-130, 380], [-148, 450], [-146, 500], [-128, 540]], w: 56, free: 0.4 },
      { p: [[-100, 400], [-116, 470], [-112, 510], [-92, 546]], w: 56, free: 0.4 },
      { p: [[-64, 420], [-74, 480], [-70, 512], [-54, 540]], w: 52, free: 0.4 },
    ),
    bangs: [
      { p: [[30, 124], [98, 180], [116, 250], [110, 322]], w: 52, free: 0.24 },
      { p: [[26, 122], [72, 186], [82, 256], [70, 316]], w: 56, free: 0.26 },
      { p: [[22, 122], [40, 190], [44, 260], [26, 320]], w: 54, free: 0.28 },
      { p: [[18, 122], [4, 190], [4, 262], [-10, 334]], w: 42, free: 0.3 },
      { p: [[14, 122], [-36, 180], [-46, 250], [-62, 312]], w: 58, free: 0.28 },
      { p: [[10, 124], [-76, 176], [-94, 240], [-108, 318]], w: 58, free: 0.24 },
    ],
    sides: both(
      { p: [[-104, 180], [-134, 280], [-130, 400], [-112, 516]], w: 50, free: 0.42 },
      { p: [[-114, 180], [-152, 290], [-156, 410], [-136, 530]], w: 52, free: 0.4 },
    ),
  },
  'hair.long': {
    mass: sym([[0, 130], [-84, 150], [-130, 215], [-164, 340], [-178, 520], [-192, 700], [-190, 860], [-90, 880]]),
    back: both(
      { p: [[-140, 420], [-186, 580], [-206, 740], [-196, 930]], w: 70, free: 1 },
      { p: [[-120, 460], [-160, 620], [-172, 780], [-156, 940]], w: 76, free: 0.95 },
      { p: [[-80, 500], [-110, 660], [-120, 800], [-104, 930]], w: 80, free: 0.9 },
    ),
    bangs: [
      ...both(
        { p: [[-34, 126], [-104, 186], [-122, 250], [-116, 322]], w: 48, free: 0.2 },
        { p: [[-28, 124], [-80, 186], [-94, 250], [-86, 312]], w: 50, free: 0.22, cut: true },
        { p: [[-18, 122], [-48, 186], [-58, 250], [-50, 310]], w: 50, free: 0.24, cut: true },
      ),
      { p: [[8, 122], [18, 186], [22, 250], [16, 310]], w: 48, free: 0.24, cut: true },
      { p: [[-8, 122], [-18, 186], [-20, 250], [-16, 312]], w: 48, free: 0.24, cut: true },
    ],
    sides: both(
      { p: [[-112, 180], [-150, 300], [-156, 480], [-150, 690]], w: 50, free: 0.8 },
      { p: [[-102, 180], [-128, 300], [-128, 460], [-112, 640]], w: 48, free: 0.75 },
    ),
  },
  'hair.swept': {
    mass: sym([[0, 130], [-84, 150], [-130, 215], [-164, 330], [-184, 460], [-196, 560], [-110, 590]]),
    back: both(
      { p: [[-136, 330], [-186, 440], [-172, 540], [-236, 622]], w: 74, free: 0.7 },
      { p: [[-130, 380], [-196, 480], [-206, 560], [-262, 578]], w: 60, free: 0.7 },
      { p: [[-110, 420], [-150, 520], [-136, 600], [-184, 676]], w: 72, free: 0.75 },
      { p: [[-80, 440], [-104, 540], [-92, 610], [-120, 668]], w: 66, free: 0.7 },
    ),
    bangs: [
      { p: [[52, 122], [118, 176], [142, 244], [198, 296]], w: 54, free: 0.3 },
      { p: [[48, 122], [100, 190], [112, 262], [158, 318]], w: 50, free: 0.3 },
      { p: [[34, 122], [-10, 176], [-40, 240], [-34, 304]], w: 50, free: 0.3 },
      { p: [[38, 122], [-48, 160], [-82, 236], [-92, 310]], w: 74, free: 0.3 },
      { p: [[42, 122], [-76, 148], [-112, 226], [-172, 292]], w: 70, free: 0.3 },
    ],
    sides: both(
      { p: [[-116, 190], [-146, 310], [-136, 420], [-178, 520]], w: 46, free: 0.55 },
      { p: [[-108, 190], [-130, 310], [-116, 430], [-140, 556]], w: 36, free: 0.6 },
    ),
  },
  'hair.twintails': {
    mass: sym([[0, 130], [-84, 150], [-130, 215], [-140, 310], [-118, 410], [-60, 440]]),
    back: both(
      { p: [[-140, 220], [-226, 260], [-262, 420], [-246, 580], [-276, 740]], w: 84, free: 1 },
      { p: [[-140, 226], [-206, 300], [-226, 450], [-200, 600], [-214, 700]], w: 72, free: 1 },
      { p: [[-140, 216], [-240, 230], [-292, 350], [-292, 480], [-316, 600]], w: 60, free: 1 },
    ),
    bangs: [
      ...both(
        { p: [[-14, 122], [-92, 172], [-116, 240], [-122, 312]], w: 54, free: 0.22 },
        { p: [[-10, 122], [-66, 180], [-84, 246], [-76, 318]], w: 54, free: 0.24 },
      ),
      { p: [[4, 122], [38, 184], [48, 250], [32, 322]], w: 54, free: 0.26 },
      { p: [[-4, 122], [-34, 184], [-42, 250], [-52, 316]], w: 50, free: 0.26 },
      { p: [[0, 122], [2, 190], [8, 262], [-10, 336]], w: 44, free: 0.28 },
    ],
    sides: both({ p: [[-112, 200], [-136, 300], [-122, 400], [-132, 520]], w: 36, free: 0.55 }),
    lit: true,
    ties: [[-142, 218], [142, 218]],
  },
  'hair.afro': {
    mass: sym([[0, 60], [-110, 80], [-180, 160], [-200, 260], [-178, 360], [-120, 420], [-50, 440]]),
    back: [],
    bangs: [],
    sides: [],
    top: AFRO_TOP,
    grain: 'curls',
  },
  'hair.buzz': { back: [], bangs: [], sides: [], short: true, top: BUZZ_TOP, grain: 'stubble' },
};

export const PORTRAIT_HAIR = Object.keys(STYLES);

const styleOf = (c: CharacterData): HairStyle | undefined => (c.parts.hair ? STYLES[c.parts.hair] : undefined);

/** Hats that sit over the head flatten the hair under them. */
const COVERING = new Set(['hat.cap', 'hat.beanie', 'hat.wizard', 'hat.helmet']);
export const hatCovers = (c: CharacterData): boolean => COVERING.has(c.parts.hat ?? '');

function bend(lock: Lock, m: HairMotion): Pt[] {
  const line = spline(lock.p, 24);
  const free = lock.free ?? 0.5;
  const phase = lock.p[0]![0] * 0.021 + lock.w * 0.05;
  return line.map(([x, y], i) => {
    const t = i / (line.length - 1);
    const push = m.x * t + m.tip * t * t + m.wave * Math.sin(m.clock * 1.9 + phase - t * 1.7) * t * t;
    return [CX + x + push * free, y - Math.abs(push) * free * 0.08 * t];
  });
}

const taper = (lock: Lock) => (t: number) => {
  if (lock.spike) return lock.w * Math.max(0.02, 1 - t * t * 0.35 - t * 0.65);
  if (t < 0.45) return lock.w * (0.52 + 0.48 * Math.sin((t / 0.45) * (Math.PI / 2)));
  const u = (t - 0.45) / 0.55;
  return lock.w * (lock.cut ? 1 - 0.18 * u : Math.max(0.02, (1 - u) ** 0.78));
};

/** Same direction for every outline, so shapes that overlap in one path add up instead of cutting holes. */
function clockwise(points: Pt[]): Pt[] {
  let area = 0;
  points.forEach(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length]!;
    area += x * ny - nx * y;
  });
  return area < 0 ? points.reverse() : points;
}

interface Drawn {
  lock: Lock;
  line: Pt[];
  left: Pt[];
  right: Pt[];
  shape: Shape;
}

function build(locks: Lock[], m: HairMotion): Drawn[] {
  return locks.map((lock) => {
    const line = bend(lock, m);
    const { left, right } = edges(line, taper(lock));
    const outline = [...left, ...[...right].reverse()];
    return { lock, line, left, right, shape: poly(clockwise(outline)) };
  });
}

/** Locks share one outline: all lines first, all fills over them, then strands. */
function drawLocks(ctx: Ctx, drawn: Drawn[], r: Ramp, paint: string | CanvasGradient, mass: Shape | null, tone: 'front' | 'back'): void {
  const shade = tone === 'front' ? r.shade : r.deep;
  if (mass) stroke(ctx, mass, r.line, 5);
  for (const d of drawn) stroke(ctx, d.shape, r.line, 5);
  if (mass) fill(ctx, mass, paint);
  for (const d of drawn) {
    fill(ctx, d.shape, paint);
    // Shadow side, widening toward the tip.
    const n = d.line.length;
    const from = Math.floor(n * 0.36);
    const strip: Pt[] = [];
    for (let i = from; i < n; i++) {
      const k = (i - from) / (n - from);
      const [lx, ly] = d.right[i]!;
      const [cx, cy] = d.line[i]!;
      strip.push([lx + (cx - lx) * k * 0.9, ly + (cy - ly) * k * 0.9]);
    }
    fill(ctx, poly([...d.right.slice(from), ...strip.reverse()]), shade);
    // One edge line and a loose strand inside.
    pen(ctx, [d.right[Math.floor(n * 0.42)]!, d.right[Math.floor(n * 0.7)]!, d.right[n - 1]!], 2.6, r.line);
    pen(ctx, [d.left[Math.floor(n * 0.55)]!, d.left[Math.floor(n * 0.75)]!, d.left[n - 1]!], 2.2, r.line);
    if (d.lock.w > 44) {
      const at = (i: number, k: number): Pt => {
        const [ax, ay] = d.left[i]!;
        const [bx, by] = d.line[i]!;
        return [ax + (bx - ax) * k, ay + (by - ay) * k];
      };
      pen(ctx, [at(Math.floor(n * 0.4), 0.8), at(Math.floor(n * 0.62), 0.7), at(Math.floor(n * 0.86), 0.7)], 2.2, shade);
    }
  }
}

export function drawHairBack(ctx: Ctx, c: CharacterData, m: HairMotion): void {
  const style = styleOf(c);
  if (!style) return;
  const r = clothRamp(c.tints.hair!);
  const covered = hatCovers(c);
  const locks = build(covered ? style.back.filter((l) => Math.min(...l.p.map((p) => p[1])) > 190) : style.back, m);
  const points = style.mass?.map(([x, y]) => {
    const t = Math.max(0, (y - 300) / 600);
    return [CX + x + (m.x + m.tip * t) * t, covered ? Math.max(y, 215) : y] as Pt;
  });
  const line = points && spline([...points, points[0]!], 72);
  const shape = line ? poly(line) : null;
  if (style.lit) {
    drawLocks(ctx, [], r, r.shade, shape, 'back');
    drawLocks(ctx, locks, r, vertical(ctx, 60, 760, [[0, r.light], [0.35, r.base], [0.7, r.base], [1, r.shade]]), null, 'front');
  } else drawLocks(ctx, locks, r, vertical(ctx, 150, 900, [[0, r.deep], [0.35, r.shade], [1, mix(r.shade, r.base, 0.45)]]), shape, 'back');
  // Dark behind the neck.
  if (shape) inside(ctx, shape, () => {
    const g = ctx.createRadialGradient(CX, 490, 30, CX, 490, 150);
    g.addColorStop(0, rgba(r.line, 0.6));
    g.addColorStop(1, rgba(r.line, 0));
    ctx.fillStyle = g;
    ctx.fillRect(CX - 160, 330, 320, 320);
  });
}

/** The top of the head down to the hairline. */
const cap = (covered: boolean): Shape => (ctx) => {
  const top = covered ? 150 : 93;
  ctx.moveTo(CX - 128, 306);
  ctx.bezierCurveTo(CX - 152, 176, CX - 88, top, CX, top);
  ctx.bezierCurveTo(CX + 88, top, CX + 152, 176, CX + 128, 306);
  ctx.bezierCurveTo(CX + 118, 232, CX + 76, 196, CX, 192);
  ctx.bezierCurveTo(CX - 76, 196, CX - 118, 232, CX - 128, 306);
  ctx.closePath();
};

/** Shadow the bangs throw on the face. Call it clipped to the face. */
export function castHair(ctx: Ctx, c: CharacterData, m: HairMotion, color: string): void {
  const style = styleOf(c);
  if (!style) return;
  if (style.grain === 'stubble') return;
  ctx.save();
  ctx.translate(3, 13);
  fill(ctx, style.top ?? cap(false), color);
  for (const d of build([...style.bangs, ...style.sides], m)) fill(ctx, d.shape, color);
  ctx.restore();
}

export function drawHairFront(ctx: Ctx, c: CharacterData, m: HairMotion): void {
  const style = styleOf(c);
  if (!style) return;
  const r = clothRamp(c.tints.hair!);
  const covered = hatCovers(c);
  const paint = vertical(ctx, 95, style.short ? 420 : 620, [[0, r.light], [0.3, r.base], [0.72, r.base], [1, r.shade]]);
  const sides = build(style.sides, m);
  const bangs = build([...(covered ? [] : (style.crown ?? [])), ...style.bangs], m);
  drawLocks(ctx, sides, r, paint, null, 'front');
  const top = (!covered && style.top) || cap(covered);
  drawLocks(ctx, bangs, r, paint, top, 'front');
  if (covered) return;
  if (style.grain) {
    inside(ctx, top, () => (style.grain === 'curls' ? drawCurls(ctx, r) : drawStubble(ctx, r)));
    return;
  }
  // Ring of light around the crown, broken up by the strands.
  inside(ctx, (p) => { top(p); for (const d of bangs) d.shape(p); }, () => {
    const shine = mix(r.light, '#ffffff', 0.42);
    const band = (x: number) => 186 + (x / 100) ** 2 * 46;
    for (let i = -9; i <= 9; i++) {
      if (i === 1 || i === -5 || i === 6) continue;
      const x = i * 12.5;
      const y = band(x);
      const h = 9 + 9 * Math.abs(Math.sin(i * 2.7));
      const lean = x * 0.1;
      fill(ctx, poly([
        [CX + x - 7.5, y - 5], [CX + x - 2 - lean, y - h - 5], [CX + x + 7.5, y - 5 + x * 0.02],
        [CX + x + 7.5, y + 5], [CX + x + 1 + lean, y + h + 8], [CX + x - 7.5, y + 5],
      ]), rgba(shine, 0.8));
    }
    // Strands running from the crown.
    for (const x of [-96, -62, -24, 36, 70, 100]) {
      pen(ctx, [[CX + x * 0.18, 104], [CX + x * 0.72, 134], [CX + x, 186]], 2.4, rgba(r.line, 0.55));
    }
  });
}

/** Small coils, lit from above. */
function drawCurls(ctx: Ctx, r: Ramp): void {
  for (let row = 0; row < 11; row++) {
    const y = 44 + row * 34;
    for (let i = -7; i <= 7; i++) {
      const x = CX + i * 34 + (row % 2) * 17 + 5 * Math.sin(i * 5.1 + row * 2.3);
      const s = (i + row) % 2 ? 1 : -1;
      const dy = 5 * Math.sin(i * 3.7 + row);
      pen(ctx, [[x - 11 * s, y + dy + 3], [x - 3 * s, y + dy - 8], [x + 9 * s, y + dy - 3], [x + 6 * s, y + dy + 8]], 3.6, row < 4 ? rgba(r.light, 0.9) : r.shade);
    }
  }
}

/** Short, even hair: a soft light on the skull and fine dots. */
function drawStubble(ctx: Ctx, r: Ramp): void {
  const g = ctx.createRadialGradient(CX - 30, 150, 6, CX - 30, 150, 120);
  g.addColorStop(0, rgba(mix(r.light, '#ffffff', 0.25), 0.55));
  g.addColorStop(1, rgba(r.light, 0));
  ctx.fillStyle = g;
  ctx.fillRect(CX - 160, 100, 320, 230);
  for (let row = 0; row < 19; row++) {
    for (let i = -11; i <= 11; i++) {
      const x = CX + i * 12 + (row % 2) * 6;
      const y = 116 + row * 11;
      fill(ctx, poly([[x - 1, y], [x + 1.2, y], [x + 0.6, y + 5], [x - 0.6, y + 5]]), rgba(r.line, 0.3));
    }
  }
}

export function drawHairTies(ctx: Ctx, c: CharacterData): void {
  const ties = styleOf(c)?.ties;
  if (!ties || hatCovers(c)) return;
  const r = clothRamp(c.tints.accent!);
  for (const [x, y] of ties) {
    const s = Math.sign(x);
    for (const dy of [-1, 1]) {
      const wing: Shape = (p) => {
        p.moveTo(CX + x, y);
        p.quadraticCurveTo(CX + x - s * 10, y + dy * 44, CX + x + s * 8, y + dy * 50);
        p.quadraticCurveTo(CX + x + s * 36, y + dy * 36, CX + x, y);
      };
      fill(ctx, wing, dy < 0 ? r.base : r.shade);
      stroke(ctx, wing, r.line, 2.6);
    }
    fill(ctx, (p) => p.ellipse(CX + x, y, 9, 11, 0, 0, Math.PI * 2), r.light);
    stroke(ctx, (p) => p.ellipse(CX + x, y, 9, 11, 0, 0, Math.PI * 2), r.line, 2.6);
  }
}
