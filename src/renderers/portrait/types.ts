import type { Viseme } from '../../core/animator';
import type { CharacterData, PartId, SlotId } from '../../core/types';

/** One moment of a moving portrait. Lengths are in the art's own units. */
export interface PortraitFrame<Pose = unknown> {
  face: Pose;
  /** 0 open to 1 shut. */
  blink: number;
  /** Where the eyes look, -1 to 1. */
  lookX: number;
  lookY: number;
  /** Chest, 0 out to 1 in. */
  breath: number;
  /** Head: lean in radians, turn -1 to 1, up and down. */
  tilt: number;
  turn: number;
  nod: number;
  /** Hair pushed sideways, more of it at the tips, and the ripple in it. */
  hair: number;
  hairTip: number;
  wave: number;
  /** Seconds, for the ripple. */
  clock: number;
}

/** The square of the drawing that shows a slot's options, and what the character wears in it (see `IconShot`). */
export interface PortraitCrop {
  x: number;
  y: number;
  size: number;
  keep: readonly SlotId[];
  wear?: Readonly<Record<SlotId, PartId | null>>;
}

/** What a portrait style provides: how faces look and how a frame is drawn. */
export interface PortraitArt<Pose = unknown> {
  size: { width: number; height: number };
  /** The face for an expression, with a talking mouth on top. */
  facePose(character: CharacterData, expression: string, viseme: Viseme | null): Pose;
  /** `a` moved toward `b` by `t`. */
  mixPose(a: Pose, b: Pose, t: number): Pose;
  draw(ctx: CanvasRenderingContext2D, character: CharacterData, frame: PortraitFrame<Pose>): void;
  /** Icons of the options it can draw. */
  icons?: Record<SlotId, PortraitCrop>;
}
