/**
 * Placeholder 2D armor. The canvas ends at the hips, so gear for the arms and
 * legs (and pants, shoes, gloves) only has a picture for its option thumbnail.
 */
import { Z, type LayerDef } from '../../renderers/layered2d/types';
import { BASE, CX, DEEP, FLARE, LIGHT, LINE, SHADE, layer, mirrored, pair, type BodyShape } from './kit2d';

const shape = (d: string, fill = BASE, width = 4) =>
  `<path d="${d}" fill="${fill}" stroke="${LINE}" stroke-width="${width}" stroke-linejoin="round"/>`;
const line = (d: string, color = SHADE, width = 4) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Armor that shows on the character, drawn for each body type. */
export const ARMOR_2D: Record<string, (body: BodyShape) => LayerDef[]> = {
  'chest.soldier': ({ sw, nw, sides = FLARE }) => {
    const top = nw + 32;
    const chest = sw + sides[0] - 34;
    const waist = sw + sides[1] - 30;
    const plate = (y: number, w: number) =>
      shape(`M ${CX - w} ${y} Q ${CX} ${y + 12} ${CX + w} ${y} L ${CX + w - 3} ${y + 24} Q ${CX} ${y + 37} ${CX - w + 3} ${y + 24} Z`);
    return [
      layer(
        mirrored(shape(`M ${CX - top - 6} 412 L ${CX - top + 20} 408 L ${CX - top + 26} 480 L ${CX - top - 8} 480 Z`)) +
          shape(`M ${CX - top + 3} 463 Q ${CX} 481 ${CX + top - 3} 463 L ${CX + chest - 3} 512 L ${CX + chest - 6} 580 H ${CX - chest + 6} L ${CX - chest + 3} 512 Z`) +
          shape(`M ${CX - chest - 14} 560 L ${CX + chest + 14} 560 L ${CX + waist + 12} 690 Q ${CX} 706 ${CX - waist - 12} 690 Z`) +
          [590, 620, 650].map((y) => line(`M ${CX - waist - 10} ${y} H ${CX + waist + 10}`)).join(''),
        Z.CHEST_ARMOR,
        'straps',
      ),
      layer([596, 626, 656].map((y) => plate(y, waist - 26)).join(''), Z.ARMOR_TRIM, 'armor', 'chest.belly'),
      layer(
        shape(`M ${CX - top} 460 Q ${CX} 478 ${CX + top} 460 L ${CX + chest} 510 L ${CX + chest - 4} 578 Q ${CX} 616 ${CX - chest + 4} 578 L ${CX - chest} 510 Z`) +
          mirrored(shape(`M ${CX - top + 4} 464 L ${CX - 30} 600 Q ${CX - chest + 40} 594 ${CX - chest + 5} 577 L ${CX - chest + 1} 511 Z`, LIGHT, 3)),
        Z.ARMOR_TRIM,
        'armor',
        'chest.front',
      ),
    ];
  },
  'shoulders.soldier': ({ sw }) => {
    const x = CX - sw;
    return pair(
      shape(`M ${x - 24} 520 L ${x + 20} 510 L ${x + 24} 556 L ${x - 14} 568 Z`, SHADE) +
        shape(`M ${x - 30} 482 L ${x + 24} 474 L ${x + 26} 520 L ${x - 22} 532 Z`, LIGHT) +
        shape(`M ${x - 28} 494 C ${x - 36} 440 ${x} 408 ${x + 46} 416 L ${x + 34} 452 L ${x + 28} 490 Z`) +
        line(`M ${x - 10} 470 Q ${x} 440 ${x + 28} 434`),
      Z.SHOULDER_ARMOR,
      'armor',
      'shoulders',
    );
  },
  'belt.soldier': ({ sw, sides = FLARE }) => {
    const w = sw + sides[2] + 2;
    const pouch = (x: number, size: number) =>
      shape(`M ${x} 700 h ${size} v 52 q 0 8 -8 8 h ${16 - size} q -8 0 -8 -8 Z`) + shape(`M ${x - 3} 698 h ${size + 6} v 20 h ${-size - 6} Z`, LIGHT, 3);
    return [
      layer(shape(`M ${CX - w} 696 Q ${CX} 712 ${CX + w} 696 L ${CX + w + 1} 728 Q ${CX} 744 ${CX - w - 1} 728 Z`, SHADE), Z.CHEST_ARMOR, 'straps'),
      ...pair(pouch(CX - w + 6, 44) + pouch(CX - w + 62, 36), Z.CHEST_ARMOR, 'straps', 'belt.pouches'),
      layer(shape(`M ${CX - 24} 702 h 48 v 34 h -48 Z`) + shape(`M ${CX - 12} 711 h 24 v 16 h -24 Z`, SHADE, 3), Z.ARMOR_TRIM, 'armor'),
    ];
  },
  'back.pack': ({ sw, nw }) => {
    const w = sw * 0.72;
    const x = CX - nw - 30;
    return [
      layer(shape(`M ${CX - w} 470 V 384 Q ${CX - w} 366 ${CX - w + 18} 366 H ${CX + w - 18} Q ${CX + w} 366 ${CX + w} 384 V 470 Z`, SHADE), Z.BACK_ITEM, 'straps'),
      layer(mirrored(shape(`M ${x} 408 L ${x - 24} 412 Q ${x - 34} 500 ${x - 40} 590 L ${x - 18} 592 Q ${x - 8} 500 ${x} 408 Z`) + line(`M ${x - 36} 540 h 22`, DEEP)), Z.SHOULDER_ARMOR, 'straps'),
    ];
  },
};

/** Square crop of the canvas the pictures below are drawn in. */
export const ICON_AREA = { x: 0, y: 128, w: 512, h: 512 };

const icon = (...parts: [body: string, tint: string][]): LayerDef[] => parts.map(([body, tint], i) => layer(body, i, tint));

const PANTS = shape('M 156 172 H 356 L 380 600 H 284 L 256 300 L 228 600 H 132 Z') + line('M 256 178 V 300') + line('M 160 206 Q 190 226 202 178') + line('M 352 206 Q 322 226 310 178');
const SHOE = 'M 110 330 H 226 Q 230 390 300 408 Q 392 424 404 476 V 500 H 110 Z';
const BOOT = 'M 124 170 H 262 L 256 356 Q 270 398 330 408 Q 410 424 416 486 V 520 H 124 Z';
const PALM = 'M 178 560 L 170 400 L 118 330 Q 112 296 146 304 L 196 340 V 296 H 340 V 400 L 326 560 Z';
const FINGERS = 'M 196 330 V 236 Q 212 212 228 236 V 200 Q 246 176 264 200 V 196 Q 282 172 300 200 V 236 Q 322 214 340 240 V 330 Z';

/** Pictures of the parts that are out of frame on the bust. */
export const ICONS_2D: Record<string, LayerDef[]> = {
  'bottom.pants': icon([PANTS, 'pants']),
  'bottom.fitted': icon([shape('M 162 172 H 350 L 356 380 L 332 600 H 278 L 256 300 L 234 600 H 180 L 156 380 Z') + line('M 256 178 V 300') + line('M 166 208 H 346'), 'pants']),
  'bottom.shorts': icon([shape('M 156 192 H 356 L 392 500 H 272 L 256 330 L 240 500 H 120 Z') + line('M 256 198 V 330') + mirrored(line('M 160 226 Q 190 246 202 198') + line('M 124 478 H 238')), 'pants']),
  'bottom.cargo': icon(
    [PANTS + mirrored(shape('M 128 372 h 62 v 84 h -66 Z', LIGHT) + shape('M 126 364 h 66 v 26 h -67 Z')), 'pants'],
    [mirrored(shape('M 146 320 L 244 314 L 242 336 L 145 342 Z')), 'straps'],
  ),
  'bottom.robe': icon(
    [shape('M 176 172 H 336 Q 380 400 414 590 Q 256 624 98 590 Q 132 400 176 172 Z') + mirrored(line('M 206 200 Q 180 400 162 580') + line('M 236 200 Q 226 400 220 590')), 'outfitPrimary'],
    [shape('M 170 160 H 342 V 200 H 170 Z'), 'outfitSecondary'],
  ),
  'shoes.basic': icon([shape(SHOE) + shape('M 106 480 H 408 V 506 H 106 Z', SHADE) + line('M 236 392 L 262 366') + line('M 264 406 L 288 380'), 'shoes']),
  'shoes.boots': icon(
    [shape(BOOT) + shape('M 118 500 H 422 V 534 H 118 Z', DEEP) + [210, 250, 290, 330].map((y) => line(`M 196 ${y} H 256`, DEEP, 5)).join(''), 'shoes'],
    [shape('M 334 410 Q 410 426 416 486 V 500 H 330 Q 316 450 334 410 Z'), 'armor'],
  ),
  'gloves.fingerless': icon([shape(FINGERS, LIGHT), 'skin'], [shape(PALM) + shape('M 172 500 H 334 L 330 536 H 174 Z', SHADE), 'gloves']),
  'gloves.full': icon([shape(FINGERS) + shape(PALM) + shape('M 172 500 H 334 L 330 536 H 174 Z', SHADE), 'gloves']),
  'arms.soldier': icon(
    [shape('M 168 350 H 344 V 380 H 168 Z') + shape('M 180 520 H 332 V 548 H 180 Z'), 'straps'],
    [shape('M 206 164 H 306 L 338 214 L 306 276 H 206 L 174 214 Z') + shape('M 226 190 H 286 L 304 216 L 286 248 H 226 L 208 216 Z', LIGHT, 3) + shape('M 190 312 H 322 L 344 360 L 316 584 H 196 L 168 360 Z') + shape('M 222 350 H 290 L 282 540 H 230 Z', LIGHT, 3), 'armor'],
  ),
  'legs.soldier': icon(
    [shape('M 128 292 H 384 V 326 H 128 Z') + shape('M 128 444 H 384 V 478 H 128 Z'), 'straps'],
    [shape('M 196 212 H 316 L 366 300 L 356 440 L 306 548 H 206 L 156 440 L 146 300 Z') + shape('M 214 276 H 298 L 324 340 L 298 430 H 214 L 188 340 Z', LIGHT, 3), 'armor'],
  ),
  'back.pack': icon([
    shape('M 96 372 h 60 v 160 h -60 Z', LIGHT) +
      shape('M 356 372 h 60 v 160 h -60 Z', LIGHT) +
      line('M 214 176 Q 256 128 298 176', LINE, 14) +
      shape('M 176 172 H 336 Q 372 172 372 212 V 560 Q 372 584 348 584 H 164 Q 140 584 140 560 V 212 Q 140 172 176 172 Z') +
      shape('M 140 250 H 372 V 290 H 140 Z', LIGHT) +
      shape('M 176 360 H 336 V 540 H 176 Z', LIGHT) +
      shape('M 176 360 H 336 V 400 H 176 Z') +
      line('M 256 296 V 356', DEEP, 10),
    'straps',
  ]),
};
