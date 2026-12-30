// Three-free entry: registry, 2D art, face decals, stats. The 3D pack is in
// `./three` so 2D-only projects never pull in three.js.
export { placeholderRegistry } from './registry';
export { placeholderPack2D, CANVAS as PLACEHOLDER_CANVAS } from './art2d';
export { placeholderPersonality } from './personality';
export { placeholderStats } from './stats';
export { PLACEHOLDER_CHARACTERS, aliceChan } from './characters';
export { PLACEHOLDER_POSES } from './poses';
export { PLACEHOLDER_SHAPE } from './shape';
export { PLACEHOLDER_SKIN, drawDesign as drawSkinDesign, drawFaceSkin, type FaceFit } from '../skin';
export { PLACEHOLDER_EXPRESSIONS, FACE_LAYOUT, drawFace, faceThumbnails, type DrawFaceOptions, type FaceLayout, type FaceStyle } from './face';
