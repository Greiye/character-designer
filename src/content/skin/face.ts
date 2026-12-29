/**
 * Makeup and the details on the face, drawn on the face-paint square: 256
 * units a side, seen from the front, in the same place for every look. What
 * differs is where a look's own eyes and mouth are and how large a unit is,
 * which its `FaceFit` says.
 */
import type { CharacterData, SkinData } from '../../core';
import { mix, withAlpha } from '../placeholder/face-realistic';
import { drawDesign } from './designs';

type G = CanvasRenderingContext2D;

export interface FaceFit {
  /** Centimeters per unit, sideways and down. */
  cm: readonly [number, number];
  /** The eyes: middle (sideways from the center line, and down), half width and half height, in units. */
  eye: { x: number; y: number; w: number; h: number };
  /** The mouth line, and half the mouth's width. */
  mouth: { y: number; w: number };
  /** Whether lipstick is drawn here, on a closed mouth. Looks that draw their own lips color those instead. */
  lips?: boolean;
}

/** The skin color details blend from. */
export const skinTone = (character: CharacterData): string => character.tints.skin ?? '#e0b08f';

/** Whether anything is on the face. Lipstick counts only where it is drawn here. */
export const hasFaceSkin = (skin: SkinData | undefined): boolean => !!skin?.makeup || !!skin?.details?.some((d) => d.area === 'face');

/** What a face drawing depends on. */
export const faceSkinKey = (character: CharacterData): string =>
  hasFaceSkin(character.skin) ? JSON.stringify([character.skin!.makeup, character.skin!.details?.filter((d) => d.area === 'face'), character.tints.skin]) : '';

/** Lip color with lipstick on, or without any the look's own. */
export function lipColor(own: string, character: Pick<CharacterData, 'skin'>, most = 0.92): string {
  const lipstick = character.skin?.makeup?.lipstick;
  return lipstick ? mix(own, lipstick.color, lipstick.strength * most) : own;
}

function soft(g: G, x: number, y: number, rx: number, ry: number, color: string, alpha: number): void {
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  const fill = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [at, k] of [[0, 1], [0.35, 0.8], [0.7, 0.26], [1, 0]] as const) fill.addColorStop(at, withAlpha(color, alpha * k));
  g.fillStyle = fill;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}

/** Draws over the whole of `g`'s canvas (or a square of `size` pixels). */
export function drawFaceSkin(g: G, character: CharacterData, fit: FaceFit, size = g.canvas.width): void {
  const { skin } = character;
  if (!hasFaceSkin(skin)) return;
  const tone = skinTone(character);
  const { eye, mouth, cm } = fit;
  g.save();
  g.scale(size / 256, size / 256);
  g.translate(128, 0);
  for (const d of skin!.details ?? []) {
    if (d.area !== 'face') continue;
    g.save();
    g.translate(d.x * 256, d.y * 256);
    g.scale(d.size / cm[0], d.size / cm[1]);
    g.rotate(((d.angle ?? 0) * Math.PI) / 180);
    g.globalAlpha = d.opacity ?? 1;
    drawDesign(g, d.design, d.color, tone);
    g.restore();
  }
  const { eyeshadow, eyeliner, blush, lipstick } = skin!.makeup ?? {};
  for (const side of [-1, 1]) {
    const x = side * eye.x;
    if (blush) soft(g, side * (eye.x + 0.25 * eye.w), eye.y + 0.52 * (mouth.y - eye.y), 1.15 * eye.w, 0.24 * (mouth.y - eye.y), blush.color, 0.6 * blush.strength);
    if (eyeshadow) {
      const { color, strength } = eyeshadow;
      // Over the lid, drawn out past the outer corner.
      soft(g, x + side * 0.12 * eye.w, eye.y - 0.75 * eye.h, 1.5 * eye.w, 1.5 * eye.h, color, 0.75 * strength);
      soft(g, x + side * 0.7 * eye.w, eye.y - 0.45 * eye.h, 0.95 * eye.w, 1.15 * eye.h, color, 0.6 * strength);
    }
    if (eyeliner) {
      const { color, strength } = eyeliner;
      g.fillStyle = withAlpha(color, 0.25 + 0.7 * strength);
      const { w, h } = eye;
      g.beginPath();
      // Upper lid, thicker toward a wing past the outer corner, and back along the lashes.
      g.moveTo(x - side * 1.02 * w, eye.y + 0.12 * h);
      g.bezierCurveTo(x - side * 0.6 * w, eye.y - 1.25 * h, x + side * 0.5 * w, eye.y - 1.5 * h, x + side * w, eye.y - 0.45 * h);
      g.lineTo(x + side * (1.12 + 0.35 * strength) * w, eye.y - (0.75 + 0.35 * strength) * h);
      g.lineTo(x + side * 0.98 * w, eye.y + 0.25 * h);
      g.bezierCurveTo(x + side * 0.5 * w, eye.y - 0.95 * h, x - side * 0.5 * w, eye.y - 0.85 * h, x - side * 1.02 * w, eye.y + 0.12 * h);
      g.fill();
      g.strokeStyle = withAlpha(color, 0.1 + 0.45 * strength);
      g.lineWidth = 0.16 * h;
      g.beginPath();
      g.moveTo(x + side * w, eye.y + 0.15 * h);
      g.quadraticCurveTo(x + side * 0.3 * w, eye.y + 1.25 * h, x - side * 0.7 * w, eye.y + 0.75 * h);
      g.stroke();
    }
  }
  if (lipstick && fit.lips) {
    const { w, y } = { w: mouth.w, y: mouth.y };
    const k = cm[0] / cm[1];
    const [up, down] = [0.3 * w * k, 0.42 * w * k];
    const shape = () => {
      g.beginPath();
      g.moveTo(-w, y);
      g.bezierCurveTo(-0.6 * w, y - 0.7 * up, -0.35 * w, y - 1.25 * up, 0, y - 0.8 * up);
      g.bezierCurveTo(0.35 * w, y - 1.25 * up, 0.6 * w, y - 0.7 * up, w, y);
      g.bezierCurveTo(0.6 * w, y + 1.05 * down, 0.3 * w, y + 1.15 * down, 0, y + 1.1 * down);
      g.bezierCurveTo(-0.3 * w, y + 1.15 * down, -0.6 * w, y + 1.05 * down, -w, y);
    };
    shape();
    g.fillStyle = withAlpha(lipstick.color, 0.8 * lipstick.strength);
    g.fill();
  }
  g.restore();
}
