/** Tops and the armor that shows on a bust. Every piece is cut from the body's own outline. */
import type { CharacterData, PartId } from '../../core/types';
import { HEM, armpit, bodySurface, seeBody, shadeTorso, shoulderAt, torso, type BodyLook } from './body';
import { CX, clothRamp, ellipse, fill, inside, pen, poly, rgba, stroke, vertical, type Ctx, type Pt, type Ramp, type Shape } from './kit';
import { drawBodySkin } from './skin';
import { Seen, curve, onto, type Surface, type View } from './space';

type Draw = (ctx: Ctx, c: CharacterData, b: BodyLook) => void;

/** A garment, drawn flat from ahead and from behind and wrapped around the body. */
interface Garment {
  /** How far it stands off the skin. */
  grow: number;
  front: Draw;
  back: Draw;
}

const tint = (c: CharacterData, id: string): Ramp => clothRamp(c.tints[id]!);
const X = (s: number, o: number) => CX + s * o;
/** Past the side of any body: the wrap folds it to the edge. */
const OUT = 420;

function garment(ctx: Ctx, b: BodyLook, shape: Shape, r: Ramp, stiff = 0, side: 'front' | 'back' = 'front'): void {
  // The side seam first, so no gap shows where front and back meet.
  for (const s of [-1, 1]) fill(ctx, poly([[X(s, b.shoulder * 0.9), 640], [X(s, OUT), 640], [X(s, OUT), HEM], [X(s, b.shoulder * 0.9), HEM]]), r.base);
  fill(ctx, shape, r.base);
  shadeTorso(ctx, b, shape, r, stiff, side);
  stroke(ctx, shape, r.line, 2.2);
}

/** A solid piece: fill, inner shading, outline. */
function piece(ctx: Ctx, shape: Shape, r: Ramp, inner?: () => void, width = 2.2): void {
  fill(ctx, shape, r.base);
  if (inner) inside(ctx, shape, inner);
  stroke(ctx, shape, r.line, width);
}

function button(ctx: Ctx, x: number, y: number, r: Ramp, size = 7): void {
  fill(ctx, ellipse(x, y + 2, size, size), r.deep);
  fill(ctx, ellipse(x, y, size, size), r.base);
  stroke(ctx, ellipse(x, y, size, size), r.line, 2);
  fill(ctx, ellipse(x - size * 0.3, y - size * 0.3, size * 0.25, size * 0.25), r.light);
}

/** Crew-neck shirt with a ribbed collar. */
const tee: Draw = (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  const trim = tint(c, 'outfitSecondary');
  const open = b.neck + 26;
  garment(ctx, b, torso(b, open, 632), r);
  const y = shoulderAt(b, open) - 2;
  const band = (grow: number): Shape => (p) => {
    p.moveTo(CX - open - 60, y);
    p.lineTo(CX - open - grow, y);
    p.bezierCurveTo(CX - open * 0.72 - grow, 632 + grow * 1.6, CX + open * 0.72 + grow, 632 + grow * 1.6, CX + open + grow, y);
    p.lineTo(CX + open + 60, y);
  };
  ctx.lineCap = 'butt';
  stroke(ctx, band(4), trim.line, 17);
  stroke(ctx, band(4), trim.base, 12);
  stroke(ctx, band(8), trim.shade, 4);
  ctx.lineCap = 'round';
};

/** Tailored jacket over a collared shirt. */
const jacket: Draw = (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  const shirt = tint(c, 'outfitSecondary');
  const n = b.neck;
  // Only the middle shows; at the sides it would shine through the jacket's seam.
  inside(ctx, (p) => p.rect(CX - n - 60, 500, 2 * n + 120, HEM - 500), () => garment(ctx, b, torso(b, n + 10, 620), shirt, 1));
  pen(ctx, [[CX + 2, 612], [CX + 4, 720], [CX, 880]], 3, shirt.line);
  for (const y of [668, 732, 796]) button(ctx, CX + 13, y, shirt, 5);
  const front: Shape = (p) => {
    for (const s of [-1, 1]) {
      p.moveTo(X(s, n + 8), 540);
      p.lineTo(X(s, OUT), 540);
      p.lineTo(X(s, OUT), HEM);
      p.lineTo(X(s, 2), HEM);
      p.bezierCurveTo(X(s, 4), 930, X(s, 6), 900, X(s, 14), 858);
      p.bezierCurveTo(X(s, 34), 760, X(s, n + 14), 640, X(s, n + 8), 540);
      p.closePath();
    }
  };
  garment(ctx, b, front, r);
  for (const s of [-1, 1]) {
    const lapel: Shape = poly([[X(s, n + 4), 544], [X(s, n + 48), 612], [X(s, n + 72), 656], [X(s, n + 46), 668], [X(s, n + 62), 690], [X(s, 12), 866], [X(s, 26), 760], [X(s, n + 2), 640]]);
    piece(ctx, lapel, r, () => {
      fill(ctx, poly([[X(s, n + 4), 544], [X(s, n + 22), 660], [X(s, 12), 866], [X(s, 0), 700]]), rgba(r.shade, 0.9));
    });
    pen(ctx, [[X(s, n + 72), 656], [X(s, n + 46), 668]], 3, r.line);
    // Shirt collar over the lapel.
    const collar: Shape = poly([[X(s, n - 3), 522], [X(s, n + 26), 568], [X(s, n + 16), 622], [X(s, 20), 634], [X(s, 4), 604]]);
    piece(ctx, collar, shirt, () => fill(ctx, poly([[X(s, n - 6), 520], [X(s, 4), 604], [X(s, 20), 634], [X(s, 26), 604]]), shirt.shade));
  }
  button(ctx, CX + 6, 884, r, 9);
};

/** Wrapped robe with wide bands. */
const robe: Draw = (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  const trim = tint(c, 'outfitSecondary');
  const n = b.neck;
  garment(ctx, b, torso(b, n + 16, 700), r);
  const band = (s: number): Shape => (p) => {
    p.moveTo(X(s, n + 2), 540);
    p.bezierCurveTo(X(s, n + 8), 620, X(s, 30), 690, X(s, -58), 860);
    p.lineTo(X(s, -20), 878);
    p.bezierCurveTo(X(s, 70), 720, X(s, n + 52), 640, X(s, n + 38), 556);
    p.closePath();
  };
  for (const s of [1, -1]) {
    piece(ctx, band(s), trim, () => {
      fill(ctx, (p) => {
        p.moveTo(X(s, n + 2), 540);
        p.bezierCurveTo(X(s, n + 8), 620, X(s, 30), 690, X(s, -58), 860);
        p.lineTo(X(s, -46), 866);
        p.bezierCurveTo(X(s, 48), 696, X(s, n + 24), 630, X(s, n + 16), 546);
      }, trim.shade);
    });
  }
  drawSash(ctx, trim);
};

function drawSash(ctx: Ctx, trim: Ramp): void {
  const sash: Shape = (p) => {
    p.moveTo(CX - OUT, 850);
    p.lineTo(CX - 150, 862);
    p.quadraticCurveTo(CX, 878, CX + 150, 862);
    p.lineTo(CX + OUT, 850);
    p.lineTo(CX + OUT, HEM);
    p.lineTo(CX - OUT, HEM);
    p.closePath();
  };
  piece(ctx, sash, trim, () => {
    fill(ctx, (p) => p.rect(CX - OUT, 925, 2 * OUT, 60), trim.shade);
    for (const y of [890, 915, 942]) pen(ctx, [[CX - 190, y - 10], [CX, y + 6], [CX + 190, y - 10]], 2.6, trim.deep);
  });
}

/** Quilted jacket with a stand-up collar and shoulder pads. */
const padded: Draw = (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  const trim = tint(c, 'outfitSecondary');
  const shape = torso(b, b.neck + 14, 610);
  garment(ctx, b, shape, r, 0.5);
  quilt(ctx, b, shape, r);
  pen(ctx, [[CX, 600], [CX + 1, 800], [CX, 990]], 5, r.line, 'end');
  shoulderPads(ctx, b, trim);
  for (const s of [-1, 1]) {
    const collar: Shape = poly([[X(s, b.neck + 6), 496], [X(s, b.neck + 24), 580], [X(s, 0), 636], [X(s, 0), 578]]);
    piece(ctx, collar, trim, () => fill(ctx, poly([[X(s, b.neck + 20), 570], [X(s, 0), 616], [X(s, 0), 640], [X(s, b.neck + 24), 590]]), trim.shade));
  }
};

function quilt(ctx: Ctx, b: BodyLook, shape: Shape, r: Ramp): void {
  inside(ctx, shape, () => {
    for (let y = 650; y < 980; y += 58) {
      pen(ctx, [[CX - b.shoulder - 40, y - 6], [CX - 90, y + 14], [CX, y + 4], [CX + 90, y + 14], [CX + b.shoulder + 40, y - 6]], 3, r.line);
      for (let i = -4; i <= 4; i++) pen(ctx, [[CX + i * 46, y + 14], [CX + i * 48, y + 28]], 4, rgba(r.light, 0.8));
    }
  });
}

function shoulderPads(ctx: Ctx, b: BodyLook, trim: Ramp): void {
  for (const s of [-1, 1]) {
    const pad: Shape = poly([[X(s, b.shoulder - 74), 578], [X(s, OUT), 578], [X(s, OUT), 700], [X(s, b.shoulder - 40), 704], [X(s, b.shoulder - 66), 680]]);
    piece(ctx, pad, trim, () => {
      fill(ctx, (p) => p.rect(CX - OUT, 672, 2 * OUT, 60), trim.shade);
      pen(ctx, [[X(s, b.shoulder - 64), 632], [X(s, b.shoulder - 20), 634], [X(s, b.shoulder + 24), 642]], 3, trim.line);
    });
  }
}

/** Field jacket: collar, button strip, chest pockets, epaulettes. */
const field: Draw = (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  garment(ctx, b, torso(b, b.neck + 12, 624), r);
  const strip: Shape = poly([[CX - 17, 612], [CX + 17, 612], [CX + 19, 985], [CX - 19, 985]]);
  piece(ctx, strip, r, () => fill(ctx, (p) => p.rect(CX + 5, 600, 20, 390), r.shade));
  for (const y of [664, 748, 832, 916]) button(ctx, CX, y, r, 7.5);
  const a = armpit(b);
  for (const s of [-1, 1]) {
    const x0 = X(s, 40);
    const x1 = X(s, a - 20);
    const pocket: Shape = poly([[x0, 712], [x1, 706], [x1, 806], [(x0 + x1) / 2, 822], [x0, 812]]);
    piece(ctx, pocket, r, () => fill(ctx, (p) => p.rect(CX - OUT, 786, 2 * OUT, 60), r.shade));
    piece(ctx, poly([[x0 - s * 4, 700], [x1 + s * 4, 694], [x1 + s * 4, 726], [(x0 + x1) / 2, 746], [x0 - s * 4, 732]]), r, () => fill(ctx, (p) => p.rect(CX - OUT, 730, 2 * OUT, 30), r.shade));
    button(ctx, (x0 + x1) / 2, 730, r, 5.5);
    piece(ctx, poly([[X(s, b.neck + 54), 566], [X(s, b.shoulder - 22), 584], [X(s, b.shoulder - 6), 608], [X(s, b.neck + 50), 588]]), r);
    const collar: Shape = poly([[X(s, b.neck), 510], [X(s, b.neck + 38), 580], [X(s, b.neck + 24), 652], [X(s, 6), 616], [X(s, 20), 584]]);
    piece(ctx, collar, r, () => fill(ctx, poly([[X(s, b.neck - 2), 508], [X(s, 6), 616], [X(s, 28), 628], [X(s, b.neck + 10), 570]]), r.shade));
  }
};

/** Folded collar seen from behind, `drop` deep. */
function backCollar(ctx: Ctx, b: BodyLook, r: Ramp, drop: number, top = 510): void {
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

const BACKS: Record<PartId, Draw> = {
  'top.tee': (ctx, c, b) => {
    const trim = tint(c, 'outfitSecondary');
    const open = b.neck + 26;
    garment(ctx, b, torso(b, open, 574), tint(c, 'outfitPrimary'), 0, 'back');
    const y = shoulderAt(b, open) - 2;
    const band: Shape = (p) => { p.moveTo(CX - open - 60, y); p.lineTo(CX - open - 4, y); p.quadraticCurveTo(CX, y + 14, CX + open + 4, y); p.lineTo(CX + open + 60, y); };
    ctx.lineCap = 'butt';
    stroke(ctx, band, trim.line, 16);
    stroke(ctx, band, trim.base, 12);
  },
  'top.jacket': (ctx, c, b) => {
    const r = tint(c, 'outfitPrimary');
    garment(ctx, b, torso(b, b.neck + 8, 560), r, 0, 'back');
    pen(ctx, [[CX, 590], [CX + 2, 760], [CX, 990]], 2.8, r.line);
    backCollar(ctx, b, tint(c, 'outfitSecondary'), -8);
    backCollar(ctx, b, r, 24, 532);
  },
  'top.robe': (ctx, c, b) => {
    const trim = tint(c, 'outfitSecondary');
    garment(ctx, b, torso(b, b.neck + 12, 570), tint(c, 'outfitPrimary'), 0, 'back');
    backCollar(ctx, b, trim, 12, 536);
    drawSash(ctx, trim);
  },
  'top.padded': (ctx, c, b) => {
    const r = tint(c, 'outfitPrimary');
    const trim = tint(c, 'outfitSecondary');
    const shape = torso(b, b.neck + 14, 570);
    garment(ctx, b, shape, r, 0.5, 'back');
    quilt(ctx, b, shape, r);
    shoulderPads(ctx, b, trim);
    backCollar(ctx, b, trim, 10, 498);
  },
  'top.field': (ctx, c, b) => {
    const r = tint(c, 'outfitPrimary');
    garment(ctx, b, torso(b, b.neck + 8, 560), r, 0, 'back');
    pen(ctx, [[CX - b.shoulder, 668], [CX, 690], [CX + b.shoulder, 668]], 3, r.line);
    for (const s of [-1, 1]) {
      pen(ctx, [[X(s, 60), 688], [X(s, 64), 830], [X(s, 58), 990]], 3, r.shade);
      piece(ctx, poly([[X(s, b.neck + 54), 572], [X(s, b.shoulder - 14), 592], [X(s, b.shoulder), 614], [X(s, b.neck + 50), 594]]), r);
    }
    backCollar(ctx, b, r, 26);
  },
};

const garmentOf = (grow: number, id: PartId, front: Draw): [PartId, Garment] => [id, { grow, front, back: BACKS[id]! }];
const TOPS: Record<PartId, Garment> = Object.fromEntries([
  garmentOf(4, 'top.tee', tee),
  garmentOf(7, 'top.jacket', jacket),
  garmentOf(9, 'top.robe', robe),
  garmentOf(13, 'top.padded', padded),
  garmentOf(8, 'top.field', field),
]);

export function drawTop(ctx: Ctx, c: CharacterData, b: BodyLook, view: View): void {
  // Always dressed, also in a top this pack has no drawing for.
  const top = TOPS[c.parts.top ?? ''] ?? TOPS['top.tee']!;
  // Over the skin and its shading, under the cloth.
  drawBodySkin(ctx, c, b, view);
  const seen = seeBody(b, view, top.grow);
  top.back(onto(ctx, seen, 'back'), c, b);
  top.front(onto(ctx, seen, 'front'), c, b);
}

// ---------------------------------------------------------------- armor

const plateShine = (ctx: Ctx, r: Ramp, y0: number, y1: number) =>
  fill(ctx, (p) => p.rect(CX - OUT, y0, 2 * OUT, y1 - y0), vertical(ctx, y0, y1, [[0, r.light], [0.35, r.base], [1, r.shade]]));

const vest = (ctx: Ctx, c: CharacterData, b: BodyLook, side: 'front' | 'back'): void => {
  const plate = tint(c, 'armor');
  const strap = tint(c, 'straps');
  const a = armpit(b);
  for (const s of [-1, 1]) {
    piece(ctx, poly([[X(s, b.neck + 32), 564], [X(s, b.neck + 76), 574], [X(s, a - 28), 690], [X(s, a - 80), 690]]), strap);
  }
  // Side straps under the arms join the two halves.
  piece(ctx, poly([[CX - OUT, 806], [CX + OUT, 806], [CX + OUT, 850], [CX - OUT, 850]]), strap);
  const carrier: Shape = (p) => {
    p.moveTo(CX - a + 40, 660);
    p.quadraticCurveTo(CX, 694, CX + a - 40, 660);
    p.bezierCurveTo(CX + a - 16, 720, CX + a - 2, 760, CX + a + 2, 800);
    p.lineTo(CX + a - 2, 985);
    p.lineTo(CX - a + 2, 985);
    p.lineTo(CX - a - 2, 800);
    p.bezierCurveTo(CX - a + 2, 760, CX - a + 16, 720, CX - a + 40, 660);
    p.closePath();
  };
  piece(ctx, carrier, strap);
  const front: Shape = (p) => {
    p.moveTo(CX - a + 58, 682);
    p.quadraticCurveTo(CX, 712, CX + a - 58, 682);
    p.lineTo(CX + a - 22, 760);
    p.lineTo(CX + a - 30, 868);
    p.quadraticCurveTo(CX, 892, CX - a + 30, 868);
    p.lineTo(CX - a + 22, 760);
    p.closePath();
  };
  if (side === 'back' || !c.piecesOff?.includes('chest.front')) piece(ctx, front, plate, () => {
    plateShine(ctx, plate, 670, 890);
    fill(ctx, poly([[CX - a, 780], [CX, 806], [CX + a, 780], [CX + a, 900], [CX - a, 900]]), rgba(plate.shade, 0.8));
    pen(ctx, [[CX - a + 30, 776], [CX, 802], [CX + a - 30, 776]], 4, plate.line);
    pen(ctx, [[CX - a + 62, 694], [CX, 722], [CX + a - 62, 694]], 5, plate.light);
  }, 2.6);
  if (side === 'back') return;
  for (const o of [-1, 0, 1]) {
    const x = CX + o * 78;
    piece(ctx, poly([[x - 32, 904], [x + 32, 904], [x + 32, 985], [x - 32, 985]]), strap, () => fill(ctx, (p) => p.rect(CX - OUT, 904, 2 * OUT, 24), strap.light));
    pen(ctx, [[x - 30, 930], [x, 932], [x + 30, 930]], 3, strap.line);
  }
};

const caps = (ctx: Ctx, c: CharacterData, b: BodyLook, side: 'front' | 'back'): void => {
  const r = tint(c, 'armor');
  for (const s of [-1, 1]) {
    // From ahead, the character's own left is on the viewer's right.
    if (c.piecesOff?.includes(s > 0 === (side === 'front') ? 'shoulders.left' : 'shoulders.right')) continue;
    const lower: Shape = poly([[X(s, b.shoulder - 46), 670], [X(s, OUT), 672], [X(s, OUT), 756], [X(s, b.shoulder - 6), 760], [X(s, b.shoulder - 40), 746]]);
    piece(ctx, lower, r, () => fill(ctx, (p) => p.rect(CX - OUT, 660, 2 * OUT, 44), r.deep), 3.2);
    const upper: Shape = poly([[X(s, b.shoulder - 66), 590], [X(s, b.shoulder - 40), 578], [X(s, OUT), 578], [X(s, OUT), 698], [X(s, b.shoulder - 10), 702], [X(s, b.shoulder - 58), 684]]);
    piece(ctx, upper, r, () => {
      plateShine(ctx, r, 570, 704);
      pen(ctx, [[X(s, b.shoulder - 58), 600], [X(s, b.shoulder), 592], [X(s, b.shoulder + 28), 640]], 6, r.light);
    }, 2.6);
  }
};

/** The pack's own shape, a rounded box behind the shoulders. */
const packShape = (b: BodyLook): Surface => {
  const w = b.shoulder - 44;
  const depth = curve([[498, -120], [530, -190], [640, -212], [860, -214], [904, -190]]);
  return { half: curve([[498, w - 60], [512, w - 22], [548, w], [860, w], [900, w - 20]]), front: () => -84, back: depth, mid: () => -140 };
};

export function drawArmor(ctx: Ctx, c: CharacterData, b: BodyLook, view: View): void {
  const over = seeBody(b, view, 16);
  for (const side of ['back', 'front'] as const) {
    const on = onto(ctx, over, side);
    if (side === 'front' && c.parts.back === 'back.pack' && c.parts.chest !== 'chest.soldier') {
      const strap = tint(c, 'straps');
      for (const s of [-1, 1]) {
        const a = armpit(b);
        const band: Pt[] = [[X(s, b.neck + 48), 562], [X(s, b.neck + 86), 572], [X(s, a - 2), 700], [X(s, a + 4), 830], [X(s, a - 30), 836], [X(s, a - 42), 706]];
        piece(on, poly(band), strap, () => fill(on, (p) => p.rect(CX - OUT, 716, 2 * OUT, 26), strap.light));
      }
    }
    if (c.parts.chest === 'chest.soldier') vest(on, c, b, side);
  }
  if (c.parts.shoulders === 'shoulders.soldier') {
    // Caps stand out from the arms only.
    const base = bodySurface(b, 16);
    const wide = new Seen({ ...base, half: (y) => base.half(y) + 14 }, view);
    for (const side of ['back', 'front'] as const) caps(onto(ctx, wide, side), c, b, side);
  }
}

/** The backpack. Call it before the body, or after it when seen from behind. */
export function drawBackItem(ctx: Ctx, c: CharacterData, b: BodyLook, view: View): void {
  if (c.parts.back !== 'back.pack') return;
  const r = tint(c, 'straps');
  const seen = new Seen(packShape(b), view);
  const outline = poly(seen.outline(498, 902, 5));
  piece(ctx, outline, r, () => {
    const on = onto(ctx, seen, 'back');
    fill(on, (p) => p.rect(CX - OUT, 800, 2 * OUT, 120), r.shade);
    piece(on, poly([[CX - OUT, 480], [CX + OUT, 480], [CX + OUT, 610], [CX + 60, 632], [CX - 60, 632], [CX - OUT, 610]]), r);
    piece(on, poly([[CX - 96, 700], [CX + 96, 700], [CX + 88, 850], [CX - 88, 850]]), r, () => fill(on, (p) => p.rect(CX - 120, 700, 240, 26), r.light));
    for (const s of [-1, 1]) piece(on, poly([[X(s, 56), 600], [X(s, 74), 600], [X(s, 74), 668], [X(s, 56), 668]]), r);
  });
}
