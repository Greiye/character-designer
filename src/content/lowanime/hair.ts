/** Hairstyles of the ultra low poly standard: a cap over the skull, and ridged locks of it that keep their own shape from every side. */
import { chain, type Joint, type PsxMesh, type Vec3, type Vertex, type Weights } from '../psx/mesh';
import { ON_HEAD, add, lerp, spot } from '../psx/shapes';
import type { Region } from '../psx/regions';
import { overSkull } from './figures';

/** The hair's texture. */
export const LOCKS = {
  /** Crown at the top edge, hairline at the bottom; the middle of the front at the left. */
  cap: [0, 0, 256, 96],
  /** Once around a tail. */
  tail: [0, 96, 128, 160],
  /** One half of the back: its front edge on the left. */
  back: [128, 96, 64, 160],
  /** One lock, root at the top. */
  lock: [192, 96, 64, 160],
} as const satisfies Record<string, Region>;

type Style = (m: PsxMesh, joints: Joint[]) => void;
const still = () => ON_HEAD;
const COLUMNS = 6;

/** Where the hair ends, by column of the skull. */
const LONG = [173.9, 173.7, 172.2, 170.3, 163.6, 161, 160.6];
const SHORT = [173.9, 173.7, 172.2, 170.6, 165.4, 163, 162.6];

/** `off`: how far it stands off at the crown, the widest place, above the edge and at the edge. */
function cap(m: PsxMesh, line: readonly number[], off: readonly [number, number, number, number] = [1.2, 1.25, 1.3, 0.35]): void {
  const row = (r: number) =>
    Array.from({ length: COLUMNS + 1 }, (_, c): Vertex => {
      const y = [178.5, 176.5, 176.5 * 0.45 + line[c]! * 0.55, line[c]!][r]!;
      return { p: r ? overSkull(c, y, off[r]) : [0, 178.5 + off[0], -2], t: spot(LOCKS.cap, c / COLUMNS, r / 3), w: ON_HEAD };
    });
  m.both(() => m.loft([0, 1, 2, 3].map(row)));
}

/** A point over the skull: column, height, centimeters off it. */
type Over = readonly [s: number, y: number, off: number];
const unit = (v: Vec3): Vec3 => add([0, 0, 0], v, 1 / (Math.hypot(...v) || 1));
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A lock with a ridge along its middle. Its last width is usually next to nothing. */
function lock(m: PsxMesh, path: readonly Over[], widths: readonly number[], ridge = 0.75): void {
  const at = path.map(([s, y, off]) => overSkull(s, y, off));
  m.loft(
    at.map((p, i) => {
      const [a, b] = [at[Math.max(0, i - 1)]!, at[Math.min(at.length - 1, i + 1)]!];
      const out = unit([p[0], (p[1] - 168) * 0.35, p[2] + 1.6]);
      const side = unit(cross(add(b, a, -1), out));
      const w = widths[i]!;
      return [add(add(p, side, -w), out, -0.45), add(p, out, ridge * Math.min(1, w)), add(add(p, side, w), out, -0.45)].map((q, k): Vertex => ({ p: q, t: spot(LOCKS.lock, k / 2, i / (at.length - 1)), w: ON_HEAD }));
    }),
  );
}
const TIP = 0.05;
/** The same lock on both sides. */
const pair = (m: PsxMesh, path: readonly Over[], widths: readonly number[], ridge?: number) => {
  for (const s of [1, -1]) lock(m, path.map(([c, y, off]) => [c * s, y, off] as const), widths, ridge);
};

/** Swept to one side over the brow. */
function bangs(m: PsxMesh): void {
  lock(m, [[0.75, 177, 1.5], [-0.55, 174.6, 1.7], [-1.75, 170.6, 1.5], [-2.45, 165.2, 1.5]], [1.3, 2.5, 1.9, TIP]);
  lock(m, [[0.6, 176.9, 1.3], [0.1, 174.2, 1.55], [-0.35, 171.6, 1.4], [-0.55, 168.9, 1.2]], [1, 1.7, 1.2, TIP]);
  lock(m, [[0.7, 177, 1.5], [1.75, 174.2, 1.6], [2.5, 170, 1.5], [2.75, 164.8, 1.5]], [1.2, 2.2, 1.6, TIP]);
}
/** Falls straight, to just above the eyes. */
function straight(m: PsxMesh, end = 169.6): void {
  for (const [s, drop] of [[-2, -1.2], [-1, 0.3], [0, 0], [1, 0.4], [2, -1]] as const) lock(m, [[s * 0.6, 177, 1.3], [s, 173.6, 1.7], [s * 1.06, end + drop, 1.2]], [1.3, 2.3, 1.1], 0.5);
}
/** Short, over the top of the forehead. */
function cropped(m: PsxMesh, end: number): void {
  for (const [s, drop] of [[1.9, -0.6], [0.95, 0.5], [0, -0.4], [-0.95, -1.2], [-1.9, 0.2]] as const) lock(m, [[s * 0.55 + 0.5, 177, 1.1], [s, 174.6, 1.7], [s - 0.35, end + drop, 1.1]], [1.6, 2.2, TIP], 0.8);
}
/** In front of the ears. */
const sides = (m: PsxMesh, end: number, wide = 1.5) => pair(m, [[2.7, 173.2, 1.2], [2.95, 168, 1.35], [2.75, lerp(168, end, 0.5), 1.8], [2.6, end, 2]], [1, wide, wide * 0.84, TIP]);

/** Around the back. Rows: height, half width, depth behind, where the front edge is (0.5 the side of the head). */
function curtain(m: PsxMesh, rows: readonly (readonly [y: number, w: number, back: number, from: number])[], w: (row: number) => Weights = still): void {
  m.both(() =>
    m.loft(rows.map(([y, wide, back, from], r) => Array.from({ length: 5 }, (_, i): Vertex => {
      const a = lerp(from, 1, i / 4) * Math.PI;
      const c = Math.cos(a);
      // Ends in points.
      const end = r === rows.length - 1 && i % 2 ? 3 : 0;
      return { p: [Math.sin(a) * wide, y - end, -0.8 + c * (c > 0 ? 8 : back)], t: spot(LOCKS.back, i / 4, r / (rows.length - 1)), w: w(r) };
    }))),
  );
}

/** A round tail that tapers to its tip, swinging from its second row. */
function tail(m: PsxMesh, joints: Joint[], name: string, path: readonly Vec3[], radii: readonly number[], maxAngle: number): void {
  const bones = chain(joints, name, 'head', path.slice(1), { stiffness: 12, drag: 0.22, gravity: 0.35, hitRadius: 0.03, maxAngle });
  m.loft(path.map((p, i) => {
    const w: Weights = i < 2 ? ON_HEAD : i > bones.length ? [[bones[bones.length - 1]!, 1]] : [[bones[i - 2]!, 0.5], [bones[i - 1]!, 0.5]];
    const along = unit(add(path[Math.min(path.length - 1, i + 1)]!, path[Math.max(0, i - 1)]!, -1));
    const depth = unit(cross(along, [1, 0, 0]));
    const wide = unit(cross(depth, along));
    return Array.from({ length: 7 }, (_, k): Vertex => {
      const a = (k / 6) * Math.PI * 2;
      return { p: add(add(p, wide, Math.cos(a) * radii[i]!), depth, Math.sin(a) * radii[i]! * 0.78), t: spot(LOCKS.tail, k / 6, i / (path.length - 1)), w };
    });
  }));
}

/** Down the back, on a chain of bones. */
function flowing(m: PsxMesh, joints: Joint[], end: number, wide: number): void {
  const mid = lerp(158, end, 0.5);
  const [a, b] = chain(joints, 'hairBack', 'head', [[0, 158, -11.4], [0, mid, -13], [0, end, -12.4]], { stiffness: 16, drag: 0.25, gravity: 0.3, hitRadius: 0.03, maxAngle: 0.45 });
  const w: Weights[] = [ON_HEAD, ON_HEAD, [['head', 0.6], [a!, 0.4]], [[a!, 0.5], [b!, 0.5]], [[b!, 1]]];
  curtain(m, [[174, 7.2, 10, 0.56], [168, 8.7, 11.8, 0.53], [158, 9, 12, 0.52], [mid, wide, 13.2, 0.6], [end, wide * 0.8, 12.6, 0.68]], (r) => w[r]!);
}

/** A faceted ball of wound-up hair. */
function bun(m: PsxMesh, at: Vec3, size: Vec3): void {
  m.loft([-0.94, -0.5, 0.1, 0.62, 0.96].map((k, r) => Array.from({ length: 8 }, (_, i): Vertex => {
    const a = (i / 7) * Math.PI * 2;
    const flat = Math.sqrt(1 - k * k);
    return { p: [at[0] + Math.sin(a) * flat * size[0], at[1] + k * size[1], at[2] + Math.cos(a) * flat * size[2]], t: spot(LOCKS.tail, i / 7, 0.1 + 0.15 * (4 - r)), w: ON_HEAD };
  })));
}

const tufts = (m: PsxMesh) => {
  lock(m, [[0.5, 175, 0.9], [0.2, 177.4, 2.5], [-0.3, 178.2, 2.9]], [1.7, 2.1, TIP], 0.8);
  lock(m, [[-1, 174, 0.9], [-1.4, 176.6, 2.4], [-2.1, 177.3, 3.3]], [1.7, 2.1, TIP], 0.8);
  lock(m, [[1.5, 173.8, 0.9], [1.9, 176.4, 2.4], [2.5, 177, 3.2]], [1.7, 2.1, TIP], 0.8);
  lock(m, [[0.1, 176.8, 1.7], [-0.65, 174.6, 2.1], [-1.4, 171.2, 1.3]], [1.3, 1.9, TIP], 0.8);
  lock(m, [[0.9, 176.4, 1.6], [1.25, 174.2, 1.8], [1.7, 171.8, 1.1]], [1.1, 1.5, TIP], 0.8);
};

const STYLES: Record<string, { line: readonly number[]; draw: Style; off?: readonly [number, number, number, number] }> = {
  'hair.crop': {
    line: SHORT,
    draw: (m) => {
      cropped(m, 171.2);
      pair(m, [[2.3, 175.4, 1.3], [2.8, 172.4, 1.7], [2.95, 166.8, 0.9]], [1.5, 1.8, TIP]);
      pair(m, [[5, 176.6, 1.2], [5.3, 172.6, 1.5], [5.2, 167.6, 0.7]], [2, 2.5, TIP]);
    },
  },
  'hair.layered': {
    line: SHORT,
    draw: (m) => {
      bangs(m);
      pair(m, [[2.7, 174.6, 1.3], [3, 169.4, 1.9], [3, 162.6, 1.5]], [1.4, 1.9, TIP]);
      pair(m, [[4.3, 175, 1.3], [4.5, 168, 2], [4.4, 161, 1.8]], [1.8, 2.4, TIP]);
      pair(m, [[5.5, 174, 1.4], [5.5, 166, 1.9], [5.6, 158.6, 2.4]], [1.8, 2.3, TIP]);
    },
  },
  'hair.buzz': { line: SHORT, draw: () => {}, off: [0.3, 0.3, 0.3, 0.15] },
  'hair.afro': {
    line: LONG,
    draw: (m) => {
      const rows = [[184.6, 0.2], [182.4, 8.4], [176.4, 13.2], [169, 13.6], [162.6, 9.4]] as const;
      m.both(() => m.loft(rows.map(([y, r], i) => Array.from({ length: 7 }, (_, c): Vertex => {
        // Open over the face.
        const a = lerp(i < 2 ? 0 : [0, 0, 0.1, 0.34, 0.5][i]!, 1, c / 6) * Math.PI;
        return { p: [Math.sin(a) * r, y - (i === 2 && !c ? 1 : 0), -1.4 + Math.cos(a) * r], t: spot(LOCKS.cap, c / 6, i / 4), w: ON_HEAD };
      }))));
      // From its edge in to the hairline.
      m.both(() => m.loft([[2, 0.1], [3, 0.34], [4, 0.5]].map(([i, k]) => {
        const [[y, r], a] = [rows[i!]!, k! * Math.PI];
        const edge: Vec3 = [Math.sin(a) * r, y, -1.4 + Math.cos(a) * r];
        return [edge, overSkull([0, 0, 1.6, 3, 4][i!]!, [0, 0, 173.9, 169.6, 163.6][i!]!, 0.3)].map((p, n): Vertex => ({ p, t: spot(LOCKS.cap, 0.3 + 0.05 * i!, 0.8 + 0.2 * n), w: ON_HEAD }));
      })));
    },
  },
  'hair.spiky': {
    line: SHORT,
    draw: (m) => {
      tufts(m);
      pair(m, [[2.1, 175.4, 1.3], [2.8, 173, 1.9], [3.3, 169.4, 1.3]], [1.5, 1.9, TIP], 0.8);
      pair(m, [[5, 177, 1.3], [5.2, 174.2, 1.8], [5, 170.2, 1.9]], [2.2, 2.5, TIP], 0.8);
      lock(m, [[3.4, 174, 0.9], [3.9, 176.8, 2.2], [4.7, 177.4, 3.1]], [1.8, 2.1, TIP], 0.8);
      lock(m, [[-3.4, 174, 0.9], [-3.9, 176.8, 2.2], [-4.7, 177.4, 3.1]], [1.8, 2.1, TIP], 0.8);
    },
  },
  'hair.bob': { line: LONG, draw: (m) => { straight(m); sides(m, 157.6, 2); curtain(m, [[174, 7.2, 10, 0.53], [166, 9.4, 12, 0.48], [159.6, 9.2, 11.2, 0.47]]); } },
  'hair.long': { line: LONG, draw: (m, joints) => { bangs(m); sides(m, 152, 1.7); flowing(m, joints, 128, 10.6); } },
  'hair.twintails': {
    line: LONG,
    draw: (m, joints) => {
      bangs(m);
      sides(m, 159);
      for (const s of [1, -1]) tail(m, joints, s > 0 ? 'tailL' : 'tailR', [[6.4 * s, 174, -4.6], [10.6 * s, 175, -6], [14 * s, 162, -7], [14.6 * s, 146, -6.6], [13.4 * s, 129, -5]], [1.3, 2.8, 3.7, 3, TIP], 0.8);
    },
  },
  'hair.halfup': {
    line: LONG,
    draw: (m) => {
      pair(m, [[0.1, 177.6, 1.2], [1.3, 175, 1.9], [2.6, 169, 1.7], [2.9, 158.6, 1.9]], [1.2, 2.3, 2, TIP]);
      pair(m, [[2.4, 177, 1.3], [3.9, 174, 1.7], [5.7, 172.6, 1.7]], [1.2, 1.7, 1]);
      curtain(m, [[172, 7.9, 10.8, 0.6], [164, 9, 12, 0.56], [155, 8.8, 11, 0.58]]);
      lock(m, [[6, 174, 1], [6, 172.2, 3.2], [6, 165, 2.6]], [1.2, 2.4, TIP], 1);
    },
  },
  // Parted in the middle, a lock to each cheek and a full bun at the nape.
  'hair.updo': {
    line: LONG,
    draw: (m) => {
      pair(m, [[0.1, 177.6, 1.2], [1.3, 175, 1.9], [2.6, 169, 1.7], [2.8, 157.6, 1.7]], [1.2, 2.3, 1.9, TIP]);
      pair(m, [[2.4, 176.6, 0.9], [3.7, 172.8, 1.6], [5.2, 166, 1.5]], [0.7, 2.3, 1]);
      bun(m, [0, 163.6, -12.6], [7.2, 6, 5]);
    },
  },
  // A straight fringe, long hair, and a lock tied up on each side.
  'hair.sidetails': {
    line: LONG,
    draw: (m, joints) => {
      straight(m);
      sides(m, 150, 1.6);
      flowing(m, joints, 116, 11);
      for (const s of [1, -1]) tail(m, joints, s > 0 ? 'sideL' : 'sideR', [[5.2 * s, 176.6, -1.4], [9 * s, 177.2, -2], [11.8 * s, 153, -4.4], [13.8 * s, 124, -6.2]], [1, 1.9, 2.6, TIP], 0.45);
    },
  },
  'hair.swept': {
    line: LONG,
    draw: (m, joints) => {
      bangs(m);
      sides(m, 154.6);
      tail(m, joints, 'ponytail', [[0, 173.4, -10.2], [0, 174.2, -13.6], [0, 169.5, -17.6], [0, 158, -18.6], [0, 146, -16.9], [0, 134, -15.2]], [1.3, 2.5, 3.6, 3.8, 2.7, TIP], 0.7);
    },
  },
};
export const DOLL_HAIR: readonly string[] = Object.keys(STYLES);
/** Would stick out through a hat. */
const UPRIGHT = ['hair.crop', 'hair.layered', 'hair.spiky', 'hair.afro'];
/** Ears show beside it. */
export const EARS_OUT: readonly (string | null)[] = [null, 'hair.buzz', 'hair.crop', 'hair.spiky'];

export function hair(m: PsxMesh, joints: Joint[], own: string | null | undefined, covered = false): void {
  const id = covered && own && UPRIGHT.includes(own) ? 'hair.buzz' : own;
  const style = STYLES[id ?? ''];
  // Without hair the skull itself shows.
  if (!style) return cap(m, SHORT, [-0.5, -0.5, -0.5, -0.5]);
  cap(m, style.line, style.off);
  style.draw(m, joints);
}
