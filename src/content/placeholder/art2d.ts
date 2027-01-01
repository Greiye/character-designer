/**
 * Placeholder 2D art, generated as SVG so the repo ships no binary assets.
 *
 * It follows the same rules as real art (see README "Art spec"):
 * - every layer is the full 512x768 canvas, aligned to the same head and shoulders
 * - tintable layers are grayscale: white = full tint, grays = shading, dark = lines
 * - full-color layers (eye whites, mouths, glasses) are left untinted
 */
import { carryEyes } from './eyes';
import type { CharacterData } from '../../core';
import type { LayerMove } from '../../renderers/layered2d/types';
import { Z, type LayerDef, type Layered2DPack, type Part2DAsset } from '../../renderers/layered2d/types';
import { ARMOR_2D, ICONS_2D, ICON_AREA } from './armor2d';
import { HERITAGE, withRaceShape } from './races';
import { isFemale } from './bodies';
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
  const pair = (cy: number, dy: number, scale: number, wide = 1, high = 1): LayerMove[] =>
    ([-1, 1] as const).map((side) => ({
      area: { x: side < 0 ? 0 : w / 2, y: 0, w: w / 2, h },
      origin: [w / 2 + side * 43, cy],
      offset: [side * 7 * (s.eyeSpacing ?? 0), dy],
      scale: [scale * wide, scale * high],
    }));
  const fit = carryEyes(s);
  if (slot === 'eyes' && (s.eyeSize || s.eyeSpacing || fit.lift || fit.wide !== 1 || fit.high !== 1)) return pair(268, -7 * fit.lift, 1 + 0.2 * (s.eyeSize ?? 0), fit.wide, fit.high);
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
  'hair.halfup': {
    layers: [
      layer(
        hairFill('M 226 92 C 206 62 226 34 256 36 C 288 34 306 62 286 92 Z') + hairFill('M 150 236 C 140 112 372 112 362 236 C 368 300 376 360 380 408 L 352 392 L 340 420 L 312 398 H 200 L 172 420 L 160 392 L 132 408 C 136 360 144 300 150 236 Z'),
        Z.HAIR_BACK,
        'hair',
      ),
      layer(
        hairFill(`${CAP_TOP} L 350 246 C 344 196 306 160 256 158 C 206 160 168 196 162 252 Z`) +
          strands('M 256 104 V 154', 'M 226 108 Q 206 134 196 172', 'M 286 108 Q 306 134 316 172', 'M 196 124 Q 176 156 170 204', 'M 316 124 Q 336 156 342 204') +
          hairFill('M 238 116 C 190 140 164 210 160 300 L 150 372 L 176 318 C 178 236 200 172 248 134 Z') +
          `<path d="M 274 116 C 322 140 348 210 352 300 L 362 372 L 336 318 C 334 236 312 172 264 134 Z" fill="#ffffff" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>`,
        Z.HAIR_FRONT,
        'hair',
      ),
    ],
  },
  'hair.updo': {
    layers: [
      layer(
        hairFill('M 168 250 C 120 262 118 352 176 366 C 214 390 298 390 336 366 C 394 352 392 262 344 250 Z') + hairFill('M 150 240 C 138 110 374 110 362 240 L 356 306 L 330 336 H 182 L 156 306 Z') + strands('M 150 292 Q 168 330 200 346', 'M 362 292 Q 344 330 312 346'),
        Z.HAIR_BACK,
        'hair',
      ),
      layer(
        hairFill(`${CAP_TOP} L 350 246 C 346 200 306 150 256 126 C 206 150 166 200 162 252 Z`) +
          strands('M 256 92 V 124', 'M 232 104 Q 200 132 184 176', 'M 280 104 Q 312 132 328 176') +
          hairFill('M 254 106 C 196 130 152 200 152 282 L 146 344 L 172 306 C 184 246 210 184 256 142 Z') +
          hairFill('M 258 106 C 316 130 360 200 360 282 L 366 344 L 340 306 C 328 246 302 184 256 142 Z'),
        Z.HAIR_FRONT,
        'hair',
      ),
    ],
  },
  'hair.layered': {
    layers: [
      layer(hairFill('M 150 240 C 138 110 374 110 362 240 L 372 292 L 350 316 L 338 344 L 300 330 H 212 L 174 344 L 162 316 L 140 292 Z'), Z.HAIR_BACK, 'hair'),
      layer(
        hairFill(
          `${CAP_TOP} L 366 286 L 344 258 L 336 214 L 326 262 L 300 212 L 288 236 L 278 200 L 250 272 L 236 204 L 216 240 L 204 210 L 184 266 L 178 218 L 148 288 L 162 252 Z`,
        ) + strands('M 250 118 Q 226 150 216 196', 'M 262 118 Q 292 150 300 190', 'M 200 140 Q 184 170 180 204', 'M 316 140 Q 334 170 336 200'),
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

type OutfitDraw = (shape: BodyShape, female: boolean) => LayerDef[];

const fill = (d: string, color = BASE, width = 4) => `<path d="${d}" fill="${color}" stroke="${LINE}" stroke-width="${width}" stroke-linejoin="round"/>`;
const ink = (d: string, color = LINE, width = 4) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
/** A fold down the side, for loose tops. */
const crease = ({ sw }: BodyShape) => ink(`M ${CX - sw + 12} 520 Q ${CX - sw + 40} 600 ${CX - sw + 30} 700`, SHADE);
/** Around the chest between two heights. */
function band({ sw, sides = FLARE }: BodyShape, top: number, bottom: number): string {
  const at = (y: number) => sw + sides[0] + (sides[1] - sides[0]) * Math.min(1, Math.max(0, (y - 500) / 140));
  return `M ${CX - at(top)} ${top} Q ${CX} ${top + 12} ${CX + at(top)} ${top} L ${CX + at(bottom)} ${bottom} Q ${CX} ${bottom + 12} ${CX - at(bottom)} ${bottom} Z`;
}
/** Women always have a swim top under an open shirt, or on its own. */
const swimBand = (shape: BodyShape, female: boolean) => (female ? [layer(fill(band(shape, 484, 588)) + ink(`M ${CX} 504 Q ${CX - 5} 550 ${CX} 590`, SHADE), Z.OUTFIT, 'outfitSecondary')] : []);

/** A buttoned jacket over a shirt. `edge` is the outer line of the left lapel, which takes the color of `lapel`. */
function tailored(shape: BodyShape, lapel: string, edge: string): LayerDef[] {
  const { nw } = shape;
  const [chest, waist, hem] = shape.sides ?? FLARE;
  const sw = shape.sw + 8;
  const front = fill(`M ${CX - nw - 6} 400 C ${CX - nw - 36} 412 ${CX - sw + 18} 418 ${CX - sw - 2} 448 C ${CX - sw - chest} 500 ${CX - sw - waist} 640 ${CX - sw - hem} 768 H ${CX + 4} V 640 L ${CX - nw - 2} 412 Z`);
  return [
    layer(fill(torsoPath(shape, 0, 402, 414)) + mirrored(fill(`M ${CX - nw - 4} 392 L ${CX} 432 L ${CX - 26} 452 L ${CX - nw - 14} 408 Z`, LIGHT, 3)), Z.OUTFIT, 'outfitSecondary'),
    layer(mirrored(front + crease(shape) + ink(`M ${CX - shape.sw + 34} 712 h 56`, DEEP, 7)) + ink(`M ${CX} 640 V 768`), Z.OUTFIT_TRIM, 'outfitPrimary'),
    layer(mirrored(fill(`M ${CX - nw - 6} 400 L ${CX - nw - 30} 414 ${edge} L ${CX} 644 L ${CX - nw + 2} 480 Z`, lapel === 'accent' ? BASE : LIGHT, 3)), Z.OUTFIT_TRIM, lapel),
    layer([664, 712].map((y) => `<circle cx="${CX + 8}" cy="${y}" r="7" fill="${INK}"/>`).join(''), Z.OUTFIT_DETAIL),
  ];
}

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
  'top.laced': (shape) => {
    const { nw, sw } = shape;
    const [chest, waist, hem] = shape.sides ?? FLARE;
    const coat = fill(`M ${CX - nw - 10} 400 C ${CX - nw - 34} 410 ${CX - sw + 12} 414 ${CX - sw - 6} 436 C ${CX - sw - chest - 14} 480 ${CX - sw - chest - 8} 530 ${CX - sw - chest} 556 C ${CX - sw - waist} 600 ${CX - sw - waist} 640 ${CX - sw - waist} 640 H ${CX} V 600 Z`);
    const edge = (d: number, w: number) => ink(`M ${CX - nw - d} 402 L ${CX - d * 0.4} 604`, LINE, w + 5) + ink(`M ${CX - nw - d} 402 L ${CX - d * 0.4} 604`, BASE, w);
    const hips = (y: number, w: number) => `M ${CX - sw - waist - w} ${y} Q ${CX} ${y + 12} ${CX + sw + waist + w} ${y}`;
    return [
      layer(mirrored(coat + ink(`M ${CX - sw + 4} 470 Q ${CX - sw + 26} 520 ${CX - sw + 20} 556`, SHADE)), Z.OUTFIT, 'outfitPrimary'),
      layer(fill(`${hips(626, 0)} L ${CX + sw + hem} 768 H ${CX - sw - hem} Z`) + mirrored(ink(`M ${CX - 60} 636 V 768`, SHADE)) + fill(`M ${CX - 24} 632 H ${CX + 24} V 768 H ${CX - 24} Z`, DEEP, 3), Z.OUTFIT_TRIM, 'straps'),
      layer([652, 690, 728].map((y) => mirrored(ink(`M ${CX - 20} ${y} L ${CX + 20} ${y + 28}`, BASE, 6))).join(''), Z.OUTFIT_DETAIL, 'accent'),
      layer(mirrored(edge(8, 14)) + ink(hips(628, 2), LINE, 18) + ink(hips(628, 0), BASE, 12), Z.OUTFIT_DETAIL, 'outfitSecondary'),
    ];
  },
  'top.plates': (shape) => {
    const { nw, sw } = shape;
    const [chest, waist, hem] = shape.sides ?? FLARE;
    const at = sw - 30;
    const tier = (y: number, out: number, color: string) => fill(`M ${CX - sw + 34 - out} 420 C ${CX - sw + 4} 408 ${CX - sw - 30 - out} 430 ${CX - sw - 32 - out} ${y} Q ${CX - sw - 4} ${y + 18} ${CX - sw + 30} ${y - 4} Z`, color);
    return [
      layer(fill(torsoPath(shape, 6, 402, 424), DEEP), Z.OUTFIT, 'outfitPrimary'),
      layer(
        fill(`M ${CX - at + 8} 446 H ${CX + at - 8} C ${CX + at} 500 ${CX + at + chest + 8} 540 ${CX + at + waist + 14} 640 L ${CX + at + hem + 10} 768 H ${CX - at - hem - 10} L ${CX - at - waist - 14} 640 C ${CX - at - chest - 8} 540 ${CX - at} 500 ${CX - at + 8} 446 Z`) +
          ink(`M ${CX} 500 V 700`, SHADE) + mirrored(ink(`M ${CX - at + 36} 530 Q ${CX - at + 30} 590 ${CX - at + 50} 640`, LIGHT, 7)),
        Z.OUTFIT_TRIM,
        'outfitPrimary',
      ),
      layer(
        mirrored(tier(556, 0, SHADE) + tier(516, 3, BASE) + tier(474, 6, LIGHT)) +
          fill(`M ${CX - nw - 4} 394 H ${CX + nw + 4} L ${CX + nw + 58} 428 Q ${CX + 50} 492 ${CX} 496 Q ${CX - 50} 492 ${CX - nw - 58} 428 Z`) + ink(`M ${CX - nw - 10} 420 Q ${CX} 446 ${CX + nw + 10} 420`, SHADE) +
          fill(`M ${CX - sw - waist + 14} 700 Q ${CX} 712 ${CX + sw + waist - 14} 700 L ${CX + sw + hem - 14} 736 Q ${CX} 748 ${CX - sw - hem + 14} 736 Z`),
        Z.OUTFIT_DETAIL,
        'outfitSecondary',
      ),
    ];
  },
  'top.vest': (shape) => {
    const { nw } = shape;
    const [chest, waist, hem] = shape.sides ?? FLARE;
    const sw = shape.sw - 22;
    const front = fill(`M ${CX - nw - 10} 400 C ${CX - nw - 34} 410 ${CX - sw + 12} 418 ${CX - sw} 432 C ${CX - sw + 20} 480 ${CX - sw + 6} 520 ${CX - sw - chest} 548 C ${CX - sw - chest} 580 ${CX - sw - waist} 650 ${CX - sw - hem} 768 H ${CX} V 590 Z`);
    return [
      layer(fill(torsoPath(shape, 6, 402, 424)) + mirrored(fill(`M ${CX - nw - 8} 396 L ${CX - 2} 440 L ${CX - 28} 462 L ${CX - nw - 20} 412 Z`, LIGHT, 3)) + ink(`M ${CX} 440 V 590`), Z.OUTFIT, 'outfitSecondary'),
      layer(mirrored(front + ink(`M ${CX - nw + 2} 424 L ${CX - 12} 590`, SHADE)) + ink(`M ${CX} 590 V 768`), Z.OUTFIT_TRIM, 'outfitPrimary'),
      layer([620, 668, 716].map((y) => `<circle cx="${CX + 10}" cy="${y}" r="6" fill="${INK}"/>`).join(''), Z.OUTFIT_DETAIL),
    ];
  },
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
  'top.shirt': (shape) => [
    layer(
      fill(torsoPath(shape, 6, 402, 424)) +
        mirrored(fill(`M ${CX - shape.nw - 8} 398 L ${CX - 4} 438 L ${CX - 30} 456 L ${CX - shape.nw - 24} 414 Z`, LIGHT) + crease(shape)) +
        ink(`M ${CX} 440 V 768`) +
        fill(`M ${CX + 34} 508 h 58 v 52 l -29 14 l -29 -14 Z`, LIGHT, 3) +
        [476, 540, 604, 668, 732].map((y) => `<circle cx="${CX - 12}" cy="${y}" r="5" fill="${DEEP}"/>`).join(''),
      Z.OUTFIT,
      'outfitPrimary',
    ),
  ],
  'top.sweater': (shape) => {
    const w = shape.sw + (shape.sides ?? FLARE)[2] + 2;
    const collar = shape.nw + 10;
    return [
      layer(
        fill(torsoPath(shape, 8, 404, 404)) +
          mirrored([40, 80, 120].filter((x) => x < shape.sw).map((x) => ink(`M ${CX - x} 460 V 724`, SHADE)).join('') + crease(shape)) +
          ink(`M ${CX} 460 V 724`, SHADE) +
          fill(`M ${CX - w} 726 H ${CX + w} V 768 H ${CX - w} Z`, LIGHT, 3) +
          fill(`M ${CX - collar} 366 Q ${CX} 392 ${CX + collar} 366 L ${CX + collar + 6} 412 Q ${CX} 446 ${CX - collar - 6} 412 Z`, LIGHT),
        Z.OUTFIT,
        'outfitPrimary',
      ),
    ];
  },
  'top.hoodie': (shape) => [
    layer(
      fill(torsoPath(shape, 10, 404, 436)) +
        mirrored(fill(`M ${CX} 456 Q ${CX - 20} 414 ${CX - shape.nw - 6} 388 Q ${CX - shape.nw - 54} 396 ${CX - shape.nw - 46} 432 Q ${CX - 60} 470 ${CX} 490 Z`, LIGHT) + crease(shape)) +
        fill(`M ${CX - 56} 640 H ${CX + 56} L ${CX + 92} 700 V 748 H ${CX - 92} V 700 Z`, LIGHT),
      Z.OUTFIT,
      'outfitPrimary',
    ),
    layer(mirrored(ink(`M ${CX - 22} 476 Q ${CX - 30} 520 ${CX - 24} 566`, LINE, 9) + ink(`M ${CX - 22} 476 Q ${CX - 30} 520 ${CX - 24} 566`, BASE, 5)), Z.OUTFIT_TRIM, 'outfitSecondary'),
  ],
  'top.tank': (shape) => {
    const strap = shape.nw + 26;
    const [chest, waist, hem] = shape.sides ?? FLARE;
    const side = (s: 1 | -1) => ({ x: (v: number) => CX + s * v });
    const { x: l } = side(-1);
    const { x: r } = side(1);
    const at = shape.sw - 8;
    return [
      layer(
        fill(
          `M ${l(shape.nw + 6)} 402 Q ${CX} 560 ${r(shape.nw + 6)} 402 L ${r(strap + 14)} 412 Q ${r(strap + 10)} 500 ${r(at + chest)} 540 ` +
            `C ${r(at + waist + 8)} 610 ${r(at + waist + 10)} 660 ${r(shape.sw + hem + 4)} 768 L ${l(shape.sw + hem + 4)} 768 ` +
            `C ${l(at + waist + 10)} 660 ${l(at + waist + 8)} 610 ${l(at + chest)} 540 Q ${l(strap + 10)} 500 ${l(strap + 14)} 412 Z`,
        ),
        Z.OUTFIT,
        'outfitPrimary',
      ),
      layer(fill(`M ${CX} 556 L ${CX + 30} 600 L ${CX} 644 L ${CX - 30} 600 Z`, BASE, 3), Z.OUTFIT_TRIM, 'outfitSecondary'),
    ];
  },
  'top.openShirt': (shape, female) => {
    const [chest, waist, hem] = shape.sides ?? FLARE;
    const sw = shape.sw + 8;
    const front =
      fill(
        `M ${CX - shape.nw - 6} 400 C ${CX - shape.nw - 36} 412 ${CX - sw + 18} 418 ${CX - sw - 2} 448 C ${CX - sw - chest} 500 ${CX - sw - waist} 640 ${CX - sw - hem} 768 ` +
          `H ${CX - 46} L ${CX - 40} 560 Q ${CX - 40} 470 ${CX - shape.nw + 4} 408 Z`,
      ) + fill(`M ${CX - shape.nw - 6} 400 L ${CX - shape.nw - 40} 452 L ${CX - 46} 500 Q ${CX - 38} 450 ${CX - shape.nw + 4} 408 Z`, LIGHT, 3);
    const leaf = (x: number, y: number) => [[0, -16], [14, -5], [-14, -5], [9, 11], [-9, 11]].map(([dx, dy]) => ink(`M ${x} ${y} l ${dx} ${dy}`, BASE, 6)).join('');
    return [
      ...swimBand(shape, female),
      layer(mirrored(front), Z.OUTFIT_TRIM, 'outfitPrimary'),
      layer(mirrored(leaf(CX - 84, 540) + leaf(CX - shape.sw + 22, 620) + leaf(CX - 76, 690) + leaf(CX - shape.sw + 32, 480)), Z.OUTFIT_DETAIL, 'outfitSecondary'),
    ];
  },
  'top.tied': (shape, female) => {
    const [chest, waist] = shape.sides ?? FLARE;
    const sw = shape.sw + 6;
    return [
      ...swimBand(shape, female),
      layer(
        mirrored(
          fill(
            `M ${CX - shape.nw - 6} 400 C ${CX - shape.nw - 36} 412 ${CX - sw + 18} 418 ${CX - sw - 2} 448 C ${CX - sw - chest} 500 ${CX - sw - waist * 0.7} 560 ${CX - sw - waist * 0.8} 612 ` +
              `Q ${CX - 70} 624 ${CX - 6} 612 L ${CX - 6} 588 Q ${CX - 58} 500 ${CX - shape.nw + 4} 408 Z`,
          ) +
            ink(`M ${CX - 14} 598 Q ${CX - 64} 580 ${CX - 92} 540`, SHADE) +
            ink(`M ${CX - 14} 604 Q ${CX - 70} 604 ${CX - 108} 584`, SHADE) +
            fill(`M ${CX - 2} 604 L ${CX - 40} 672 L ${CX - 14} 680 L ${CX + 4} 614 Z`, LIGHT),
        ) + fill(`M ${CX - 14} 588 Q ${CX} 580 ${CX + 14} 588 Q ${CX + 18} 604 ${CX + 12} 618 Q ${CX} 624 ${CX - 12} 618 Q ${CX - 18} 604 ${CX - 14} 588 Z`),
        Z.OUTFIT_TRIM,
        'outfitPrimary',
      ),
    ];
  },
  'top.bikini': (shape) => {
    const cup = shape.sw * 0.52;
    return [
      layer(mirrored(ink(`M ${CX - cup} 476 Q ${CX - cup + 14} 430 ${CX - shape.nw + 2} 392`, LINE, 11) + ink(`M ${CX - cup} 476 Q ${CX - cup + 14} 430 ${CX - shape.nw + 2} 392`, BASE, 6)), Z.OUTFIT, 'outfitSecondary'),
      layer(fill(band(shape, 572, 592)) + mirrored(fill(`M ${CX - cup} 470 Q ${CX - 24} 510 ${CX - 8} 584 H ${CX - shape.sw + 14} Q ${CX - shape.sw + 22} 524 ${CX - cup} 470 Z`)), Z.OUTFIT_TRIM, 'outfitPrimary'),
    ];
  },
  'top.swimsuit': (shape) => {
    const strap = shape.nw + 24;
    const [chest, waist, hem] = shape.sides ?? FLARE;
    const half = (s: 1 | -1) => `C ${CX + s * (shape.sw + waist)} 620 ${CX + s * (shape.sw + waist)} 680 ${CX + s * (shape.sw + hem + 2)} 768`;
    const neck = `M ${CX - shape.nw - 4} 402 Q ${CX} 580 ${CX + shape.nw + 4} 402`;
    const arm = (s: 1 | -1) => `M ${CX + s * strap} 410 Q ${CX + s * (strap + 16)} 500 ${CX + s * (shape.sw + chest - 4)} 540`;
    return [
      layer(
        fill(`${neck} L ${CX + strap} 410 ${arm(1).slice(arm(1).indexOf('Q'))} ${half(1)} H ${CX - shape.sw - hem - 2} C ${CX - shape.sw - waist} 680 ${CX - shape.sw - waist} 620 ${CX - shape.sw - chest + 4} 540 Q ${CX - strap - 16} 500 ${CX - strap} 410 Z`),
        Z.OUTFIT,
        'outfitPrimary',
      ),
      layer([neck, arm(1), arm(-1)].map((d) => ink(d, LINE, 11) + ink(d, BASE, 6)).join(''), Z.OUTFIT_TRIM, 'outfitSecondary'),
    ];
  },
  'top.camisole': (shape) => {
    const [i, strap] = [shape.nw + 14, shape.nw + 44];
    const [chest, waist, hem] = shape.sides ?? FLARE;
    const half = (s: 1 | -1, back = false) => {
      const p = [`${CX + s * strap} 414`, `Q ${CX + s * (strap + 4)} 500 ${CX + s * (shape.sw + chest - 6)} 536`, `C ${CX + s * (shape.sw + waist)} 610 ${CX + s * (shape.sw + waist)} 660 ${CX + s * (shape.sw + hem + 2)} 768`];
      return back ? `C ${CX + s * (shape.sw + waist)} 660 ${CX + s * (shape.sw + waist)} 610 ${CX + s * (shape.sw + chest - 6)} 536 Q ${CX + s * (strap + 4)} 500 ${CX + s * strap} 414` : `L ${p.join(' ')}`;
    };
    return [
      layer(
        fill(`M ${CX - i} 406 Q ${CX - i + 10} 480 ${CX} 528 Q ${CX + i - 10} 480 ${CX + i} 406 ${half(1)} H ${CX - shape.sw - hem - 2} ${half(-1, true)} Z`) +
          mirrored(ink(`M ${CX - i - 8} 414 Q ${CX - i + 4} 490 ${CX} 540`, SHADE, 3) + ink(`M ${CX - shape.sw * 0.5} 610 Q ${CX - shape.sw * 0.44} 690 ${CX - shape.sw * 0.56} 768`, SHADE)) +
          ink(`M ${CX - shape.sw * 0.7} 616 Q ${CX} 640 ${CX + shape.sw * 0.7} 616`, SHADE),
        Z.OUTFIT,
        'outfitPrimary',
      ),
    ];
  },
  'top.halter': (shape, female) => {
    const w = shape.sw - 10;
    const [chest, waist, hem] = shape.sides ?? FLARE;
    const [x0, x1] = [shape.nw - 2, shape.nw + 22];
    return [
      ...(female ? [layer(fill(band(shape, 545, 588)), Z.OUTFIT, 'outfitPrimary')] : []),
      layer(
        mirrored(fill(`M ${CX - x0} 396 L ${CX - x1} 408 L ${CX - x1 - 20} 500 H ${CX - x1 + 14} Z`)) +
          fill(`M ${CX - w} 508 Q ${CX - w * 0.5} 478 ${CX} 490 Q ${CX + w * 0.5} 478 ${CX + w} 508 L ${CX + shape.sw + chest - 4} 548 C ${CX + shape.sw + waist} 620 ${CX + shape.sw + waist} 660 ${CX + shape.sw + hem + 2} 768 H ${CX - shape.sw - hem - 2} C ${CX - shape.sw - waist} 660 ${CX - shape.sw - waist} 620 ${CX - shape.sw - chest + 4} 548 Z`) +
          ink(`M ${CX - w} 524 Q ${CX - w * 0.5} 496 ${CX} 508 Q ${CX + w * 0.5} 496 ${CX + w} 524`, SHADE, 3) +
          mirrored(ink(`M ${CX - w * 0.5} 590 Q ${CX - w * 0.4} 660 ${CX - w * 0.52} 768`, SHADE)),
        Z.OUTFIT_TRIM,
        'outfitPrimary',
      ),
    ];
  },
  'top.suit': (shape) => [
    ...tailored(shape, 'outfitPrimary', `L ${CX - shape.nw - 50} 462 L ${CX - shape.nw - 28} 474 L ${CX - shape.nw - 46} 492`),
    layer(fill(`M ${CX - 13} 430 H ${CX + 13} L ${CX + 9} 456 L ${CX + 20} 560 L ${CX} 600 L ${CX - 20} 560 L ${CX - 9} 456 Z`, BASE, 3) + ink(`M ${CX - 9} 456 H ${CX + 9}`, LINE, 3), Z.OUTFIT_TRIM, 'accent'),
  ],
  'top.coat': (shape, female) => {
    const { nw, sw } = shape;
    const [chest, waist, hem] = shape.sides ?? FLARE;
    const wide = sw + 12;
    return [
      ...TOPS['top.sweater']!(shape, female).map((l) => ({ ...l, tint: 'outfitSecondary' as const })),
      layer(
        mirrored(
          fill(`M ${CX - nw - 14} 398 C ${CX - nw - 44} 410 ${CX - wide + 18} 418 ${CX - wide - 2} 448 C ${CX - wide - chest} 500 ${CX - wide - waist} 640 ${CX - wide - hem} 768 H ${CX - 40} Q ${CX - 36} 600 ${CX - nw - 8} 420 Z`) +
            crease(shape) +
            fill(`M ${CX - nw - 14} 346 L ${CX - nw - 44} 362 L ${CX - nw - 48} 428 L ${CX - nw - 18} 462 L ${CX - nw - 6} 420 Z`, LIGHT, 3),
        ),
        Z.OUTFIT_TRIM,
        'outfitPrimary',
      ),
      layer(mirrored(fill(`M ${CX - nw - 10} 440 L ${CX - nw - 46} 446 L ${CX - nw - 84} 456 L ${CX - nw - 58} 560 L ${CX - 42} 690 Q ${CX - 42} 560 ${CX - nw - 10} 440 Z`, LIGHT, 3)), Z.OUTFIT_TRIM, 'outfitSecondary'),
      layer(mirrored([704, 748].map((y) => `<circle cx="${CX - 66}" cy="${y}" r="8" fill="${BASE}" stroke="${LINE}" stroke-width="3"/>`).join('')), Z.OUTFIT_DETAIL, 'accent'),
    ];
  },
  'top.tuxedo': (shape) => [
    ...tailored(shape, 'accent', `Q ${CX - shape.nw - 52} 500 ${CX - shape.nw - 24} 540`),
    layer(
      mirrored(fill(`M ${CX} 432 L ${CX - 40} 414 Q ${CX - 46} 434 ${CX - 40} 456 L ${CX} 440 Z`, BASE, 3)) + fill(`M ${CX - 9} 426 H ${CX + 9} V 446 H ${CX - 9} Z`, LIGHT, 3) + [490, 530, 570].map((y) => `<circle cx="${CX}" cy="${y}" r="4.5" fill="${DEEP}"/>`).join(''),
      Z.OUTFIT_DETAIL,
      'accent',
    ),
  ],
  'top.none': (shape, female) => (female ? swimBand(shape, female) : [layer('', Z.OUTFIT, 'outfitSecondary')]),
};

function outfitPart(draw: OutfitDraw): Part2DAsset {
  const variants: Record<string, LayerDef[]> = {};
  for (const [bodyId, shape] of Object.entries(BODY_SHAPES)) variants[bodyId] = draw(shape, isFemale({ body: bodyId }));
  return { layers: draw(BODY_SHAPES['body.average']!, false), variantsBy: 'body', variants };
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
  'hat.capBack': {
    layers: [
      layer(
        fill('M 150 222 C 142 84 370 84 362 222 Q 256 178 150 222 Z') +
          fill('M 214 194 Q 256 140 298 194 Q 256 182 214 194 Z', DEEP) +
          ink('M 212 200 Q 256 186 300 200', LIGHT, 8) +
          mirrored(ink('M 206 132 Q 188 160 184 200', SHADE)) +
          `<circle cx="256" cy="132" r="8" fill="${LIGHT}" stroke="${LINE}" stroke-width="3"/>`,
        Z.HEAD_ACCESSORY,
        'accent',
      ),
    ],
  },
  'hat.sun': {
    layers: [
      layer(
        fill('M 60 214 Q 90 172 256 172 Q 422 172 452 214 Q 440 236 400 232 Q 256 196 112 232 Q 72 236 60 214 Z', LIGHT) +
          fill('M 164 200 C 166 80 200 78 256 84 C 312 78 346 80 348 200 Q 256 178 164 200 Z') +
          ink('M 184 130 Q 256 116 328 130', SHADE) +
          fill('M 164 200 L 166 166 Q 256 144 346 166 L 348 200 Q 256 178 164 200 Z', DEEP),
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
  'hat.flaps': {
    layers: [
      layer(
        fill('M 142 236 C 132 62 380 62 370 236 L 376 372 L 338 372 L 330 250 Q 256 200 182 250 L 174 372 L 136 372 Z') +
          mirrored(ink('M 160 200 Q 152 250 153 340', LIGHT, 6)) + ink('M 256 104 V 130', SHADE),
        Z.HEAD_ACCESSORY,
        'armor',
      ),
      layer(
        mirrored(`<path d="M 166 236 Q 180 226 190 240 L 186 372 H 168 Z" fill="#d9ccb0" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`) +
          `<path d="M 166 226 L 178 138 Q 256 106 334 138 L 346 226 Q 256 180 166 226 Z" fill="#d9ccb0" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>` +
          [200, 228, 256, 284, 312].map((x) => `<path d="M ${x} 150 q 4 8 0 16" fill="none" stroke="#b9a98a" stroke-width="4" stroke-linecap="round"/>`).join(''),
        Z.HEAD_ACCESSORY,
      ),
      layer(mirrored(fill('M 149 370 h 12 v 40 h -12 Z', BASE, 3)), Z.HEAD_ACCESSORY, 'straps'),
      layer(`<circle cx="256" cy="140" r="8" fill="${BASE}" stroke="${LINE}" stroke-width="3"/>`, Z.HEAD_ACCESSORY, 'accent'),
    ],
  },
  'hat.boonie': {
    layers: [
      layer(
        fill('M 84 228 Q 128 180 256 180 Q 384 180 428 228 Q 400 242 360 232 Q 256 206 152 232 Q 112 242 84 228 Z', LIGHT) +
          fill('M 160 206 C 158 120 172 92 196 86 Q 256 76 316 86 C 340 92 354 120 352 206 Q 256 180 160 206 Z') + ink('M 190 104 Q 256 92 322 104', SHADE) + ink('M 104 224 Q 168 196 256 196 Q 344 196 408 224', SHADE, 3),
        Z.HEAD_ACCESSORY,
        'armor',
      ),
      layer(fill('M 160 200 L 161 166 Q 256 142 351 166 L 352 200 Q 256 176 160 200 Z') + [196, 236, 276, 316].map((x) => ink(`M ${x} 158 v 24`, LIGHT, 5)).join(''), Z.HEAD_ACCESSORY, 'straps'),
      layer(fill('M 300 158 l 30 6 v 22 l -30 -6 Z', BASE, 3), Z.HEAD_ACCESSORY, 'accent'),
    ],
  },
  'glasses.goggles': {
    layers: [
      layer(mirrored(fill('M 150 252 L 180 250 V 284 L 152 282 Z')), Z.HEAD_ACCESSORY - 0.5, 'straps'),
      layer(
        `<path d="M 244 264 h 24 v 12 h -24 Z" fill="#8b8a84" stroke="${INK}" stroke-width="4"/>` + mirrored(`<ellipse cx="210" cy="269" rx="42" ry="36" fill="#8b8a84" stroke="${INK}" stroke-width="4"/>`),
        Z.HEAD_ACCESSORY - 0.5,
      ),
      layer(
        mirrored(`<ellipse cx="210" cy="269" rx="31" ry="26" fill="${BASE}" stroke="${LINE}" stroke-width="4"/>`) + [190, 282].map((x) => ink(`M ${x + 14} 252 L ${x} 280`, LIGHT, 7)).join(''),
        Z.HEAD_ACCESSORY - 0.5,
        'accent',
      ),
    ],
  },
  'mask.respirator': {
    layers: [
      layer(mirrored(fill('M 160 306 L 206 318 L 204 332 L 166 322 Z', BASE, 3)), Z.FACE_ACCESSORY + 0.5, 'straps'),
      layer(`<path d="M 256 296 C 288 298 316 314 320 330 C 316 358 288 382 256 382 C 224 382 196 358 192 330 C 196 314 224 298 256 296 Z" fill="#3a3b3e" stroke="${INK}" stroke-width="4"/>`, Z.FACE_ACCESSORY + 0.5),
      layer(mirrored(`<ellipse cx="204" cy="350" rx="23" ry="26" fill="${BASE}" stroke="${LINE}" stroke-width="4"/>`) + `<circle cx="256" cy="340" r="17" fill="${BASE}" stroke="${LINE}" stroke-width="4"/><circle cx="256" cy="340" r="8" fill="${DEEP}"/>`, Z.FACE_ACCESSORY + 0.5, 'armor'),
      layer(mirrored(`<ellipse cx="203" cy="351" rx="14" ry="17" fill="${BASE}" stroke="${LINE}" stroke-width="3"/>`), Z.FACE_ACCESSORY + 0.5, 'accent'),
    ],
  },
  'mask.gaiter': {
    layers: [
      layer(
        fill('M 158 310 Q 206 300 256 290 Q 306 300 354 310 Q 352 352 312 388 L 316 430 Q 256 456 196 430 L 200 388 Q 160 352 158 310 Z') +
          ink('M 162 322 Q 210 312 256 302 Q 302 312 350 322', SHADE, 3) + ink('M 204 386 Q 250 406 308 382') + ink('M 202 410 Q 262 418 312 404'),
        Z.FACE_ACCESSORY + 0.5,
        'accent',
      ),
    ],
  },
  'mask.bandana': {
    layers: [
      layer(
        fill('M 158 308 Q 206 300 256 290 Q 306 300 354 308 Q 352 336 340 348 L 256 440 L 172 348 Q 160 336 158 308 Z') + ink('M 182 346 L 256 424 L 330 346', LIGHT) + mirrored(ink('M 172 316 Q 206 322 226 346')),
        Z.FACE_ACCESSORY + 0.5,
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
    mask: { x: 146, y: 266, w: 220, h: 180 },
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
