/**
 * Hair cut as one volume: an outline of the whole hairstyle by height, a cap
 * that follows it, and locks laid side by side on it like petals. Every lock
 * says where its two edges run, so neighbors meet and nothing gaps.
 */
import { ON_HEAD, type Body } from './body';
import { hair, lockName, type Barber } from './locks';
import { lerp, type Corner, type Paint, type Sculpt, type Weights } from './sculpt';

/** [height, half-width, front, back], from the top down. */
type Outline = readonly (readonly [number, number, number, number])[];
const BOB: Outline = [
  [181.4, 2, 1.4, -4.4], [180.6, 5, 4.6, -7], [179.2, 7.3, 7, -9], [177.6, 8.7, 9, -10.2], [175.4, 9.5, 10.4, -11.1], [172.4, 10.1, 10.8, -11.7],
  [168, 10.4, 9.8, -12.2], [162.3, 11.5, 9.2, -13], [158, 10.6, 8.6, -11.8], [155.4, 9.1, 7.9, -10.4], [153.6, 8, 7.2, -9.4],
];
const POWER = 0.92;

class Volume {
  constructor(
    private readonly body: Body,
    private readonly outline: Outline,
    /** Pressed flat under a hat above this height. */
    private readonly hat: boolean,
  ) {}
  private row(y: number): [number, number, number] {
    const t = this.outline;
    let i = 1;
    while (i < t.length - 1 && y < t[i]![0]) i++;
    const [a, b] = [t[i - 1]!, t[i]!];
    const k = Math.min(1, Math.max(0, (a[0] - y) / (a[0] - b[0])));
    return [lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)];
  }
  /** A point `off` centimeters above the outline. */
  at(around: number, y: number, off = 0, k?: number, w: Weights = ON_HEAD): Corner {
    let [wide, front, back] = this.row(y);
    if (this.hat && y > 168) {
      const press = Math.min(1, (y - 168) / 4);
      [wide, front, back] = [lerp(wide, wide * 0.84, press), lerp(front, front * 0.88, press), lerp(back, back * 0.86, press)];
      y -= Math.max(0, y - 172) * 0.24;
    }
    const a = around * Math.PI * 2;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    const [x, z] = [Math.sign(s) * Math.abs(s) ** POWER * wide, Math.sign(c) * Math.abs(c) ** POWER * (c > 0 ? front : -back)];
    const up = Math.max(0, (y - 174) / 7.4);
    const l = Math.hypot(x, z) || 1;
    return { ...this.body.onHead([x + (x / l) * off * (1 - up * 0.6), y + off * up, z + (z / l) * off * (1 - up * 0.6)], [around * 70, y], w), k };
  }
  /** The turn at which the outline has this x, in front. */
  turn(x: number, y: number): number {
    const s = Math.min(1, Math.abs(x) / this.row(y)[0]) ** (1 / POWER);
    return (Math.sign(x) * Math.asin(s)) / (Math.PI * 2);
  }
}

interface Petal {
  /** Edges in turns by height, from the top down: [height, one edge, other edge]. The last is the tip. */
  edges: readonly (readonly [number, number, number])[];
  lift?: number;
  shade?: number;
  /** Row where it starts to swing. */
  bend?: number;
}

function petal(s: Sculpt, v: Volume, { edges: given, lift = 0.7, shade = 1, bend }: Petal): void {
  // Always counterclockwise seen from outside.
  const edges = given.map(([y, a, b]) => [y, Math.min(a, b), Math.max(a, b)] as const);
  const n = edges.length;
  const middle = (i: number) => (edges[i]![1] + edges[i]![2]) / 2;
  let w: Weights = ON_HEAD;
  if (bend !== undefined) {
    const [from, to] = [v.at(middle(bend), edges[bend]![0]).p, v.at(middle(n - 1), edges[n - 1]![0]).p];
    w = [[s.joint(`${lockName()}0`, 'head', from, to, { stiffness: 16, drag: 0.25, maxAngle: 0.4, hitRadius: 0.012 }), 1]];
  }
  const rows = edges.map(([y, a, b], i): Corner[] => {
    const own = bend !== undefined && i > bend ? w : ON_HEAD;
    const tip = i === n - 1;
    const h = lift * (i === 0 ? -0.5 : tip ? 0.2 : 1);
    const at = (k: number, off: number, tone: number) => v.at(lerp(a, b, k), y, off, tone * (1 - 0.12 * (i / n)), own);
    if (tip) return Array.from({ length: 6 }, () => at(0.5, -0.1, 0.8));
    return [at(0, -0.75, 0.8), at(0.1, h * 0.75, 1), at(0.46, h * 1.12, 1.04), at(0.9, h * 0.8, 1), at(1, -0.75, 0.8), at(0.5, -1.5, 0.6)];
  });
  const paint: Paint = { ...hair(shade), crease: 30 };
  s.loft(rows.reverse(), paint, { end: true });
}

/** A thin strand through [x, height] points, seen from the front. */
function wisp(s: Sculpt, v: Volume, points: readonly (readonly [x: number, y: number, half: number])[], off: number, shade: number): void {
  const rows = points.map(([x, y, half], i) => {
    const [a, b] = [points[Math.max(0, i - 1)]!, points[Math.min(points.length - 1, i + 1)]!];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(dx, dy);
    const [nx, ny] = [(-dy / l) * half, (dx / l) * half];
    const at = (k: number, lift: number) => v.at(v.turn(x + nx * k, y + ny * k), y + ny * k, off + lift);
    return half ? [at(-1, -half * 0.5), at(0, half * 0.6), at(1, -half * 0.5), at(0, -half)] : Array.from({ length: 4 }, () => at(0, 0));
  });
  s.loft(rows, { ...hair(shade), crease: 30 });
}

/** A lighter leaf lying on the hair: [x, height] around its edge, first the point it fans from. */
function leaf(s: Sculpt, v: Volume, edge: readonly (readonly [number, number])[], off: number, shade: number): void {
  const paint: Paint = { ...hair(shade), crease: 60 };
  const at = ([x, y]: readonly [number, number], lift: number) => v.at(v.turn(x, y), y, lift);
  const middle = edge.reduce(([a, b], [x, y]) => [a + x / edge.length, b + y / edge.length] as [number, number], [0, 0] as [number, number]);
  s.piece(() => {
    edge.forEach((p, i) => {
      const q = edge[(i + 1) % edge.length]!;
      s.tri(paint, at(q, off), at(p, off), at(middle, off + 0.25));
      s.quad(paint, at(p, off), at(q, off), at(q, off - 0.8), at(p, off - 0.8));
    });
  });
}

/** Part on the character's left. */
const PART = 0.066;
const keyed = (keys: readonly (readonly [number, number])[], at: number): number => {
  for (let i = 1; i < keys.length; i++) {
    const [a, b] = [keys[i - 1]!, keys[i]!];
    if (at <= b[0]) return lerp(a[1], b[1], Math.max(0, (at - a[0]) / (b[0] - a[0])));
  }
  return keys[keys.length - 1]![1];
};
/** Hairline of the swept fringe, by turn. */
const HAIRLINE = [[-0.2, 165], [-0.15, 167.6], [-0.115, 168.9], [-0.085, 170], [-0.05, 171.4], [-0.02, 172.6], [0.01, 173.7], [0.04, 174.6], [PART, 175], [0.085, 174], [0.105, 172.4], [0.125, 169.6], [0.15, 166], [0.2, 165]] as const;

const COLUMNS = [-0.5, -0.45, -0.4, -0.35, -0.3, -0.25, -0.2, -0.17, -0.14, -0.115, -0.09, -0.065, -0.04, -0.015, 0.012, 0.038, 0.056, PART, 0.078, 0.1, 0.125, 0.15, 0.18, 0.21, 0.25, 0.3, 0.35, 0.4, 0.45];

export const bob: Barber = (s, b, hat) => {
  const v = new Volume(b, BOB, hat);
  // The cap, open over the forehead.
  const hem = (a: number) => (a < -0.19 && a > -0.31 ? 169.6 : Math.abs(a) >= 0.2 ? 165 : keyed(HAIRLINE, a));
  const tops = [0, 0.24, 0.5, 0.72, 0.88, 1];
  /** The part is a crease; the hair rises beside it. */
  const swell = (a: number, k: number) => {
    const near = Math.max(0, 1 - Math.abs(a - PART) / 0.012);
    const beside = a < PART ? Math.max(0, 1 - (PART - a) / 0.12) : Math.max(0, 1 - (a - PART) / 0.07);
    return hat ? 0 : (beside * 0.75 - near * 1.25) * Math.max(0, 1 - Math.max(0, k - 0.6) / 0.4);
  };
  const ring = (k: number, off = 0, tone?: number) => COLUMNS.map((a) => {
    const front = Math.abs(a) < 0.2;
    const y = lerp(hem(a), 181.4, k);
    return v.at(a, y, off + swell(a, k) - (front ? 0 : 0.5), tone ?? (Math.abs(a - PART) < 1e-6 && k < 0.8 ? 0.7 : 1));
  });
  s.loft([ring(0.09, -2.6, 0.5), ring(0, -1.1, 0.55), ...tops.map((k) => ring(k))], { ...hair(), crease: 34 }, { end: true });
  // The fringe in layers, swept to the character's right.
  if (!hat) {
    leaf(s, v, [[2.3, 179], [3, 176.9], [2.2, 175], [0.6, 174.4], [-1.3, 173.9], [-1.7, 175.2], [0.1, 177.6]], 0.8, 1.33);
    leaf(s, v, [[4.3, 177.7], [6.4, 176], [7.2, 174.4], [6.9, 173.6], [5.4, 174.6], [4.3, 176.2]], 0.55, 1.25);
  }
  wisp(s, v, [[-2.4, 175.4, 0.4], [-4, 173.4, 0.8], [-5.4, 171.2, 0.9], [-6.6, 169, 0.6], [-7.3, 166.8, 0]], 0.2, 0.96);
  wisp(s, v, [[-4.8, 176.2, 0.3], [-6, 174, 0.8], [-7, 171.6, 0.9], [-7.8, 168.8, 0.6], [-8.2, 166.4, 0]], 0.25, 1.02);
  wisp(s, v, [[3, 175.6, 0.35], [2.1, 174, 0.55], [0.7, 172.5, 0.5], [-1.2, 171.2, 0.34], [-3.6, 170.1, 0]], 0.1, 0.84);

  // Dark hair inside, seen through the gaps and from below.
  const inside = (y: number, off: number) => Array.from({ length: 25 }, (_, i) => v.at(0.145 + (0.55 * i) / 24, y, off, 0.8));
  s.loft([inside(156.6, -3.2), inside(156.4, -1.8), inside(162.3, -1.5), inside(168, -1.2), inside(174, -1.2)], { ...hair(0.8), crease: 60 }, { closed: false });
  s.loft([inside(174, -1.4), inside(168, -2.8), inside(156.6, -3.2)], { ...hair(0.6), crease: 60 }, { closed: false });

  // Framing the face; the character's right shows the ear.
  petal(s, v, { edges: [[176.2, -0.094, -0.13], [172, -0.092, -0.132], [167, -0.09, -0.134], [162, -0.089, -0.136], [158, -0.089, -0.133], [155.6, -0.092, -0.124], [153.8, -0.112, -0.118]], lift: 0.75, shade: 1.08, bend: 2 });
  petal(s, v, { edges: [[176.4, -0.122, -0.158], [170, -0.124, -0.164], [162.5, -0.124, -0.166], [157, -0.124, -0.16], [154.4, -0.138, -0.15]], lift: 0.1, shade: 0.84, bend: 1 });
  petal(s, v, { edges: [[176, -0.176, -0.228], [173, -0.158, -0.24], [169.6, -0.152, -0.232], [167.2, -0.152, -0.212], [163.8, -0.152, -0.216], [161.6, -0.15, -0.262], [157.6, -0.148, -0.24], [155.6, -0.15, -0.184], [153.9, -0.156, -0.164]], lift: 0.9, bend: 3 });
  petal(s, v, { edges: [[176.6, -0.236, -0.3], [172, -0.246, -0.31], [168, -0.258, -0.322], [163.4, -0.258, -0.336], [159, -0.25, -0.322], [156.6, -0.258, -0.3], [155, -0.27, -0.284]], lift: 1, shade: 0.96, bend: 2 });
  petal(s, v, { edges: [[177, 0.092, 0.128], [172, 0.108, 0.136], [167, 0.094, 0.138], [162, 0.089, 0.136], [158, 0.089, 0.132], [155.6, 0.092, 0.124], [153.8, 0.11, 0.116]], lift: 0.6, shade: 0.95, bend: 2 });
  petal(s, v, { edges: [[177, 0.124, 0.18], [170, 0.128, 0.186], [162.5, 0.126, 0.188], [158, 0.126, 0.18], [155.6, 0.132, 0.166], [153.9, 0.142, 0.15]], lift: 0.95, shade: 1.04, bend: 1 });
  petal(s, v, { edges: [[177, 0.172, 0.24], [170, 0.18, 0.25], [162.5, 0.18, 0.256], [158, 0.178, 0.244], [156.2, 0.19, 0.226], [154.6, 0.204, 0.212]], lift: 0.65, shade: 0.93, bend: 1 });
  petal(s, v, { edges: [[177, 0.234, 0.3], [170, 0.24, 0.312], [162.5, 0.246, 0.324], [158, 0.244, 0.31], [156.4, 0.254, 0.29], [155, 0.266, 0.276]], lift: 1, shade: 1, bend: 1 });
  // Round the back, wide and narrow in turn.
  const back = [0.3, 0.355, 0.4, 0.458, 0.51, 0.565, 0.618, 0.66, 0.7] as const;
  for (let i = 1; i < back.length; i++) {
    const [a, c] = [back[i - 1]! - 0.004, back[i]! + 0.004];
    const wide = c - a;
    const lean = [0.006, -0.008, 0.004, 0.008, -0.006, 0.006, -0.004, 0.005][i - 1]!;
    const low = [155.2, 156, 154.6, 155.8, 154.9, 155.9, 154.8, 155.4][i - 1]!;
    petal(s, v, {
      edges: [[177.4, a + 0.003, c - 0.003], [172, a, c], [166, a + lean * 0.5, c + lean * 0.5], [162.3, a + lean, c + lean], [158.4, a + lean * 0.6 + 0.002, c + lean * 0.6 - 0.002], [156.6, a + wide * 0.2, c - wide * 0.24], [low, a + wide * (i % 2 ? 0.44 : 0.6), a + wide * (i % 2 ? 0.52 : 0.68)]],
      lift: [0.7, 1, 0.75, 1.05, 0.8, 1, 0.7, 0.95][i - 1]!, shade: [0.94, 1.02, 0.95, 1.03, 0.96, 1, 0.93, 1.02][i - 1]!, bend: 2,
    });
  }
};
