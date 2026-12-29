/** What every garment is put together from. All of it is drawn flat; `onto` wraps it around the body. */
import type { CharacterData } from '../../core/types';
import { HEM, shadeTorso, type BodyLook } from './body';
import { CX, clothRamp, ellipse, fill, inside, poly, stroke, type Ctx, type Ramp, type Shape } from './kit';

export type Draw = (ctx: Ctx, c: CharacterData, b: BodyLook) => void;

/** A garment, drawn flat from ahead and from behind and wrapped around the body. */
export interface Garment {
  /** How far it stands off the skin. */
  grow: number;
  /** Leaves arms or chest bare, so the skin there needs its own shading. */
  bare?: boolean;
  front: Draw;
  back: Draw;
}

export const tint = (c: CharacterData, id: string): Ramp => clothRamp(c.tints[id]!);
export const X = (s: number, o: number) => CX + s * o;
/** Past the side of any body: the wrap folds it to the edge. */
export const OUT = 420;

export function garment(ctx: Ctx, b: BodyLook, shape: Shape, r: Ramp, stiff = 0, side: 'front' | 'back' = 'front', hem = HEM): void {
  // The side seam first, so no gap shows where front and back meet. It ends with the sleeve.
  for (const s of [-1, 1]) fill(ctx, poly([[X(s, b.shoulder * 0.9), 640], [X(s, OUT), 640], [X(s, OUT), hem], [X(s, b.shoulder * 0.9), hem]]), r.base);
  fill(ctx, shape, r.base);
  shadeTorso(ctx, b, shape, r, stiff, side);
  stroke(ctx, shape, r.line, 2.2);
}

/** A solid piece: fill, inner shading, outline. */
export function piece(ctx: Ctx, shape: Shape, r: Ramp, inner?: () => void, width = 2.2): void {
  fill(ctx, shape, r.base);
  if (inner) inside(ctx, shape, inner);
  stroke(ctx, shape, r.line, width);
}

export function button(ctx: Ctx, x: number, y: number, r: Ramp, size = 7): void {
  fill(ctx, ellipse(x, y + 2, size, size), r.deep);
  fill(ctx, ellipse(x, y, size, size), r.base);
  stroke(ctx, ellipse(x, y, size, size), r.line, 2);
  fill(ctx, ellipse(x - size * 0.3, y - size * 0.3, size * 0.25, size * 0.25), r.light);
}

/** Folded collar seen from behind, `drop` deep. */
export function backCollar(ctx: Ctx, b: BodyLook, r: Ramp, drop: number, top = 510): void {
  const n = b.neck;
  const collar: Shape = (p) => {
    p.moveTo(CX - n - 30, top);
    p.quadraticCurveTo(CX, top + 8, CX + n + 30, top);
    p.lineTo(CX + n + 34, 562 + drop * 0.6);
    p.quadraticCurveTo(CX, 572 + drop, CX - n - 34, 562 + drop * 0.6);
    p.closePath();
  };
  piece(ctx, collar, r, () => {
    fill(ctx, (p) => { p.moveTo(CX - 120, 556); p.quadraticCurveTo(CX, 566 + drop * 0.6, CX + 120, 556); p.lineTo(CX + 120, 700); p.lineTo(CX - 120, 700); }, r.shade);
  });
}
