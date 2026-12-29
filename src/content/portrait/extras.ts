/** Hats, glasses, earrings and neckwear. */
import type { CharacterData } from '../../core/types';
import type { BodyLook } from './body';
import type { HairMotion } from './hair';
import { EYE_Y } from './face';
import { CX, INK, clothRamp, ellipse, fill, inside, pen, poly, rgba, stroke, vertical, type Ctx, type Ramp, type Shape } from './kit';

const X = (s: number, o: number) => CX + s * o;
const GOLD = '#e3b85a';

function piece(ctx: Ctx, shape: Shape, r: Ramp, inner?: () => void, width = 2.8): void {
  fill(ctx, shape, r.base);
  if (inner) inside(ctx, shape, inner);
  stroke(ctx, shape, r.line, width);
}

export function drawNeckwear(ctx: Ctx, c: CharacterData, b: BodyLook, m: HairMotion): void {
  const r = clothRamp(c.tints.accent!);
  const n = b.neck;
  if (c.parts.neck === 'neck.choker') {
    const band: Shape = (p) => {
      p.moveTo(CX - n - 1, 520);
      p.quadraticCurveTo(CX, 550, CX + n + 1, 520);
      p.lineTo(CX + n + 2, 538);
      p.quadraticCurveTo(CX, 570, CX - n - 2, 538);
      p.closePath();
    };
    piece(ctx, band, r);
    const swing = m.x * 0.15;
    fill(ctx, ellipse(CX + swing, 566, 8, 9), GOLD);
    stroke(ctx, ellipse(CX + swing, 566, 8, 9), '#7a5523', 2.2);
    fill(ctx, ellipse(CX + swing - 2.5, 563, 2.4, 2.4), '#fff');
  } else if (c.parts.neck === 'neck.pendant') {
    const x = CX + m.x * 0.3;
    for (const s of [-1, 1]) pen(ctx, [[X(s, n + 14), 556], [X(s, n * 0.72), 612], [x + s * 5, 664]], 3.4, '#a87c33');
    const gem = poly([[x, 660], [x + 16, 680], [x, 710], [x - 16, 680]]);
    piece(ctx, gem, r, () => {
      fill(ctx, poly([[x, 660], [x + 16, 680], [x, 710]]), r.shade);
      fill(ctx, poly([[x - 3, 668], [x - 11, 680], [x - 3, 680]]), 'rgba(255,255,255,0.85)');
    });
  } else if (c.parts.neck === 'acc.scarf') {
    const tail: Shape = (p) => {
      const d = m.x * 0.35;
      p.moveTo(CX - 74, 590);
      p.bezierCurveTo(CX - 96, 680, CX - 108 + d * 0.5, 760, CX - 104 + d, 850);
      p.lineTo(CX - 26 + d, 858);
      p.bezierCurveTo(CX - 26 + d * 0.5, 770, CX - 14, 690, CX - 4, 610);
      p.closePath();
    };
    piece(ctx, tail, r, () => {
      fill(ctx, (p) => p.rect(CX - 52, 580, 60, 300), r.shade);
      for (const y of [810, 828]) pen(ctx, [[CX - 130, y - 4], [CX - 60, y + 4], [CX + 10, y]], 6, r.light);
      pen(ctx, [[CX - 70, 610], [CX - 84, 700], [CX - 78, 800]], 3.4, r.line);
    });
    const wrap: Shape = (p) => {
      p.moveTo(CX - n - 34, 512);
      p.bezierCurveTo(CX - 40, 566, CX + 40, 566, CX + n + 34, 512);
      p.bezierCurveTo(CX + n + 78, 542, CX + n + 74, 598, CX + n + 30, 622);
      p.bezierCurveTo(CX + 30, 654, CX - 50, 652, CX - n - 40, 616);
      p.bezierCurveTo(CX - n - 78, 590, CX - n - 72, 540, CX - n - 34, 512);
      p.closePath();
    };
    piece(ctx, wrap, r, () => {
      fill(ctx, (p) => {
        p.moveTo(CX - 180, 596);
        p.bezierCurveTo(CX - 60, 640, CX + 60, 630, CX + 180, 570);
        p.lineTo(CX + 180, 700);
        p.lineTo(CX - 180, 700);
      }, r.shade);
      pen(ctx, [[CX - n - 52, 556], [CX - 30, 606], [CX + n + 40, 566]], 4, r.line);
      pen(ctx, [[CX - n - 40, 592], [CX - 20, 628], [CX + n + 10, 604]], 3.4, r.line);
    });
  }
}

export function drawEarrings(ctx: Ctx, c: CharacterData, m: HairMotion): void {
  const id = c.parts.earrings;
  if (!id) return;
  const x = 134 + 7 * (c.shape?.faceWidth ?? 0);
  for (const s of [-1, 1]) {
    if (id === 'earrings.hoops') {
      const d = m.x * 0.18;
      stroke(ctx, ellipse(X(s, x) + d, 420, 13, 19), '#7a5523', 6.5);
      stroke(ctx, ellipse(X(s, x) + d, 420, 13, 19), GOLD, 3.4);
    } else {
      const r = clothRamp(c.tints.accent!);
      fill(ctx, ellipse(X(s, x - 2), 398, 6.5, 6.5), r.base);
      stroke(ctx, ellipse(X(s, x - 2), 398, 6.5, 6.5), r.line, 2.2);
      fill(ctx, ellipse(X(s, x - 2) - 2, 396, 2, 2), '#fff');
    }
  }
}

export function drawGlasses(ctx: Ctx, c: CharacterData): void {
  const id = c.parts.glasses;
  if (!id) return;
  const r = clothRamp(c.tints.accent!);
  const shades = id === 'glasses.shades';
  const y = EYE_Y + 6;
  for (const s of [-1, 1]) {
    const lens: Shape = shades
      ? (p) => {
          p.moveTo(X(s, 18), y - 26);
          p.lineTo(X(s, 116), y - 30);
          p.quadraticCurveTo(X(s, 122), y + 22, X(s, 78), y + 30);
          p.quadraticCurveTo(X(s, 26), y + 32, X(s, 18), y - 26);
          p.closePath();
        }
      : ellipse(X(s, 68), y, 48, 43);
    if (shades) fill(ctx, lens, vertical(ctx, y - 30, y + 32, [[0, 'rgba(28,24,38,0.96)'], [1, 'rgba(70,58,92,0.84)']]));
    else fill(ctx, lens, 'rgba(225,240,255,0.16)');
    inside(ctx, lens, () => {
      const x = X(s, 68) - 16;
      fill(ctx, poly([[x, y - 50], [x + 17, y - 50], [x - 15, y + 50], [x - 32, y + 50]]), `rgba(255,255,255,${shades ? 0.16 : 0.24})`);
    });
    stroke(ctx, lens, INK, 6);
    stroke(ctx, lens, r.base, 2.6);
    pen(ctx, [[X(s, 114), y - 10], [X(s, 126), y - 13], [X(s, 134), y - 10]], 6, INK);
  }
  pen(ctx, [[CX - 21, y - 8], [CX, y - 15], [CX + 21, y - 8]], 6, INK);
}

export function drawHat(ctx: Ctx, c: CharacterData): void {
  const id = c.parts.hat;
  if (!id) return;
  const r = clothRamp(c.tints.accent!);
  if (id === 'acc.headband') {
    const band: Shape = (p) => {
      p.moveTo(CX - 141, 250);
      p.bezierCurveTo(CX - 126, 112, CX + 126, 112, CX + 141, 250);
      p.lineTo(CX + 134, 262);
      p.bezierCurveTo(CX + 106, 146, CX - 106, 146, CX - 134, 262);
      p.closePath();
    };
    piece(ctx, band, r, () => {
      pen(ctx, [[CX - 110, 184], [CX - 40, 144], [CX + 40, 144], [CX + 110, 184]], 8, r.light);
    });
    return;
  }
  const crown = (top: number, w: number, brow: number): Shape => (p) => {
    p.moveTo(CX - w, brow);
    p.bezierCurveTo(CX - w - 14, top + 50, CX - 96, top, CX, top);
    p.bezierCurveTo(CX + 96, top, CX + w + 14, top + 50, CX + w, brow);
    p.quadraticCurveTo(CX, brow - 44, CX - w, brow);
    p.closePath();
  };
  if (id === 'hat.cap') {
    piece(ctx, crown(72, 150, 252), r, () => {
      fill(ctx, (p) => { p.moveTo(CX + 40, 60); p.quadraticCurveTo(CX + 120, 140, CX + 90, 270); p.lineTo(CX + 200, 270); p.lineTo(CX + 200, 60); }, r.shade);
      for (const s of [-1, 1]) pen(ctx, [[X(s, 4), 74], [X(s, 62), 130], [X(s, 70), 216]], 3, r.line);
    });
    piece(ctx, ellipse(CX, 72, 12, 8), r);
    const brim: Shape = (p) => {
      p.moveTo(CX - 152, 250);
      p.quadraticCurveTo(CX, 186, CX + 152, 250);
      p.bezierCurveTo(CX + 172, 286, CX + 120, 292, CX + 92, 280);
      p.quadraticCurveTo(CX, 252, CX - 92, 280);
      p.bezierCurveTo(CX - 120, 292, CX - 172, 286, CX - 152, 250);
      p.closePath();
    };
    piece(ctx, brim, r, () => {
      fill(ctx, (p) => { p.moveTo(CX - 180, 300); p.quadraticCurveTo(CX, 226, CX + 180, 300); p.lineTo(CX + 180, 320); p.lineTo(CX - 180, 320); }, r.shade);
      pen(ctx, [[CX - 140, 256], [CX, 212], [CX + 140, 256]], 3, r.light);
    });
  } else if (id === 'hat.beanie') {
    piece(ctx, crown(62, 146, 246), r, () => {
      for (let i = -5; i <= 5; i++) pen(ctx, [[CX + i * 10, 62], [CX + i * 25, 130], [CX + i * 29, 230]], 4, r.shade);
    });
    const cuff: Shape = (p) => {
      p.moveTo(CX - 154, 214);
      p.quadraticCurveTo(CX, 146, CX + 154, 214);
      p.quadraticCurveTo(CX + 160, 250, CX + 148, 274);
      p.quadraticCurveTo(CX, 206, CX - 148, 274);
      p.quadraticCurveTo(CX - 160, 250, CX - 154, 214);
      p.closePath();
    };
    piece(ctx, cuff, r, () => {
      for (let i = -7; i <= 7; i++) pen(ctx, [[CX + i * 21, 176 + i * i * 0.8], [CX + i * 21, 262 + i * i * 0.6]], 5, r.shade);
    });
  } else if (id === 'hat.wizard') {
    const cone: Shape = (p) => {
      p.moveTo(CX - 128, 226);
      p.bezierCurveTo(CX - 100, 130, CX - 50, 60, CX + 6, 14);
      p.quadraticCurveTo(CX + 50, -4, CX + 96, 30);
      p.quadraticCurveTo(CX + 58, 30, CX + 60, 60);
      p.bezierCurveTo(CX + 90, 110, CX + 116, 170, CX + 128, 226);
      p.closePath();
    };
    piece(ctx, cone, r, () => {
      fill(ctx, (p) => { p.moveTo(CX + 30, 0); p.quadraticCurveTo(CX + 20, 120, CX + 70, 240); p.lineTo(CX + 200, 240); p.lineTo(CX + 200, 0); }, r.shade);
      pen(ctx, [[CX - 70, 130], [CX - 10, 150], [CX + 30, 134]], 4, r.line);
      fill(ctx, (p) => { p.moveTo(CX - 140, 186); p.quadraticCurveTo(CX, 146, CX + 140, 186); p.lineTo(CX + 140, 240); p.lineTo(CX - 140, 240); }, GOLD);
    });
    const brim: Shape = (p) => {
      p.moveTo(CX - 232, 262);
      p.quadraticCurveTo(CX - 140, 196, CX, 194);
      p.quadraticCurveTo(CX + 140, 196, CX + 232, 262);
      p.quadraticCurveTo(CX + 130, 256, CX, 240);
      p.quadraticCurveTo(CX - 130, 256, CX - 232, 262);
      p.closePath();
    };
    piece(ctx, brim, r, () => fill(ctx, (p) => { p.moveTo(CX - 240, 270); p.quadraticCurveTo(CX, 200, CX + 240, 270); }, r.shade));
  } else if (id === 'hat.helmet') {
    const a = clothRamp(c.tints.armor!);
    const shell: Shape = (p) => {
      p.moveTo(CX - 158, 356);
      p.bezierCurveTo(CX - 176, 170, CX - 110, 62, CX, 62);
      p.bezierCurveTo(CX + 110, 62, CX + 176, 170, CX + 158, 356);
      p.lineTo(CX + 126, 356);
      p.quadraticCurveTo(CX + 128, 282, CX + 106, 262);
      p.quadraticCurveTo(CX, 226, CX - 106, 262);
      p.quadraticCurveTo(CX - 128, 282, CX - 126, 356);
      p.closePath();
    };
    piece(ctx, shell, a, () => {
      fill(ctx, (p) => p.rect(0, 50, 900, 320), vertical(ctx, 62, 356, [[0, a.light], [0.35, a.base], [1, a.shade]]));
      fill(ctx, (p) => { p.moveTo(CX + 70, 50); p.quadraticCurveTo(CX + 130, 160, CX + 100, 370); p.lineTo(CX + 220, 370); p.lineTo(CX + 220, 50); }, rgba(a.shade, 0.8));
      pen(ctx, [[CX - 150, 262], [CX, 196], [CX + 150, 262]], 5, a.line);
      pen(ctx, [[CX - 90, 130], [CX - 30, 96], [CX + 24, 94]], 9, rgba(a.light, 0.9));
    }, 3.4);
    piece(ctx, poly([[CX - 27, 168], [CX + 27, 168], [CX + 22, 214], [CX - 22, 214]]), clothRamp(c.tints.straps!));
    for (const s of [-1, 1]) piece(ctx, ellipse(X(s, 142), 300, 13, 13), a);
  }
}
