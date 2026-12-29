import { directionFrom, type Direction } from './directions';
import { frameRect, type SpriteClip, type SpriteSheetData } from './sheet';

/** Plays a sprite sheet on a 2D canvas. No three.js, no designer: this is all a game needs. */
export class SpritePlayer {
  direction: Direction = 'S';
  private name: string;
  private time = 0;

  constructor(
    public image: CanvasImageSource,
    readonly data: SpriteSheetData,
    /** Clip to start with, and to go back to when one ends (default: `idle`, or the first on the sheet). */
    readonly rest = data.meta.sprites.clips.idle ? 'idle' : Object.keys(data.meta.sprites.clips)[0]!,
  ) {
    this.name = rest;
  }

  get clips(): Record<string, SpriteClip> {
    return this.data.meta.sprites.clips;
  }

  get playing(): string {
    return this.name;
  }

  /** The frame showing now. */
  get frame(): number {
    const clip = this.clips[this.name]!;
    return Math.min(clip.frames - 1, Math.floor(this.time / clip.frameMs));
  }

  /** Starts a clip. One that is already playing carries on, so this can be called every tick; `restart` starts it over. Unknown names do nothing. */
  play(name: string, restart = false): boolean {
    if (!this.clips[name]) return false;
    if (name !== this.name || restart) [this.name, this.time] = [name, 0];
    return true;
  }

  /** Turns towards a movement or aim on the screen (`y` down). (0, 0) keeps the direction. */
  face(x: number, y: number): void {
    this.direction = directionFrom(x, y) ?? this.direction;
  }

  /** Moves on by `dt` seconds. */
  update(dt: number): void {
    this.time += dt * 1000;
    for (;;) {
      const clip = this.clips[this.name]!;
      const length = clip.frames * clip.frameMs;
      if (this.time < length) return;
      if (clip.loop) {
        this.time %= length;
        return;
      }
      if (clip.hold) {
        this.time = length;
        return;
      }
      const next = clip.next && this.clips[clip.next] ? clip.next : this.rest;
      this.time -= length;
      // Nothing to go back to: the sheet's only clip starts over.
      if (next === this.name) this.time %= length;
      this.name = next;
    }
  }

  /** Draws the current frame with the feet at (x, y). */
  draw(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1): void {
    const clip = this.clips[this.name]!;
    const { x: sx, y: sy, w, h } = frameRect(clip, this.direction, this.frame);
    ctx.drawImage(this.image, sx, sy, w, h, Math.round(x - clip.origin.x * scale), Math.round(y - clip.origin.y * scale), w * scale, h * scale);
  }
}
