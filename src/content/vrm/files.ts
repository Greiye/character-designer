import type { ModelData } from '../../core/model';
import { readVrm } from './file';

/** Where avatars' files come from. */
export interface VrmFiles {
  get(id: string): Promise<ArrayBuffer | null>;
  /** Checks and keeps a file. The same file always gets the same id. */
  add(data: ArrayBuffer): Promise<ModelData>;
}

/** The same, with a look at what someone added. */
export interface ModelShelf extends VrmFiles {
  /** `called` is for files that don't name themselves. */
  add(data: ArrayBuffer, called?: string): Promise<ModelData>;
  list(): Promise<ModelData[]>;
  remove(id: string): Promise<void>;
}

interface Kept {
  id: string;
  name: string;
  data: ArrayBuffer;
}

const DATABASE = 'character-designer-models';
const vrmName = (data: ArrayBuffer) => readVrm(data).title;

/** Things kept in this browser under their id. Browsers that block storage keep them until the page closes. */
export function browserStore<T extends { id: string }>(database: string) {
  const memory = new Map<string, T>();
  let opening: Promise<IDBDatabase | null> | null = null;
  const open = () =>
    (opening ??= new Promise((resolve) => {
      try {
        const request = indexedDB.open(database, 1);
        request.onupgradeneeded = () => request.result.createObjectStore('models', { keyPath: 'id' });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    }));
  const run = async <R>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<R>): Promise<R | undefined> => {
    const db = await open();
    if (!db) return undefined;
    return new Promise<R>((resolve, reject) => {
      const transaction = db.transaction('models', mode);
      const request = work(transaction.objectStore('models'));
      // A full disk only shows when the transaction ends.
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = transaction.onerror = () => reject(transaction.error ?? request.error);
    });
  };
  return {
    get: async (id: string): Promise<T | undefined> => memory.get(id) ?? (await run<T | undefined>('readonly', (s) => s.get(id))),
    /** False when it only lasts until the page closes. */
    async put(item: T): Promise<boolean> {
      const stored = (await run('readwrite', (s) => s.put(item)).catch(() => undefined)) !== undefined;
      if (stored) memory.delete(item.id);
      else memory.set(item.id, item);
      return stored;
    },
    async all(): Promise<T[]> {
      const stored = (await run<T[]>('readonly', (s) => s.getAll()).catch(() => undefined)) ?? [];
      return [...stored.filter(({ id }) => !memory.has(id)), ...memory.values()];
    },
    async remove(id: string): Promise<void> {
      memory.delete(id);
      await run('readwrite', (s) => s.delete(id)).catch(() => undefined);
    },
  };
}

/** The avatars that ship with a page (id to address), and those someone added, kept in this browser only. */
export function vrmFiles(shipped: Record<string, string> = {}, { database = DATABASE, nameOf = vrmName } = {}): ModelShelf {
  const kept = browserStore<Kept>(database);
  return {
    async get(id) {
      const url = Object.hasOwn(shipped, id) ? shipped[id] : undefined;
      if (url) {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Couldn't download ${url} (${response.status})`);
        return response.arrayBuffer();
      }
      return (await kept.get(id))?.data ?? null;
    },
    async add(data, called = '') {
      const name = (nameOf(data) || called).slice(0, 60);
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
      const id = `file-${Array.from(hash.subarray(0, 12), (b) => b.toString(16).padStart(2, '0')).join('')}`;
      await kept.put({ id, name, data });
      return { id, name };
    },
    async list() {
      return (await kept.all()).map(({ id, name }) => ({ id, name }));
    },
    remove: (id) => kept.remove(id),
  };
}
