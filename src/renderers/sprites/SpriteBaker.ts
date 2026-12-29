/**
 * Draws a character as sprites facing eight ways, from its 3D parts: same
 * hair, clothes, armor, colors, face, clips and weapons, so nothing has to be
 * drawn by hand eight times.
 */
import * as THREE from 'three';
import type { PartRegistry } from '../../core/registry';
import type { CharacterData } from '../../core/types';
import { DIRECTIONS, directionAngle } from '../../sprites/directions';
import { frameTimes, layoutSheet, sheetData, type ClipFrames, type SpriteSheetData } from '../../sprites/sheet';
import { ThreeRenderer } from '../three/ThreeRenderer';
import type { AnimationInfo, ThreePack } from '../three/types';
import { InkPress, type SpriteStyle } from './ink';

/** How far the camera looks down, in degrees. */
export const SPRITE_ANGLES = { side: 0, quarter: 22, top: 45 } as const;
export type SpriteAngle = keyof typeof SPRITE_ANGLES;

export interface SpriteOptions {
  style: SpriteStyle;
  /** Height of an average character in pixels, 24 to 384. */
  size: number;
  angle: SpriteAngle;
  outline: boolean;
  /** Most frames a clip gets, 1 to 32. */
  frames: number;
  /** Added to the character's own proportions: bigger heads, eyes and hands read better when small. 0 keeps the 3D look's. */
  proportions: number;
}

export const DEFAULT_SPRITE_OPTIONS: Readonly<SpriteOptions> = { style: 'pixel', size: 96, angle: 'quarter', outline: true, frames: 12, proportions: 0.8 };

export interface SpriteSheet {
  canvas: HTMLCanvasElement;
  data: SpriteSheetData;
}

/** The character with the sprites' own proportions. */
export function spriteCharacter(character: CharacterData, { proportions }: Pick<SpriteOptions, 'proportions'>): CharacterData {
  const { shape = {} } = character;
  const more = (id: string) => Math.min(1, Math.max(-1, (shape[id] ?? 0) + proportions));
  return { ...character, shape: { ...shape, proportions: more('proportions'), eyeSize: more('eyeSize') } };
}

/** Meters of an average character, and of the window every frame is drawn in around its feet. */
const HEIGHT = 1.8;
const WINDOW = { side: 2.1, above: 3.2, below: 1.3 };
const DISTANCE = 8;
/** Over the viewer's left shoulder, whatever way the character faces. */
export const LIGHT = new THREE.Vector3(-0.4, 0.62, 0.8).normalize();
const STEP = 1 / 30;

interface Shot {
  left: number;
  top: number;
  width: number;
  height: number;
  pixels: Uint8ClampedArray<ArrayBuffer>;
}

export class SpriteBaker {
  private readonly view: ThreeRenderer;
  private readonly press = new InkPress();
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera();
  private queue: Promise<unknown> = Promise.resolve();
  private disposed = false;

  constructor(
    readonly registry: PartRegistry,
    /** Any 3D pack; its clips are the ones that can be drawn. */
    readonly pack: ThreePack,
  ) {
    this.view = new ThreeRenderer(registry, pack);
    this.scene.add(this.view.object);
  }

  /** Clips by name, with label, group and so on. */
  get clips(): Record<string, AnimationInfo> {
    return this.pack.animationInfo ?? Object.fromEntries(Object.keys(this.pack.animations ?? {}).map((name) => [name, { label: name, group: 'Basics', loop: name === this.pack.idleAnimation }]));
  }

  /**
   * Draws clips into one sheet. Bakes wait for each other; `signal` stops
   * one between frames. `progress` goes from 0 to 1.
   */
  bake(character: CharacterData, clips: readonly string[], options: Partial<SpriteOptions> = {}, control: { signal?: AbortSignal; progress?(done: number): void } = {}): Promise<SpriteSheet> {
    const run = this.queue.then(() => this.run(character, clips, { ...DEFAULT_SPRITE_OPTIONS, ...options }, control));
    this.queue = run.catch(() => {});
    return run;
  }

  private async run(character: CharacterData, names: readonly string[], options: SpriteOptions, { signal, progress }: { signal?: AbortSignal; progress?(done: number): void }): Promise<SpriteSheet> {
    const check = () => {
      signal?.throwIfAborted();
      if (this.disposed) throw new DOMException('The sprite baker was disposed', 'AbortError');
    };
    check();
    const size = Math.round(Math.min(384, Math.max(24, options.size)));
    // Every clip is drawn as asked, whatever pose the character rests in.
    await this.view.render(spriteCharacter({ ...character, pose: undefined }, options));

    const clips: Record<string, ClipFrames> = {};
    const shots: Record<string, Shot[][]> = {};
    const wanted = [...new Set(names)].filter((name) => this.clips[name]);
    if (!wanted.length) throw new Error('No such animation');
    for (const [c, name] of wanted.entries()) {
      const info = this.clips[name]!;
      const duration = this.duration(character, name);
      const loop = !!info.loop;
      const { times, frameMs } = frameTimes(duration, loop, Math.min(32, Math.max(1, options.frames)));
      this.start(name, info, duration);
      const rows: Shot[][] = DIRECTIONS.map(() => []);
      let now = 0;
      for (const [i, time] of times.entries()) {
        this.advance(time - now);
        now = time;
        check();
        // All eight are drawn before the first is read back, which keeps the GPU busy instead of waiting.
        const around = await Promise.all(DIRECTIONS.map((direction) => this.shoot(directionAngle(direction), size, options)));
        around.forEach((shot, d) => rows[d]!.push(shot));
        progress?.((c + (i + 1) / times.length) / wanted.length);
      }
      check();
      const origin = this.origin(size);
      const all = rows.flat().filter((s) => s.width);
      // As wide on both sides of the feet, so turning never shifts the character.
      const half = Math.max(1, ...all.map((s) => Math.max(origin.x - s.left, s.left + s.width - origin.x)));
      const above = Math.max(1, ...all.map((s) => origin.y - s.top));
      const below = Math.max(1, ...all.map((s) => s.top + s.height - origin.y));
      clips[name] = {
        width: half * 2, height: above + below, origin: { x: half, y: above }, frames: times.length, frameMs, loop,
        ...(info.hold ? { hold: true } : {}), ...(info.next ? { next: info.next } : {}),
      };
      shots[name] = rows;
    }

    const layout = layoutSheet(clips);
    const canvas = document.createElement('canvas');
    canvas.width = layout.width;
    canvas.height = layout.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No canvas to draw on');
    const origin = this.origin(size);
    for (const [name, clip] of Object.entries(layout.clips)) {
      shots[name]!.forEach((row, d) => row.forEach((s, i) => {
        if (!s.width) return;
        ctx.putImageData(new ImageData(s.pixels, s.width, s.height), clip.x + i * clip.width + clip.origin.x + s.left - origin.x, clip.y + d * clip.height + clip.origin.y + s.top - origin.y);
      }));
    }
    return { canvas, data: sheetData(layout, { name: character.name, style: options.style, image: 'sprites.png' }) };
  }

  private duration(character: CharacterData, name: string): number {
    const own = this.pack.rig?.(character)?.animations;
    return (own ?? this.pack.animations ?? {})[name]?.duration ?? 0;
  }

  /** Puts the body in the clip's first pose with hair and cloth at rest in it. */
  private start(name: string, info: AnimationInfo, duration: number): void {
    const { view } = this;
    view.setProps(info.props ?? []);
    view.stop(1e-4);
    view.update(1e-3);
    void view.play(name, 1e-4);
    view.update(1e-3);
    view.springs.reset();
    // A loop runs once first, so its springs meet at the seam.
    if (info.loop) this.advance(Math.max(duration, Math.min(4, Math.ceil(1 / (duration || 1)) * duration)));
    else for (let t = 0; t < 1; t += STEP) view.updateSprings(STEP);
  }

  private advance(seconds: number): void {
    for (let left = seconds; left > 1e-6; left -= STEP) this.view.update(Math.min(STEP, left));
  }

  private origin(size: number): { x: number; y: number; width: number; height: number } {
    const scale = size / HEIGHT;
    const [side, above, below] = [WINDOW.side, WINDOW.above, WINDOW.below].map((m) => Math.ceil(m * scale)) as [number, number, number];
    return { x: side, y: above, width: side * 2, height: above + below };
  }

  /** One picture of the pose. The camera and the light go around, so springs don't feel the turn. */
  private async shoot(turned: number, size: number, options: SpriteOptions): Promise<Shot> {
    const scale = size / HEIGHT;
    const frame = this.origin(size);
    const { camera } = this;
    const down = THREE.MathUtils.degToRad(SPRITE_ANGLES[options.angle]);
    // Whole pixels around the feet, so they stay on the same one in every frame.
    Object.assign(camera, { left: -frame.x / scale, right: frame.x / scale, top: frame.y / scale, bottom: (frame.y - frame.height) / scale, near: 0.1, far: DISTANCE * 2 });
    camera.updateProjectionMatrix();
    camera.position.set(-Math.sin(turned) * Math.cos(down), Math.sin(down), Math.cos(turned) * Math.cos(down)).multiplyScalar(DISTANCE);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const light = LIGHT.clone().transformDirection(camera.matrixWorld);
    const line = options.outline ? Math.max(0.7, size / 150) : 0;
    const pixels = await this.press.draw(this.scene, camera, frame, options.style, line, light);
    return crop(pixels, frame.width, frame.height);
  }

  dispose(): void {
    this.disposed = true;
    this.queue = this.queue.then(() => {
      this.view.dispose();
      this.press.dispose();
    });
  }
}

/** Cuts off the empty border and turns the rows top first. */
function crop(from: Uint8Array, width: number, height: number): Shot {
  const words = new Uint32Array(from.buffer, from.byteOffset, width * height);
  let [left, right, low, high] = [width, -1, height, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!words[y * width + x]) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < low) low = y;
      high = y;
    }
  }
  if (right < 0) return { left: 0, top: 0, width: 0, height: 0, pixels: new Uint8ClampedArray(0) };
  const [w, h] = [right - left + 1, high - low + 1];
  const pixels = new Uint8ClampedArray(w * h * 4);
  const out = new Uint32Array(pixels.buffer);
  for (let y = 0; y < h; y++) out.set(words.subarray((high - y) * width + left, (high - y) * width + left + w), y * w);
  return { left, top: height - 1 - high, width: w, height: h, pixels };
}
