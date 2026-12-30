import { setPart } from './character';
import type { ViewOptions } from './options';
import type { PartRegistry } from './registry';
import type { CharacterData, PartId, SlotId } from './types';

/** Draws the designer's option icons in a view's own style. */
export interface OptionIcons {
  /**
   * Draws `character` with `part` in `slot` onto `target`. Resolves to false,
   * leaving `target` alone, when this view has no picture of the part.
   * `signal` drops a drawing that is no longer needed.
   */
  draw(target: HTMLCanvasElement, character: CharacterData, slot: SlotId, part: PartId, signal?: AbortSignal): Promise<boolean>;
  /** Draws the character as it is, whole and in its pose: for outfits and poses. Works like `draw`. */
  drawLook?(target: HTMLCanvasElement, character: CharacterData, signal?: AbortSignal): Promise<boolean>;
  /** The view's options; only those that change the style matter here (filters, texture style). */
  setOptions?(options: ViewOptions): void;
  /** Set by the designer: called when the pictures look different for a reason of the view's own. */
  changed?: () => void;
  dispose(): void;
}

/** How to picture the options of a slot on a 3D character. */
export interface IconShot {
  /** Bone or attach point to look at. */
  at: string;
  /** Height of the picture: in heads (crown to eyes, twice) or in body heights (floor to eyes). */
  size: number;
  unit: 'head' | 'body';
  /** Moves the middle of the picture up and to the viewer's right, in the same unit. */
  up?: number;
  right?: number;
  /** Turns the camera around the character, in degrees: 90 shows its left side, 180 its back. */
  turn?: number;
  /** Looks down from this many degrees. */
  above?: number;
  /** Slots that stay on. The rest are taken off, or go back to their default where they can't be empty. */
  keep: readonly SlotId[];
  /** What the picture has on in other slots, whatever the character wears: nothing over the shoes, short hair over the ears. */
  wear?: Readonly<Record<SlotId, PartId | null>>;
}

/** The character to draw for an option: the part on, whatever would cover it off, and a calm face and plain skin without paint. */
export function iconCharacter(registry: PartRegistry, character: CharacterData, slot: SlotId, part: PartId, { keep, wear }: Pick<IconShot, 'keep' | 'wear'>): CharacterData {
  const { parts, tints, shape, likeness } = setPart(registry, character, slot, part);
  const worn = Object.fromEntries(
    registry.slots.map((s) => {
      if (s.id === slot || keep.includes(s.id)) return [s.id, parts[s.id] ?? null];
      return [s.id, wear && s.id in wear ? wear[s.id]! : registry.defaultPartFor(s.id)];
    }),
  );
  const { piecesOff: _whole, pose: _pose, skin: _details, ...rest } = character;
  return {
    ...rest,
    parts: worn,
    tints,
    ...(shape ? { shape } : {}),
    // A face scan may bring hair of its own, over the option.
    ...(likeness ? { likeness: { ...likeness, hair: false } } : {}),
    face: { expression: 'neutral' },
  };
}

/** What a drawing of the character depends on. */
function drawingKey({ model, parts, piecesOff, tints, shape, likeness, pose, face, skin }: CharacterData): string {
  return JSON.stringify([model?.id ?? null, parts, tints, shape ?? null, likeness?.id ?? null, piecesOff ?? null, pose ?? null, face?.expression ?? null, skin ?? null]);
}

const KEPT = 240;

/**
 * Draws icons one at a time, with a pause for the page after each, and keeps
 * them, so going back to a tab or a style shows them at once.
 */
export class IconQueue {
  private readonly kept = new Map<string, HTMLCanvasElement>();
  private queue: Promise<unknown> = Promise.resolve();
  private stopped = false;

  /** `paint` draws the picture; `style` is anything else it depends on. */
  draw(target: HTMLCanvasElement, character: CharacterData, slot: SlotId, style: string, signal: AbortSignal | undefined, paint: () => Promise<CanvasImageSource>): Promise<boolean> {
    const key = `${slot}|${target.width}x${target.height}|${style}|${drawingKey(character)}`;
    const show = (picture: CanvasImageSource) => {
      const ctx = target.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, target.width, target.height);
      ctx.drawImage(picture, 0, 0);
    };
    const old = this.kept.get(key);
    if (old) {
      this.kept.delete(key); // to the end of the line
      this.kept.set(key, old);
      show(old);
      return Promise.resolve(true);
    }
    const run = this.queue.then(async () => {
      const over = () => this.stopped || !!signal?.aborted;
      if (over()) return true;
      await new Promise((resolve) => setTimeout(resolve));
      if (over()) return true;
      const copy = document.createElement('canvas');
      copy.width = target.width;
      copy.height = target.height;
      const picture = await paint();
      copy.getContext('2d')?.drawImage(picture, 0, 0, copy.width, copy.height);
      this.kept.set(key, copy);
      if (this.kept.size > KEPT) this.kept.delete(this.kept.keys().next().value!);
      if (!over()) show(copy);
      return true;
    });
    this.queue = run.catch(() => {});
    return run;
  }

  /** Stops drawing. Resolves when nothing is being drawn any more. */
  stop(): Promise<unknown> {
    this.stopped = true;
    this.kept.clear();
    return this.queue;
  }
}
