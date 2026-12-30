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

/** The avatars that ship with a page (id to address), and those someone added, kept in this browser only. */
export function vrmFiles(shipped: Record<string, string> = {}, { database = DATABASE, nameOf = vrmName } = {}): ModelShelf {
  /** For browsers that block storage: they last until the page closes. */
  const memory = new Map<string, Kept>();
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
  const run = async <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> => {
    const db = await open();
    if (!db) return undefined;
    return new Promise<T>((resolve, reject) => {
      const transaction = db.transaction('models', mode);
      const request = work(transaction.objectStore('models'));
      // A full disk only shows when the transaction ends.
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = transaction.onerror = () => reject(transaction.error ?? request.error);
    });
  };
  return {
    async get(id) {
      const url = Object.hasOwn(shipped, id) ? shipped[id] : undefined;
      if (url) {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Couldn't download ${url} (${response.status})`);
        return response.arrayBuffer();
      }
      return (memory.get(id) ?? (await run<Kept | undefined>('readonly', (s) => s.get(id))))?.data ?? null;
    },
    async add(data, called = '') {
      const name = (nameOf(data) || called).slice(0, 60);
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
      const id = `file-${Array.from(hash.subarray(0, 12), (b) => b.toString(16).padStart(2, '0')).join('')}`;
      const kept = { id, name, data };
      const stored = await run('readwrite', (s) => s.put(kept)).catch(() => undefined);
      if (stored === undefined) memory.set(id, kept);
      return { id, name };
    },
    async list() {
      const stored = (await run<Kept[]>('readonly', (s) => s.getAll()).catch(() => undefined)) ?? [];
      return [...stored, ...memory.values()].map(({ id, name }) => ({ id, name }));
    },
    async remove(id) {
      memory.delete(id);
      await run('readwrite', (s) => s.delete(id)).catch(() => undefined);
    },
  };
}
