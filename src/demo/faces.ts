import { browserFaceScans, readFaceScan, type FaceScanStore } from '../content/realistic/likeness';

const REMOVED = 'character-designer.removed-faces';

/** This browser's face scans, plus one that ships with the demo until someone forgets it here. */
export function demoFaceScans(url: string, id: string): FaceScanStore {
  const store = browserFaceScans();
  let ready: Promise<void> | null = null;
  const removed = () => {
    try {
      return localStorage.getItem(REMOVED) === id;
    } catch {
      return false;
    }
  };
  const seed = () =>
    (ready ??= (async () => {
      if (removed() || (await store.get(id))) return;
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url}: ${response.status}`);
      await store.put(readFaceScan(await response.text()));
    })().catch((error) => {
      ready = null; // try again next time
      console.warn('Built-in face not loaded', error);
    }));
  return {
    get revision() {
      return store.revision;
    },
    get: async (scan) => {
      if (scan === id) await seed();
      return store.get(scan);
    },
    list: async () => {
      await seed();
      return store.list();
    },
    put: (scan) => store.put(scan),
    remove: async (scan) => {
      await store.remove(scan);
      if (scan !== id) return;
      try {
        localStorage.setItem(REMOVED, id);
      } catch {
        // Storage is off: it comes back on the next visit.
      }
    },
  };
}
