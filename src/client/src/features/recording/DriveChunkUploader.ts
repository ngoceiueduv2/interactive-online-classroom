import { readRecordingBytes } from "./RecordingDraft";

export type RecordingPolicy = {
  role: "teacher" | "student";
  legacyLocal: boolean;
  configured: boolean;
  cloud: boolean;
  autoStart: boolean;
  autoStartEnabled?: boolean;
  teacherCanEnable?: boolean;
  maxBytes?: number;
};

type Ticket = {
  uploadUri: string | null;
  ready: boolean;
  maxBytes: number;
};
const root = "/api/v1/recordings";
const chunkBytes = 8 * 1024 * 1024;
const driveBlockBytes = 256 * 1024;

export function recordingRequest(
  token: string | undefined,
  path: string,
  body?: object,
) {
  const headers = new Headers();
  if (token) headers.set("Authorization", "Bearer " + token);
  if (body) headers.set("Content-Type", "application/json");
  return fetch(root + path, {
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(path === "/policy" ? 3_000 : 20_000),
  });
}

export class DriveChunkUploader {
  private ticket?: Ticket;
  private offset?: number;
  private accepted = false;
  private nextProgress = 0;

  constructor(
    private readonly token: string,
    private readonly seat: string,
    private readonly segment: string,
    private readonly key: string,
    private readonly report: (bytes: number) => void,
  ) {}

  async sync(
    size: number,
    final: boolean,
    seconds: number,
    canUpload = () => true,
  ) {
    if (final && size <= 0) return false;
    if (this.accepted) return final && (await this.complete(size, seconds));
    if (final && !this.ticket && (await this.complete(size, seconds)))
      return true;
    this.ticket ??= await this.start(false);
    if (this.ticket.ready) return true;
    if (size > this.ticket.maxBytes)
      throw new Error("Recording exceeds the available storage limit");
    if (this.offset === undefined) await this.resume(final, size, seconds);
    if (!final && Date.now() >= this.nextProgress)
      this.notifyProgress(this.offset ?? 0);
    while (
      !this.accepted &&
      this.offset !== undefined &&
      (final || canUpload())
    ) {
      if (this.offset > size)
        throw new Error("Drive has more bytes than the journal");
      const waiting = size - this.offset;
      if (final && waiting === 0)
        throw new Error("Recording finalization needs a nonempty last block");
      // Keep at least one byte to close the stream with its final length.
      const sendable = final
        ? waiting
        : Math.floor((waiting - 1) / driveBlockBytes) * driveBlockBytes;
      if (sendable <= 0) break;
      const end = this.offset + Math.min(sendable, chunkBytes);
      const previous: number = this.offset;
      try {
        const response = await this.put(
          await readRecordingBytes(this.key, previous, end),
          `bytes ${previous}-${end - 1}/${final && end === size ? size : "*"}`,
        );
        if (response.status === 404) {
          this.offset = undefined;
          throw new Error("Drive upload session expired");
        }
        await this.setPosition(response, final ? size : undefined);
        if (!this.accepted && (this.offset ?? 0) <= previous)
          throw new Error("Drive has not acknowledged the requested block");
        const committed = this.accepted ? end : this.offset!;
        this.report(committed);
        if (!this.accepted && committed >= end) this.notifyProgress(committed);
      } catch (error) {
        this.offset = undefined;
        throw error;
      }
    }
    return this.accepted && (await this.complete(size, seconds));
  }

  private async resume(final: boolean, size: number, seconds: number) {
    // Query via the broker so a non-exposed CORS Range header cannot reset the offset.
    const checkpoint = await this.checkpoint(final ? size : undefined);
    if (checkpoint.expired) {
      if (final && (await this.complete(size, seconds))) {
        this.accepted = true;
        return;
      }
      this.ticket = await this.start(true);
      this.accepted = this.ticket.ready;
      this.offset = 0;
      return;
    }
    this.accepted = checkpoint.finished;
    this.offset = checkpoint.offset;
  }

  private async setPosition(response: Response, total?: number) {
    if (response.status === 200 || response.status === 201) {
      this.accepted = true;
      return;
    }
    if (response.status !== 308)
      throw new Error("Drive upload temporarily unavailable");
    const range = response.headers.get("Range");
    if (!range) {
      const state = await this.checkpoint(total);
      if (state.expired) throw new Error("Drive upload session expired");
      this.accepted = state.finished;
      this.offset = state.offset;
      return;
    }
    const matched = range && /^bytes=0-(\d+)$/.exec(range);
    if (range && !matched) throw new Error("Invalid Drive checkpoint");
    this.offset = matched ? Number(matched[1]) + 1 : 0;
    if (!Number.isSafeInteger(this.offset))
      throw new Error("Invalid Drive checkpoint");
  }

  private async checkpoint(
    total?: number,
  ): Promise<{ offset: number; finished: boolean; expired: boolean }> {
    const query = total ? `?bytes=${total}` : "";
    const response = await recordingRequest(
      this.token,
      `/segments/${this.segment}/checkpoint${query}`,
    );
    if (!response.ok) throw new Error("Drive checkpoint unavailable");
    return response.json();
  }

  private async start(renew: boolean): Promise<Ticket> {
    const response = await recordingRequest(this.token, "/segments/start", {
      segment: this.segment,
      seat: this.seat,
      renew,
    });
    if (!response.ok) throw new Error("Recording upload ticket unavailable");
    return response.json();
  }

  private put(body: Blob | null, range: string) {
    if (!this.ticket?.uploadUri)
      throw new Error("Recording upload ticket unavailable");
    return fetch(this.ticket.uploadUri, {
      method: "PUT",
      headers: { "Content-Range": range },
      body,
      credentials: "omit",
      redirect: "manual",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(30_000),
    });
  }

  private async complete(bytes: number, seconds: number) {
    const response = await recordingRequest(
      this.token,
      `/segments/${this.segment}/complete`,
      { bytes, seconds },
    );
    return response.ok;
  }

  private progress(bytes: number) {
    return recordingRequest(this.token, `/segments/${this.segment}/progress`, {
      bytes,
      seconds: 0,
    });
  }

  private notifyProgress(bytes: number) {
    this.nextProgress = Date.now() + 60_000;
    void this.progress(bytes).catch(() => undefined);
  }
}
