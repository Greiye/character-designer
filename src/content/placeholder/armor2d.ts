/**
 * Placeholder 2D armor. The canvas ends at the hips, so gear for the arms and
 * legs (and pants, shoes, gloves) only has a picture for its option thumbnail.
 */
import { Z, type LayerDef } from '../../renderers/layered2d/types';
import { BASE, CX, DEEP, FLARE, INK, LIGHT, LINE, SHADE, layer, mirrored, pair, type BodyShape } from './kit2d';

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
  'chest.apron': ({ sw, nw, sides = FLARE }) => {
    const waist = sw + sides[1] - 26;
    const half = Math.min(76, sw - 24);
    return [
      layer(
        mirrored(shape(`M ${CX - nw - 26} 408 L ${CX - nw - 10} 402 L ${CX - half + 24} 506 L ${CX - half + 4} 506 Z`)) +
          shape(`M ${CX - half} 500 Q ${CX} 510 ${CX + half} 500 C ${CX + half + 4} 580 ${CX + waist - 6} 640 ${CX + waist} 700 L ${CX + waist + 10} 768 H ${CX - waist - 10} L ${CX - waist} 700 C ${CX - waist + 6} 640 ${CX - half - 4} 580 ${CX - half} 500 Z`) +
          line(`M ${CX - half + 4} 518 Q ${CX} 528 ${CX + half - 4} 518`) +
          shape(`M ${CX + 22} 560 l 38 -4 l 3 44 l -39 4 Z`, SHADE, 3) + [30, 46].map((x) => line(`M ${CX + x} 552 v 12 M ${CX + x + 2} 596 v 12`, LINE, 3)).join(''),
        Z.CHEST_ARMOR,
        'straps',
      ),
      layer(
        line(`M ${CX - waist - 8} 700 Q ${CX} 714 ${CX + waist + 8} 700`, LINE, 12) + line(`M ${CX - waist - 8} 700 Q ${CX} 714 ${CX + waist + 8} 700`, LIGHT, 7) +
          mirrored(line(`M ${CX} 708 q -34 -18 -36 4 q 4 16 36 -4 l -14 44`, LINE, 9) + line(`M ${CX} 708 q -34 -18 -36 4 q 4 16 36 -4 l -14 44`, LIGHT, 5)),
        Z.ARMOR_TRIM,
        'straps',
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
  'belt.tools': ({ sw, sides = FLARE }) => {
    const w = sw + sides[2] + 2;
    const coil = (r: number) => `<ellipse cx="${CX + w - 28}" cy="742" rx="${r}" ry="${r + 4}" fill="none" stroke="${LINE}" stroke-width="13"/><ellipse cx="${CX + w - 28}" cy="742" rx="${r}" ry="${r + 4}" fill="none" stroke="#cbb78c" stroke-width="7"/>`;
    return [
      layer(shape(`M ${CX - w} 696 Q ${CX} 712 ${CX + w} 696 L ${CX + w + 1} 726 Q ${CX} 742 ${CX - w - 1} 726 Z`), Z.CHEST_ARMOR, 'straps'),
      layer(shape(`M ${CX - 22} 702 h 44 v 32 h -44 Z`) + shape(`M ${CX - 11} 711 h 22 v 14 h -22 Z`, SHADE, 3), Z.ARMOR_TRIM, 'armor'),
      layer(shape(`M ${CX - w + 14} 690 h 26 v 78 h -26 Z`, DEEP) + shape(`M ${CX - w + 9} 672 h 36 l -4 24 h -28 Z`, LIGHT), Z.ARMOR_TRIM, 'armor', 'tools.flashlight'),
      layer(coil(24) + coil(12), Z.ARMOR_TRIM, undefined, 'tools.rope'),
    ];
  },
  'back.salvager': ({ sw, nw }) => {
    const w = sw * 0.72;
    return [
      ...ARMOR_2D['back.pack']!({ sw, nw } as BodyShape),
      layer(
        shape(`M ${CX - w - 10} 386 V 344 Q ${CX - w - 10} 330 ${CX - w + 4} 330 H ${CX + w - 4} Q ${CX + w + 10} 330 ${CX + w + 10} 344 V 386 Z`) + line(`M ${CX - w} 372 H ${CX + w}`),
        Z.BACK_ITEM + 0.1,
        'armor',
        'salvager.roll',
      ),
      layer(
        line(`M ${CX + w + 20} 400 L ${CX + w + 34} 214`, INK, 6) + `<path d="M ${CX + w - 2} 384 h 40 v 90 h -40 Z" fill="#5a5c60" stroke="${INK}" stroke-width="4"/>`,
        Z.BACK_ITEM - 0.1,
        undefined,
        'salvager.radio',
      ),
      layer(`<ellipse cx="${CX - w - 22}" cy="452" rx="34" ry="40" fill="${BASE}" stroke="${LINE}" stroke-width="4"/>` + shape(`M ${CX - w - 32} 396 h 20 v 18 h -20 Z`, LIGHT), Z.BACK_ITEM - 0.1, 'armor', 'salvager.canteen'),
    ];
  },
};

/** Square crop of the canvas the pictures below are drawn in. */
export const ICON_AREA = { x: 0, y: 128, w: 512, h: 512 };

const icon = (...parts: [body: string, tint: string][]): LayerDef[] => parts.map(([body, tint], i) => layer(body, i, tint));

const PANTS = shape('M 156 172 H 356 L 380 600 H 284 L 256 300 L 228 600 H 132 Z') + line('M 256 178 V 300') + line('M 160 206 Q 190 226 202 178') + line('M 352 206 Q 322 226 310 178');
const SHOE = 'M 110 330 H 226 Q 230 390 300 408 Q 392 424 404 476 V 500 H 110 Z';
/** Bare, from the side. */
const FOOT = 'M 136 250 H 210 L 216 350 Q 230 392 300 412 Q 380 430 404 462 Q 412 484 392 486 H 140 Q 122 470 128 430 Q 142 380 136 250 Z';
const SOLE = 'M 112 480 H 414 Q 424 492 412 510 H 122 Q 106 500 112 480 Z';
const BOOT = 'M 124 170 H 262 L 256 356 Q 270 398 330 408 Q 410 424 416 486 V 520 H 124 Z';
const PALM = 'M 178 560 L 170 400 L 118 330 Q 112 296 146 304 L 196 340 V 296 H 340 V 400 L 326 560 Z';
const FINGERS = 'M 196 330 V 236 Q 212 212 228 236 V 200 Q 246 176 264 200 V 196 Q 282 172 300 200 V 236 Q 322 214 340 240 V 330 Z';

/** Pictures of the parts that are out of frame on the bust. */
export const ICONS_2D: Record<string, LayerDef[]> = {
  'bottom.pants': icon([PANTS, 'pants']),
  'bottom.patched': icon([
    shape('M 156 172 H 356 L 388 500 H 276 L 256 300 L 236 500 H 124 Z') + line('M 256 178 V 300') + line('M 160 206 Q 190 226 202 178') + line('M 352 206 Q 322 226 310 178') +
      mirrored(shape('M 118 492 H 242 L 240 540 H 116 Z', LIGHT)) + shape('M 296 366 L 356 360 L 362 428 L 300 434 Z', LIGHT, 3) + [310, 332].map((x) => line(`M ${x} 356 v 16 M ${x + 4} 422 v 16`, LINE, 3)).join('') + shape('M 164 270 L 206 274 L 204 320 L 160 316 Z', SHADE, 3),
    'pants',
  ]),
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
  'bottom.skirt': icon([shape('M 172 172 H 340 Q 372 330 398 500 Q 256 530 114 500 Q 140 330 172 172 Z') + line('M 168 208 Q 256 218 344 208') + mirrored(line('M 214 240 Q 196 380 180 500'))+ line('M 256 240 V 512'), 'pants']),
  'bottom.dress': icon([shape('M 160 172 H 352 L 372 600 H 286 L 256 300 L 226 600 H 140 Z') + line('M 256 178 V 300') + line('M 162 206 H 350') + mirrored(line('M 200 240 L 184 590', LIGHT, 6)), 'pants']),
  'bottom.fullSkirt': icon([shape('M 190 172 H 322 Q 350 300 424 520 Q 380 556 340 536 Q 298 566 256 542 Q 214 566 172 536 Q 132 556 88 520 Q 162 300 190 172 Z') + mirrored(line('M 214 200 Q 200 380 172 530')) + line('M 256 220 V 536'), 'pants']),
  'bottom.midi': icon([shape('M 182 160 H 330 Q 372 330 392 560 L 120 560 Q 140 330 182 160 Z') + shape('M 182 160 H 330 L 336 192 H 176 Z', LIGHT) + mirrored(line('M 238 196 L 226 558') + line('M 214 196 Q 192 360 184 558') + line('M 192 196 Q 160 360 148 558')), 'pants']),
  'bottom.pencil': icon([shape('M 186 172 H 326 Q 366 260 362 340 L 344 560 H 168 L 150 340 Q 146 260 186 172 Z') + mirrored(line('M 212 180 Q 206 214 210 240')) + line('M 170 536 H 342'), 'pants']),
  'bottom.gown': icon([shape('M 200 140 H 312 Q 344 220 336 320 L 330 430 Q 346 520 426 592 Q 256 636 86 592 Q 166 520 182 430 L 176 320 Q 168 220 200 140 Z') + mirrored(line('M 216 420 Q 206 520 160 600')) + line('M 256 430 V 610'), 'pants']),
  'bottom.trunks': icon(
    [shape('M 156 192 H 356 L 386 480 H 272 L 256 340 L 240 480 H 126 Z') + shape('M 154 186 H 358 V 226 H 154 Z', LIGHT) + line('M 256 230 V 340'), 'pants'],
    [mirrored(shape('M 152 230 L 174 230 L 148 480 H 126 Z')) + mirrored(line('M 252 212 Q 232 250 240 292', LINE, 8) + line('M 252 212 Q 232 250 240 292', BASE, 4)), 'outfitSecondary'],
  ),
  'bottom.denim': icon([
    shape('M 158 212 H 354 L 390 420 H 270 L 256 350 L 242 420 H 122 Z') + shape('M 118 412 H 244 V 446 H 116 Z', LIGHT) + shape('M 268 412 H 394 L 396 446 H 268 Z', LIGHT) + line('M 156 244 H 356') + line('M 256 246 V 350') + mirrored(line('M 158 262 Q 196 284 210 246')) + '<circle cx="256" cy="229" r="8" fill="#c9b27a" stroke="#4d4d4d" stroke-width="3"/>',
    'pants',
  ]),
  'bottom.briefs': icon([shape('M 122 270 Q 256 290 390 270 L 382 336 Q 310 350 280 428 Q 256 438 232 428 Q 202 350 130 336 Z') + line('M 128 294 Q 256 314 384 294'), 'pants']),
  'bottom.sarong': icon(
    [shape('M 160 180 Q 256 196 352 180 Q 392 400 408 580 Q 372 590 330 588 Q 344 380 318 226 Q 290 420 236 612 Q 150 612 92 588 Q 120 380 160 180 Z') + line('M 306 220 Q 220 380 150 590') + line('M 300 214 Q 190 300 128 470') + shape('M 306 196 Q 330 176 342 204 Q 350 230 326 234 Q 304 230 306 196 Z') + shape('M 316 230 L 296 316 L 322 322 L 334 232 Z', LIGHT), 'pants'],
    [shape('M 92 588 Q 150 612 236 612 L 246 584 Q 160 584 96 558 Z') + shape('M 330 588 Q 372 590 408 580 L 405 552 Q 372 562 332 560 Z'), 'outfitSecondary'],
  ),
  'shoes.sandals': icon([shape(FOOT, LIGHT), 'skin'], [shape(SOLE) + shape('M 134 350 H 214 V 378 H 132 Z') + shape('M 226 392 L 262 398 L 246 480 H 208 Z') + shape('M 318 420 L 354 432 L 348 482 H 310 Z') + line('M 146 378 V 480', LINE, 6), 'shoes']),
  'shoes.flipflops': icon([shape(FOOT, LIGHT), 'skin'], [shape(SOLE) + shape('M 368 436 Q 300 404 214 484 L 246 484 Q 300 430 362 452 Z'), 'shoes']),
  'shoes.barefoot': icon([shape(FOOT) + line('M 372 452 Q 392 452 402 462', SHADE), 'skin']),
  'shoes.basic': icon([shape(SHOE) + shape('M 106 480 H 408 V 506 H 106 Z', SHADE) + line('M 236 392 L 262 366') + line('M 264 406 L 288 380'), 'shoes']),
  'shoes.leather': icon([shape(BOOT) + shape('M 118 500 H 422 V 526 H 118 Z', DEEP) + shape('M 118 160 H 268 V 192 H 118 Z', SHADE) + line('M 140 384 Q 200 400 250 372') + line('M 170 424 Q 236 432 276 404'), 'shoes']),
  'shoes.laced': icon(
    [shape('M 118 92 H 270 L 256 356 Q 270 398 330 408 Q 410 424 416 486 V 520 H 124 Z') + shape('M 118 500 H 422 V 526 H 118 Z', DEEP) + [150, 185, 220, 255, 290, 325].map((y) => line(`M 204 ${y} L 252 ${y + 26} M 252 ${y} L 204 ${y + 26}`, DEEP, 5)).join(''), 'shoes'],
    [shape('M 114 84 H 274 V 116 H 114 Z'), 'outfitSecondary'],
    [shape('M 122 372 H 262 V 396 H 122 Z'), 'straps'],
  ),
  'shoes.penny': icon([shape('M 108 404 Q 150 428 214 410 Q 262 414 316 438 Q 404 446 410 490 L 408 506 H 106 Z') + shape('M 106 486 H 410 V 510 H 106 Z', DEEP) + shape('M 246 408 L 292 420 L 276 486 H 226 Z', LIGHT), 'shoes']),
  'shoes.boots': icon(
    [shape(BOOT) + shape('M 118 500 H 422 V 534 H 118 Z', DEEP) + [210, 250, 290, 330].map((y) => line(`M 196 ${y} H 256`, DEEP, 5)).join(''), 'shoes'],
    [shape('M 334 410 Q 410 426 416 486 V 500 H 330 Q 316 450 334 410 Z'), 'armor'],
  ),
  'gloves.fingerless': icon([shape(FINGERS, LIGHT), 'skin'], [shape(PALM) + shape('M 172 500 H 334 L 330 536 H 174 Z', SHADE), 'gloves']),
  'gloves.long': icon(
    [shape('M 196 300 V 206 Q 212 182 228 206 V 170 Q 246 146 264 170 V 166 Q 282 142 300 170 V 206 Q 322 184 340 210 V 300 Z', LIGHT), 'skin'],
    [shape('M 170 640 L 182 440 L 172 370 L 118 300 Q 112 266 146 274 L 196 310 V 266 H 340 V 370 L 328 440 L 340 640 Z') + shape('M 166 616 H 344 V 646 H 166 Z', SHADE), 'gloves'],
    [shape('M 176 472 H 334 V 496 H 176 Z') + shape('M 172 556 H 338 V 580 H 172 Z'), 'straps'],
  ),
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
  'back.salvager': icon(
    [line('M 392 300 L 410 142', LINE, 8) + shape('M 366 292 h 44 v 120 h -44 Z', LIGHT), 'straps'],
    [
      shape('M 176 220 H 336 Q 366 220 366 252 V 570 Q 366 592 342 592 H 170 Q 146 592 146 570 V 252 Q 146 220 176 220 Z') + shape('M 146 286 H 366 V 324 H 146 Z', LIGHT) + shape('M 180 400 H 332 V 556 H 180 Z', LIGHT) + shape('M 180 400 H 332 V 438 H 180 Z'),
      'straps',
    ],
    [shape('M 118 182 Q 118 164 136 164 H 376 Q 394 164 394 182 V 226 Q 394 244 376 244 H 136 Q 118 244 118 226 Z') + line('M 130 222 H 382') + `<ellipse cx="128" cy="448" rx="40" ry="50" fill="${BASE}" stroke="${LINE}" stroke-width="4"/>`, 'armor'],
    [[184, 312].map((x) => shape(`M ${x} 160 h 20 v 88 h -20 Z`)).join(''), 'straps'],
    [line('M 344 440 V 462', LINE, 5) + shape('M 334 462 h 20 v 44 h -20 Z') + `<circle cx="410" cy="142" r="10" fill="${BASE}" stroke="${LINE}" stroke-width="3"/>`, 'accent'],
  ),
};
