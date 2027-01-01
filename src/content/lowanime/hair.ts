/** Hairstyles of the low-poly anime look: a full cap, a fringe with cut tips, locks beside the face and a curtain behind. */
import { chain, type Joint, type PsxMesh, type Vec3, type Vertex, type Weights } from '../psx/mesh';
import { ON_HEAD, add, lerp, spot } from '../psx/shapes';
import type { Region } from '../psx/regions';

/** The hair's texture. Everything but the cap has see-through tips. */
export const LOCKS = {
  /** Crown at the top edge, hairline at the bottom; the middle of the front at the left. */
  cap: [0, 0, 256, 96],
  /** From one temple to the other. */
  fringe: [0, 96, 128, 64],
  /** One half of the back: its front edge on the left. */
  back: [128, 96, 128, 160],
  side: [0, 160, 64, 96],
  tail: [64, 160, 64, 96],
} as const satisfies Record<string, Region>;

type Style = (m: PsxMesh, joints: Joint[]) => void;
const still = () => ON_HEAD;
const rad = Math.PI / 180;

const CENTER: Vec3 = [0, 170.4, -0.6];
const VOLUME: Vec3 = [10, 13.6, 11.9];
type Rim = readonly Vec3[];
/** Forehead, temple, over the ear, behind it, nape. */
const LONG: Rim = [[0, 176.8, 10.4], [7.9, 174.4, 7.4], [8.9, 169, 1.4], [8, 161, -5.6], [0, 158.6, -9]];
const SHORT: Rim = [[0, 176.8, 10.4], [7.9, 174.4, 7.4], [8.7, 171, 1.6], [7.8, 164.4, -5], [0, 162, -8.6]];

function cap(m: PsxMesh, rim: Rim, size: Vec3): void {
  const crown: Vec3 = [0, 1, -0.1];
  const onto = (d: Vec3): Vec3 => {
    const long = Math.hypot(...d);
    return [0, 1, 2].map((n) => CENTER[n]! + (d[n]! / long) * size[n]!) as Vec3;
  };
  m.both(() =>
    m.loft(
      [0, 0.58, 1].map((k) =>
        rim.map((edge, i): Vertex => {
          const d = [0, 1, 2].map((n) => lerp(crown[n]!, (edge[n]! - CENTER[n]!) / size[n]!, k)) as Vec3;
          const p = onto(d);
          // Flat on top rather than pointed.
          if (!k) p[1] -= 1.1;
          return { p: k === 1 ? edge : p, t: spot(LOCKS.cap, i / (rim.length - 1), k), w: ON_HEAD };
        }),
      ),
    ),
  );
}

/** Hair over the forehead down to `tips`, reaching `wide` degrees to each side; `lift` holds it off the face. */
function fringe(m: PsxMesh, tips: number, wide = 82, lift = 0): void {
  const columns = 5;
  const row = (y: number, w: number, d: number, v: number, arch: number) =>
    Array.from({ length: columns + 1 }, (_, i): Vertex => {
      const s = (i / columns) * 2 - 1;
      const a = s * wide * rad;
      return { p: [Math.sin(a) * w, y - arch * s * s, CENTER[2] + Math.cos(a) * d], t: spot(LOCKS.fringe, i / columns, v), w: ON_HEAD };
    });
  m.loft([row(182.2, 6.4, 8.4, 0, 1.4), row(176.6, 9.8, 12.8 + lift, 0.42, 1), row(tips, 9.7, 12.7 + lift * 1.4, 1, 1.4)]);
}

/** A flat lock along a path; its last width is usually nothing. */
function lock(m: PsxMesh, region: Region, path: readonly Vec3[], widths: readonly number[], across: Vec3, w: (i: number) => Weights = still): void {
  m.loft(path.map((p, i) => [-0.5, 0.5].map((s): Vertex => ({ p: add(p, across, s * widths[i]!), t: spot(region, s + 0.5, i / (path.length - 1)), w: w(i) }))));
}

/** Beside the face, in front of the ears. */
function sides(m: PsxMesh, end: number, wide = 5): void {
  for (const s of [1, -1]) lock(m, LOCKS.side, [[6 * s, 180.4, 6.4], [8.6 * s, 171, 7.6], [7.4 * s, end, 8.8]], [2.4, wide, wide * 0.8], [0.72 * s, 0, -0.7]);
}

/** Around the back. Rows: height, half width, depth behind, where the front edge is (0.5 the side of the head). */
function curtain(m: PsxMesh, rows: readonly (readonly [y: number, w: number, back: number, from: number])[], w: (row: number) => Weights = still): void {
  m.both(() =>
    m.loft(rows.map(([y, wide, back, from], r) => Array.from({ length: 4 }, (_, i): Vertex => {
      const a = lerp(from, 1, i / 3) * Math.PI;
      const c = Math.cos(a);
      return { p: [Math.sin(a) * wide, y, CENTER[2] + c * (c > 0 ? 9 : back)], t: spot(LOCKS.back, i / 3, r / (rows.length - 1)), w: w(r) };
    }))),
  );
}

/** A tapering tail of three sides, swinging from its second row. */
function tail(m: PsxMesh, joints: Joint[], name: string, path: readonly Vec3[], radii: readonly number[], maxAngle: number): void {
  const bones = chain(joints, name, 'head', path.slice(1), { stiffness: 12, drag: 0.22, gravity: 0.35, hitRadius: 0.03, maxAngle });
  m.loft(path.map((p, i) => {
    const w: Weights = i < 2 ? ON_HEAD : i > bones.length ? [[bones[bones.length - 1]!, 1]] : [[bones[i - 2]!, 0.5], [bones[i - 1]!, 0.5]];
    return Array.from({ length: 5 }, (_, k): Vertex => {
      const a = ((k % 4) / 4) * Math.PI * 2;
      const flat: Vec3 = i ? [Math.sin(a), 0, Math.cos(a)] : [Math.sin(a) * 0.6, Math.cos(a), 0];
      return { p: add(p, flat, radii[i]!), t: spot(LOCKS.back, k / 4, 0.1 + (0.72 * i) / (path.length - 1)), w };
    });
  }));
}

/** A solid spike: three sides that meet at the tip. */
function spike(m: PsxMesh, turn: number, lift: number, long: number, thick: number): void {
  const dir: Vec3 = [Math.cos(lift * rad) * Math.sin(turn * rad), Math.sin(lift * rad), Math.cos(lift * rad) * Math.cos(turn * rad)];
  const root = [0, 1, 2].map((n) => CENTER[n]! + dir[n]! * VOLUME[n]! * 0.8) as Vec3;
  const across: Vec3 = [Math.cos(turn * rad), 0, -Math.sin(turn * rad)];
  const over: Vec3 = [dir[1] * across[2] - dir[2] * across[1], dir[2] * across[0] - dir[0] * across[2], dir[0] * across[1] - dir[1] * across[0]];
  const base = [0, 1, 2, 0].map((k, i): Vertex => {
    const a = (k / 3) * Math.PI * 2;
    return { p: add(add(root, across, Math.sin(a) * thick), over, Math.cos(a) * thick), t: spot(LOCKS.cap, 0.1 + 0.26 * i, 0.42), w: ON_HEAD };
  });
  m.loft([base, base.map((v): Vertex => ({ ...v, p: add(add(root, dir, long * 0.85), [0, 1, 0], long * 0.3), t: [v.t[0], LOCKS.cap[3] * 0.92] }))]);
}
function spikes(m: PsxMesh, list: readonly (readonly [turn: number, lift: number, long: number])[], thick = 4.6): void {
  m.both((side) => {
    for (const [turn, lift, long] of list) if (side > 0 || (turn > 0 && turn < 180)) spike(m, turn, lift, long, thick);
  });
}

/** Down the back, on a chain of bones. */
function flowing(m: PsxMesh, joints: Joint[], end: number, wide: number): void {
  const mid = lerp(160, end, 0.5);
  const [a, b] = chain(joints, 'hairBack', 'head', [[0, 160, -11.6], [0, mid, -13.6], [0, end, -13]], { stiffness: 16, drag: 0.25, gravity: 0.3, hitRadius: 0.03, maxAngle: 0.45 });
  const w: Weights[] = [ON_HEAD, ON_HEAD, [['head', 0.6], [a!, 0.4]], [[a!, 0.5], [b!, 0.5]], [[b!, 1]]];
  curtain(m, [[181, 6.6, 9, 0.45], [172.6, 10.1, 12.4, 0.38], [160, 10.8, 12.8, 0.38], [mid, wide, 14.6, 0.6], [end, wide * 0.94, 14, 0.66]], (r) => w[r]!);
}

/** A faceted ball of wound-up hair. */
function bun(m: PsxMesh, at: Vec3, size: Vec3): void {
  m.loft([-0.94, -0.5, 0.1, 0.62, 0.96].map((k, r) => Array.from({ length: 9 }, (_, i): Vertex => {
    const a = (i / 8) * Math.PI * 2;
    const flat = Math.sqrt(1 - k * k);
    return { p: [at[0] + Math.sin(a) * flat * size[0], at[1] + k * size[1], at[2] + Math.cos(a) * flat * size[2]], t: spot(LOCKS.cap, i / 8, 0.16 + 0.17 * (4 - r)), w: ON_HEAD };
  })));
}

const STYLES: Record<string, { rim: Rim; draw: Style; size?: Vec3 }> = {
  'hair.crop': { rim: SHORT, draw: (m) => { fringe(m, 170); sides(m, 165.6, 4.6); } },
  'hair.layered': { rim: SHORT, draw: (m) => { fringe(m, 168.6, 78, 0.5); sides(m, 162.6, 5.4); spikes(m, [[126, 4, 7], [180, -8, 7]]); } },
  'hair.buzz': { rim: SHORT, draw: () => {}, size: [9.4, 13.3, 11.4] },
  'hair.afro': { rim: LONG, draw: () => {}, size: [15.4, 18.4, 16.6] },
  'hair.spiky': { rim: SHORT, draw: (m) => { fringe(m, 170.8); sides(m, 167, 4.6); spikes(m, [[0, 66, 10], [48, 52, 10], [100, 36, 10], [150, 30, 11], [180, 58, 11], [180, 4, 8]]); } },
  'hair.bob': { rim: LONG, draw: (m) => { fringe(m, 167.8); sides(m, 158.6, 5.6); curtain(m, [[181, 6.6, 9, 0.4], [166, 11.2, 12.8, 0.35], [155.6, 10, 11, 0.37]]); } },
  'hair.long': { rim: LONG, draw: (m, joints) => { fringe(m, 167.6); sides(m, 154, 5.6); flowing(m, joints, 128, 12.4); } },
  'hair.twintails': {
    rim: LONG,
    draw: (m, joints) => {
      fringe(m, 167.8);
      sides(m, 159, 5);
      for (const s of [1, -1]) tail(m, joints, s > 0 ? 'tailL' : 'tailR', [[8 * s, 177, -4.6], [12.6 * s, 178, -6], [16.4 * s, 160, -6.6], [15 * s, 130, -5]], [2, 4, 5, 0.6], 0.8);
    },
  },
  'hair.halfup': {
    rim: LONG,
    draw: (m) => {
      curtain(m, [[174, 8.8, 10.6, 0.56], [164, 10.6, 12, 0.54], [154.6, 11, 11.6, 0.54]]);
      for (const s of [1, -1]) lock(m, LOCKS.side, [[2 * s, 182.4, 6.2], [7.4 * s, 176.4, 8.2], [8.6 * s, 157, 5.6]], [5, 5, 4.6], [0.66 * s, 0.2, -0.72]);
      spikes(m, [[180, 18, 8]], 4.6);
    },
  },
  // Parted in the middle, a lock to each cheek and a full bun at the nape.
  'hair.updo': {
    rim: LONG,
    draw: (m) => {
      for (const s of [1, -1]) lock(m, LOCKS.side, [[0.4 * s, 183, 6.4], [4.6 * s, 178.4, 11.4], [8.4 * s, 169, 9.4], [7.9 * s, 157.6, 8.4]], [4.4, 6.4, 5.4, 3], [0.8 * s, 0.2, -0.56]);
      bun(m, [0, 163.4, -14], [9.2, 7.4, 6]);
    },
  },
  // A straight fringe, long hair, and a lock tied up on each side.
  'hair.sidetails': {
    rim: LONG,
    draw: (m, joints) => {
      fringe(m, 168);
      sides(m, 150, 5);
      flowing(m, joints, 116, 13);
      for (const s of [1, -1]) tail(m, joints, s > 0 ? 'sideL' : 'sideR', [[6.6 * s, 181, -1], [10.4 * s, 180, -1.6], [13.2 * s, 152, -4.4], [15.6 * s, 122, -6.6]], [1.6, 2.6, 3.4, 0.5], 0.45);
    },
  },
  'hair.swept': {
    rim: LONG,
    draw: (m, joints) => {
      fringe(m, 168.8);
      sides(m, 154, 4.4);
      tail(m, joints, 'ponytail', [[0, 174, -9.6], [0, 175.6, -14.6], [0, 153, -18.4], [0, 126, -15.6]], [2.2, 4.4, 5.4, 0.6], 0.7);
    },
  },
};
export const DOLL_HAIR: readonly string[] = Object.keys(STYLES);
/** Would stick out through a hat. */
const UPRIGHT = ['hair.crop', 'hair.layered', 'hair.spiky', 'hair.afro'];
/** Hair falls over the forehead and shades it. */
export const FRINGED = (id: string | null): boolean => !!id && !['hair.buzz', 'hair.afro', 'hair.halfup', 'hair.updo'].includes(id);
/** Ears show beside it. */
export const EARS_OUT: readonly (string | null)[] = [null, 'hair.buzz', 'hair.halfup'];

export function hair(m: PsxMesh, joints: Joint[], own: string | null | undefined, covered = false): void {
  const id = covered && own && UPRIGHT.includes(own) ? 'hair.buzz' : own;
  const style = STYLES[id ?? ''];
  if (!style) return cap(m, SHORT.map(([x, y, z]): Vec3 => [x * 0.93, y, CENTER[2] + (z - CENTER[2]) * 0.93]), [8.2, 12, 10.2]);
  cap(m, style.rim, style.size ?? VOLUME);
  style.draw(m, joints);
}
