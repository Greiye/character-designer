import type { IconShot } from '../../core/icons';
import type { SlotId } from '../../core/types';

const WHO = ['race', 'heritage', 'body'];
const FACE = ['eyes', 'brows', 'mouth'];
const HEAD = [...WHO, ...FACE, 'hair'];
/** Bangs would hide the brows, and long hair the ears. */
const SHORN = { hair: 'hair.buzz' };
const DRESSED = [...WHO, 'top', 'bottom', 'shoes'];

/** How the 3D looks picture the options of each slot. */
export const OPTION_SHOTS: Record<SlotId, IconShot> = {
  race: { at: 'head', size: 2.3, unit: 'head', turn: 20, keep: HEAD },
  heritage: { at: 'head', size: 2.3, unit: 'head', turn: 20, keep: HEAD },
  body: { at: 'hips', size: 0.9, unit: 'body', up: 0.15, keep: [...DRESSED, ...HEAD] },

  hair: { at: 'head', size: 2.8, unit: 'head', up: -0.1, turn: 24, keep: HEAD },
  beard: { at: 'head', size: 1.6, unit: 'head', up: -0.45, turn: 20, keep: HEAD },
  eyes: { at: 'eyes', size: 0.85, unit: 'head', up: 0.08, keep: [...WHO, ...FACE], wear: SHORN },
  brows: { at: 'eyes', size: 0.85, unit: 'head', up: 0.18, keep: [...WHO, ...FACE], wear: SHORN },
  mouth: { at: 'eyes', size: 0.6, unit: 'head', up: -0.38, keep: [...WHO, ...FACE], wear: SHORN },

  top: { at: 'chest', size: 0.5, unit: 'body', keep: DRESSED },
  bottom: { at: 'hips', size: 0.65, unit: 'body', up: -0.26, turn: 15, keep: DRESSED },
  shoes: { at: 'leftFoot', size: 0.24, unit: 'body', up: 0.02, turn: 40, above: 15, keep: WHO, wear: { bottom: null } },
  gloves: { at: 'leftHand', size: 0.18, unit: 'body', turn: 50, keep: DRESSED },

  chest: { at: 'chest', size: 0.5, unit: 'body', turn: 15, keep: DRESSED },
  shoulders: { at: 'chest', size: 0.45, unit: 'body', turn: 20, keep: DRESSED },
  arms: { at: 'leftLowerArm', size: 0.36, unit: 'body', up: -0.06, turn: 70, keep: DRESSED },
  belt: { at: 'hips', size: 0.35, unit: 'body', turn: 20, keep: DRESSED },
  legs: { at: 'leftLowerLeg', size: 0.4, unit: 'body', turn: 25, keep: DRESSED },
  back: { at: 'chest', size: 0.6, unit: 'body', turn: 145, keep: DRESSED },

  hat: { at: 'head', size: 3.1, unit: 'head', up: 0.4, turn: 24, keep: HEAD },
  glasses: { at: 'head', size: 1.8, unit: 'head', turn: 20, keep: HEAD },
  mask: { at: 'head', size: 2, unit: 'head', up: -0.25, turn: 24, keep: HEAD },
  earrings: { at: 'earL', size: 1, unit: 'head', up: -0.15, turn: 65, keep: [...WHO, ...FACE], wear: SHORN },
  neck: { at: 'neck', size: 1.9, unit: 'head', up: -0.45, turn: 10, keep: [...WHO, ...FACE, 'top'] },
};
