import type { FaceAnimationTarget, FaceState, Viseme } from '../../core/animator';
import { DEFAULT_VIEW_OPTIONS, mergeViewOptions, withHidden, type ViewOptionKey, type ViewOptions } from '../../core/options';
import type { PartRegistry } from '../../core/registry';
import type { OptionIcons } from '../../core/icons';
import { withStandIns, type CharacterRenderer, type StageChoice } from '../../core/renderer';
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
/** Radians a drag across the whole canvas turns the figure. */
const DRAG_ACROSS = Math.PI * 1.5;
/** Height of the eyes on the canvas, which is where it looks from. */
const EYES = 0.36;
/** An arrow key's step. */
const KEY_TURN = Math.PI / 12;

export interface PortraitOptions {
  /** Draw frames on its own (default). With false, call `update(dt)` yourself. */
  animate?: boolean;
  /** Canvas to draw on, e.g. one of a game's. */
  canvas?: HTMLCanvasElement;
  /** People can turn the portrait by dragging, and it looks at the mouse (default). */
  interactive?: boolean;
  /** Backgrounds people can pick (the `scene` view option); their `image` fills the canvas. */
  scenes?: readonly StageChoice[];
}

/**
 * A moving bust portrait, for dialogue boxes and profile cards. It breathes,
 * glances around and its hair sways; `FaceAnimator` makes it blink and talk.
 * Dragging sideways turns it all the way round, and it looks at the mouse.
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
      ...(options.interactive === false ? [] : (['lookAtPointer'] as const)), 'rotate', 'rotateSpeed', 'hidden', ...(this.scenes.length ? (['scene'] as const) : []), 'background', 'portraitFinish', 'quality',
    ];
    this.canvas = options.canvas ?? document.createElement('canvas');
    this.canvas.classList.add('cd-canvas-2d');
    this.resizeCanvas();
  }

  mount(container: HTMLElement): void {
    container.appendChild(this.canvas);
    if (this.options.interactive !== false) this.listen();
    if (this.options.animate !== false && !this.raf) this.raf = requestAnimationFrame(this.tick);
  }

  async render(character: CharacterData): Promise<void> {
    this.character = withStandIns(this.registry, character, () => false);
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

  /** Degrees the figure is turned: 0 faces the viewer, 90 the viewer's right, 180 away. */
  get turn(): number {
    return ((this.motion.yaw * 180) / Math.PI + 360) % 360;
  }

  /** Turns the figure to an angle in degrees, the short way round. `jump` skips the movement. */
  setTurn(degrees: number, jump = false): void {
    this.motion.turnTo((degrees * Math.PI) / 180, jump);
    if (jump) this.draw();
  }

  /** Looks at a place on the page, or back at the viewer (null). Follows the mouse by itself unless `interactive` is false. */
  lookAt(point: { clientX: number; clientY: number } | null): void {
    if (!point) return this.motion.lookAt(null);
    const box = this.canvas.getBoundingClientRect();
    // Close by it matters more where exactly; far off only the direction does.
    const away = (d: number) => d / (Math.abs(d) + Math.max(1, box.height) * 0.3);
    this.motion.lookAt([away(point.clientX - box.left - box.width / 2), away(point.clientY - box.top - box.height * EYES)]);
  }

  /** Moves on by `dt` seconds and draws. Runs by itself unless `animate` is false. */
  update(dt: number): void {
    this.motion.lids = this.view.blink ? (this.state.blink ?? 0) : 0;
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
    this.listening?.abort();
    this.listening = null;
    this.raf = 0;
    this.before = 0;
    this.character = null;
    this.canvas.remove();
  }

  private listening: AbortController | null = null;

  private listen(): void {
    if (this.listening) return;
    this.listening = new AbortController();
    const { signal } = this.listening;
    const { canvas, motion } = this;
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'slider');
    canvas.setAttribute('aria-label', 'Portrait. Drag or use the left and right arrow keys to turn it');
    canvas.setAttribute('aria-valuemin', '0');
    canvas.setAttribute('aria-valuemax', '360');
    const tell = () => canvas.setAttribute('aria-valuenow', String(Math.round(this.turn)));
    tell();
    canvas.style.cursor = 'grab';
    // Sideways turns; up and down still scrolls the page.
    canvas.style.touchAction = 'pan-y';

    let drag: { id: number; x: number; time: number } | null = null;
    const drop = (e: PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      canvas.style.cursor = 'grab';
      motion.release();
      tell();
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (drag || e.button) return;
      drag = { id: e.pointerId, x: e.clientX, time: e.timeStamp };
      motion.dragBy(0, 1); // stops a turn that is still going
      canvas.setPointerCapture?.(e.pointerId);
      canvas.style.cursor = 'grabbing';
    }, { signal });
    canvas.addEventListener('pointermove', (e) => {
      if (drag?.id !== e.pointerId || e.clientX === drag.x) return;
      const width = canvas.getBoundingClientRect().width || canvas.width;
      motion.dragBy(((e.clientX - drag.x) / width) * DRAG_ACROSS, (e.timeStamp - drag.time) / 1000);
      drag.x = e.clientX;
      drag.time = e.timeStamp;
    }, { signal });
    canvas.addEventListener('pointerup', drop, { signal });
    canvas.addEventListener('pointercancel', drop, { signal });
    canvas.addEventListener('dblclick', () => this.setTurn(0), { signal });
    canvas.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? KEY_TURN : e.key === 'ArrowLeft' ? -KEY_TURN : 0;
      if (!step && e.key !== 'Home') return;
      e.preventDefault();
      const to = step ? motion.heading + step : 0;
      motion.turnTo(to);
      canvas.setAttribute('aria-valuenow', String(Math.round(((to * 180) / Math.PI + 720) % 360)));
    }, { signal });

    const follow = (e: PointerEvent) => this.lookAt(e);
    window.addEventListener('pointermove', follow, { signal, passive: true });
    window.addEventListener('pointerdown', follow, { signal, passive: true });
    // A lifted finger or a mouse that left the page is no longer there to look at.
    window.addEventListener('pointerup', (e) => e.pointerType === 'touch' && this.lookAt(null), { signal });
    window.addEventListener('pointercancel', () => this.lookAt(null), { signal });
    document.documentElement.addEventListener('pointerleave', () => this.lookAt(null), { signal });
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
      finish: this.view.portraitFinish,
    });
  }
}
