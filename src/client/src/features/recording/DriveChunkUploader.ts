import { readRecordingBytes } from "./RecordingDraft";
import type { RecordingUploadPacer } from "./RecordingUploadPacer";

export type RecordingPolicy = {
  role: "teacher" | "student";
  workspaceId?: string;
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
const driveBlockBytes = 256 * 1024;
const chunkBytes = 2 * driveBlockBytes;
const finalizingChunkBytes = 8 * 1024 * 1024;
const shortBlockDelayMs = 8_000;
// Used to size after-class PUTs and their timeouts before any throughput is measured.
const assumedBytesPerSecond = 64 * 1024;
const slowestBytesPerSecond = 24 * 1024;
const targetPutMs = 8_000;
const drainHeartbeatMs = 10_000;

export function recordingRequest(
  token: string | undefined,
  path: string,
  body?: object,
  keepalive = false,
) {
  const headers = new Headers();
  if (token) headers.set("Authorization", "Bearer " + token);
  if (body) headers.set("Content-Type", "application/json");
  return fetch(root + path, {
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    headers,
    cache: "no-store",
    keepalive,
    signal: keepalive
      ? undefined
      : AbortSignal.timeout(path === "/policy" ? 3_000 : 20_000),
  });
}

export class PublishedRecording extends Error {
  constructor(readonly bytes: number) {
    super("Drive already published this recording");
  }
}

/** The server cannot accept a full copy for this published prefix. */
export class ReplacementRejected extends Error {
  constructor() {
    super("The published recording cannot be replaced");
  }
}

export type DriveIssue =
  | "authorization_required"
  | "quota_exceeded"
  | "storage_permission"
  | "classroom_permission"
  | "unavailable";

export class RecordingTransferError extends Error {
  constructor(readonly code: DriveIssue) {
    super(code);
  }
}

export async function recordingStorageIssue(
  response: Response,
): Promise<DriveIssue> {
  if (response.status === 401 || response.status === 403)
    return "classroom_permission";
  if (response.status === 507) return "quota_exceeded";
  const detail = await response.json().catch(() => undefined);
  switch (detail?.status) {
    case "authorization_required":
    case "quota_exceeded":
    case "storage_permission":
      return detail.status;
    default:
      return "unavailable";
  }
}

async function uploadStorageIssue(response: Response): Promise<DriveIssue> {
  if (response.status === 401) return "authorization_required";
  if (response.status === 507) return "quota_exceeded";
  if (response.status !== 403) return "unavailable";
  const error = await response.json().catch(() => undefined);
  const reasons = Array.isArray(error?.error?.errors)
    ? error.error.errors.map((item: { reason?: string } | null) => item?.reason)
    : [];
  if (
    reasons.includes("storageQuotaExceeded") ||
    reasons.includes("teamDriveFileLimitExceeded")
  )
    return "quota_exceeded";
  if (
    reasons.includes("insufficientFilePermissions") ||
    reasons.includes("appNotAuthorizedToFile")
  )
    return "storage_permission";
  return "unavailable";
}

/**
 * "segment" uploads a live recording into its reserved Drive file.
 * "replacement" uploads the complete browser journal for a recording whose shorter prefix
 * was already published, so the full copy can supersede it.
 */
export type UploadMode = "segment" | "replacement";

export class DriveChunkUploader {
  private ticket?: Ticket;
  private offset?: number;
  private accepted = false;
  private confirmed = 0;
  private local = 0;
  private localSeconds = 0;
  private journalClosed = false;
  private shortBlockSince?: number;
  private lastHeartbeat?: number;
  private bytesPerSecond?: number;

  constructor(
    private readonly token: string,
    private readonly seat: string,
    private readonly segment: string,
    private readonly key: string,
    private readonly report: (bytes: number) => void,
    readonly mode: UploadMode = "segment",
  ) {}

  get hasTicket() {
    return this.ticket !== undefined;
  }

  get confirmedBytes() {
    return this.confirmed;
  }

  /** Measured upload throughput in bytes per second, when known. */
  get throughput() {
    return this.bytesPerSecond;
  }

  private get base() {
    return `/segments/${this.segment}${this.mode === "replacement" ? "/replace" : ""}`;
  }

  async sync(
    size: number,
    final: boolean,
    seconds: number,
    pacer: RecordingUploadPacer,
  ) {
    this.local = Math.max(this.local, size);
    this.localSeconds = Math.max(this.localSeconds, seconds);
    this.journalClosed ||= final;
    if (final && size <= 0) return false;
    if (this.accepted) return final && (await this.publish(size, seconds));
    if (
      this.mode === "segment" &&
      final &&
      !this.ticket &&
      (await this.complete(size, seconds))
    )
      return true;
    this.ticket ??= await this.start(false);
    if (this.ticket.ready) {
      const checkpoint = await this.checkpoint();
      this.checkPublished(checkpoint.publishedBytes, size, final);
      return true;
    }
    if (size > this.ticket.maxBytes)
      throw new Error("Recording exceeds the available storage limit");
    if (this.offset === undefined) await this.resume(final, size, seconds);
    while (!this.accepted && this.offset !== undefined) {
      if (this.offset > size)
        throw new Error("Drive has more bytes than the journal");
      const waiting = size - this.offset;
      if (final && waiting === 0) {
        const checkpoint = await this.checkpoint(size);
        this.checkPublished(checkpoint.publishedBytes, size, final);
        this.accepted = checkpoint.finished;
        break;
      }
      const sendable = final
        ? Math.min(waiting, pacer.afterClass ? this.drainChunk() : chunkBytes)
        : this.intermediateBytes(waiting);
      if (!sendable || !pacer.begin(sendable)) break;
      const end = this.offset + sendable;
      const previous: number = this.offset;
      const lastBlock = final && end === size;
      const started = performance.now();
      let succeeded = false;
      try {
        const response = await this.put(
          await readRecordingBytes(this.key, previous, end),
          `bytes ${previous}-${end - 1}/${lastBlock ? size : "*"}`,
          sendable,
        );
        if (response.status === 404) {
          this.offset = undefined;
          throw new Error("Drive upload session expired");
        }
        await this.setPosition(response, lastBlock ? size : undefined);
        if (!this.accepted && (this.offset ?? 0) <= previous)
          throw new Error("Drive has not acknowledged the requested block");
        const committed = this.accepted ? end : this.offset!;
        this.measure(committed - previous, performance.now() - started);
        succeeded = true;
        this.shortBlockSince = undefined;
        this.confirmed = committed;
        this.report(committed);
        // Keep the server informed while a long backlog drains after class, so it
        // never mistakes an active upload for an abandoned one.
        if (final) void this.heartbeat(drainHeartbeatMs).catch(() => undefined);
      } catch (error) {
        this.offset = undefined;
        throw error;
      } finally {
        pacer.end(sendable, succeeded);
      }
    }
    return this.accepted && (await this.publish(size, seconds));
  }

  private measure(bytes: number, elapsedMs: number) {
    if (bytes <= 0 || elapsedMs <= 0) return;
    const rate = (bytes * 1000) / elapsedMs;
    this.bytesPerSecond =
      this.bytesPerSecond === undefined
        ? rate
        : this.bytesPerSecond * 0.6 + rate * 0.4;
  }

  /** After class, size each PUT for about eight seconds of measured throughput. */
  private drainChunk() {
    const rate = this.bytesPerSecond ?? assumedBytesPerSecond;
    const blocks = Math.floor((rate * targetPutMs) / 1000 / driveBlockBytes);
    return Math.min(
      finalizingChunkBytes,
      Math.max(driveBlockBytes, blocks * driveBlockBytes),
    );
  }

  private intermediateBytes(waiting: number) {
    if (waiting >= chunkBytes) return chunkBytes;
    if (waiting < driveBlockBytes) {
      this.shortBlockSince = undefined;
      return 0;
    }
    const now = performance.now();
    this.shortBlockSince ??= now;
    return now - this.shortBlockSince >= shortBlockDelayMs
      ? driveBlockBytes
      : 0;
  }

  private async resume(final: boolean, size: number, seconds: number) {
    // Query via the broker so a non-exposed CORS Range header cannot reset the offset.
    const checkpoint = await this.checkpoint();
    this.checkPublished(checkpoint.publishedBytes, size, final);
    if (checkpoint.expired) {
      if (
        this.mode === "segment" &&
        final &&
        (await this.complete(size, seconds))
      ) {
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
    if (this.offset > 0) {
      this.confirmed = this.offset;
      this.report(this.offset);
    }
  }

  private async setPosition(response: Response, total?: number) {
    if (response.status === 200 || response.status === 201) {
      this.accepted = true;
      return;
    }
    // Chrome can hide a resumable 308 behind its manual redirect response.
    // Keep redirects disabled and let the broker verify how many bytes Drive kept.
    if (response.status !== 308 && response.type !== "opaqueredirect")
      throw new RecordingTransferError(await uploadStorageIssue(response));
    const range = response.headers.get("Range");
    if (!range) {
      const state = await this.checkpoint(total);
      this.checkPublished(
        state.publishedBytes,
        total ?? 0,
        total !== undefined,
      );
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

  private async checkpoint(total?: number): Promise<{
    offset: number;
    finished: boolean;
    expired: boolean;
    publishedBytes?: number | null;
  }> {
    const query = total ? `?bytes=${total}` : "";
    const response = await recordingRequest(
      this.token,
      `${this.base}/checkpoint${query}`,
    );
    if (!response.ok)
      throw new RecordingTransferError(await recordingStorageIssue(response));
    return response.json();
  }

  private async start(renew: boolean): Promise<Ticket> {
    const response =
      this.mode === "replacement"
        ? await recordingRequest(this.token, this.base, {
            bytes: this.local,
            seconds: this.localSeconds,
          })
        : await recordingRequest(this.token, "/segments/start", {
            segment: this.segment,
            seat: this.seat,
            renew,
          });
    if (
      this.mode === "replacement" &&
      (response.status === 409 || response.status === 404)
    )
      throw new ReplacementRejected();
    if (!response.ok)
      throw new RecordingTransferError(await recordingStorageIssue(response));
    return response.json();
  }

  private put(body: Blob | null, range: string, bytes: number) {
    if (!this.ticket?.uploadUri)
      throw new Error("Recording upload ticket unavailable");
    // Allow slow uplinks to finish a block instead of aborting and resending it.
    const timeout = 30_000 + (bytes * 1000) / slowestBytesPerSecond;
    return fetch(this.ticket.uploadUri, {
      method: "PUT",
      headers: { "Content-Range": range },
      body,
      credentials: "omit",
      redirect: "manual",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(timeout),
    });
  }

  private async complete(bytes: number, seconds: number) {
    const response = await recordingRequest(
      this.token,
      `${this.base}/complete`,
      { bytes, seconds },
    );
    if (response.status === 409) {
      const checkpoint = await this.checkpoint().catch(() => undefined);
      this.checkPublished(checkpoint?.publishedBytes, bytes, true);
    }
    if (!response.ok && response.status !== 409)
      throw new RecordingTransferError(await recordingStorageIssue(response));
    return response.ok;
  }

  private async publish(bytes: number, seconds: number) {
    if (!(await this.complete(bytes, seconds)))
      throw new Error("Drive did not confirm the recording");
    return true;
  }

  private status() {
    return {
      bytes: this.confirmed,
      seconds: this.localSeconds,
      localBytes: Math.max(this.local, this.confirmed),
      closed: this.journalClosed,
    };
  }

  /** Report Drive progress and the browser backlog to the classroom server. */
  async heartbeat(interval = 15_000) {
    if (
      this.mode !== "segment" ||
      !this.ticket ||
      this.ticket.ready ||
      this.accepted
    )
      return;
    const now = Date.now();
    if (now - (this.lastHeartbeat ?? -Infinity) < interval) return;
    this.lastHeartbeat = now;
    const response = await recordingRequest(
      this.token,
      `${this.base}/progress`,
      this.status(),
    );
    if (!response.ok && response.status !== 409 && this.lastHeartbeat === now)
      this.lastHeartbeat = undefined;
  }

  /** Tell the server the page is closing; it then decides with the reported backlog. */
  requestClose() {
    if (this.mode !== "segment" || this.accepted) return;
    const path = `${this.base}/close`;
    const status = this.status();
    const beacon = new Blob(
      [JSON.stringify({ ...status, token: this.token })],
      {
        type: "application/json",
      },
    );
    if (navigator.sendBeacon(root + path, beacon)) return;
    void recordingRequest(this.token, path, status, true).catch(
      () => undefined,
    );
  }

  private checkPublished(
    bytes: number | null | undefined,
    expected: number,
    final: boolean,
  ) {
    if (typeof bytes === "number" && (!final || bytes !== expected))
      throw new PublishedRecording(bytes);
  }
}
