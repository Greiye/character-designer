/**
 * Portraits: an anime bust drawn in code from the character's own parts and
 * colors. `drawPortrait` is one frame; `PortraitRenderer` moves it.
 */
import type { CharacterData } from '../../core/types';
import { OPTION_SHOTS } from '../placeholder/icons';
import type { PortraitArt, PortraitCrop, PortraitFrame } from '../../renderers/portrait/types';
import { withRaceShape } from '../placeholder/races';
import { bodyLook, drawBody } from './body';
import { drawArmor, drawBackItem, drawTop } from './clothes';
import { drawEarrings, drawGlasses, drawHat, drawNeckwear } from './extras';
import { castHair, drawHairBack, drawHairFront, drawHairTies } from './hair';
import { drawBeard, drawBlush, drawBrows, drawEars, drawEyes, drawHead, drawMouth, drawNose, drawRacePieces, facePose, mixPose, type FacePose } from './face';
import { CX, PORTRAIT_SIZE, type Ctx } from './kit';

export { facePose, mixPose, type FacePose } from './face';
export { PORTRAIT_SIZE } from './kit';
export { PORTRAIT_HAIR } from './hair';

/** The body art sits a little low for the neck; this lifts it. */
const LIFT = 16;
/** The neck joint the head turns around. */
const PIVOT = 540;

export function drawPortrait(ctx: Ctx, character: CharacterData, f: PortraitFrame<FacePose>): void {
  const c = withRaceShape(character);
  const body = bodyLook(c);
  const hair = { x: f.hair, tip: f.hairTip, wave: f.wave, clock: f.clock };
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const part = (draw: () => void) => {
    ctx.save();
    draw();
    ctx.restore();
  };
  /** The chest rises from the bottom edge, so the crop never shows a gap. */
  const breathing = () => {
    ctx.translate(CX, PORTRAIT_SIZE.height);
    ctx.scale(1 + 0.004 * f.breath, 1 + 0.009 * f.breath);
    ctx.translate(-CX, -PORTRAIT_SIZE.height - LIFT);
  };
  /** Follows the head; `depth` slides nearer layers further when it turns. */
  const onHead = (depth: number) => {
    ctx.translate(CX, PIVOT - (PORTRAIT_SIZE.height - PIVOT) * 0.009 * f.breath);
    ctx.rotate(f.tilt);
    ctx.translate(-CX + f.turn * depth, -PIVOT + f.nod);
  };

  part(() => { breathing(); drawBackItem(ctx, c, body); });
  part(() => { onHead(-5); drawHairBack(ctx, c, hair); });
  part(() => {
    breathing();
    drawBody(ctx, c, body);
    drawTop(ctx, c, body);
    drawArmor(ctx, c, body);
    drawNeckwear(ctx, c, body, hair);
  });
  part(() => { onHead(-2); drawEars(ctx, c); drawEarrings(ctx, c, hair); });
  part(() => { onHead(3); drawHead(ctx, c, body, (color) => castHair(ctx, c, hair, color)); drawBeard(ctx, c, body); });
  const eyes = { face: f.face, blink: f.blink, lookX: f.lookX, lookY: f.lookY };
  part(() => {
    onHead(9);
    drawBlush(ctx, c, f.face.blush * (1 - 0.7 * Math.min(1, body.masc)));
    drawNose(ctx, c, body);
    drawMouth(ctx, c, body, f.face);
    drawRacePieces(ctx, c, false);
    drawEyes(ctx, c, body, eyes);
    drawBrows(ctx, c, body, f.face);
    drawGlasses(ctx, c);
  });
  part(() => { onHead(6); drawHairTies(ctx, c); drawHairFront(ctx, c, hair); });
  // Brows show faintly through the bangs, the way anime portraits draw them.
  part(() => { onHead(9); ctx.globalAlpha = 0.35; drawBrows(ctx, c, body, f.face); });
  part(() => { onHead(5); drawRacePieces(ctx, c, true); drawHat(ctx, c); });
  ctx.restore();
}

/** Squares of the bust: left edge, top edge, size. What is below the bust has no picture here. */
const CROPS: Record<string, [number, number, number]> = {
  race: [90, 40, 720],
  heritage: [150, 40, 600],
  hair: [150, 40, 600],
  beard: [275, 270, 350],
  eyes: [310, 230, 280],
  brows: [310, 200, 280],
  mouth: [350, 345, 200],
  top: [110, 320, 640],
  chest: [110, 320, 640],
  shoulders: [70, 260, 700],
  back: [110, 320, 640],
  body: [0, 60, 900],
  hat: [120, 0, 660],
  glasses: [250, 180, 400],
  earrings: [510, 320, 200],
  neck: [250, 470, 400],
};
const icons = Object.fromEntries(
  Object.entries(CROPS).map(([slot, [x, y, size]]): [string, PortraitCrop] => [slot, { x, y, size, keep: OPTION_SHOTS[slot]!.keep, wear: OPTION_SHOTS[slot]!.wear }]),
);

export const portraitArt: PortraitArt<FacePose> = { size: PORTRAIT_SIZE, facePose, mixPose, draw: drawPortrait, icons };
