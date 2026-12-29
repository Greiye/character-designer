/** Where everything is on the two textures, in pixels: [x, y, width, height]. */
export type Region = readonly [x: number, y: number, w: number, h: number];

export const BODY_SIZE = 512;
export const HAIR_SIZE = 256;

export const BODY = {
  face: [0, 0, 256, 232],
  /** Half of the torso, from the middle of the front (left edge) to the middle of the back. */
  torso: [256, 0, 256, 232],
  /** Around the arm from the top, over the front; shoulder at the top edge, wrist at the bottom. */
  arm: [0, 232, 128, 280],
  hand: [128, 232, 64, 96],
  pouch: [128, 328, 64, 56],
  ribbon: [128, 384, 64, 64],
  sole: [128, 448, 32, 64],
  horn: [160, 448, 32, 64],
  /** Around the leg from the front, over the outside. */
  leg: [192, 232, 160, 280],
  foot: [352, 232, 96, 80],
  neck: [448, 232, 64, 80],
  /** One panel of a skirt or coat tails, front edge on the left. */
  skirt: [352, 312, 160, 120],
  /** Whatever lies around the neck: scarf, hood or collar. */
  scarf: [352, 432, 104, 80],
  tail: [456, 432, 56, 80],
} as const satisfies Record<string, Region>;

export const HAIR = {
  /** Crown at the top edge, hairline at the bottom. */
  cap: [0, 0, 256, 112],
  tail: [0, 112, 112, 144],
  /** Loose locks with see-through edges. */
  locks: [112, 112, 144, 144],
} as const satisfies Record<string, Region>;

/** The apron: heights of its edges and half its width, in centimeters. */
export const APRON = { top: 137, hem: 53, half: 20 } as const;
/** It lies on its side where skirts are painted, and shares the place with one. */
const [SX, SY, SW, SH] = BODY.skirt;
const SHARE = 60;
export const apronRegion = (skirt: boolean): Region => (skirt ? [SX + SHARE, SY, SW - SHARE, SH] : BODY.skirt);
export const skirtRegion = (apron: boolean): Region => (apron ? [SX, SY, SHARE, SH] : BODY.skirt);

/** Pixels per centimeter on the face, and the height of the region's top edge. */
export const FACE_SCALE = 9;
export const FACE_TOP = 181;
/** Middle of the ears, pixels from the middle of the face. */
export const EAR_X = 100;

const along = ([from, to]: readonly [number, number], h: number) => (at: number) => ((at - from) / (to - from)) * h;
/** Heights and lengths (centimeters) the strips cover, so painting can use body measures. */
export const TORSO_SPAN = [149, 82] as const;
export const ARM_SPAN = [-5, 53] as const;
export const LEG_SPAN = [93, 7] as const;
/** The strips' rows, pixels from their top edge: by height on the torso and leg, by distance from the shoulder on the arm. */
export const torsoY = along(TORSO_SPAN, BODY.torso[3]);
export const armY = along(ARM_SPAN, BODY.arm[3]);
export const legY = along(LEG_SPAN, BODY.leg[3]);
