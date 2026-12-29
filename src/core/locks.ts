/**
 * What Randomize leaves alone. A lock is a plain string, so an app can keep
 * them however it likes. They are a setting of the editor, never part of the
 * character file.
 */
import type { PartRegistry } from './registry';
import type { CategoryId, SlotId, TintChannelId } from './types';

export type LockId = `slot:${SlotId}` | `tint:${TintChannelId}` | 'expression' | 'shape' | `shape:${CategoryId}` | 'skin' | 'stats' | 'personality';

export const slotLock = (slot: SlotId): LockId => `slot:${slot}`;
export const tintLock = (channel: TintChannelId): LockId => `tint:${channel}`;

/** The sliders of a tab, e.g. the body's proportions. Without a category, the face shape. */
export const shapeLock = (category?: CategoryId): LockId => (category ? `shape:${category}` : 'shape');

export function isLock(registry: PartRegistry, id: unknown): id is LockId {
  if (typeof id !== 'string') return false;
  if (id.startsWith('slot:')) return !!registry.slot(id.slice(5));
  if (id.startsWith('tint:')) return !!registry.channel(id.slice(5));
  if (id.startsWith('shape:')) return registry.categories.some((c) => c.id === id.slice(6));
  return ['expression', 'shape', 'skin', 'stats', 'personality'].includes(id);
}
