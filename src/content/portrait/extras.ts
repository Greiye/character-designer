/** Hats, glasses, earrings and neckwear. */
import type { CharacterData } from '../../core/types';
import { bodySurface, seeBody, type BodyLook } from './body';
import type { HairMotion } from './hair';
import { EAR_Z, EYE_Y, headSurface } from './face';
import { CX, INK, clothRamp, hairRamp, ellipse, fill, inside, pen, poly, rgba, stroke, vertical, type Ctx, type Ramp, type Pt, type Shape } from './kit';
import { drawBoonie, drawFlaps, drawGoggles } from './scavenger';
import { Seen, curve, onto, project, viewAt, type Surface, type Vec3, type View } from './space';

const X = (s: number, o: number) => CX + s * o;
const GOLD = '#e3b85a';

function piece(ctx: Ctx, shape: Shape, r: Ramp, inner?: () => void, width = 2.2): void {
  fill(ctx, shape, r.base);
  if (inner) inside(ctx, shape, inner);
  stroke(ctx, shape, r.line, width);
}

const OUT = 420;
const SIDES = ['back', 'front'] as const;

export function drawNeckwear(ctx: Ctx, c: CharacterData, b: BodyLook, m: HairMotion, view: View): void {
  const id = c.parts.neck;
  if (!id) return;
  const n = b.neck;
  const wrapped = id === 'acc.scarf';
  const base = bodySurface(b, wrapped ? 14 : 18);
  // A scarf is a thick ring; anything else lies on the neck or the clothes.
  const ring: Surface = {
    half: curve([[506, n + 22], [530, n + 48], [570, n + 58], [604, n + 44], [640, n + 14]]),
    front: curve([[506, 62], [540, 92], [590, 112], [640, 104]]),
    back: curve([[506, -72], [540, -98], [590, -104], [640, -84]]),
  };
  const seen = id === 'neck.choker' ? seeBody(b, view, 1.5) : new Seen(wrapped ? ring : base, view);
  for (const side of SIDES) drawNeckSide(onto(ctx, seen, side), c, b, m, side, onto(ctx, new Seen(base, view), side));
}

function drawNeckSide(ctx: Ctx, c: CharacterData, b: BodyLook, m: HairMotion, side: 'front' | 'back', chest: Ctx): void {
  const r = clothRamp(c.tints.accent!);
  const n = b.neck;
  if (c.parts.neck === 'neck.choker') {
    const low = side === 'front' ? 32 : 8;
    const band: Shape = (p) => {
      p.moveTo(CX - OUT, 518);
      p.lineTo(CX - n, 518);
      p.quadraticCurveTo(CX, 518 + low, CX + n, 518);
      p.lineTo(CX + OUT, 518);
      p.lineTo(CX + OUT, 535);
      p.lineTo(CX + n, 535);
      p.quadraticCurveTo(CX, 535 + low, CX - n, 535);
      p.lineTo(CX - OUT, 535);
      p.closePath();
    };
    piece(ctx, band, r);
    if (side === 'back') return;
    const swing = m.x * 0.15;
    fill(ctx, ellipse(CX + swing, 564, 8, 9), GOLD);
    stroke(ctx, ellipse(CX + swing, 564, 8, 9), '#7a5523', 2);
    fill(ctx, ellipse(CX + swing - 2.5, 561, 2.4, 2.4), '#fff');
  } else if (c.parts.neck === 'neck.pendant') {
    if (side === 'back') {
      for (const s of [-1, 1]) pen(ctx, [[X(s, n + 14), 556], [X(s, n * 0.6), 552], [CX, 556]], 3.4, '#a87c33');
      return;
    }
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
    if (side === 'front') piece(chest, tail, r, () => {
      fill(chest, (p) => p.rect(CX - 52, 580, 60, 300), r.shade);
      for (const y of [810, 828]) pen(chest, [[CX - 130, y - 4], [CX - 60, y + 4], [CX + 10, y]], 6, r.light);
      pen(chest, [[CX - 70, 610], [CX - 84, 700], [CX - 78, 800]], 3.4, r.line);
    });
    const wrap = band(rim(n + 35, 518, side === 'front' ? -28 : -4, side), rim(n + 39, 612, side === 'front' ? -26 : 10, side));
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

/** Earrings on the ears nearer or further than the head. */
export function drawEarrings(ctx: Ctx, c: CharacterData, m: HairMotion, view: View, near: boolean): void {
  const id = c.parts.earrings;
  if (!id) return;
  const w = 121 + 7 * (c.shape?.faceWidth ?? 0);
  for (const s of [-1, 1]) {
    if (-s * view.sin > 0.1 !== near) continue;
    const [x, y] = project(view, [s * w, 398, -4 + EAR_Z]);
    if (id === 'earrings.hoops') {
      const d = m.x * 0.18;
      const k = 0.35 + 0.65 * Math.abs(view.sin);
      stroke(ctx, ellipse(x + d, y + 21, 19 * k, 19), '#7a5523', 6);
      stroke(ctx, ellipse(x + d, y + 21, 19 * k, 19), GOLD, 3.2);
    } else {
      const r = clothRamp(c.tints.accent!);
      fill(ctx, ellipse(x, y, 6.5, 6.5), r.base);
      stroke(ctx, ellipse(x, y, 6.5, 6.5), r.line, 1.9);
      fill(ctx, ellipse(x - 2, y - 2, 2, 2), '#fff');
    }
  }
}

export function drawGlasses(flat: Ctx, c: CharacterData, b: BodyLook, view: View): void {
  const id = c.parts.glasses;
  if (!id) return;
  if (id === 'glasses.goggles') return drawGoggles(flat, c, b, view);
  const r = clothRamp(c.tints.accent!);
  const shades = id === 'glasses.shades';
  const y = EYE_Y + 6;
  // The lenses sit on a gentle bow in front of the eyes.
  const head = headSurface(c, b);
  const bow = new Seen({ half: () => 128, front: () => head.front(350) + 16, back: () => -60, mid: () => 10 }, view);
  const ctx = onto(flat, bow, 'front');
  for (const s of [-1, 1]) {
    const lens: Shape = shades
      ? (p) => {
          p.moveTo(X(s, 18), y - 26);
          p.lineTo(X(s, 112), y - 30);
          p.quadraticCurveTo(X(s, 116), y + 22, X(s, 76), y + 30);
          p.quadraticCurveTo(X(s, 26), y + 32, X(s, 18), y - 26);
          p.closePath();
        }
      : ellipse(X(s, 66), y, 47, 42);
    if (shades) fill(ctx, lens, vertical(ctx, y - 30, y + 32, [[0, 'rgba(28,24,38,0.96)'], [1, 'rgba(70,58,92,0.84)']]));
    else fill(ctx, lens, 'rgba(225,240,255,0.14)');
    inside(ctx, lens, () => {
      const x = X(s, 68) - 16;
      fill(ctx, poly([[x, y - 50], [x + 17, y - 50], [x - 15, y + 50], [x - 32, y + 50]]), `rgba(255,255,255,${shades ? 0.16 : 0.22})`);
    });
    stroke(ctx, lens, INK, 4.6);
    stroke(ctx, lens, r.base, 2);
    // Arm back to the ear, on the side that shows.
    const side = -s * view.sin;
    if (side > -0.05) {
      const arm = ([[s * 113, y - 12, 62], [s * 121, y - 12, 26], [s * 120, y - 8, -8 + EAR_Z], [s * 119, y + 6, -20 + EAR_Z]] as Vec3[]).map((at) => project(view, at).slice(0, 2) as unknown as Pt);
      pen(flat, arm, 5, INK);
    }
  }
  pen(ctx, [[CX - 20, y - 8], [CX, y - 15], [CX + 20, y - 8]], 5, INK);
}

/** A dome over the hair, from its crown down. */
const dome = (top: number, w: number, deep: number): Surface => {
  const round = (k: number) => curve([[top, 0], [top + 1.5, 0.22 * k], [top + 7, 0.42 * k], [top + 20, 0.65 * k], [top + 45, 0.83 * k], [top + 90, 0.96 * k], [top + 150, k]]);
  const [half, front, back] = [round(w), round(deep), round(-deep - 14)];
  return { half, front, back };
};

/**
 * A level line round a hat `w` wide, tipped back by `tilt`, as flat art. Front
 * and back meet at the sides.
 */
const rim = (w: number, y: number, tilt: number, side: 'front' | 'back'): Pt[] => {
  const points: Pt[] = [[CX - OUT, y]];
  for (let i = -20; i <= 20; i++) {
    const a = (i / 20) * (Math.PI / 2);
    points.push([CX + w * Math.sin(a), y + (side === 'front' ? -tilt : tilt) * Math.cos(a)]);
  }
  return [...points, [CX + OUT, y]];
};
const band = (upper: Pt[], lower: Pt[]): Shape => poly([...upper, ...[...lower].reverse()]);

/** The edge of a dome against the sky. */
function outlineTop(ctx: Ctx, seen: Seen, y0: number, y1: number, color: string): void {
  const { left, right } = seen.sides(y0, y1, 4);
  stroke(ctx, poly([...[...left].reverse(), ...right], false), color, 2.2);
}

/** A line around the head at a height that may change with the angle, as seen from this side. */
function loop(view: View, at: (a: number) => Vec3, from: number, to: number, n = 40): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const [x, y] = project(view, at(from + ((to - from) * i) / n));
    return [x, y] as Pt;
  });
}

export function drawHat(ctx: Ctx, c: CharacterData, b: BodyLook, facing: View): void {
  const id = c.parts.hat;
  // A cap worn backwards is a cap that looks the other way.
  const turned = id === 'hat.capBack';
  const view = turned ? viewAt(facing.yaw + Math.PI, -facing.pitch) : facing;
  if (!id) return;
  if (id === 'hat.flaps') return drawFlaps(ctx, c, view);
  if (id === 'hat.boonie') return drawBoonie(ctx, c, view);
  const r = clothRamp(c.tints.accent!);
  if (id === 'acc.headband') {
    // Over the head from ear to ear, lying on the hair a little in front of the crown.
    const arc = (z: number) => (a: number): Vec3 => {
      const k = Math.sqrt(1 - (z / 150) ** 2);
      return [148 * k * Math.sin(a), 268 - 184 * k * Math.cos(a), z];
    };
    const [front, behind] = [arc(66), arc(38)];
    const angles = Array.from({ length: 49 }, (_, i) => ((i / 24 - 1) * Math.PI) / 2)
      .filter((a) => { const [, , near] = project(view, front(a)); return near > -4; });
    if (angles.length < 2) return;
    const line = (at: (a: number) => Vec3) => angles.map((a) => project(view, at(a)).slice(0, 2) as unknown as Pt);
    const [lower, upper] = [line(front), line(behind)];
    piece(ctx, poly([...upper, ...[...lower].reverse()]), r, () => stroke(ctx, poly(upper, false), r.light, 7));
    return;
  }
  const on = (s: Surface, draw: (ctx: Ctx, side: 'front' | 'back') => void) => {
    const seen = new Seen(s, view);
    for (const side of SIDES) draw(onto(ctx, seen, side), side);
    return seen;
  };
  const shadeSide = (p: Ctx, seen: Surface, y1: number, side: 'front' | 'back') =>
    fill(p, (q) => {
      const s = side === 'front' ? 1 : -1;
      q.moveTo(X(s, 50), 40);
      q.quadraticCurveTo(X(s, seen.half(180) * 0.75), 140, X(s, seen.half(240) * 0.62), y1);
      q.lineTo(X(s, OUT), y1);
      q.lineTo(X(s, OUT), 40);
    }, r.shade);

  if (id === 'hat.cap' || id === 'hat.beanie' || turned) {
    const cap = id !== 'hat.beanie';
    const tilt = turned ? 4 : 26;
    const top = cap ? 72 : 60;
    const s = cap ? dome(72, 149, 146) : dome(60, 147, 146);
    on(s, (p, side) => {
      const crown = band(rim(149, top + 1, 0, side), rim(149, 258, tilt, side));
      fill(p, crown, r.base);
      inside(p, crown, () => {
        shadeSide(p, s, 330, side);
        if (cap) for (const e of [-1, 1]) pen(p, [[X(e, 4), 76], [X(e, 62), 130], [X(e, 72), 226]], 2.4, r.line);
        if (turned && side === 'back') {
          // The gap above the strap, over the forehead.
          const gap: Shape = (q) => { q.moveTo(CX - 46, 236); q.bezierCurveTo(CX - 40, 176, CX + 40, 176, CX + 46, 236); q.closePath(); };
          piece(p, gap, hairRamp(c.tints.hair!));
        }
        if (!cap) for (let i = -5; i <= 5; i++) pen(p, [[CX + i * 10, 64], [CX + i * 25, 130], [CX + i * 29, 230]], 3.4, r.shade);
      });
      stroke(p, poly(rim(149, 258, tilt, side), false), r.line, 2.2);
    });
    outlineTop(ctx, new Seen(s, view), top, 258, r.line);
    if (!cap) {
      on(dome(56, 155, 154), (p, side) => {
        piece(p, band(rim(155, 206, 24, side), rim(155, 268, 24, side)), r, () => {
          for (let i = -7; i <= 7; i++) pen(p, [[CX + i * 21, 160], [CX + i * 21, 310]], 4.4, r.shade);
        });
      });
      return;
    }
    const [bx, by] = project(view, [0, 72, 0]);
    piece(ctx, ellipse(bx, by, 12, 8), r);
    // The visor: a curved tongue over the eyes. From behind the head hides it.
    if (view.cos < -0.35) return;
    const near = (a: number): Vec3 => [148 * Math.sin(a), 262 - 34 * Math.cos(a), 144 * Math.cos(a)];
    const far = (a: number): Vec3 => [156 * Math.sin(a), 284 - 14 * Math.cos(a), 142 * Math.cos(a) + 88 * Math.max(0, Math.cos(a)) ** 0.6];
    const q = Math.PI / 2 - 0.04;
    // Each half by itself, or the two would cancel out from the side.
    const halves = [-q, q].sort((a, b) => project(view, far(a))[2] - project(view, far(b))[2])
      .map((end) => ({ inner: loop(view, near, end, 0), outer: loop(view, far, 0, end) }));
    for (const h of halves) stroke(ctx, poly([...h.inner, ...h.outer]), r.line, 4.4);
    for (const h of halves) {
      fill(ctx, poly([...h.inner, ...h.outer]), r.base);
      const lip = h.outer.map(([x, y], i) => {
        const [ix, iy] = h.inner[h.inner.length - 1 - i]!;
        return [x + (ix - x) * 0.3, y + (iy - y) * 0.3] as Pt;
      });
      fill(ctx, poly([...h.outer, ...lip.reverse()]), r.shade);
    }
    return;
  }
  if (id === 'hat.sun') {
    // Woven straw; round, so it looks the same from every side.
    const crown: Shape = (p) => {
      p.moveTo(CX - 144, 236);
      p.bezierCurveTo(CX - 146, 110, CX - 104, 72, CX - 40, 78);
      p.quadraticCurveTo(CX, 86, CX + 40, 78);
      p.bezierCurveTo(CX + 104, 72, CX + 146, 110, CX + 144, 236);
      p.closePath();
    };
    const weave = (y0: number, y1: number, w: number) => {
      for (let y = y0; y < y1; y += 15) pen(ctx, [[CX - w, y + 8], [CX, y - 6], [CX + w, y + 8]], 2, rgba(r.shade, 0.9));
    };
    piece(ctx, crown, r, () => {
      fill(ctx, (p) => { p.moveTo(CX + 60, 60); p.quadraticCurveTo(CX + 82, 140, CX + 78, 250); p.lineTo(CX + 200, 250); p.lineTo(CX + 200, 60); }, rgba(r.shade, 0.7));
      weave(104, 180, 160);
      fill(ctx, (p) => { p.moveTo(CX - 160, 190); p.quadraticCurveTo(CX, 164, CX + 160, 190); p.lineTo(CX + 160, 250); p.lineTo(CX - 160, 250); }, r.deep);
    });
    const brim: Shape = (p) => {
      p.moveTo(CX - 286, 282);
      p.bezierCurveTo(CX - 230, 226, CX - 120, 206, CX, 206);
      p.bezierCurveTo(CX + 120, 206, CX + 230, 226, CX + 286, 282);
      p.bezierCurveTo(CX + 210, 276, CX + 110, 256, CX, 256);
      p.bezierCurveTo(CX - 110, 256, CX - 210, 276, CX - 286, 282);
      p.closePath();
    };
    piece(ctx, brim, r, () => {
      for (const o of [14, 28]) pen(ctx, [[CX - 270, 268 + o * 0.4], [CX - 130, 222 + o], [CX, 210 + o], [CX + 130, 222 + o], [CX + 270, 268 + o * 0.4]], 2.4, r.shade);
      fill(ctx, (p) => { p.moveTo(CX - 290, 290); p.quadraticCurveTo(CX, 214, CX + 290, 290); }, rgba(r.shade, 0.55));
    });
    return;
  }
  if (id === 'hat.wizard') {
    // Round, so it looks the same from every side; only the bent tip turns.
    const lean = view.cos * 0.8 - view.sin * 0.6;
    const e = lean < 0 ? -1 : 1;
    const at = (x: number) => CX + e * x;
    const tip = (x: number, off = 0) => CX + x * lean + e * off;
    const cone: Shape = (p) => {
      p.moveTo(at(-128), 226);
      p.bezierCurveTo(at(-100), 130, tip(28, -72), 66, tip(6, -8), 14);
      p.quadraticCurveTo(tip(50), -4, tip(96, 8), 30);
      p.quadraticCurveTo(tip(58, 8), 30, tip(34, 26), 62);
      p.bezierCurveTo(at(92), 110, at(116), 170, at(128), 226);
      p.closePath();
    };
    piece(ctx, cone, r, () => {
      fill(ctx, (p) => { p.moveTo(CX + 30, 0); p.quadraticCurveTo(CX + 20, 120, CX + 70, 240); p.lineTo(CX + 200, 240); p.lineTo(CX + 200, 0); }, r.shade);
      pen(ctx, [[at(-70), 130], [at(-10), 150], [at(30), 134]], 3, r.line);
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
    return;
  }
  if (id === 'hat.helmet') {
    const a = clothRamp(c.tints.armor!);
    const s = dome(62, 159, 158);
    on(s, (p, side) => {
      const shell: Shape = side === 'front'
        ? (q) => {
            q.moveTo(CX - OUT, 63);
            q.lineTo(CX + OUT, 63);
            q.lineTo(CX + OUT, 372);
            q.lineTo(CX + 138, 372);
            q.quadraticCurveTo(CX + 134, 286, CX + 108, 262);
            q.quadraticCurveTo(CX, 226, CX - 108, 262);
            q.quadraticCurveTo(CX - 134, 286, CX - 138, 372);
            q.lineTo(CX - OUT, 372);
            q.closePath();
          }
        : band(rim(159, 63, 0, side), rim(159, 372, 14, side));
      fill(p, shell, a.base);
      inside(p, shell, () => {
        fill(p, (q) => q.rect(CX - OUT, 30, 2 * OUT, 380), vertical(ctx, 62, 372, [[0, a.light], [0.35, a.base], [1, a.shade]]));
        stroke(p, poly(rim(159, 262, side === 'front' ? 34 : 20, side), false), a.line, 2.4);
        if (side === 'front') pen(p, [[CX - 90, 130], [CX - 30, 96], [CX + 24, 94]], 8, rgba(a.light, 0.9));
      });
      stroke(p, shell, a.line, 2.6);
      if (side === 'front') piece(p, poly([[CX - 27, 168], [CX + 27, 168], [CX + 22, 214], [CX - 22, 214]]), clothRamp(c.tints.straps!));
    });
    outlineTop(ctx, new Seen(s, view), 62, 240, a.line);
    for (const e of [-1, 1]) {
      const [x, y, z] = project(view, [e * 158, 300, 0]);
      if (z > -20) piece(ctx, ellipse(x, y, 5 + 8 * Math.abs(view.sin), 13), a);
    }
  }
}
