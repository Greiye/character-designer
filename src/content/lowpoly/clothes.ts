/** Clothes as real shapes: tubes with hems around the body, plus collars, straps, pockets and belts lying on them. */
import type { CharacterData } from '../../core';
import { Body, feet, hands, strip, wrap, type Surface } from './body';
import { lerp, type Corner, type Paint, type Sculpt } from './sculpt';

const main = (shade = 1, tile?: Paint['tile']): Paint => ({ tint: 'outfitPrimary', shade, tile });
const trim = (shade = 1, tile?: Paint['tile']): Paint => ({ tint: 'outfitSecondary', shade, tile });
const pants = (shade = 1, tile?: Paint['tile']): Paint => ({ tint: 'pants', shade, tile });
const SKIN: Paint = { tint: 'skin' };

/** How far each garment stands off the skin, for what is worn over it. */
const THICKNESS: Record<string, number> = {
  'top.tee': 1.3, 'top.jacket': 2.1, 'top.robe': 1.5, 'top.padded': 2, 'top.field': 1.9,
  'bottom.pants': 1.1, 'bottom.fitted': 0.7, 'bottom.shorts': 1.4, 'bottom.cargo': 1.7, 'bottom.robe': 0.8,
};
const SLEEVE: Record<string, number> = { 'top.jacket': 1.7, 'top.robe': 2, 'top.padded': 1.6, 'top.field': 1.6 };
export const layers = (parts: CharacterData['parts']) => ({
  torso: THICKNESS[parts.top ?? ''] ?? 0,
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

const TOPS: Record<string, (s: Sculpt, body: Body) => void> = {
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
  'top.padded': (s, b) => {
    const puff = (at: number, step: number) => (Math.round(at / step) % 2 ? 2.4 : 1.3);
    const rows = [92, 98, 104, 110, 116, 122, 128, 134, 140, 145, 150.5];
    wrap(s, b, 'torso', { from: 92, to: 150.5, grow: (y) => (rows.indexOf(y) % 2 ? 2.5 : 1.4), hem: 'from', rows, paint: main(0.8, 'quilt') });
    wrap(s, b, 'torso', { from: 97, to: 103, grow: 3, hem: 'both', paint: trim(1, 'belt') });
    strip(s, b.torso, [[[-0.03, 97.6], [0.03, 97.6]], [[-0.03, 102.4], [0.03, 102.4]]], 3.1, 0.9, trim(0.7, 'metal'));
    s.both(() => {
      wrap(s, b, 'arm', { from: -6, to: 53, grow: (d) => (d > 48 ? 1 : puff(d, 6)), hem: 'to', rows: [-6, 0, 6, 12, 18, 24, 30, 36, 42, 48, 53], paint: (d) => (d < 18 ? trim(0.94, 'quilt') : main(0.68, 'quilt')) });
    });
    collar(s, b, main(0.7, 'quilt'), { height: 4.4, gap: 0.03, lean: 0.8, grow: 1.6 });
  },
};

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
  'bottom.pants': (s, b, parts) => {
    const boots = parts.shoes === 'shoes.boots';
    trousers(s, b, { cuff: boots ? 21 : 7.5, tile: 'denim', leg: (y) => (y > 80 ? 0.9 : y > 56 ? 1.3 : y > 40 ? 1.2 : boots && y < 26 ? 0.8 : 2) });
  },
  'bottom.fitted': (s, b, parts) => trousers(s, b, { cuff: parts.shoes === 'shoes.boots' ? 21 : 9, tile: 'weave', leg: () => 0.6 }),
  'bottom.shorts': (s, b) => trousers(s, b, { cuff: 54, tile: 'denim', leg: (y) => lerp(2.4, 0.9, Math.min(1, (y - 54) / 32)) }),
  'bottom.cargo': (s, b, parts) => {
    const boots = parts.shoes === 'shoes.boots';
    const cuff = boots ? 20 : 9;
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
  'bottom.robe': (s, b) => {
    // One skirt around both legs: it swings with them, less than they do.
    const rows = [[102, 16.4, 13.4, -11], [94, 19.6, 14.4, -12.6], [84, 21, 15, -13.4], [66, 22.4, 15, -14], [46, 23.6, 15.2, -15], [27, 25.4, 16.2, -16], [13, 27, 17.4, -17]] as const;
    const ring = ([y, w, front, back]: readonly [number, number, number, number], off = 0): Corner[] =>
      Array.from({ length: 17 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2;
        // Every other point sits in: folds, deeper toward the hem.
        const fold = i % 2 ? 1 - 0.1 * ((102 - y) / 90) : 1;
        const [x, z] = [Math.sin(a) * (w + off) * fold, Math.cos(a) * ((Math.cos(a) > 0 ? front : -back) + off) * fold];
        const left = 0.5 + 0.5 * Math.max(-1, Math.min(1, x / 9));
        const upper = Math.min(0.8, Math.max(0, (96 - y) / 26));
        const lower = upper * Math.min(0.55, Math.max(0, (56 - y) / 60));
        return b.corner([x, y, z], undefined, 0, [(i / 16) * 120, y], [
          ['hips', 1 - upper], ['leftUpperLeg', (upper - lower) * left], ['rightUpperLeg', (upper - lower) * (1 - left)], ['leftLowerLeg', lower * left], ['rightLowerLeg', lower * (1 - left)],
        ].filter(([, w]) => (w as number) > 0).sort((p, q) => (q[1] as number) - (p[1] as number)).slice(0, 4) as unknown as Corner['w']);
      });
    s.loft([...rows.map((r) => ring(r)), ring([14.5, 25.4, 16, -15.6])], (i) => (i === rows.length - 2 ? trim(1, 'stitch') : i > rows.length - 2 ? trim(0.5) : main(1, 'plaid')), { closed: false });
    // Leggings, seen when the skirt swings.
    s.both(() => wrap(s, b, 'leg', { from: 7, to: 44, grow: 0.3, paint: pants(0.8, 'weave') }));
  },
};

const SHOES: Record<string, (s: Sculpt, body: Body) => void> = {
  'shoes.basic': (s, b) => {
    feet(s, b, { tint: 'shoes', tile: 'leather' }, { grow: 0.5, laces: true });
    s.both(() => wrap(s, b, 'leg', { from: 7, to: 10.6, grow: 1.1, hem: 'to', paint: { tint: 'shoes', shade: 0.8, tile: 'stitch' } }));
  },
  'shoes.boots': (s, b) => {
    feet(s, b, { tint: 'shoes', tile: 'leather' }, { grow: 0.8, heel: true, toe: { tint: 'armor', shade: 0.9, tile: 'metal' } });
    s.both(() => {
      wrap(s, b, 'leg', { from: 7, to: 27, grow: (y) => (y > 23 ? 2.4 : 1.7), hem: 'to', rows: [7, 12, 18, 23.4, 24, 27], paint: (y) => ({ tint: 'shoes', shade: y > 23.5 ? 0.75 : 1, tile: y > 23.5 ? 'stitch' : 'leather' }) });
      wrap(s, b, 'leg', { from: 12.5, to: 15.6, grow: 2.3, hem: 'both', paint: { tint: 'straps', tile: 'belt' } });
      strip(s, b.leg, [[[0.15, 12.3], [0.27, 12.3]], [[0.15, 15.8], [0.27, 15.8]]], 2.4, 0.6, { tint: 'armor', tile: 'metal' });
      strip(s, b.leg, [[[-0.05, 16.5], [0.05, 16.5]], [[-0.05, 23], [0.05, 23]]], 1.8, 0.3, { tint: 'shoes', shade: 0.85, tile: 'laces' });
    });
  },
};

/** Everything below the neck that is not armor: clothes, and the skin they leave bare. */
export function dress(s: Sculpt, body: Body, parts: CharacterData['parts']): void {
  const top = TOPS[parts.top ?? ''];
  const bottom = BOTTOMS[parts.bottom ?? ''];
  const shoes = SHOES[parts.shoes ?? ''];
  wrap(s, body, 'torso', top ? { from: 143, to: 150.5, grow: 0, paint: SKIN } : { from: 86.5, to: 150.5, grow: 0, paint: SKIN, caps: true });
  const cuff = !top ? -6 : parts.top === 'top.tee' ? 13 : 45;
  s.both(() => wrap(s, body, 'arm', { from: cuff, to: 54, grow: 0, paint: SKIN }));
  if (!bottom || parts.bottom === 'bottom.shorts') s.both(() => wrap(s, body, 'leg', { from: 7, to: 95, grow: 0, paint: SKIN }));
  else s.both(() => wrap(s, body, 'leg', { from: 7, to: 12, grow: 0, paint: SKIN }));
  bottom?.(s, body, parts);
  top?.(s, body);
  if (shoes) shoes(s, body);
  else feet(s, body, SKIN, { grow: 0 });
  const glove: Paint = { tint: 'gloves', tile: 'leather' };
  hands(s, body, parts.gloves ? { paint: glove, tips: parts.gloves === 'gloves.full' } : null);
}

export const CLOTHES: readonly string[] = [...Object.keys(TOPS), ...Object.keys(BOTTOMS), ...Object.keys(SHOES), 'gloves.fingerless', 'gloves.full'];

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
