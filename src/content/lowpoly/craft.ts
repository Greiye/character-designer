/** The work apron, the laced coat and the plate suit: what the villager, the wayfarer and the knight wear. */
import type { CharacterData } from '../../core';
import { strip, wrap, type Body } from './body';
import { lerp, type Paint, type Sculpt } from './sculpt';
import { skirt } from './summer';

const main = (shade = 1, tile?: Paint['tile']): Paint => ({ tint: 'outfitPrimary', shade, tile });
const trim = (shade = 1, tile?: Paint['tile']): Paint => ({ tint: 'outfitSecondary', shade, tile });
const strap = (shade = 1, tile?: Paint['tile']): Paint => ({ tint: 'straps', shade, tile });
const SKIN: Paint = { tint: 'skin' };
const ramp = (from: number, to: number, a: number, b: number) => (at: number) => lerp(a, b, Math.min(1, Math.max(0, (at - from) / (to - from))));

type Rows = readonly (readonly [y: number, half: number, front: number, back: number])[];
/** A table's row at any height, `off` further out. */
const rowAt = (rows: Rows, y: number, off = 0): Rows[number] => {
  let i = 1;
  while (i < rows.length - 1 && y < rows[i]![0]) i++;
  const [a, b] = [rows[i - 1]!, rows[i]!];
  const k = (y - a[0]) / (b[0] - a[0]);
  return [y, lerp(a[1], b[1], k) + off, lerp(a[2], b[2], k) + off, lerp(a[3], b[3], k) - off];
};

/** Skirts that take the place of coat tails and hip plates. */
export const SKIRTED = new Set(['bottom.robe', 'bottom.skirt', 'bottom.sarong', 'bottom.fullSkirt', 'bottom.pencil', 'bottom.gown', 'bottom.pleated', 'bottom.midi']);

const TAILS: Rows = [[106, 15.8, 12.4, -11], [96, 20.4, 15.2, -13], [88, 21.9, 16.4, -14.4], [76, 22.6, 16.4, -15.4], [66, 23.4, 16, -16.8], [62, 23.9, 16.2, -17.3]];
const PLATES: Rows = [[102, 16.6, 13.4, -12], [94, 20.2, 15.8, -14.4], [80, 22.4, 17, -16]];

/** Heights of the corset's rows: what lies on it follows its curve. */
const BONING = [103, 105, 109, 113.5, 116.4] as const;

export const CRAFT_TOPS: Record<string, (s: Sculpt, body: Body, parts: CharacterData['parts']) => void> = {
  'top.laced': (s, b, parts) => {
    wrap(s, b, 'torso', { from: 122, to: 150.5, grow: 0.3, paint: SKIN });
    const open = ramp(124, 149, 0, 0.105);
    const cloth = 1.5;
    wrap(s, b, 'torso', { from: 112, to: 149.6, grow: cloth, open, paint: main(1, 'leather') });
    for (const side of [1, -1]) {
      const edge = (from: number, to: number) => [122, 126, 130, 133.5, 137, 140, 143, 146.5, 149.6].map((y) => {
        const [a, b] = [[side * Math.max(0.001, open(y) + from), y - (from < -0.01 ? 0 : 1)], [side * (open(y) + to), y - (from < -0.01 ? 0 : 2.6)]] as const;
        return side > 0 ? ([a, b] as const) : ([b, a] as const);
      });
      // Linen inside the neck, then the coat's border.
      strip(s, b.torso, edge(-0.02, 0.012), 0.6, 0.7, trim(0.86, 'weave'));
      strip(s, b.torso, edge(-0.001, 0.034), cloth, 1, trim(1, 'stitch'));
    }
    // Corset, laced in front.
    wrap(s, b, 'torso', { from: 101.5, to: 118, grow: 2.2, hem: 'both', rows: [101.5, 105, 109, 113.5, 118], paint: strap(1, 'leather') });
    for (const [from, to] of [[100.8, 102.8], [116.6, 118.8]] as const) wrap(s, b, 'torso', { from, to, grow: 2.7, hem: 'both', rows: [from, to], paint: trim(0.95, 'stitch') });
    strip(s, b.torso, BONING.map((y) => [[-0.028, y], [0.028, y]] as const), 2.2, 0.3, strap(0.5));
    for (const y of [104, 107.2, 110.4, 113.6]) for (const side of [1, -1]) strip(s, b.torso, [[[side * -0.022, y], [side * -0.022, y + 0.8]], [[side * 0.022, y + 2], [side * 0.022, y + 2.8]]], 2.6, 0.5, { tint: 'accent', shade: side > 0 ? 1 : 0.85 });
    for (const a of [0.12, 0.25, 0.38]) for (const side of [1, -1]) strip(s, b.torso, BONING.map((y) => [[side * a - 0.004, y], [side * a + 0.004, y]] as const), 2.2, 0.3, strap(0.7, 'stitch'));
    // Short puffed sleeves.
    s.both(() => {
      wrap(s, b, 'arm', { from: -6, to: 14, grow: (d) => (d < -2 ? 1.2 : d < 1 ? 2.2 : d < 10 ? 3.6 : 1.8), hem: 'to', rows: [-6, -1, 4, 9, 14], paint: main(1, 'leather') });
      wrap(s, b, 'arm', { from: 11.4, to: 15, grow: 2.3, hem: 'both', rows: [11.4, 15], paint: trim(1, 'stitch') });
    });
    if (SKIRTED.has(parts.bottom ?? '')) return;
    // Tails, open in front and longer behind.
    const gap = ramp(106, 62, 0.03, 0.13);
    skirt(s, b, TAILS, (i) => (i === 4 ? trim(1, 'stitch') : main(1, 'leather')), { span: (y) => [gap(y), 1 - gap(y)], pleat: 0.16, sides: 18, dip: 5 });
    for (const side of [1, -1]) skirt(s, b, TAILS.map(([y]) => rowAt(TAILS, y, 0.35)), () => trim(1, 'stitch'), { span: (y) => [side * gap(y), side * (gap(y) + 0.022)], pleat: 0, sides: 1, dip: 5 });
    // A pouch on the right hip.
    strip(s, b.torso, [[[-0.225, 92], [-0.145, 92]], [[-0.23, 97], [-0.14, 97]], [[-0.225, 102], [-0.145, 102]]], 3.4, 2.6, strap(0.95, 'leather'));
    strip(s, b.torso, [[[-0.23, 97.4], [-0.14, 97.4]], [[-0.228, 102.4], [-0.142, 102.4]]], 6, 0.5, strap(1.2, 'stitch'));
  },
  'top.plates': (s, b, parts) => {
    // Dark cloth under steel. A piece of armor of its own takes the place of the suit's.
    wrap(s, b, 'torso', { from: 92, to: 150.5, grow: 1.1, hem: 'from', paint: main(0.6, 'weave') });
    s.both(() => wrap(s, b, 'arm', { from: -6, to: 53, grow: (d) => (d > 48 ? 0.8 : 1.3), hem: 'to', rows: [-6, -1, 5, 12, 20, 25.5, 30, 38, 48, 53], paint: main(0.6, 'weave') }));
    if (!parts.chest) {
      wrap(s, b, 'torso', { from: 104, to: 143, grow: (y) => (y < 108 ? 2.4 : 3), hem: 'both', rows: [104, 109, 115, 122, 129, 136, 140, 143], paint: (y) => main(y < 110 ? 0.86 : 1, 'metal') });
      // Raised breastbone.
      strip(s, b.torso, ([[108, 0.02], [115, 0.034], [122, 0.048], [129, 0.042], [137, 0.03]] as const).map(([y, half]) => [[-half, y], [half, y]] as const), 3, 0.9, main(0.82, 'metal'));
      wrap(s, b, 'torso', { from: 140.4, to: 150, grow: (y) => (y < 143 ? 4 : 3.4), hem: 'from', rows: [140.4, 145, 150], paint: trim(1, 'metal') });
      wrap(s, b, 'neck', { from: 147.5, to: 153.5, grow: (y) => (y < 150 ? 3 : 1.8), hem: 'to', rows: [147.5, 150.5, 153.5], paint: trim(0.92, 'metal') });
    }
    if (!parts.shoulders) s.both(() => {
      wrap(s, b, 'arm', { from: 10, to: 17.5, grow: ramp(10, 17.5, 1.8, 3), hem: 'to', rows: [10, 14, 17.5], paint: trim(0.86, 'metal') });
      wrap(s, b, 'arm', { from: 3, to: 11.5, grow: ramp(3, 11.5, 2.6, 4), hem: 'to', rows: [3, 7, 11.5], paint: trim(0.94, 'metal') });
      wrap(s, b, 'arm', { from: -6, to: 5, grow: (d) => (d < -4 ? 3 : d < 0 ? 4.6 : 5), hem: 'to', rows: [-6, -2, 1.5, 5], paint: trim(1, 'metal') });
    });
    if (!parts.arms) s.both(() => wrap(s, b, 'arm', { from: 35, to: 51, grow: (d) => (d < 37 ? 3 : ramp(37, 51, 2.4, 1.7)(d)), hem: 'both', rows: [35, 36.6, 43, 51], paint: (d) => trim(d < 36.6 ? 0.86 : 1, 'metal') }));
    if (parts.chest || parts.belt) return;
    wrap(s, b, 'torso', { from: 98, to: 103, grow: 3.6, hem: 'both', rows: [98, 103], paint: trim(0.95, 'belt') });
    if (SKIRTED.has(parts.bottom ?? '')) return;
    for (const side of [1, -1]) skirt(s, b, PLATES, (i) => main(i ? 1 : 0.9, 'metal'), { span: () => [side * 0.012, side * 0.5], pleat: 0, sides: 8 });
  },
};

/** Greaves of the plate suit, over boots and trouser legs. */
export function greaves(s: Sculpt, b: Body, parts: CharacterData['parts']): void {
  if (parts.top !== 'top.plates' || parts.legs || SKIRTED.has(parts.bottom ?? '')) return;
  s.both(() => {
    wrap(s, b, 'leg', { from: 13, to: 46, grow: (y) => (y > 42 ? 3.6 : y < 28 ? 3.1 : 2.6), hem: 'both', rows: [13, 20, 28, 35, 42.4, 46], paint: (y) => trim(y > 42.4 ? 0.88 : 1, 'metal') });
    strip(s, b.leg, [[[-0.012, 14], [0.012, 14]], [[-0.03, 30], [0.03, 30]], [[-0.012, 42], [0.012, 42]]], 2.9, 0.7, trim(1, 'metal'));
  });
}

const APRON: Rows = [[106, 17, 14.2, -11], [96, 20.4, 16.8, -13], [86, 22.8, 18.4, -14], [68, 23, 18.6, -14], [53, 22.4, 18.6, -14]];
/** Work apron: one sheet from the chest to the knees, tied behind. `lift` is the thickness of what is under it. */
export function apron(s: Sculpt, b: Body, parts: CharacterData['parts'], lift: number): void {
  const cloth = strap(0.92, 'weave');
  const bib = ramp(104, 128, lift + 1.7, lift + 0.7);
  const half = ramp(106, 134, 0.165, 0.092);
  const across = (y: number) => [[-half(y), y], [half(y), y]] as const;
  strip(s, b.torso, [104, 110, 115, 122, 129, 137].map(across), bib, 0.6, cloth);
  strip(s, b.torso, [across(135.4), across(137.4)], (y) => bib(y) + 0.5, 0.4, strap(0.76, 'stitch'));
  const out = SKIRTED.has(parts.bottom ?? '') ? 3.4 : parts.top === 'top.laced' ? 1.8 : lift > 2 ? 1.3 : 0;
  const waist = lift + (out > 2 ? 4.6 : parts.top === 'top.laced' ? 3.8 : 2.5);
  const rows = APRON.map(([y]) => rowAt(APRON, y, out));
  skirt(s, b, rows, () => cloth, { span: () => [-0.172, 0.172], pleat: 0.05, sides: 10 });
  skirt(s, b, [rowAt(rows, 55, 0.3), rowAt(rows, 52.6, 0.3)], () => strap(0.76, 'stitch'), { span: () => [-0.173, 0.173], pleat: 0, sides: 8 });
  // Patches of other cloth.
  strip(s, b.torso, [[[0.03, 120], [0.066, 120.6]], [[0.032, 127.6], [0.068, 128]]], (y) => bib(y) + 0.6, 0.4, strap(0.6, 'stitch'));
  skirt(s, b, [rowAt(rows, 74, 0.45), rowAt(rows, 64, 0.45)], () => strap(0.6, 'stitch'), { span: () => [-0.1, -0.035], pleat: 0, sides: 2 });
  // Straps to the neck, the cord around the waist, its bow in front and its ends behind.
  const cord = strap(1.55);
  for (const side of [1, -1]) strip(s, b.torso, [[[side * 0.062, 136.5], [side * 0.082, 136.5]], [[side * 0.072, 143], [side * 0.094, 143]], [[side * 0.09, 149.8], [side * 0.116, 149.8]]], lift + 0.7, 0.5, strap(0.8, 'stitch'));
  wrap(s, b, 'torso', { from: 103.4, to: 105.2, grow: waist, hem: 'both', rows: [103.4, 105.2], paint: cord });
  for (const side of [1, -1]) {
    const loop = (turn: number, path: readonly (readonly [number, number])[]) => strip(s, b.torso, path.map(([a, y]) => [[turn + side * a, y], [turn + side * (a + 0.011), y + 0.5]] as const), waist + 0.3, 0.6, cord);
    loop(0, [[0, 104], [0.03, 105.4], [0.034, 101.6], [0.004, 103.4]]);
    loop(0, [[0.001, 103.6], [0.012, 97], [0.01, 91.5]]);
    loop(0.5, [[0.001, 103.6], [0.014, 95], [0.01, 86]]);
  }
}
