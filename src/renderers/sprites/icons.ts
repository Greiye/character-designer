import * as THREE from 'three';
import type { OptionIcons } from '../../core/icons';
import type { PartRegistry } from '../../core/registry';
import { ThreeRenderer } from '../three/ThreeRenderer';
import { ThreeIcons } from '../three/icons';
import type { ThreePack } from '../three/types';
import { InkPress } from './ink';
import { LIGHT, spriteCharacter, type SpriteOptions } from './SpriteBaker';

/** Canvas pixels per pixel of a pixel-art icon. */
const PIXEL = 3;

/** Option icons drawn the way the sprites are. */
export function spriteIcons(registry: PartRegistry, pack: ThreePack, options: () => SpriteOptions): OptionIcons | null {
  if (!pack.icons) return null;
  const studio = new ThreeRenderer(registry, pack);
  const press = new InkPress();
  const scene = new THREE.Scene().add(studio.object);
  const flat = new THREE.OrthographicCamera();
  return new ThreeIcons(studio, pack.icons, {
    adapt: (character) => spriteCharacter(character, options()),
    style: () => {
      const { style, outline } = options();
      return [style, outline];
    },
    async shoot({ camera, size }, width, height) {
      const { style, outline } = options();
      const pixel = style === 'pixel' ? PIXEL : 1;
      const [w, h] = [Math.round(width / pixel), Math.round(height / pixel)];
      const side = (size * camera.aspect) / 2;
      Object.assign(flat, { left: -side, right: side, top: size / 2, bottom: -size / 2, near: 0.01, far: 16 });
      flat.updateProjectionMatrix();
      flat.position.copy(camera.position);
      flat.quaternion.copy(camera.quaternion);
      flat.updateMatrixWorld();
      const light = LIGHT.clone().transformDirection(flat.matrixWorld);
      const pixels = await press.draw(scene, flat, { width: w, height: h }, style, outline ? 1 : 0, light);
      return enlarge(pixels, w, h, width, height);
    },
    dispose: () => press.dispose(),
  });
}

/** Rows come bottom first. */
function enlarge(pixels: Uint8Array, w: number, h: number, width: number, height: number): HTMLCanvasElement {
  const [small, out] = [document.createElement('canvas'), document.createElement('canvas')];
  [small.width, small.height, out.width, out.height] = [w, h, width, height];
  small.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0);
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(1, 0, 0, -1, 0, height);
    ctx.drawImage(small, 0, 0, width, height);
  }
  return out;
}
