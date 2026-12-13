import {
  draftDirectory,
  maxQueuedBytes,
  type Draft,
  type DraftAction,
} from "./recordingDraftProtocol";

// The window TypeScript libraries do not expose Chromium's worker-only APIs.
type Disk = {
  write(buffer: ArrayBuffer, options: { at: number }): number;
  flush(): void;
  close(): void;
};
type LocalFile = FileSystemFileHandle & {
  createSyncAccessHandle(): Promise<Disk>;
};
type Directory = FileSystemDirectoryHandle & {
  keys(): AsyncIterableIterator<string>;
};

let active:
  { data: Disk; journal: Disk; size: number; entries: number } | undefined;

async function directory() {
  const root = await navigator.storage.getDirectory();
  return (await root.getDirectoryHandle(draftDirectory, {
    create: true,
  })) as Directory;
}

function access(folder: Directory, name: string, create = false) {
  return folder
    .getFileHandle(name, { create })
    .then((file) => (file as LocalFile).createSyncAccessHandle());
}

async function find(
  folder: Directory,
  scope?: string,
  pending = false,
  oldest = false,
  exclude: string[] = [],
): Promise<Draft | undefined> {
  const keys = new Set<string>();
  for await (const key of folder.keys()) keys.add(key);
  const skipped = new Set(exclude);
  let selected: Draft | undefined;
  for (const key of keys) {
    if (skipped.has(key)) continue;
    const match =
      /^\d{13}-[a-f0-9-]{36} (?:(?<scope>[a-f0-9-]{36}\.(?:teacher-drive|teacher|student)) )?(?<name>.+\.webm)$/u.exec(
        key,
      );
    if (
      !match?.groups ||
      match.groups.scope !== scope ||
      (pending && keys.has(key + ".requested")) ||
      (selected && (oldest ? selected.key <= key : selected.key >= key))
    )
      continue;
    try {
      // An active recorder holds this exclusive lock until its normal save completes.
      const lock = await access(folder, key);
      lock.close();
      const file = await (await folder.getFileHandle(key)).getFile();
      const journal = await (
        await folder.getFileHandle(key + ".offsets")
      ).getFile();
      if (journal.size < 8) continue;
      const offsets = new DataView(await journal.arrayBuffer());
      let size = 0;
      for (let index = 0; index + 8 <= offsets.byteLength; index += 8) {
        const next = offsets.getFloat64(index);
        if (
          !Number.isSafeInteger(next) ||
          next <= size ||
          next > file.size ||
          next - size > maxQueuedBytes
        )
          break;
        size = next;
      }
      if (size)
        selected = {
          key,
          name: match.groups.name,
          size,
          lastCheckpoint: journal.lastModified,
        };
    } catch {
      // Locked by an active recording or removed by another tab.
    }
  }
  return selected;
}

async function execute(action: DraftAction) {
  switch (action.kind) {
    case "open": {
      const folder = await directory();
      const data = await access(folder, action.key, true);
      try {
        active = {
          data,
          journal: await access(folder, action.key + ".offsets", true),
          size: 0,
          entries: 0,
        };
      } catch (error) {
        data.close();
        throw error;
      }
      break;
    }
    case "append": {
      const recording = active;
      if (!recording) throw new Error("Recording draft is closed");
      const bytes = await action.data.arrayBuffer();
      if (
        recording.data.write(bytes, { at: recording.size }) !== bytes.byteLength
      )
        throw new Error("Incomplete recording write");
      recording.data.flush();
      const size = recording.size + bytes.byteLength;
      const offset = new ArrayBuffer(8);
      new DataView(offset).setFloat64(0, size);
      if (recording.journal.write(offset, { at: recording.entries * 8 }) !== 8)
        throw new Error("Incomplete recording checkpoint");
      recording.journal.flush();
      recording.size = size;
      recording.entries++;
      break;
    }
    case "close":
      if (active) {
        const handles = active;
        active = undefined;
        try {
          handles.journal.close();
        } finally {
          handles.data.close();
        }
      }
      break;
    case "find":
      return find(
        await directory(),
        action.scope,
        action.pending,
        action.oldest,
        action.exclude,
      );
  }
}

self.onmessage = ({
  data,
}: MessageEvent<{ id: number; action: DraftAction }>) => {
  void execute(data.action).then(
    (draft) => self.postMessage({ id: data.id, draft }),
    () => self.postMessage({ id: data.id, failed: true }),
  );
};
