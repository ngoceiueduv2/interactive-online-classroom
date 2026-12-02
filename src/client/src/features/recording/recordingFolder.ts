const store = "destination";
const key = "folder";

export type RecordingFolder = FileSystemDirectoryHandle & {
  queryPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
};

export type DirectoryWindow = Window & {
  showDirectoryPicker?: (options: {
    mode: "readwrite";
    id: string;
  }) => Promise<RecordingFolder>;
};

function openFolderStore() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("ilw-recording-v1", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () =>
      reject(new Error("Recording preferences are unavailable"));
  });
}

export async function savedRecordingFolder(): Promise<
  RecordingFolder | undefined
> {
  const db = await openFolderStore();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(store).objectStore(store).get(key);
      request.onsuccess = () => {
        const folder = request.result as RecordingFolder | undefined;
        resolve(folder?.kind === "directory" ? folder : undefined);
      };
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function rememberRecordingFolder(folder: RecordingFolder) {
  const db = await openFolderStore();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(store, "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      transaction.objectStore(store).put(folder, key);
    });
  } finally {
    db.close();
  }
}
