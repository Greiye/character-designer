/** Tops and the armor that shows on a bust. Every piece is cut from the body's own outline. */
import type { CharacterData, PartId } from '../../core/types';
import { HEM, armpit, bodySurface, seeBody, shadeSkin, shadeTorso, shoulderAt, torso, type BodyLook } from './body';
import { CX, clothRamp, ellipse, fill, inside, pen, poly, rgba, stroke, vertical, type Ctx, type Pt, type Ramp, type Shape } from './kit';
import { OUT, X, backCollar, button, garment, piece, tint, type Draw, type Garment } from './sewing';
import { Seen, curve, onto, type Surface, type View } from './space';
import { drawBodySkin } from './skin';
import { FORMAL_TOPS } from './formal';
import { drawSalvage } from './scavenger';
import { SUMMER_TOPS } from './summer';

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

/** Collarless jacket worn open over a plain tee. */
const jacket: Draw = (ctx, c, b) => {
  const r = tint(c, 'outfitPrimary');
  const n = b.neck;
  // Only the middle shows; at the sides it would shine through the jacket's seam.
  inside(ctx, (p) => p.rect(CX - n - 60, 500, 2 * n + 120, HEM - 500), () => tee(ctx, { ...c, tints: { ...c.tints, outfitPrimary: c.tints.outfitSecondary! } }, b));
  /** The edge of one side, `grow` further out. */
  const edge = (p: Parameters<Shape>[0], s: number, grow = 0) => {
    p.moveTo(X(s, n + 12 + grow), 520);
    p.bezierCurveTo(X(s, n + 20 + grow), 640, X(s, n + 2 + grow), 760, X(s, n + 8 + grow), HEM);
  };
  const front: Shape = (p) => {
    for (const s of [-1, 1]) {
      edge(p, s);
      p.lineTo(X(s, OUT), HEM);
      p.lineTo(X(s, OUT), 520);
      p.closePath();
    }
  };
  garment(ctx, b, front, r);
  for (const s of [-1, 1]) {
    const trim: Shape = (p) => edge(p, s, 9);
    ctx.lineCap = 'butt';
    stroke(ctx, trim, r.shade, 14);
    ctx.lineCap = 'round';
    stroke(ctx, (p) => edge(p, s, 18), r.line, 2.6);
    pen(ctx, [[X(s, n + 74), 880], [X(s, n + 104), 980]], 3, r.line);
  }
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

/** What a vest covers: to the armholes, and open down to `dip` at the neck. */
const vestShape = (b: BodyLook, dip: number): Shape => {
  const a = armpit(b);
  const [top, hole] = [shoulderAt(b, b.neck + 20) - 8, shoulderAt(b, b.shoulder - 34) - 6];
  return (p) => {
    p.moveTo(X(-1, b.neck + 20), top);
    p.lineTo(CX, dip);
    p.lineTo(X(1, b.neck + 20), top);
    p.lineTo(X(1, b.shoulder - 34), hole);
    p.bezierCurveTo(X(1, a - 14), 660, X(1, a - 10), 730, X(1, a + 18), 790);
    p.lineTo(X(1, a + 10), HEM);
    p.lineTo(X(-1, a + 10), HEM);
    p.lineTo(X(-1, a + 18), 790);
    p.bezierCurveTo(X(-1, a - 10), 730, X(-1, a - 14), 660, X(-1, b.shoulder - 34), hole);
    p.closePath();
  };
};
/** Vest over a shirt with loose sleeves and an open collar. */
const vestTop: Draw = (ctx, c, b) => {
  const [r, linen] = [tint(c, 'outfitPrimary'), tint(c, 'outfitSecondary')];
  garment(ctx, b, torso(b, b.neck + 8, 640), linen);
  pen(ctx, [[CX, 628], [CX + 1, 800]], 3, linen.line);
  const shape = vestShape(b, 800);
  piece(ctx, shape, r, () => shadeTorso(ctx, b, shape, r));
  for (const s of [-1, 1]) pen(ctx, [[X(s, b.neck + 34), 590], [X(s, 14), 806]], 3, r.shade);
  pen(ctx, [[CX, 800], [CX + 1, 990]], 4, r.line);
  for (const y of [838, 894, 950]) button(ctx, CX + 13, y, tint(c, 'straps'));
  for (const s of [-1, 1]) {
    const collar: Shape = poly([[X(s, b.neck), 512], [X(s, b.neck + 34), 582], [X(s, b.neck + 14), 650], [X(s, 8), 632], [X(s, 20), 596]]);
    piece(ctx, collar, linen, () => fill(ctx, poly([[X(s, b.neck - 2), 510], [X(s, 8), 632], [X(s, 26), 636], [X(s, b.neck + 10), 574]]), linen.shade));
  }
};

/** Leather around the waist, under a border. The rest of it is out of the picture. */
function corset(ctx: Ctx, c: CharacterData, laced: boolean): void {
  const [leather, trim, cord] = [tint(c, 'straps'), tint(c, 'outfitSecondary'), tint(c, 'accent')];
  piece(ctx, (p) => { p.moveTo(CX - OUT, 846); p.quadraticCurveTo(CX, 874, CX + OUT, 846); p.lineTo(CX + OUT, HEM); p.lineTo(CX - OUT, HEM); p.closePath(); }, leather, () => {
    for (const s of [-1, 1]) for (const x of [84, 158]) pen(ctx, [[X(s, x), 850], [X(s, x - 4), 990]], 3.4, leather.line);
    if (!laced) return;
    fill(ctx, (p) => p.rect(CX - 30, 850, 60, 140), leather.deep);
    for (const y of [880, 914, 948, 982]) for (const s of [-1, 1]) pen(ctx, [[X(s, 26), y], [X(s, -26), y + 28]], 6, s > 0 ? cord.base : cord.shade);
  });
  piece(ctx, (p) => { p.moveTo(CX - OUT, 836); p.quadraticCurveTo(CX, 862, CX + OUT, 836); p.lineTo(CX + OUT, 858); p.quadraticCurveTo(CX, 886, CX - OUT, 858); p.closePath(); }, trim);
}
/** Short sleeves gathered above a border; the arm goes on below them. */
function puffs(ctx: Ctx, c: CharacterData, b: BodyLook, r: Ramp): void {
  const [trim, skin] = [tint(c, 'outfitSecondary'), tint(c, 'skin')];
  const a = armpit(b);
  for (const s of [-1, 1]) {
    fill(ctx, poly([[X(s, a + 16), 770], [X(s, OUT), 770], [X(s, OUT), HEM], [X(s, a + 14), HEM]]), skin.base);
    fill(ctx, poly([[X(s, a + 16), 790], [X(s, OUT), 790], [X(s, OUT), 826], [X(s, a + 16), 816]]), skin.shade);
    pen(ctx, [[X(s, a + 16), 790], [X(s, a + 12), 990]], 3, skin.line);
    piece(ctx, poly([[X(s, a + 8), 764], [X(s, OUT), 772], [X(s, OUT), 798], [X(s, a + 10), 792]]), trim);
    for (const x of [30, 58, 84]) pen(ctx, [[X(s, a + x), 758], [X(s, a + x - 6), 700]], 3, r.shade);
  }
}
/** Laced coat: open neck with two borders, puffed sleeves, corset. */
const laced: Draw = (ctx, c, b) => {
  const [r, trim] = [tint(c, 'outfitPrimary'), tint(c, 'outfitSecondary')];
  const n = b.neck;
  garment(ctx, b, torso(b, n + 26, 846), r);
  puffs(ctx, c, b, r);
  const line = (p: Parameters<Shape>[0], s: number, grow: number) => {
    p.moveTo(X(s, n + 20 + grow), 520);
    p.bezierCurveTo(X(s, n + 26 + grow), 620, X(s, 34 + grow), 740, X(s, grow - 4), 856);
  };
  for (const [from, to, ramp] of [[-14, 10, { ...trim, base: trim.shade }], [8, 34, trim]] as const) for (const s of [-1, 1]) {
    piece(ctx, (p) => {
      line(p, s, from);
      p.lineTo(X(s, to - 4), 856);
      p.bezierCurveTo(X(s, 34 + to), 740, X(s, n + 26 + to), 620, X(s, n + 20 + to), 520);
      p.closePath();
    }, ramp);
  }
  corset(ctx, c, true);
};

/** Plate suit: gorget, breastplate and layered shoulders over dark cloth. */
const suit = (side: 'front' | 'back'): Draw => (ctx, c, b) => {
  const [steel, bright] = [tint(c, 'outfitPrimary'), tint(c, 'outfitSecondary')];
  const a = armpit(b);
  garment(ctx, b, torso(b, b.neck + 8, 560), { ...steel, base: steel.shade, shade: steel.deep }, 0.4, side);
  const breast: Shape = (p) => {
    p.moveTo(CX - a + 14, 600);
    p.lineTo(CX + a - 14, 600);
    p.bezierCurveTo(CX + a - 6, 700, CX + a + 8, 760, CX + a + 8, 830);
    p.lineTo(CX + a - 8, HEM);
    p.lineTo(CX - a + 8, HEM);
    p.lineTo(CX - a - 8, 830);
    p.bezierCurveTo(CX - a - 8, 760, CX - a + 6, 700, CX - a + 14, 600);
    p.closePath();
  };
  piece(ctx, breast, steel, () => {
    plateShine(ctx, steel, 640, 960);
    for (const s of [-1, 1]) pen(ctx, [[X(s, a - 16), 660], [X(s, a - 6), 800], [X(s, a - 20), 980]], 16, steel.shade);
    if (side === 'back') return;
    pen(ctx, [[CX, 660], [CX, 990]], 4, steel.line);
    pen(ctx, [[CX + 7, 670], [CX + 7, 980]], 5, steel.light);
    pen(ctx, [[CX - 96, 716], [CX - 88, 790], [CX - 60, 830]], 9, steel.light);
  }, 2.8);
  if (!c.parts.shoulders) for (const s of [-1, 1]) {
    // The lowest first, each under the next.
    for (const [y, out] of [[806, 0], [748, -8], [688, -20]] as const) {
      piece(ctx, poly([[X(s, b.shoulder - 58 + out), 582], [X(s, b.shoulder - 30), 566], [X(s, OUT), 566], [X(s, OUT), y + 14], [X(s, b.shoulder), y + 10], [X(s, b.shoulder - 44 + out), y - 22]]), bright, () => {
        fill(ctx, (p) => p.rect(CX - OUT, y - 22, 2 * OUT, 40), bright.shade);
        pen(ctx, [[X(s, b.shoulder - 30), y - 38], [X(s, b.shoulder + 6), y - 26], [X(s, b.shoulder + 40), y - 24]], 5, bright.light);
      }, 2.8);
    }
  }
  const low = side === 'front' ? 668 : 640;
  piece(ctx, (p) => {
    p.moveTo(X(-1, b.neck + 2), 500);
    p.lineTo(X(1, b.neck + 2), 500);
    p.lineTo(X(1, b.neck + 74), 590);
    p.quadraticCurveTo(CX + 60, low, CX, low + 8);
    p.quadraticCurveTo(CX - 60, low, X(-1, b.neck + 74), 590);
    p.closePath();
  }, bright, () => {
    pen(ctx, [[X(-1, b.neck + 58), 594], [CX - 50, low - 24], [CX, low - 18], [CX + 50, low - 24], [X(1, b.neck + 58), 594]], 6, bright.shade);
    pen(ctx, [[X(-1, b.neck + 16), 552], [CX, 582], [X(1, b.neck + 16), 552]], 4, bright.line);
  }, 2.8);
};

/** Bib of the work apron, on its neck straps; seen from behind, the straps and the cord. */
const apron = (ctx: Ctx, c: CharacterData, b: BodyLook, side: 'front' | 'back'): void => {
  const [r, cord] = [tint(c, 'straps'), clothRamp('#a8977a')];
  const a = armpit(b);
  const half = Math.min(a - 34, 118);
  for (const s of [-1, 1]) piece(ctx, poly(side === 'front' ? [[X(s, b.neck + 14), 540], [X(s, b.neck + 38), 548], [X(s, half - 6), 706], [X(s, half - 30), 706]] : [[X(s, b.neck + 14), 520], [X(s, b.neck + 38), 530], [X(s, b.neck + 34), 580], [X(s, b.neck + 6), 566]]), r);
  if (side === 'front') {
    const bib: Shape = (p) => {
      p.moveTo(CX - half, 694);
      p.quadraticCurveTo(CX, 706, CX + half, 694);
      p.bezierCurveTo(CX + half + 8, 800, CX + a - 8, 860, CX + a + 10, HEM);
      p.lineTo(CX - a - 10, HEM);
      p.bezierCurveTo(CX - a + 8, 860, CX - half - 8, 800, CX - half, 694);
      p.closePath();
    };
    piece(ctx, bib, r, () => {
      fill(ctx, (p) => p.rect(CX - OUT, 940, 2 * OUT, 60), r.shade);
      pen(ctx, [[CX - half - 4, 716], [CX, 728], [CX + half + 4, 716]], 3, r.line);
      for (const s of [-1, 1]) pen(ctx, [[X(s, half - 24), 990], [X(s, half - 40), 900], [X(s, half - 34), 840]], 4, r.shade);
      const patch: Pt[] = [[CX + 34, 776], [CX + 84, 770], [CX + 88, 830], [CX + 36, 836]];
      piece(ctx, poly(patch), { ...r, base: r.shade });
      for (const [x, y] of [[46, 772], [66, 770], [48, 834], [70, 832]] as const) pen(ctx, [[CX + x, y - 7], [CX + x + 1, y + 7]], 3, r.line);
    });
  }
  pen(ctx, [[CX - a - 8, 930], [CX, 942], [CX + a + 8, 930]], 9, cord.line);
  pen(ctx, [[CX - a - 8, 930], [CX, 942], [CX + a + 8, 930]], 5, cord.base);
};

const BACKS: Record<PartId, Draw> = {
  'top.laced': (ctx, c, b) => {
    const [r, trim] = [tint(c, 'outfitPrimary'), tint(c, 'outfitSecondary')];
    garment(ctx, b, torso(b, b.neck + 14, 570), r, 0, 'back');
    puffs(ctx, c, b, r);
    pen(ctx, [[CX, 600], [CX + 2, 720], [CX, 850]], 2.8, r.line);
    backCollar(ctx, b, trim, 8, 540);
    corset(ctx, c, false);
  },
  'top.plates': suit('back'),
  'top.vest': (ctx, c, b) => {
    const [r, linen] = [tint(c, 'outfitPrimary'), tint(c, 'outfitSecondary')];
    garment(ctx, b, torso(b, b.neck + 8, 560), linen, 0, 'back');
    const shape = vestShape(b, 590);
    piece(ctx, shape, r, () => shadeTorso(ctx, b, shape, r, 0, 'back'));
    pen(ctx, [[CX, 600], [CX + 2, 780], [CX, 990]], 2.8, r.line);
    backCollar(ctx, b, linen, 20);
  },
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
  garmentOf(8, 'top.vest', vestTop),
  garmentOf(9, 'top.laced', laced),
  garmentOf(13, 'top.plates', suit('front')),
  ...Object.entries(SUMMER_TOPS),
  ...Object.entries(FORMAL_TOPS),
]);

export function drawTop(ctx: Ctx, c: CharacterData, b: BodyLook, view: View): void {
  // Always dressed, also in a top this pack has no drawing for.
  const top = TOPS[c.parts.top ?? ''] ?? TOPS['top.tee']!;
  if (top.bare) {
    const skin = seeBody(b, view);
    shadeSkin(onto(ctx, skin, 'back'), c, b, 'back');
    shadeSkin(onto(ctx, skin, 'front'), c, b, 'front');
  }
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

const PACKS = ['back.pack', 'back.salvager'];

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
    if (side === 'front' && PACKS.includes(c.parts.back ?? '') && c.parts.chest !== 'chest.soldier') {
      const strap = tint(c, 'straps');
      for (const s of [-1, 1]) {
        const a = armpit(b);
        const band: Pt[] = [[X(s, b.neck + 48), 562], [X(s, b.neck + 86), 572], [X(s, a - 2), 700], [X(s, a + 4), 830], [X(s, a - 30), 836], [X(s, a - 42), 706]];
        piece(on, poly(band), strap, () => fill(on, (p) => p.rect(CX - OUT, 716, 2 * OUT, 26), strap.light));
      }
    }
    if (c.parts.chest === 'chest.soldier') vest(on, c, b, side);
    if (c.parts.chest === 'chest.apron') apron(on, c, b, side);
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
  if (!PACKS.includes(c.parts.back ?? '')) return;
  const salvage = c.parts.back === 'back.salvager';
  if (salvage) drawSalvage(ctx, c, b, view, 'before');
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
  if (salvage) drawSalvage(ctx, c, b, view, 'after');
}
