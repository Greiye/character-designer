/** Dress tops and suit jackets, drawn from ahead and from behind. */
import type { PartId } from '../../core/types';
import { HEM, armpit, torso, type BodyLook } from './body';
import { CX, fill, inside, pen, poly, rgba, stroke, type Ctx, type Ramp, type Shape } from './kit';
import { OUT, X, backCollar, button, garment, piece, tint, type Draw, type Garment } from './sewing';
import { bareArmed, SUMMER_TOPS, both, sleeveless, sleevelessEdges, swimBand, type Side } from './summer';

/** Folds from the bust to the waist. */
function gathers(ctx: Ctx, b: BodyLook, r: Ramp): void {
  const a = armpit(b);
  for (const s of [-1, 1]) {
    pen(ctx, [[X(s, a - 4), 800], [X(s, a - 40), 826], [X(s, a - 78), 830]], 3.4, r.shade);
    pen(ctx, [[X(s, a * 0.5), 860], [X(s, a * 0.44), 920], [X(s, a * 0.5), HEM]], 3, r.shade);
  }
}

const camisole = (side: Side): Draw => (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  const dip = side === 'front' ? 772 : 690;
  const shape = sleeveless(b, 30, dip);
  bareArmed(ctx, b, shape, r, side);
  inside(ctx, shape, () => {
    const edges = sleevelessEdges(b, 30, dip);
    stroke(ctx, edges, r.line, 13);
    stroke(ctx, edges, r.light, 10);
  });
  stroke(ctx, shape, r.line, 2.2);
  gathers(ctx, b, r);
};

/** Straight across the chest, on two straps that meet behind the neck. */
const halter = (side: Side): Draw => (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  const a = armpit(b) + 4;
  const top = side === 'front' ? 716 : 772;
  if (b.bust && side === 'front') swimBand(ctx, b, r, side);
  const strap = (s: number): Shape => side === 'front'
    ? poly([[X(s, b.neck + 2), 536], [X(s, b.neck + 32), 562], [X(s, a * 0.72), top + 8], [X(s, a * 0.42), top + 8]])
    : poly([[X(s, 0), 548], [X(s, b.neck + 40), 548], [X(s, b.neck + 34), 572], [X(s, 0), 578]]);
  for (const s of [-1, 1]) piece(ctx, strap(s), r, () => fill(ctx, (p) => p.rect(CX - OUT, top - 26, 2 * OUT, 40), r.shade));
  const cloth: Shape = (p) => {
    p.moveTo(CX - a - 6, top + 14);
    p.quadraticCurveTo(CX - a * 0.5, top - 10, CX, top + 4);
    p.quadraticCurveTo(CX + a * 0.5, top - 10, CX + a + 6, top + 14);
    p.bezierCurveTo(CX + a + 9, 820, CX + a + 4, 890, CX + a + 10, HEM);
    p.lineTo(CX - a - 10, HEM);
    p.bezierCurveTo(CX - a - 4, 890, CX - a - 9, 820, CX - a - 6, top + 14);
    p.closePath();
  };
  garment(ctx, b, cloth, r, 0, side, 640);
  pen(ctx, [[CX - a - 2, top + 34], [CX - a * 0.5, top + 14], [CX, top + 22], [CX + a * 0.5, top + 14], [CX + a + 2, top + 34]], 2.6, rgba(r.line, 0.75));
  gathers(ctx, b, r);
};

interface Cut {
  /** Notched lapels in the jacket's own cloth, or a satin shawl collar. */
  notch: boolean;
  /** Where the fronts meet. */
  close: number;
}

/** The jacket from ahead; `shirtFront` draws what lies on the shirt, under the lapels. */
const tailored = (o: Cut, shirtFront: Draw): Draw => (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  const shirt = tint(c, 'outfitSecondary');
  const satin = o.notch ? r : tint(c, 'accent');
  const n = b.neck;
  inside(ctx, (p) => p.rect(CX - n - 60, 500, 2 * n + 120, HEM - 500), () => garment(ctx, b, torso(b, n + 10, 620), shirt, 1));
  shirtFront(ctx, c, b);
  const front: Shape = (p) => {
    for (const s of [-1, 1]) {
      p.moveTo(X(s, n + 8), 540);
      p.lineTo(X(s, OUT), 540);
      p.lineTo(X(s, OUT), HEM);
      p.lineTo(X(s, -1), HEM);
      p.lineTo(X(s, 0), o.close);
      p.bezierCurveTo(X(s, 22), o.close - 90, X(s, n + 16), 660, X(s, n + 8), 540);
      p.closePath();
    }
  };
  garment(ctx, b, front, r);
  for (const s of [-1, 1]) {
    const lapel: Shape = o.notch
      ? poly([[X(s, n + 4), 544], [X(s, n + 50), 600], [X(s, n + 80), 668], [X(s, n + 50), 682], [X(s, n + 78), 706], [X(s, n + 40), 800], [X(s, 0), o.close], [X(s, 24), o.close - 110], [X(s, n + 4), 650]])
      : (p) => {
        p.moveTo(X(s, n + 4), 544);
        p.lineTo(X(s, n + 46), 590);
        p.bezierCurveTo(X(s, n + 92), 680, X(s, n + 56), 790, X(s, 0), o.close + 6);
        p.lineTo(X(s, 0), o.close - 14);
        p.bezierCurveTo(X(s, 26), o.close - 110, X(s, n + 8), 690, X(s, n + 4), 544);
        p.closePath();
      };
    piece(ctx, lapel, satin, () => {
      if (o.notch) return fill(ctx, poly([[X(s, n + 4), 544], [X(s, n + 22), 670], [X(s, 0), o.close], [X(s, 0), 700]]), rgba(r.shade, 0.9));
      pen(ctx, [[X(s, n + 34), 610], [X(s, n + 48), 700], [X(s, 34), o.close - 70]], 9, satin.light);
    });
    if (o.notch) pen(ctx, [[X(s, n + 80), 668], [X(s, n + 50), 682], [X(s, n + 12), 640]], 2.6, r.line);
    const collar = poly([[X(s, n - 3), 520], [X(s, n + 24), 566], [X(s, n + 14), 620], [X(s, 26), 632], [X(s, 6), 600]]);
    piece(ctx, collar, shirt, () => fill(ctx, poly([[X(s, n - 6), 518], [X(s, 6), 600], [X(s, 26), 632], [X(s, 30), 604]]), shirt.shade));
  }
  const a = armpit(b);
  const pocket = poly([[CX + a - 78, 764], [CX + a - 18, 752], [CX + a - 16, 770], [CX + a - 76, 782]]);
  piece(ctx, pocket, o.notch ? r : shirt);
  pen(ctx, [[CX, o.close + 4], [CX - 2, HEM]], 3, r.line, 'end');
  button(ctx, CX + 10, o.close + 14, satin, 9);
};

const back: Draw = (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  garment(ctx, b, torso(b, b.neck + 8, 560), r, 0, 'back');
  pen(ctx, [[CX, 590], [CX + 2, 780], [CX, HEM]], 2.8, r.line);
  for (const s of [-1, 1]) pen(ctx, [[X(s, armpit(b) - 6), 720], [X(s, 78), 820], [X(s, 70), HEM]], 2.6, r.shade);
  backCollar(ctx, b, tint(c, 'outfitSecondary'), -8);
};

const suit = (side: Side): Draw => (ctx, c, b) => {
  if (side === 'back') {
    back(ctx, c, b);
    return backCollar(ctx, b, tint(c, 'outfitPrimary'), 24, 532);
  }
  tailored({ notch: true, close: 874 }, () => {
    const tie = tint(c, 'accent');
    piece(ctx, poly([[CX - 12, 634], [CX + 12, 634], [CX + 31, 812], [CX, 880], [CX - 31, 812]]), tie, () => {
      for (let y = 660; y < 880; y += 44) pen(ctx, [[CX - 40, y + 30], [CX, y + 8], [CX + 40, y - 14]], 7, tie.light);
      fill(ctx, (p) => p.rect(CX - 40, 630, 80, 18), tie.shade);
    });
    piece(ctx, poly([[CX - 22, 598], [CX + 22, 598], [CX + 13, 638], [CX - 13, 638]]), tie, () => fill(ctx, poly([[CX + 4, 590], [CX + 30, 590], [CX + 30, 650], [CX + 4, 650]]), tie.shade));
  })(ctx, c, b);
};

const tuxedo = (side: Side): Draw => (ctx, c, b) => {
  const bow = tint(c, 'accent');
  if (side === 'back') {
    back(ctx, c, b);
    return backCollar(ctx, b, bow, 24, 532);
  }
  const shirt = tint(c, 'outfitSecondary');
  tailored({ notch: false, close: 890 }, () => {
    for (const s of [-1, 1]) for (const x of [16, 27, 38]) pen(ctx, [[X(s, x), 640], [X(s, x), 860]], 2.2, shirt.shade);
    for (const y of [676, 742, 808]) button(ctx, CX, y, bow, 5);
  })(ctx, c, b);
  for (const s of [-1, 1]) {
    piece(ctx, poly([[CX, 612], [X(s, 46), 590], [X(s, 54), 612], [X(s, 47), 640], [CX, 622]]), bow, () => pen(ctx, [[X(s, 8), 617], [X(s, 28), 612], [X(s, 42), 600]], 4, bow.light));
  }
  piece(ctx, poly([[CX - 10, 604], [CX + 10, 604], [CX + 10, 630], [CX - 10, 630]]), bow);
};

/** A long coat hanging open over a turtleneck, its collar up. */
const coat = (side: Side): Draw => (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  const leather = tint(c, 'outfitSecondary');
  const n = b.neck;
  if (side === 'back') {
    garment(ctx, b, torso(b, n + 8, 560), r, 0, 'back');
    pen(ctx, [[CX, 600], [CX + 2, 780], [CX, HEM]], 2.8, r.line);
    piece(ctx, poly([[CX - OUT, 918], [CX + OUT, 918], [CX + OUT, 962], [CX - OUT, 962]]), leather);
    return backCollar(ctx, b, r, 30, 476);
  }
  SUMMER_TOPS['top.sweater']!.front(ctx, { ...c, tints: { ...c.tints, outfitPrimary: c.tints.outfitSecondary! } }, b);
  const front: Shape = (p) => {
    for (const s of [-1, 1]) {
      p.moveTo(X(s, n + 12), 530);
      p.lineTo(X(s, OUT), 530);
      p.lineTo(X(s, OUT), HEM);
      p.lineTo(X(s, 46), HEM);
      p.bezierCurveTo(X(s, 48), 850, X(s, n + 18), 700, X(s, n + 12), 530);
      p.closePath();
    }
  };
  garment(ctx, b, front, r);
  for (const s of [-1, 1]) {
    const lapel = poly([[X(s, n + 8), 556], [X(s, n + 62), 590], [X(s, n + 104), 612], [X(s, n + 72), 740], [X(s, 50), 900], [X(s, n), 740]]);
    piece(ctx, lapel, leather, () => {
      fill(ctx, poly([[X(s, n + 8), 556], [X(s, n + 34), 690], [X(s, 50), 900], [X(s, 20), 720]]), leather.shade);
      pen(ctx, [[X(s, n + 80), 628], [X(s, n + 56), 726], [X(s, 66), 840]], 6, leather.light);
    });
    button(ctx, X(s, 78), 916, tint(c, 'accent'), 9);
    button(ctx, X(s, 74), 972, tint(c, 'accent'), 9);
    const collar = poly([[X(s, n + 20), 452], [X(s, n + 52), 470], [X(s, n + 60), 566], [X(s, n + 34), 616], [X(s, n + 4), 566]]);
    piece(ctx, collar, r, () => fill(ctx, poly([[X(s, n + 20), 452], [X(s, n + 30), 540], [X(s, n + 34), 616], [X(s, n - 8), 566]]), r.shade));
  }
};

export const FORMAL_TOPS: Record<PartId, Garment> = {
  'top.camisole': both(3, camisole),
  'top.halter': both(3, halter),
  'top.suit': both(8, suit, false),
  'top.tuxedo': both(8, tuxedo, false),
  'top.coat': both(10, coat, false),
};
