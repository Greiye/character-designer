/** Hairstyles: a cap over the skull, flat locks with drawn tips, and tails on spring bones. */
import { sidetails } from '../alice/psx';
import type { Figure } from './figures';
import { chain, type Joint, type PsxMesh, type Vec3, type Vertex, type Weights } from './mesh';
import { bangs, curtain, fall, still, strands, temples, type Style } from './locks';
import { HAIR } from './regions';
import { ON_HEAD, add, cap, lock, spot } from './shapes';

const fringe: Style = (m) => {
  // The fringe is swept to her left, from a parting on the right.
  lock(m, 0, [[-1.6, 180, 8.2], [0.4, 175.8, 11], [2.6, 171.9, 11.4]], [5, 5.4, 3.4], [0.96, 0.22, -0.1], still);
  lock(m, 1, [[1.2, 180, 8], [4, 175.4, 10], [6.4, 170, 8.8]], [5, 5.4, 3.6], [0.84, 0.3, -0.45], still);
  lock(m, 2, [[-2.4, 179.8, 8], [-4.3, 175.4, 9.8], [-5.9, 171, 9]], [4.6, 5, 3], [0.88, -0.24, 0.42], still);
  lock(m, 3, [[-1.9, 180.1, 8.2], [-1.7, 176, 11], [-2.3, 172.8, 11.5]], [3.4, 3.4, 2.4], [1, 0, 0], still);
};

const ponytail: Style = (m, joints) => {
  const TAIL: [Vec3, number, number][] = [
    [[0, 173, -8.6], 2.2, 2.2], [[0, 174, -13], 3.7, 3.2], [[0, 165, -17.4], 4.9, 3.7], [[0, 152, -17.6], 4.4, 3.2], [[0, 139, -16], 3, 2.2], [[0, 127, -15.4], 0.4, 0.4],
  ];
  const bones = chain(joints, 'ponytail', 'head', TAIL.slice(1).map(([p]) => p), { stiffness: 13, drag: 0.22, gravity: 0.35, hitRadius: 0.035, maxAngle: 0.7 });
  const sides = 5;
  m.loft(
    TAIL.map(([p, wide, deep], r) => {
      const [a, b] = [TAIL[Math.max(0, r - 1)]![0], TAIL[Math.min(TAIL.length - 1, r + 1)]![0]];
      const long = Math.hypot(b[1] - a[1], b[2] - a[2]);
      const out: Vec3 = [0, (b[2] - a[2]) / long, -(b[1] - a[1]) / long];
      const w: Weights = r < 2 ? ON_HEAD : r === 5 ? [[bones[3]!, 1]] : [[bones[r - 2]!, 0.5], [bones[r - 1]!, 0.5]];
      return Array.from({ length: sides + 1 }, (_, i): Vertex => {
        const t = (i / sides) * Math.PI * 2;
        const q = add(p, out, Math.cos(t) * -deep);
        q[0] += Math.sin(t) * wide;
        return { p: q, t: spot(HAIR.tail, i / sides, r / (TAIL.length - 1)), w };
      });
    }),
  );
};

const STYLES: Record<string, Style> = {
  'hair.crop': (m) => {
    // Falls over the forehead in loose tips, longer at the temples.
    fall(m, 5.2);
    // Over the ears.
    for (const s of [1, -1]) lock(m, 1, [[7.2 * s, 178.6, 0.6], [9.2 * s, 173, 0.2], [8.8 * s, 167.4, -0.4]], [6.4, 6.8, 5], [0.12 * s, 0, -0.99], still);
  },
  // Clumps fall forward from the crown, longer and shorter in turn.
  'hair.layered': (m) => {
    lock(m, 0, [[-1, 183, 5.6], [-4.4, 179.6, 10.4], [-7, 173, 9.6], [-8, 166.6, 7]], [5, 6, 4.6, 1.6], [0.85, -0.1, 0.5], still);
    lock(m, 1, [[0, 183.4, 6], [-1.6, 179.6, 12], [-3.4, 173.6, 12.6], [-4, 168.8, 11.8]], [5, 6, 4.4, 1.4], [0.98, 0, 0.1], still);
    lock(m, 3, [[1, 183.4, 6], [1.8, 180, 12], [0.6, 174.6, 13], [-0.4, 170.4, 12.4]], [5, 5.4, 3.8, 1.2], [1, 0.05, 0], still);
    lock(m, 2, [[1.4, 183, 5.8], [4.6, 179.6, 11], [5, 173, 11.8], [4.4, 168, 11]], [5, 5.8, 4.4, 1.4], [0.92, 0, -0.35], still);
    lock(m, 0, [[2, 182.8, 4.6], [6.8, 178.6, 8.4], [8.2, 172, 7.8], [8, 166, 5.8]], [5, 6, 4.6, 1.6], [0.7, 0.1, -0.7], still);
    for (const s of [1, -1]) {
      lock(m, 1, [[5 * s, 181.6, -1], [9.2 * s, 176, -1.6], [9.6 * s, 170.4, -2]], [6, 7, 3], [0, 0.1, -1], still);
      lock(m, 2, [[4 * s, 181, -5.6], [7.6 * s, 174.6, -8.6], [7.4 * s, 166.4, -8.4], [6 * s, 160.6, -7.4]], [6, 7, 5.4, 2], [0.7 * s, 0, -0.7], still);
    }
    lock(m, 3, [[0, 181.8, -7], [0, 174.6, -11.4], [0.4, 166, -10.8], [0, 160, -9]], [6.4, 7.4, 6, 2.4], [-1, 0, 0], still);
  },
  // Only the cap: see SIZE.
  'hair.buzz': () => {},
  'hair.afro': () => {},
  'hair.spiky': (m) => {
    fall(m, 3.4);
    // Card spikes: rows of [turn from the front, height angle, length], in degrees and centimeters.
    const SPIKES: readonly (readonly [number, number, number])[] = [
      [0, 62, 8], [32, 58, 8.4], [66, 50, 7.4], [104, 46, 7], [142, 44, 7.6], [180, 42, 7.4], [16, 84, 8.6], [84, 74, 8.8], [150, 70, 8.4], [128, 18, 5.4], [164, 14, 5.4],
    ];
    const rad = Math.PI / 180;
    m.both((side) => {
      for (const [turn, lift, long] of SPIKES) {
        if (side < 0 && (turn === 0 || turn === 180)) continue; // on the middle line
        const dir: Vec3 = [Math.cos(lift * rad) * Math.sin(turn * rad), Math.sin(lift * rad), Math.cos(lift * rad) * Math.cos(turn * rad)];
        const root: Vec3 = [dir[0] * 7.6, 170.6 + dir[1] * 11.4, 0.2 + dir[2] * 9.4];
        const up = turn < 100 ? 0.75 : 0.35;
        const tip = add(add(root, dir, long * 0.75), [0, up, 0], long * 0.6);
        const across: Vec3 = [Math.cos(turn * rad), 0, -Math.sin(turn * rad)];
        const over: Vec3 = [dir[1] * across[2] - dir[2] * across[1], dir[2] * across[0] - dir[0] * across[2], dir[0] * across[1] - dir[1] * across[0]];
        const u = ((turn * 7) % 60) / 100;
        const base = [0, 1, 2, 0].map((k, i): Vertex => {
          const a = (k / 3) * Math.PI * 2;
          return { p: add(add(root, across, Math.sin(a) * 3.4), over, Math.cos(a) * 3), t: spot(HAIR.tail, u + i * 0.13, 0.2), w: ON_HEAD };
        });
        m.loft([base, base.map((v, i): Vertex => ({ ...v, p: tip, t: spot(HAIR.tail, u + i * 0.13, 0.85) }))]);
      }
    });
  },
  'hair.bob': (m) => {
    bangs(m, []);
    temples(m, 160);
    curtain(m, [[173, 8.9, 10.6, 0.36], [165, 10, 11.6, 0.36], [157.4, 9.4, 10.4, 0.36]], still);
  },
  'hair.long': (m, joints) => {
    bangs(m, []);
    temples(m, 156);
    const [a, b, c] = chain(joints, 'hairBack', 'head', [[0, 160, -11.6], [0, 149, -13.8], [0, 138, -14.6], [0, 126, -13.6]], { stiffness: 16, drag: 0.25, gravity: 0.3, hitRadius: 0.03, maxAngle: 0.45 });
    const w: Weights[] = [ON_HEAD, [['head', 0.6], [a!, 0.4]], [[a!, 0.5], [b!, 0.5]], [[b!, 0.5], [c!, 0.5]], [[c!, 1]]];
    curtain(m, [[173, 8.9, 10.8, 0.46], [161, 9.8, 12, 0.5], [149, 11, 14.2, 0.66], [138, 12, 15, 0.74], [125, 10, 14.4, 0.78]], (r) => w[r]!);
    strands(m, joints);
  },
  'hair.twintails': (m, joints) => {
    bangs(m, []);
    temples(m, 163);
    const TAIL: [Vec3, number][] = [[[7.6, 175, -4.6], 1.8], [[11.6, 175, -6], 3.2], [[14.4, 164, -6.6], 3.9], [[15, 150, -5.6], 3.2], [[14.6, 136, -4.6], 0.3]];
    for (const s of [1, -1]) {
      const at = TAIL.map(([[x, y, z]]): Vec3 => [x * s, y, z]);
      const bones = chain(joints, s > 0 ? 'tailL' : 'tailR', 'head', at.slice(1), { stiffness: 12, drag: 0.22, gravity: 0.35, hitRadius: 0.03, maxAngle: 0.8 });
      m.loft(
        TAIL.map(([, r], row) => {
          const w: Weights = row < 2 ? ON_HEAD : row === 4 ? [[bones[2]!, 1]] : [[bones[row - 2]!, 0.5], [bones[row - 1]!, 0.5]];
          return Array.from({ length: 6 }, (_, i): Vertex => {
            const a = (i / 5) * Math.PI * 2;
            const flat: Vec3 = row < 2 ? [0, Math.sin(a) * r, Math.cos(a) * r] : [Math.sin(a) * r * s, 0, Math.cos(a) * r];
            return { p: add(at[row]!, flat), t: spot(HAIR.tail, i / 5, row / 4), w };
          });
        }),
      );
    }
  },
  // Combed back into a knot, the rest loose down to the jaw.
  'hair.halfup': (m, joints) => {
    // From behind the ears, out from under the hair that is tied back.
    curtain(m, [[173, 7.9, 9.6, 0.6], [164, 9.6, 11.4, 0.58], [155.6, 10.2, 11.2, 0.56]], still);
    for (const s of [1, -1]) {
      const [a] = chain(joints, s > 0 ? 'lockL' : 'lockR', 'head', [[7.4 * s, 172, 7.4], [8.4 * s, 158, 6.6]], { stiffness: 26, drag: 0.3, gravity: 0.2, maxAngle: 0.4 });
      lock(m, s > 0 ? 3 : 1, [[1.6 * s, 181, 7.6], [5.6 * s, 176.6, 9.6], [7.8 * s, 168.6, 7.6], [8.2 * s, 158, 7.4]], [5, 5.4, 4.4, 2.8], [0.66 * s, 0.2, -0.72], (i) => (i < 2 ? ON_HEAD : i === 2 ? [['head', 0.6], [a!, 0.4]] : [[a!, 1]]));
      // Ends that turn out behind the ear.
      lock(m, 2, [[8.2 * s, 166, -4.4], [9.8 * s, 159, -5], [13 * s, 156, -5.4]], [5, 5, 3.4], [0, 0.2, 1], still);
    }
    // The end of the knot, two crossed cards.
    for (const x of [0.75, -0.75]) lock(m, 0, [[0, 178.4, -6], [0.4, 184, -10], [-0.6, 186.6, -14.6]], [4.4, 5.8, 4.4], [x, 0.5, 0.4], still);
  },
  // Parted in the middle, a lock to each cheek and a full bun at the nape.
  'hair.updo': (m) => {
    for (const s of [1, -1]) {
      lock(m, s > 0 ? 3 : 1, [[0.8 * s, 182.4, 7], [4.8 * s, 177.6, 10.8], [8.2 * s, 168.8, 8.6], [7.8 * s, 158, 7.8]], [5, 6.2, 5, 2.6], [0.76 * s, 0.2, -0.6], still);
      lock(m, 2, [[6.4 * s, 180, 3], [9.2 * s, 172.6, 1.6], [8.4 * s, 163.6, 0.4]], [5.4, 5.6, 2.4], [0.1 * s, 0, -1], still);
    }
    m.loft([-0.94, -0.5, 0.1, 0.62, 0.96].map((k, r) => Array.from({ length: 9 }, (_, i): Vertex => {
      const a = (i / 8) * Math.PI * 2;
      const flat = Math.sqrt(1 - k * k);
      return { p: [Math.sin(a) * flat * 9, 163.6 + k * 7.2, -13.6 + Math.cos(a) * flat * 5.8], t: spot(HAIR.tail, i / 8, 0.1 + 0.15 * (4 - r)), w: ON_HEAD };
    })));
  },
  'hair.sidetails': sidetails,
  'hair.swept': (m, joints) => {
    fringe(m, joints);
    strands(m, joints);
    ponytail(m, joints);
  },
};
/** How far the cap stands off the skull, where it isn't the usual. */
const SIZE: Record<string, Vec3> = { 'hair.buzz': [1, 0.95, 0.96], 'hair.halfup': [1.04, 1, 1.03], 'hair.afro': [1.62, 1.34, 1.48] };
const SHORT = ['hair.crop', 'hair.layered', 'hair.buzz', 'hair.spiky'];
/** Would stick out through a hat. */
const UPRIGHT = ['hair.crop', 'hair.layered', 'hair.spiky', 'hair.afro'];
export const PSX_HAIR: readonly string[] = Object.keys(STYLES);

/** Without a hairstyle the cap is the bare scalp. */
export function hair(m: PsxMesh, joints: Joint[], { hairline, skull }: Figure, own: string | null | undefined, covered = false): void {
  // A hat holds down hair that stands up.
  const id = covered && own && UPRIGHT.includes(own) ? 'hair.buzz' : own;
  const style = STYLES[id ?? ''];
  const { center, size } = skull;
  const [w, h, d] = SIZE[id ?? ''] ?? [1, 1, 1];
  // Short hair ends higher at the back and follows the head into the neck.
  const short = !style || SHORT.includes(id!);
  const line = short ? hairline.map(([x, y, z], i): Vec3 => (i < 4 ? [x, y, z] : [x * 0.94, Math.max(y, i === 4 ? 165 : 162.6), z * 0.8])) : hairline;
  if (style) cap(m, line, center, [size[0] * w, size[1] * h, size[2] * d], short ? 3 : 6);
  else {
    // Closer to the head, so it runs on from the forehead.
    const close = (p: readonly number[], from: readonly number[], k: number) => p.map((v, i) => from[i]! + (v - from[i]!) * k) as Vec3;
    cap(m, line.map((p) => close(p, center, 0.92)), center, close(size, [0, 0, 0], 0.94), 3);
  }
  style?.(m, joints);
}
