import { RecordingDrafts, removeDraft } from "./RecordingDraft";
import { maxQueuedBytes } from "./recordingDraftProtocol";

export class OpfsRecordingSpooler {
  private readonly writer = new RecordingDrafts();
  private chain = Promise.resolve();
  private queuedBytes = 0;
  private queued = 0;
  private writing = false;
  private committed = 0;
  private closed = false;
  private failed = false;

  constructor(private readonly key: string) {}

  get size() {
    return this.committed;
  }

  get pendingSize() {
    return this.committed + this.queuedBytes;
  }

  async open() {
    try {
      await this.writer.send({ kind: "open", key: this.key });
    } catch (error) {
      await this.discard();
      throw error;
    }
  }

  append(data: Blob, committed: () => void, fail: () => void) {
    if (this.closed || this.failed) return;
    if (
      this.queued - Number(this.writing) >= 8 ||
      this.queuedBytes + data.size > maxQueuedBytes
    ) {
      this.failed = true;
      fail();
      return;
    }
    this.queued++;
    this.queuedBytes += data.size;
    this.chain = this.chain.then(async () => {
      try {
        if (this.failed) return;
        this.writing = true;
        await this.writer.send({ kind: "append", data });
        this.committed += data.size;
        committed();
      } catch {
        this.failed = true;
        fail();
      } finally {
        this.queued--;
        this.writing = false;
        this.queuedBytes -= data.size;
      }
    });
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    try {
      await this.chain;
      await this.writer.send({ kind: "close" });
    } finally {
      this.writer.dispose();
    }
  }

  async discard() {
    await this.close().catch(() => undefined);
    await removeDraft(this.key).catch(() => undefined);
  }
}
