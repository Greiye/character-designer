import type { ShapeSliderDef } from '../../core';

const def = (group: string, id: string, label: string, extra: Partial<ShapeSliderDef> = {}): ShapeSliderDef => ({ id, label, group, ...extra });
const MESH = { looks: ['stylized', 'anime', 'three', '2d'] };
const HEAD = { looks: ['stylized', 'anime'] };
const PORTRAIT = { looks: [...HEAD.looks, 'portrait'] };
const FINE = { looks: ['stylized'] };
const BODY = { category: 'body', looks: ['stylized', 'anime', 'three', 'psx', '2d'] };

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
  def('Eyes and brows', 'eyeSize', 'Eye size'),
  def('Eyes and brows', 'eyeOpen', 'Eye openness', PORTRAIT),
  def('Eyes and brows', 'eyeSpacing', 'Eye spacing'),
  def('Eyes and brows', 'eyeTilt', 'Eye tilt', PORTRAIT),
  def('Eyes and brows', 'browHeight', 'Brow height'),
  def('Nose', 'noseWidth', 'Nose width', FINE),
  def('Nose', 'noseLength', 'Nose length', PORTRAIT),
  def('Nose', 'noseDepth', 'Nose projection', HEAD),
  def('Nose', 'noseTip', 'Nose tip', FINE),
  def('Nose', 'noseBridge', 'Nose bridge', FINE),
  def('Mouth', 'mouthWidth', 'Mouth width'),
  def('Mouth', 'mouthHeight', 'Mouth height'),
  def('Mouth', 'lips', 'Lip fullness', FINE),
  // Proportions, on top of the build (bodies.ts).
  def('Proportions', 'height', 'Height', BODY),
  def('Proportions', 'shoulders', 'Shoulders', BODY),
  def('Proportions', 'waist', 'Waist', BODY),
  def('Proportions', 'hips', 'Hips', BODY),
  def('Proportions', 'armLength', 'Arm length', BODY),
  def('Proportions', 'armSize', 'Arm size', BODY),
  def('Proportions', 'legLength', 'Leg length', BODY),
  def('Proportions', 'legSize', 'Leg size', BODY),
];
