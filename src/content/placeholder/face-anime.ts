/**
 * Anime face decals with a touch of realism: large glossy eyes (dark-to-light
 * iris, big pupil, two catchlights), bold upper lashes with a flick, thin
 * tapered brows, a small shaded nose, a small mouth with a dark red inside,
 * teeth and tongue, plus soft blush and socket shading.
 *
 * Takes the same resolved input as the realistic style (`face.ts` resolves
 * expression, face parts and colors). Sizes are in face centimeters (`cm`).
 */
import type { BrowPose, EyeKind, MouthKind } from './face';
import { fitted, glow, mix, quad, withAlpha, type RealisticFaceInput } from './face-realistic';

const LASH = '#1b1216';
const MOUTH_INSIDE = '#7a2430';
const TONGUE = '#d0707e';
const TEETH = '#fbf8f4';

export function drawAnimeFace(ctx: CanvasRenderingContext2D, input: RealisticFaceInput): void {
  const { c, u, f } = input;
  const cm = 20 * f;
  const skin = input.skin;
  const eyeY = input.eyeY * u;
  const mouthY = input.mouthY * u;
  const noseY = eyeY + (mouthY - eyeY) * 0.58;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (input.features.has('eyes')) {
    const shade = mix(skin, '#5a2a24', 0.4);
    for (const side of [-1, 1] as const) {
      const ex = c + side * input.eyeX * u;
      glow(ctx, ex + side * 0.2 * cm, eyeY - 0.4 * cm, 2 * cm, 1.4 * cm, shade, 0.16);
      glow(ctx, ex + side * 0.35 * cm, eyeY + 2.1 * cm, 1.5 * cm, 0.75 * cm, '#f07a86', 0.32);
    }
    // Nose: a shadow on one side of the tip and a small highlight.
    glow(ctx, c + 0.22 * cm, noseY, 0.32 * cm, 0.22 * cm, shade, 0.5);
    ctx.strokeStyle = withAlpha(mix(skin, '#4a1e18', 0.6), 0.55);
    ctx.lineWidth = 0.07 * cm;
    ctx.beginPath();
    ctx.moveTo(c + 0.05 * cm, noseY + 0.12 * cm);
    ctx.quadraticCurveTo(c + 0.25 * cm, noseY + 0.1 * cm, c + 0.32 * cm, noseY - 0.05 * cm);
    ctx.stroke();
    glow(ctx, c - 0.05 * cm, noseY - 0.3 * cm, 0.2 * cm, 0.15 * cm, '#ffffff', 0.35);
  }

  // Drawn larger than life so it reads on a small head and while talking.
  const mcm = cm * 1.4;
  if (input.features.has('mouth')) drawMouth(ctx, input.mouth, c, mouthY, mcm * input.mouthWidth, mcm, skin);

  ([-1, 1] as const).forEach((side, i) => {
    const ex = c + side * input.eyeX * u;
    if (input.features.has('eyes')) fitted(ctx, ex, eyeY, input, () => drawEye(ctx, input.eyes[i]!, ex, eyeY, side, input, cm));
    if (input.features.has('brows')) drawBrow(ctx, input.brows[i]!, ex, input.browY * u, side, input, cm, f);
  });
  ctx.restore();
}

function drawEye(
  ctx: CanvasRenderingContext2D,
  kind: EyeKind,
  ex: number,
  ey: number,
  side: -1 | 1,
  input: RealisticFaceInput,
  cm: number,
): void {
  const style = input.eyeStyle;
  const lash = mix(input.hair, LASH, 0.75);
  const inner = { x: ex - side * 1.0 * cm, y: ey + 0.2 * cm };
  const outer = { x: ex + side * 1.3 * cm, y: ey - (0.05 + style.tilt * 1.2) * cm };

  if (kind === 'closedUp' || kind === 'closedDown' || kind === 'wink') {
    // Happy closed eyes arch up; sleepy ones hang down with lashes.
    const arch = kind === 'closedDown' ? -0.35 : 0.55;
    const ctrl = { x: ex, y: ey + 0.15 * cm - arch * 2 * cm };
    ctx.strokeStyle = lash;
    ctx.lineWidth = 0.24 * cm;
    ctx.beginPath();
    ctx.moveTo(inner.x, inner.y);
    ctx.quadraticCurveTo(ctrl.x, ctrl.y, outer.x, outer.y);
    ctx.stroke();
    if (kind === 'closedDown') {
      ctx.lineWidth = 0.08 * cm;
      for (const t of [0.55, 0.72, 0.88]) {
        const p = quad(inner, ctrl, outer, t);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + side * 0.15 * cm, p.y + 0.3 * cm);
        ctx.stroke();
      }
    } else {
      // Flick at the outer end, and a soft lower line.
      ctx.lineWidth = 0.14 * cm;
      ctx.beginPath();
      ctx.moveTo(outer.x, outer.y);
      ctx.lineTo(outer.x + side * 0.25 * cm, outer.y + 0.15 * cm);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(mix(input.skin, '#5a2a24', 0.6), 0.4);
      ctx.lineWidth = 0.07 * cm;
      ctx.beginPath();
      ctx.moveTo(inner.x + side * 0.3 * cm, ey + 0.65 * cm);
      ctx.quadraticCurveTo(ex, ey + 0.35 * cm, outer.x - side * 0.2 * cm, ey + 0.45 * cm);
      ctx.stroke();
    }
    return;
  }

  let up = (1.0 + style.ry * 0.012) * cm;
  if (style.lidded) up *= 0.7;
  if (kind === 'wide') up *= 1.15;
  if (kind === 'half') up *= 0.5;
  const low = 0.75 * cm;
  const top = ey + 0.2 * cm - up;
  const upper = (path: Path2D | CanvasRenderingContext2D) => {
    path.moveTo(inner.x, inner.y);
    path.bezierCurveTo(inner.x + side * 0.15 * cm, top - 0.1 * cm, outer.x - side * 0.65 * cm, top - 0.05 * cm, outer.x, outer.y);
  };
  const shape = new Path2D();
  upper(shape);
  shape.bezierCurveTo(outer.x - side * 0.2 * cm, ey + low, inner.x + side * 0.4 * cm, ey + low * 1.05, inner.x, inner.y);
  shape.closePath();

  const ix = ex + side * 0.08 * cm;
  const iy = ey + 0.12 * cm;
  const irx = 0.66 * cm * (kind === 'wide' ? 0.9 : 1);
  const iry = 0.86 * cm * (kind === 'wide' ? 0.9 : 1);
  ctx.save();
  ctx.clip(shape);
  ctx.fillStyle = '#fbf8f6';
  ctx.fillRect(ex - 2 * cm, ey - 2.5 * cm, 4 * cm, 5 * cm);
  const iris = ctx.createLinearGradient(0, iy - iry, 0, iy + iry);
  iris.addColorStop(0, mix(input.iris, '#08060c', 0.7));
  iris.addColorStop(0.45, input.iris);
  iris.addColorStop(1, mix(input.iris, '#ffffff', 0.5));
  ctx.fillStyle = iris;
  ctx.beginPath();
  ctx.ellipse(ix, iy, irx, iry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = mix(input.iris, '#08060c', 0.65);
  ctx.lineWidth = 0.08 * cm;
  ctx.stroke();
  // Light crescent at the bottom of the iris, then the pupil.
  glow(ctx, ix, iy + iry * 0.5, irx * 0.7, iry * 0.35, mix(input.iris, '#ffffff', 0.7), 0.7);
  ctx.fillStyle = mix(input.iris, '#08060c', 0.8);
  ctx.beginPath();
  ctx.ellipse(ix, iy - iry * 0.05, irx * 0.42, iry * 0.48, 0, 0, Math.PI * 2);
  ctx.fill();
  // Shadow of the lashes on the eye.
  const lid = ctx.createLinearGradient(0, top, 0, top + up * 0.6);
  lid.addColorStop(0, 'rgba(40,30,60,0.55)');
  lid.addColorStop(1, 'rgba(40,30,60,0)');
  ctx.fillStyle = lid;
  ctx.fillRect(ex - 2 * cm, top - cm, 4 * cm, up * 0.6 + cm);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(ix - side * irx * 0.35, iy - iry * 0.42, irx * 0.3, iry * 0.22, -0.4 * side, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(ix + side * irx * 0.38, iy + iry * 0.35, irx * 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();

  // Bold upper lash line, thicker toward the outer corner, with a flick.
  ctx.fillStyle = lash;
  ctx.beginPath();
  const steps = 16;
  const curve: { x: number; y: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = bezier(inner, { x: inner.x + side * 0.15 * cm, y: top - 0.1 * cm }, { x: outer.x - side * 0.65 * cm, y: top - 0.05 * cm }, outer, t);
    curve.push(p);
  }
  curve.forEach((p, i) => {
    const w = (0.06 + 0.24 * Math.sin(Math.min(1, (i / steps) * 1.15) * Math.PI * 0.5)) * cm;
    if (i) ctx.lineTo(p.x, p.y - w);
    else ctx.moveTo(p.x, p.y - w);
  });
  ctx.lineTo(outer.x + side * 0.42 * cm, outer.y - 0.05 * cm);
  ctx.lineTo(outer.x + side * 0.1 * cm, outer.y + 0.16 * cm);
  for (let i = steps; i >= 0; i--) ctx.lineTo(curve[i]!.x, curve[i]!.y + 0.03 * cm);
  ctx.closePath();
  ctx.fill();
  // Crease above, a short lower lash at the outer corner.
  ctx.strokeStyle = withAlpha(mix(input.skin, '#5a2a24', 0.6), 0.45);
  ctx.lineWidth = 0.07 * cm;
  ctx.beginPath();
  ctx.moveTo(inner.x + side * 0.3 * cm, top + 0.05 * cm);
  ctx.quadraticCurveTo(ex + side * 0.1 * cm, top - 0.5 * cm, outer.x - side * 0.05 * cm, outer.y - 0.45 * cm);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(lash, 0.7);
  ctx.lineWidth = 0.08 * cm;
  ctx.beginPath();
  ctx.moveTo(outer.x - side * 0.05 * cm, outer.y + 0.25 * cm);
  ctx.quadraticCurveTo(outer.x - side * 0.25 * cm, ey + low * 0.95, ex + side * 0.2 * cm, ey + low * 1.02);
  ctx.stroke();
}

function drawBrow(
  ctx: CanvasRenderingContext2D,
  pose: BrowPose,
  ex: number,
  restY: number,
  side: -1 | 1,
  input: RealisticFaceInput,
  cm: number,
  f: number,
): void {
  const style = input.browStyle;
  const angle = (pose.angle + style.angle) * 0.8;
  const y = restY - pose.lift * f - 0.3 * cm;
  const inner = { x: ex - side * 0.95 * cm, y: y + angle * 1.3 * cm };
  const outer = { x: ex + side * 1.45 * cm, y: y - angle * 0.5 * cm + 0.1 * cm };
  const arch = (pose.arch + style.arch) * f + 0.2 * cm;
  const mid = { x: (inner.x + outer.x) / 2, y: (inner.y + outer.y) / 2 - arch * 1.5 };
  const thick = style.width * 0.045 * cm;
  ctx.fillStyle = withAlpha(input.hair, 0.92);
  ctx.beginPath();
  for (let i = 0; i <= 16; i++) {
    const p = quad(inner, mid, outer, i / 16);
    const h = thick * (1 - 0.8 * (i / 16));
    if (i) ctx.lineTo(p.x, p.y - h);
    else ctx.moveTo(p.x, p.y - h);
  }
  for (let i = 16; i >= 0; i--) {
    const p = quad(inner, mid, outer, i / 16);
    ctx.lineTo(p.x, p.y + thick * (1 - 0.8 * (i / 16)) * 0.6);
  }
  ctx.closePath();
  ctx.fill();
}

function drawMouth(ctx: CanvasRenderingContext2D, kind: MouthKind, mx: number, my: number, w: number, cm: number, skin: string): void {
  const line = mix(skin, '#4a1018', 0.7);
  ctx.strokeStyle = line;
  ctx.lineWidth = 0.09 * cm;
  // A hint of lower lip below closed mouths.
  const lip = () => glow(ctx, mx, my + 0.35 * cm, 0.45 * cm, 0.14 * cm, '#d0606e', 0.35);
  const stroke = (draw: () => void) => {
    ctx.beginPath();
    draw();
    ctx.stroke();
  };
  /** Fills an open shape with the inside, then a teeth strip on top and a tongue, then outlines it. */
  const open = (shape: () => void, teeth: number, tongue: boolean, lowerTeeth = 0) => {
    ctx.save();
    ctx.beginPath();
    shape();
    ctx.fillStyle = MOUTH_INSIDE;
    ctx.fill();
    ctx.clip();
    if (tongue) {
      ctx.fillStyle = TONGUE;
      ctx.beginPath();
      ctx.ellipse(mx, my + 1.0 * cm, w * 0.55, 0.55 * cm, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = TEETH;
    if (teeth) ctx.fillRect(mx - 2 * w, my - 2 * cm, 4 * w, 2 * cm + teeth * cm);
    if (lowerTeeth) ctx.fillRect(mx - 2 * w, my + lowerTeeth * cm, 4 * w, 2 * cm);
    ctx.restore();
    ctx.beginPath();
    shape();
    ctx.lineWidth = 0.08 * cm;
    ctx.stroke();
  };

  switch (kind) {
    case 'line':
      stroke(() => {
        ctx.moveTo(mx - w * 0.45, my);
        ctx.quadraticCurveTo(mx, my + 0.08 * cm, mx + w * 0.45, my - 0.02 * cm);
      });
      lip();
      return;
    case 'smile':
      stroke(() => {
        ctx.moveTo(mx - w * 0.6, my - 0.2 * cm);
        ctx.quadraticCurveTo(mx, my + 0.4 * cm, mx + w * 0.6, my - 0.2 * cm);
      });
      lip();
      return;
    case 'frown':
      stroke(() => {
        ctx.moveTo(mx - w * 0.5, my + 0.2 * cm);
        ctx.quadraticCurveTo(mx, my - 0.25 * cm, mx + w * 0.5, my + 0.2 * cm);
      });
      lip();
      return;
    case 'smirk':
      stroke(() => {
        ctx.moveTo(mx - w * 0.4, my + 0.05 * cm);
        ctx.quadraticCurveTo(mx + w * 0.15, my + 0.2 * cm, mx + w * 0.6, my - 0.25 * cm);
      });
      lip();
      return;
    case 'o':
      open(() => ctx.ellipse(mx, my + 0.15 * cm, 0.3 * cm, 0.4 * cm, 0, 0, Math.PI * 2), 0, true);
      return;
    case 'open':
      open(() => {
        ctx.moveTo(mx - w * 0.5, my - 0.1 * cm);
        ctx.quadraticCurveTo(mx, my - 0.2 * cm, mx + w * 0.5, my - 0.1 * cm);
        ctx.quadraticCurveTo(mx + w * 0.35, my + 0.75 * cm, mx, my + 0.75 * cm);
        ctx.quadraticCurveTo(mx - w * 0.35, my + 0.75 * cm, mx - w * 0.5, my - 0.1 * cm);
      }, 0, true);
      return;
    case 'laugh':
      open(() => {
        ctx.moveTo(mx - w * 0.75, my - 0.25 * cm);
        ctx.quadraticCurveTo(mx, my - 0.1 * cm, mx + w * 0.75, my - 0.25 * cm);
        ctx.quadraticCurveTo(mx + w * 0.55, my + 1.15 * cm, mx, my + 1.15 * cm);
        ctx.quadraticCurveTo(mx - w * 0.55, my + 1.15 * cm, mx - w * 0.75, my - 0.25 * cm);
      }, -0.02, true);
      return;
    case 'grin':
      open(() => {
        ctx.moveTo(mx - w * 0.75, my - 0.2 * cm);
        ctx.quadraticCurveTo(mx, my, mx + w * 0.75, my - 0.2 * cm);
        ctx.quadraticCurveTo(mx + w * 0.45, my + 0.65 * cm, mx, my + 0.65 * cm);
        ctx.quadraticCurveTo(mx - w * 0.45, my + 0.65 * cm, mx - w * 0.75, my - 0.2 * cm);
      }, 0.22, false, 0.42);
      return;
    case 'grit':
      open(() => {
        ctx.moveTo(mx - w * 0.6, my - 0.2 * cm);
        ctx.lineTo(mx + w * 0.6, my - 0.25 * cm);
        ctx.lineTo(mx + w * 0.55, my + 0.3 * cm);
        ctx.lineTo(mx - w * 0.6, my + 0.32 * cm);
        ctx.closePath();
      }, 0.6, false);
      ctx.lineWidth = 0.05 * cm;
      stroke(() => {
        ctx.moveTo(mx - w * 0.55, my + 0.04 * cm);
        ctx.lineTo(mx + w * 0.52, my + 0.02 * cm);
        for (const x of [-0.3, 0, 0.3]) {
          ctx.moveTo(mx + x * w, my - 0.2 * cm);
          ctx.lineTo(mx + x * w, my + 0.3 * cm);
        }
      });
      return;
    case 'shout':
      open(() => {
        ctx.moveTo(mx - w * 0.5, my - 0.35 * cm);
        ctx.quadraticCurveTo(mx, my - 0.5 * cm, mx + w * 0.5, my - 0.35 * cm);
        ctx.quadraticCurveTo(mx + w * 0.6, my + 1.3 * cm, mx, my + 1.35 * cm);
        ctx.quadraticCurveTo(mx - w * 0.6, my + 1.3 * cm, mx - w * 0.5, my - 0.35 * cm);
      }, -0.15, true);
      return;
  }
}

function bezier(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, d: { x: number; y: number }, t: number) {
  const s = 1 - t;
  return {
    x: s * s * s * a.x + 3 * s * s * t * b.x + 3 * s * t * t * c.x + t * t * t * d.x,
    y: s * s * s * a.y + 3 * s * s * t * b.y + 3 * s * t * t * c.y + t * t * t * d.y,
  };
}
