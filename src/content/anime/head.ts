/**
 * The anime head: one smooth surface lofted from side-view and width curves,
 * with a small nose and pointed chin, plus ears. Everything is in centimeters
 * from the bottom of the chin (y) and the middle of the skull (z); `HeadFrame`
 * puts it on a body.
 */
import * as THREE from 'three';

/**
 * Rings from the crown to under the jaw: height and depth in front and behind,
 * half width in front and at the corner of the jaw. Seen from the side the skull is round and as deep as 0.86 of its
 * height, the eyes are at half the height, and the jaw turns up toward the ear
 * just behind the middle.
 */
const ROWS: readonly (readonly [yf: number, zf: number, yb: number, zb: number, w: number, jaw: number])[] = [
  [22.6, 0, 22.6, 0, 0, 0],
  [22.05, 3.4, 22.05, -3.4, 3, 3],
  [20.2, 6.6, 20.2, -6.6, 5.8, 5.8],
  [17.6, 8.65, 17.6, -8.65, 7.35, 7.35],
  [14.9, 9.6, 14.9, -9.6, 7.95, 7.95],
  [12.7, 9.65, 12.7, -9.75, 7.9, 7.9],
  [10.9, 9.35, 11, -9.6, 7.5, 7.5],
  [9.2, 9.1, 9.4, -9, 7.15, 7.15],
  [7.5, 9.05, 7.8, -8, 6.85, 6.9],
  [6, 9.15, 6.5, -6.6, 6.45, 6.45],
  [4.7, 8.95, 5.6, -5, 5.85, 5.95],
  [3.5, 8.7, 4.9, -3.7, 5.05, 5.35],
  [2.4, 8.5, 4.3, -2.8, 4.2, 4.85],
  [1.3, 8.5, 3.8, -2.2, 3.4, 4.5],
  [0.45, 8.25, 3.45, -1.8, 2.75, 4.25],
  [0, 7.3, 3.4, -1.4, 2.2, 4],
  [0.7, 5, 3.6, -0.5, 1.4, 3],
  [2.4, 3, 3.7, 0, 0, 0],
];
export const EYE_Y = 10.4;
export const EYE_X = 3.95;
export const MOUTH_Y = 3.95;
/** Where the nose meets the lip. */
export const NOSE_Y = 6.35;
/** The crown. */
export const TOP = 22.6;

/** Where the head sits on a body, in meters. */
export interface HeadFrame {
  chin: number;
  z: number;
  /** Neck: middle (depth) and half width, cm in the head's space. */
  neck: { z: number; r: number };
  /** Size of the head: 1 is 22.6 cm from chin to crown. */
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
    let [yf, zf, yb, zb, w, corner] = row;
    const jaw = smooth(i, 8.5, 11);
    const chin = smooth(i, 11.5, 13);
    w *= 1 + 0.07 * s('faceWidth') + 0.13 * s('jaw') * jaw + 0.16 * s('chinWidth') * chin;
    corner *= 1 + 0.07 * s('faceWidth') + 0.13 * s('jaw') * jaw;
    yf -= (0.9 * s('chinLength') + 0.7 * s('faceLength')) * chin;
    zf += 0.6 * s('chinForward') * chin;
    return [yf, zf, yb, zb, w, corner];
  });
}

/** A point of the head at `row` (0 crown to 17 under the jaw) and angle `a` (0 in front). `relief` scales the nose and sockets. */
function onHead(rows: number[][], shape: Shape, row: number, a: number, relief: number, soft = false): [number, number, number] {
  const i = Math.min(rows.length - 2, Math.floor(row));
  const t = row - i;
  const at = (k: number) => rows[Math.min(rows.length - 1, Math.max(0, k))]!;
  const [yf, zf, yb, zb, w, corner] = [0, 1, 2, 3, 4, 5].map((c) => catmull(at(i - 1)[c]!, at(i)[c]!, at(i + 1)[c]!, at(i + 2)[c]!, t)) as [number, number, number, number, number, number];
  const f = (1 + Math.cos(a)) / 2;
  // The jaw widens toward its corner, and turns in behind it.
  const low = smooth(row, 8, 12);
  const turn = Math.sin(a);
  const x = Math.max(0, w + (corner - w) * smooth(-Math.cos(a), -0.75, 0.7)) * Math.sign(turn) * Math.abs(turn) ** (Math.cos(a) < 0 ? 1 - 0.6 * low : 1);
  const y = yb + (yf - yb) * f;
  let z = zb + (zf - zb) * f;
  if (Math.cos(a) > 0) {
    const s = (id: string) => shape[id] ?? 0;
    const eyeX = EYE_X * (1 + 0.16 * s('eyeSpacing'));
    const front = Math.cos(a);
    const nose = NOSE_Y - 0.5 * s('noseLength');
    const dy = y - nose;
    // The profile: a straight ridge from between the eyes out to the tip, then back in under it.
    const rise = smooth(y, nose, nose + 1.15) ** 0.8;
    const ridge = Math.min(1, Math.max(0, (nose + 4.3 - y) / 3.15));
    const out = (soft ? 1.8 : 2.35) * (1 + 0.35 * s('noseDepth')) * Math.min(rise, ridge);
    // Narrow between the eyes, as wide as its wings at the bottom.
    const wide = (soft ? 0.34 : 0.4) + (soft ? 0.36 : 0.5) * Math.min(1, ridge) ** 2;
    z += front * relief * out * Math.exp(-Math.pow(Math.abs(x) / (wide * 1.3), 1.7));
    z -= front * relief * (0.55 * bump(Math.abs(x) - eyeX, 1.5) * bump(y - EYE_Y, 1.1) + 0.32 * bump(x, 1.1) * bump(y - EYE_Y - 0.1, 0.9));
    // The brow stands over the eyes.
    z += front * relief * (soft ? 0.12 : 0.28) * bump(x, 4.5) * bump(y - 12.2, 0.75);
    // Lips stand forward of the chin, with a crease under them.
    const lips = soft ? 0.85 : 1;
    z += front * relief * lips * (0.72 * bump(x, 1.5) * bump(y - MOUTH_Y - 1, 0.55) + 0.5 * bump(x, 1.3) * bump(y - MOUTH_Y + 0.62, 0.4) - 0.22 * bump(x, 1.6) * bump(y - MOUTH_Y - 0.05, 0.22) - 0.22 * bump(x, 1.8) * bump(y - MOUTH_Y + 1.75, 0.6));
  }
  return [x, y, z];
}

/** How wide of a texture (cm) is projected on the face, and its lowest line. */
export const FACE_CM = 16;
export const FACE_BOTTOM = 0.6;

const AROUND = 112;
const DOWN = 136;
/** Points round the head, closer together over the nose. */
const round = (k: number) => {
  const a = (k / AROUND) * Math.PI * 2;
  return a - 0.6 * Math.sin(a);
};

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
      for (let k = 0; k <= AROUND; k++) out.push(new THREE.Vector3(...onHead(rows, shape, (r / DOWN) * (ROWS.length - 1), round(k), relief, frame.soft)));
    }
    return out;
  };
  const points = grid(1);
  // Lit from a calmer surface, so shadows don't outline the nose and sockets.
  const calm = grid(0.22);
  const at = (r: number, k: number) => calm[Math.min(DOWN, Math.max(0, r)) * (AROUND + 1) + ((k + AROUND) % AROUND)]!;
  const center = new THREE.Vector3(0, 12, 0);
  const n = new THREE.Vector3();
  const ball = new THREE.Vector3();
  points.forEach((p, i) => {
    const r = Math.floor(i / (AROUND + 1));
    const k = i % (AROUND + 1);
    n.subVectors(at(r + 1, k), at(r - 1, k)).cross(ball.subVectors(at(r, k + 1), at(r, k - 1)));
    ball.copy(p).sub(center).normalize();
    if (n.lengthSq() < 1e-9 || r === 0 || r === DOWN) n.set(0, r ? -1 : 1, 0);
    n.normalize().lerp(ball, 0.45 * smooth(p.z, 0, 6) * smooth(p.y, 0.5, 3)).normalize();
    position.push(p.x, p.y, p.z);
    normal.push(n.x, n.y, n.z);
    uv.push(0.5 + p.x / FACE_CM, (p.y - FACE_BOTTOM) / FACE_CM);
    // Down the jaw as far as the ear, for beards.
    const from = 1 - 4.5 * (1 - smooth(p.y, 8, 10));
    front.push(smooth(p.z, from, from + 2));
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

  const cm = position.slice();
  placeOn(frame, position);
  const g = new THREE.BufferGeometry();
  g.setAttribute('cm', new THREE.Float32BufferAttribute(cm, 3));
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
  const rings = [[8.5, 0.7, 1.6, 0.9], [5.5, 0.92, 0.6, 0.9], [2.5, 0.95, 0.2, 0.9], [0.5, 0.96, 0.1, 0.92], [-1.5, 0.98, 0, 0.97], [-3.5, 1, -0.1, 1], [-6, 1.02, -0.2, 1], [-9, 1.04, -0.3, 1]] as const;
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
  const rings = [[0.98, -2.2, 0.95], [1, 0.1, 1], [0.97, 0.42, 1], [0.8, 0.45, 0.97], [0.73, 0.1, 0.42], [0.62, -0.05, 0.62], [0.02, -0.12, 0.74]] as const;
  const x0 = rows[8]![4]! + 0.08;
  for (const side of [1, -1]) {
    const start = o.position.length / 3;
    const ear: THREE.Vector3[] = [];
    for (const [k, out] of rings) {
      for (const p of outline) {
        const y = p.y * k * size;
        // Drawn out to the tip, and narrower toward it.
        const up = Math.min(1, Math.max(0, (p.y * k + 2.7) / 5.75));
        const pull = up ** 1.9;
        const z = p.z * k * size * (tip[1] ? 1 - 0.96 * up ** 2.4 : 1);
        // Hinged at the front edge, fanning out toward the back.
        ear.push(new THREE.Vector3(side * (x0 + out * size + (0.8 - z) * 0.5 + y * (y < 0 ? 0.36 : 0.06) + tip[0] * pull), 8.9 + y + tip[1] * pull, -2.5 + z * 1.55 - y * 0.16 + tip[2] * pull));
      }
    }
    const n = outline.length;
    const g = new THREE.BufferGeometry().setFromPoints(ear);
    const index: number[] = [];
    for (let r = 0; r < rings.length - 1; r++) {
      for (let k = 0; k < n; k++) {
        const [a, b, c, d] = [r * n + k, r * n + ((k + 1) % n), (r + 1) * n + k, (r + 1) * n + ((k + 1) % n)];
        if (side > 0) index.push(a, b, c, b, d, c);
        else index.push(a, c, b, b, c, d);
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
      o.color.push(1 - (1 - shade) * 0.45, shade, shade);
    });
    // Of the ears only the outside and the rim count, not the bowl.
    index.forEach((i, at) => {
      if (at >= n * 12 && at % 3 === 0) bowls.push(o.index.length);
      o.index.push(start + i);
    });
    g.dispose();
  }
}

/** Skull that hair lies on. `turn` goes round from the front to the left, `down` from the crown (0) past the widest part (1). */
const SKULL = { y: 15.1, z: 0, up: TOP - 15.1 + 0.1, side: 8.1, front: 9.9, back: 9.9 };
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
