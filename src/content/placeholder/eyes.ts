import type { ShapeData } from '../../core';

/** The fine eye sliders as every look can show them, whatever its eyes are made of. */
export interface EyeCarry {
  /** Times wider and higher. */
  wide: number;
  high: number;
  /** Outer corner up, in the units of the eye tilt slider. */
  tilt: number;
  /** The whole eye up, -1 to 1. */
  lift: number;
  /** Times larger iris. */
  iris: number;
}

/**
 * The anime look draws each fine slider as it is. The other looks have simpler
 * eyes, so lids, corners and droop turn into the eye's height and slant there:
 * a character keeps its gaze in all of them.
 */
export function carryEyes(shape: ShapeData | undefined): EyeCarry {
  const s = (id: string) => shape?.[id] ?? 0;
  return {
    wide: 1 + 0.22 * s('eyeWidth'),
    high: (1 + 0.28 * s('eyeHeight')) * (1 - 0.45 * s('upperLid')) * (1 - 0.25 * s('lowerLid')) * (1 - 0.12 * s('upperFlat') - 0.08 * s('lowerFlat')),
    tilt: 0.6 * (s('outerCorner') - s('innerCorner')) - 0.7 * s('eyeDroop'),
    lift: s('eyeLift'),
    iris: 1 + 0.3 * s('irisSize'),
  };
}
