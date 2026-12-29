import type { ShapeSliderDef } from '../../core';

const def = (group: string, id: string, label: string, extra: Partial<ShapeSliderDef> = {}): ShapeSliderDef => ({ id, label, group, ...extra });
const MESH = { looks: ['stylized', 'anime', 'three'] };
const HEAD = { looks: ['stylized', 'anime'] };
const FINE = { looks: ['stylized'] };

/**
 * Face sliders every character carries. The stylized look uses all of
 * them, the anime look the broad ones; the low-poly and 2D looks use the ones that list them, or have no `looks`.
 */
export const PLACEHOLDER_SHAPE: ShapeSliderDef[] = [
  def('Head', 'proportions', 'Proportions', { looks: ['three'] }),
  def('Head', 'faceWidth', 'Face width', MESH),
  def('Head', 'faceLength', 'Face length', HEAD),
  def('Head', 'fullness', 'Fullness', FINE),
  def('Head', 'forehead', 'Forehead', FINE),
  def('Head', 'ears', 'Ear size', HEAD),
  def('Head', 'age', 'Age', { min: 0, ...FINE }),
  def('Jaw and cheeks', 'jaw', 'Jaw width', MESH),
  def('Jaw and cheeks', 'jawSharp', 'Jaw angle', FINE),
  def('Jaw and cheeks', 'chinWidth', 'Chin width', HEAD),
  def('Jaw and cheeks', 'chinLength', 'Chin length', HEAD),
  def('Jaw and cheeks', 'chinForward', 'Chin forward', HEAD),
  def('Jaw and cheeks', 'cheekbones', 'Cheekbones', FINE),
  def('Jaw and cheeks', 'cheeks', 'Cheeks', FINE),
  def('Eyes and brows', 'eyeSize', 'Eye size'),
  def('Eyes and brows', 'eyeOpen', 'Eye openness', HEAD),
  def('Eyes and brows', 'eyeSpacing', 'Eye spacing'),
  def('Eyes and brows', 'eyeTilt', 'Eye tilt', HEAD),
  def('Eyes and brows', 'browHeight', 'Brow height'),
  def('Nose', 'noseWidth', 'Nose width', FINE),
  def('Nose', 'noseLength', 'Nose length', HEAD),
  def('Nose', 'noseDepth', 'Nose projection', HEAD),
  def('Nose', 'noseTip', 'Nose tip', FINE),
  def('Nose', 'noseBridge', 'Nose bridge', FINE),
  def('Mouth', 'mouthWidth', 'Mouth width'),
  def('Mouth', 'mouthHeight', 'Mouth height'),
  def('Mouth', 'lips', 'Lip fullness', FINE),
];
