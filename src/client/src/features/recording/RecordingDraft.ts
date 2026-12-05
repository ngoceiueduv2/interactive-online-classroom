import {
  draftDirectory,
  type Draft,
  type DraftAction,
} from "./recordingDraftProtocol";

async function folder() {
  return (await navigator.storage.getDirectory()).getDirectoryHandle(
    draftDirectory,
  );
}

export async function removeDraft(key: string) {
  const dir = await folder();
  for (const name of [key, key + ".offsets", key + ".requested"]) {
    try {
      await dir.removeEntry(name);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "NotFoundError"))
        throw error;
    }
  }
}

export async function readRecordingBytes(
  key: string,
  start: number,
  end: number,
) {
  const directory = await folder();
  const file = await (await directory.getFileHandle(key)).getFile();
  if (file.size < end) throw new Error("Recording checkpoint unavailable");
  return file.slice(start, end, "video/webm");
}

export class RecordingDownloads {
  private readonly urls = new Map<string, string>();

  async prepare(draft: Draft) {
    const existing = this.urls.get(draft.key);
    if (existing) return existing;
    const dir = await folder();
    const file = await (await dir.getFileHandle(draft.key)).getFile();
    if (!draft.size || file.size < draft.size)
      throw new Error("Recording checkpoint unavailable");
    const cached = this.urls.get(draft.key);
    if (cached) return cached;
    const url = URL.createObjectURL(file.slice(0, draft.size, "video/webm"));
    this.urls.set(draft.key, url);
    return url;
  }

  async markRequested(draft: Draft) {
    const dir = await folder();
    await dir.getFileHandle(draft.key + ".requested", { create: true });
  }

  recoveryName(draft: Draft) {
    return draft.name.replace(/\.webm$/i, " - Bản tự lưu.webm");
  }

  request(draft: Draft, recovered: boolean) {
    return navigator.locks.request("ilw-recording:" + draft.key, async () => {
      const dir = await folder();
      const marker = draft.key + ".requested";
      if (await this.wasRequested(dir, marker)) return false;
      const link = document.createElement("a");
      link.href = await this.prepare(draft);
      link.download = recovered ? this.recoveryName(draft) : draft.name;
      link.hidden = true;
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
      }
      // A download request is not proof that Chrome wrote the destination.
      await dir.getFileHandle(marker, { create: true }).catch(() => undefined);
      return true;
    });
  }

  discard(draft: Draft) {
    return navigator.locks.request("ilw-recording:" + draft.key, async () => {
      await removeDraft(draft.key);
      const url = this.urls.get(draft.key);
      if (url) URL.revokeObjectURL(url);
      this.urls.delete(draft.key);
    });
  }

  private async wasRequested(dir: FileSystemDirectoryHandle, marker: string) {
    try {
      await dir.getFileHandle(marker);
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === "NotFoundError")
        return false;
      throw error;
    }
  }
}

export class RecordingDrafts {
  private worker?: Worker;
  private nextId = 0;
  private readonly pending = new Map<
    number,
    {
      resolve: (draft?: Draft) => void;
      reject: (error: Error) => void;
      timer: number;
    }
  >();

  send(action: DraftAction): Promise<Draft | undefined> {
    const worker = (this.worker ??= this.startWorker());
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => this.dispose(), 20_000);
      this.pending.set(id, { resolve, reject, timer });
      try {
        worker.postMessage({ id, action });
      } catch (error) {
        window.clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  private startWorker() {
    const worker = new Worker(
      new URL("./recordingDraft.worker.ts", import.meta.url),
      {
        type: "module",
      },
    );
    worker.onmessage = ({
      data,
    }: MessageEvent<{ id: number; failed?: boolean; draft?: Draft }>) => {
      const request = this.pending.get(data.id);
      if (!request) return;
      window.clearTimeout(request.timer);
      this.pending.delete(data.id);
      if (data.failed) request.reject(new Error("Recording draft unavailable"));
      else request.resolve(data.draft);
    };
    worker.onerror = () => this.dispose();
    worker.onmessageerror = () => this.dispose();
    return worker;
  }

  dispose() {
    this.worker?.terminate();
    this.worker = undefined;
    for (const request of this.pending.values()) {
      window.clearTimeout(request.timer);
      request.reject(new Error("Recording storage worker stopped"));
    }
    this.pending.clear();
  }
}
