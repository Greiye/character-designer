/** Worn over the clothes or grown on the head: apron, sewn-on patches and horns. Shapes first, then their paint. */
import { Brush, dark, light, mix } from './brush';
import type { PsxColors } from './colors';
import type { Figure } from './figures';
import type { PsxMesh, Vec3, Vertex, Weights } from './mesh';
import { APRON, BODY, apronRegion, torsoY, type Region } from './regions';
import { ON_HEAD, TORSO_HALF, add, blend, ease, legPoint, lerp, spot, torsoAt, trunk, type LegTable, type TorsoTable } from './shapes';
import { skirtGrow, type Outfit } from './wear';

// ---------------------------------------------------------------- shapes

/** The apron below the waist: height, off the body, share of the upper legs. */
const FALL = [[94, 2.8, 0.35], [78, 4.4, 1], [54, 5.6, 1]] as const;
/** Half its width, as a share of the way around to the back. */
const wide = (y: number) => (y > 104 ? lerp(0.36, 0.2, ease(y, 104, 134)) : 0.35);

/** One sheet over whatever is worn: it follows the top down to the waist, then hangs clear of legs and skirts. */
export function apron(m: PsxMesh, { torso, bust }: Figure, dressed: { torso: TorsoTable; leg: LegTable }, outfit: Outfit): void {
  const region = apronRegion(!!outfit.skirt);
  const row = (y: number, place: (around: number) => Vec3, legs: number): Vertex[] =>
    [-wide(y), -1 / TORSO_HALF, 0, 1 / TORSO_HALF, wide(y)].map((around) => {
      const p = place(Math.abs(around));
      if (around < 0) p[0] *= -1;
      const left = 0.5 + 0.5 * Math.sign(around) * ease(Math.abs(around), 0, 0.3);
      const w: Weights = legs ? [['hips', 1 - legs], ['leftUpperLeg', legs * left], ['rightUpperLeg', legs * (1 - left)]] : trunk(y);
      return { p, t: spot(region, (APRON.top - y) / (APRON.top - APRON.hem), 0.5 + p[0] / (2 * APRON.half)), w };
    });
  // On the body's own rows, so it lies flat on its facets.
  const bib = torso.map(([y]) => y).filter((y) => y > 103 && y < 137).reverse();
  m.loft([
    ...bib.map((y) => row(y, (around) => torsoAt(dressed.torso, y, around, 0.9, bust), 0)),
    ...FALL.map(([y, grow, legs]) =>
      row(y, (around) => {
        const p = torsoAt(torso, Math.max(y, 91), around, Math.max(grow, skirtGrow(outfit.skirt, y) + 1), bust);
        // Flat across both thighs, so it lies on them when they are raised.
        const lap = legPoint(dressed.leg, y, 0)[2] + (around > 0.3 ? 0.4 : 1.6);
        return [p[0], y, y < 91 ? Math.max(p[2], lap) : p[2]];
      }, legs),
    ),
  ]);
}

/** Where the two pieces of cloth are: on the trousers and on the vest. */
const [PX, PY, PW, PH] = BODY.pouch;
const PATCH: Record<'leg' | 'vest', Region> = { leg: [PX, PY, PW / 2, PH], vest: [PX + PW / 2, PY, PW / 2, PH] };

/** Patches are shapes of their own, because both halves of a body share their pixels. */
export function patches(m: PsxMesh, figure: Figure, dressed: { torso: TorsoTable; leg: LegTable }, outfit: Outfit): void {
  if (outfit.bottom?.id === 'bottom.patched' && !outfit.skirt) {
    /** Within one facet of the leg. */
    const onLeg = (facet: number) => {
      const at = (y: number, k: number): Vertex => {
        const [a, b] = [legPoint(dressed.leg, y, facet), legPoint(dressed.leg, y, facet + 1)];
        const out: Vec3 = [b[2] - a[2], 0, a[0] - b[0]];
        const long = -Math.hypot(out[0], out[2]);
        return {
          p: add([0, 1, 2].map((n) => lerp(a[n]!, b[n]!, k)) as Vec3, out, 0.45 / long),
          t: spot(PATCH.leg, (k - 0.1) / 0.8, (49.6 - y) / 10.4),
          w: blend(-y, ['leftUpperLeg', 'leftLowerLeg'], [-50.8], [5]),
        };
      };
      m.loft([[at(49.6, 0.14), at(49, 0.9)], [at(39.8, 0.1), at(39.2, 0.86)]]);
    };
    let first = true;
    // Left knee, and the back of the right leg.
    m.both(() => {
      onLeg(first ? 0 : 3);
      first = false;
    });
  }
  if (outfit.top?.id === 'top.vest') {
    const at = (y: number, u: number): Vertex => ({ p: torsoAt(dressed.torso, y, u / TORSO_HALF, 0.5, figure.bust), t: spot(PATCH.vest, (u - 4.1) / 0.85, (115.4 - y) / 8.4), w: trunk(y) });
    m.loft([[at(115.4, 4.22), at(114.6, 4.97)], [at(107, 4.1), at(106.4, 4.86)]]);
  }
}

/** From the temple up and over the ear, down behind it, and out again at the tip: place and thickness. */
const HORN: readonly (readonly [...Vec3, number])[] = [
  [5.6, 175, 6, 2.6], [8.6, 180.4, 5, 3.3], [9.9, 181.4, -1, 3.1], [10.3, 177.4, -6, 2.4], [11.2, 178.8, -11.4, 1.5], [13.2, 185.6, -12.6, 0],
];
export function horns(m: PsxMesh): void {
  const sides = 5;
  const points = HORN.map(([x, y, z]): Vec3 => [x, y, z]);
  m.both(() =>
    m.loft(
      HORN.map(([, , , r], i) => {
        const [a, b] = [points[Math.max(0, i - 1)]!, points[Math.min(points.length - 1, i + 1)]!];
        const dir = unit(add(b, a, -1));
        // Out from the head, square to the horn.
        const out = unit(add([1, 0.15, 0], dir, -(dir[0] + 0.15 * dir[1])));
        const up: Vec3 = [dir[1] * out[2] - dir[2] * out[1], dir[2] * out[0] - dir[0] * out[2], dir[0] * out[1] - dir[1] * out[0]];
        return Array.from({ length: sides + 1 }, (_, s): Vertex => {
          const t = ((s + 0.5) / sides) * Math.PI * 2;
          return { p: add(add(points[i]!, out, Math.cos(t) * r), up, Math.sin(t) * r), t: spot(BODY.horn, s / sides, i / (HORN.length - 1)), w: ON_HEAD };
        });
      }),
    ),
  );
}
const unit = (v: Vec3): Vec3 => {
  const long = Math.hypot(...v) || 1;
  return [v[0] / long, v[1] / long, v[2] / long];
};

// ---------------------------------------------------------------- paint

/** A square of other cloth, sewn on with coarse stitches. `size` is half its width and height, `px` the thickness of a line. */
function patch(b: Brush, x: number, y: number, [w, h]: readonly [number, number], color: string, thread: string, px: number, lean = 0.12): void {
  const at = (u: number, v: number) => [x + u * w - v * h * lean, y + v * h + u * w * lean] as const;
  const outline = [at(-1, -1), at(1, -0.94), at(0.95, 1), at(-0.96, 0.95)] as const;
  b.shape(outline, color).line([...outline, outline[0]], px, thread, 0.9);
  for (const k of [-0.7, -0.23, 0.23, 0.7]) {
    for (const s of [-1, 1]) b.line([at(k, s * 0.76), at(k, s * 1.24)], px, thread, 0.95).line([at(s * 0.76, k), at(s * 1.24, k)], px, thread, 0.95);
  }
}

const cordOf = (c: PsxColors) => mix(c.straps, '#e9dcc0', 0.5);

export function paintApron(ctx: CanvasRenderingContext2D, c: PsxColors, o: Outfit): void {
  const cloth = c.straps;
  // Neck strap and waist cord run on over the top.
  const t = new Brush(ctx, BODY.torso, 80);
  const strap = [[53, torsoY(133)], [58, torsoY(142)], [66, torsoY(150)]] as const;
  t.line(strap.map(([x, y]) => [x + 2, y] as const), 11, '#170f1e', 0.35).line(strap, 9, dark(cloth, 0.65)).line(strap, 6.4, light(cloth, 0.12));
  const cord = cordOf(c);
  const y = torsoY(103.4);
  t.line([[0, y + 2], [t.w, y + 2]], 6, '#170f1e', 0.4).line([[0, y], [t.w, y]], 4.4, dark(cord, 0.6)).line([[0, y - 0.6], [t.w, y - 0.6]], 2.6, cord);
  // Tied behind; the other half mirrors it.
  for (const [w, color] of [[4.4, dark(cord, 0.65)], [2.4, cord]] as const) {
    t.line([[t.w, y], [t.w - 13, y + 2], [t.w - 17, y + 14], [t.w - 8, y + 13], [t.w, y + 1]], w, color).line([[t.w, y], [t.w - 6, y + 22], [t.w - 5, y + 42]], w, color);
  }
  t.done();

  // The sheet lies on its side in its region. From here on in centimeters: x across, y down from its top edge.
  const region = apronRegion(!!o.skirt);
  const b = new Brush(ctx, region, 81);
  const [long, across] = [APRON.top - APRON.hem, 2 * APRON.half];
  ctx.transform(0, b.h / across, b.w / long, 0, 0, b.h / 2);
  const [half, waist] = [APRON.half, APRON.top - 103.4];
  const all: Region = [-half, 0, across, long];
  b.box(...all, cloth).strokes(cloth, 260, 9, 1.5, all, 0.09);
  b.shade([[0, 0.12], [0.36, -0.12], [0.44, 0.06], [1, -0.2]], false, all).shade([[0, -0.3], [0.22, 0], [0.5, 0.1], [0.78, 0], [1, -0.3]], true, all);
  // Heavy cloth: a few folds out of the waist, each running out at its own length.
  for (const [x, end, k] of [[-11, 17, 0.24], [-4, 9, 0.3], [5, 12, 0.28], [12, 30, 0.22]] as const) b.fold([x * 0.8, waist + 2], [x * 0.95, waist + end * 0.5], [x, waist + end], 2.4, k);
  b.fold([-6, long - 16], [-7, long - 8], [-6.5, long], 3, 0.18).fold([8, long - 24], [9, long - 10], [8.4, long], 3, 0.18);
  b.fold([-10, waist - 8], [-7, waist - 5], [-3, waist - 1], 1.8, 0.24).fold([10, waist - 11], [8, waist - 5], [3, waist - 1], 1.8, 0.24);
  b.line([[-half, 2.6], [half, 2.6]], 0.8, dark(cloth, 0.6), 0.8).line([[-half, long - 1.2], [half, long - 1.2]], 1.6, dark(cloth, 0.6), 0.8);
  const thread = dark(cloth, 0.82);
  patch(b, 6.6, 13, [2.7, 3.4], dark(cloth, 0.42), thread, 0.6);
  patch(b, -8.6, 68, [4.6, 5.2], dark(cloth, 0.36), thread, 0.7);
  // Waist cord and its bow.
  b.line([[-half, waist + 0.7], [half, waist + 0.7]], 1.7, '#170f1e', 0.4);
  for (const [w, color] of [[1.7, dark(cord, 0.62)], [0.9, cord]] as const) {
    b.line([[-half, waist], [half, waist]], w, color);
    for (const s of [-1, 1]) b.line([[0, waist], [s * 3.6, waist + 1], [s * 4.4, waist + 5.6], [s * 2, waist + 5], [0, waist]], w, color).line([[0, waist], [s * 1.5, waist + 7], [s * 1.2, waist + 14]], w, color);
  }
  b.done();
}

export function paintPatches(ctx: CanvasRenderingContext2D, c: PsxColors): void {
  for (const [region, cloth, seed] of [[PATCH.leg, light(c.pants, 0.16), 82], [PATCH.vest, dark(c.outfitPrimary, 0.3), 83]] as const) {
    const b = new Brush(ctx, region, seed);
    const thread = dark(cloth, 0.85);
    b.box(0, 0, b.w, b.h, cloth).strokes(cloth, 40, 9, 1.2, undefined, 0.3).line([[1, 1], [b.w - 1, 1], [b.w - 1, b.h - 1], [1, b.h - 1], [1, 1]], 2.4, dark(cloth, 0.6), 0.9);
    for (const k of [0.16, 0.38, 0.62, 0.84]) for (const s of [0, 1]) b.line([[b.w * k, s * b.h], [b.w * k, s * b.h + (s ? -9 : 9)]], 1.8, thread).line([[s * b.w, b.h * k], [s * b.w + (s ? -6 : 6), b.h * k]], 2.2, thread);
    b.done();
  }
}

export function paintHorns(ctx: CanvasRenderingContext2D): void {
  const b = new Brush(ctx, BODY.horn, 84);
  const bone = '#6a5a94';
  b.box(0, 0, b.w, b.h, bone).strokes(bone, 50, 8, 1.5, undefined, 0.35);
  // Ridges, closer together toward the tip.
  for (let k = 0.07; k < 0.95; k += 0.115 - 0.05 * k) {
    const y = k * b.h;
    b.line([[0, y + 1.6], [b.w * 0.3, y], [b.w * 0.6, y + 1.8], [b.w, y + 0.6]], 2, '#2b2145', 0.8).line([[0, y + 3.4], [b.w * 0.3, y + 1.9], [b.w * 0.6, y + 3.6], [b.w, y + 2.4]], 1, '#b3a3d6', 0.55);
  }
  b.shade([[0, -0.35], [0.12, 0], [0.7, 0], [1, -0.5]]).done();
}
