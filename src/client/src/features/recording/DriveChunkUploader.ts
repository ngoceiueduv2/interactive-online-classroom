import { readRecordingBytes } from "./RecordingDraft";
import type { RecordingUploadPacer } from "./RecordingUploadPacer";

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
const driveBlockBytes = 256 * 1024;
const chunkBytes = 2 * driveBlockBytes;
const finalizingChunkBytes = 8 * 1024 * 1024;
const shortBlockDelayMs = 8_000;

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

export class DriveChunkUploader {
  private ticket?: Ticket;
  private offset?: number;
  private accepted = false;
  private confirmed = 0;
  private confirmedSeconds = 0;
  private shortBlockSince?: number;
  private lastHeartbeat?: number;

  constructor(
    private readonly token: string,
    private readonly seat: string,
    private readonly segment: string,
    private readonly key: string,
    private readonly report: (bytes: number) => void,
  ) {}

  get hasTicket() {
    return this.ticket !== undefined;
  }

  async sync(
    size: number,
    final: boolean,
    seconds: number,
    pacer: RecordingUploadPacer,
  ) {
    if (final && size <= 0) return false;
    if (this.accepted) return final && (await this.publish(size, seconds));
    if (final && !this.ticket && (await this.complete(size, seconds)))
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
        ? Math.min(
            waiting,
            pacer.afterClass ? finalizingChunkBytes : chunkBytes,
          )
        : this.intermediateBytes(waiting);
      if (!sendable || !pacer.begin()) break;
      const end = this.offset + sendable;
      const previous: number = this.offset;
      const lastBlock = final && end === size;
      try {
        const response = await this.put(
          await readRecordingBytes(this.key, previous, end),
          `bytes ${previous}-${end - 1}/${lastBlock ? size : "*"}`,
        );
        if (response.status === 404) {
          this.offset = undefined;
          throw new Error("Drive upload session expired");
        }
        await this.setPosition(response, lastBlock ? size : undefined);
        if (!this.accepted && (this.offset ?? 0) <= previous)
          throw new Error("Drive has not acknowledged the requested block");
        const committed = this.accepted ? end : this.offset!;
        this.shortBlockSince = undefined;
        this.confirmed = committed;
        this.confirmedSeconds = seconds;
        this.report(committed);
      } catch (error) {
        this.offset = undefined;
        throw error;
      } finally {
        pacer.end();
      }
    }
    return this.accepted && (await this.publish(size, seconds));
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
    if (this.offset > 0) {
      this.confirmed = this.offset;
      this.confirmedSeconds = seconds;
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
      `/segments/${this.segment}/checkpoint${query}`,
    );
    if (!response.ok)
      throw new RecordingTransferError(await recordingStorageIssue(response));
    return response.json();
  }

  private async start(renew: boolean): Promise<Ticket> {
    const response = await recordingRequest(this.token, "/segments/start", {
      segment: this.segment,
      seat: this.seat,
      renew,
    });
    if (!response.ok)
      throw new RecordingTransferError(await recordingStorageIssue(response));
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

  async heartbeat() {
    if (!this.ticket || this.ticket.ready || this.accepted) return;
    const now = Date.now();
    if (now - (this.lastHeartbeat ?? -Infinity) < 15_000) return;
    this.lastHeartbeat = now;
    const response = await recordingRequest(
      this.token,
      `/segments/${this.segment}/progress`,
      {
        bytes: this.confirmed,
        seconds: this.confirmedSeconds,
      },
    );
    if (!response.ok && this.lastHeartbeat === now)
      this.lastHeartbeat = undefined;
  }

  requestClose() {
    const path = `/segments/${this.segment}/close`;
    const status = { bytes: this.confirmed, seconds: this.confirmedSeconds };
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
