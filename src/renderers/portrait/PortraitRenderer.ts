import type { FaceAnimationTarget, FaceState, Viseme } from '../../core/animator';
import { DEFAULT_VIEW_OPTIONS, mergeViewOptions, withHidden, type ViewOptionKey, type ViewOptions } from '../../core/options';
import type { PartRegistry } from '../../core/registry';
import type { OptionIcons } from '../../core/icons';
import type { CharacterRenderer, StageChoice } from '../../core/renderer';
import type { CharacterData } from '../../core/types';
import { Backdrop } from '../backdrop';
import { PortraitIcons } from './icons';
import { PortraitMotion } from './motion';
import type { PortraitArt } from './types';

/** Canvas pixels per drawing unit. */
const SCALE = { low: 0.75, medium: 1.25, high: 2 } as const;
/** How fast the face moves to a new expression, and the lips to a new shape (per second). */
const FACE_SPEED = 13;
const LIP_SPEED = 26;

export interface PortraitOptions {
  /** Draw frames on its own (default). With false, call `update(dt)` yourself. */
  animate?: boolean;
  /** Canvas to draw on, e.g. one of a game's. */
  canvas?: HTMLCanvasElement;
  /** Backgrounds people can pick (the `scene` view option); their `image` fills the canvas. */
  scenes?: readonly StageChoice[];
}

/**
 * A moving bust portrait, for dialogue boxes and profile cards. It breathes,
 * glances around and its hair sways; `FaceAnimator` makes it blink and talk.
 */
export class PortraitRenderer<Pose = unknown> implements CharacterRenderer, FaceAnimationTarget {
  readonly kind = 'portrait';
  readonly poses = false;
  readonly viewOptions: readonly ViewOptionKey[];
  readonly scenes: readonly StageChoice[];
  private readonly backdrop: Backdrop;
  readonly canvas: HTMLCanvasElement;
  private view: ViewOptions = { ...DEFAULT_VIEW_OPTIONS };
  private readonly motion = new PortraitMotion();
  private character: CharacterData | null = null;
  private expression: string | null = null;
  private state: FaceState = {};
  private face: Pose | null = null;
  private raf = 0;
  private before = 0;

  constructor(
    readonly registry: PartRegistry,
    readonly art: PortraitArt<Pose>,
    private readonly options: PortraitOptions = {},
  ) {
    this.backdrop = new Backdrop(options.scenes, () => this.draw());
    this.scenes = this.backdrop.scenes;
    this.viewOptions = [
      'idle', 'blink', 'speed', 'hairPhysics', 'hairBounce', 'wind', 'windStrength', 'windDirection',
      'hidden', ...(this.scenes.length ? (['scene'] as const) : []), 'background', 'quality',
    ];
    this.canvas = options.canvas ?? document.createElement('canvas');
    this.canvas.classList.add('cd-canvas-2d');
    this.resizeCanvas();
  }

  mount(container: HTMLElement): void {
    container.appendChild(this.canvas);
    if (this.options.animate !== false && !this.raf) this.raf = requestAnimationFrame(this.tick);
  }

  async render(character: CharacterData): Promise<void> {
    this.character = character;
    this.draw();
  }

  setOptions(options: Partial<ViewOptions>): void {
    const quality = this.view.quality;
    this.view = mergeViewOptions(this.view, options);
    if (this.view.quality !== quality) this.resizeCanvas();
    this.backdrop.show(this.view.scene);
    this.draw();
  }

  /** Shows another expression without changing the character. Null goes back to its own. */
  setExpression(expression: string | null): void {
    if (expression !== null && expression !== this.expression) this.motion.nudge(3);
    this.expression = expression;
  }

  /** Lips and lids on top of the expression. `FaceAnimator` drives this. */
  setFaceState(state: FaceState): void {
    this.state = { ...this.state, ...state };
    this.motion.talking = !!this.state.mouth && this.state.mouth !== 'rest';
  }

  /** Moves on by `dt` seconds and draws. Runs by itself unless `animate` is false. */
  update(dt: number): void {
    this.motion.step(dt, this.view);
    const goal = this.goal();
    if (goal !== null) {
      const speed = this.motion.talking ? LIP_SPEED : FACE_SPEED;
      this.face = this.face === null ? goal : this.art.mixPose(this.face, goal, 1 - Math.exp(-dt * speed));
    }
    this.draw();
  }

  /** Option icons cut from this style's own drawing. */
  icons(): OptionIcons | null {
    return this.art.icons ? new PortraitIcons(this.registry, this.art) : null;
  }

  async exportImage(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      try {
        this.canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG export failed'))), 'image/png');
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.before = 0;
    this.character = null;
    this.canvas.remove();
  }

  private readonly tick = (now: number): void => {
    this.raf = requestAnimationFrame(this.tick);
    const dt = this.before ? (now - this.before) / 1000 : 0;
    this.before = now;
    if (this.character) this.update(dt);
  };

  private goal(): Pose | null {
    const c = this.character;
    if (!c) return null;
    return this.art.facePose(c, this.expression ?? c.face?.expression ?? 'neutral', (this.state.mouth ?? null) as Viseme | null);
  }

  private resizeCanvas(): void {
    const scale = SCALE[this.view.quality];
    this.canvas.width = Math.round(this.art.size.width * scale);
    this.canvas.height = Math.round(this.art.size.height * scale);
  }

  private draw(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx || !this.character) return;
    this.face ??= this.goal();
    const { width, height } = this.canvas;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!this.backdrop.draw(ctx, width, height) && this.view.background) {
      ctx.fillStyle = this.view.background;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.scale(width / this.art.size.width, height / this.art.size.height);
    this.art.draw(ctx, withHidden(this.registry, this.character, this.view.hidden), {
      ...this.motion.frame(this.view),
      face: this.face!,
      blink: this.view.blink ? (this.state.blink ?? 0) : 0,
    });
  }
}
