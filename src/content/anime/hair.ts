/**
 * Anime hair: a cap over the scalp and many flat, curved locks that taper to
 * a point, laid over each other from the crown down. In the head's
 * centimeters (see `head.ts`).
 */
import * as THREE from 'three';
import { onSkull, placeOn, type HeadFrame } from './head';

const TURN = Math.PI / 180;
/** How far hair stands off the head. */
const VOLUME = 1.2;

interface Lock {
  /** Degrees round the head at the root and the tip: 0 in front, 90 the left ear. */
  from: number;
  to: number;
  /** Root and tip, down from the crown: 1 is the widest part of the head, then it hangs. */
  root: number;
  tip: number;
  /** Half width, cm. */
  width: number;
  /** Distance off the scalp at the root, in the middle and at the tip. */
  off: readonly [number, number, number];
  /** Sideways bend, degrees. */
  bow?: number;
  /** Long hair, kept behind the shoulders. A number is how far behind the middle of the head, cm. */
  behind?: boolean | number;
  /** Hangs down in front of the shoulders, this far ahead of the middle of the head, cm. */
  ahead?: number;
  /** How closely hanging hair follows the head in toward the neck. */
  hug?: number;
  shade?: number;
  /** Where it is widest, 0 to 1 along it. */
  belly?: number;
}

/** Collects locks into one mesh. */
class Hair {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];
  readonly color: number[] = [];
  readonly ring: number[] = [];
  readonly index: number[] = [];
  /** Closes the back of every lock, for the line around it. */
  readonly backs: number[] = [];
  private seed = 11;

  constructor(readonly hat: boolean) {}

  random(): number {
    return (this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  }
  /** `v` give or take `by`. */
  about(v: number, by: number): number {
    return v + (this.random() * 2 - 1) * by;
  }

  /** Under a hat hair lies flat; below its rim it is free again. */
  private lift(down: number, off: number): number {
    return this.hat ? off * Math.min(1, Math.max(0.06, (down - 0.95) / 0.22)) : off * VOLUME;
  }

  lock(l: Lock): void {
    const steps = Math.ceil(Math.abs(l.tip - l.root) * 7) + 7;
    const path = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      const turn = l.from + (l.to - l.from) * t ** 1.25 + (l.bow ?? 0) * Math.sin(Math.PI * t);
      const down = l.root + (l.tip - l.root) * t;
      const s = 1 - t;
      const off = this.lift(down, s * s * l.off[0] + 2 * s * t * (2 * l.off[1] - (l.off[0] + l.off[2]) / 2) + t * t * l.off[2]);
      const at = onSkull(turn * TURN, down, off, l.hug ?? 0.8);
      if (l.behind) {
        // Over the shoulders and down the back.
        const far = typeof l.behind === 'number';
        const k = Math.min(1, Math.max(0, ((far ? 17 : 3) - at.p.y) / (far ? 18 : 13)));
        const e = k * k * (3 - 2 * k);
        at.p.z = Math.min(at.p.z, at.p.z + (-(l.behind === true ? 15.2 : l.behind) - off * 0.6 - at.p.z) * e);
        at.p.x *= 1 + (far ? 0.12 : -0.16) * e;
        at.n.lerp(new THREE.Vector3(at.n.x * 0.5, 0, -1), e).normalize();
      } else if (l.ahead) {
        const k = Math.min(1, Math.max(0, (2 - at.p.y) / 14));
        const e = k * k * (3 - 2 * k);
        at.p.z += (l.ahead + off * 0.6 - at.p.z) * e;
        at.n.lerp(new THREE.Vector3(at.n.x * 0.5, 0, 1), e).normalize();
      }
      return { ...at, down };
    });
    this.ribbon(path.map((s) => s.p), path.map((s) => s.n), l.width, l.shade ?? 1, l.belly ?? 0.45, path.map((s) => s.down));
  }

  /** A clump that splits into `ends` points: narrower locks beside it, each a little shorter. */
  forked(l: Lock, ends: number): void {
    const wide = (l.width / 9) * (180 / Math.PI) * 0.62; // degrees its half width covers
    for (let i = 1; i < ends; i++) {
      const side = i % 2 ? 1 : -1;
      this.lock({
        ...l, from: l.from + side * wide * 0.3, to: l.to + side * wide, tip: l.tip - 0.07 - 0.05 * i, width: l.width * (0.62 - 0.08 * i),
        off: [l.off[0], l.off[1] - 0.12 * i, l.off[2] + 0.1 - 0.2 * i], bow: (l.bow ?? 0) * 0.7, shade: (l.shade ?? 1) - 0.05 * i,
      });
    }
    this.lock(l);
  }

  /** A curved, tapering strip along `points`; `out` is away from the head. `ring` places the shine. */
  ribbon(points: THREE.Vector3[], out: THREE.Vector3[], width: number, shade: number, belly: number, ring: number[] | null): void {
    const across = 6;
    const start = this.position.length / 3;
    const along = new THREE.Vector3();
    const side = new THREE.Vector3();
    const n = new THREE.Vector3();
    const p = new THREE.Vector3();
    const u0 = this.random();
    const last = points.length - 1;
    points.forEach((c, i) => {
      const t = i / last;
      along.subVectors(points[Math.min(last, i + 1)]!, points[Math.max(0, i - 1)]!).normalize();
      side.crossVectors(along, out[i]!).normalize();
      n.crossVectors(side, along).normalize();
      const w = width * (t < belly ? 0.5 + 0.5 * Math.sin((t / belly) * (Math.PI / 2)) : Math.max(0, 1 - ((t - belly) / (1 - belly)) ** 1.9));
      for (let k = 0; k <= across; k++) {
        const u = (k / across) * 2 - 1;
        // Rounded, so it reads as a clump and its edges tuck under.
        p.copy(c).addScaledVector(side, u * w).addScaledVector(n, -0.42 * w * u * u);
        this.position.push(p.x, p.y, p.z);
        p.copy(n).addScaledVector(side, u * 0.75).normalize();
        this.normal.push(p.x, p.y, p.z);
        this.uv.push(u0 + u * width * 0.035, t);
        // Dark at the root and along the edges.
        const s = shade * (0.8 + 0.2 * Math.min(1, t * 3)) * (1 - 0.13 * u ** 4);
        this.color.push(s, s, s);
        this.ring.push(ring ? ring[i]! : 9);
      }
    });
    for (let i = 0; i < last; i++) {
      for (let k = 0; k < across; k++) {
        const a = start + i * (across + 1) + k;
        const b = a + across + 1;
        this.index.push(a, a + 1, b, a + 1, b + 1, b);
      }
      const [l, r, w] = [start + i * (across + 1), start + i * (across + 1) + across, across + 1];
      this.backs.push(l, l + w, r, r, l + w, r + w);
    }
  }

  /** Hair on the scalp itself, down to the hairline. */
  cap(front: number, side: number, back: number): void {
    const [cols, rows] = [48, 14];
    const start = this.position.length / 3;
    for (let r = 0; r <= rows; r++) {
      for (let k = 0; k <= cols; k++) {
        const turn = (k / cols) * Math.PI * 2;
        const f = Math.cos(turn);
        const edge = f > 0 ? side + (front - side) * Math.min(1, f * 1.5) : side + (back - side) * Math.min(1, -f * 1.6);
        // A ragged hairline over the forehead.
        const down = ((edge - (f > 0.35 && k % 2 ? 0.07 : 0)) * r) / rows;
        const { p, n } = onSkull(turn, down, r === rows ? 0 : this.hat ? 0.25 : 0.85, 1);
        this.position.push(p.x, p.y, p.z);
        this.normal.push(n.x, n.y, n.z);
        this.uv.push((k / cols) * 3, r / rows);
        this.color.push(0.68, 0.68, 0.68);
        this.ring.push(9);
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        const a = start + r * (cols + 1) + k;
        const b = a + cols + 1;
        this.index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }

  /** A round curl. */
  puff(center: THREE.Vector3, out: THREE.Vector3, r: number, shade: number): void {
    const [cols, rows] = [9, 6];
    const start = this.position.length / 3;
    const u0 = this.random();
    for (let j = 0; j <= rows; j++) {
      for (let k = 0; k <= cols; k++) {
        const [a, b] = [(k / cols) * Math.PI * 2, (j / rows) * Math.PI];
        const n = new THREE.Vector3(Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a));
        this.position.push(center.x + n.x * r, center.y + n.y * r, center.z + n.z * r);
        // Lit partly as one big ball.
        const s = shade * (0.8 + 0.2 * n.dot(out));
        n.lerp(out, 0.45).normalize();
        this.normal.push(n.x, n.y, n.z);
        this.uv.push(u0 + (k / cols) * 0.2, j / rows);
        this.color.push(s, s, s);
        this.ring.push(9);
        if (j < rows && k < cols) {
          const i = start + j * (cols + 1) + k;
          this.index.push(i, i + cols + 1, i + 1, i + 1, i + cols + 1, i + cols + 2);
        }
      }
    }
  }

  /** `n` locks side by side round the back, from ear to ear. */
  row(n: number, edge: number, make: (turn: number, i: number) => Lock, ends = 1): void {
    for (let i = 0; i < n; i++) {
      const turn = edge + ((360 - 2 * edge) * (i + 0.5)) / n;
      this.forked(make(turn, i), ends);
    }
  }

  /** Bangs: [turn at the tip, tip, half width, bend]. */
  bangs(list: readonly (readonly [number, number, number, number?])[], lift = 1): void {
    // Under them, so no scalp shows between.
    for (let a = -52; a <= 52; a += 13) this.lock({ from: a, to: a + 3, root: 0.45, tip: 1.06, width: 1.8, off: [0.8, 1, 0.6], hug: 1, shade: 0.76, belly: 0.5 });
    list.forEach(([turn, tip, width, bow], i) => this.forked({
      from: turn * 0.72, to: turn, root: 0.12, tip, width, bow: bow ?? 0, hug: 1,
      off: [0.9 * lift, (1.75 + (i % 2) * 0.35) * lift, (0.85 + (i % 2) * 0.35) * lift], shade: 0.95 + (i % 3) * 0.035, belly: 0.5,
    }, i % 3 ? 2 : 3));
  }

  /** A lock standing up from the crown, along three points measured from its root. */
  cowlick([a, b, c]: readonly (readonly [number, number, number])[] = [[0.6, 3.6, 0.8], [-2.2, 4.6, 1.6], [-5, 2.6, 2.2]], width = 0.62, out: readonly [number, number, number] = [0.1, 0.5, 0.85]): void {
    if (this.hat) return;
    const root = onSkull(0, 0, 0.6, 0).p;
    const curve = new THREE.CubicBezierCurve3(root, ...([a, b, c].map((v) => root.clone().add(new THREE.Vector3(...v!))) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]));
    const points = curve.getPoints(14);
    this.ribbon(points, points.map(() => new THREE.Vector3(...out)), width, 1.02, 0.4, null);
  }
}

/**
 * What keeps the outline from being one smooth bowl: clumps that lift off the
 * crown and curve back in, and loose hairs. `lift` is how far, 1 for short hair.
 */
function crown(h: Hair, lift: number): void {
  for (let a = 0; a < 360; a += 30) h.lock({ from: a, to: a + 10, root: 0.01, tip: 0.62, width: 2.4, off: [1.5, 1.7, 1.1], hug: 1, shade: 0.8, belly: 0.55 });
  for (const [from, to, tip, width] of [[-34, -66, 1.02, 2.3], [38, 72, 1.04, 2.3], [78, 108, 1.0, 2.5], [-76, -106, 0.98, 2.5], [124, 146, 0.96, 2.6], [-122, -146, 1.0, 2.6], [168, 188, 0.94, 2.7]] as const) {
    h.forked({ from, to, root: 0.05, tip, width, off: [1.6, 2.7, 1.7 + 0.9 * lift], bow: Math.sign(to - from) * 8, hug: 0.8, shade: 1.01, belly: 0.5 }, 3);
  }
  if (h.hat) return;
  for (const [from, to, root, tip, off] of [[-64, -92, 0.12, 0.84, 4], [70, 100, 0.12, 0.8, 4.2], [128, 152, 0.1, 0.76, 4.3], [-130, -152, 0.1, 0.8, 4.2]] as const) {
    h.lock({ from, to, root, tip, width: 1.4, off: [1.4, 2.4, 1.6 + (off - 1.6) * lift], bow: Math.sign(to - from) * 6, hug: 0.5, shade: 0.98, belly: 0.4 });
  }
  for (const [from, to, root, tip, bow] of [[-16, -42, 0.3, 1.2, -14], [24, 8, 0.3, 1.26, -12], [46, 70, 0.4, 1.14, 10], [98, 116, 0.6, 1.3, 10], [-94, -112, 0.6, 1.26, -10], [150, 174, 0.6, 1.4, 12], [-142, -162, 0.6, 1.36, -12]] as const) {
    if (lift < 0.6 && Math.abs(from) > 90) continue; // over smooth hair they look like cracks
    h.lock({ from, to, root, tip, width: 0.26, off: [1.8, 2.5, 2.4 + 1.3 * lift], bow, hug: 0.6, shade: 0.95, belly: 0.4 });
  }
}

/** Short layered hair round the back and sides, down to the nape. */
function layers(h: Hair, reach: number, flare: number): void {
  h.row(19, 66, (a) => ({ from: a, to: h.about(a, 5), root: 0.7, tip: h.about(reach, 0.07), width: 1.9, off: [0.5, 1, h.about(0.3 + flare, 0.5)], hug: 1, shade: 0.76 }));
  h.row(17, 62, (a, i) => ({ from: a, to: h.about(a, 6), root: 0.4, tip: h.about(reach - 0.22, 0.06), width: 2.1, off: [0.9, 1.6 + (i % 2) * 0.35, h.about(0.7 + flare + (i % 2) * 0.5, 0.5)], bow: h.about(0, 6), hug: 1, shade: 0.88 }), 2);
  h.row(15, 56, (a, i) => ({ from: a, to: h.about(a, 7), root: 0.1, tip: h.about(reach - 0.5 - (i % 2) * 0.1, 0.05), width: 2.4, off: [1.1, 2.25 + (i % 2) * 0.4, h.about(1.3 + flare + (i % 2) * 0.8, 0.6)], bow: h.about(0, 8), hug: 1, shade: 1 }), 2);
}

const SHAG = [[-70, 1.6, 1.6, 2], [70, 1.58, 1.6, -2], [-58, 1.52, 1.5, 4], [58, 1.5, 1.5, -4], [-44, 1.42, 1.7, 3], [43, 1.4, 1.7, -4], [-29, 1.3, 1.7, 4], [30, 1.27, 1.7, -3], [-15, 1.3, 1.6, 3], [17, 1.2, 1.5, -4], [3, 1.42, 1.7, -5]] as const;
const FRINGE = [[-72, 1.62, 1.6, 3], [71, 1.6, 1.6, -3], [-59, 1.46, 1.5, 4], [58, 1.4, 1.7, -3], [-45, 1.2, 1.7, 6], [43, 1.27, 1.6, -5], [-32, 1.27, 1.9, 5], [29, 1.19, 1.8, -4], [-16, 1.18, 1.6, 7], [14, 1.29, 2, -6], [-2, 1.22, 2, 5]] as const;

/** Long hair: straight sheets from the crown, over the shoulder blades. */
function curtain(h: Hair, tip: number, edge: number, flare: number): void {
  h.row(17, edge, (a) => ({ from: a, to: a + (180 - a) * 0.12, root: 0.6, tip: h.about(tip, 0.08), width: 2.5, off: [0.6, 1.2, flare], hug: 0.25, behind: true, shade: 0.8, belly: 0.7 }), 2);
  h.row(15, edge - 2, (a) => ({ from: a, to: a + (180 - a) * 0.1, root: 0.12, tip: h.about(tip - 0.1, 0.12), width: 2.6, off: [1.1, a < 125 || a > 235 ? 3 : 2.1, flare + 0.7], bow: h.about(0, 5), hug: 0.25, behind: true, shade: 0.97, belly: 0.62 }), 2);
}
const sidelocks = (h: Hair, tip: number, width = 1.4) => {
  for (const s of [1, -1]) {
    h.lock({ from: s * 58, to: s * 70, root: 0.2, tip, width, off: [0.9, 1.7, 0.9], hug: 0.9, shade: 0.93, belly: 0.6 });
    h.lock({ from: s * 70, to: s * 80, root: 0.3, tip: tip - 0.18, width, off: [0.9, 1.5, 0.9], hug: 0.9, shade: 0.88, belly: 0.6 });
  }
};

const STYLES: Record<string, (h: Hair) => void> = {
  'hair.crop': (h) => {
    h.cap(0.97, 1.2, 1.62);
    layers(h, 1.85, 0.6);
    crown(h, 1);
    h.bangs(SHAG);
    h.cowlick();
  },
  'hair.spiky': (h) => {
    h.cap(0.97, 1.2, 1.62);
    layers(h, 1.8, 1.1);
    // Tips that stand away from the head.
    if (!h.hat) {
      for (const [n, root, tip, off] of [[13, 0.35, 1.25, 4.4], [11, 0.18, 0.9, 5], [8, 0.05, 0.55, 5.2]] as const) {
        h.row(n, 40, (a) => ({ from: a, to: h.about(a, 9), root, tip: h.about(tip, 0.08), width: 2.3, off: [0.9, 2.1, h.about(off, 0.7)], hug: 0.4, shade: 0.97, belly: 0.35 }));
      }
    }
    h.bangs(SHAG.map(([a, t, w, b]) => [a * 1.05, t + 0.02, w * 1.1, b] as const), 1.25);
  },
  // Thick, curved clumps out of a whorl on the crown: flicked tips, bangs into the eyes, a tapered nape.
  'hair.tousled': (h) => {
    h.cap(0.98, 1.15, 1.62);
    const turn = (i: number) => (i % 2 ? 1 : -1);
    h.row(13, 96, (a, i) => ({ from: a, to: h.about(a, 5), root: 0.95, tip: h.about(2 - 0.12 * (i % 2), 0.05), width: 1.9, off: [0.6, 1.2, h.about(1.2, 0.4)], bow: h.about(0, 6), hug: 0.75, shade: 0.74 + (i % 2) * 0.05, belly: 0.35 }));
    h.row(15, 74, (a, i) => ({ from: a - turn(i) * 5, to: a + turn(i) * 6, root: 0.5, tip: h.about(1.68 - 0.1 * (i % 3), 0.05), width: 2.4, off: [0.9, 2.5, h.about(4, 0.7)], bow: turn(i) * h.about(9, 3), hug: 0.7, shade: 0.84 + (i % 2) * 0.06, belly: 0.4 }));
    h.row(13, 62, (a, i) => ({ from: a + turn(i) * 6, to: a - turn(i) * 8, root: 0.2, tip: h.about(1.34 - 0.16 * (i % 2), 0.05), width: 3, off: [1.1, 3.6, h.about(5.6, 0.8)], bow: -turn(i) * h.about(13, 3), hug: 0.4, shade: 0.93 + (i % 2) * 0.05, belly: 0.42 }));
    h.row(9, 48, (a, i) => ({ from: a - turn(i) * 8, to: a + turn(i) * 12, root: 0.04, tip: h.about(0.98 - 0.14 * (i % 2), 0.05), width: 3, off: [1, 4, h.about(6, 0.7)], bow: turn(i) * h.about(18, 4), hug: 0.3, shade: 0.98 + (i % 2) * 0.03, belly: 0.42 }));
    // In front of the ears, down the cheeks.
    for (const s of [1, -1]) for (const [a, tip, width, off, bow] of [[78, 1.6, 1.8, 2.2, 5], [66, 1.5, 1.8, 2.2, -6]] as const) {
      h.lock({ from: s * a * 0.85, to: s * a, root: 0.25, tip, width, off: [1, 2.9, off], bow: s * bow, hug: 0.9, shade: 0.9, belly: 0.5 });
    }
    // No forehead shows between the bangs.
    for (let a = -54; a <= 54; a += 12) h.lock({ from: a, to: a + 3, root: 0.5, tip: h.about(1.1, 0.04), width: 1.7, off: [0.9, 1.1, 0.7], hug: 1, shade: 0.8, belly: 0.5 });
    h.bangs([[-55, 1.42, 2, 8], [56, 1.44, 2, -7], [-40, 1.27, 2.1, -7], [42, 1.32, 2.1, 7], [-25, 1.35, 2.2, 9], [27, 1.23, 2, -8], [-11, 1.26, 2, 8], [14, 1.33, 2, 8], [1, 1.4, 2.2, -9]], 1.5);
    // The shorter layer over them.
    for (const [a, tip, width, bow, off] of [[-44, 1.12, 2.4, -20, 4.8], [-12, 1.08, 2.4, 20, 3.6], [22, 1.04, 2.4, -16, 3.4], [46, 1.1, 2.4, 20, 4.8]] as const) {
      h.lock({ from: a * 0.6, to: a, root: 0.05, tip, width, off: [1, 3.4, off], bow, hug: 0.6, shade: 1, belly: 0.45 });
    }
    h.cowlick([[0.4, 5.6, 0.6], [-3.4, 7.8, 1], [-7.4, 6.2, 1.4]], 1.25);
    h.cowlick([[-0.6, 3.6, 2.6], [-2.6, 5.4, 6.4], [-5.6, 2.2, 10.4]], 1.3, [0.75, 0.6, 0.1]);
    h.cowlick([[1, 2.8, -1.4], [4, 4.2, -4.6], [7, 0.4, -8]], 1.2, [0.6, 0.7, 0.2]);
  },
  // Short and layered: broad clumps that fall forward from a whorl, split at their ends, over a tapered nape. The ears show.
  'hair.layered': (h) => {
    h.cap(0.98, 1.1, 1.52);
    // Closes the whorl, where the clumps above lift off.
    for (let a = 0; a < 360; a += 30) h.lock({ from: a, to: a + 10, root: 0.01, tip: 0.62, width: 2.4, off: [1.7, 1.9, 1.2], hug: 1, shade: 0.78, belly: 0.55 });
    // Under a hat nothing kicks out.
    const kick = (v: number) => (h.hat ? Math.min(v, 1.4) : v);
    // Nape and the sides behind the ears: the ends turn out over the collar.
    h.row(13, 112, (a, i) => ({ from: a, to: a + (180 - a) * 0.06 + (i % 3 - 1) * 4, root: 0.75, tip: h.about(1.7 - 0.07 * (i % 2), 0.03), width: 1.6, off: [0.5, 0.8, kick(0.5 + 0.9 * (i % 2))], hug: 1, shade: 0.74, belly: 0.5 }));
    h.row(10, 117, (a, i) => ({ from: a - 6, to: a + 5, root: 0.4, tip: h.about(1.5 - 0.1 * (i % 2), 0.03), width: 2.2, off: [0.8, 1.6, kick(1.2 + 1.3 * (i % 2))], bow: 5, hug: 0.95, shade: 0.83, belly: 0.48 }), 3);
    h.row(9, 92, (a, i) => ({ from: a - 14, to: a + 9, root: 0.14, tip: h.about(1.26 - 0.13 * (i % 2), 0.03), width: 2.7, off: [1.6, 2.3, kick(1.5 + 1.7 * (i % 2))], bow: 8, hug: 0.8, shade: 0.92, belly: 0.48 }), 3);
    h.row(7, 74, (a, i) => ({ from: a - 26, to: a + 14, root: 0.03, tip: h.about(0.92 - 0.14 * (i % 2), 0.03), width: 3, off: [2, 3.1, kick(2.6 + 1.6 * (i % 2))], bow: 14, hug: 0.6, shade: 1, belly: 0.48 }), 3);
    for (const s of [1, -1]) {
      // A sideburn, then hair that falls over the top of the ear.
      h.lock({ from: s * 62, to: s * 66, root: 0.6, tip: 1.46, width: 0.9, off: [0.5, 0.75, 0.35], hug: 1, shade: 0.8, belly: 0.4 });
      h.forked({ from: s * 54, to: s * 60, root: 0.3, tip: 1.4, width: 1.9, off: [0.9, 1.7, 0.7], bow: s * 5, hug: 0.95, shade: 0.88, belly: 0.55 }, 2);
      h.lock({ from: s * 66, to: s * 104, root: 0.24, tip: 1.42, width: 2.4, off: [0.9, 2.1, 2.9], bow: s * 4, hug: 0.6, shade: 0.88, belly: 0.5 });
      h.lock({ from: s * 60, to: s * 88, root: 0.26, tip: 1.34, width: 2.2, off: [0.9, 2.3, 3], bow: s * 5, hug: 0.6, shade: 0.94, belly: 0.5 });
      h.lock({ from: s * 78, to: s * 116, root: 0.3, tip: 1.36, width: 2.2, off: [0.9, 2, 2.6], bow: s * 5, hug: 0.7, shade: 0.9, belly: 0.5 });
    }
    // No scalp between the bangs.
    for (let a = -54; a <= 54; a += 13) h.lock({ from: a, to: a + 4, root: 0.45, tip: h.about(1.06, 0.03), width: 1.8, off: [0.8, 1, 0.6], hug: 1, shade: 0.74, belly: 0.5 });
    // Bangs sweep to one side, long and short in turn.
    for (const [from, to, tip, width, bow, off] of [
      [-34, -68, 1.5, 1.8, -8, 1.4], [-22, -46, 1.3, 2.2, -12, 1.6], [-8, -28, 1.37, 2.3, -16, 2.1], [6, -6, 1.21, 1.9, -13, 1.6],
      [17, 8, 1.4, 2.2, -14, 2.2], [28, 33, 1.18, 1.9, 6, 1.7], [36, 54, 1.32, 2.2, 10, 1.7], [46, 70, 1.52, 1.7, 7, 1.4],
    ] as const) h.forked({ from, to, root: 0.12, tip, width, off: [1.8, 2.9, off], bow, hug: 1, shade: 0.93 + (tip * 100 % 3) * 0.02, belly: 0.5 }, 3);
    for (const [from, to, tip, width, bow, off] of [[-24, -56, 1.08, 2.3, -16, 3.2], [-4, -18, 1.02, 2.5, -18, 3], [20, 22, 1.06, 2.4, -12, 2.9], [36, 62, 1.1, 2.2, 12, 3.3]] as const) {
      h.forked({ from, to, root: 0.05, tip, width, off: [2.1, 3.7, kick(off)], bow, hug: 0.7, shade: 1.02, belly: 0.5 }, 3);
    }
    if (!h.hat) {
      // Clumps that stand up from the rest round the crown, so the outline is never one smooth line.
      for (const [from, to, root, tip, off, width] of [
        [-60, -92, 0.12, 0.86, 4.6, 1.5], [74, 104, 0.12, 0.8, 4.8, 1.5], [130, 156, 0.08, 0.74, 5, 1.6], [-128, -150, 0.08, 0.82, 4.9, 1.6], [172, 196, 0.05, 0.64, 4.8, 1.7],
        [-96, -118, 0.4, 1.2, 4, 1.2], [104, 126, 0.4, 1.14, 4.1, 1.2], [150, 166, 0.5, 1.36, 3.7, 1.3], [-156, -170, 0.5, 1.4, 3.7, 1.3],
      ] as const) h.lock({ from, to, root, tip, width, off: [1.4, 2.5, off], bow: Math.sign(to - from) * 6, hug: 0.4, shade: 0.98, belly: 0.4 });
      // Loose hairs that leave the surface near their ends.
      for (const [from, to, root, tip, bow, off] of [[-14, -40, 0.3, 1.24, -14, 3.6], [26, 10, 0.3, 1.28, -12, 3.4], [44, 70, 0.4, 1.12, 10, 4.4], [98, 118, 0.6, 1.3, 10, 4.4], [-92, -114, 0.6, 1.26, -10, 4.5], [150, 176, 0.7, 1.56, 12, 3.6], [-140, -162, 0.7, 1.52, -12, 3.8], [120, 144, 0.1, 0.7, 14, 5.6], [-80, -112, 0.1, 0.66, -14, 5.8]] as const) {
        h.lock({ from, to, root, tip, width: 0.26, off: [2, 2.6, off], bow, hug: 0.4, shade: 0.95, belly: 0.4 });
      }
    }
    h.cowlick([[0.2, 2, -0.6], [-1.8, 3.8, -1.6], [-4.6, 2.4, -2.2]], 0.8);
    h.cowlick([[0.4, 1.6, -1.2], [2, 3.2, -2.8], [4.4, 1.4, -4]], 0.7, [0.4, 0.8, 0.2]);
  },
  // Long, ragged and never combed: spikes on top, layers of loose points down to the shoulder blades.
  'hair.mane': (h) => {
    h.cap(0.97, 1.2, 1.7);
    // Out over a hood or a back plate.
    for (const [n, edge, tip, width, off, shade] of [[19, 84, 4, 2.6, 1.5, 0.74], [17, 78, 3.5, 2.7, 3, 0.84], [17, 72, 2.9, 2.6, 4.4, 0.92]] as const) {
      h.row(n, edge, (a, i) => ({ from: a, to: a + h.about(0, 8), root: 0.45, tip: h.about(tip - (i % 3) * 0.2, 0.15), width: h.about(width, 0.35), off: [0.7, 2.6, h.about(off, 1)], bow: h.about(0, 9), hug: 0, behind: 20, shade: shade + (i % 2) * 0.05, belly: 0.4 }));
    }
    h.row(15, 62, (a, i) => ({ from: a, to: h.about(a, 10), root: 0.25, tip: h.about(2, 0.2), width: 2.4, off: [1, 3.2, h.about(6, 1)], bow: h.about(0, 9), hug: 0, shade: 0.95 + (i % 2) * 0.04, belly: 0.35 }));
    if (!h.hat) for (const [n, root, tip, off] of [[15, 0.3, 1.45, 5.6], [13, 0.16, 1.1, 5], [9, 0.05, 0.8, 3.6]] as const) {
      h.row(n, 46, (a) => ({ from: a, to: h.about(a, 13), root, tip: h.about(tip, 0.12), width: 2.3, off: [0.9, 2.2, h.about(off, 1.2)], hug: 0.3, shade: 0.98, belly: 0.35 }));
    }
    // Long strands in front of the shoulders.
    for (const s of [1, -1]) for (const [a, tip, width, off] of [[72, 2.9, 1.5, 1.4], [84, 3.6, 1.8, 2.2], [96, 3.2, 1.8, 3]] as const) {
      h.lock({ from: s * a * 0.9, to: s * a, root: 0.25, tip: h.about(tip, 0.1), width, off: [0.9, 2.2, off], bow: s * h.about(3, 4), hug: 0.2, ahead: 14.5, shade: 0.9, belly: 0.4 });
    }
    h.bangs([[-66, 1.7, 1.7, 3], [64, 1.66, 1.7, -3], [-52, 1.55, 1.8, 5], [50, 1.5, 1.8, -5], [-37, 1.5, 2, 4], [36, 1.3, 1.7, -5], [-24, 1.47, 2, 5], [21, 1.14, 1.5, -5], [-9, 1.42, 1.8, 6], [6, 1.46, 1.4, -7]], 1.4);
    if (!h.hat) for (const [a, tip, off] of [[150, 0.5, 6.5], [95, 0.42, 6], [-80, 0.45, 6.4], [-150, 0.36, 5.6], [30, 0.3, 5]] as const) {
      h.lock({ from: a, to: a + 25, root: 0.02, tip, width: 1.3, off: [0.8, 2.4, off], hug: 0, shade: 1, belly: 0.35 });
    }
  },
  'hair.bob': (h) => {
    h.cap(0.97, 1.2, 1.7);
    h.row(19, 60, (a) => ({ from: a, to: a, root: 0.6, tip: h.about(1.9, 0.03), width: 2.4, off: [0.6, 1.6, 0.9], hug: 0.35, shade: 0.82, belly: 0.7 }));
    h.row(17, 58, (a) => ({ from: a, to: h.about(a, 2), root: 0.1, tip: h.about(1.84, 0.04), width: 2.8, off: [1.1, 2.6, 1.3], hug: 0.35, shade: 0.98, belly: 0.7 }));
    sidelocks(h, 1.86, 1.7);
    crown(h, 0.35);
    h.bangs(FRINGE);
  },
  'hair.long': (h) => {
    h.cap(0.97, 1.2, 1.7);
    curtain(h, 3.5, 84, 2.4);
    sidelocks(h, 2.12);
    crown(h, 0.45);
    h.bangs(FRINGE);
  },
  'hair.twintails': (h) => {
    h.cap(0.97, 1.2, 1.7);
    // Combed up from the nape and over to the ties.
    for (const s of [1, -1]) {
      for (let i = 0; i < 9; i++) h.lock({ from: s * (16 + i * 19), to: s * (100 + (i - 4) * 3), root: 0.08 + i * 0.015, tip: 0.95, width: 2.5, off: [0.8, 1.2, 1.2], shade: 0.97 - (i % 2) * 0.05, belly: 0.4 });
      for (let i = 0; i < 6; i++) h.lock({ from: s * (92 + i * 17), to: s * (100 + i), root: 1.7, tip: 0.85, width: 2.1, off: [0.35, 0.8, 1.4], hug: 1, shade: 0.86, belly: 0.4 });
      const tie = onSkull(s * 100 * TURN, 0.82, 1.6, 0).p;
      for (let i = 0; i < 15; i++) {
        const a = (i / 15) * Math.PI * 2;
        const spread = i % 3 ? 2 : 1;
        const [dx, dz] = [Math.cos(a) * spread, Math.sin(a) * spread];
        const length = h.about(35, 3);
        const curve = new THREE.CubicBezierCurve3(
          tie,
          tie.clone().add(new THREE.Vector3(s * 5.5 + dx * 0.8, 3 + dx * 0.3, dz * 0.8)),
          tie.clone().add(new THREE.Vector3(s * 7.5 + dx * 2, -length * 0.45, dz * 2 - 9)),
          tie.clone().add(new THREE.Vector3(s * 3.5 + dx * 1.2, -length, dz * 1.4 - 14.5)),
        );
        const points = curve.getPoints(14);
        h.ribbon(points, points.map((_, k) => new THREE.Vector3(dx + s * (k < 3 ? 0.2 : 0), k < 3 ? 1 : 0.1, dz).normalize()), 1.7, 0.86 + 0.14 * h.random(), 0.45, points.map((_, k) => 0.2 + k * 0.09));
      }
    }
    h.row(13, 95, (a) => ({ from: a, to: a, root: 1.25, tip: h.about(1.76, 0.04), width: 1.5, off: [0.4, 0.6, 0.5], hug: 1, shade: 0.8 }));
    sidelocks(h, 1.85, 1.1);
    h.bangs(FRINGE);
  },
  'hair.buzz': (h) => {
    h.cap(0.9, 1.25, 1.62);
    h.row(23, 60, (a) => ({ from: a, to: a, root: 0.5, tip: h.about(1.58, 0.04), width: 1.6, off: [0.6, 0.8, 0.3], hug: 1, shade: 0.8 }));
    for (let i = 0; i < 26; i++) h.lock({ from: i * 13.8, to: i * 13.8, root: 0.05, tip: i * 13.8 > 70 && i * 13.8 < 290 ? h.about(1.2, 0.08) : h.about(0.98, 0.03), width: 1.6, off: [0.9, 1.2, 0.5], hug: 1, shade: 0.88, belly: 0.6 });
  },
  // Combed back into a knot behind the crown, with a loose strand at each temple and the rest down to the shoulders.
  'hair.halfup': (h) => {
    h.cap(0.84, 1.08, 1.62);
    h.row(13, 108, (a, i) => ({ from: a, to: a + (180 - a) * 0.08, root: 0.6, tip: h.about(2.12 - 0.12 * (i % 2), 0.05), width: 2, off: [0.6, 1.1, h.about(1.2, 0.5)], bow: h.about(0, 5), hug: 0.6, shade: 0.8 + (i % 2) * 0.06, belly: 0.55 }), 2);
    // Over the top, from the hairline: past the crown the way down is up again.
    for (let a = -56; a <= 56; a += 14) h.lock({ from: a, to: a * 0.35, root: 0.86, tip: -0.6, width: 2.3, off: [0.35, 1.5, 1.3], hug: 1, shade: 0.93 + (Math.abs(a) % 28 ? 0.05 : 0), belly: 0.4 });
    for (const s of [1, -1]) for (const [from, root, shade] of [[66, 0.92, 0.95], [80, 1, 0.88], [96, 1.08, 0.94]] as const) {
      h.lock({ from: s * from, to: s * 176, root, tip: 0.62, width: 2.2, off: [0.35, 1.5, 1.4], hug: 1, shade, belly: 0.4 });
    }
    // The left one has gone gray.
    for (const [s, gray] of [[1, 4], [-1, 1]] as const) {
      h.lock({ from: s * 16, to: s * 66, root: 0.5, tip: 1.72, width: 1.35, off: [0.9, 2.6, 1.7], bow: s * -4, hug: 0.6, shade: gray, belly: 0.4 });
      h.lock({ from: s * 24, to: s * 74, root: 0.56, tip: 1.5, width: 1, off: [0.8, 2.1, 1.5], bow: s * -4, hug: 0.6, shade: 0.9, belly: 0.4 });
    }
    if (h.hat) return;
    const { p, n } = onSkull(Math.PI, 0.6, 2.7, 0);
    for (const [x, y, r, shade] of [[0, 0, 2.6, 0.86], [1.1, 0.7, 2, 0.96], [-1.1, -0.5, 2, 0.92]] as const) h.puff(p.clone().add(new THREE.Vector3(x, y, 0)), n, r, shade);
    for (const [x, y, z] of [[2.6, 4.6, -1.4], [-2.2, 4.2, -2.4], [0.4, 3.4, -4.4]] as const) {
      const path = new THREE.QuadraticBezierCurve3(p.clone(), p.clone().add(new THREE.Vector3(x * 0.4, y, z * 0.5)), p.clone().add(new THREE.Vector3(x * 1.3, y * 0.9, z * 1.2))).getPoints(8);
      h.ribbon(path, path.map(() => new THREE.Vector3(0, 0.5, -0.85)), 1.1, 0.98, 0.4, null);
    }
  },
  // Parted in the middle and swept to the cheeks; the rest is pinned into a full bun at the nape.
  'hair.updo': (h) => {
    h.cap(0.9, 1.15, 1.62);
    // From the part over the sides, back to the bun.
    for (const s of [1, -1]) {
      for (let i = 0; i < 8; i++) h.lock({ from: s * (10 + i * 15), to: s * (150 + i * 4), root: 0.04 + i * 0.02, tip: 1.34, width: 2.5, off: [0.9, 1.7, 1.5], hug: 1, shade: 0.97 - (i % 2) * 0.06, belly: 0.45 });
      for (let i = 0; i < 4; i++) h.lock({ from: s * (100 + i * 18), to: s * 172, root: 1.66, tip: 1.3, width: 1.8, off: [0.4, 0.9, 1.4], hug: 1, shade: 0.82, belly: 0.4 });
      // Combed back from the hairline, under them.
      for (const a of [5, 16, 28, 40, 52]) h.lock({ from: s * a, to: s * (a * 0.8 + 6), root: 0.9, tip: 0.05, width: 2.2, off: [0.3, 1.4, 1.1], hug: 1, shade: 0.86, belly: 0.4 });
      // Three long locks a side, the longest to the jaw.
      h.lock({ from: s * 3, to: s * 66, root: 0.16, tip: 1.78, width: 2.1, off: [1.2, 3.1, 1.6], bow: s * 7, hug: 0.7, shade: 0.94, belly: 0.5 });
      h.lock({ from: s * 2, to: s * 54, root: 0.18, tip: 1.5, width: 2.2, off: [1.3, 3.3, 1.9], bow: s * 9, hug: 0.8, shade: 1, belly: 0.5 });
      h.lock({ from: s * 2, to: s * 38, root: 0.22, tip: 1.2, width: 1.8, off: [1.2, 2.7, 1.6], bow: s * 9, hug: 0.9, shade: 0.97, belly: 0.5 });
      h.lock({ from: s * 84, to: s * 88, root: 1.1, tip: 2, width: 0.7, off: [0.8, 1.2, 1], bow: s * 5, hug: 0.6, shade: 0.9, belly: 0.4 });
    }
    const { p, n } = onSkull(Math.PI, 1.34, 2.6, 0.9);
    for (const [x, y, z, r, shade] of [[0, 0, 0, 4.6, 0.84], [4.2, 0.6, 0.8, 3.7, 0.9], [-4.2, 0.6, 0.8, 3.7, 0.9], [2, 2.4, 0.2, 3.5, 0.97], [-2, 2.2, 0.2, 3.5, 0.95], [0, -2.4, 0.6, 3.5, 0.82]] as const) h.puff(p.clone().add(new THREE.Vector3(x, y, z)), n, r, shade);
    // Strands wound around it.
    for (const [y, lift, shade] of [[2.4, 1.6, 1.02], [0, 2.2, 0.96], [-2.4, 1.6, 0.88]] as const) {
      const path = Array.from({ length: 13 }, (_, i) => { const a = (i / 12 - 0.5) * 2.7; return p.clone().add(new THREE.Vector3(Math.sin(a) * 7.6, y + Math.sin(a) * 1.2, -Math.cos(a) * (3 + lift) + 1)); });
      h.ribbon(path, path.map((_, i) => { const a = (i / 12 - 0.5) * 2.7; return new THREE.Vector3(Math.sin(a), y * 0.1, -Math.cos(a)).normalize(); }), 1.8, shade, 0.5, null);
    }
  },
  'hair.afro': (h) => {
    h.cap(0.9, 1.25, 1.62);
    const count = 230;
    for (let i = 0; i < count; i++) {
      const y = 1 - (1.5 * (i + 0.5)) / count;
      const turn = i * 2.39996;
      const front = Math.cos(turn) > 0.25;
      const down = Math.acos(y) / (Math.PI / 2);
      if (down > (front ? 0.92 : 1.3) || (h.hat && down < 0.95)) continue;
      const { p, n } = onSkull(turn, down, h.hat ? 1.2 : h.about(3.4, 0.5), 0.6);
      h.puff(p, n, h.about(2.3, 0.35), 0.86 + 0.12 * h.random());
    }
  },
  'hair.swept': (h) => {
    h.cap(0.97, 1.2, 1.62);
    layers(h, 1.8, 0.4);
    crown(h, 0.8);
    // Parted on the left, one big sweep to the right.
    for (const [i, [to, tip, width]] of ([[-70, 1.5, 1.8], [-58, 1.45, 2], [-45, 1.4, 2.1], [-31, 1.33, 2.1], [-17, 1.24, 2], [-4, 1.14, 1.8]] as const).entries()) {
      h.lock({ from: 24 - i * 3, to, root: 0.3, tip, width, off: [1.1, 2.9 - i * 0.3, 1.2 + (i % 2) * 0.35], bow: 9, hug: 1, shade: 0.95 + (i % 3) * 0.03, belly: 0.5 });
    }
    for (const [i, [to, tip, width]] of ([[66, 1.5, 1.7], [54, 1.42, 1.8], [42, 1.3, 1.8]] as const).entries()) {
      h.lock({ from: 28 + i * 2, to, root: 0.3, tip, width, off: [1, 2.1, 1], bow: -6, hug: 1, shade: 0.95 + i * 0.02, belly: 0.5 });
    }
  },
};
export const ANIME_HAIR: readonly string[] = Object.keys(STYLES);

/** Hangs from the jaw: the longer beard. */
function beardLocks(h: Hair): void {
  for (let i = 0; i < 13; i++) {
    const a = ((i - 6) / 6) * 1.15;
    const f = Math.cos(a);
    const top = new THREE.Vector3(Math.sin(a) * 5.4, 2.2 - f * 0.9 + (1 - f) * 2, f * 8.2 - 0.4);
    const down = new THREE.Vector3(Math.sin(a) * 2.6, -2.4 * f - 0.6, f * 8 - 0.6);
    const points = new THREE.QuadraticBezierCurve3(top, top.clone().add(new THREE.Vector3(Math.sin(a) * 0.3, -1.6, f * 0.8)), down).getPoints(8);
    h.ribbon(points, points.map(() => new THREE.Vector3(Math.sin(a), 0, f)), 1.5, 0.92 + (i % 2) * 0.06, 0.35, null);
  }
}

/** The mesh of a hairstyle, or of the full beard. `null` when the part has none. */
export function hairGeometry(part: string, hat: boolean, frame: Pick<HeadFrame, 'chin' | 'z' | 'size'>): THREE.BufferGeometry | null {
  const h = new Hair(hat);
  if (part === 'beard.full') beardLocks(h);
  else if (STYLES[part]) STYLES[part](h);
  else return null;
  const count = h.position.length / 3;
  const flex = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const y = h.position[i * 3 + 1]!;
    // Meters of hair that hang free.
    flex[i] = (0.5 * Math.min(28, Math.max(0, 14 - y))) / 100;
  }
  placeOn(frame, h.position);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(h.position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(h.normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(h.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(h.color, 3));
  g.setAttribute('ring', new THREE.Float32BufferAttribute(h.ring, 1));
  g.setAttribute('flex', new THREE.BufferAttribute(flex, 1));
  g.setIndex(h.index);
  g.userData.ink = [...h.index, ...h.backs];
  return g;
}

/** The same points with the triangles for the line around the shape: locks closed at the back, a head without the inside of its ears. */
export function inkGeometry(shape: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(shape.attributes)) g.setAttribute(name, attribute);
  g.setIndex(shape.userData.ink as number[]);
  return g;
}
