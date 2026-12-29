/** The `scene` view option for views drawn on a 2D canvas: the scene's picture behind the character. */
import type { StageChoice } from '../core/renderer';

export class Backdrop {
  /** The scenes that have a picture. */
  readonly scenes: readonly StageChoice[];
  private wanted: string | null = null;
  private image: HTMLImageElement | null = null;

  constructor(
    scenes: readonly StageChoice[] = [],
    /** A picture arrived: draw again. */
    private readonly onLoad: () => void = () => {},
  ) {
    this.scenes = scenes.filter((s) => s.image);
  }

  /** Picks a scene by id. Unknown ids and null show none. */
  show(id: string | null): void {
    const src = this.scenes.find((s) => s.id === id)?.image ?? null;
    if (src === this.wanted) return;
    this.wanted = src;
    this.image = null;
    if (!src) return;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      if (this.wanted !== src) return; // another one was picked meanwhile
      this.image = image;
      this.onLoad();
    };
    // Without its picture (offline, say) the character still shows.
    image.src = src;
  }

  /** Fills the canvas with the picture, cropped to fit. False when there is none. */
  draw(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
    const { image } = this;
    if (!image?.naturalWidth) return false;
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const [w, h] = [image.naturalWidth * scale, image.naturalHeight * scale];
    ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
    return true;
  }
}
