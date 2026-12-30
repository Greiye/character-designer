/** Clothes as real shapes: tubes with hems around the body, plus collars, straps, pockets and belts lying on them. */
import type { CharacterData } from '../../core';
import { cardigan, loafers, pleated } from '../alice/lowpoly';
import { Body, feet, hands, strip, wrap, type Surface } from './body';
import { lerp, type Paint, type Sculpt } from './sculpt';
import { CRAFT_TOPS, greaves } from './craft';
import { FORMAL_SKIRTS, FORMAL_TOPS } from './formal';
import { SUMMER_BOTTOMS, SUMMER_TOPS, drawstring, skirt } from './summer';

const main = (shade = 1, tile?: Paint['tile']): Paint => ({ tint: 'outfitPrimary', shade, tile });
const trim = (shade = 1, tile?: Paint['tile']): Paint => ({ tint: 'outfitSecondary', shade, tile });
const pants = (shade = 1, tile?: Paint['tile']): Paint => ({ tint: 'pants', shade, tile });
const SKIN: Paint = { tint: 'skin' };

/** How far each garment stands off the skin, for what is worn over it. */
const THICKNESS: Record<string, number> = {
  'top.tee': 1.3, 'top.jacket': 2.1, 'top.robe': 1.5, 'top.padded': 2, 'top.field': 1.9, 'top.vest': 1.9,
  'top.shirt': 1.8, 'top.sweater': 1.2, 'top.hoodie': 2.6, 'top.tank': 1.2, 'top.openShirt': 2, 'top.tied': 1.4, 'top.bikini': 0.9, 'top.swimsuit': 0.9,
  'top.camisole': 1, 'top.halter': 1, 'top.suit': 2.2, 'top.tuxedo': 2.2, 'top.cardigan': 2.6, 'top.coat': 2.4, 'top.laced': 2, 'top.plates': 3.2,
  'bottom.pants': 1.1, 'bottom.fitted': 0.7, 'bottom.shorts': 1.4, 'bottom.cargo': 1.7, 'bottom.robe': 0.8,
  'bottom.trunks': 1.6, 'bottom.denim': 1.3, 'bottom.briefs': 0.9, 'bottom.sarong': 0.9, 'bottom.skirt': 0.9, 'bottom.pleated': 0.9,
  'bottom.dress': 1.1, 'bottom.fullSkirt': 0.9, 'bottom.pencil': 0.9, 'bottom.gown': 0.9, 'bottom.patched': 1.7,
};
const SLEEVE: Record<string, number> = { 'top.jacket': 1.7, 'top.robe': 2, 'top.padded': 1.6, 'top.field': 1.6, 'top.vest': 2, 'top.sweater': 1, 'top.hoodie': 1.9, 'top.suit': 1.6, 'top.tuxedo': 1.6, 'top.cardigan': 2.2, 'top.coat': 1.9, 'top.laced': 2.4, 'top.plates': 1.4 };
export const layers = (parts: CharacterData['parts']) => ({
  // The plate suit without its own breastplate is only the cloth under it.
  torso: parts.top === 'top.plates' && parts.chest && parts.chest !== 'chest.apron' ? 1.2 : (THICKNESS[parts.top ?? ''] ?? 0),
  hips: Math.max(THICKNESS[parts.top ?? ''] ?? 0, THICKNESS[parts.bottom ?? ''] ?? 0),
  legs: THICKNESS[parts.bottom ?? ''] ?? 0,
  arms: SLEEVE[parts.top ?? ''] ?? 0,
});

/** Widens smoothly from `a` at `from` to `b` at `to`. */
const ramp = (from: number, to: number, a: number, b: number) => (at: number) => lerp(a, b, Math.min(1, Math.max(0, (at - from) / (to - from))));

/** A band standing up around the neck, open in front by `gap` (turns). */
function collar(s: Sculpt, body: Body, paint: Paint, o: { height: number; gap: number; lean?: number; grow?: number }): void {
  const g = o.grow ?? 1.2;
  const ring = (y: number, off: number) =>
    Array.from({ length: 9 }, (_, i) => {
      const a = o.gap + ((1 - 2 * o.gap) * i) / 8;
      return body.neck(a, y, off);
    });
  s.loft([ring(147.5, g + 2), ring(149.5 + o.height, g + (o.lean ?? 0.6)), ring(149.3 + o.height, g + (o.lean ?? 0.6) - 0.8), ring(148, g)], paint, { closed: false });
}

const TOPS: Record<string, (s: Sculpt, body: Body, parts: CharacterData['parts']) => void> = {
  ...SUMMER_TOPS,
  ...FORMAL_TOPS,
  ...CRAFT_TOPS,
  'top.cardigan': cardigan,
  'top.shirt': (s, b) => {
    const cloth = ramp(90, 122, 2.9, 1.5);
    wrap(s, b, 'torso', { from: 90, to: 150.5, grow: cloth, hem: 'from', paint: (y) => main(y < 93 ? 0.9 : 1, y < 93 ? 'stitch' : 'weave') });
    strip(s, b.torso, [90.5, 104, 118, 132, 147].map((y) => [[-0.02, y], [0.02, y]] as const), cloth, 0.4, main(0.92, 'stitch'));
    for (const y of [98, 108, 118, 128, 138]) strip(s, b.torso, [[[-0.006, y - 0.6], [0.006, y - 0.6]], [[-0.006, y + 0.6], [0.006, y + 0.6]]], (at) => cloth(at) + 0.9, 0.35, trim(1));
    strip(s, b.torso, [[[0.05, 126.5], [0.125, 126.5]], [[0.05, 134.5], [0.125, 134.5]]], cloth, 0.4, main(0.94, 'stitch'));
    s.both(() => wrap(s, b, 'arm', { from: -6, to: 19, grow: ramp(-6, 19, 1, 2.4), hem: 'to', rows: [-6, -1, 5, 12, 17, 19], paint: (d) => main(d > 17 ? 0.9 : 1, d > 17 ? 'stitch' : 'weave') }));
    for (const side of [1, -1]) strip(s, b.torso, [[[side * 0.012, 142.5], [side * 0.06, 141]], [[side * 0.03, 147], [side * 0.115, 144.5]], [[side * 0.07, 150.4], [side * 0.14, 147.5]]], 2, 0.6, main(0.94, 'stitch'));
    collar(s, b, main(0.94, 'stitch'), { height: 2.2, gap: 0.06, lean: 1.2, grow: 1.3 });
  },
  // Open over a turtleneck, belted at the back, with tails to the calf.
  'top.coat': (s, b) => {
    wrap(s, b, 'torso', { from: 91, to: 150.5, grow: 0.9, paint: trim(0.92, 'knit') });
    wrap(s, b, 'neck', { from: 147, to: 156, grow: (y) => (y < 149 ? 1.5 : 1), hem: 'to', rows: [147, 150, 153.4, 156], paint: (y) => trim(y > 153.4 ? 1 : 0.88, 'knit') });
    const cloth = ramp(100, 122, 2.6, 2);
    const gap = ramp(100, 148, 0.05, 0.08);
    wrap(s, b, 'torso', { from: 99, to: 149.5, grow: cloth, open: gap, paint: main(1, 'weave') });
    // Tails in deep folds, red inside.
    const rows = [[102, 16.8, 13.8, -11.6], [97, 18.8, 14.8, -12.8], [84, 21.6, 16, -15], [66, 24, 17.4, -17.4], [48, 26.6, 19, -20], [36, 28.4, 20, -22], [33.6, 28.6, 20.2, -22.2]] as const;
    const slit = (y: number) => lerp(0.055, 0.1, Math.min(1, Math.max(0, (100 - y) / 60)));
    skirt(s, b, rows, (i) => main(i === 5 ? 0.86 : 1, i === 5 ? 'stitch' : 'weave'), { slit, front: true, pleat: 0.16, sides: 20 });
    skirt(s, b, rows.map(([y, w, f, k]) => [y, w - 0.5, f - 0.5, k + 0.5] as const), () => ({ tint: 'accent', shade: 0.8 }), { slit, front: true, pleat: 0.16, sides: 20 });
    wrap(s, b, 'torso', { from: 97.6, to: 102.4, grow: 3.4, hem: 'both', open: () => 0.12, paint: trim(1, 'belt') });
    for (const side of [1, -1]) {
      const at = (y: number, w: number): [number, number] => [side * (gap(y) + w), y];
      strip(s, b.torso, [[at(108, -0.004), at(108, 0.006)], [at(118, -0.005), at(120, 0.04)], [at(130, -0.005), at(133, 0.068)], [at(139, -0.005), at(143.5, 0.092)], [at(148.6, -0.004), at(147, 0.045)]], cloth, 0.9, trim(1.04, 'leather'));
      for (const y of [112, 105.6]) strip(s, b.torso, [[at(y - 0.9, 0.042), at(y - 0.9, 0.06)], [at(y + 0.9, 0.042), at(y + 0.9, 0.06)]], cloth, 0.9, { tint: 'accent', tile: 'metal' });
    }
    s.both(() => {
      wrap(s, b, 'arm', { from: -6, to: 53, grow: (d) => 1.7 + 0.5 * Math.min(1, Math.max(0, (d - 28) / 24)), hem: 'to', rows: [-6, -1, 5, 12, 20, 25.5, 30, 38, 48, 53], paint: main(1, 'weave') });
      wrap(s, b, 'arm', { from: 48.4, to: 53.4, grow: 2.8, hem: 'both', paint: trim(1, 'stitch') });
    });
    collar(s, b, main(0.9, 'weave'), { height: 6.4, gap: 0.1, lean: 3, grow: 2.2 });
  },
  'top.sweater': (s, b) => {
    wrap(s, b, 'torso', { from: 91, to: 150.5, grow: ramp(91, 112, 2.2, 1.2), hem: 'from', paint: (y) => main(y < 96 ? 0.88 : 1, 'knit') });
    s.both(() => wrap(s, b, 'arm', { from: -6, to: 53, grow: (d) => (d > 47 ? 0.9 : 1.2), hem: 'to', rows: [-6, -1, 5, 12, 20, 25.5, 30, 38, 48, 53], paint: (d) => main(d > 48 ? 0.88 : 1, 'knit') }));
    wrap(s, b, 'neck', { from: 147, to: 156.5, grow: (y) => (y < 149 ? 1.6 : 1.1), hem: 'to', rows: [147, 150, 153.4, 156.5], paint: (y) => main(y > 153.4 ? 0.96 : 0.86, 'knit') });
  },
  'top.hoodie': (s, b) => {
    const cloth = ramp(89, 120, 3.6, 2.4);
    wrap(s, b, 'torso', { from: 89, to: 150.5, grow: cloth, hem: 'from', paint: (y) => main(y < 94 ? 0.84 : 1, y < 94 ? 'knit' : 'weave') });
    // A pouch across the belly.
    strip(s, b.torso, [[[-0.15, 96.5], [0.15, 96.5]], [[-0.15, 102], [0.15, 102]], [[-0.085, 111], [0.085, 111]]], cloth, 0.8, main(0.9, 'stitch'));
    s.both(() => wrap(s, b, 'arm', { from: -6, to: 53, grow: (d) => (d > 48 ? 1.2 : 2), hem: 'to', rows: [-6, -1, 5, 12, 20, 25.5, 30, 38, 47, 48.6, 53], paint: (d) => main(d > 48 ? 0.84 : 1, d > 48 ? 'knit' : 'weave') }));
    // The hood lies folded on the back.
    const fold = (k: number) => Array.from({ length: 11 }, (_, i) => {
      const a = 0.07 + (0.86 * i) / 10;
      const back = Math.max(0, -Math.cos(a * Math.PI * 2));
      const [y, off] = [[146.5, 2.6 + back * 2.6], [149.5 + back * 0.5, 4 + back * 5], [153 + back * 1.4, 3.4 + back * 3.6], [152 + back * 0.6, 1.7 + back * 1], [148.5, 1]][k]!;
      return b.neck(a, y!, off!);
    });
    s.loft([0, 1, 2, 3, 4].map(fold), (i) => (i > 1 ? trim(0.9, 'weave') : main(0.96, 'weave')), { closed: false });
    for (const side of [1, -1]) strip(s, b.torso, [[[side * 0.035, 146], [side * 0.045, 146]], [[side * 0.032, 139], [side * 0.042, 139]], [[side * 0.034, 132.5], [side * 0.044, 132.5]]], (y) => cloth(y) + 0.2, 0.5, trim(1));
  },
  'top.tee': (s, b) => {
    wrap(s, b, 'torso', { from: 92, to: 150.5, grow: ramp(92, 122, 2.5, 1.1), hem: 'from', paint: (y) => (y < 96 ? main(1, 'stitch') : main(1, 'weave')) });
    s.both(() => wrap(s, b, 'arm', { from: -6, to: 17, grow: ramp(-6, 17, 0.9, 2.3), hem: 'to', paint: (d) => (d > 13 ? main(1, 'stitch') : main(1, 'weave')), rows: [-6, -1, 5, 11, 14, 17] }));
    wrap(s, b, 'torso', { from: 147.6, to: 150.8, grow: 1.8, paint: trim(1, 'knit') });
  },
  'top.jacket': (s, b) => {
    wrap(s, b, 'torso', { from: 94, to: 150.5, grow: ramp(94, 108, 1.9, 0.8), paint: trim(1, 'weave') });
    wrap(s, b, 'torso', { from: 147.8, to: 150.8, grow: 1.2, paint: trim(0.9, 'knit') });
    const gap = ramp(92, 148, 0.05, 0.085);
    const cloth = ramp(90, 120, 3, 2);
    wrap(s, b, 'torso', { from: 90, to: 149.5, grow: cloth, hem: 'from', open: gap, paint: (y) => (y < 95 ? main(0.82, 'knit') : main(1, 'leather')) });
    for (const side of [1, -1]) {
      const at = (y: number, w: number): [number, number] => [side * (gap(y) + w), y];
      // Facing down the front, opening into a lapel.
      strip(s, b.torso, [[at(91, -0.008), at(91, 0.022)], [at(118, -0.01), at(118, 0.024)], [at(133, -0.016), at(131, 0.075)], [at(141, -0.012), at(140, 0.07)], [at(148.5, 0), at(148.5, 0.05)]], cloth, 0.8, main(0.78, 'stitch'));
      strip(s, b.torso, [[[side * 0.12, 101], [side * 0.2, 104]], [[side * 0.122, 103], [side * 0.2, 106]]], cloth, 0.6, main(0.7));
    }
    s.both(() => wrap(s, b, 'arm', { from: -6, to: 53, grow: (d) => 1.5 + (d > 30 ? 0.5 : 0) + (d > 48 ? -0.3 : 0), hem: 'to', paint: (d) => (d > 48 ? main(0.8, 'knit') : main(1, 'leather')), rows: [-6, -1, 5, 12, 20, 25.5, 30, 38, 48, 48.6, 53] }));
    collar(s, b, main(0.82, 'knit'), { height: 4, gap: 0.13, lean: 1.4, grow: 1.6 });
  },
  'top.field': (s, b) => {
    const cloth = ramp(90, 122, 3.1, 1.8);
    wrap(s, b, 'torso', { from: 90, to: 150.5, grow: cloth, hem: 'from', paint: (y) => (y < 94 ? main(0.86, 'stitch') : main(1, 'camo')) });
    strip(s, b.torso, [90.5, 104, 118, 132, 148].map((y) => [[-0.022, y], [0.022, y]] as const), cloth, 0.8, main(0.8, 'stitch'));
    for (const side of [1, -1]) {
      const pocket = (y0: number, y1: number, over: number, paint: Paint) => strip(s, b.torso, [[[side * 0.05, y0], [side * 0.14, y0]], [[side * 0.05, y1], [side * 0.14, y1]]], (y) => cloth(y) + over, 0.9, paint);
      pocket(125.5, 134, 0, main(0.92, 'camo'));
      pocket(133, 136.4, 0.5, main(0.8, 'stitch'));
      pocket(98, 108, 0, main(0.92, 'camo'));
      pocket(107, 110.4, 0.5, main(0.8, 'stitch'));
    }
    s.both(() => {
      wrap(s, b, 'arm', { from: -6, to: 53, grow: (d) => (d > 47 ? 1.2 : 1.6), hem: 'to', paint: (d) => (d > 48 ? trim(1, 'stitch') : main(1, 'camo')), rows: [-6, -1, 5, 12, 20, 25.5, 30, 38, 48, 53] });
      strip(s, b.arm, [[[-0.24, 22], [-0.24, 32]], [[-0.42, 22], [-0.42, 32]]], 1.7, 0.5, main(0.75, 'stitch'));
      strip(s, b.arm, [[[0.1, -3], [-0.1, -3]], [[0.06, 5], [-0.06, 5]]], 1.9, 0.5, main(0.75, 'stitch'));
    });
    collar(s, b, main(0.78, 'stitch'), { height: 3.6, gap: 0.07, lean: 1.6, grow: 1.5 });
  },
  'top.robe': (s, b) => {
    wrap(s, b, 'torso', { from: 130, to: 150.5, grow: 0.3, paint: SKIN });
    // The crossed front leaves a V of skin at the neck.
    const open = (y: number) => ramp(128, 150, 0, 0.12)(y);
    wrap(s, b, 'torso', { from: 90, to: 150, grow: ramp(90, 112, 3, 1.4), hem: 'from', open, paint: main(1, 'plaid') });
    const edge = (side: number, y: number): [number, number] => [side * open(y), y];
    for (const side of [1, -1]) {
      const from: [number, number] = side > 0 ? [-0.07, 107] : [0.07, 107];
      strip(s, b.torso, [[from, [from[0] + side * 0.05, 104]], [[side * -0.012, 121], [side * 0.05, 119]], [edge(side, 131), [side * (open(131) + 0.05), 129]], [edge(side, 141), [side * (open(141) + 0.05), 140]], [edge(side, 149.5), [side * (open(149.5) + 0.05), 149.5]]], side > 0 ? 1.6 : 2, 0.7, trim(1, 'stitch'));
    }
    wrap(s, b, 'torso', { from: 100, to: 109, grow: 2.7, hem: 'both', paint: trim(0.94, 'belt') });
    strip(s, b.torso, [[[-0.045, 101], [0.045, 101]], [[-0.045, 108], [0.045, 108]]], 2.8, 1.6, trim(0.8));
    s.both(() => {
      wrap(s, b, 'arm', { from: -6, to: 51, grow: (d, a) => 1.3 + ramp(18, 51, 0, 1)(d) * (2.6 + 5.4 * Math.max(0, -Math.cos(a * Math.PI * 2))), hem: 'to', paint: (d) => (d > 45 ? trim(1, 'stitch') : main(1, 'plaid')), rows: [-6, -1, 5, 12, 20, 27, 36, 45, 51] });
    });
  },
  'top.vest': (s, b) => {
    // The shirt: a loose body that shows in the neck, and full sleeves.
    wrap(s, b, 'torso', { from: 118, to: 150.5, grow: 0.9, paint: trim(1, 'weave') });
    const open = ramp(119, 149, 0, 0.1);
    const cloth = ramp(88, 116, 2.9, 1.9);
    wrap(s, b, 'torso', { from: 88, to: 149.5, grow: cloth, hem: 'from', open, paint: (y) => (y < 92 ? main(0.84, 'stitch') : main(1, 'weave')) });
    for (const y of [93, 99.5, 106, 112.5]) strip(s, b.torso, [[[0.008, y - 0.8], [0.02, y - 0.8]], [[0.008, y + 0.8], [0.02, y + 0.8]]], cloth, 0.6, { tint: 'straps', shade: 0.8 });
    strip(s, b.torso, [88.6, 104, 119].map((y) => [[-0.003, y], [0.001, y]] as const), cloth, 0.3, main(0.6));
    for (const side of [1, -1]) strip(s, b.torso, [[[side * 0.07, 102.6], [side * 0.15, 103.6]], [[side * 0.07, 104.4], [side * 0.15, 105.4]]], cloth, 0.4, main(0.7, 'stitch'));
    s.both(() => {
      wrap(s, b, 'arm', { from: -6, to: 53, grow: (d) => (d > 48 ? 0.9 : ramp(-6, 44, 1.1, 2.8)(d)), hem: 'to', rows: [-6, -1, 5, 12, 20, 25.5, 30, 38, 46, 48.6, 53], paint: (d) => trim(d > 48 ? 0.9 : 1, d > 48 ? 'stitch' : 'weave') });
      // The vest's armhole.
      wrap(s, b, 'arm', { from: -6, to: 0.5, grow: 2, hem: 'to', rows: [-6, -2, 0.5], paint: main(0.88, 'weave') });
    });
    collar(s, b, trim(0.96, 'stitch'), { height: 3.2, gap: 0.09, lean: 1.4, grow: 1.4 });
  },
  'top.padded': (s, b) => {
    const puff = (at: number, step: number) => (Math.round(at / step) % 2 ? 2.4 : 1.3);
    const rows = [92, 98, 104, 110, 116, 122, 128, 134, 140, 145, 150.5];
    wrap(s, b, 'torso', { from: 92, to: 150.5, grow: (y) => (rows.indexOf(y) % 2 ? 2.5 : 1.4), hem: 'from', rows, paint: main(0.8, 'quilt') });
    strip(s, b.torso, [92.4, 104, 116, 128, 140, 149].map((y) => [[-0.012, y], [0.012, y]] as const), 2.5, 0.3, main(0.6, 'stitch'));
    s.both(() => {
      wrap(s, b, 'arm', { from: -6, to: 53, grow: (d) => (d > 48 ? 1 : puff(d, 6)), hem: 'to', rows: [-6, 0, 6, 12, 18, 24, 30, 36, 42, 48, 53], paint: (d) => (d < 18 ? trim(0.94, 'quilt') : main(0.68, 'quilt')) });
    });
    collar(s, b, trim(0.94, 'quilt'), { height: 4.4, gap: 0.03, lean: 0.8, grow: 1.6 });
  },
};

/** Where trouser legs end inside the boots, or null without boots. */
const tucked = (parts: CharacterData['parts']): number | null => (parts.shoes === 'shoes.boots' ? 21 : parts.shoes === 'shoes.leather' ? 32 : parts.shoes === 'shoes.laced' ? 37 : null);

/** Trousers: hips, and legs with `grow` by height, ending at `cuff`. */
function trousers(s: Sculpt, body: Body, o: { cuff: number; leg(y: number): number; tile: Paint['tile'] }): void {
  wrap(s, body, 'torso', { from: 86.5, to: 102, grow: 0.7, paint: (y) => (y > 98 ? pants(0.8, 'stitch') : pants(1, o.tile)), caps: true, rows: [86.5, 90, 94, 98.4, 102] });
  s.both(() =>
    wrap(s, body, 'leg', {
      from: o.cuff, to: 95, grow: o.leg, hem: 'from',
      rows: [o.cuff, o.cuff + 4.5, 24, 35, 44, 48.5, 54, 62, 73, 84, 89, 95].filter((y, i, all) => i < 2 || y > all[1]! + 2),
      paint: (y) => (y < o.cuff + 4.5 ? pants(0.88, 'stitch') : pants(1, o.tile)),
    }),
  );
}

const BOTTOMS: Record<string, (s: Sculpt, body: Body, parts: CharacterData['parts']) => void> = {
  ...SUMMER_BOTTOMS,
  ...FORMAL_SKIRTS,
  'bottom.pleated': pleated,
  'bottom.trunks': (s, b) => {
    trousers(s, b, { cuff: 60, tile: 'weave', leg: (y) => lerp(2.9, 0.9, Math.min(1, (y - 60) / 28)) });
    s.both(() => strip(s, b.leg, [[[0.22, 60.4], [0.28, 60.4]], [[0.22, 74], [0.28, 74]], [[0.22, 88], [0.28, 88]]], (y) => lerp(2.9, 0.9, Math.min(1, (y - 60) / 28)), 0.3, trim(1)));
    drawstring(s, b, 100, 0.8);
  },
  'bottom.denim': (s, b) => {
    trousers(s, b, { cuff: 74, tile: 'denim', leg: () => 1 });
    s.both(() => {
      wrap(s, b, 'leg', { from: 73.4, to: 76.6, grow: 1.4, hem: 'both', paint: pants(1.25, 'stitch') });
      strip(s, b.leg, [[[0.1, 87.5], [0.2, 91]], [[0.1, 88.6], [0.2, 92.2]]], 1, 0.4, pants(0.74, 'stitch'));
    });
    for (const a of [0.09, -0.09, 0.4, -0.4]) strip(s, b.torso, [[[a - 0.009, 97.6], [a + 0.009, 97.6]], [[a - 0.009, 102.4], [a + 0.009, 102.4]]], 0.7, 0.6, pants(0.7, 'stitch'));
    strip(s, b.torso, [[[-0.012, 99], [0.012, 99]], [[-0.012, 101.2], [0.012, 101.2]]], 0.7, 0.6, { tint: 'accent', shade: 0.9, tile: 'metal' });
  },
  'bottom.pants': (s, b, parts) => {
    const boots = tucked(parts);
    trousers(s, b, { cuff: boots ?? 7.5, tile: 'denim', leg: (y) => (y > 80 ? 0.9 : y > 56 ? 1.3 : y > 40 ? 1.2 : boots && y < boots + 5 ? 0.8 : 2) });
  },
  'bottom.dress': (s, b, parts) => {
    const boots = tucked(parts);
    const leg = (y: number) => (y > 80 ? 0.9 : boots && y < boots + 5 ? 0.8 : 1.5);
    trousers(s, b, { cuff: boots ?? 7, tile: 'weave', leg });
    // Pressed creases.
    s.both(() => strip(s, b.leg, [10, 30, 48, 66, 86].filter((y) => y > (boots ?? 7)).map((y) => [[-0.008, y], [0.008, y]] as const), leg, 0.4, pants(1.12)));
  },
  'bottom.fitted': (s, b, parts) => trousers(s, b, { cuff: tucked(parts) ?? 9, tile: 'weave', leg: () => 0.6 }),
  'bottom.shorts': (s, b) => trousers(s, b, { cuff: 54, tile: 'denim', leg: (y) => lerp(2.4, 0.9, Math.min(1, (y - 54) / 32)) }),
  'bottom.cargo': (s, b, parts) => {
    const boots = tucked(parts);
    const cuff = boots ? boots - 1 : 9;
    // Baggy, gathered above the boot.
    trousers(s, b, { cuff, tile: 'camo', leg: (y) => (y > 86 ? 1 : y > 56 ? 2 : y > 40 ? 1.6 : y < cuff + 2 ? 0.7 : 2.9) });
    s.both(() => {
      const side = (y0: number, y1: number, grow: number, paint: Paint) => strip(s, b.leg, [[[0.17, y0], [0.34, y0]], [[0.17, y1], [0.34, y1]]], grow, 1.2, paint);
      side(56, 68, 1.8, pants(0.92, 'camo'));
      side(66.6, 70, 2.6, pants(0.78, 'stitch'));
      strip(s, b.leg, [[[-0.11, 44], [0.11, 44]], [[-0.13, 51], [0.13, 51]], [[-0.11, 58], [0.11, 58]]], 1.6, 0.6, pants(0.8, 'stitch'));
      if (!parts.legs) wrap(s, b, 'leg', { from: 71.5, to: 74.5, grow: 2.6, hem: 'both', paint: { tint: 'straps', tile: 'belt' } });
    });
  },
  'bottom.patched': (s, b) => {
    const leg = (y: number) => (y > 86 ? 1 : y > 70 ? 1.6 : y > 44 ? 2 : 2.9);
    trousers(s, b, { cuff: 32, tile: 'weave', leg });
    // Rolled up, with a patch on the left knee and one behind the right.
    s.both(() => wrap(s, b, 'leg', { from: 30.6, to: 35.6, grow: 3.7, hem: 'both', rows: [30.6, 35.6], paint: pants(1.2, 'stitch') }));
    strip(s, b.leg, [[[-0.07, 45], [0.08, 45.6]], [[-0.075, 51], [0.075, 51.4]], [[-0.066, 57], [0.07, 57]]], leg, 0.8, pants(1.3, 'stitch'));
    const right: Surface = (around, y, grow) => {
      const c = b.leg(around, y, grow);
      return { ...c, p: [-c.p[0], c.p[1], c.p[2]], w: c.w.map(([bone, k]) => [bone.replace(/^left/, 'right'), k] as const) };
    };
    strip(s, right, [[[0.56, 60], [0.43, 60.6]], [[0.565, 66], [0.43, 66.4]], [[0.56, 72], [0.44, 72]]], leg, 0.8, pants(0.72, 'stitch'));
  },
  'bottom.robe': (s, b) => {
    skirt(s, b, [[102, 16.4, 13.4, -11], [94, 19.6, 14.4, -12.6], [84, 21, 15, -13.4], [66, 22.4, 15, -14], [46, 23.6, 15.2, -15], [27, 25.4, 16.2, -16], [13, 27, 17.4, -17], [14.5, 25.4, 16, -15.6]], (i) => (i === 5 ? trim(1, 'stitch') : i > 5 ? trim(0.5) : main(1, 'plaid')));
    // Leggings, seen when the skirt swings.
    s.both(() => wrap(s, b, 'leg', { from: 7, to: 44, grow: 0.3, paint: pants(0.8, 'weave') }));
  },
};

const SHOES: Record<string, (s: Sculpt, body: Body, parts: CharacterData['parts']) => void> = {
  'shoes.barefoot': (s, b) => feet(s, b, SKIN, { grow: 0 }),
  'shoes.flipflops': (s, b) => feet(s, b, SKIN, { grow: 0, open: { paint: { tint: 'shoes', tile: 'leather' }, thong: true } }),
  'shoes.sandals': (s, b) => {
    feet(s, b, SKIN, { grow: 0, open: { paint: { tint: 'shoes', tile: 'leather' }, thong: false } });
    s.both(() => wrap(s, b, 'leg', { from: 8.6, to: 11, grow: 0.7, hem: 'both', paint: { tint: 'shoes', shade: 0.92, tile: 'belt' } }));
  },
  'shoes.loafers': loafers,
  'shoes.basic': (s, b) => {
    feet(s, b, { tint: 'shoes', tile: 'leather' }, { grow: 0.5, laces: true });
    s.both(() => wrap(s, b, 'leg', { from: 7, to: 10.6, grow: 1.1, hem: 'to', paint: { tint: 'shoes', shade: 0.8, tile: 'stitch' } }));
  },
  // Plain and worn, up to under the knee.
  'shoes.leather': (s, b) => {
    feet(s, b, { tint: 'shoes', tile: 'leather' }, { grow: 0.8, heel: true });
    s.both(() => wrap(s, b, 'leg', { from: 7, to: 38, grow: (y) => (y > 34 ? 2.2 : y > 16 ? 1.7 : 1.9), hem: 'to', rows: [7, 12, 18, 25, 32, 36, 38], paint: (y) => ({ tint: 'shoes', shade: y > 36 ? 0.72 : 1, tile: y > 36 ? 'stitch' : 'leather' }) }));
  },
  // Laced up the front to under the knee.
  'shoes.laced': (s, b) => {
    feet(s, b, { tint: 'shoes', tile: 'leather' }, { grow: 0.8, heel: true });
    s.both(() => {
      wrap(s, b, 'leg', { from: 7, to: 44, grow: (y) => (y > 38 ? 2.3 : 1.7), hem: 'to', rows: [7, 12, 18, 25, 32, 38, 41.8, 44], paint: (y) => (y > 41.8 ? trim(1, 'stitch') : { tint: 'shoes', tile: 'leather' }) });
      for (const y of [12.5, 25.5]) wrap(s, b, 'leg', { from: y, to: y + 2.2, grow: 2.2, hem: 'both', paint: { tint: 'straps', tile: 'belt' } });
      strip(s, b.leg, [[[-0.055, 15.5], [0.055, 15.5]], [[-0.055, 25], [0.055, 25]]], 1.8, 0.3, { tint: 'shoes', shade: 1, tile: 'laces' });
      strip(s, b.leg, [[[-0.055, 28.4], [0.055, 28.4]], [[-0.055, 35], [0.055, 35]], [[-0.055, 41], [0.055, 41]]], (y) => (y > 38 ? 2.4 : 1.8), 0.3, { tint: 'shoes', shade: 1, tile: 'laces' });
    });
  },
  'shoes.boots': (s, b, parts) => {
    // Steel in the armor's color, but plain leather with the cracked plates.
    const trim: Paint = parts.chest === 'chest.plates' ? { tint: 'shoes', shade: 0.8, tile: 'leather' } : { tint: 'armor', tile: 'metal' };
    feet(s, b, { tint: 'shoes', tile: 'leather' }, { grow: 0.8, heel: true, toe: { ...trim, shade: (trim.shade ?? 1) * 0.9 } });
    s.both(() => {
      wrap(s, b, 'leg', { from: 7, to: 27, grow: (y) => (y > 23 ? 2.4 : 1.7), hem: 'to', rows: [7, 12, 18, 23.4, 24, 27], paint: (y) => ({ tint: 'shoes', shade: y > 23.5 ? 0.75 : 1, tile: y > 23.5 ? 'stitch' : 'leather' }) });
      wrap(s, b, 'leg', { from: 12.5, to: 15.6, grow: 2.3, hem: 'both', paint: { tint: 'straps', tile: 'belt' } });
      strip(s, b.leg, [[[0.15, 12.3], [0.27, 12.3]], [[0.15, 15.8], [0.27, 15.8]]], 2.4, 0.6, trim);
      strip(s, b.leg, [[[-0.05, 16.5], [0.05, 16.5]], [[-0.05, 23], [0.05, 23]]], 1.8, 0.3, { tint: 'shoes', shade: 1, tile: 'laces' });
    });
  },
};

/** Clothes that show the skin of the chest, and of the legs. */
const BARE_TOPS = new Set([...Object.keys(SUMMER_TOPS), 'top.camisole', 'top.halter']);
const BARE_LEGS = new Set([...Object.keys(SUMMER_BOTTOMS), ...Object.keys(FORMAL_SKIRTS), 'bottom.shorts', 'bottom.trunks', 'bottom.denim', 'bottom.pleated']);
/** Where the skin of the arm starts, below sleeves that end above the wrist. */
const CUFF: Record<string, number> = { 'top.tee': 13, 'top.laced': 11, 'top.shirt': 15, 'top.openShirt': 17, 'top.tied': 9, ...Object.fromEntries(['none', 'bikini', 'swimsuit', 'tank', 'camisole', 'halter'].map((id) => [`top.${id}`, -6])) };

/** Everything below the neck that is not armor: clothes, and the skin they leave bare. */
export function dress(s: Sculpt, body: Body, parts: CharacterData['parts']): void {
  const top = TOPS[parts.top ?? ''];
  const bottom = BOTTOMS[parts.bottom ?? ''];
  const shoes = SHOES[parts.shoes ?? ''];
  wrap(s, body, 'torso', top && !BARE_TOPS.has(parts.top!) ? { from: 143, to: 150.5, grow: 0, paint: SKIN } : { from: 86.5, to: 150.5, grow: 0, paint: SKIN, caps: true });
  const cuff = !top ? -6 : (CUFF[parts.top!] ?? 45);
  s.both(() => wrap(s, body, 'arm', { from: cuff, to: 54, grow: 0, paint: SKIN }));
  const bare = !bottom || BARE_LEGS.has(parts.bottom!);
  s.both(() => wrap(s, body, 'leg', { from: 7, to: bare ? 95 : 12, grow: 0, paint: SKIN }));
  bottom?.(s, body, parts);
  top?.(s, body, parts);
  if (shoes) shoes(s, body, parts);
  else feet(s, body, SKIN, { grow: 0 });
  greaves(s, body, parts);
  const glove: Paint = { tint: 'gloves', tile: 'leather' };
  hands(s, body, parts.gloves ? { paint: glove, tips: parts.gloves === 'gloves.full' } : null);
  // Up the forearm, where no sleeve or armor covers it.
  if (parts.gloves === 'gloves.long' && cuff < 24 && !parts.arms) s.both(() => {
    wrap(s, body, 'arm', { from: 25, to: 53, grow: 0.9, hem: 'from', rows: [25, 27.4, 34, 42, 53], paint: (d) => ({ ...glove, shade: d < 27.4 ? 0.74 : 1, ...(d < 27.4 ? { tile: 'stitch' as const } : {}) }) });
    for (const d of [34, 42.5]) wrap(s, body, 'arm', { from: d, to: d + 1.9, grow: 1.4, hem: 'both', paint: { tint: 'straps', tile: 'belt' } });
  });
}

export const CLOTHES: readonly string[] = [...Object.keys(TOPS), ...Object.keys(BOTTOMS), ...Object.keys(SHOES), 'chest.apron', 'gloves.fingerless', 'gloves.full', 'gloves.long'];

/** Scarf, pendant and choker, over whatever is worn on the chest. */
const NECKWEAR: Record<string, (s: Sculpt, body: Body, lift: number) => void> = {
  'acc.scarf': (s, b, lift) => {
    const paint: Paint = { tint: 'accent', tile: 'plaid' };
    const g = 2.6 + lift * 0.6;
    wrap(s, b, 'neck', { from: 147, to: 156, grow: (y) => g + (y < 149 ? 2.4 : y > 154 ? -0.6 : 1.4), hem: 'both', rows: [147, 151, 156], sides: 10, paint });
    const front = b.torso(0.03, 143, lift + 1.6).p;
    const tip = b.torso(0.035, 116, lift + 1.6).p;
    const root = s.joint('scarf', 'chest', [front[0] + 1, 148, front[2] + 0.4], tip, { stiffness: 10, drag: 0.3, gravity: 0.5, collide: false, maxAngle: 0.9 });
    const w = [[root, 1]] as const;
    const at = (y: number, k: number) => {
      const p = b.torso(0.032, Math.min(y, 143), lift + 1.6).p;
      return { p: [front[0] + 1 + (148 - y) * 0.05, y, p[2]] as [number, number, number], w, size: [3.4 * k, 0.8] as [number, number] };
    };
    s.tube([at(149, 0.8), at(138, 1), at(127, 1.05), at(116, 1.1)], [0, 0, 1], [[-1, 0], [-0.8, 1], [0.8, 1], [1, 0], [0, -1]], paint);
  },
  'neck.pendant': (s, b, lift) => {
    const cord: Paint = { color: '#c9a227', tile: 'metal' };
    const v = (side: number): (readonly [readonly [number, number], readonly [number, number]])[] => [[[side * 0.1, 149], [side * 0.112, 149]], [[side * 0.055, 141], [side * 0.066, 140.4]], [[side * -0.004, 134], [side * 0.008, 132.8]]];
    for (const side of [1, -1]) strip(s, b.torso, v(side), lift + 0.6, 0.5, cord);
    const at = b.torso(0, 133.4, lift + 1.4).p;
    const root = s.joint('pendant', 'chest', at, [at[0], at[1] - 5, at[2]], { stiffness: 7, drag: 0.15, gravity: 0.8, collide: false, maxAngle: 0.8 });
    const w = [[root, 1]] as const;
    s.tube([[0.2, 0.1], [-1.6, 1.7], [-3.4, 1.7], [-5.6, 0]].map(([y, k]) => ({ p: [at[0], at[1] + y!, at[2]], w, size: [k!, k! * 0.7] })), [0, 0, 1], [[-1, 0], [0, 1], [1, 0], [0, -1]], { tint: 'accent' });
  },
  'neck.choker': (s, b) => {
    wrap(s, b, 'neck', { from: 152, to: 154.4, grow: 0.6, hem: 'both', paint: { tint: 'accent', tile: 'belt' } });
    const [x, y, z] = b.neck(0, 151.6, 1.1).p;
    s.tube([[1.1, 0], [0, 0.9], [-1.1, 0]].map(([dy, k]) => ({ p: [x, y + dy!, z], w: [['neck', 1]], size: [k!, k! * 0.6] })), [0, 0, 1], [[-1, 0], [0, 1], [1, 0], [0, -1]], { tint: 'accent', shade: 0.85, tile: 'metal' });
  },
};
export const neckwear = (s: Sculpt, body: Body, id: string, lift: number): void => NECKWEAR[id]?.(s, body, lift);
export const NECK_PARTS: readonly string[] = Object.keys(NECKWEAR);
export type { Surface };
