import { isLock, type LockId } from '../core/locks';
import type { PartRegistry } from '../core/registry';

/** How someone likes the sidebar. Kept in the browser, shared by all characters, never in a character file. */
export interface SidebarPrefs {
  collapsed: boolean;
  locks: Set<LockId>;
  /** Part ids, and pose ids as `pose:sit`. */
  favorites: Set<string>;
}

export function readPrefs(key: string | null, registry: PartRegistry): SidebarPrefs {
  const prefs: SidebarPrefs = { collapsed: false, locks: new Set(), favorites: new Set() };
  if (!key) return prefs;
  try {
    const raw = JSON.parse(localStorage.getItem(`${key}:sidebar`) ?? '{}') as Record<string, unknown>;
    prefs.collapsed = raw.collapsed === true;
    if (Array.isArray(raw.locks)) prefs.locks = new Set(raw.locks.filter((id): id is LockId => isLock(registry, id)));
    // Ids of parts from another version stay, in case it comes back.
    if (Array.isArray(raw.favorites)) prefs.favorites = new Set(raw.favorites.filter((id): id is string => typeof id === 'string'));
  } catch {
    // Blocked storage or a broken entry: start fresh.
  }
  return prefs;
}

export function savePrefs(key: string | null, { collapsed, locks, favorites }: SidebarPrefs): void {
  if (!key) return;
  try {
    localStorage.setItem(`${key}:sidebar`, JSON.stringify({ collapsed, locks: [...locks], favorites: [...favorites] }));
  } catch {
    // Best effort, as for the autosave.
  }
}

/** Whether every word someone typed starts a word of the texts. */
export function matches(query: string, ...texts: (string | undefined)[]): boolean {
  const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const words = plain(texts.filter(Boolean).join(' ')).split(/[^\p{L}\p{N}]+/u);
  return plain(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean).every((q) => words.some((w) => w.startsWith(q)));
}
