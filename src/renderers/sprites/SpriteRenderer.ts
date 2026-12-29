import { DEFAULT_VIEW_OPTIONS, mergeViewOptions, withHidden, type ViewOptionKey, type ViewOptions } from '../../core/options';
import type { PartRegistry } from '../../core/registry';
import type { OptionIcons } from '../../core/icons';
import type { CharacterRenderer, StageChoice } from '../../core/renderer';
import type { CharacterData } from '../../core/types';
import { DIRECTIONS, turnDirection, type Direction } from '../../sprites/directions';
import { SpritePlayer } from '../../sprites/player';
import { frameRect } from '../../sprites/sheet';
import { Backdrop } from '../backdrop';
import type { AnimationInfo, ThreePack } from '../three/types';
import { spriteIcons } from './icons';
import { DEFAULT_SPRITE_OPTIONS, SpriteBaker, type SpriteOptions, type SpriteSheet } from './SpriteBaker';

/** What plays when a clip ends has to be on the sheet too. */
function withFollowers(clips: Record<string, AnimationInfo>, name: string): string[] {
  const out: string[] = [];
  for (let at: string | undefined = name; at && clips[at] && !out.includes(at); at = clips[at]!.next) out.push(at);
  return out;
}

/**
 * The maker's 2D view: the character as an eight-direction sprite. It plays
 * the very sheet an export writes. Drag, or use the arrow keys, to turn it.
 */
export class SpriteRenderer implements CharacterRenderer {
  readonly kind = 'sprites';
  readonly viewOptions: readonly ViewOptionKey[];
  readonly scenes: readonly StageChoice[];
  private readonly backdrop: Backdrop;
  readonly canvas = document.createElement('canvas');
  private readonly baker: SpriteBaker;
  private options: SpriteOptions = { ...DEFAULT_SPRITE_OPTIONS };
  private view: ViewOptions = { ...DEFAULT_VIEW_OPTIONS };
  private character: CharacterData | null = null;
  private clip: string;
  private readonly idle: string;
  private sheet: SpriteSheet | null = null;
  private player: SpritePlayer | null = null;
  private facing: Direction = 'S';
  private baking: Promise<void> | null = null;
  private stale = false;
  private frame = 0;
  private last = 0;
  private abort = new AbortController();
  private observer: ResizeObserver | null = null;
  private readonly listeners = new Set<() => void>();
  private optionIcons: OptionIcons | null = null;
  private readonly previews = new Map<Direction, HTMLCanvasElement>();

  constructor(
    readonly registry: PartRegistry,
    private readonly pack: ThreePack,
    /** `scenes`: backgrounds people can pick (the `scene` view option); their `image` fills the view, not the sprites. */
    options: { scenes?: readonly StageChoice[] } = {},
  ) {
    this.backdrop = new Backdrop(options.scenes, () => this.paint());
    this.scenes = this.backdrop.scenes;
    this.viewOptions = ['speed', 'hidden', 'zoom', ...(this.scenes.length ? (['scene'] as const) : []), 'background'];
    this.baker = new SpriteBaker(registry, pack);
    this.clip = this.idle = pack.idleAnimation ?? Object.keys(this.baker.clips)[0]!;
    this.canvas.className = 'cd-canvas-3d cd-canvas-sprites';
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Sprite. Use the left and right arrow keys to turn it.');
    this.canvas.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: 1, ArrowRight: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      this.direction = turnDirection(this.facing, step);
    });
    this.canvas.addEventListener('pointerdown', (event) => this.drag(event));
  }

  /** Called when the clip, direction, options or sheet change. Returns a function that stops it. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  get clips(): Record<string, AnimationInfo> {
    return this.baker.clips;
  }

  get playing(): string {
    return this.clip;
  }

  /** Plays a clip, once it is drawn. */
  play(name: string): Promise<void> {
    if (!this.baker.clips[name]) return Promise.resolve();
    if (name === this.clip && this.player) {
      this.player.play(name, true);
      return Promise.resolve();
    }
    this.clip = name;
    this.changed();
    return this.bake();
  }

  get direction(): Direction {
    return this.facing;
  }

  set direction(direction: Direction) {
    if (direction === this.facing) return;
    this.facing = direction;
    this.changed();
  }

  get spriteOptions(): SpriteOptions {
    return { ...this.options };
  }

  setSpriteOptions(options: Partial<SpriteOptions>): Promise<void> {
    this.options = { ...this.options, ...options };
    this.optionIcons?.changed?.();
    this.changed();
    return this.bake();
  }

  /** Draws any clips of the character as shown into one sheet. */
  exportSheet(clips: readonly string[], progress?: (done: number) => void): Promise<SpriteSheet> {
    if (!this.character) return Promise.reject(new Error('Nothing to draw yet'));
    return this.baker.bake(this.shown(this.character), clips, this.options, { signal: this.abort.signal, progress });
  }

  /** A canvas that always shows the current frame from this direction. */
  preview(direction: Direction): HTMLCanvasElement {
    let canvas = this.previews.get(direction);
    if (!canvas) this.previews.set(direction, (canvas = document.createElement('canvas')));
    return canvas;
  }

  mount(container: HTMLElement): void {
    container.appendChild(this.canvas);
    this.observer = new ResizeObserver(() => this.paint());
    this.observer.observe(container);
    const tick = (now: number) => {
      const dt = Math.min(0.25, (now - this.last) / 1000);
      this.last = now;
      const before = this.player && `${this.player.playing}/${this.player.frame}`;
      this.player?.update(dt * this.view.speed);
      if (this.player && `${this.player.playing}/${this.player.frame}` !== before) this.paint();
      this.frame = requestAnimationFrame(tick);
    };
    this.last = performance.now();
    this.frame = requestAnimationFrame(tick);
  }

  async render(character: CharacterData): Promise<void> {
    const rest = this.restClip(character);
    // A new pose shows right away; otherwise the clip people picked goes on.
    const changed = rest !== this.restClip(this.character);
    if (changed) this.clip = rest;
    this.character = character;
    if (changed) this.changed();
    await this.bake();
  }

  setOptions(options: Partial<ViewOptions>): void {
    const hidden = this.view.hidden.join();
    this.view = mergeViewOptions(this.view, options);
    this.backdrop.show(this.view.scene);
    if (this.character && hidden !== this.view.hidden.join()) void this.bake().catch(() => {});
    this.paint();
  }

  resize(): void {
    this.paint();
  }

  /** Option icons as sprites, in the current style. */
  icons(): OptionIcons | null {
    return (this.optionIcons = spriteIcons(this.registry, this.pack, () => this.options));
  }

  /** The current frame, four times its size for pixel art. */
  exportImage(): Promise<Blob> {
    const { player } = this;
    if (!player) return Promise.reject(new Error('Nothing to draw yet'));
    const clip = player.clips[player.playing]!;
    const scale = this.options.style === 'pixel' ? 4 : 1;
    const out = document.createElement('canvas');
    out.width = clip.width * scale;
    out.height = clip.height * scale;
    const ctx = out.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    player.draw(ctx, clip.origin.x * scale, clip.origin.y * scale, scale);
    return new Promise((resolve, reject) => out.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG export failed')))));
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.abort.abort();
    this.observer?.disconnect();
    this.listeners.clear();
    this.canvas.remove();
    this.baker.dispose();
  }

  /** The clip a character stands in: its pose, or the idle clip. */
  private restClip(character: CharacterData | null): string {
    const pose = character?.pose;
    return pose && this.baker.clips[pose] ? pose : this.idle;
  }

  private shown(character: CharacterData): CharacterData {
    return withHidden(this.registry, character, this.view.hidden);
  }

  /** Redraws the sheet. While one is being drawn, only the newest wish waits, so dragging a slider keeps showing results. */
  private bake(): Promise<void> {
    if (!this.character) return Promise.resolve();
    this.stale = true;
    this.baking ??= (async () => {
      try {
        while (this.stale && this.character && !this.abort.signal.aborted) {
          this.stale = false;
          const { clip } = this;
          const sheet = await this.exportSheet(withFollowers(this.baker.clips, clip));
          const old = this.player;
          const player = new SpritePlayer(sheet.canvas, sheet.data, clip);
          // The same clip goes on where it was.
          if (old && old.rest === clip) {
            player.play(old.playing);
            player.update((old.frame * old.clips[old.playing]!.frameMs) / 1000);
          }
          this.sheet = sheet;
          this.player = player;
          this.changed();
        }
      } catch (error) {
        if (!this.abort.signal.aborted) throw error;
      } finally {
        this.baking = null;
      }
    })();
    return this.baking;
  }

  private changed(): void {
    this.paint();
    for (const listener of this.listeners) listener();
  }

  private paint(): void {
    const { canvas, player } = this;
    const box = canvas.parentElement;
    if (!box || !player) return;
    const ratio = window.devicePixelRatio || 1;
    const [w, h] = [Math.max(1, Math.round(box.clientWidth * ratio)), Math.max(1, Math.round(box.clientHeight * ratio))];
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    this.backdrop.draw(ctx, w, h);
    const clip = player.clips[player.playing]!;
    // Sized by the character, not the frame, so a wide swing doesn't shrink it unless it has to.
    const { size } = this.options;
    let scale = Math.min((h * 0.8) / size, (h * 0.96) / clip.height, (w * 0.96) / clip.width) * this.view.zoom;
    const pixel = this.options.style === 'pixel';
    if (pixel && scale > 1) scale = Math.floor(scale);
    ctx.imageSmoothingEnabled = !pixel;
    ctx.imageSmoothingQuality = 'high';
    player.direction = this.facing;
    player.draw(ctx, w / 2, h / 2 - (clip.height / 2 - clip.origin.y) * scale, scale);
    for (const [direction, small] of this.previews) this.paintPreview(small, direction, player);
  }

  private paintPreview(canvas: HTMLCanvasElement, direction: Direction, player: SpritePlayer): void {
    const clip = player.clips[player.playing]!;
    if (canvas.width !== clip.width || canvas.height !== clip.height) [canvas.width, canvas.height] = [clip.width, clip.height];
    const ctx = canvas.getContext('2d');
    if (!ctx || !this.sheet) return;
    const { x, y, w, h } = frameRect(clip, direction, player.frame);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(this.sheet.canvas, x, y, w, h, 0, 0, w, h);
  }

  private drag(event: PointerEvent): void {
    const from = DIRECTIONS.indexOf(this.facing);
    const { canvas } = this;
    canvas.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => (this.direction = turnDirection(DIRECTIONS[from]!, Math.round((event.clientX - e.clientX) / 45)));
    const stop = () => {
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', stop);
      canvas.removeEventListener('pointercancel', stop);
    };
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
  }
}
