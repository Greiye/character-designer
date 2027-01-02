import type { ShapePresetDef, ShapeSliderDef } from '../../core';

const def = (group: string, id: string, label: string, extra: Partial<ShapeSliderDef> = {}): ShapeSliderDef => ({ id, label, group, ...extra });
const MESH = { looks: ['stylized', 'anime', 'three', '2d'] };
const HEAD = { looks: ['stylized', 'anime'] };
const PORTRAIT = { looks: [...HEAD.looks, 'portrait'] };
const EYES = { slot: 'eyes' };
const MOUTH = { slot: 'mouth' };
const FINE = { looks: ['stylized'] };
const FRAME = { category: 'body', looks: ['low-anime'] };
const BODY = { category: 'body', looks: ['stylized', 'anime', 'three', 'low-anime', 'psx', '2d'] };

/**
 * Face and body sliders every character carries. Those with a `category` show on that tab, the rest on the face shape tab. The stylized look uses all of
 * them, the anime look the broad ones; the low-poly look and the 2D sprites drawn from it use the ones that list them, or have no `looks`.
 */
export const PLACEHOLDER_SHAPE: ShapeSliderDef[] = [
  def('Head', 'proportions', 'Proportions', { looks: ['three', '2d'] }),
  def('Head', 'faceWidth', 'Face width', { looks: [...MESH.looks, 'portrait'] }),
  def('Head', 'faceLength', 'Face length', HEAD),
  def('Head', 'fullness', 'Fullness', FINE),
  def('Head', 'forehead', 'Forehead', FINE),
  def('Head', 'ears', 'Ear size', HEAD),
  def('Head', 'age', 'Age', { min: 0, ...FINE }),
  def('Jaw and cheeks', 'jaw', 'Jaw width', { looks: [...MESH.looks, 'portrait'] }),
  def('Jaw and cheeks', 'jawSharp', 'Jaw angle', FINE),
  def('Jaw and cheeks', 'chinWidth', 'Chin width', PORTRAIT),
  def('Jaw and cheeks', 'chinLength', 'Chin length', PORTRAIT),
  def('Jaw and cheeks', 'chinForward', 'Chin forward', HEAD),
  def('Jaw and cheeks', 'cheekbones', 'Cheekbones', FINE),
  def('Jaw and cheeks', 'cheeks', 'Cheeks', FINE),
  def('Eyes and brows', 'eyeSize', 'Eye size', EYES),
  def('Eyes and brows', 'eyeOpen', 'Eye openness', { ...EYES, ...PORTRAIT }),
  def('Eyes and brows', 'eyeSpacing', 'Eye spacing', EYES),
  def('Eyes and brows', 'eyeTilt', 'Eye tilt', { ...EYES, ...PORTRAIT }),
  def('Eyes and brows', 'eyeWidth', 'Eye width', EYES),
  def('Eyes and brows', 'eyeHeight', 'Eye height', EYES),
  def('Eyes and brows', 'eyeLift', 'Eye position', { ...EYES, looks: ['anime', 'three', 'low-anime', 'psx', 'portrait', '2d'] }),
  def('Eyes and brows', 'innerCorner', 'Inner corner', EYES),
  def('Eyes and brows', 'outerCorner', 'Outer corner', EYES),
  def('Eyes and brows', 'eyeDroop', 'Droop', { ...EYES, min: 0 }),
  def('Eyes and brows', 'upperLid', 'Lower the upper lid', { ...EYES, min: 0 }),
  def('Eyes and brows', 'lowerLid', 'Raise the lower lid', { ...EYES, min: 0 }),
  def('Eyes and brows', 'upperFlat', 'Straighten the upper lid', { ...EYES, min: 0 }),
  def('Eyes and brows', 'lowerFlat', 'Straighten the lower lid', { ...EYES, min: 0 }),
  def('Eyes and brows', 'irisSize', 'Iris size', { ...EYES, looks: ['anime', 'portrait'] }),
  def('Eyes and brows', 'browHeight', 'Brow height', { slot: 'brows' }),
  def('Nose', 'noseWidth', 'Nose width', FINE),
  def('Nose', 'noseLength', 'Nose length', PORTRAIT),
  def('Nose', 'noseDepth', 'Nose projection', HEAD),
  def('Nose', 'noseTip', 'Nose tip', FINE),
  def('Nose', 'noseBridge', 'Nose bridge', FINE),
  def('Mouth', 'mouthWidth', 'Mouth width', MOUTH),
  def('Mouth', 'mouthHeight', 'Mouth height', MOUTH),
  def('Mouth', 'lips', 'Lip fullness', { ...MOUTH, ...FINE }),
  // Proportions, on top of the build (bodies.ts).
  def('Proportions', 'height', 'Height', BODY),
  def('Proportions', 'shoulders', 'Shoulders', BODY),
  def('Proportions', 'waist', 'Waist', BODY),
  def('Proportions', 'hips', 'Hips', BODY),
  def('Proportions', 'armLength', 'Arm length', BODY),
  def('Proportions', 'armSize', 'Arm size', BODY),
  def('Proportions', 'legLength', 'Leg length', BODY),
  def('Proportions', 'legSize', 'Leg size', BODY),
  // The frame's soft parts and thighs (content/frame).
  def('Proportions', 'bust', 'Bust', FRAME),
  def('Proportions', 'glutes', 'Glutes', FRAME),
  def('Proportions', 'thighs', 'Thighs', FRAME),
];

const preset = (group: string, label: string, values: Record<string, number>): ShapePresetDef => ({ group, label, values });

/**
 * A whole face, measured on the swimmer that Mike picked for women: wide-set
 * large eyes, high brows, a short narrow nose and a small full mouth over a
 * soft, tapering jaw.
 */
export const SWIMMER_FACE = { faceWidth: 0.3, faceLength: -0.5, fullness: 0.4, jaw: -0.5, jawSharp: -0.4, chinWidth: -0.4, chinLength: -0.15, cheekbones: 0.2, eyeSize: 0.6, eyeOpen: 0.35, eyeSpacing: 0.5, eyeWidth: 0.1, browHeight: 0.5, noseWidth: -0.8, noseLength: -0.2, noseDepth: -0.4, noseBridge: -0.3, mouthWidth: -0.8, lips: 0.6 };

/** One-tap settings for parts of the face that have sliders but no tiles. */
export const PLACEHOLDER_SHAPE_PRESETS: ShapePresetDef[] = [
  preset('Head', 'Swimmer (whole face)', SWIMMER_FACE),
  preset('Head', 'Round', { faceWidth: 0.5, faceLength: -0.4, fullness: 0.5 }),
  preset('Head', 'Long', { faceWidth: -0.35, faceLength: 0.6 }),
  preset('Head', 'Slim', { faceWidth: -0.5, fullness: -0.4 }),
  preset('Head', 'Broad', { faceWidth: 0.6, forehead: 0.2 }),
  preset('Head', 'Youthful', { faceWidth: 0.2, faceLength: -0.5, forehead: 0.4, fullness: 0.4 }),
  preset('Jaw and cheeks', 'Pointed', { jaw: -0.5, chinWidth: -0.6, chinLength: 0.3 }),
  preset('Jaw and cheeks', 'Soft', { jaw: -0.2, jawSharp: -0.5, chinLength: -0.3, cheeks: 0.4 }),
  preset('Jaw and cheeks', 'Square', { jaw: 0.6, jawSharp: 0.6, chinWidth: 0.6 }),
  preset('Jaw and cheeks', 'Strong chin', { jaw: 0.2, chinWidth: 0.3, chinLength: 0.5, chinForward: 0.6 }),
  preset('Jaw and cheeks', 'High cheekbones', { jaw: -0.3, cheekbones: 0.8, cheeks: -0.4 }),
  preset('Nose', 'Button', { noseWidth: -0.2, noseLength: -0.6, noseDepth: -0.4, noseTip: 0.5 }),
  preset('Nose', 'Long', { noseLength: 0.7, noseDepth: 0.4 }),
  preset('Nose', 'Broad', { noseWidth: 0.7, noseBridge: -0.3 }),
  preset('Nose', 'Narrow', { noseWidth: -0.6, noseBridge: 0.4 }),
  preset('Nose', 'Prominent', { noseLength: 0.3, noseDepth: 0.8, noseBridge: 0.6 }),
];
