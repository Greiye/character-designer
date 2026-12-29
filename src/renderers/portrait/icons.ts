import { IconQueue, iconCharacter, type OptionIcons } from '../../core/icons';
import { DEFAULT_VIEW_OPTIONS } from '../../core/options';
import type { PartRegistry } from '../../core/registry';
import type { CharacterData, PartId, SlotId } from '../../core/types';
import { PortraitMotion } from './motion';
import type { PortraitArt } from './types';

/** Option icons cut from still portraits. */
export class PortraitIcons<Pose> implements OptionIcons {
  private readonly queue = new IconQueue();
  private readonly still = new PortraitMotion().frame({ ...DEFAULT_VIEW_OPTIONS });

  constructor(
    private readonly registry: PartRegistry,
    private readonly art: PortraitArt<Pose>,
  ) {}

  draw(target: HTMLCanvasElement, character: CharacterData, slot: SlotId, part: PartId, signal?: AbortSignal): Promise<boolean> {
    const crop = this.art.icons?.[slot];
    if (!crop) return Promise.resolve(false);
    const shown = iconCharacter(this.registry, character, slot, part, crop);
    return this.queue.draw(target, shown, slot, '', signal, async () => {
      const canvas = document.createElement('canvas');
      canvas.width = target.width;
      canvas.height = target.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const scale = target.height / crop.size;
        ctx.scale(scale, scale);
        ctx.translate(-crop.x, -crop.y);
        this.art.draw(ctx, shown, { ...this.still, face: this.art.facePose(shown, 'neutral', null), blink: 0 });
      }
      return canvas;
    });
  }

  dispose(): void {
    void this.queue.stop();
  }
}
