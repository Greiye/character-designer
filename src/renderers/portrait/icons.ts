import { IconQueue, iconCharacter, type OptionIcons } from '../../core/icons';
import { DEFAULT_VIEW_OPTIONS, type ViewOptions } from '../../core/options';
import { withStandIns } from '../../core/renderer';
import type { PartRegistry } from '../../core/registry';
import type { CharacterData, PartId, SlotId } from '../../core/types';
import { PortraitMotion } from './motion';
import type { PortraitArt } from './types';

/** Option icons cut from still portraits. */
export class PortraitIcons<Pose> implements OptionIcons {
  private readonly queue = new IconQueue();
  private readonly still = new PortraitMotion().frame({ ...DEFAULT_VIEW_OPTIONS });
  private finish = DEFAULT_VIEW_OPTIONS.portraitFinish;

  constructor(
    private readonly registry: PartRegistry,
    private readonly art: PortraitArt<Pose>,
  ) {}

  setOptions(options: ViewOptions): void {
    this.finish = options.portraitFinish;
  }

  draw(target: HTMLCanvasElement, character: CharacterData, slot: SlotId, part: PartId, signal?: AbortSignal): Promise<boolean> {
    const crop = this.art.icons?.[slot];
    if (!crop) return Promise.resolve(false);
    return this.cut(target, iconCharacter(this.registry, character, slot, part, crop), slot, crop, signal);
  }

  /** The portrait as it is, as tall as fits. */
  drawLook(target: HTMLCanvasElement, character: CharacterData, signal?: AbortSignal): Promise<boolean> {
    const { width, height } = this.art.size;
    const size = Math.min(height, (width * target.height) / target.width);
    return this.cut(target, character, 'look', { x: (width - (size * target.width) / target.height) / 2, y: height - size, size }, signal);
  }

  private cut(target: HTMLCanvasElement, shown: CharacterData, kind: string, crop: { x: number; y: number; size: number }, signal?: AbortSignal): Promise<boolean> {
    const { finish } = this;
    shown = withStandIns(this.registry, shown, () => false);
    return this.queue.draw(target, shown, kind, this.finish, signal, async () => {
      const canvas = document.createElement('canvas');
      canvas.width = target.width;
      canvas.height = target.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const scale = target.height / crop.size;
        ctx.scale(scale, scale);
        ctx.translate(-crop.x, -crop.y);
        this.art.draw(ctx, shown, { ...this.still, face: this.art.facePose(shown, 'neutral', null), blink: 0, finish });
      }
      return canvas;
    });
  }

  dispose(): void {
    void this.queue.stop();
  }
}
