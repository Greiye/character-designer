/** Neck, shoulders and chest, and the outline every garment follows. */
import type { CharacterData } from '../../core/types';
import { CX, fill, inside, pen, rgba, skinRamp, stroke, vertical, type Ctx, type Ramp, type Shape } from './kit';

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
  'body.female': { shoulder: 208, neck: 43, masc: 0, bust: true },
  'body.slim': { shoulder: 222, neck: 46, masc: 0.55, bust: false },
  'body.average': { shoulder: 246, neck: 54, masc: 0.9, bust: false },
  'body.broad': { shoulder: 280, neck: 62, masc: 1.15, bust: false },
};

export const bodyLook = (c: CharacterData): BodyLook => BODIES[c.parts.body ?? ''] ?? BODIES['body.average']!;

/** Where the arm meets the chest, from the center line. */
export const armpit = (b: BodyLook): number => b.shoulder * 0.74;

/** Shoulders, arms and chest. `open` is where the neckline starts on the shoulder, `dip` how deep it goes. */
export function torso(b: BodyLook, grow = 0, open = b.neck + 6, dip = 560): Shape {
  const s = b.shoulder + grow;
  const y = 556 - grow;
  // Height of the shoulder line at the neckline's end.
  const start = y + Math.max(0, open - b.neck) * 0.28;
  return (ctx) => {
    ctx.moveTo(CX - open, start);
    ctx.bezierCurveTo(CX - open - 24, start + 12, CX - s + 70, 582 - grow, CX - s + 30, 604 - grow * 0.6);
    ctx.bezierCurveTo(CX - s - 6, 626, CX - s - 14, 668, CX - s - 18, 730);
    ctx.bezierCurveTo(CX - s - 27, 810, CX - s - 24, 900, CX - s - 20, 980);
    ctx.lineTo(CX + s + 20, 980);
    ctx.bezierCurveTo(CX + s + 24, 900, CX + s + 27, 810, CX + s + 18, 730);
    ctx.bezierCurveTo(CX + s + 14, 668, CX + s + 6, 626, CX + s - 30, 604 - grow * 0.6);
    ctx.bezierCurveTo(CX + s - 70, 582 - grow, CX + open + 24, start + 12, CX + open, start);
    ctx.bezierCurveTo(CX + open * 0.72, dip, CX - open * 0.72, dip, CX - open, start);
    ctx.closePath();
  };
}

export function drawBody(ctx: Ctx, c: CharacterData, b: BodyLook): void {
  const skin = skinRamp(c.tints.skin!);
  const n = b.neck;
  const neck: Shape = (p) => {
    p.moveTo(CX - n, 430);
    p.lineTo(CX - n, 520);
    p.quadraticCurveTo(CX - n - 2, 552, CX - n - 34, 574);
    p.lineTo(CX + n + 34, 574);
    p.quadraticCurveTo(CX + n + 2, 552, CX + n, 520);
    p.lineTo(CX + n, 430);
  };
  const chest = torso(b);
  fill(ctx, chest, skin.base);
  stroke(ctx, chest, skin.line);
  fill(ctx, neck, skin.base);
  stroke(ctx, (p) => {
    for (const s of [-1, 1]) {
      p.moveTo(CX + s * n, 440);
      p.lineTo(CX + s * n, 520);
      p.quadraticCurveTo(CX + s * (n + 2), 548, CX + s * (n + 26), 566);
    }
  }, skin.line);
  // The head's shadow, then collarbones.
  inside(ctx, neck, () => {
    fill(ctx, (p) => {
      p.moveTo(CX - 90, 420);
      p.lineTo(CX - n - 4, 500);
      p.quadraticCurveTo(CX - 10, 552, CX + n + 4, 520);
      p.lineTo(CX + 90, 420);
    }, vertical(ctx, 480, 550, [[0, skin.deep], [1, skin.shade]]));
  });
  for (const s of [-1, 1]) {
    pen(ctx, [[CX + s * 16, 594], [CX + s * 50, 584], [CX + s * (b.shoulder - 70), 588]], 3.4, rgba(skin.line, 0.6));
    pen(ctx, [[CX + s * (n - 8), 545], [CX + s * 24, 572], [CX + s * 13, 592]], 2.6, rgba(skin.line, 0.45));
  }
}

/** Two-tone shading every garment gets: arms parted from the chest, folds, the chest's own form. */
export function shadeTorso(ctx: Ctx, b: BodyLook, cloth: Shape, r: Ramp, stiff = 0): void {
  const a = armpit(b);
  const s = b.shoulder;
  inside(ctx, cloth, () => {
    fill(ctx, (p) => p.rect(0, 540, CX * 2, 440), vertical(ctx, 560, 960, [[0, rgba(r.light, 0.55)], [0.45, rgba(r.light, 0)], [1, rgba(r.shade, 0.55)]]));
    for (const side of [-1, 1]) {
      const x = (o: number) => CX + side * o;
      // Inside of the arm, and the side of the chest next to it.
      fill(ctx, (p) => {
        p.moveTo(x(a + 2), 716);
        p.bezierCurveTo(x(a + 30), 780, x(a + 26), 880, x(a + 34), 980);
        p.lineTo(x(a - 34), 980);
        p.bezierCurveTo(x(a - 22), 900, x(a - 6), 840, x(a - 10), 780);
        p.closePath();
      }, r.shade);
      fill(ctx, (p) => {
        p.moveTo(x(a), 738);
        p.bezierCurveTo(x(a + 14), 800, x(a + 9), 890, x(a + 14), 980);
        p.lineTo(x(a - 12), 980);
        p.bezierCurveTo(x(a - 3), 890, x(a + 1), 800, x(a), 738);
      }, r.deep);
      // Outer edge of the arm.
      fill(ctx, (p) => {
        p.moveTo(x(s + 30), 640);
        p.lineTo(x(s + 6), 680);
        p.bezierCurveTo(x(s + 4), 780, x(s + 14), 880, x(s + 2), 980);
        p.lineTo(x(s + 60), 980);
      }, rgba(r.shade, side > 0 ? 0.9 : 0.5));
      if (b.bust) {
        // Soft shadow where the cloth falls away under the bust.
        fill(ctx, (p) => {
          p.moveTo(x(a - 6), 756);
          p.bezierCurveTo(x(a - 4), 822, x(a - 56), 852, x(20), 824);
          p.bezierCurveTo(x(a - 70), 834, x(a - 26), 812, x(a - 6), 756);
        }, r.shade);
        if (!stiff) pen(ctx, [[x(a - 10), 770], [x(a - 22), 808], [x(a - 58), 832]], 2.4, rgba(r.line, 0.7));
      } else if (!stiff) {
        pen(ctx, [[x(a - 8), 748], [x(a - 50), 772], [x(34), 766]], 5, rgba(r.shade, 0.9));
      }
      if (!stiff) {
        pen(ctx, [[x(a + 4), 722], [x(a - 22), 700], [x(a - 38), 668]], 6, r.shade);
        pen(ctx, [[x(a + 6), 730], [x(a + 24), 704], [x(a + 28), 676]], 5, r.shade);
        pen(ctx, [[x(a + 12), 850], [x(a + 38), 862], [x(s + 8), 846]], 6, r.shade);
        pen(ctx, [[x(a + 14), 884], [x(a + 36), 888], [x(s - 4), 880]], 4, r.shade);
        pen(ctx, [[x(a - 14), 900], [x(a - 60), 918], [x(40), 912]], 5, rgba(r.shade, 0.9));
      }
      pen(ctx, [[x(a + 1), 716], [x(a + 9), 790], [x(a + 6), 890], [x(a + 11), 985]], 3.4, r.line, 'end');
    }
  });
}
