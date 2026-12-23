import type { ShapeSliderDef } from '../../core';

const def = (group: string, id: string, label: string, extra: Partial<ShapeSliderDef> = {}): ShapeSliderDef => ({ id, label, group, ...extra });
const MESH = { looks: ['realistic', 'three'] };
const REAL = { looks: ['realistic'] };

/**
 * Face sliders every character carries. The realistic look uses all of
 * them; the low-poly and 2D looks use the ones that list them, or have no `looks`.
 */
export const PLACEHOLDER_SHAPE: ShapeSliderDef[] = [
  def('Head', 'faceWidth', 'Face width', MESH),
  def('Head', 'faceLength', 'Face length', REAL),
  def('Head', 'fullness', 'Fullness', REAL),
  def('Head', 'forehead', 'Forehead', REAL),
  def('Head', 'ears', 'Ear size', REAL),
  def('Head', 'age', 'Age', { min: 0, ...REAL }),
  def('Jaw and cheeks', 'jaw', 'Jaw width', MESH),
  def('Jaw and cheeks', 'jawSharp', 'Jaw angle', REAL),
  def('Jaw and cheeks', 'chinWidth', 'Chin width', REAL),
  def('Jaw and cheeks', 'chinLength', 'Chin length', REAL),
  def('Jaw and cheeks', 'chinForward', 'Chin forward', REAL),
  def('Jaw and cheeks', 'cheekbones', 'Cheekbones', REAL),
  def('Jaw and cheeks', 'cheeks', 'Cheeks', REAL),
  def('Eyes and brows', 'eyeSize', 'Eye size'),
  def('Eyes and brows', 'eyeOpen', 'Eye openness', REAL),
  def('Eyes and brows', 'eyeSpacing', 'Eye spacing'),
  def('Eyes and brows', 'eyeTilt', 'Eye tilt', REAL),
  def('Eyes and brows', 'browHeight', 'Brow height'),
  def('Nose', 'noseWidth', 'Nose width', REAL),
  def('Nose', 'noseLength', 'Nose length', REAL),
  def('Nose', 'noseDepth', 'Nose projection', REAL),
  def('Nose', 'noseTip', 'Nose tip', REAL),
  def('Nose', 'noseBridge', 'Nose bridge', REAL),
  def('Mouth', 'mouthWidth', 'Mouth width'),
  def('Mouth', 'mouthHeight', 'Mouth height'),
  def('Mouth', 'lips', 'Lip fullness', REAL),
];
