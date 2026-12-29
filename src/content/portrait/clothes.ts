/** Tops and the armor that shows on a bust. Every piece is cut from the body's own outline. */
import type { CharacterData, PartId } from '../../core/types';
import { armpit, shadeTorso, torso, type BodyLook } from './body';
import { CX, clothRamp, ellipse, fill, inside, pen, poly, rgba, stroke, vertical, type Ctx, type Pt, type Ramp, type Shape } from './kit';

type Draw = (ctx: Ctx, c: CharacterData, b: BodyLook) => void;

const tint = (c: CharacterData, id: string): Ramp => clothRamp(c.tints[id]!);
const X = (s: number, o: number) => CX + s * o;

function garment(ctx: Ctx, b: BodyLook, shape: Shape, r: Ramp, stiff = 0): void {
  fill(ctx, shape, r.base);
  shadeTorso(ctx, b, shape, r, stiff);
  stroke(ctx, shape, r.line, 2.8);
}

/** A solid piece: fill, inner shading, outline. */
function piece(ctx: Ctx, shape: Shape, r: Ramp, inner?: () => void, width = 2.8): void {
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
  garment(ctx, b, torso(b, 3, open, 632), r);
  const y = 553 + (open - b.neck) * 0.28;
  const band = (grow: number): Shape => (p) => {
    p.moveTo(CX - open - grow, y);
    p.bezierCurveTo(CX - open * 0.72 - grow, 632 + grow * 1.6, CX + open * 0.72 + grow, 632 + grow * 1.6, CX + open + grow, y);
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
  garment(ctx, b, torso(b, 0, n + 10, 620), shirt, 1);
  pen(ctx, [[CX + 2, 612], [CX + 4, 720], [CX, 880]], 3, shirt.line);
  for (const y of [668, 732, 796]) button(ctx, CX + 13, y, shirt, 5);
  const front: Shape = (p) => {
    for (const s of [-1, 1]) {
      p.moveTo(X(s, n + 8), 540);
      p.bezierCurveTo(X(s, n + 34), 566, X(s, b.shoulder - 66), 574, X(s, b.shoulder - 26), 600);
      p.bezierCurveTo(X(s, b.shoulder + 10), 622, X(s, b.shoulder + 20), 668, X(s, b.shoulder + 24), 730);
      p.bezierCurveTo(X(s, b.shoulder + 33), 810, X(s, b.shoulder + 30), 900, X(s, b.shoulder + 26), 980);
      p.lineTo(X(s, 2), 980);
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
  garment(ctx, b, torso(b, 8, n + 16, 700), r);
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
  const sash: Shape = (p) => {
    const w = armpit(b) + 2;
    p.moveTo(CX - w, 862);
    p.quadraticCurveTo(CX, 886, CX + w, 862);
    p.lineTo(CX + w + 6, 980);
    p.lineTo(CX - w - 6, 980);
    p.closePath();
  };
  piece(ctx, sash, trim, () => {
    fill(ctx, (p) => p.rect(0, 925, 900, 60), trim.shade);
    for (const y of [890, 915, 942]) pen(ctx, [[CX - 150, y - 10], [CX, y + 6], [CX + 150, y - 10]], 3, trim.deep);
  });
};

/** Quilted jacket with a stand-up collar and shoulder pads. */
const padded: Draw = (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  const trim = tint(c, 'outfitSecondary');
  const shape = torso(b, 8, b.neck + 14, 610);
  garment(ctx, b, shape, r, 0.5);
  inside(ctx, shape, () => {
    for (let y = 650; y < 980; y += 58) {
      pen(ctx, [[CX - b.shoulder - 40, y - 6], [CX - 90, y + 14], [CX, y + 4], [CX + 90, y + 14], [CX + b.shoulder + 40, y - 6]], 4, r.line);
      for (let i = -5; i <= 5; i++) pen(ctx, [[CX + i * 46, y + 14], [CX + i * 48, y + 28]], 5, rgba(r.light, 0.8));
    }
  });
  pen(ctx, [[CX, 600], [CX + 1, 800], [CX, 990]], 6, r.line, 'end');
  for (const s of [-1, 1]) {
    const pad: Shape = (p) => {
      p.moveTo(X(s, b.shoulder - 74), 578);
      p.bezierCurveTo(X(s, b.shoulder - 10), 566, X(s, b.shoulder + 36), 614, X(s, b.shoulder + 34), 700);
      p.bezierCurveTo(X(s, b.shoulder + 6), 716, X(s, b.shoulder - 44), 704, X(s, b.shoulder - 66), 680);
      p.closePath();
    };
    piece(ctx, pad, trim, () => {
      fill(ctx, (p) => p.rect(0, 672, 900, 60), trim.shade);
      pen(ctx, [[X(s, b.shoulder - 64), 632], [X(s, b.shoulder), 636], [X(s, b.shoulder + 34), 652]], 4, trim.line);
    });
    const collar: Shape = poly([[X(s, b.neck + 6), 496], [X(s, b.neck + 24), 580], [X(s, 0), 636], [X(s, 0), 578]]);
    piece(ctx, collar, trim, () => fill(ctx, poly([[X(s, b.neck + 20), 570], [X(s, 0), 616], [X(s, 0), 640], [X(s, b.neck + 24), 590]]), trim.shade));
  }
};

/** Field jacket: collar, button strip, chest pockets, epaulettes. */
const field: Draw = (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  garment(ctx, b, torso(b, 4, b.neck + 12, 624), r);
  const strip: Shape = poly([[CX - 17, 612], [CX + 17, 612], [CX + 19, 985], [CX - 19, 985]]);
  piece(ctx, strip, r, () => fill(ctx, (p) => p.rect(CX + 5, 600, 20, 390), r.shade));
  for (const y of [664, 748, 832, 916]) button(ctx, CX, y, r, 7.5);
  const a = armpit(b);
  for (const s of [-1, 1]) {
    const x0 = X(s, 40);
    const x1 = X(s, a - 20);
    const pocket: Shape = poly([[x0, 712], [x1, 706], [x1, 806], [(x0 + x1) / 2, 822], [x0, 812]]);
    piece(ctx, pocket, r, () => fill(ctx, (p) => p.rect(0, 786, 900, 60), r.shade));
    piece(ctx, poly([[x0 - s * 4, 700], [x1 + s * 4, 694], [x1 + s * 4, 726], [(x0 + x1) / 2, 746], [x0 - s * 4, 732]]), r, () => fill(ctx, (p) => p.rect(0, 730, 900, 30), r.shade));
    button(ctx, (x0 + x1) / 2, 730, r, 5.5);
    piece(ctx, poly([[X(s, b.neck + 54), 566], [X(s, b.shoulder - 22), 584], [X(s, b.shoulder - 6), 608], [X(s, b.neck + 50), 588]]), r);
    const collar: Shape = poly([[X(s, b.neck), 510], [X(s, b.neck + 38), 580], [X(s, b.neck + 24), 652], [X(s, 6), 616], [X(s, 20), 584]]);
    piece(ctx, collar, r, () => fill(ctx, poly([[X(s, b.neck - 2), 508], [X(s, 6), 616], [X(s, 28), 628], [X(s, b.neck + 10), 570]]), r.shade));
  }
};

const TOPS: Record<PartId, Draw> = { 'top.tee': tee, 'top.jacket': jacket, 'top.robe': robe, 'top.padded': padded, 'top.field': field };

export function drawTop(ctx: Ctx, c: CharacterData, b: BodyLook): void {
  // Always dressed, also in a top this pack has no drawing for.
  (TOPS[c.parts.top ?? ''] ?? tee)(ctx, c, b);
}

// ---------------------------------------------------------------- armor

const plateShine = (ctx: Ctx, r: Ramp, y0: number, y1: number) =>
  fill(ctx, (p) => p.rect(0, y0, 900, y1 - y0), vertical(ctx, y0, y1, [[0, r.light], [0.35, r.base], [1, r.shade]]));

const vest: Draw = (ctx, c, b) => {
  const plate = tint(c, 'armor');
  const strap = tint(c, 'straps');
  const a = armpit(b);
  for (const s of [-1, 1]) {
    piece(ctx, poly([[X(s, b.neck + 32), 564], [X(s, b.neck + 76), 574], [X(s, a - 28), 690], [X(s, a - 80), 690]]), strap);
  }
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
  if (!c.piecesOff?.includes('chest.front')) piece(ctx, front, plate, () => {
    plateShine(ctx, plate, 670, 890);
    fill(ctx, poly([[CX - a, 780], [CX, 806], [CX + a, 780], [CX + a, 900], [CX - a, 900]]), rgba(plate.shade, 0.8));
    pen(ctx, [[CX - a + 30, 776], [CX, 802], [CX + a - 30, 776]], 4, plate.line);
    pen(ctx, [[CX - a + 62, 694], [CX, 722], [CX + a - 62, 694]], 5, plate.light);
  }, 3.2);
  for (const o of [-1, 0, 1]) {
    const x = CX + o * 78;
    piece(ctx, poly([[x - 32, 904], [x + 32, 904], [x + 32, 985], [x - 32, 985]]), strap, () => fill(ctx, (p) => p.rect(0, 904, 900, 24), strap.light));
    pen(ctx, [[x - 30, 930], [x, 932], [x + 30, 930]], 3, strap.line);
  }
};

const caps: Draw = (ctx, c, b) => {
  const r = tint(c, 'armor');
  for (const s of [-1, 1]) {
    // The character's own left is on the viewer's right.
    if (c.piecesOff?.includes(s > 0 ? 'shoulders.left' : 'shoulders.right')) continue;
    const lower: Shape = (p) => {
      p.moveTo(X(s, b.shoulder - 46), 670);
      p.lineTo(X(s, b.shoulder + 36), 672);
      p.quadraticCurveTo(X(s, b.shoulder + 42), 720, X(s, b.shoulder + 34), 752);
      p.quadraticCurveTo(X(s, b.shoulder - 4), 768, X(s, b.shoulder - 40), 746);
      p.closePath();
    };
    piece(ctx, lower, r, () => fill(ctx, (p) => p.rect(0, 660, 900, 44), r.deep), 3.2);
    const upper: Shape = (p) => {
      p.moveTo(X(s, b.shoulder - 70), 584);
      p.bezierCurveTo(X(s, b.shoulder - 10), 560, X(s, b.shoulder + 42), 604, X(s, b.shoulder + 44), 690);
      p.quadraticCurveTo(X(s, b.shoulder - 10), 712, X(s, b.shoulder - 58), 684);
      p.closePath();
    };
    piece(ctx, upper, r, () => {
      plateShine(ctx, r, 570, 704);
      pen(ctx, [[X(s, b.shoulder - 58), 600], [X(s, b.shoulder), 592], [X(s, b.shoulder + 28), 640]], 6, r.light);
    }, 3.2);
  }
};

export function drawArmor(ctx: Ctx, c: CharacterData, b: BodyLook): void {
  if (c.parts.back === 'back.pack' && c.parts.chest !== 'chest.soldier') {
    const strap = tint(c, 'straps');
    for (const s of [-1, 1]) {
      const band: Pt[] = [[X(s, b.neck + 48), 562], [X(s, b.neck + 86), 572], [X(s, armpit(b) - 2), 700], [X(s, armpit(b) + 4), 830], [X(s, armpit(b) - 30), 836], [X(s, armpit(b) - 42), 706]];
      piece(ctx, poly(band), strap, () => fill(ctx, (p) => p.rect(0, 716, 900, 26), strap.light));
    }
  }
  if (c.parts.chest === 'chest.soldier') vest(ctx, c, b);
  if (c.parts.shoulders === 'shoulders.soldier') caps(ctx, c, b);
}

/** What stands out behind the shoulders. */
export function drawBackItem(ctx: Ctx, c: CharacterData, b: BodyLook): void {
  if (c.parts.back !== 'back.pack') return;
  const r = tint(c, 'straps');
  const w = b.shoulder - 26;
  const pack: Shape = (p) => p.roundRect(CX - w, 500, w * 2, 400, 46);
  piece(ctx, pack, r, () => {
    fill(ctx, (p) => p.rect(0, 552, 900, 400), r.shade);
    pen(ctx, [[CX - w, 552], [CX, 556], [CX + w, 552]], 4, r.line);
  });
}
