/** The face of the low-poly anime look: tall glossy eyes under heavy lashes, thin brows, a small mouth and next to no nose. */
import type { CharacterData } from '../../core';
import type { FaceDrawOptions } from '../../renderers/three/types';
import { HUMANOID_FACE_LAYOUT } from '../humanoid';
import { resolveFace, type BrowPose, type EyeKind, type FaceLayout, type MouthKind, type ResolvedFace } from '../placeholder/face';
import type { PsxFigure } from '../psx/figures';
import { mix, withAlpha } from '../psx/brush';
import { drawFaceSkin, lipColor } from '../skin/face';
import { under } from './paint';

type Ctx = CanvasRenderingContext2D;
const LAYOUT: Record<PsxFigure, FaceLayout> = {
  heroine: { ...HUMANOID_FACE_LAYOUT, eyeX: 31, eyeY: 118, browY: 90, mouthY: 171, featureScale: 0.8 },
  man: { ...HUMANOID_FACE_LAYOUT, eyeX: 29.5, eyeY: 119, browY: 96, mouthY: 177, featureScale: 0.8 },
};

/** Works in face units: 8 of them are a centimeter. */
export function drawDollFace(ctx: Ctx, character: CharacterData, options: FaceDrawOptions, figure: PsxFigure): void {
  const face = resolveFace(character, { ...options, layout: LAYOUT[figure] });
  const { layout } = face;
  const size = ctx.canvas.width;
  const [skin, hair, iris] = [character.tints.skin ?? '#f2d0b5', character.tints.hair ?? '#3b2a2a', character.tints.eyes ?? '#5a7fb0'];
  const man = figure === 'man';
  const eye = { w: (man ? 16.5 : 19) * (0.6 + 0.4 * (face.eyeStyle.rx / 8)), h: (man ? 10 : 14.2) * (0.5 + 0.5 * (face.eyeStyle.ry / 13)) };
  drawFaceSkin(ctx, character, { cm: [0.125, 0.125], eye: { x: layout.eyeX, y: layout.eyeY, w: eye.w, h: eye.h }, mouth: { y: layout.mouthY, w: 15 * face.mouthWidth }, lips: true }, size);
  ctx.save();
  ctx.scale(size / 256, size / 256);
  ctx.lineCap = ctx.lineJoin = 'round';
  const line = mix(under(skin, [0.62, 0.36, 0.36]), '#5a2030', 0.35);
  ctx.strokeStyle = withAlpha(line, 0.65);
  ctx.lineWidth = 1.4;
  const nose = layout.eyeY + (layout.mouthY - layout.eyeY) * 0.56;
  ctx.beginPath();
  ctx.moveTo(128.6, nose - 2);
  ctx.lineTo(130, nose + 0.6);
  ctx.lineTo(127.6, nose + 1.4);
  ctx.stroke();
  drawMouth(ctx, face.mouth, layout.mouthY, 8 * face.mouthWidth, line, lipColor(line, character));
  ([-1, 1] as const).forEach((side, i) => {
    ctx.save();
    ctx.translate(128 + side * layout.eyeX, 0);
    ctx.scale(side, 1);
    drawBrow(ctx, face.brows[i]!, face, man, mix(hair, '#2a1520', 0.35));
    ctx.translate(0, layout.eyeY);
    drawEye(ctx, face.eyes[i]!, face, eye, side, { iris, lash: mix(hair, '#1c1018', 0.82), skin });
    ctx.restore();
  });
  ctx.restore();
  if (options.paint) ctx.drawImage(options.paint, 0, 0, size, size);
}

/** Drawn as the eye on the character's left: +x is away from the nose. */
function drawEye(ctx: Ctx, kind: EyeKind, { eyeStyle, eyeFit }: ResolvedFace, { w, h }: { w: number; h: number }, side: 1 | -1, { iris, lash, skin }: { iris: string; lash: string; skin: string }): void {
  ctx.fillStyle = ctx.strokeStyle = lash;
  const tilt = eyeStyle.tilt * 9;
  if (kind === 'closedUp' || kind === 'wink' || kind === 'closedDown') {
    const arch = kind === 'closedDown' ? 7 : -9;
    const y = kind === 'closedDown' ? 3 : 6;
    ctx.beginPath();
    ctx.moveTo(-w, y);
    ctx.quadraticCurveTo(0, y + arch * 1.2, w * 1.1, y - 1);
    ctx.quadraticCurveTo(0, y + arch * 1.2 + 9, -w, y);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.95, y - 1);
    ctx.lineTo(w * 1.35, y + (kind === 'closedDown' ? 3 : -3));
    ctx.stroke();
    return;
  }
  const open = (kind === 'wide' ? 1.14 : kind === 'half' ? 0.56 : 1) * (eyeStyle.lidded ? 0.76 : 1);
  const top = h - 2 * h * open;
  const upper = [[-w, 1.5], [-w * 0.72, top * 0.95], [w * 0.45, top * 1.12 - 1], [w, top * 0.32 - tilt]] as const;
  const lid = (dy = 0) => ctx.bezierCurveTo(upper[1][0], upper[1][1] + dy, upper[2][0], upper[2][1] + dy, upper[3][0], upper[3][1] + dy * 0.4);
  // The white, shaded by the lashes.
  const shape = new Path2D();
  shape.moveTo(...upper[0]);
  shape.bezierCurveTo(upper[1][0], upper[1][1], upper[2][0], upper[2][1], upper[3][0], upper[3][1]);
  shape.bezierCurveTo(w * 0.94, h * 0.75, w * 0.5, h, 0, h);
  shape.bezierCurveTo(-w * 0.5, h, -w * 0.86, h * 0.7, -w, 1.5);
  ctx.save();
  ctx.clip(shape);
  ctx.fillStyle = '#fdfafb';
  ctx.fillRect(-w * 2, -h * 2, w * 4, h * 4);
  const [rx, ry] = [w * 0.62 * (eyeFit.iris ?? 1), h * 1.08 * (eyeFit.iris ?? 1)];
  const [ix, iy] = [-w * 0.06, h * 0.02];
  const fill = ctx.createLinearGradient(0, iy - ry, 0, iy + ry);
  fill.addColorStop(0, mix(iris, '#150c1c', 0.72));
  fill.addColorStop(0.45, mix(iris, '#2a1a38', 0.25));
  fill.addColorStop(1, mix(iris, '#fff0f4', 0.55));
  const oval = (x: number, y: number, a: number, b: number, color: string | CanvasGradient) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, a, b, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  oval(ix, iy, rx, ry, mix(iris, '#1c1024', 0.75));
  oval(ix, iy, rx - 1.3, ry - 1.3, fill);
  oval(ix, iy - ry * 0.05, rx * 0.4, ry * 0.42, mix(iris, '#120a18', 0.85));
  // Shadow of the lid.
  ctx.fillStyle = 'rgba(70,45,95,0.34)';
  ctx.beginPath();
  ctx.moveTo(-w * 1.2, top - 9);
  ctx.lineTo(...upper[0]);
  lid(4.6);
  ctx.lineTo(w * 1.2, top - 9);
  ctx.fill();
  // Light from the same side in both eyes.
  oval(ix - side * rx * 0.42, iy - ry * 0.4, rx * 0.34, ry * 0.22, '#ffffff');
  oval(ix + side * rx * 0.4, iy + ry * 0.46, rx * 0.2, ry * 0.13, 'rgba(255,255,255,0.85)');
  ctx.restore();
  // Lashes: heavy above, two flicks outside, a hint below.
  ctx.fillStyle = lash;
  ctx.beginPath();
  ctx.moveTo(-w * 1.04, 3);
  ctx.bezierCurveTo(-w * 0.86, top - 2.6, w * 0.4, top * 1.12 - 6, w * 1.02, top * 0.32 - tilt - 2.4);
  ctx.lineTo(w * 1.38, top * 0.32 - tilt - 3.6);
  ctx.lineTo(w * 1.12, top * 0.32 - tilt + 1.4);
  ctx.lineTo(w * 1.32, top * 0.32 - tilt + 3.4);
  ctx.lineTo(w * 0.96, top * 0.32 - tilt + 5);
  ctx.bezierCurveTo(w * 0.42, top * 1.05 + 1, -w * 0.7, top + 2, -w * 1.04, 3);
  ctx.fill();
  ctx.strokeStyle = withAlpha(lash, 0.7);
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(w * 0.9, h * 0.52);
  ctx.quadraticCurveTo(w * 0.55, h * 1.02, -w * 0.1, h * 1.02);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(under(skin, [0.7, 0.42, 0.42]), 0.6);
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-w * 0.6, top - 4.5);
  ctx.quadraticCurveTo(w * 0.3, top - 9, w * 0.95, top * 0.5 - tilt - 5.6);
  ctx.stroke();
}

function drawBrow(ctx: Ctx, pose: BrowPose, { layout, browStyle }: ResolvedFace, man: boolean, color: string): void {
  const angle = (pose.angle + browStyle.angle) * 9;
  const y = layout.browY - pose.lift * 0.6;
  const arch = 3 + (pose.arch + browStyle.arch) * 0.5;
  const thick = browStyle.width * (man ? 0.62 : 0.36);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-13, y + angle);
  ctx.quadraticCurveTo(2, y - arch - thick * 0.6, 17, y - angle * 0.4 + 1);
  ctx.quadraticCurveTo(2, y - arch + thick * 0.8, -13, y + angle + thick);
  ctx.fill();
}

const INSIDE = '#8a2f3c';
function drawMouth(ctx: Ctx, kind: MouthKind, y: number, w: number, line: string, lip: string): void {
  ctx.strokeStyle = lip;
  ctx.lineWidth = 1.9;
  const curve = (from: number, bend: number, to: number, k = 1) => {
    ctx.beginPath();
    ctx.moveTo(128 - w * k, y + from);
    ctx.quadraticCurveTo(128, y + bend, 128 + w * k, y + to);
    ctx.stroke();
  };
  /** Open: level above, round below. */
  const hole = (wide: number, high: number, teeth = false, tongue = true) => {
    const edge = new Path2D();
    edge.moveTo(128 - wide, y - 2);
    edge.quadraticCurveTo(128, y - 0.6, 128 + wide, y - 2);
    edge.quadraticCurveTo(128 + wide * 0.7, y + high, 128, y + high);
    edge.quadraticCurveTo(128 - wide * 0.7, y + high, 128 - wide, y - 2);
    ctx.save();
    ctx.fillStyle = INSIDE;
    ctx.fill(edge);
    ctx.clip(edge);
    if (tongue) {
      ctx.fillStyle = '#e07f86';
      ctx.beginPath();
      ctx.ellipse(128, y + high * 1.05, wide * 0.7, high * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (teeth) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(128 - wide, y - 3, wide * 2, high * 0.34 + 1);
    }
    ctx.restore();
    ctx.lineWidth = 1.4;
    ctx.stroke(edge);
  };
  switch (kind) {
    case 'line': return curve(0, 0.8, 0, 0.55);
    case 'smile': return curve(-1.6, 3.4, -1.6, 0.85);
    case 'frown': return curve(2, -2.6, 2, 0.75);
    case 'smirk': return curve(0.6, 2.4, -3, 0.85);
    case 'o': return hole(4, 8, false, false);
    case 'open': return hole(7, 8);
    case 'laugh': return hole(12.5, 13, true);
    case 'grin': return hole(12, 7.5, true, false);
    case 'shout': return hole(10.5, 16, true);
    case 'grit': {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(118, y - 2.4, 20, 6);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = line;
      ctx.strokeRect(118, y - 2.4, 20, 6);
      ctx.beginPath();
      ctx.moveTo(118, y + 0.6);
      ctx.lineTo(138, y + 0.6);
      ctx.stroke();
    }
  }
}
