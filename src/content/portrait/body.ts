/** Neck, shoulders and chest: how wide and deep they are, and the shading every garment gets. */
import type { CharacterData } from '../../core/types';
import { CX, fill, inside, pen, poly, rgba, skinRamp, stroke, vertical, type Ctx, type Ramp, type Shape } from './kit';
import { paintBody } from './paint';
import { Seen, curve, onto, remember, type Surface, type View } from './space';

export interface BodyLook {
  /** Half the shoulder width and half the neck width. */
  shoulder: number;
  neck: number;
  /** 0 soft features to 1 rugged ones (jaw, brows, lashes). */
  masc: number;
  /** Has a bust, which changes how clothes are shaded. */
  bust: boolean;
}

const BODIES: Record<string, BodyLook> = {
  'body.female-slim': { shoulder: 182, neck: 38, masc: 0, bust: true },
  'body.female': { shoulder: 194, neck: 41, masc: 0, bust: true },
  'body.female-athletic': { shoulder: 206, neck: 43, masc: 0.1, bust: true },
  'body.female-broad': { shoulder: 218, neck: 46, masc: 0.12, bust: true },
  'body.female-heavy': { shoulder: 228, neck: 50, masc: 0.05, bust: true },
  'body.female-hourglass': { shoulder: 198, neck: 40, masc: 0, bust: true },
  'body.female-swimmer': { shoulder: 206, neck: 41, masc: 0, bust: true },
  'body.female-kori': { shoulder: 190, neck: 37, masc: 0, bust: true },
  'body.slim': { shoulder: 214, neck: 46, masc: 0.55, bust: false },
  'body.average': { shoulder: 240, neck: 53, masc: 0.9, bust: false },
  'body.athletic': { shoulder: 256, neck: 57, masc: 1, bust: false },
  'body.heavy': { shoulder: 282, neck: 67, masc: 1, bust: false },
  'body.broad': { shoulder: 274, neck: 61, masc: 1.15, bust: false },
};

export function bodyLook(c: CharacterData): BodyLook {
  const look = BODIES[c.parts.body ?? ''] ?? BODIES['body.average']!;
  const wide = c.shape?.shoulders ?? 0;
  return wide ? { ...look, shoulder: Math.round(look.shoulder * (1 + 0.1 * wide)) } : look;
}

/** Where the arm meets the chest, from the center line. */
export const armpit = (b: BodyLook): number => b.shoulder * 0.74;

/** Bottom of the drawing, past the edge of the picture. */
export const HEM = 985;

/** The body's shape, `grow` units off the skin. */
export const bodySurface = (b: BodyLook, grow = 0): Surface => surfaceOf(b.shoulder, b.neck, Number(b.bust), grow);

const surfaceOf = remember((s, n, bust, grow): Surface => {
  const deep = (s / 200) ** 0.6;
  const half = curve([
    [430, n], [522, n], [546, n + 6], [560, n + 22], [574, n + 58], [592, s - 52], [614, s - 20], [650, s + 4], [700, s + 14], [780, s + 21], [870, s + 24], [HEM, s + 24],
  ]);
  const front = curve(bust
    ? [[430, 34], [522, 32], [556, 42], [600, 72], [660, 98], [720, 124], [768, 134], [815, 124], [870, 106], [HEM, 98]]
    : [[430, 40], [522, 40], [556, 52], [600, 84], [660, 108], [720, 116], [800, 112], [900, 106], [HEM, 104]]);
  const back = curve([[430, -50], [522, -54], [556, -72], [600, -98], [670, -116], [740, -114], [850, -94], [HEM, -86]]);
  return {
    half: (y) => half(y) + grow,
    front: (y) => front(y) * deep + grow,
    back: (y) => back(y) * deep - grow,
    mid: curve([[430, -8], [560, -6], [640, 0]]),
  };
});

export const seeBody = (b: BodyLook, view: View, grow = 0): Seen => new Seen(bodySurface(b, grow), view);

/** Height at which the shoulders are `x` wide. */
export function shoulderAt(b: BodyLook, x: number): number {
  const { half } = bodySurface(b);
  let y = 530;
  while (y < 640 && half(y) < x) y += 1;
  return y;
}

/** Everything below a neckline. `open` is where it starts on the shoulder, `dip` how deep it goes. */
export function torso(b: BodyLook, open = b.neck + 6, dip = 560): Shape {
  const start = shoulderAt(b, open);
  return (ctx) => {
    ctx.moveTo(CX - open, start);
    ctx.lineTo(CX - 420, start);
    ctx.lineTo(CX - 420, HEM);
    ctx.lineTo(CX + 420, HEM);
    ctx.lineTo(CX + 420, start);
    ctx.lineTo(CX + open, start);
    ctx.bezierCurveTo(CX + open * 0.72, dip, CX - open * 0.72, dip, CX - open, start);
    ctx.closePath();
  };
}

/** The neck again, over the back of the jaw, for views from behind. */
export function drawNape(ctx: Ctx, c: CharacterData, b: BodyLook, view: View): void {
  const skin = skinRamp(c.tints.skin!);
  const { left, right } = seeBody(b, view).sides(428, 508);
  fill(ctx, poly([...left, ...[...right].reverse()]), skin.base);
  stroke(ctx, poly(left, false), skin.line);
  stroke(ctx, poly(right, false), skin.line);
}

export function drawBody(ctx: Ctx, c: CharacterData, b: BodyLook, view: View, painted = false): void {
  const skin = skinRamp(c.tints.skin!);
  const n = b.neck;
  const seen = seeBody(b, view);
  const outline = poly(seen.outline(430, HEM, 6));
  fill(ctx, outline, skin.base);
  inside(ctx, outline, () => {
    // The head's shadow on the neck: a clear edge, darkest right under the chin.
    const front = onto(ctx, seen, 'front');
    const back = onto(ctx, seen, 'back');
    fill(front, (p) => {
      p.moveTo(CX - 90, 425);
      p.lineTo(CX - 90, 512);
      p.quadraticCurveTo(CX - 12, 556, CX + 90, 520);
      p.lineTo(CX + 90, 425);
      p.closePath();
    }, vertical(ctx, 486, 548, [[0, skin.deep], [1, skin.shade]]));
    if (painted) paintBody(front, c, b);
    for (const s of [-1, 1]) {
      pen(front, [[CX + s * 15, 596], [CX + s * 48, 587], [CX + s * (b.shoulder - 80), 592]], 2.6, rgba(skin.line, 0.6));
      pen(front, [[CX + s * (n - 8), 545], [CX + s * 24, 574], [CX + s * 13, 594]], 2.2, rgba(skin.line, 0.45));
      pen(back, [[CX + s * 40, 660], [CX + s * 88, 720], [CX + s * 92, 800]], 2.6, rgba(skin.line, 0.45));
    }
    pen(back, [[CX, 580], [CX + 2, 760], [CX, 980]], 3, rgba(skin.line, 0.4));
  });
  stroke(ctx, outline, skin.line);
}

/** Bare arms and chest: where the arms part from the body, and a little form. Tops that show skin draw it first. */
export function shadeSkin(ctx: Ctx, c: CharacterData, b: BodyLook, side: 'front' | 'back'): void {
  const r = skinRamp(c.tints.skin!);
  const a = armpit(b);
  for (const e of [-1, 1]) {
    const x = (o: number) => CX + e * o;
    // The side of the body in the arm's shadow.
    fill(ctx, (p) => {
      p.moveTo(x(a), 716);
      p.bezierCurveTo(x(a + 9), 790, x(a + 6), 890, x(a + 10), HEM);
      p.lineTo(x(a - 14), HEM);
      p.bezierCurveTo(x(a - 8), 890, x(a - 4), 800, x(a), 716);
    }, r.shade);
    // The outer edge of the arm.
    fill(ctx, (p) => {
      p.moveTo(x(420), 610);
      p.lineTo(x(b.shoulder + 8), 610);
      p.bezierCurveTo(x(b.shoulder), 760, x(b.shoulder + 6), 880, x(b.shoulder + 6), HEM);
      p.lineTo(x(420), HEM);
    }, rgba(r.shade, 0.6));
    pen(ctx, [[x(a - 1), 690], [x(a + 6), 790], [x(a + 5), 890], [x(a + 10), HEM]], 2.6, r.line, 'end');
    if (!b.bust && side === 'front') {
      pen(ctx, [[x(a - 6), 742], [x(a - 60), 776], [x(18), 764]], 3, rgba(r.line, 0.4));
    }
  }
  if (side === 'front') pen(ctx, [[CX, 868], [CX - 1, 920], [CX, 980]], 3, rgba(r.line, 0.28));
}

/** Two-tone shading every garment gets: arms parted from the chest, folds, the chest's own form. */
export function shadeTorso(ctx: Ctx, b: BodyLook, cloth: Shape, r: Ramp, stiff = 0, side: 'front' | 'back' = 'front'): void {
  const a = armpit(b);
  const s = b.shoulder;
  inside(ctx, cloth, () => {
    fill(ctx, (p) => p.rect(CX - 420, 540, 840, 445), vertical(ctx, 560, 960, [[0, rgba(r.light, 0.4)], [0.45, rgba(r.light, 0)], [1, rgba(r.shade, 0.5)]]));
    for (const e of [-1, 1]) {
      const x = (o: number) => CX + e * o;
      // The side of the chest next to the arm, then the gap itself.
      fill(ctx, (p) => {
        p.moveTo(x(a + 2), 716);
        p.bezierCurveTo(x(a + 22), 780, x(a + 20), 880, x(a + 26), HEM);
        p.lineTo(x(a - 30), HEM);
        p.bezierCurveTo(x(a - 18), 900, x(a - 6), 840, x(a - 10), 780);
        p.closePath();
      }, r.shade);
      fill(ctx, (p) => {
        p.moveTo(x(a), 738);
        p.bezierCurveTo(x(a + 12), 800, x(a + 8), 890, x(a + 12), HEM);
        p.lineTo(x(a - 9), HEM);
        p.bezierCurveTo(x(a - 2), 890, x(a + 1), 800, x(a), 738);
      }, r.deep);
      if (side === 'back') {
        // Shoulder blade.
        if (!stiff) pen(ctx, [[x(a - 14), 690], [x(a - 40), 740], [x(a - 78), 762]], 5, rgba(r.shade, 0.9));
      } else if (b.bust) {
        // Soft shadow where the cloth falls away under the bust.
        fill(ctx, (p) => {
          p.moveTo(x(a - 6), 764);
          p.bezierCurveTo(x(a - 6), 818, x(a - 56), 846, x(24), 822);
          p.bezierCurveTo(x(a - 70), 830, x(a - 26), 808, x(a - 6), 764);
        }, r.shade);
      } else if (!stiff) pen(ctx, [[x(a - 8), 748], [x(a - 50), 772], [x(34), 766]], 5, rgba(r.shade, 0.9));
      if (!stiff) {
        pen(ctx, [[x(a + 2), 722], [x(a - 20), 700], [x(a - 34), 668]], 5, r.shade);
        pen(ctx, [[x(a + 6), 730], [x(a + 22), 704], [x(a + 26), 676]], 4, r.shade);
        pen(ctx, [[x(a + 10), 850], [x(a + 32), 862], [x(s + 4), 846]], 5, r.shade);
        pen(ctx, [[x(a - 14), 900], [x(a - 60), 918], [x(40), 912]], 5, rgba(r.shade, 0.9));
      }
      pen(ctx, [[x(a + 1), 712], [x(a + 8), 790], [x(a + 5), 890], [x(a + 10), HEM]], 2.8, r.line, 'end');
    }
  });
}
