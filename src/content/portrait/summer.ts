/** Everyday and beach tops, drawn from ahead and from behind. */
import type { CharacterData, PartId } from '../../core/types';
import { HEM, armpit, shoulderAt, torso, type BodyLook } from './body';
import { CX, fill, inside, pen, poly, rgba, stroke, type Ctx, type Ramp, type Shape } from './kit';
import { OUT, X, backCollar, button, garment, piece, tint, type Draw, type Garment } from './sewing';

export type Side = 'front' | 'back';

/** Where short sleeves end. */
const SLEEVE = 806;

/** A top with short sleeves. `open` and `dip` as in `torso`; `low` is its lower edge. */
function shortSleeved(b: BodyLook, open: number, dip: number, low = HEM): Shape {
  const start = shoulderAt(b, open);
  const a = armpit(b);
  return (p) => {
    p.moveTo(CX - open, start);
    p.lineTo(CX - OUT, start);
    p.lineTo(CX - OUT, SLEEVE);
    p.lineTo(CX - a - 12, SLEEVE - 10);
    p.lineTo(CX - a - 9, low);
    p.quadraticCurveTo(CX, low + (low < HEM ? 12 : 0), CX + a + 9, low);
    p.lineTo(CX + a + 12, SLEEVE - 10);
    p.lineTo(CX + OUT, SLEEVE);
    p.lineTo(CX + OUT, start);
    p.lineTo(CX + open, start);
    p.bezierCurveTo(CX + open * 0.72, dip, CX - open * 0.72, dip, CX - open, start);
    p.closePath();
  };
}

function sleeveHems(ctx: Ctx, b: BodyLook, r: Ramp): void {
  for (const s of [-1, 1]) pen(ctx, [[X(s, armpit(b) + 14), SLEEVE - 24], [X(s, b.shoulder), SLEEVE - 17], [X(s, OUT), SLEEVE - 14]], 2.4, rgba(r.line, 0.7));
}

function shirtCollar(ctx: Ctx, b: BodyLook, r: Ramp): void {
  for (const s of [-1, 1]) {
    const flap = poly([[X(s, b.neck - 1), 516], [X(s, b.neck + 34), 576], [X(s, b.neck + 20), 642], [X(s, 5), 610], [X(s, 20), 582]]);
    piece(ctx, flap, r, () => fill(ctx, poly([[X(s, b.neck - 3), 514], [X(s, 5), 610], [X(s, 28), 622], [X(s, b.neck + 10), 572]]), r.shade));
  }
}

const shirt = (side: Side): Draw => (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  if (side === 'back') {
    garment(ctx, b, shortSleeved(b, b.neck + 8, 560), r, 0, side, SLEEVE - 12);
    pen(ctx, [[CX - b.shoulder, 660], [CX, 676], [CX + b.shoulder, 660]], 2.6, r.line);
    pen(ctx, [[CX, 678], [CX + 2, 800], [CX, 960]], 3, r.shade);
    sleeveHems(ctx, b, r);
    return backCollar(ctx, b, r, 22);
  }
  garment(ctx, b, shortSleeved(b, b.neck + 10, 622), r, 0, side, SLEEVE - 12);
  sleeveHems(ctx, b, r);
  for (const x of [-15, 15]) pen(ctx, [[CX + x, 616], [CX + x, 800], [CX + x, 990]], 2.2, rgba(r.line, 0.75), 'end');
  for (const y of [668, 748, 828, 908]) button(ctx, CX, y, r, 6);
  const [x0, x1] = [CX + 42, CX + armpit(b) - 24];
  piece(ctx, poly([[x0, 712], [x1, 708], [x1, 798], [(x0 + x1) / 2, 814], [x0, 802]]), r, () => fill(ctx, (p) => p.rect(x0, 700, x1 - x0, 28), r.light));
  pen(ctx, [[x0, 728], [(x0 + x1) / 2, 729], [x1, 725]], 2.2, r.line);
  shirtCollar(ctx, b, r);
};

/** Ribbed knit with a rolled collar. */
const sweater = (side: Side): Draw => (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  const dip = side === 'front' ? 1 : 0.2;
  const shape = torso(b, b.neck + 6, 566);
  garment(ctx, b, shape, r, 0, side);
  inside(ctx, shape, () => {
    for (let i = -7; i <= 7; i++) pen(ctx, [[CX + i * 19, 600], [CX + i * 22, 740], [CX + i * 21, 1000]], 3, rgba(r.shade, 0.95));
    // The arms have their own ribs.
    for (const s of [-1, 1]) for (const o of [22, 40]) pen(ctx, [[X(s, armpit(b) + o - 4), 690], [X(s, armpit(b) + o), 820], [X(s, armpit(b) + o), 1000]], 3, rgba(r.shade, 0.95));
  });
  const roll = (y0: number, y1: number): Shape => (p) => {
    p.moveTo(CX - OUT, y0);
    p.lineTo(CX - b.neck - 8, y0);
    p.quadraticCurveTo(CX, y0 + 34 * dip, CX + b.neck + 8, y0);
    p.lineTo(CX + OUT, y0);
    p.lineTo(CX + OUT, y1);
    p.lineTo(CX + b.neck + 14, y1);
    p.quadraticCurveTo(CX, y1 + 46 * dip, CX - b.neck - 14, y1);
    p.lineTo(CX - OUT, y1);
    p.closePath();
  };
  piece(ctx, roll(520, 560), r, () => fill(ctx, (p) => p.rect(CX - OUT, 500, 2 * OUT, 110), r.shade));
  piece(ctx, roll(490, 540), r, () => {
    for (let i = -6; i <= 6; i++) pen(ctx, [[CX + i * 9, 480], [CX + i * 9.4, 530], [CX + i * 10, 580]], 2.4, r.shade);
  });
};

const hoodie = (side: Side): Draw => (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  const cord = tint(c, 'outfitSecondary');
  const n = b.neck;
  if (side === 'back') {
    garment(ctx, b, torso(b, n + 14, 566), r, 0, side);
    // The hood hangs down between the shoulders.
    const hood: Shape = (p) => {
      p.moveTo(CX - OUT, 520);
      p.lineTo(CX - n - 30, 520);
      p.quadraticCurveTo(CX, 532, CX + n + 30, 520);
      p.lineTo(CX + OUT, 520);
      p.lineTo(CX + OUT, 566);
      p.lineTo(CX + n + 80, 576);
      p.bezierCurveTo(CX + n + 62, 650, CX + 56, 748, CX, 752);
      p.bezierCurveTo(CX - 56, 748, CX - n - 62, 650, CX - n - 80, 576);
      p.lineTo(CX - OUT, 566);
      p.closePath();
    };
    return piece(ctx, hood, r, () => {
      fill(ctx, (p) => { p.moveTo(CX - 200, 660); p.quadraticCurveTo(CX, 736, CX + 200, 660); p.lineTo(CX + 200, 780); p.lineTo(CX - 200, 780); }, r.shade);
      pen(ctx, [[CX - n - 16, 560], [CX - 4, 640], [CX, 736]], 3, r.line);
      pen(ctx, [[CX + n + 10, 566], [CX + 40, 620], [CX + 26, 690]], 4, r.shade);
    });
  }
  garment(ctx, b, torso(b, n + 16, 664), r, 0, side);
  const pocket = poly([[CX - 70, 896], [CX + 70, 896], [CX + 112, 960], [CX + 112, 1000], [CX - 112, 1000], [CX - 112, 960]]);
  piece(ctx, pocket, r);
  for (const s of [-1, 1]) {
    const hood: Shape = (p) => {
      p.moveTo(X(s, OUT), 520);
      p.lineTo(X(s, n + 4), 520);
      p.bezierCurveTo(X(s, n), 590, X(s, 30), 640, X(s, 0), 660);
      p.lineTo(X(s, 0), 716);
      p.bezierCurveTo(X(s, 60), 690, X(s, n + 54), 640, X(s, n + 62), 584);
      p.lineTo(X(s, OUT), 566);
      p.closePath();
    };
    piece(ctx, hood, r, () => fill(ctx, (p) => {
      p.moveTo(X(s, n + 4), 520);
      p.bezierCurveTo(X(s, n), 590, X(s, 30), 640, X(s, 0), 660);
      p.lineTo(X(s, 0), 684);
      p.bezierCurveTo(X(s, 44), 660, X(s, n + 22), 600, X(s, n + 26), 520);
    }, r.shade));
  }
  for (const s of [-1, 1]) {
    pen(ctx, [[X(s, 30), 690], [X(s, 38), 760], [X(s, 31), 826]], 10, cord.line, 'both');
    pen(ctx, [[X(s, 30), 690], [X(s, 38), 760], [X(s, 31), 824]], 6.5, cord.base, 'both');
    piece(ctx, poly([[X(s, 26), 818], [X(s, 37), 818], [X(s, 37), 840], [X(s, 26), 840]]), cord);
  }
};

/** A sleeveless top: straps `width` wide at the shoulder, the neckline down to `dip`. */
export function sleeveless(b: BodyLook, width: number, dip: number): Shape {
  const a = armpit(b);
  const i = b.neck + 10;
  const [y0, y1] = [shoulderAt(b, i) - 2, shoulderAt(b, i + width) - 2];
  return (p) => {
    p.moveTo(CX - i, y0);
    p.lineTo(CX - i - width, y1);
    p.bezierCurveTo(CX - i - width - 4, 660, CX - a + 26, 706, CX - a - 2, 728);
    p.bezierCurveTo(CX - a - 9, 800, CX - a - 5, 890, CX - a - 10, HEM);
    p.lineTo(CX + a + 10, HEM);
    p.bezierCurveTo(CX + a + 5, 890, CX + a + 9, 800, CX + a + 2, 728);
    p.bezierCurveTo(CX + a - 26, 706, CX + i + width + 4, 660, CX + i + width, y1);
    p.lineTo(CX + i, y0);
    p.bezierCurveTo(CX + i * 0.8, dip, CX - i * 0.8, dip, CX - i, y0);
    p.closePath();
  };
}

/** Its neckline and armholes alone. */
export function sleevelessEdges(b: BodyLook, width: number, dip: number): Shape {
  const a = armpit(b);
  const i = b.neck + 10;
  const [y0, y1] = [shoulderAt(b, i) - 2, shoulderAt(b, i + width) - 2];
  return (p) => {
    for (const s of [-1, 1]) {
      p.moveTo(X(s, i + width), y1);
      p.bezierCurveTo(X(s, i + width + 4), 660, X(s, a - 26), 706, X(s, a + 2), 728);
    }
    p.moveTo(CX + i, y0);
    p.bezierCurveTo(CX + i * 0.8, dip, CX - i * 0.8, dip, CX - i, y0);
  };
}

export function bareArmed(ctx: Ctx, b: BodyLook, shape: Shape, r: Ramp, side: Side): void {
  garment(ctx, b, shape, r, 0, side, 640);
}

const tank = (side: Side): Draw => (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  bareArmed(ctx, b, sleeveless(b, 34, side === 'front' ? 716 : 660), r, side);
  if (side === 'back') return;
  const mark = tint(c, 'outfitSecondary');
  piece(ctx, poly([[CX, 762], [CX + 38, 814], [CX, 866], [CX - 38, 814]]), mark, () => fill(ctx, poly([[CX, 762], [CX + 38, 814], [CX, 866]]), mark.shade));
};

/** One-piece swimsuit with bound edges, cut lower at the back. */
const swimsuit = (side: Side): Draw => (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  const trim = tint(c, 'outfitSecondary');
  const shape = sleeveless(b, 22, side === 'front' ? 712 : 880);
  bareArmed(ctx, b, shape, r, side);
  // The binding: a line along neck and armholes, inside the cloth.
  const edges = sleevelessEdges(b, 22, side === 'front' ? 712 : 880);
  inside(ctx, shape, () => {
    stroke(ctx, edges, trim.line, 15);
    stroke(ctx, edges, trim.base, 11);
  });
  stroke(ctx, shape, r.line, 2.2);
};

/** Swim band around the chest. */
export function swimBand(ctx: Ctx, b: BodyLook, r: Ramp, side: Side): void {
  const a = armpit(b) + 7;
  const cloth: Shape = (p) => {
    p.moveTo(CX - a, 716);
    p.quadraticCurveTo(CX, side === 'front' ? 726 : 752, CX + a, 716);
    p.lineTo(CX + a, 836);
    p.quadraticCurveTo(CX, 850, CX - a, 836);
    p.closePath();
  };
  piece(ctx, cloth, r, () => {
    fill(ctx, (p) => { p.moveTo(CX - a, 812); p.quadraticCurveTo(CX, 830, CX + a, 812); p.lineTo(CX + a, 860); p.lineTo(CX - a, 860); }, r.shade);
    if (side === 'front') pen(ctx, [[CX, 730], [CX - 4, 780], [CX, 838]], 3, r.shade);
    for (const s of [-1, 1]) pen(ctx, [[X(s, a - 4), 760], [X(s, a - 26), 768], [X(s, a - 44), 764]], 3, r.shade);
  });
}

const bikini = (side: Side): Draw => (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  const tie = tint(c, 'outfitSecondary');
  const a = armpit(b) + 7;
  const around: Shape = (p) => {
    p.moveTo(CX - a, 806);
    p.quadraticCurveTo(CX, 820, CX + a, 806);
    p.lineTo(CX + a, 834);
    p.quadraticCurveTo(CX, 850, CX - a, 834);
    p.closePath();
  };
  const cord = (points: [number, number][]) => {
    pen(ctx, points, 10, tie.line);
    pen(ctx, points, 7, tie.base);
  };
  if (side === 'back') {
    piece(ctx, around, r);
    // Tied at the neck and below the shoulder blades.
    for (const s of [-1, 1]) {
      cord([[X(s, b.neck + 30), 560], [X(s, b.neck * 0.6), 562], [CX, 572]]);
      cord([[CX, 572], [X(s, 13), 604], [X(s, 9), 640]]);
      cord([[CX, 828], [X(s, 24), 858], [X(s, 18), 896]]);
    }
    return piece(ctx, poly([[CX - 11, 816], [CX + 11, 816], [CX + 11, 842], [CX - 11, 842]]), tie);
  }
  for (const s of [-1, 1]) {
    cord([[X(s, a * 0.54), 706], [X(s, b.neck + 34), 630], [X(s, b.neck + 8), 556]]);
    const cup: Shape = (p) => {
      p.moveTo(X(s, a * 0.5), 690);
      p.bezierCurveTo(X(s, a * 0.3), 716, X(s, 12), 750, X(s, 5), 822);
      p.lineTo(X(s, a - 2), 818);
      p.bezierCurveTo(X(s, a), 770, X(s, a * 0.86), 716, X(s, a * 0.58), 690);
      p.closePath();
    };
    piece(ctx, cup, r, () => fill(ctx, (p) => { p.moveTo(X(s, 0), 796); p.quadraticCurveTo(X(s, a * 0.5), 822, X(s, a), 784); p.lineTo(X(s, a), 850); p.lineTo(X(s, 0), 850); }, r.shade));
  }
  piece(ctx, around, r);
};

/** A palm print, clipped to the cloth. */
function print(ctx: Ctx, cloth: Shape, r: Ramp, spots: [number, number][]): void {
  inside(ctx, cloth, () => {
    for (const s of [-1, 1]) for (const [x, y] of spots) {
      for (const [dx, dy] of [[0, -32], [27, -12], [-27, -12], [19, 22], [-19, 22]] as const) {
        pen(ctx, [[X(s, x), y], [X(s, x) + dx * 0.55 - dy * 0.1, y + dy * 0.55], [X(s, x) + dx, y + dy]], 9, r.base);
      }
    }
  });
}

/** Under an open shirt: a swim band on women, bare chest on men. */
function under(ctx: Ctx, c: CharacterData, b: BodyLook, side: Side): void {
  if (b.bust) swimBand(ctx, b, tint(c, 'outfitSecondary'), side);
}

/** Half of a shirt worn open, its edge `gap` from the middle at the hem. */
const openHalf = (b: BodyLook, s: number, gap: number, low: number): Shape => {
  const start = shoulderAt(b, b.neck + 10);
  const a = armpit(b);
  return (p) => {
    p.moveTo(X(s, b.neck + 6), start - 8);
    p.lineTo(X(s, OUT), start - 8);
    p.lineTo(X(s, OUT), SLEEVE);
    p.lineTo(X(s, a + 12), SLEEVE - 10);
    p.lineTo(X(s, a + 9), low);
    p.lineTo(X(s, gap), low + 6);
    p.bezierCurveTo(X(s, gap + 14), 800, X(s, b.neck + 30), 660, X(s, b.neck + 6), start - 8);
    p.closePath();
  };
};

function openCollar(ctx: Ctx, b: BodyLook, r: Ramp): void {
  for (const s of [-1, 1]) {
    const flap = poly([[X(s, b.neck - 1), 520], [X(s, b.neck + 46), 574], [X(s, b.neck + 68), 634], [X(s, b.neck + 28), 706], [X(s, b.neck + 16), 610]]);
    piece(ctx, flap, r, () => fill(ctx, poly([[X(s, b.neck - 3), 518], [X(s, b.neck + 16), 610], [X(s, b.neck + 28), 706], [X(s, b.neck + 34), 640], [X(s, b.neck + 16), 560]]), r.shade));
  }
}

const openShirt = (side: Side): Draw => (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  const leaf = tint(c, 'outfitSecondary');
  const a = armpit(b);
  if (side === 'back') {
    const cloth = shortSleeved(b, b.neck + 8, 560);
    garment(ctx, b, cloth, r, 0, side, SLEEVE - 12);
    print(ctx, cloth, leaf, [[a * 0.36, 690], [a * 0.72, 800], [a * 0.28, 880], [a + 20, 690], [a * 0.76, 950]]);
    sleeveHems(ctx, b, r);
    return backCollar(ctx, b, r, 24, 514);
  }
  under(ctx, c, b, side);
  for (const s of [-1, 1]) {
    const cloth = openHalf(b, s, 54, HEM);
    garment(ctx, b, cloth, r, 0, side, SLEEVE - 12);
    print(ctx, cloth, leaf, [[a - 22, 676], [a - 28, 850], [a + 20, 730], [a - 60, 760], [a - 50, 946]]);
  }
  sleeveHems(ctx, b, r);
  openCollar(ctx, b, r);
};

/** Short shirt knotted under the chest. */
const TIED = 872;
const tied = (side: Side): Draw => (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  if (side === 'back') {
    garment(ctx, b, shortSleeved(b, b.neck + 8, 560, TIED), r, 0, side, SLEEVE - 12);
    for (const s of [-1, 1]) pen(ctx, [[X(s, armpit(b) + 2), 856], [X(s, 70), 846], [X(s, 20), 820]], 4, r.shade);
    sleeveHems(ctx, b, r);
    return backCollar(ctx, b, r, 24, 514);
  }
  under(ctx, c, b, side);
  for (const s of [-1, 1]) {
    garment(ctx, b, openHalf(b, s, 4, TIED), r, 0, side, SLEEVE - 12);
    for (const [y0, y1] of [[800, 852], [846, 862]] as const) pen(ctx, [[X(s, armpit(b) - 6), y0], [X(s, 60), y0 + 34], [X(s, 14), y1]], 4, r.shade);
    piece(ctx, poly([[X(s, 2), 862], [X(s, 22), 872], [X(s, 56), 948], [X(s, 22), 960]]), r, () => fill(ctx, poly([[X(s, 2), 862], [X(s, 30), 960], [X(s, 0), 960]]), r.shade));
  }
  piece(ctx, poly([[CX - 20, 846], [CX, 838], [CX + 20, 846], [CX + 24, 866], [CX + 15, 884], [CX, 888], [CX - 15, 884], [CX - 24, 866]]), r, () => pen(ctx, [[CX - 8, 842], [CX - 2, 864], [CX - 6, 886]], 3, r.shade));
  sleeveHems(ctx, b, r);
  openCollar(ctx, b, r);
};

const none = (side: Side): Draw => (ctx, c, b) => under(ctx, c, b, side);

export const both = (grow: number, draw: (side: Side) => Draw, bare = true): Garment => ({ grow, bare, front: draw('front'), back: draw('back') });

export const SUMMER_TOPS: Record<PartId, Garment> = {
  'top.shirt': both(6, shirt),
  'top.sweater': both(9, sweater, false),
  'top.hoodie': both(11, hoodie, false),
  'top.tank': both(3, tank),
  'top.openShirt': both(6, openShirt),
  'top.tied': both(6, tied),
  'top.bikini': both(2, bikini),
  'top.swimsuit': both(2, swimsuit),
  'top.none': both(2, none),
};
