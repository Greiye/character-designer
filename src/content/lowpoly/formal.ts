/** Dresses and suits. A dress is a top and a skirt that share a waist and, in the ready-made sets, a color. */
import type { CharacterData } from '../../core';
import { cut, strip, wrap, type Body, type Spot } from './body';
import { lerp, type Paint, type Sculpt } from './sculpt';
import { over, skirt } from './summer';

const main = (shade = 1, tile?: Paint['tile']): Paint => ({ tint: 'outfitPrimary', shade, tile });
const trim = (shade = 1, tile?: Paint['tile']): Paint => ({ tint: 'outfitSecondary', shade, tile });
const accent = (shade = 1, tile?: Paint['tile']): Paint => ({ tint: 'accent', shade, tile });
const pants = (shade = 1, tile?: Paint['tile']): Paint => ({ tint: 'pants', shade, tile });
const ramp = (at: number, from: number, to: number) => Math.min(1, Math.max(0, (at - from) / (to - from)));

type Outline = (at: Spot) => number;
type Draw = (s: Sculpt, body: Body, parts: CharacterData['parts']) => void;

/** Off the skin: close at the chest and waist, a little loose over the hips. */
const bodice = (y: number) => lerp(1.5, 0.9, ramp(y, 94, 108));

/** Wide straps and a V neck. */
const camisole: Outline = ({ x, y, z }) => {
  const ax = Math.abs(x);
  const neck = z > 0 ? lerp(131, 150, ramp(ax, 0, 9.5)) - y : 139 + (ax / 8) ** 2 * 8 - y;
  const arm = y < 128 ? 9 : lerp(18, 13.4, ramp(y, 128, 139)) - ax;
  return Math.min(neck, arm);
};
/** Straight across the chest, on two straps to the neck; low at the back. */
const halter: Outline = ({ x, y, z }) => {
  const ax = Math.abs(x);
  const top = z > 0 ? 136 - ramp(ax, 9, 16) * 5 - y : 131 - y;
  const strap = Math.min(y - 128, 1.9 - Math.abs(ax - lerp(8.6, 6.4, ramp(y, 134, 149))));
  return Math.max(top, strap);
};

/** Cloth cut along `keep` at the chest, and wrapped straight around below it. */
function fitted(s: Sculpt, b: Body, keep: Outline): void {
  wrap(s, b, 'torso', { from: 94, to: 122, grow: bodice, hem: 'from', paint: main(1, 'weave') });
  cut(s, b, 'torso', { from: 122, to: 150.5, grow: bodice, paint: main(1, 'weave'), keep });
}

/** The jacket, its lapels meeting at `close`. `lapel` paints them. */
function jacket(s: Sculpt, b: Body, o: { hem: number; close: number; lapel: Paint; notch: boolean; pockets: Paint; buttons: Paint }): void {
  const cloth = (y: number) => lerp(o.notch ? 4.4 : 2.9, 1.9, ramp(y, o.hem, o.notch ? 106 : 122));
  const gap = (y: number) => lerp(0, 0.105, ramp(y, o.close, 148));
  // The shirt fills the opening, the buttons run down its middle.
  wrap(s, b, 'torso', { from: o.close - 6, to: 150.5, grow: 0.7, paint: trim(1, 'weave') });
  wrap(s, b, 'torso', { from: o.hem, to: 149.5, grow: cloth, hem: 'from', open: gap, rows: [o.hem, o.hem + 8, 104, o.close, 122, 130, 138, 144, 149.5].filter((y, i, all) => !i || y > all[i - 1]!), paint: main(1, 'weave') });
  for (const side of [1, -1]) {
    const at = (y: number, w: number): [number, number] => [side * (gap(y) + w), y];
    const wide = o.notch ? 0.075 : 0.062;
    strip(s, b.torso, [[at(o.close, -0.004), at(o.close, 0.008)], [at(122, -0.006), at(124, wide * 0.7)], [at(128, -0.006), at(130, wide * 0.88)], [at(134, -0.006), at(136, wide)], [at(142, -0.004), at(141, wide * (o.notch ? 0.62 : 0.95))], [at(149.4, -0.004), at(148.6, 0.05)]], cloth, 0.8, o.lapel);
    strip(s, b.torso, [[[side * 0.1, 101], [side * 0.19, 102]], [[side * 0.1, 103], [side * 0.19, 104]]], cloth, 0.6, o.pockets);
  }
  strip(s, b.torso, [[[0.105, 127.6], [0.16, 128.4]], [[0.105, 129.6], [0.16, 130.4]]], cloth, 0.5, o.pockets);
  for (const y of [o.close - 1.5, ...(o.notch ? [o.close - 9] : [])]) strip(s, b.torso, [[[-0.008, y - 0.9], [0.008, y - 0.9]], [[-0.008, y + 0.9], [0.008, y + 0.9]]], cloth, 0.8, o.buttons);
  s.both(() => {
    wrap(s, b, 'arm', { from: -6, to: 51, grow: (d) => 1.6 - 0.3 * ramp(d, 20, 51), hem: 'to', rows: [-6, -1, 5, 12, 20, 25.5, 30, 38, 48, 51], paint: main(1, 'weave') });
    wrap(s, b, 'arm', { from: 49, to: 53, grow: 0.8, hem: 'to', paint: trim(1, 'stitch') });
  });
  // The shirt's collar, then the jacket's behind it.
  wrap(s, b, 'neck', { from: 147.4, to: 152.4, grow: 1, hem: 'to', open: () => 0.02, paint: trim(1, 'stitch') });
  wrap(s, b, 'neck', { from: 146.6, to: 151, grow: 2.2, hem: 'to', open: () => 0.16, paint: o.lapel });
}

export const FORMAL_TOPS: Record<string, Draw> = {
  'top.camisole': (s, b) => {
    fitted(s, b, camisole);
  },
  'top.halter': (s, b) => {
    fitted(s, b, halter);
  },
  'top.suit': (s, b) => {
    jacket(s, b, { hem: 90, close: 114, lapel: main(0.9, 'stitch'), notch: true, pockets: main(0.8, 'stitch'), buttons: main(0.6) });
    const lie = (y: number) => 1.5 + 0.4 * ramp(y, 150, 146);
    strip(s, b.torso, [[[-0.004, 113.5], [0.004, 113.5]], [[-0.022, 121], [0.022, 121]], [[-0.02, 128], [0.02, 128]], [[-0.016, 135], [0.016, 135]], [[-0.013, 143], [0.013, 143]]], lie, 0.7, accent(1, 'stitch'));
    strip(s, b.torso, [[[-0.014, 142.6], [0.014, 142.6]], [[-0.026, 147.4], [0.026, 147.4]]], () => 1.6, 1.2, accent(0.9, 'stitch'));
  },
  'top.tuxedo': (s, b) => {
    jacket(s, b, { hem: 91, close: 112, lapel: accent(1, 'stitch'), notch: false, pockets: accent(1), buttons: accent(1) });
    for (const y of [120, 126, 132, 138]) strip(s, b.torso, [[[-0.006, y - 0.6], [0.006, y - 0.6]], [[-0.006, y + 0.6], [0.006, y + 0.6]]], 0.9, 0.35, accent(0.9));
    for (const side of [1, -1]) strip(s, b.torso, [[[0, 145], [0, 147.2]], [[side * 0.05, 143.4], [side * 0.05, 148.8]]], () => 2.2, 0.8, accent(1, 'stitch'));
    strip(s, b.torso, [[[-0.012, 144.9], [0.012, 144.9]], [[-0.012, 147.3], [0.012, 147.3]]], () => 2.4, 1, accent(0.85));
  },
};

/** Plain shorts, seen only when the skirt swings up. */
function below(s: Sculpt, b: Body, parts: CharacterData['parts']): void {
  const paint = parts.top === 'top.swimsuit' ? main(1, 'knit') : pants(0.6, 'knit');
  wrap(s, b, 'torso', { from: 86.5, to: 98, grow: 0.15, paint, caps: true });
  s.both(() => wrap(s, b, 'leg', { from: 74, to: 95, grow: 0.15, paint }));
}

export const FORMAL_SKIRTS: Record<string, Draw> = {
  'bottom.fullSkirt': (s, b, parts) => {
    below(s, b, parts);
    skirt(s, b, over(parts, [[104, 16, 13.2, -10.6], [100, 17.4, 13.8, -11.6], [94, 19.8, 14.8, -12.8], [84, 22.6, 17, -15], [70, 26.4, 20.4, -18.6], [54, 30.6, 24, -22.4], [44, 32.8, 26, -24.4], [41.5, 33.2, 26.3, -24.7]]), (i) => pants(i === 0 ? 0.92 : i === 6 ? 0.88 : 1, i === 6 ? 'stitch' : 'weave'), { pleat: 0.32, sides: 24 });
  },
  'bottom.pencil': (s, b, parts) => {
    below(s, b, parts);
    skirt(s, b, over(parts, [[104, 16, 13.2, -10.6], [100, 17.4, 13.7, -11.6], [94, 19.4, 14, -12.6], [84, 21.6, 14, -13.2], [70, 22.6, 13.4, -13], [56, 22.8, 12.8, -12.8], [47, 22.6, 12.6, -12.8], [44.5, 22.6, 12.6, -12.8]]), (i) => pants(i === 0 ? 0.92 : i === 6 ? 0.88 : 1, i === 6 ? 'stitch' : 'weave'), { pleat: 0, sides: 18 });
  },
  'bottom.gown': (s, b, parts) => {
    below(s, b, parts);
    skirt(s, b, over(parts, [[104, 16, 13.2, -10.6], [100, 17.4, 13.7, -11.6], [94, 19.4, 14, -12.6], [84, 21.6, 14, -13.2], [66, 22.8, 13.4, -13.2], [46, 23.2, 13.4, -14], [36, 24, 14.8, -16], [18, 28, 21, -25], [6, 34, 26, -33], [4, 34.4, 26.3, -33.4]]), (i) => pants(i === 0 ? 0.92 : i === 8 ? 0.88 : 1, i === 8 ? 'stitch' : 'weave'), { pleat: 0.12, sides: 20 });
  },
};
