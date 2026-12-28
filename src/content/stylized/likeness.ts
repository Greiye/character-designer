/**
 * Personal face scans. A scan file (`*.face.json`) holds the difference
 * between the average head and one person's head on the same mesh, their skin
 * texture, and optionally their own hair and beard. The stylized look wears
 * the shape; photo skin and hair are for looks that can show them. It is private: the
 * designer keeps it in this browser (IndexedDB) and characters only store
 * its id, so sharing a character file never shares the face.
 */

export interface FaceScan {
  format: 'greiye.face';
  version: 1;
  id: string;
  name: string;
  /** Body the offsets are measured from. */
  body: string;
  /** Base-vertex offsets: indices (uint16) and deltas (int16 x3 times `scale`), base64. */
  shape: { index: string; delta: string; scale: number };
  /** Skin texture in the body's UV layout (data URL), and its average color. */
  skin: { image: string; mean: [number, number, number] };
  /** Hair and beard meshes fixed to the head, meters, in the body's bind pose. */
  hair?: {
    image: string;
    parts: { name: 'hair' | 'beard'; position: string; scale: number; normal: string; uv: string; index: string; /** Base vertices each vertex follows (3) and weights. */ ref?: string; weight?: string }[];
  };
  /** Parts and colors that suit the scan in the low-poly and 2D looks. */
  defaults?: { parts?: Record<string, string | null>; tints?: Record<string, string> };
}

export function readFaceScan(input: unknown): FaceScan {
  const raw = (typeof input === 'string' ? JSON.parse(input) : input) as Partial<FaceScan> | null;
  if (!raw || raw.format !== 'greiye.face') throw new Error('Not a face scan file');
  if (raw.version !== 1) throw new Error(`Face scan version ${String(raw.version)} is not supported`);
  if (typeof raw.id !== 'string' || !raw.shape || !raw.skin?.image.startsWith('data:image/')) throw new Error('Face scan file is incomplete');
  if (raw.hair && !raw.hair.image.startsWith('data:image/')) throw new Error('Face scan file is incomplete');
  return raw as FaceScan;
}

export function decodeBase64(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export interface FaceScanStore {
  /** Goes up on every change, so views know to reload. */
  readonly revision: number;
  get(id: string): Promise<FaceScan | null>;
  put(scan: FaceScan): Promise<void>;
  list(): Promise<{ id: string; name: string }[]>;
  remove(id: string): Promise<void>;
}

/** Keeps scans in memory only (tests, or browsers without storage). */
export function memoryFaceScans(initial: FaceScan[] = []): FaceScanStore {
  const scans = new Map(initial.map((s) => [s.id, s]));
  let revision = 0;
  return {
    get revision() {
      return revision;
    },
    get: async (id) => scans.get(id) ?? null,
    put: async (scan) => {
      revision++;
      scans.set(scan.id, scan);
    },
    list: async () => [...scans.values()].map(({ id, name }) => ({ id, name })),
    remove: async (id) => {
      revision++;
      scans.delete(id);
    },
  };
}

/** Keeps scans in this browser's IndexedDB. Falls back to memory where storage is blocked. */
export function browserFaceScans(dbName = 'character-designer-faces'): FaceScanStore {
  const memory = memoryFaceScans();
  let opening: Promise<IDBDatabase | null> | null = null;
  const open = () =>
    (opening ??= new Promise<IDBDatabase | null>((resolve) => {
      try {
        const request = indexedDB.open(dbName, 1);
        request.onupgradeneeded = () => request.result.createObjectStore('scans', { keyPath: 'id' });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    }));
  const run = async <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>, fallback: () => Promise<T>): Promise<T> => {
    const db = await open();
    if (!db) return fallback();
    return new Promise<T>((resolve, reject) => {
      const request = work(db.transaction('scans', mode).objectStore('scans'));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  };
  let revision = 0;
  return {
    get revision() {
      return revision;
    },
    get: async (id) => (await run<FaceScan | undefined>('readonly', (s) => s.get(id), async () => (await memory.get(id)) ?? undefined)) ?? null,
    put: async (scan) => {
      await run<unknown>('readwrite', (s) => s.put(scan) as IDBRequest<unknown>, () => memory.put(scan));
      revision++;
    },
    list: async () =>
      (await run<FaceScan[]>('readonly', (s) => s.getAll(), async () => (await memory.list()) as unknown as FaceScan[])).map(({ id, name }) => ({ id, name })),
    remove: async (id) => {
      await run<unknown>('readwrite', (s) => s.delete(id) as IDBRequest<unknown>, () => memory.remove(id));
      revision++;
    },
  };
}
