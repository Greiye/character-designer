/**
 * The anime head: one smooth surface lofted from side-view and width curves,
 * with a small nose and pointed chin, plus ears. Everything is in centimeters
 * from the bottom of the chin (y) and the middle of the skull (z); `HeadFrame`
 * puts it on a body.
 */
import * as THREE from 'three';

/** Rings from the crown to under the jaw: height and depth in front and behind, half width. */
const ROWS: readonly (readonly [yf: number, zf: number, yb: number, zb: number, w: number])[] = [
  [25, -1, 25, -1, 0],
  [24.3, 2.7, 24.3, -4.9, 3.9],
  [22.3, 6.2, 22.3, -8.2, 6.6],
  [19.2, 8.6, 19.2, -10.2, 8.05],
  [15.8, 9.5, 15.8, -10.6, 8.3],
  [12.9, 9.55, 13.2, -10.1, 7.95],
  [10.6, 9.15, 11.2, -9.3, 7.4],
  [8.4, 9.2, 9, -8.5, 6.95],
  [6.2, 9.4, 6.8, -7.6, 6.5],
  [4.6, 9.55, 6, -5.5, 5.95],
  [3.3, 9.5, 5.2, -4.2, 5.1],
  [2, 9.25, 4.6, -3.4, 4.15],
  [1, 9.15, 4, -2, 3.2],
  [0.3, 8.75, 3.4, -1, 2.5],
  [0, 7.9, 3, -0.5, 1.9],
  [0.4, 5.5, 2.8, 0, 1.5],
  [2, 3, 3, 1, 0],
];
export const EYE_Y = 10.4;
export const EYE_X = 3.95;
export const MOUTH_Y = 3.55;
export const NOSE_Y = 5.85;
const TOP = 25;

/** Where the head sits on a body, in meters. */
export interface HeadFrame {
  chin: number;
  z: number;
  /** Neck: middle (depth) and half width, cm in the head's space. */
  neck: { z: number; r: number };
  /** Size of the head: 1 is 25 cm from chin to crown. */
  size?: number;
  /** Smaller nose and chin, for women. */
  soft?: boolean;
}

export type Shape = Readonly<Record<string, number>>;

const catmull = (a: number, b: number, c: number, d: number, t: number) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
const bump = (d: number, s: number) => Math.exp(-(d * d) / (2 * s * s));
const smooth = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Face sliders, as changes of the ring table. */
function shaped(shape: Shape): number[][] {
  const s = (id: string) => shape[id] ?? 0;
  return ROWS.map((row, i) => {
    let [yf, zf, yb, zb, w] = row;
    const jaw = smooth(i, 7.5, 10);
    const chin = smooth(i, 10.5, 12);
    w *= 1 + 0.07 * s('faceWidth') + 0.13 * s('jaw') * jaw + 0.16 * s('chinWidth') * chin;
    yf -= (0.9 * s('chinLength') + 0.7 * s('faceLength')) * chin;
    zf += 0.6 * s('chinForward') * chin;
    return [yf, zf, yb, zb, w];
  });
}

/** A point of the head at `row` (0 crown to 16 under the jaw) and angle `a` (0 in front). `relief` scales the nose and sockets. */
function onHead(rows: number[][], shape: Shape, row: number, a: number, relief: number, soft = false): [number, number, number] {
  const i = Math.min(rows.length - 2, Math.floor(row));
  const t = row - i;
  const at = (k: number) => rows[Math.min(rows.length - 1, Math.max(0, k))]!;
  const [yf, zf, yb, zb, w] = [0, 1, 2, 3, 4].map((c) => catmull(at(i - 1)[c]!, at(i)[c]!, at(i + 1)[c]!, at(i + 2)[c]!, t)) as [number, number, number, number, number];
  const f = (1 + Math.cos(a)) / 2;
  const x = Math.max(0, w) * Math.sin(a);
  const y = yb + (yf - yb) * f;
  let z = zb + (zf - zb) * f;
  if (Math.cos(a) > 0) {
    const s = (id: string) => shape[id] ?? 0;
    const eyeX = EYE_X * (1 + 0.16 * s('eyeSpacing'));
    const front = Math.cos(a);
    const nose = NOSE_Y - 0.5 * s('noseLength');
    const dy = y - nose;
    // A straight ridge from between the eyes down to a pointed tip, short under it.
    const size = (soft ? 0.62 : 1) * (1 + 0.35 * s('noseDepth'));
    const ridge = Math.max(0, 1 - Math.max(0, dy) / 4.4);
    const under = dy > 0 ? 1 : bump(dy, 0.42);
    z += front * relief * size * under * (2.1 * ridge ** 1.35 * bump(x, 0.5 + 0.32 * ridge) + 0.35 * bump(Math.abs(x) - 0.75, 0.3) * bump(dy, 0.5));
    z -= front * relief * (0.6 * bump(Math.abs(x) - eyeX, 1.6) * bump(y - EYE_Y, 1.1));
    // Lips stand forward of the chin, with a crease under them.
    z += front * relief * (0.55 * bump(x, 1.5) * bump(y - MOUTH_Y - 0.15, 0.85) - 0.12 * bump(x, 1.2) * bump(y - MOUTH_Y, 0.16) - 0.3 * bump(x, 1.5) * bump(y - MOUTH_Y + 1.45, 0.5));
  }
  return [x, y, z];
}

/** How wide of a texture (cm) is projected on the face, and its lowest line. */
export const FACE_CM = 16;
export const FACE_BOTTOM = 0.6;

const AROUND = 96;
const DOWN = 80;

/** Head and ears, pointed when a race has an ear `tip` (centimeters out, up and back; `null` leaves them out). `uv` projects the face texture from the front, `front` says where it shows, `color` shades the ears. */
export function headGeometry(frame: HeadFrame, shape: Shape, tip?: EarTip): THREE.BufferGeometry {
  const rows = shaped(shape);
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const front: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const bowls: number[] = [];
  const grid = (relief: number) => {
    const out: THREE.Vector3[] = [];
    for (let r = 0; r <= DOWN; r++) {
      for (let k = 0; k <= AROUND; k++) out.push(new THREE.Vector3(...onHead(rows, shape, (r / DOWN) * (ROWS.length - 1), (k / AROUND) * Math.PI * 2, relief, frame.soft)));
    }
    return out;
  };
  const points = grid(1);
  // Lit from a calmer surface, so shadows don't outline the nose and sockets.
  const calm = grid(0.22);
  const at = (r: number, k: number) => calm[Math.min(DOWN, Math.max(0, r)) * (AROUND + 1) + ((k + AROUND) % AROUND)]!;
  const center = new THREE.Vector3(0, 13, -1);
  const n = new THREE.Vector3();
  const round = new THREE.Vector3();
  points.forEach((p, i) => {
    const r = Math.floor(i / (AROUND + 1));
    const k = i % (AROUND + 1);
    n.subVectors(at(r + 1, k), at(r - 1, k)).cross(round.subVectors(at(r, k + 1), at(r, k - 1)));
    round.copy(p).sub(center).normalize();
    if (n.lengthSq() < 1e-9 || r === 0 || r === DOWN) n.set(0, r ? -1 : 1, 0);
    n.normalize().lerp(round, 0.45 * smooth(p.z, 0, 6) * smooth(p.y, 0.5, 3)).normalize();
    position.push(p.x, p.y, p.z);
    normal.push(n.x, n.y, n.z);
    uv.push(0.5 + p.x / FACE_CM, (p.y - FACE_BOTTOM) / FACE_CM);
    front.push(smooth(p.z, 1, 3));
    color.push(1, 1, 1);
  });
  for (let r = 0; r < DOWN; r++) {
    for (let k = 0; k < AROUND; k++) {
      const a = r * (AROUND + 1) + k;
      const b = a + AROUND + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  addNeck(frame.neck, { position, normal, uv, front, color, index });
  if (tip !== null) addEars(rows, 1 + 0.22 * (shape.ears ?? 0), tip ?? [0, 0, 0], { position, normal, uv, front, color, index }, bowls);

  placeOn(frame, position);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('front', new THREE.Float32BufferAttribute(front, 1));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  // The line around the head runs round the rims of the ears, not inside them.
  const inside = new Set(bowls);
  g.userData.ink = index.filter((_, i) => !inside.has(i - (i % 3)));
  return g;
}

interface Buffers { position: number[]; normal: number[]; uv: number[]; front: number[]; color: number[]; index: number[] }

/** From centimeters on the head to meters on the body. */
export function placeOn({ chin, z, size = 1 }: Pick<HeadFrame, 'chin' | 'z' | 'size'>, position: number[]): void {
  const k = size / 100;
  for (let i = 0; i < position.length; i += 3) {
    position[i] = position[i]! * k;
    position[i + 1] = position[i + 1]! * k + chin;
    position[i + 2] = position[i + 2]! * k + z;
  }
}

/** A plain column from inside the head down into the body's own neck. */
function addNeck({ z, r }: HeadFrame['neck'], o: Buffers): void {
  const start = o.position.length / 3;
  const around = 32;
  // Height, size, how far it leans back, and shade: darker right under the jaw.
  const rings = [[5.5, 0.95, 0.3, 0.9], [2.5, 0.95, 0.2, 0.9], [0.5, 0.96, 0.1, 0.92], [-1.5, 0.98, 0, 0.97], [-3.5, 1, -0.1, 1], [-6, 1.02, -0.2, 1], [-9, 1.04, -0.3, 1]] as const;
  for (const [y, k, lean, shade] of rings) {
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2;
      o.position.push(Math.sin(a) * r * k, y, z + lean + Math.cos(a) * r * k * 1.02);
      o.normal.push(Math.sin(a), 0, Math.cos(a));
      o.uv.push(0, 0);
      o.front.push(0);
      o.color.push(1 - (1 - shade) * 0.5, shade, shade);
    }
  }
  for (let j = 0; j < rings.length - 1; j++) {
    for (let i = 0; i < around; i++) {
      const a = start + j * (around + 1) + i;
      const b = a + around + 1;
      o.index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
}

/** Ear outline: [depth, height] around the edge, from the front of the lobe, back and up. */
const EAR: readonly (readonly [number, number])[] = [[0.35, -2.7], [-0.45, -2.75], [-1.05, -1.7], [-1.75, -0.2], [-2.15, 1.3], [-1.75, 2.6], [-0.7, 3.05], [0.45, 2.5], [0.8, 1.1], [0.75, -0.6], [0.65, -1.8]];

export type EarTip = readonly [out: number, up: number, back: number] | null | undefined;

function addEars(rows: number[][], size: number, tip: NonNullable<EarTip>, o: Buffers, bowls: number[]): void {
  const outline = new THREE.CatmullRomCurve3(EAR.map(([z, y]) => new THREE.Vector3(0, y, z)), true).getSpacedPoints(28);
  outline.pop();
  // Radius, and how far it stands out: behind the rim, over it, into the bowl.
  const rings = [[0.72, -0.9, 0.86], [1, 0.1, 1], [0.97, 0.42, 1], [0.84, 0.45, 0.97], [0.68, 0.08, 0.78], [0.4, -0.12, 0.72], [0.02, -0.12, 0.74]] as const;
  const x0 = rows[7]![4]! - 0.3;
  for (const side of [1, -1]) {
    const start = o.position.length / 3;
    const ear: THREE.Vector3[] = [];
    for (const [k, out] of rings) {
      for (const p of outline) {
        const y = p.y * k * size;
        // Drawn out to the tip, and narrower toward it.
        const up = Math.min(1, Math.max(0, (p.y * k + 2.7) / 5.75));
        const pull = up ** 1.9;
        const z = p.z * k * size * (tip[1] ? 1 - 0.7 * up ** 3 : 1);
        // Hinged at the front edge, fanning out toward the back.
        ear.push(new THREE.Vector3(side * (x0 + out * size + (0.8 - z) * 0.72 + y * 0.06 + tip[0] * pull), 8.5 + y + tip[1] * pull, -1.5 + z * 0.92 - y * 0.1 + tip[2] * pull));
      }
    }
    const n = outline.length;
    const g = new THREE.BufferGeometry().setFromPoints(ear);
    const index: number[] = [];
    for (let r = 0; r < rings.length - 1; r++) {
      for (let k = 0; k < n; k++) {
        const [a, b, c, d] = [r * n + k, r * n + ((k + 1) % n), (r + 1) * n + k, (r + 1) * n + ((k + 1) % n)];
        if (side > 0) index.push(a, c, b, b, c, d);
        else index.push(a, b, c, b, d, c);
      }
    }
    g.setIndex(index);
    g.computeVertexNormals();
    const normals = g.getAttribute('normal');
    ear.forEach((p, i) => {
      o.position.push(p.x, p.y, p.z);
      o.normal.push(normals.getX(i), normals.getY(i), normals.getZ(i));
      o.uv.push(0, 0);
      o.front.push(0);
      const shade = rings[Math.floor(i / n)]![2];
      o.color.push(1 - (1 - shade) * 0.35, shade, shade);
    });
    // Of the ears only the band over the rim counts: the rest is their inside and back.
    index.forEach((i, at) => {
      if ((at < n * 6 || at >= n * 12) && at % 3 === 0) bowls.push(o.index.length);
      o.index.push(start + i);
    });
    g.dispose();
  }
}

/** Skull that hair lies on. `turn` goes round from the front to the left, `down` from the crown (0) past the widest part (1). */
const SKULL = { y: 15.2, z: -0.8, up: TOP - 15.2 + 0.1, side: 8.45, front: 10.4, back: 9.95 };
/** Centimeters a lock hangs per unit of `down` past 1. */
const HANG_CM = 16;

/** Point `off` cm over the scalp, with the direction away from it. `hug` pulls hanging hair in toward the neck. */
export function onSkull(turn: number, down: number, off: number, hug: number): { p: THREE.Vector3; n: THREE.Vector3 } {
  const depth = Math.cos(turn) > 0 ? SKULL.front : SKULL.back;
  const phi = Math.min(1, down) * (Math.PI / 2);
  const [sx, cy, sz] = [Math.sin(turn) * Math.sin(phi), Math.cos(phi), Math.cos(turn) * Math.sin(phi)];
  const n = new THREE.Vector3(sx / SKULL.side, cy / SKULL.up, sz / depth).normalize();
  const p = new THREE.Vector3(sx * SKULL.side, SKULL.y + cy * SKULL.up, SKULL.z + sz * depth).addScaledVector(n, off);
  if (down > 1) {
    const drop = (down - 1) * HANG_CM;
    const inward = hug * smooth(drop, 0, 13);
    p.x -= Math.sin(turn) * inward * 1.5;
    p.z -= Math.cos(turn) * inward * (Math.cos(turn) > 0 ? 1 : 3.4);
    p.y -= drop;
    n.y -= 0.12 * Math.min(1, drop / 6) * hug;
    n.normalize();
  }
  return { p, n };
}

/** Where the 256-unit paint layer (eyes at ±21.6 and 104, mouth at 163) lands on a square face texture: x, y, width, height. */
export function paintArea(size: number): [number, number, number, number] {
  const k = size / FACE_CM;
  const [ux, uy] = [(EYE_X / 21.6) * k, ((EYE_Y - MOUTH_Y) / 59) * k];
  return [size / 2 - 128 * ux, size - (EYE_Y - FACE_BOTTOM) * k - 104 * uy, 256 * ux, 256 * uy];
}
