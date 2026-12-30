/**
 * Alice's hair and school clothes in the low-poly look, after "Alice Chan
 * (Uniform ver)" by edisonlee55. CC BY-SA 4.0, see LICENSE.txt in this folder.
 */
import type { CharacterData } from '../../core';
import { ON_HEAD, feet, strip, wrap, type Body } from '../lowpoly/body';
import { FRINGE, bangs, cap, curtain, hair, lock, lockName, strand, type Barber } from '../lowpoly/locks';
import { lerp, type Paint, type Sculpt, type Vec3 } from '../lowpoly/sculpt';
import { over, skirt } from '../lowpoly/summer';

type Draw = (s: Sculpt, body: Body, parts: CharacterData['parts']) => void;
const wool = (shade = 1, tile: Paint['tile'] = 'knit'): Paint => ({ tint: 'outfitPrimary', shade, tile });
const shirt = (shade = 1, tile: Paint['tile'] = 'weave'): Paint => ({ tint: 'outfitSecondary', shade, tile });
const bow = (shade = 1): Paint => ({ tint: 'accent', shade, tile: 'stitch' });
const plaid = (shade = 1): Paint => ({ tint: 'pants', shade, tile: 'plaid' });
const ramp = (at: number, from: number, to: number) => Math.min(1, Math.max(0, (at - from) / (to - from)));

/** A straight fringe, long hair down the back, a lock tied up on each side, and one that sticks up. */
export const sidetails: Barber = (s, b, hat) => {
  cap(s, b, { front: hat ? 175.6 : 172.6, side: 162, back: 164, grow: hat ? 0.8 : 1.6 });
  curtain(s, b, 9, 0.25, (a, under) => {
    const out = under ? 0 : 1;
    const back = 1 - Math.min(1, Math.abs(a - 0.5) / 0.25) * 0.45;
    const tip = (under ? 111 : 107) + 13 * (1 - back);
    return [[a, 177, hat ? 0.5 : 1.2, 2.6, 1.2], [a, 167, 1.8 + out, 3.6, 1.8], [lerp(a, 0.5, 0.08), 156, 2.6 + out, 3.8, 1.9], [lerp(a, 0.5, 0.28), 144, 6 + out, 3.6, 1.8], [lerp(a, 0.5, 0.32), lerp(144, tip, 0.6), 7.4 + out, 3.2, 1.6], [lerp(a, 0.5, 0.34), tip, 6.6 + out, 0, 0]];
    // Limited, or a sudden turn throws a lock through the chest.
  }, { bend: [1, 3], spring: { stiffness: 13, drag: 0.25, gravity: 0.45, maxAngle: 0.4 } });
  // In front of the ears and over the chest.
  for (const side of [1, -1]) lock(s, b, [[side * 0.165, 176.6, 1.4, 2, 1.1], [side * 0.18, 166, 2, 2.2, 1.3], [side * 0.165, 155, 2.8, 2.1, 1.2], [side * 0.13, 143, 7.4, 1.9, 1.1], [side * 0.125, 131, 9.2, 1.6, 0.9], [side * 0.135, 121, 8.6, 0, 0]], { shade: 1, bend: [1, 3], spring: { stiffness: 17, maxAngle: 0.35 } });
  if (hat) return bangs(s, b, FRINGE, true);
  // Cut straight: the ends stay wide.
  for (const [i, a] of [-0.14, -0.072, 0, 0.072, 0.14].entries()) lock(s, b, [[a * 0.6, 180, 1.4, 1.8, 1.2], [a * 0.9, 177, 2.2, 2.6, 1.5], [a, 173.6, 2.3, 2.5, 1.3], [a, 172 - Math.abs(a) * 9, 1.7, 2.3, 0.9]], { shade: i % 2 ? 0.92 : 0.98, bend: [1], spring: { stiffness: 26, gravity: 0.1, maxAngle: 0.3 } });
  s.both(() => {
    const id = lockName('side');
    const path: Vec3[] = [[5, 180.2, 0.6], [8.6, 179.6, -0.6], [11, 173, -2.2], [12.4, 160, -4.6], [13.6, 142, -8.4], [14.4, 127, -9.6], [18, 118, -8.6], [21, 120.6, -7.6]];
    const first = s.joint(`${id}0`, 'head', path[2]!, path[4]!, { stiffness: 11, drag: 0.22, gravity: 0.45, hitRadius: 0.03, maxAngle: 0.5 });
    const second = s.joint(`${id}1`, first, path[4]!, path[6]!, { stiffness: 8, drag: 0.22, gravity: 0.5, hitRadius: 0.03, maxAngle: 0.5 });
    const sizes = [1.4, 2.6, 3.4, 3.4, 3.2, 2.6, 1.7, 0];
    s.tube(path.map((p, i) => ({ p, w: i < 2 ? ON_HEAD : [[i < 4 ? first : second, 1]], size: [sizes[i]!, sizes[i]! * 0.7] })), [0, 0, 1], [[-1, 0], [-0.5, 0.9], [0.5, 0.9], [1, 0], [0.5, -0.9], [-0.5, -0.9]], hair(0.97));
  });
  strand(s, [[0.4, 181.4, 1], [-1, 188, 0.6], [-4, 191.4, 4], [-6.2, 189, 8.6], [-6, 183.4, 11.6]], [[0.7, 0.5], [0.9, 0.6], [1, 0.6], [0.8, 0.5], [0, 0]], [0.4, 0.8, 0.3], { bend: [1], spring: { stiffness: 22, gravity: 0.1, maxAngle: 0.4, collide: false } });
};

/** An open-necked cardigan with ribbed edges over a white shirt, and a big bow. */
export const cardigan: Draw = (s, b, parts) => {
  const cloth = (y: number) => lerp(4.4, 1.9, ramp(y, 86, 122));
  const close = 122;
  const gap = (y: number) => lerp(0, 0.1, ramp(y, close, 148));
  wrap(s, b, 'torso', { from: close - 6, to: 150.5, grow: 0.7, paint: shirt() });
  wrap(s, b, 'torso', { from: 86, to: 149.5, grow: cloth, hem: 'from', open: gap, rows: [86, 91.6, 98, 106, 114, close, 130, 138, 144, 149.5], paint: (y) => wool(y < 91.6 ? 0.86 : 1) });
  // The ribbed band runs down the front and around the neck.
  for (const side of [1, -1]) {
    const at = (y: number, w: number): [number, number] => [side * (gap(y) + w), y];
    strip(s, b.torso, [[at(close, -0.004), at(close, 0.028)], [at(130, -0.004), at(130, 0.03)], [at(138, -0.004), at(138, 0.03)], [at(144, -0.004), at(144, 0.03)], [at(149.4, -0.004), at(149.4, 0.03)]], cloth, 0.5, wool(0.9));
    strip(s, b.torso, [[[side * 0.09, 101], [side * 0.18, 101]], [[side * 0.09, 103.6], [side * 0.18, 103.6]]], cloth, 0.6, wool(0.84));
    // Points of the shirt's collar.
    strip(s, b.torso, [[[side * 0.05, 142.6], [side * 0.075, 143.6]], [[side * 0.02, 147], [side * 0.11, 146.4]], [[side * 0.05, 150.4], [side * 0.13, 149.4]]], 1.7, 0.6, shirt(0.97, 'stitch'));
  }
  strip(s, b.torso, [86.6, 91.6, 98, 106, 114, close].map((y) => [[-0.024, y], [0.024, y]] as const), cloth, 0.5, wool(0.9));
  for (const y of [90, 97, 105, 113, 120.4]) strip(s, b.torso, [[[-0.01, y - 0.9], [0.01, y - 0.9]], [[-0.01, y + 0.9], [0.01, y + 0.9]]], (at) => cloth(at) + 0.9, 0.5, wool(0.66, 'plain'));
  s.both(() => wrap(s, b, 'arm', { from: -6, to: 54, grow: (d) => (d > 48 ? 1.5 : 1.5 + 0.8 * ramp(d, 0, 46)), hem: 'to', rows: [-6, -1, 5, 12, 20, 25.5, 30, 38, 47, 48.6, 54], paint: (d) => wool(d > 48 ? 0.86 : 1) }));
  wrap(s, b, 'neck', { from: 147.4, to: 152.4, grow: 1.2, hem: 'to', open: () => 0.05, paint: shirt(1, 'stitch') });
  if (parts.neck === 'acc.scarf') return; // it covers the bow
  const [, y, z] = b.torso(0, 142.4, 2.6).p;
  const w = [['chest', 1]] as const;
  const loop = [[-1, 0], [-0.7, 0.8], [0.7, 0.8], [1, 0], [0.7, -0.5], [-0.7, -0.5]] as const;
  for (const side of [1, -1]) {
    const tube = (path: readonly (readonly [x: number, y: number, z: number, wide: number, deep: number])[], paint: Paint) => s.tube(path.map(([x, dy, dz, wide, deep]) => ({ p: [side * x, y + dy, z + dz], w, size: [wide, deep] })), [0, 0, 1], loop, paint);
    tube([[0.4, 0, 0.6, 1.1, 0.8], [4, 0.5, 0.7, 2.6, 1.3], [7.6, 0.6, -0.8, 3.1, 0.7]], bow());
    // A pale stripe across each loop.
    tube([[4.6, 0.5, 0.65, 2.8, 1.4], [5.6, 0.55, 0.35, 2.95, 1.25]], { color: '#c9b7e0', shade: 0.9 });
    tube([[0.8, -1, 0.2, 1, 0.5], [2.6, -4, 0.7, 1.7, 0.5], [3.8, -7.4, 0.9, 2.1, 0.4]], bow(0.84));
  }
  s.tube([[1.5, 0.9], [0, 1.4], [-1.5, 0.9]].map(([dy, k]) => ({ p: [0, y + dy!, z + 1], w, size: [k!, k!] })), [0, 0, 1], loop, bow(0.9));
};

/** Knife pleats in a plaid, over plain shorts. */
export const pleated: Draw = (s, b, parts) => {
  const under: Paint = parts.top === 'top.swimsuit' ? { tint: 'outfitPrimary', tile: 'knit' } : { tint: 'pants', shade: 0.92, tile: 'knit' };
  wrap(s, b, 'torso', { from: 86.5, to: 98, grow: 0.6, paint: under, caps: true });
  s.both(() => wrap(s, b, 'leg', { from: 70, to: 95, grow: 0.6, paint: under }));
  skirt(s, b, over(parts, [[103, 16.2, 13.2, -10.6], [92, 19.8, 14.6, -12.8], [79.4, 23.2, 17.3, -15.4], [78, 23.6, 17.6, -15.7], [68, 26.1, 19.5, -18], [66.6, 26.5, 19.8, -18.3], [65.4, 26.8, 20, -18.6], [64, 27.1, 20.3, -18.9], [62, 27.5, 20.6, -19.2]]), (i) => plaid(i === 2 || i === 4 || i === 6 ? 1.2 : 1), { pleat: 0.34, sides: 32 });
};

/** Socks up to below the knee, in slip-on shoes. */
export const loafers: Draw = (s, b) => {
  const sock = (shade = 1): Paint => ({ color: '#f1efea', shade, tile: 'knit' });
  feet(s, b, { tint: 'shoes', tile: 'leather' }, { grow: 0.5 });
  s.both(() => {
    wrap(s, b, 'leg', { from: 7, to: 42, grow: 0.35, rows: [7, 12, 24, 35, 42], paint: sock() });
    wrap(s, b, 'leg', { from: 39.4, to: 42.2, grow: 0.55, hem: 'both', paint: sock(0.95) });
    wrap(s, b, 'leg', { from: 7, to: 9.4, grow: 1, hem: 'to', paint: { tint: 'shoes', shade: 0.8, tile: 'stitch' } });
  });
};
