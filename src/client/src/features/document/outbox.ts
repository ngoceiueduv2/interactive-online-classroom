import type { Draft } from "./learningTypes";

let opened: Promise<IDBDatabase> | undefined;
function database() {
  if (opened) return opened;
  const loading = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("ilw-learning-v1", 1);
    request.onupgradeneeded = () =>
      request.result
        .createObjectStore("operations", { keyPath: "id" })
        .createIndex("scope", "scope");
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        opened = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
  opened = loading.catch((error: unknown) => {
    opened = undefined;
    throw error;
  });
  return opened;
}

export async function draftsFor(scope: string) {
  const db = await database();
  return new Promise<Draft[]>((resolve, reject) => {
    const request = db
      .transaction("operations")
      .objectStore("operations")
      .index("scope")
      .getAll(scope);
    request.onsuccess = () => resolve(request.result as Draft[]);
    request.onerror = () => reject(request.error);
  });
}

export async function writeDrafts(changed: Draft[], removed: string[] = []) {
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("operations", "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    const store = tx.objectStore("operations");
    for (const draft of changed) store.put(draft);
    for (const id of removed) store.delete(id);
  });
}
