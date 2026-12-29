/**
 * Placeholder 2D art, generated as SVG so the repo ships no binary assets.
 *
 * It follows the same rules as real art (see README "Art spec"):
 * - every layer is the full 512x768 canvas, aligned to the same head and shoulders
 * - tintable layers are grayscale: white = full tint, grays = shading, dark = lines
 * - full-color layers (eye whites, mouths, glasses) are left untinted
 */
import type { CharacterData } from '../../core';
import type { LayerMove } from '../../renderers/layered2d/types';
import { Z, type LayerDef, type Layered2DPack, type Part2DAsset } from '../../renderers/layered2d/types';
import { ARMOR_2D, ICONS_2D, ICON_AREA } from './armor2d';
import { HERITAGE, withRaceShape } from './races';
import { BASE, BODY_SHAPES, CANVAS, CX, DEEP, FLARE, INK, LIGHT, LINE, SHADE, layer, mirrored, torsoPath, type BodyShape } from './kit2d';

export { BODY_SHAPES, CANVAS } from './kit2d';

// ---------------------------------------------------------------- body

const HEAD =
  'M 164 250 C 164 160 210 132 256 132 C 302 132 348 160 348 250 ' +
  'C 348 300 330 335 300 355 C 285 366 270 372 256 374 C 242 372 227 366 212 355 ' +
  'C 182 335 164 300 164 250 Z';

function bodyLayer(shape: BodyShape): LayerDef {
  const { nw } = shape;
  const neck = `M ${CX - nw} 340 L ${CX - nw} 410 L ${CX + nw} 410 L ${CX + nw} 340 Z`;
  const body =
    `<path d="${torsoPath(shape, 0, 398, 398)}" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
    `<path d="${neck}" fill="${BASE}" stroke="${LINE}" stroke-width="4"/>` +
    `<path d="M ${CX - nw} 398 L ${CX + nw} 398" stroke="${BASE}" stroke-width="6"/>` +
    `<path d="M ${CX - nw} 352 Q ${CX} 398 ${CX + nw} 352 L ${CX + nw} 370 Q ${CX} 410 ${CX - nw} 370 Z" fill="${SHADE}"/>` +
    mirrored(
      `<ellipse cx="164" cy="268" rx="15" ry="25" fill="${BASE}" stroke="${LINE}" stroke-width="4"/>` +
        `<path d="M 160 256 Q 154 268 162 282" fill="none" stroke="${SHADE}" stroke-width="4"/>` +
        `<path d="M ${CX - shape.sw + 40} 470 Q ${CX - 60} 462 ${CX - 22} 446" fill="none" stroke="${SHADE}" stroke-width="4" stroke-linecap="round"/>`,
    ) +
    `<path d="${HEAD}" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
    `<path d="M 258 288 L 251 306 L 261 308" fill="none" stroke="${DEEP}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` +
    mirrored(`<ellipse cx="200" cy="312" rx="16" ry="7" fill="${LIGHT}"/>`);
  return layer(body, Z.BODY, 'skin');
}

// ---------------------------------------------------------------- eyes

interface EyeShape {
  w: number;
  h: number;
  /** How far the outer corner lifts. */
  tilt: number;
  /** Iris drop (sleepy eyes look down a bit). */
  drop?: number;
  lash?: boolean;
}

const EYE_CX = 212;
const EYE_CY = 268;

function eyeOutline({ w, h, tilt }: EyeShape): { shape: string; lid: string } {
  const ox = EYE_CX - w / 2;
  const oy = EYE_CY - tilt;
  const ix = EYE_CX + w / 2;
  const iy = EYE_CY + 2;
  const top = `${EYE_CX} ${EYE_CY - h * 1.6}`;
  const bottom = `${EYE_CX} ${EYE_CY + h * 0.9}`;
  return {
    shape: `M ${ox} ${oy} Q ${top} ${ix} ${iy} Q ${bottom} ${ox} ${oy} Z`,
    lid: `M ${ox - 4} ${oy + 2} Q ${top} ${ix + 2} ${iy}`,
  };
}

function eyeParts(id: string, eye: EyeShape): Part2DAsset {
  const { shape, lid } = eyeOutline(eye);
  const r = Math.max(13, eye.h * 0.95);
  const icx = EYE_CX + 3;
  const icy = EYE_CY - eye.h * 0.2 + (eye.drop ?? 0);
  const clip = `<clipPath id="${id}-clip"><path d="${shape}"/></clipPath>`;

  const whites = mirrored(`<path d="${shape}" fill="#fbfbfb"/>`);
  const iris =
    `<defs>${clip}</defs>` +
    mirrored(
      `<g clip-path="url(#${id}-clip)">` +
      `<circle cx="${icx}" cy="${icy}" r="${r}" fill="${LIGHT}" stroke="${DEEP}" stroke-width="3"/>` +
      `<path d="M ${icx - r} ${icy} A ${r} ${r} 0 0 1 ${icx + r} ${icy} Z" fill="${SHADE}"/>` +
      `<circle cx="${icx}" cy="${icy + 1}" r="${r * 0.42}" fill="#3a3a3a"/></g>`,
  );
  const lines =
    `<defs>${clip}</defs>` +
    mirrored(
      `<g clip-path="url(#${id}-clip)"><circle cx="${icx - r * 0.35}" cy="${icy - r * 0.35}" r="${Math.max(3, r * 0.28)}" fill="#ffffff"/>` +
      `<circle cx="${icx + r * 0.35}" cy="${icy + r * 0.35}" r="${Math.max(1.5, r * 0.12)}" fill="#ffffff"/></g>` +
      `<path d="${lid}" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>` +
      (eye.lash
        ? `<path d="M ${EYE_CX - eye.w / 2 - 2} ${EYE_CY - eye.tilt} l -12 -8" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`
        : '') +
      `<path d="M ${EYE_CX - eye.w / 2 + 10} ${EYE_CY + eye.h * 0.55} Q ${EYE_CX} ${EYE_CY + eye.h * 0.95} ${EYE_CX + eye.w / 2 - 6} ${EYE_CY + eye.h * 0.4}" fill="none" stroke="#7a5a5a" stroke-width="2" stroke-linecap="round"/>`,
  );
  return {
    layers: [layer(whites, Z.EYE_WHITES), layer(iris, Z.EYE_IRIS, 'eyes'), layer(lines, Z.EYE_LINES)],
  };
}

const EYES: Record<string, EyeShape> = {
  'eyes.round': { w: 58, h: 22, tilt: 2 },
  'eyes.sharp': { w: 64, h: 17, tilt: 10, lash: true },
  'eyes.sleepy': { w: 60, h: 12, tilt: 0, drop: 6 },
  'eyes.wide': { w: 62, h: 27, tilt: 4, lash: true },
  'eyes.narrow': { w: 60, h: 9, tilt: 6 },
};

// ---------------------------------------------------------------- brows

const BROWS: Record<string, { d: string; width: number }> = {
  'brows.soft': { d: 'M 182 232 Q 212 216 244 228', width: 8 },
  'brows.straight': { d: 'M 182 228 L 244 226', width: 8 },
  'brows.stern': { d: 'M 180 220 Q 214 220 246 238', width: 10 },
  'brows.worried': { d: 'M 182 234 Q 214 228 244 214', width: 7 },
};

const browPart = ({ d, width }: { d: string; width: number }): Part2DAsset => ({
  layers: [
    layer(
      mirrored(`<path d="${d}" fill="none" stroke="#6e6e6e" stroke-width="${width}" stroke-linecap="round"/>`),
      Z.BROWS,
      'hair',
    ),
  ],
});

// ---------------------------------------------------------------- mouths

const MOUTHS: Record<string, string> = {
  'mouth.smile': `<path d="M 234 330 Q 256 346 278 330" fill="none" stroke="#5a2e33" stroke-width="4" stroke-linecap="round"/>`,
  'mouth.neutral': `<path d="M 240 336 Q 256 338 272 336" fill="none" stroke="#5a2e33" stroke-width="4" stroke-linecap="round"/>`,
  'mouth.open':
    `<path d="M 236 328 Q 256 332 276 328 Q 270 354 256 355 Q 242 354 236 328 Z" fill="#6b2a33" stroke="#3d1a20" stroke-width="3" stroke-linejoin="round"/>` +
    `<ellipse cx="256" cy="347" rx="10" ry="5" fill="#d9737f"/>`,
  'mouth.smirk': `<path d="M 238 337 Q 260 339 277 325" fill="none" stroke="#5a2e33" stroke-width="4" stroke-linecap="round"/>`,
};

// ---------------------------------------------------------------- beards

/** Jaw-hugging shape with a mustache, open around the mouth. `drop` lengthens the chin. */
const beard = (drop: number) =>
  `M 167 270 C 170 312 184 340 212 357 C 227 ${368 + drop} 242 ${374 + drop} 256 ${376 + drop} ` +
  `C 270 ${374 + drop} 285 ${368 + drop} 300 357 C 328 340 342 312 345 270 L 334 276 C 330 306 312 318 292 316 ` +
  `Q 270 306 256 311 Q 242 306 220 316 C 200 318 182 306 178 276 Z ` +
  `M 228 332 C 236 322 276 322 284 332 C 280 356 232 356 228 332 Z`;
const beardLayer = (drop: number, alpha = 1): Part2DAsset => ({
  layers: [
    layer(
      `<path d="${beard(drop)}" fill="${BASE}" fill-rule="evenodd" opacity="${alpha}"${alpha === 1 ? ` stroke="${LINE}" stroke-width="3" stroke-linejoin="round"` : ''}/>`,
      Z.BEARD,
      'hair',
    ),
  ],
});
const BEARDS: Record<string, Part2DAsset> = {
  'beard.stubble': beardLayer(-3, 0.34),
  'beard.short': beardLayer(2),
  'beard.full': beardLayer(26),
};

/** Face sliders in 2D: each eye and brow moves from its own center, the mouth from its middle. */
function adjust(slot: string, character: CharacterData): LayerMove[] | null {
  const s = withRaceShape(character).shape ?? {};
  const { width: w, height: h } = CANVAS;
  const pair = (cy: number, dy: number, scale: number): LayerMove[] =>
    ([-1, 1] as const).map((side) => ({
      area: { x: side < 0 ? 0 : w / 2, y: 0, w: w / 2, h },
      origin: [w / 2 + side * 43, cy],
      offset: [side * 7 * (s.eyeSpacing ?? 0), dy],
      scale: [scale, scale],
    }));
  if (slot === 'eyes' && (s.eyeSize || s.eyeSpacing)) return pair(268, 0, 1 + 0.2 * (s.eyeSize ?? 0));
  if (slot === 'brows' && (s.browHeight || s.eyeSpacing)) return pair(228, -9 * (s.browHeight ?? 0), 1);
  if (slot === 'mouth' && (s.mouthWidth || s.mouthHeight)) {
    return [{ area: { x: 0, y: 0, w, h }, origin: [w / 2, 336], offset: [0, -7 * (s.mouthHeight ?? 0)], scale: [1 + 0.3 * (s.mouthWidth ?? 0), 1] }];
  }
  return null;
}

// ---------------------------------------------------------------- hair

const hairFill = (d: string) =>
  `<path d="${d}" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>`;
const strands = (...ds: string[]) =>
  ds.map((d) => `<path d="${d}" fill="none" stroke="${SHADE}" stroke-width="4" stroke-linecap="round"/>`).join('');

/** Star polygon used for the spiky style. */
function spikes(cx: number, cy: number, outer: number, inner: number, from: number, to: number, count: number): string {
  const points: string[] = [];
  for (let i = 0; i <= count * 2; i++) {
    const angle = ((from + ((to - from) * i) / (count * 2)) * Math.PI) / 180;
    const radius = i % 2 === 0 ? inner : outer;
    points.push(`${(cx + Math.cos(angle) * radius).toFixed(1)} ${(cy + Math.sin(angle) * radius).toFixed(1)}`);
  }
  return `M ${points.join(' L ')} Z`;
}

const CAP_TOP = 'M 150 250 C 138 150 200 110 256 110 C 312 110 374 150 362 250';

/** A round cloud of curls. */
const puff = (cx: number, cy: number, rx: number, ry: number, bumps: number) => {
  const at = (i: number, k = 1) => {
    const a = (i / bumps) * Math.PI * 2;
    return `${(cx + Math.cos(a) * rx * k).toFixed(1)} ${(cy + Math.sin(a) * ry * k).toFixed(1)}`;
  };
  return `M ${at(0)} ${Array.from({ length: bumps }, (_, i) => `Q ${at(i + 0.5, 1.13)} ${at(i + 1)}`).join(' ')} Z`;
};
const curls = (...at: [number, number][]) => strands(...at.map(([x, y]) => `M ${x - 9} ${y} q 9 -13 18 0`));

const HAIR: Record<string, Part2DAsset> = {
  'hair.buzz': {
    layers: [
      layer(`<path d="M 166 236 C 160 150 210 126 256 126 C 302 126 352 150 346 236 L 336 208 Q 322 178 256 176 Q 190 178 176 208 Z" fill="${LIGHT}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>`, Z.HAIR_FRONT, 'hair'),
    ],
  },
  'hair.afro': {
    layers: [
      layer(`<path d="${puff(256, 196, 158, 142, 20)}" fill="${SHADE}" stroke="${LINE}" stroke-width="4"/>`, Z.HAIR_BACK, 'hair'),
      layer(
        `<path d="M 158 252 C 120 240 104 180 124 128 C 146 70 200 44 256 44 C 312 44 366 70 388 128 C 408 180 392 240 354 252 Q 350 206 322 196 Q 256 180 190 196 Q 162 206 158 252 Z" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
          curls([180, 110], [230, 84], [286, 86], [336, 114], [148, 166], [206, 146], [258, 130], [310, 148], [364, 168]),
        Z.HAIR_FRONT,
        'hair',
      ),
    ],
  },
  'hair.crop': {
    layers: [
      layer(`<ellipse cx="256" cy="230" rx="110" ry="114" fill="${SHADE}" stroke="${LINE}" stroke-width="4"/>`, Z.HAIR_BACK, 'hair'),
      layer(
        hairFill(
          `${CAP_TOP} L 350 252 C 346 224 336 206 324 196 L 312 222 L 292 194 L 274 226 L 252 196 L 230 228 L 210 196 L 196 222 L 186 202 C 174 214 166 232 162 252 Z`,
        ) + strands('M 200 140 Q 230 128 262 132', 'M 290 136 Q 320 146 338 170', 'M 176 176 Q 186 156 206 148'),
        Z.HAIR_FRONT,
        'hair',
      ),
    ],
  },
  'hair.spiky': {
    layers: [
      layer(hairFill(spikes(256, 230, 168, 112, 150, 390, 9)), Z.HAIR_BACK, 'hair'),
      layer(
        hairFill(
          `M 150 252 C 140 170 176 120 220 108 L 214 66 L 252 104 L 270 52 L 288 108 L 330 72 L 320 124 C 356 146 372 196 362 252 ` +
            `L 348 254 L 340 214 L 322 238 L 312 196 L 290 236 L 276 194 L 256 240 L 238 196 L 222 238 L 208 198 L 194 234 L 182 206 L 166 254 Z`,
        ) + strands('M 230 120 L 250 150', 'M 300 128 L 286 160', 'M 196 150 L 214 170'),
        Z.HAIR_FRONT,
        'hair',
      ),
    ],
  },
  'hair.bob': {
    layers: [
      layer(
        hairFill('M 148 236 C 140 120 372 120 364 236 C 370 300 380 360 372 392 Q 256 410 140 392 C 132 360 142 300 148 236 Z'),
        Z.HAIR_BACK,
        'hair',
      ),
      layer(
        hairFill(
          `${CAP_TOP} C 366 300 370 350 364 384 L 336 386 C 334 330 334 280 330 220 L 182 220 C 178 280 178 330 176 386 L 148 384 C 142 350 146 300 150 250 Z`,
        ) + strands('M 200 220 L 204 150', 'M 240 220 L 242 140', 'M 280 220 L 278 140', 'M 316 220 L 312 152', 'M 162 300 L 166 370', 'M 350 300 L 346 370'),
        Z.HAIR_FRONT,
        'hair',
      ),
    ],
  },
  'hair.long': {
    layers: [
      layer(
        hairFill('M 146 240 C 138 116 374 116 366 240 C 382 400 402 560 394 648 Q 256 676 118 648 C 110 560 130 400 146 240 Z') +
          strands('M 160 420 Q 150 520 156 620', 'M 352 420 Q 362 520 356 620'),
        Z.HAIR_BACK,
        'hair',
      ),
      layer(
        hairFill(
          `${CAP_TOP} C 372 330 378 430 372 520 L 350 524 C 348 430 344 330 336 250 C 320 214 290 196 262 192 C 236 214 206 236 170 250 ` +
            `C 168 330 166 430 162 524 L 140 520 C 134 430 140 330 150 250 Z`,
        ) + strands('M 290 200 Q 240 230 190 238', 'M 210 140 Q 250 126 290 134', 'M 154 330 L 150 500', 'M 358 330 L 362 500'),
        Z.HAIR_FRONT,
        'hair',
      ),
    ],
  },
  'hair.swept': {
    layers: [
      layer(
        hairFill('M 146 240 C 138 116 374 116 366 240 C 398 290 404 350 366 392 Q 256 420 146 392 C 108 350 114 290 146 240 Z'),
        Z.HAIR_BACK,
        'hair',
      ),
      layer(
        hairFill(
          `M 300 112 C 360 116 392 190 398 262 C 404 326 384 372 334 388 C 352 350 354 312 344 276 C 336 236 318 192 296 164 ` +
            `C 270 214 222 252 168 268 C 160 306 164 350 180 386 C 128 372 106 326 114 262 C 122 180 190 98 300 112 Z`,
        ) + strands('M 296 162 C 296 146 292 130 284 120', 'M 280 134 C 240 146 186 190 158 250', 'M 322 140 C 356 180 376 240 374 330', 'M 138 262 Q 130 316 148 356'),
        Z.HAIR_FRONT,
        'hair',
      ),
    ],
  },
  'hair.twintails': {
    layers: [
      layer(
        `<ellipse cx="256" cy="230" rx="110" ry="114" fill="${SHADE}" stroke="${LINE}" stroke-width="4"/>` +
          mirrored(
            hairFill('M 166 176 C 120 180 80 240 78 340 C 76 440 96 520 128 580 C 120 500 126 420 150 340 C 166 290 176 236 176 196 Z') +
              strands('M 120 260 Q 100 360 112 480'),
          ),
        Z.HAIR_BACK,
        'hair',
      ),
      layer(
        hairFill(
          `${CAP_TOP} L 350 252 C 344 226 332 208 316 200 L 300 232 L 282 200 L 262 222 L 256 202 L 250 222 L 230 200 L 212 232 L 196 200 C 180 208 168 226 162 252 Z`,
        ) + strands('M 256 116 L 256 200', 'M 200 150 Q 226 140 248 150', 'M 312 150 Q 286 140 264 150'),
        Z.HAIR_FRONT,
        'hair',
      ),
      layer(mirrored(`<circle cx="166" cy="186" r="15" fill="${BASE}" stroke="${LINE}" stroke-width="4"/>`), Z.HAIR_FRONT_DETAIL, 'accent'),
    ],
  },
};

// ---------------------------------------------------------------- tops

type OutfitDraw = (shape: BodyShape) => LayerDef[];

const TOPS: Record<string, OutfitDraw> = {
  'top.tee': (shape) => [
    layer(
      `<path d="${torsoPath(shape, 6, 404, 432)}" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
        mirrored(`<path d="M ${CX - shape.sw + 10} 520 Q ${CX - shape.sw + 40} 600 ${CX - shape.sw + 30} 700" fill="none" stroke="${SHADE}" stroke-width="4" stroke-linecap="round"/>`),
      Z.OUTFIT,
      'outfitPrimary',
    ),
    layer(
      `<path d="M ${CX - shape.nw - 6} 404 Q ${CX} 432 ${CX + shape.nw + 6} 404" fill="none" stroke="${BASE}" stroke-width="12" stroke-linecap="round"/>` +
        `<path d="M ${CX - shape.nw - 6} 404 Q ${CX} 432 ${CX + shape.nw + 6} 404" fill="none" stroke="${LINE}" stroke-width="2"/>`,
      Z.OUTFIT_TRIM,
      'outfitSecondary',
    ),
  ],
  'top.jacket': (shape) => {
    const l = CX - shape.nw - 6;
    const r = CX + shape.nw + 6;
    const [chest, waist, hem] = shape.sides ?? FLARE;
    const panel = (side: 1 | -1) => {
      const x = (v: number) => CX + side * v;
      const sw = shape.sw + 8;
      return (
        `<path d="M ${x(shape.nw + 6)} 400 C ${x(shape.nw + 36)} 412 ${x(sw - 18)} 418 ${x(sw + 2)} 448 ` +
        `C ${x(sw + chest)} 500 ${x(sw + waist)} 640 ${x(sw + hem)} 768 L ${x(18)} 768 L ${x(26)} 540 L ${x(shape.nw - 2)} 412 Z" ` +
        `fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
        `<path d="M ${x(shape.nw + 6)} 402 L ${x(shape.nw + 34)} 470 L ${x(26)} 540 L ${x(shape.nw - 2)} 412 Z" fill="${SHADE}" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>`
      );
    };
    return [
      layer(
        `<path d="${torsoPath(shape, 2, 402, 414)}" fill="${BASE}" stroke="${LINE}" stroke-width="4"/>` +
          `<path d="M ${l + 8} 404 Q ${CX} 420 ${r - 8} 404" fill="none" stroke="${SHADE}" stroke-width="5"/>`,
        Z.OUTFIT,
        'outfitSecondary',
      ),
      layer(panel(-1) + panel(1), Z.OUTFIT_TRIM, 'outfitPrimary'),
      layer(
        [580, 640, 700].map((y) => `<circle cx="${CX - 30}" cy="${y}" r="6" fill="#c9b27a" stroke="${INK}" stroke-width="2"/>`).join(''),
        Z.OUTFIT_DETAIL,
      ),
    ];
  },
  'top.robe': (shape) => {
    const l = CX - shape.nw - 8;
    const r = CX + shape.nw + 8;
    const [, waist, hem] = shape.sides ?? FLARE;
    const top = shape.sw + waist - 6;
    const bottom = shape.sw + hem - 8;
    return [
      layer(
        `<path d="${torsoPath(shape, 8, 402, 402)}" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
          `<path d="M ${l} 404 L ${CX + 24} 600" stroke="${SHADE}" stroke-width="4"/>` +
          mirrored(`<path d="M ${CX - shape.sw} 520 L ${CX - shape.sw + 20} 740" stroke="${SHADE}" stroke-width="4"/>`),
        Z.OUTFIT,
        'outfitPrimary',
      ),
      layer(
        `<path d="M ${r} 400 L ${r + 14} 402 L ${CX - 6} 590 L ${CX - 24} 572 Z" fill="${BASE}" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>` +
          `<path d="M ${l} 400 L ${l - 14} 402 L ${CX + 30} 612 L ${CX + 44} 590 Z" fill="${BASE}" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>` +
          `<path d="M ${CX - top} 640 L ${CX + top} 640 L ${CX + bottom} 684 L ${CX - bottom} 684 Z" fill="${LIGHT}" stroke="${LINE}" stroke-width="3"/>`,
        Z.OUTFIT_TRIM,
        'outfitSecondary',
      ),
    ];
  },
  'top.padded': (shape) => [
    layer(
      `<path d="${torsoPath(shape, 4, 402, 420)}" fill="${LIGHT}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
        `<path d="M ${CX - shape.sw + 24} 470 Q ${CX} 440 ${CX + shape.sw - 24} 470 L ${CX + shape.sw - 10} 640 Q ${CX} 670 ${CX - shape.sw + 10} 640 Z" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
        `<path d="M ${CX} 452 L ${CX} 660" stroke="${SHADE}" stroke-width="4"/>` +
        `<path d="M ${CX - shape.sw + 30} 560 Q ${CX} 580 ${CX + shape.sw - 30} 560" fill="none" stroke="${SHADE}" stroke-width="4"/>`,
      Z.OUTFIT,
      'outfitPrimary',
    ),
    layer(
      mirrored(
        `<path d="M ${CX - shape.sw - 26} 476 C ${CX - shape.sw - 30} 430 ${CX - shape.sw + 10} 404 ${CX - shape.sw + 60} 414 C ${CX - shape.sw + 40} 440 ${CX - shape.sw + 30} 470 ${CX - shape.sw + 30} 500 Z" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>`,
      ) +
        `<path d="M ${CX - (shape.sw + (shape.sides ?? FLARE)[1] - 16)} 690 L ${CX + (shape.sw + (shape.sides ?? FLARE)[1] - 16)} 690 L ${CX + (shape.sw + (shape.sides ?? FLARE)[2] - 16)} 724 L ${CX - (shape.sw + (shape.sides ?? FLARE)[2] - 16)} 724 Z" fill="${SHADE}" stroke="${LINE}" stroke-width="3"/>`,
      Z.OUTFIT_TRIM,
      'outfitSecondary',
    ),
    layer(`<rect x="${CX - 16}" y="694" width="32" height="26" rx="4" fill="#c9b27a" stroke="${INK}" stroke-width="3"/>`, Z.OUTFIT_DETAIL),
  ],
  'top.field': (shape) => {
    const edge = CX - shape.sw;
    const line = (d: string) => `<path d="${d}" fill="none" stroke="${SHADE}" stroke-width="4" stroke-linecap="round"/>`;
    return [
      layer(
        `<path d="${torsoPath(shape, 6, 402, 424)}" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
          mirrored(
            `<path d="M ${CX - shape.nw - 8} 398 L ${CX - 4} 440 L ${CX - 26} 462 L ${CX - shape.nw - 26} 414 Z" fill="${LIGHT}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
              `<path d="M ${CX - 88} 500 h 56 v 54 l -8 8 h -40 l -8 -8 Z" fill="${LIGHT}" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>` +
              `<path d="M ${CX - 90} 498 h 60 v 18 h -60 Z" fill="${BASE}" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>` +
              line(`M ${edge + 14} 520 Q ${edge + 34} 600 ${edge + 26} 740`) +
              line(`M ${edge + 34} 424 Q ${edge + 26} 460 ${edge + 6} 480`),
          ) +
          `<path d="M ${CX} 440 L ${CX} 768" stroke="${LINE}" stroke-width="4"/>`,
        Z.OUTFIT,
        'outfitPrimary',
      ),
    ];
  },
};

function outfitPart(draw: OutfitDraw): Part2DAsset {
  const variants: Record<string, LayerDef[]> = {};
  for (const [bodyId, shape] of Object.entries(BODY_SHAPES)) variants[bodyId] = draw(shape);
  return { layers: draw(BODY_SHAPES['body.average']!), variantsBy: 'body', variants };
}

// ---------------------------------------------------------------- accessories

const ACCESSORIES: Record<string, Part2DAsset> = {
  'acc.headband': {
    layers: [
      layer(
        `<path d="M 150 206 Q 256 150 362 206" fill="none" stroke="${LINE}" stroke-width="22" stroke-linecap="round"/>` +
          `<path d="M 150 206 Q 256 150 362 206" fill="none" stroke="${BASE}" stroke-width="15" stroke-linecap="round"/>` +
          `<path d="M 358 204 L 392 236 L 380 244 Z M 356 208 L 384 262 L 370 264 Z" fill="${SHADE}" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>`,
        Z.HEAD_ACCESSORY,
        'accent',
      ),
    ],
  },
  'acc.scarf': {
    layers: [
      layer(
        `<path d="M 206 392 Q 256 430 306 392 L 314 424 Q 256 466 198 424 Z" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
          `<path d="M 214 428 L 196 560 L 232 566 L 240 440 Z" fill="${LIGHT}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
          `<path d="M 200 540 L 230 544" stroke="${SHADE}" stroke-width="4"/>`,
        Z.NECK_ACCESSORY,
        'accent',
      ),
    ],
  },
  'acc.glasses': {
    layers: [
      layer(
        mirrored(`<rect x="176" y="246" width="74" height="46" rx="14" fill="rgba(200,225,255,0.28)" stroke="${INK}" stroke-width="4"/>`) +
          `<path d="M 250 262 Q 256 256 262 262" fill="none" stroke="${INK}" stroke-width="4"/>`,
        Z.FACE_ACCESSORY,
      ),
    ],
  },
  'hat.cap': {
    layers: [
      layer(
        `<path d="M 158 214 C 154 118 358 118 354 214 Z" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
          `<path d="M 256 128 L 256 212" stroke="${SHADE}" stroke-width="4"/>` +
          `<path d="M 150 212 Q 256 194 362 212 Q 380 226 362 236 Q 256 214 150 234 Q 136 224 150 212 Z" fill="${SHADE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
          `<circle cx="256" cy="126" r="8" fill="${LIGHT}" stroke="${LINE}" stroke-width="3"/>`,
        Z.HEAD_ACCESSORY,
        'accent',
      ),
    ],
  },
  'hat.beanie': {
    layers: [
      layer(
        `<path d="M 154 224 C 150 104 362 104 358 224 Z" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
          [200, 236, 276, 312].map((x) => `<path d="M ${x} 130 Q ${x + 2} 170 ${x} 200" fill="none" stroke="${SHADE}" stroke-width="4"/>`).join('') +
          `<rect x="148" y="196" width="216" height="38" rx="12" fill="${LIGHT}" stroke="${LINE}" stroke-width="4"/>` +
          `<circle cx="256" cy="104" r="20" fill="${LIGHT}" stroke="${LINE}" stroke-width="4"/>`,
        Z.HEAD_ACCESSORY,
        'accent',
      ),
    ],
  },
  'hat.helmet': {
    layers: [
      layer(
        `<path d="M 142 240 C 132 60 380 60 370 240 L 371 292 L 340 296 L 334 232 Q 256 194 178 232 L 172 296 L 142 292 Z" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
          `<path d="M 178 232 Q 256 194 334 232 L 335 218 Q 256 180 177 218 Z" fill="${SHADE}"/>` +
          `<path d="M 206 140 Q 196 176 198 206 M 306 140 Q 316 176 314 206" fill="none" stroke="${SHADE}" stroke-width="4" stroke-linecap="round"/>` +
          `<path d="M 238 142 h 36 l 4 30 h -44 Z" fill="${DEEP}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
          mirrored(`<rect x="134" y="256" width="36" height="58" rx="12" fill="${LIGHT}" stroke="${LINE}" stroke-width="4"/><path d="M 146 272 v 26" stroke="${SHADE}" stroke-width="5" stroke-linecap="round"/>`) +
          `<path d="M 352 306 Q 340 352 296 350" fill="none" stroke="${LINE}" stroke-width="6" stroke-linecap="round"/>` +
          `<rect x="282" y="342" width="22" height="14" rx="6" fill="${DEEP}" stroke="${LINE}" stroke-width="3"/>`,
        Z.HEAD_ACCESSORY,
        'armor',
      ),
    ],
  },
  'hat.wizard': {
    layers: [
      layer(
        `<ellipse cx="256" cy="214" rx="150" ry="26" fill="${SHADE}" stroke="${LINE}" stroke-width="4"/>` +
          `<path d="M 160 210 C 200 150 236 70 300 14 C 290 70 330 150 352 210 Q 256 230 160 210 Z" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
          `<path d="M 172 194 Q 256 214 344 194 L 348 210 Q 256 230 166 210 Z" fill="${DEEP}"/>`,
        Z.HEAD_ACCESSORY,
        'accent',
      ),
    ],
  },
  'glasses.shades': {
    layers: [
      layer(
        mirrored(`<path d="M 172 250 L 250 250 L 246 282 Q 212 300 180 284 Z" fill="#1d1d26" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>` +
          `<path d="M 186 258 L 204 258" stroke="#5a5a70" stroke-width="4" stroke-linecap="round"/>`) +
          `<path d="M 250 256 L 262 256" stroke="${INK}" stroke-width="5"/>`,
        Z.FACE_ACCESSORY,
      ),
    ],
  },
  'earrings.studs': {
    layers: [layer(mirrored(`<circle cx="164" cy="292" r="7" fill="${BASE}" stroke="${LINE}" stroke-width="3"/>`), Z.FACE_ACCESSORY, 'accent')],
  },
  'earrings.hoops': {
    layers: [
      layer(
        mirrored(
          `<circle cx="162" cy="306" r="15" fill="none" stroke="${LINE}" stroke-width="8"/>` +
            `<circle cx="162" cy="306" r="15" fill="none" stroke="${BASE}" stroke-width="4"/>`,
        ),
        Z.FACE_ACCESSORY,
        'accent',
      ),
    ],
  },
  'neck.pendant': {
    layers: [
      layer(
        `<path d="M 224 396 Q 256 470 288 396" fill="none" stroke="${LINE}" stroke-width="6"/>` +
          `<path d="M 224 396 Q 256 470 288 396" fill="none" stroke="${LIGHT}" stroke-width="3"/>` +
          `<path d="M 256 446 L 272 466 L 256 492 L 240 466 Z" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>`,
        Z.NECK_ACCESSORY,
        'accent',
      ),
    ],
  },
  'neck.choker': {
    layers: [
      layer(
        `<path d="M 226 366 Q 256 378 286 366 L 286 384 Q 256 396 226 384 Z" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
          `<circle cx="256" cy="392" r="7" fill="${LIGHT}" stroke="${LINE}" stroke-width="3"/>`,
        Z.NECK_ACCESSORY,
        'accent',
      ),
    ],
  },
};

// ---------------------------------------------------------------- races

/** A pointed ear behind the head, over the back hair. */
const pointedEar = (x: number, y: number) =>
  layer(
    mirrored(
      `<path d="M 174 246 Q ${(166 + x) / 2} ${y + 4} ${x} ${y} Q ${(150 + x) / 2} ${y + 62} 170 296 Z" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
        `<path d="M 164 266 Q ${(170 + x) / 2} ${y + 26} ${x + 16} ${y + 12}" fill="none" stroke="${SHADE}" stroke-width="5" stroke-linecap="round"/>`,
    ),
    Z.BODY - 1,
    'skin',
  );
const tusk = (h: number) =>
  layer(mirrored(`<path d="M 224 346 Q 220 ${346 - h * 0.6} 226 ${346 - h} Q 236 ${346 - h * 0.5} 236 346 Z" fill="#efe6cf" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`), Z.MOUTH + 0.5);
const tail2d = (tint: string, width: number, tip = '') =>
  layer(
    `<path d="M 330 780 C 440 760 400 640 452 610 C 486 590 500 620 486 640" fill="none" stroke="${LINE}" stroke-width="${width + 8}" stroke-linecap="round"/>` +
      `<path d="M 330 780 C 440 760 400 640 452 610 C 486 590 500 620 486 640" fill="none" stroke="${LIGHT}" stroke-width="${width}" stroke-linecap="round"/>${tip}`,
    Z.BACK_ITEM - 1,
    tint,
  );
const RACES_2D: Record<string, Part2DAsset> = {
  // Nothing extra; a layer all the same, so its thumbnail shows the character.
  'race.human': { layers: [layer('', Z.BODY, 'skin')] },
  'race.elf': { layers: [pointedEar(88, 178)] },
  'race.dwarf': { layers: [layer(`<path d="M 246 284 C 230 300 230 320 256 320 C 282 320 282 300 266 284 Z" fill="${BASE}"/><path d="M 244 294 C 230 306 236 320 256 320 C 276 320 282 306 268 294" fill="${LIGHT}" stroke="${DEEP}" stroke-width="4" stroke-linecap="round"/>`, Z.BEARD + 0.5, 'skin')] },
  'race.halfling': { layers: [pointedEar(132, 222)] },
  'race.orc': { layers: [pointedEar(108, 212), tusk(30)] },
  'race.goblin': { layers: [pointedEar(38, 206), tusk(17)] },
  'race.fiendkin': {
    layers: [
      tail2d('skin', 13, `<path d="M 486 632 L 510 668 L 482 660 L 458 676 Z" fill="${LIGHT}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>`),
      pointedEar(112, 204),
      layer(mirrored(`<path d="M 218 158 C 190 130 150 120 146 44 C 166 84 200 92 240 142 Z" fill="#4a3a40" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M 170 112 L 184 96 M 190 130 L 204 112" stroke="#77636b" stroke-width="4" stroke-linecap="round"/>`), Z.HAIR_FRONT_DETAIL + 1),
    ],
  },
  'race.catfolk': {
    layers: [
      tail2d('hair', 22),
      // Fur where human ears would be.
      layer(mirrored(`<path d="M 172 236 L 146 250 L 154 262 L 142 278 L 156 284 L 152 304 L 178 296 Z" fill="${LIGHT}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>`), Z.BODY + 1, 'hair'),
      layer(mirrored(`<path d="M 150 172 L 142 58 L 232 122 Q 180 130 150 172 Z" fill="${BASE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>`), Z.HAIR_FRONT_DETAIL + 1, 'hair'),
      layer(mirrored('<path d="M 162 144 L 156 86 L 204 122 Q 178 128 162 144 Z" fill="#d99a94"/>'), Z.HAIR_FRONT_DETAIL + 2),
    ],
  },
};

// ---------------------------------------------------------------- pack

function buildParts(): Record<string, Part2DAsset> {
  const parts: Record<string, Part2DAsset> = {};
  for (const [id, shape] of Object.entries(BODY_SHAPES)) parts[id] = { layers: [bodyLayer(shape)] };
  for (const [id, eye] of Object.entries(EYES)) parts[id] = eyeParts(id.replace('.', '-'), eye);
  for (const [id, brow] of Object.entries(BROWS)) parts[id] = browPart(brow);
  for (const [id, body] of Object.entries(MOUTHS)) parts[id] = { layers: [layer(body, Z.MOUTH)] };
  for (const [id, draw] of Object.entries({ ...TOPS, ...ARMOR_2D })) parts[id] = outfitPart(draw);
  Object.assign(parts, HAIR, BEARDS, ACCESSORIES, RACES_2D);
  // Colors and face shape only.
  for (const id of Object.keys(HERITAGE)) parts[id] = { layers: [layer('', Z.BODY, 'skin')] };
  for (const [id, icon] of Object.entries(ICONS_2D)) parts[id] = { layers: [], ...parts[id], icon };
  return parts;
}

export const placeholderPack2D: Layered2DPack = {
  registry: 'placeholder',
  renderer: '2d',
  canvas: { width: CANVAS.width, height: CANVAS.height },
  focus: {
    race: { x: 0, y: 0, w: 512, h: 512 },
    heritage: { x: 106, y: 100, w: 300, h: 300 },
    hair: { x: 66, y: 40, w: 380, h: 380 },
    beard: { x: 146, y: 256, w: 220, h: 160 },
    eyes: { x: 156, y: 216, w: 200, h: 100 },
    brows: { x: 156, y: 196, w: 200, h: 100 },
    mouth: { x: 196, y: 296, w: 120, h: 72 },
    top: { x: 36, y: 360, w: 440, h: 408 },
    chest: { x: 36, y: 360, w: 440, h: 408 },
    shoulders: { x: 26, y: 340, w: 460, h: 260 },
    belt: { x: 66, y: 568, w: 380, h: 200 },
    // Below the edge of the bust, so their options are pictured on their own.
    ...Object.fromEntries(['bottom', 'shoes', 'gloves', 'arms', 'legs', 'back'].map((slot) => [slot, ICON_AREA])),
    body: { x: 0, y: 100, w: 512, h: 668 },
    hat: { x: 56, y: 0, w: 400, h: 320 },
    glasses: { x: 146, y: 206, w: 220, h: 120 },
    earrings: { x: 126, y: 226, w: 260, h: 130 },
    neck: { x: 146, y: 330, w: 220, h: 200 },
  },
  thumbnailWithout: {
    top: ['neck', 'chest', 'shoulders', 'belt', 'back'],
    chest: ['neck', 'shoulders', 'back'],
    shoulders: ['neck', 'back'],
    belt: ['chest'],
  },
  adjust,
  parts: buildParts(),
};
