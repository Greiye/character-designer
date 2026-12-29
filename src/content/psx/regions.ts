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
  sole: [128, 448, 64, 64],
  /** Around the leg from the front, over the outside. */
  leg: [192, 232, 160, 280],
  foot: [352, 232, 96, 80],
  neck: [448, 232, 64, 80],
  /** One panel of the skirt, front edge on the left. */
  skirt: [352, 312, 160, 120],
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

/** Pixels per centimeter on the face, and the height of the region's top edge. */
export const FACE_SCALE = 9;
export const FACE_TOP = 181;
/** Middle of the ears, pixels from the middle of the face. */
export const EAR_X = 100;

/** Heights and lengths (centimeters) the strips cover, so painting can use body measures. */
export const TORSO_SPAN = [149, 82] as const;
export const ARM_SPAN = [-5, 53] as const;
export const LEG_SPAN = [93, 7] as const;
