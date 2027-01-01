/** Scavenger gear on the portrait: ear-flap cap, boonie hat, goggles, masks, and what hangs on the salvager backpack. */
import type { CharacterData } from '../../core/types';
import type { BodyLook } from './body';
import { EYE_Y, headSurface } from './face';
import { CX, clothRamp, ellipse, fill, inside, pen, poly, rgba, stroke, type Ctx, type Pt, type Ramp, type Shape } from './kit';
import { Seen, curve, onto, project, type Surface, type Vec3, type View } from './space';

const OUT = 420;
const SIDES = ['back', 'front'] as const;
const X = (s: number, o: number) => CX + s * o;
const FLEECE = clothRamp('#d9ccb0');
const RUBBER = clothRamp('#3a3b3e');
const STEEL = clothRamp('#8b8a84');
const DARK = clothRamp('#45474a');

const flat = (view: View, at: Vec3): Pt => {
  const [x, y] = project(view, at);
  return [x, y];
};
function piece(ctx: Ctx, shape: Shape, r: Ramp, inner?: () => void, width = 2.4): void {
  fill(ctx, shape, r.base);
  if (inner) inside(ctx, shape, inner);
  stroke(ctx, shape, r.line, width);
}
/** Draws on the far half of a surface, then on the near one. */
function around(ctx: Ctx, surface: Surface, view: View, draw: (ctx: Ctx, side: 'front' | 'back') => void): Seen {
  const seen = new Seen(surface, view);
  for (const side of view.cos < 0 ? ([...SIDES].reverse()) : SIDES) draw(onto(ctx, seen, side), side);
  return seen;
}

/** A round thing facing `out`, as an ellipse: a drum when it has a `depth`. */
function disc(ctx: Ctx, view: View, at: Vec3, out: Vec3, r: number, depth: number, side: Ramp, face: Ramp): void {
  const [x, y] = flat(view, at);
  const [dx, dy] = flat(view, [at[0] + out[0], at[1] + out[1], at[2] + out[2]]).map((v, i) => v - [x, y][i]!) as [number, number];
  const near = out[2] * view.cos - out[0] * view.sin;
  const turn = Math.atan2(dy, dx);
  const flatness = Math.max(0.12, Math.min(1, Math.abs(near)));
  const circle = (k: number, size = r): Shape => (p) => p.ellipse(x + dx * k, y + dy * k, size * flatness, size, turn, 0, Math.PI * 2);
  const [n, e] = [[-Math.sin(turn) * r, Math.cos(turn) * r], [dx * depth, dy * depth]];
  piece(ctx, circle(0), side);
  piece(ctx, poly([[x + n[0]!, y + n[1]!], [x + n[0]! + e[0]!, y + n[1]! + e[1]!], [x - n[0]! + e[0]!, y - n[1]! + e[1]!], [x - n[0]!, y - n[1]!]]), side);
  piece(ctx, circle(depth), near > 0 ? side : { ...side, base: side.shade });
  if (near > 0) piece(ctx, circle(depth, r * 0.74), face, () => fill(ctx, ellipse(x + dx * depth - r * 0.25, y + dy * depth - r * 0.3, r * 0.4, r * 0.34), rgba(face.light, 0.9)), 1.8);
}

// ---------------------------------------------------------------- hats

const dome = (top: number, w: number, deep: number): Surface => {
  const round = (k: number) => curve([[top, 0], [top + 1.5, 0.22 * k], [top + 7, 0.42 * k], [top + 20, 0.65 * k], [top + 45, 0.83 * k], [top + 90, 0.96 * k], [top + 150, k]]);
  return { half: round(w), front: round(deep), back: round(-deep - 14) };
};

export function drawFlaps(ctx: Ctx, c: CharacterData, view: View): void {
  const r = clothRamp(c.tints.armor!);
  const strap = clothRamp(c.tints.straps!);
  const s = dome(60, 156, 154);
  // Seen from in front: high over the brow, down beside the cheeks. Behind: down to the nape.
  const halves: Record<'front' | 'back', Pt[]> = {
    front: [[OUT, 470], [140, 470], [128, 452], [122, 330], [108, 262], [60, 236], [0, 230]],
    back: [[OUT, 470], [140, 470], [126, 452], [116, 400], [96, 388], [50, 386], [0, 386]],
  };
  const edge = (side: 'front' | 'back'): Pt[] => {
    const half = halves[side];
    return [...half.map(([x, y]): Pt => [CX - x, y]), ...half.slice(0, -1).reverse().map(([x, y]): Pt => [CX + x, y])];
  };
  const seen = around(ctx, s, view, (p, side) => {
    const shell = poly([...edge(side), [CX + OUT, 61], [CX - OUT, 61]]);
    fill(p, shell, r.base);
    inside(p, shell, () => {
      const d = side === 'front' ? 1 : -1;
      fill(p, (q) => { q.moveTo(X(d, 70), 40); q.quadraticCurveTo(X(d, 128), 150, X(d, 118), 480); q.lineTo(X(d, OUT), 480); q.lineTo(X(d, OUT), 40); }, r.shade);
      pen(p, [[CX, 60], [CX, 150], [CX, 400]], 4, r.line);
    });
    inside(p, shell, () => {
      stroke(p, poly(edge(side), false), FLEECE.line, 30);
      stroke(p, poly(edge(side), false), FLEECE.base, 25);
      stroke(p, poly(edge(side), false), FLEECE.line, 5);
    });
    if (side === 'back') return;
    const brow: Shape = (q) => {
      q.moveTo(CX - 118, 246); q.quadraticCurveTo(CX, 206, CX + 118, 246);
      q.lineTo(CX + 112, 158); q.quadraticCurveTo(CX, 96, CX - 112, 158); q.closePath();
    };
    piece(p, brow, FLEECE, () => {
      fill(p, (q) => { q.moveTo(CX - 130, 250); q.quadraticCurveTo(CX, 180, CX + 130, 226); q.lineTo(CX + 130, 260); q.lineTo(CX - 130, 260); }, FLEECE.shade);
      for (let i = -4; i <= 4; i++) pen(p, [[CX + i * 24, 152 + i * i * 1.5], [CX + i * 25 + 6, 162 + i * i * 1.5]], 4, FLEECE.light);
    });
    piece(p, ellipse(CX, 150, 9, 9), clothRamp(c.tints.accent!));
  });
  // The outline stops where the flaps do.
  const covered = (b: number, y: number) => {
    const a = b - view.yaw;
    const half = halves[Math.cos(a) > 0 ? 'front' : 'back'];
    const i = half.findIndex(([, low]) => low < y);
    return i < 0 || Math.abs(s.half(y) * Math.sin(a)) >= half[i]![0];
  };
  const sides: Pt[][] = [[], []];
  for (let y = 60; y <= 470; y += 2) {
    const row = seen.row(y);
    [row.l, row.r].forEach((b, i) => { if (covered(b, y)) sides[i]!.push(seen.at(b, y)); });
  }
  stroke(ctx, poly([...sides[0]!.reverse(), ...sides[1]!], false), r.line, 2.4);
  for (const e of [-1, 1]) {
    const at: Vec3 = [e * 158, 474, 0];
    if (project(view, at)[2] < -40) continue;
    const [x, y] = flat(view, at);
    piece(ctx, poly([[x - 7, y], [x + 7, y], [x + 7, y + 46], [x - 7, y + 46]]), strap);
    piece(ctx, poly([[x - 10, y + 16], [x + 10, y + 16], [x + 10, y + 28], [x - 10, y + 28]]), STEEL);
  }
}

export function drawBoonie(ctx: Ctx, c: CharacterData, view: View): void {
  const r = clothRamp(c.tints.armor!);
  const band = clothRamp(c.tints.straps!);
  const crown: Shape = (p) => {
    p.moveTo(CX - 152, 246);
    p.bezierCurveTo(CX - 152, 150, CX - 136, 92, CX - 104, 78);
    p.quadraticCurveTo(CX, 58, CX + 104, 78);
    p.bezierCurveTo(CX + 136, 92, CX + 152, 150, CX + 152, 246);
    p.closePath();
  };
  piece(ctx, crown, r, () => {
    fill(ctx, (p) => { p.moveTo(CX + 64, 60); p.quadraticCurveTo(CX + 92, 140, CX + 84, 260); p.lineTo(CX + 200, 260); p.lineTo(CX + 200, 60); }, r.shade);
    pen(ctx, [[CX - 120, 100], [CX, 84], [CX + 120, 100]], 3, r.line);
    fill(ctx, (p) => { p.moveTo(CX - 170, 184); p.quadraticCurveTo(CX, 158, CX + 170, 184); p.lineTo(CX + 170, 216); p.quadraticCurveTo(CX, 190, CX - 170, 216); }, band.base);
    // Loops, and a tag on the left, which turn with the head.
    for (let i = -6; i <= 6; i++) {
      const a = (i * Math.PI) / 6.5;
      const at: Vec3 = [152 * Math.sin(a), 190, 150 * Math.cos(a)];
      const [x, , near] = project(view, at);
      if (near < 10) continue;
      const y = 200 - 13 * (1 - ((x - CX) / 152) ** 2);
      pen(ctx, [[x, y - 20], [x, y], [x, y + 20]], 7, r.shade, 'end');
      if (i === 1) piece(ctx, poly([[x + 8, y - 18], [x + 46, y - 16], [x + 46, y + 12], [x + 8, y + 10]]), clothRamp(c.tints.accent!));
    }
  });
  const brim: Shape = (p) => {
    p.moveTo(CX - 246, 272);
    p.bezierCurveTo(CX - 216, 224, CX - 120, 208, CX, 208);
    p.bezierCurveTo(CX + 120, 208, CX + 216, 224, CX + 246, 272);
    p.bezierCurveTo(CX + 190, 284, CX + 100, 258, CX, 262);
    p.bezierCurveTo(CX - 100, 258, CX - 190, 284, CX - 246, 272);
    p.closePath();
  };
  piece(ctx, brim, r, () => {
    fill(ctx, (p) => { p.moveTo(CX - 250, 280); p.quadraticCurveTo(CX - 110, 236, CX, 246); p.quadraticCurveTo(CX + 110, 236, CX + 250, 280); }, r.shade);
    for (const o of [12, 22]) pen(ctx, [[CX - 226, 262 + o * 0.3], [CX - 110, 220 + o], [CX, 214 + o], [CX + 110, 220 + o], [CX + 226, 262 + o * 0.3]], 2, r.line);
  });
}

// ---------------------------------------------------------------- face

/** The strap round the head; the hair falls over it. */
export function drawGoggles(ctx: Ctx, c: CharacterData, b: BodyLook, view: View): void {
  const strap = clothRamp(c.tints.straps!);
  const y = EYE_Y + 4;
  const head = headSurface(c, b);
  const near: Surface = { half: (v) => head.half(v) + 6, front: (v) => head.front(v) + 8, back: (v) => head.back(v) - 8, mid: head.mid };
  around(ctx, near, view, (p, side) => {
    const band: Shape = (q) => { q.rect(CX - OUT, y - 20, 2 * OUT, 34); if (side === 'front') q.rect(CX - 92, y - 24, 184, 42); };
    p.save();
    p.beginPath();
    band(p);
    p.fillStyle = strap.base;
    p.fill('evenodd');
    p.restore();
    for (const e of side === 'front' ? [-1, 1] : [0]) for (const at of [y - 20, y + 14]) pen(p, e ? [[X(e, 92), at], [X(e, OUT), at]] : [[CX - OUT, at], [CX + OUT, at]], 2.4, strap.line, 'end');
  });
}

/** The cups, which hold the bangs down. */
export function drawLenses(ctx: Ctx, c: CharacterData, b: BodyLook, view: View): void {
  if (c.parts.glasses !== 'glasses.goggles' || view.cos < -0.2) return;
  const strap = clothRamp(c.tints.straps!);
  const glass = clothRamp(c.tints.accent!);
  const y = EYE_Y + 4;
  const head = headSurface(c, b);
  const bow = new Seen({ half: () => 134, front: () => head.front(350) + 26, back: () => -60, mid: () => 8 }, view);
  const p = onto(ctx, bow, 'front');
  const inner = onto(ctx, new Seen({ half: () => 130, front: () => head.front(350) + 2, back: () => -60, mid: () => 8 }, view), 'front');
  for (const s of [-1, 1]) piece(inner, ellipse(X(s, 65), y, 60, 54), strap);
  piece(p, poly([[CX - 20, y - 14], [CX + 20, y - 14], [CX + 20, y + 2], [CX - 20, y + 2]]), STEEL);
  for (const s of [-1, 1]) {
    const lens = ellipse(X(s, 65), y, 45, 40);
    piece(p, ellipse(X(s, 65), y, 57, 51), STEEL, () => fill(p, ellipse(X(s, 65) + 8, y + 10, 54, 48), STEEL.shade), 3);
    piece(p, lens, glass, () => {
      fill(p, ellipse(X(s, 65) + 10, y + 16, 44, 36), glass.shade);
      const x = X(s, 65) - 12;
      fill(p, poly([[x, y - 50], [x + 15, y - 50], [x - 14, y + 50], [x - 29, y + 50]]), 'rgba(255,255,255,0.42)');
      fill(p, poly([[x + 24, y - 50], [x + 30, y - 50], [x + 1, y + 50], [x - 5, y + 50]]), 'rgba(255,255,255,0.3)');
    }, 3);
  }
}

/** The lower face with room for the nose; past the chin it goes straight on down. */
function cloth(c: CharacterData, b: BodyLook, off: number, neck: number | null): Surface {
  const head = headSurface(c, b);
  const low = 452;
  const pick = (at: (y: number) => number, by: number, end: number) => (y: number) => {
    const v = at(Math.min(y, low)) + by;
    return neck === null ? v : v + (end - v) * Math.min(1, Math.max(0, (y - low) / 90));
  };
  const nose = (y: number) => 15 * Math.exp(-(((y - 408) / 42) ** 2));
  const n = (neck ?? 0) + 26;
  return { half: pick(head.half, off, n), front: (y) => pick(head.front, off, 78)(y) + nose(y), back: pick(head.back, -off, -84) };
}

/** The bottom of the gaiter, which goes into the collar and stays put when the head turns. */
export function drawGaiterNeck(ctx: Ctx, c: CharacterData, b: BodyLook, view: View): void {
  if (c.parts.mask !== 'mask.gaiter') return;
  const r = clothRamp(c.tints.accent!);
  const s: Surface = { half: () => b.neck + 15, front: () => 66, back: () => -76 };
  around(ctx, s, view, (p, side) => {
    const tube: Shape = (q) => { q.moveTo(CX - OUT, 480); q.lineTo(CX + OUT, 480); q.lineTo(CX + OUT, 606); q.quadraticCurveTo(CX, side === 'front' ? 668 : 606, CX - OUT, 606); q.closePath(); };
    piece(p, tube, r, () => {
      fill(p, (q) => q.rect(CX - OUT, 480, 2 * OUT, side === 'front' ? 92 : 70), r.shade);
      pen(p, [[CX - 110, 590], [CX, 616], [CX + 110, 586]], 4.4, r.line);
    });
  });
}

export function drawMask(ctx: Ctx, c: CharacterData, b: BodyLook, view: View): void {
  const id = c.parts.mask;
  if (!id) return;
  const r = clothRamp(c.tints.accent!);
  if (id === 'mask.gaiter') {
    const seen = around(ctx, cloth(c, b, 7, b.neck), view, (p, side) => {
      const front = side === 'front';
      const tube: Shape = (q) => {
        q.moveTo(CX - OUT, 424);
        if (front) { q.lineTo(CX - 118, 420); q.quadraticCurveTo(CX - 60, 388, CX, 386); q.quadraticCurveTo(CX + 60, 388, CX + 118, 420); } else q.lineTo(CX, 436);
        q.lineTo(CX + OUT, 424);
        q.lineTo(CX + OUT, 536);
        q.lineTo(CX + 108, 536);
        q.quadraticCurveTo(CX, front ? 584 : 540, CX - 108, 536);
        q.lineTo(CX - OUT, 536);
        q.closePath();
      };
      piece(p, tube, r, () => {
        fill(p, (q) => { q.moveTo(X(front ? 1 : -1, 46), 380); q.quadraticCurveTo(X(front ? 1 : -1, 84), 470, X(front ? 1 : -1, 40), 660); q.lineTo(X(front ? 1 : -1, OUT), 660); q.lineTo(X(front ? 1 : -1, OUT), 380); }, r.shade);
        if (front) stroke(p, poly([[CX - OUT, 436], [CX - 118, 432], [CX - 60, 406], [CX, 398], [CX + 60, 406], [CX + 118, 432], [CX + OUT, 436]], false), r.line, 2.4);
        for (const [y, d] of [[500, 22], [530, -12]] as const) pen(p, [[CX - 120, y], [CX - 10, y + d], [CX + 110, y - d * 0.4]], 4.4, r.line);
      });
    });
    const { left, right } = seen.sides(424, 538, 5);
    for (const line of [left, right]) stroke(ctx, poly(line, false), r.line, 2.4);
    return;
  }
  if (id === 'mask.bandana') {
    around(ctx, cloth(c, b, 7, null), view, (p, side) => {
      if (side === 'back') {
        piece(p, poly([[CX - OUT, 424], [CX + OUT, 424], [CX + OUT, 456], [CX - OUT, 456]]), r);
        for (const e of [-1, 1]) piece(p, poly([[X(e, 2), 446], [X(e, 24), 450], [X(e, 44), 530], [X(e, 20), 536]]), r);
        piece(p, ellipse(CX, 441, 19, 16), r);
        return;
      }
      const sheet: Shape = (q) => {
        q.moveTo(CX - OUT, 424); q.lineTo(CX - 118, 418); q.quadraticCurveTo(CX - 60, 388, CX, 386); q.quadraticCurveTo(CX + 60, 388, CX + 118, 418); q.lineTo(CX + OUT, 424);
        q.lineTo(CX + OUT, 456); q.lineTo(CX + 112, 460); q.quadraticCurveTo(CX + 50, 540, CX, 592); q.quadraticCurveTo(CX - 50, 540, CX - 112, 460); q.lineTo(CX - OUT, 456); q.closePath();
      };
      piece(p, sheet, r, () => {
        fill(p, (q) => { q.moveTo(CX + 30, 380); q.quadraticCurveTo(CX + 50, 480, CX, 600); q.lineTo(CX + OUT, 600); q.lineTo(CX + OUT, 380); }, r.shade);
        stroke(p, poly([[CX - 106, 454], [CX - 50, 526], [CX, 576], [CX + 50, 526], [CX + 106, 454]], false), r.light, 4);
        for (const e of [-1, 1]) pen(p, [[X(e, 104), 430], [X(e, 60), 444], [X(e, 30), 480]], 4, r.line);
      });
    });
    return;
  }
  const strap = clothRamp(c.tints.straps!);
  around(ctx, cloth(c, b, 4, null), view, (p, side) => {
    for (const y of side === 'front' ? [412, 458] : [420, 452]) piece(p, poly([[CX - OUT, y], [CX + OUT, y], [CX + OUT, y + 15], [CX - OUT, y + 15]]), strap);
  });
  if (view.cos < -0.45) return;
  const base = cloth(c, b, 12, null);
  const shell: Surface = { ...base, half: (y) => base.half(y) - 2, front: (y) => base.front(y) + 20 * Math.sin(Math.PI * Math.min(1, Math.max(0, (y - 385) / 130))) };
  const p = onto(ctx, new Seen(shell, view), 'front');
  const body: Shape = (q) => {
    q.moveTo(CX, 388); q.bezierCurveTo(CX + 40, 390, CX + 88, 416, CX + 96, 440); q.bezierCurveTo(CX + 92, 480, CX + 50, 520, CX, 522);
    q.bezierCurveTo(CX - 50, 520, CX - 92, 480, CX - 96, 440); q.bezierCurveTo(CX - 88, 416, CX - 40, 390, CX, 388); q.closePath();
  };
  piece(p, body, RUBBER, () => {
    fill(p, (q) => { q.moveTo(CX + 20, 380); q.quadraticCurveTo(CX + 70, 450, CX + 10, 530); q.lineTo(CX + 200, 530); q.lineTo(CX + 200, 380); }, RUBBER.shade);
    pen(p, [[CX - 64, 418], [CX - 30, 402], [CX - 8, 400]], 6, RUBBER.light);
  }, 3);
  const plate = clothRamp(c.tints.armor!);
  const cheek = shell.front(456);
  const filters = [-1, 1].map((e) => ({ at: [e * 72, 470, cheek * 0.66] as Vec3, out: [e * 0.72, 0.22, 0.66] as Vec3 }))
    .sort((a, b) => project(view, a.at)[2] - project(view, b.at)[2]);
  const valve = () => disc(ctx, view, [0, 456, cheek - 2], [0, 0.06, 1], 23, 15, plate, DARK);
  disc(ctx, view, filters[0]!.at, filters[0]!.out, 32, 26, plate, r);
  valve();
  disc(ctx, view, filters[1]!.at, filters[1]!.out, 32, 26, plate, r);
}

// ---------------------------------------------------------------- backpack

const wears = (c: CharacterData, piece: string) => !c.piecesOff?.includes(piece);

/** A bar lying across the back. */
function roll(ctx: Ctx, view: View, [y, z]: readonly [number, number], r: number, half: number, color: Ramp, strap: Ramp): void {
  const end = (e: number): Shape => {
    const [x, v] = flat(view, [e * half, y, z]);
    return ellipse(x, v, Math.max(1, r * Math.abs(view.sin)), r);
  };
  const near = -view.sin >= 0 ? 1 : -1;
  const at = (k: number) => flat(view, [k * half, y, z])[0];
  const [a, b] = [at(-1), at(1)].sort((m, n) => m - n) as [number, number];
  const bar = poly([[a, y - r], [b, y - r], [b, y + r], [a, y + r]]);
  piece(ctx, end(-near), color);
  piece(ctx, bar, color, () => {
    fill(ctx, (p) => p.rect(a, y + r * 0.2, b - a, r), color.shade);
    for (const k of [-0.5, 0.5]) piece(ctx, poly([[at(k) - 9, y - r - 2], [at(k) + 9, y - r - 2], [at(k) + 9, y + r + 2], [at(k) - 9, y + r + 2]]), strap);
  });
  piece(ctx, end(near), color, () => {
    const [x, v] = flat(view, [near * half, y, z]);
    for (const k of [0.66, 0.33]) stroke(ctx, ellipse(x, v, r * k * Math.abs(view.sin), r * k), color.line, 2.4);
  });
}

/** Things behind the bag as seen from here, then the ones in front of it. `depth` is how far back the bag goes. */
export function drawSalvage(ctx: Ctx, c: CharacterData, b: BodyLook, view: View, when: 'before' | 'after'): void {
  const strap = clothRamp(c.tints.straps!);
  const accent = clothRamp(c.tints.accent!);
  const hard = clothRamp(c.tints.armor!);
  const side = b.shoulder - 44;
  const box = (e: 1 | -1) => (when === 'after') === (project(view, [e * side, 700, -150])[2] > project(view, [0, 700, -150])[2]);
  if (wears(c, 'salvager.radio') && box(1)) {
    const at = (x: number, y: number, z: number) => flat(view, [side + x, y, -150 + z]);
    const mast: Pt[] = [at(14, 560, 0), at(17, 420, -6), at(26, 290, -20)];
    pen(ctx, mast, 8, DARK.line, 'end');
    pen(ctx, mast, 4, DARK.base, 'end');
    piece(ctx, ellipse(mast[2]![0], mast[2]![1], 6, 12), accent);
    const w = 16 + 24 * Math.abs(view.sin);
    const [x, y] = at(14, 650, 0);
    piece(ctx, poly([[x - w, y - 90], [x + w, y - 90], [x + w, y + 60], [x - w, y + 60]]), DARK, () => {
      if (-view.sin < 0.3) return;
      piece(ctx, poly([[x - w * 0.7, y - 70], [x + w * 0.7, y - 70], [x + w * 0.7, y - 24], [x - w * 0.7, y - 24]]), STEEL);
      for (const [k, ramp] of [[-0.4, accent], [0.4, STEEL]] as const) piece(ctx, ellipse(x + w * k, y + 12, 9 * Math.abs(view.sin), 9), ramp);
    });
  }
  if (wears(c, 'salvager.canteen') && box(-1)) disc(ctx, view, [-side + 4, 760, -140], [-1, 0, 0], 62, 46, hard, strap);
  if (when === 'before') return;
  if (wears(c, 'salvager.roll')) roll(ctx, view, [492, -150], 46, side + 22, hard, strap);
  if (wears(c, 'salvager.charm') && view.cos < -0.1) {
    const [x, y] = flat(view, [-side * 0.72, 660, -224]);
    pen(ctx, [[x, y], [x + 1, y + 20], [x, y + 40]], 4, DARK.line, 'end');
    stroke(ctx, ellipse(x, y + 52, 13, 13), STEEL.line, 11);
    stroke(ctx, ellipse(x, y + 52, 13, 13), STEEL.base, 6.5);
    piece(ctx, poly([[x - 11, y + 68], [x + 11, y + 70], [x + 9, y + 112], [x - 13, y + 110]]), accent);
  }
}
