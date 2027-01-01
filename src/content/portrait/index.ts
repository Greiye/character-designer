/**
 * Portraits: an anime bust drawn in code from the character's own parts and
 * colors, from any side (see `space.ts`). `drawPortrait` is one frame; `PortraitRenderer` moves it.
 */
import type { CharacterData } from '../../core/types';
import { OPTION_SHOTS } from '../placeholder/icons';
import { TURN, type PortraitArt, type PortraitCrop, type PortraitFrame } from '../../renderers/portrait/types';
import { raceOf, withRaceShape } from '../placeholder/races';
import { HEM, bodyLook, drawBody, drawNape } from './body';
import { drawArmor, drawBackItem, drawTop } from './clothes';
import { drawEarrings, drawGlasses, drawHat, drawNeckwear } from './extras';
import { castHair, drawHairBack, drawHairFront, drawHairTies } from './hair';
import { drawBeard, drawBlush, drawBrows, drawEars, drawEyes, drawHead, drawMouth, drawNose, drawRacePieces, headOutline, facePose, fitFarEye, mixPose, seeFace, seeHead, type FacePose } from './face';
import { drawGaiterNeck, drawLenses, drawMask } from './scavenger';
import { drawFaceDetails, drawNapeSkin } from './skin';
import { CX, PORTRAIT_SIZE, inside, poly, type Ctx } from './kit';
import { onto, viewAt } from './space';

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
  const painted = f.finish === 'painted';
  const hair = { x: f.hair, tip: f.hairTip, fringe: f.fringe, bob: f.bob, wave: f.wave, clock: f.clock, spin: f.spin ?? 0, painted };
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (f.sway) {
    // The whole bust leans from below the picture.
    ctx.translate(CX, HEM);
    ctx.rotate(f.sway);
    ctx.translate(-CX, -HEM);
  }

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
  const onHead = () => {
    ctx.translate(CX, PIVOT - (PORTRAIT_SIZE.height - PIVOT) * 0.009 * f.breath);
    ctx.rotate(f.tilt);
    ctx.translate(-CX, -PIVOT + f.nod);
  };
  const head = (draw: () => void) => part(() => { onHead(); draw(); });
  const trunk = (draw: () => void) => part(() => { breathing(); draw(); });

  const yaw = f.yaw ?? 0;
  // The shoulders follow the head a little.
  const at = viewAt(yaw + (f.follow ?? 0));
  const view = viewAt(yaw + f.turn * TURN, f.pitch ?? 0);
  const packBehind = at.cos > -0.15;
  const calm = seeFace(c, body, view);
  const edge = seeHead(c, body, view, Math.round(11 * Math.max(0, view.cos) ** 8) - 2);
  const far = fitFarEye(c, calm, edge);

  if (packBehind) trunk(() => drawBackItem(ctx, c, body, at));
  head(() => {
    drawRacePieces(ctx, c, view, true, false);
    drawHairTies(ctx, c, view, false);
    drawHairBack(ctx, c, hair, view);
  });
  trunk(() => {
    drawBody(ctx, c, body, at, painted);
    drawGaiterNeck(ctx, c, body, at);
    drawTop(ctx, c, body, at);
    drawArmor(ctx, c, body, at);
    drawNeckwear(ctx, c, body, hair, at);
  });
  head(() => {
    drawEars(ctx, c, view, false);
    drawEarrings(ctx, c, hair, view, false);
    const seen = seeHead(c, body, view);
    drawHead(ctx, seen, c, body, (color) => castHair(ctx, c, hair, view, color), painted);
    drawFaceDetails(ctx, c, body, view);
    if (!c.parts.mask) drawBeard(ctx, c, body, view);
    const face = onto(ctx, seen, 'front');
    const flat = onto(ctx, calm, 'front');
    drawBlush(face, c, (painted ? f.face.blush : Math.max(0, f.face.blush - 0.3)) * (1 - 0.7 * Math.min(1, body.masc)));
    drawNose(ctx, seen, c, body, painted);
    if (!c.parts.mask) drawMouth(face, c, body, f.face, painted);
    drawRacePieces(ctx, c, view, false, true);
    if (view.cos > -0.2) inside(ctx, poly(headOutline(edge)), () => {
      drawEyes(flat, c, body, { face: f.face, blink: f.blink, lookX: f.lookX, lookY: f.lookY, painted, iris: f.iris, lash: f.lash, sparkX: f.sparkX, sparkY: f.sparkY, turn: view.sin, far });
      drawBrows(flat, c, body, f.face, far);
    });
    drawMask(ctx, c, body, view);
    drawGlasses(ctx, c, body, view);
    drawEars(ctx, c, view, true);
    drawEarrings(ctx, c, hair, view, true);
  });
  // From behind, the neck is nearer than the jaw.
  if (view.cos < -0.25) trunk(() => {
    drawNape(ctx, c, body, at);
    drawNapeSkin(ctx, c, body, at);
  });
  if (!packBehind) trunk(() => drawBackItem(ctx, c, body, at));
  head(() => {
    drawHairFront(ctx, c, hair, view, (tucked) => {
      const pointed = !!raceOf(c).ears;
      if (!tucked && !pointed) return;
      ctx.save();
      // Hair slips behind the ear as the head turns.
      if (!pointed) ctx.globalAlpha = Math.min(1, Math.max(0, Math.min(Math.abs(view.sin) - 0.36, view.cos + 0.72) / 0.06));
      drawEars(ctx, c, view, true);
      drawEarrings(ctx, c, hair, view, true);
      ctx.restore();
    });
    drawHairTies(ctx, c, view, true);
    // Brows show faintly through the bangs, the way anime portraits draw them.
    ctx.globalAlpha = 0.4;
    drawBrows(onto(ctx, calm, 'front'), c, body, f.face, far);
    ctx.globalAlpha = 1;
    drawLenses(ctx, c, body, view);
    drawRacePieces(ctx, c, view, true, true);
    drawHat(ctx, c, body, view);
  });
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
  mask: [250, 280, 400],
  earrings: [510, 320, 200],
  neck: [250, 470, 400],
};
const icons = Object.fromEntries(
  Object.entries(CROPS).map(([slot, [x, y, size]]): [string, PortraitCrop] => [slot, { x, y, size, keep: OPTION_SHOTS[slot]!.keep, wear: OPTION_SHOTS[slot]!.wear }]),
);

export const portraitArt: PortraitArt<FacePose> = { size: PORTRAIT_SIZE, facePose, mixPose, draw: drawPortrait, icons };
