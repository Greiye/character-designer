import type { Viseme } from '../../core/animator';
import type { PortraitFinish } from '../../core/options';
import type { CharacterData, PartId, SlotId } from '../../core/types';

/** Radians the head turns on the shoulders at `turn` 1. */
export const TURN = 0.15;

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
  /** The whole figure turned, in radians: 0 faces the viewer, a quarter turn faces right, half a turn faces away. */
  yaw?: number;
  /** Head looking down (positive) or up, as how far near points slide against far ones. */
  pitch?: number;
  /** Head on the shoulders: lean in radians, turn (1 is a small idle turn of `TURN`, more is allowed), up and down. */
  tilt: number;
  turn: number;
  nod: number;
  /** Hair pushed sideways, more of it at the tips, and the ripple in it. */
  hair: number;
  hairTip: number;
  wave: number;
  /** Sideways push on the fringe (without it, the fringe moves like the rest), and hair tips up and down. */
  fringe?: number;
  bob?: number;
  /** Lean of the whole bust in radians, and how far the shoulders turned after the head. */
  sway?: number;
  follow?: number;
  /** What still swings after the lids moved, about -1 to 1: the iris (squashed when positive) and the lash ends (down when positive). */
  iris?: number;
  lash?: number;
  /** Lights on the eyes, off their place, in the art's units. */
  sparkX?: number;
  sparkY?: number;
  /** Flat cel tones (default) or soft glossy shading. */
  finish?: PortraitFinish;
  /** How far the tips lag behind a turn, in radians around the head. */
  spin?: number;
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
