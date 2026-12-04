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

export async function readDraft(draft: Draft) {
  const handle = await (await folder()).getFileHandle(draft.key);
  return (await handle.getFile()).slice(0, draft.size, "video/webm");
}

export async function removeDraft(key: string) {
  const dir = await folder();
  await dir.removeEntry(key);
  await dir.removeEntry(key + ".offsets");
}

export class RecordingDrafts {
  private worker?: Worker;
  private nextId = 0;
  private readonly pending = new Map<
    number,
    { resolve: (draft?: Draft) => void; reject: (error: Error) => void }
  >();

  send(action: DraftAction): Promise<Draft | undefined> {
    const worker = (this.worker ??= this.startWorker());
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        worker.postMessage({ id, action });
      } catch (error) {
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
      this.pending.delete(data.id);
      if (data.failed) request.reject(new Error("Recording draft unavailable"));
      else request.resolve(data.draft);
    };
    worker.onerror = () => this.dispose();
    return worker;
  }

  dispose() {
    this.worker?.terminate();
    this.worker = undefined;
    for (const request of this.pending.values())
      request.reject(new Error("Recording storage worker stopped"));
    this.pending.clear();
  }
}
