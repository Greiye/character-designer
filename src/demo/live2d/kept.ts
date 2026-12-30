/** Picked Live2D files, kept in this browser so they are there after a reload. */
const DATABASE = 'character-designer-live2d';

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(DATABASE, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('files');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const transaction = opening.result.transaction('files', mode);
      const request = work(transaction.objectStore('files'));
      transaction.oncomplete = () => (opening.result.close(), resolve(request.result));
      transaction.onabort = () => (opening.result.close(), reject(transaction.error));
    };
  });
}

export const keptFiles = (): Promise<File[]> => run<File[]>('readonly', (store) => store.getAll()).catch(() => []);

/** A browser that won't store it still shows it until the page closes. */
export async function keepFile(file: File): Promise<void> {
  await run('readwrite', (store) => store.put(file, file.name)).catch((error: unknown) => console.warn('Live2D: could not keep', file.name, error));
}
