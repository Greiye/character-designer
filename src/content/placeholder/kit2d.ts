/** Shared drawing kit for the placeholder 2D art: canvas, grayscale ramp and the body outlines clothes follow. */
import type { LayerDef } from '../../renderers/layered2d/types';

export const CANVAS = { width: 512, height: 768 } as const;
export const CX = CANVAS.width / 2;

// Grayscale ramp for tintable art.
export const BASE = '#ffffff';
export const LIGHT = '#e4e4e4';
export const SHADE = '#c4c4c4';
export const DEEP = '#999999';
export const LINE = '#4d4d4d';
// Untinted line color.
export const INK = '#2a2024';

function svg(body: string): string {
  const markup =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS.width}" height="${CANVAS.height}" ` +
    `viewBox="0 0 ${CANVAS.width} ${CANVAS.height}">${body}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
}

/** `body`, drawn on the left of the picture, moved to the right. */
export const flipped = (body: string): string => `<g transform="translate(${CANVAS.width} 0) scale(-1 1)">${body}</g>`;

/** Draws `body` on the left and mirrored on the right. */
export function mirrored(body: string): string {
  return `<g>${body}</g>${flipped(body)}`;
}

export const layer = (body: string, z: number, tint: string | null = null, piece?: string): LayerDef => ({ src: svg(body), z, tint, ...(piece ? { piece } : {}) });

/** A layer for each side. The character faces us, so its right is on the left of the picture, where `body` is drawn. */
export const pair = (body: string, z: number, tint: string, pieces: string): LayerDef[] => [
  layer(body, z, tint, `${pieces}.right`),
  layer(flipped(body), z, tint, `${pieces}.left`),
];

export interface BodyShape {
  /** Half the shoulder width. */
  sw: number;
  /** Half the neck width. */
  nw: number;
  /** How far the sides stand out past the shoulders at chest, waist and bottom edge (default FLARE). */
  sides?: readonly [number, number, number];
}

export const FLARE = [14, 20, 24] as const;

export const BODY_SHAPES: Record<string, BodyShape> = {
  'body.slim': { sw: 118, nw: 24 },
  'body.average': { sw: 146, nw: 28 },
  'body.broad': { sw: 180, nw: 34 },
  'body.athletic': { sw: 162, nw: 32, sides: [12, 6, 8] },
  'body.heavy': { sw: 172, nw: 34, sides: [22, 40, 40] },
  'body.female': { sw: 126, nw: 24, sides: [4, -10, -6] },
  'body.female-slim': { sw: 114, nw: 22, sides: [2, -12, -8] },
  'body.female-athletic': { sw: 136, nw: 26, sides: [4, -11, -9] },
  'body.female-broad': { sw: 144, nw: 27, sides: [8, 0, 6] },
  'body.female-heavy': { sw: 148, nw: 29, sides: [16, 26, 32] },
  'body.female-hourglass': { sw: 130, nw: 24, sides: [3, -18, -10] },
  'body.female-swimmer': { sw: 134, nw: 24, sides: [8, -16, 2] },
  'body.female-kori': { sw: 124, nw: 22, sides: [1, -14, -14] },
};

/** Shoulders and chest, from the neck base down to the bottom edge. `grow` widens it for clothes. */
export function torsoPath({ sw, nw, sides = FLARE }: BodyShape, grow = 0, neckY = 400, dipY = neckY): string {
  const l = CX - nw - grow;
  const r = CX + nw + grow;
  const sl = CX - sw - grow;
  const sr = CX + sw + grow;
  const [chest, waist, hem] = sides;
  return (
    `M ${l} ${neckY} C ${l - 30} ${neckY + 12} ${sl + 18} ${neckY + 18} ${sl - 2} 448 ` +
    `C ${sl - chest} 500 ${sl - waist} 640 ${sl - hem} 768 L ${sr + hem} 768 ` +
    `C ${sr + waist} 640 ${sr + chest} 500 ${sr + 2} 448 C ${sr - 18} ${neckY + 18} ${r + 30} ${neckY + 12} ${r} ${neckY} ` +
    `Q ${CX} ${dipY} ${l} ${neckY} Z`
  );
}
