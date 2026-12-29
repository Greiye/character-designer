import { DEFAULT_VIEW_OPTIONS, mergeViewOptions, withHidden, type ViewOptionKey, type ViewOptions } from '../../core/options';
import { setPart } from '../../core/character';
import { keepPiecesOff } from '../../core/pieces';
import type { PartRegistry } from '../../core/registry';
import { withStandIns, type CharacterRenderer, type StageChoice } from '../../core/renderer';
import type { CharacterData, PartId, SlotId } from '../../core/types';
import { planIcon, planLayers, type PlannedLayer } from './plan';
import type { LayerMove, Layered2DPack, Rect } from './types';

type Ctx2D = CanvasRenderingContext2D;

/** Loads each image once and shares it between the main view and thumbnails. */
export class ImageCache {
  private readonly images = new Map<string, Promise<HTMLImageElement>>();

  load(src: string): Promise<HTMLImageElement> {
    let pending = this.images.get(src);
    if (!pending) {
      pending = new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`Failed to load layer image: ${src.slice(0, 80)}`));
        img.src = src;
      });
      pending.catch(() => this.images.delete(src));
      this.images.set(src, pending);
    }
    return pending;
  }
}

export interface Layered2DOptions {
  /** Background behind the character; omit for transparent. */
  background?: string;
  cache?: ImageCache;
  /** Backgrounds people can pick (the `scene` view option); their `image` fills the canvas. */
  scenes?: readonly StageChoice[];
}

/**
 * Stacks full-canvas layers back to front. Tinted layers are multiplied by
 * their channel color, then masked back to the layer's own alpha.
 */
export class Layered2DRenderer implements CharacterRenderer {
  readonly kind = '2d';
  readonly poses = false;
  readonly viewOptions: readonly ViewOptionKey[];
  readonly scenes: readonly StageChoice[];
  private view: ViewOptions = { ...DEFAULT_VIEW_OPTIONS };
  private last: CharacterData | null = null;
  readonly canvas: HTMLCanvasElement;
  private readonly cache: ImageCache;
  private readonly scratch: HTMLCanvasElement;
  private readonly buffer: HTMLCanvasElement;
  private readonly thumbBuffer: HTMLCanvasElement;
  private maskBuffer: HTMLCanvasElement | null = null;
  private container: HTMLElement | null = null;
  private token = 0;

  constructor(
    readonly registry: PartRegistry,
    readonly pack: Layered2DPack,
    private readonly options: Layered2DOptions = {},
  ) {
    this.scenes = (options.scenes ?? []).filter((s) => s.image);
    this.viewOptions = ['hidden', ...(this.scenes.length ? (['scene'] as const) : []), 'background'];
    this.cache = options.cache ?? new ImageCache();
    this.canvas = makeCanvas(pack.canvas.width, pack.canvas.height);
    this.canvas.className = 'cd-canvas-2d';
    this.scratch = makeCanvas(pack.canvas.width, pack.canvas.height);
    this.buffer = makeCanvas(pack.canvas.width, pack.canvas.height);
    this.thumbBuffer = makeCanvas(pack.canvas.width, pack.canvas.height);
  }

  mount(container: HTMLElement): void {
    this.container = container;
    container.appendChild(this.canvas);
  }

  setOptions(options: Partial<ViewOptions>): void {
    this.view = mergeViewOptions(this.view, options);
    if (this.last) void this.render(this.last).catch(() => {}); // a missing image was reported by the first render
  }

  async render(character: CharacterData): Promise<void> {
    this.last = character;
    character = this.drawable(withHidden(this.registry, character, this.view.hidden));
    const token = ++this.token;
    const ctx = this.buffer.getContext('2d');
    if (!ctx) return;
    const layers = planLayers(this.registry, this.pack, character);
    const backdrop = this.scenes.find((s) => s.id === this.view.scene)?.image;
    // Without its picture (offline, say) the character still shows.
    const [images, behind] = await Promise.all([this.loadAll(layers), backdrop ? this.cache.load(backdrop).catch(() => null) : null]);
    if (token !== this.token) return; // a newer render started while images loaded
    this.compose(ctx, layers, images, { x: 0, y: 0, w: this.pack.canvas.width, h: this.pack.canvas.height }, behind ? 'transparent' : this.view.background);
    const out = this.canvas.getContext('2d');
    if (!out) return;
    out.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (behind) out.drawImage(behind, 0, 0, this.canvas.width, this.canvas.height);
    out.drawImage(this.buffer, 0, 0);
  }

  /** With stand-ins for what the pack has no art of. */
  private drawable(character: CharacterData): CharacterData {
    return withStandIns(this.registry, character, (id) => !!this.pack.parts[id]);
  }

  /**
   * Draws the character with `part` swapped into `slot`, cropped to the slot's
   * focus rect, into `target`; a part with an `icon` is pictured alone. The
   * designer uses this for option thumbnails.
   */
  async drawThumbnail(
    target: HTMLCanvasElement,
    character: CharacterData,
    slot: SlotId,
    part: PartId | null,
  ): Promise<void> {
    // In the part's own colors, if it brings some (a race's skin tones).
    const { tints, parts: worn } = setPart(this.registry, character, slot, part);
    const parts = { ...worn };
    for (const covering of this.pack.thumbnailWithout?.[slot] ?? []) parts[covering] = null;
    const variant = this.drawable(keepPiecesOff(this.registry, { ...character, parts, tints }, [slot])); // the option is the whole part
    const focus = this.pack.focus?.[slot] ?? { x: 0, y: 0, w: this.pack.canvas.width, h: this.pack.canvas.height };
    const shown = variant.parts[slot];
    const layers = (shown && planIcon(this.registry, this.pack, variant, shown)) || planLayers(this.registry, this.pack, variant);
    const images = await this.loadAll(layers);
    const ctx = target.getContext('2d');
    if (!ctx) return;
    const scale = Math.min(target.width / focus.w, target.height / focus.h);
    const w = focus.w * scale;
    const h = focus.h * scale;
    const full = this.thumbBuffer;
    const fullCtx = full.getContext('2d');
    if (!fullCtx) return;
    this.compose(fullCtx, layers, images, { x: 0, y: 0, w: this.pack.canvas.width, h: this.pack.canvas.height });
    ctx.clearRect(0, 0, target.width, target.height);
    ctx.drawImage(full, focus.x, focus.y, focus.w, focus.h, (target.width - w) / 2, (target.height - h) / 2, w, h);
  }

  exportImage(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      try {
        this.canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG export failed'))), 'image/png');
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  dispose(): void {
    this.token++;
    if (this.container && this.canvas.parentElement === this.container) this.container.removeChild(this.canvas);
    this.container = null;
  }

  private loadAll(layers: PlannedLayer[]): Promise<HTMLImageElement[]> {
    return Promise.all(layers.map((layer) => this.cache.load(layer.src)));
  }

  private compose(ctx: Ctx2D, layers: PlannedLayer[], images: HTMLImageElement[], area: Rect, color?: string | null): void {
    const { width, height } = this.pack.canvas;
    ctx.clearRect(area.x, area.y, area.w, area.h);
    const background = color ?? this.options.background;
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);
    }
    layers.forEach((layer, i) => {
      const img = images[i];
      if (!img) return;
      if (layer.tint) this.drawTinted(ctx, img, layer.tint, layer.moves);
      else drawLayer(ctx, img, width, height, layer.moves);
    });
  }

  private drawTinted(ctx: Ctx2D, img: HTMLImageElement, color: string, moves?: LayerMove[]): void {
    const { width, height } = this.pack.canvas;
    const s = this.scratch.getContext('2d');
    if (!s) return;
    s.globalCompositeOperation = 'source-over';
    s.clearRect(0, 0, width, height);
    drawLayer(s, img, width, height, moves);
    s.globalCompositeOperation = 'multiply';
    s.fillStyle = color;
    s.fillRect(0, 0, width, height);
    s.globalCompositeOperation = 'destination-in';
    if (moves) {
      // Moved pieces can't mask one by one, so mask with a copy.
      const m = (this.maskBuffer ??= makeCanvas(width, height));
      const mctx = m.getContext('2d');
      mctx?.clearRect(0, 0, width, height);
      if (mctx) drawLayer(mctx, img, width, height, moves);
      s.drawImage(m, 0, 0);
    } else s.drawImage(img, 0, 0, width, height);
    s.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.scratch, 0, 0);
  }
}

function drawLayer(ctx: Ctx2D, img: HTMLImageElement, width: number, height: number, moves?: LayerMove[]): void {
  if (!moves) {
    ctx.drawImage(img, 0, 0, width, height);
    return;
  }
  for (const { area, origin: [ox, oy], offset: [dx, dy] = [0, 0], scale: [sx, sy] = [1, 1] } of moves) {
    ctx.save();
    ctx.translate(ox + dx, oy + dy);
    ctx.scale(sx, sy);
    ctx.translate(-ox, -oy);
    ctx.beginPath();
    ctx.rect(area.x, area.y, area.w, area.h);
    ctx.clip();
    ctx.drawImage(img, 0, 0, width, height);
    ctx.restore();
  }
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}
