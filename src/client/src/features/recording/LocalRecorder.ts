import { HubConnectionState, type HubConnection } from "@microsoft/signalr";
import { captureMonitor, MonitorSelectionError } from "../media/monitorCapture";
import { DriveChunkUploader, type RecordingPolicy } from "./DriveChunkUploader";
import {
  RecordingDownloads,
  RecordingDrafts,
  removeDraft,
} from "./RecordingDraft";
import { maxQueuedBytes, type Draft } from "./recordingDraftProtocol";

type Role = "teacher" | "student";
export type RecordingActivity = {
  id: string;
  role: Role;
};
type AudioInputs = [
  MediaStreamTrack | null,
  MediaStreamTrack | null,
  MediaStreamTrack | null,
  MediaStreamTrack | null,
];
type Phase =
  | "idle"
  | "starting"
  | "waiting"
  | "recording"
  | "paused"
  | "saving"
  | "requested"
  | "recovered"
  | "failed";
type ErrorCode =
  "screen" | "capture" | "activation" | "write" | "encoding" | "download";
type Status = {
  phase: Phase;
  peerRecording?: boolean;
  available: boolean;
  legacyServer?: boolean;
  error?: ErrorCode;
  draft?: Draft;
  backupLink?: { url: string; name: string };
  recovering?: boolean;
  cloud?: boolean;
  canEnableCloud?: boolean;
  cloudBytes?: number;
  driveRetrying?: boolean;
  checkpoint?: "saving" | "saved" | "failed";
};

const mimeType = "video/webm;codecs=vp8,opus";
const timesliceMs = 15_000;
const maxWaitingChunks = 8;

class AudioMix {
  readonly output: MediaStreamAudioDestinationNode;
  private readonly compressor: DynamicsCompressorNode;
  private readonly tracks: AudioInputs = [null, null, null, null];
  private readonly sources: Array<MediaStreamAudioSourceNode | undefined> = [];

  constructor(private readonly context: AudioContext) {
    this.output = context.createMediaStreamDestination();
    this.compressor = context.createDynamicsCompressor();
    this.compressor.connect(this.output);
  }

  update(inputs: AudioInputs) {
    inputs.forEach((input, index) => {
      if (this.tracks[index] === input) return;
      this.sources[index]?.disconnect();
      this.sources[index] = undefined;
      this.tracks[index] = input;
      if (input?.readyState !== "live") return;
      const source = this.context.createMediaStreamSource(
        new MediaStream([input]),
      );
      source.connect(this.compressor);
      this.sources[index] = source;
    });
  }

  dispose() {
    this.sources.forEach((source) => source?.disconnect());
    this.compressor.disconnect();
    this.output.stream.getTracks().forEach((track) => track.stop());
    void this.context.close().catch(() => undefined);
  }
}

type Run = {
  id: string;
  draftKey: string;
  name: string;
  draftWriter: RecordingDrafts;
  source: MediaStream;
  systemAudio?: MediaStreamTrack;
  mixer: AudioMix;
  recorder: MediaRecorder;
  waiting: Blob[];
  waitingBytes: number;
  writingBytes: number;
  written: number;
  draining?: Promise<void>;
  error?: ErrorCode;
  startedAt: number;
  pausedAt?: number;
  pausedMillis?: number;
  maxBytes?: number;
  uploader?: DriveChunkUploader;
  uploading?: Promise<boolean | undefined>;
  retryAt?: number;
  retries?: number;
  saveCheckpoint?: { boundary?: number };
};

function filePart(label: string, limit: number) {
  return label
    .replace(/[<>:"/\\|?*\p{Cc}]/gu, " ")
    .replace(/\s+/g, " ")
    .slice(0, limit)
    .replace(/^[. ]+|[. ]+$/g, "");
}

export class LocalRecorder {
  private view: Status = { phase: "idle", available: false };
  private readonly listeners = new Set<() => void>();
  private readonly drafts = new RecordingDrafts();
  private readonly downloads = new RecordingDownloads();
  private readonly canCapture: boolean;
  private scope?: string;
  private filenameParts: string[] = [];
  private role?: Role;
  private run?: Run;
  private statusOnline = false;
  private announced?: { run: Run };
  private revision = 0;
  private policy?: RecordingPolicy;
  private cloudCredentials?: { token: string; seat: string };
  private paired = false;
  private pairChanged?: () => void;

  constructor(
    private readonly hub: HubConnection,
    private readonly audioInputs: () => AudioInputs,
    private readonly canUpload: () => boolean,
  ) {
    this.canCapture = !!(
      typeof navigator.mediaDevices?.getDisplayMedia === "function" &&
      navigator.locks &&
      typeof navigator.storage?.getDirectory === "function" &&
      typeof MediaRecorder !== "undefined" &&
      MediaRecorder.isTypeSupported(mimeType)
    );
    window.addEventListener("focus", () => void this.refreshDraft());
    window.addEventListener("online", () => {
      if (this.run?.uploader) this.upload(this.run, true);
      if (this.cloudCredentials && this.role && !this.run)
        void this.recoverOnJoin();
    });
  }

  configure(policy: RecordingPolicy, token: string, seat: string) {
    const wasCloud = !!this.cloudCredentials;
    this.policy = policy;
    this.cloudCredentials =
      policy.cloud && policy.role === "teacher" ? { token, seat } : undefined;
    if (wasCloud && !this.cloudCredentials) {
      if (this.run?.uploader) this.stop();
      else this.cancelPendingSource();
    }
    this.update({
      cloud: !!this.cloudCredentials || !!this.run?.uploader,
    });
    if (policy.legacyLocal && this.canCapture) void this.refreshDraft();
  }

  requestSource() {
    return this.canCapture
      ? captureMonitor(15, true).catch((error: unknown) => ({ error }))
      : undefined;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  snapshot = () => this.view;

  observe(
    workspaceId: string,
    role: Role,
    names: [className: string, teacherName: string, studentName: string],
    independentRecording: boolean,
    entries: RecordingActivity[],
    paired: boolean,
  ) {
    const scope = workspaceId.toLowerCase() + "." + role;
    if (this.scope !== scope) {
      this.scope = scope;
      this.update({ draft: undefined, backupLink: undefined });
      void this.refreshDraft();
    }
    this.role = role;
    this.filenameParts = names
      .map((name, index) => filePart(name, index === 0 ? 48 : 32))
      .filter(Boolean);
    this.statusOnline = independentRecording;
    this.setPaired(paired);
    this.update({
      peerRecording:
        independentRecording && entries.some((item) => item.role !== role),
      available:
        independentRecording &&
        this.canCapture &&
        (!!this.policy?.legacyLocal ||
          (!!this.cloudCredentials && role === "teacher")),
      canEnableCloud:
        independentRecording &&
        this.canCapture &&
        role === "teacher" &&
        this.policy?.teacherCanEnable === true,
      legacyServer: !independentRecording,
    });
    this.announce();
  }

  connectionLost() {
    this.statusOnline = false;
    this.announced = undefined;
    this.setPaired(false);
    this.update({ peerRecording: false });
  }

  leave() {
    this.connectionLost();
    this.role = undefined;
    this.update({
      available: false,
      canEnableCloud: false,
      legacyServer: false,
    });
    if (this.run) this.stop(false);
    else this.cancelPendingSource();
  }

  private cancelPendingSource() {
    if (this.view.phase === "starting" || this.view.phase === "waiting") {
      this.revision++;
      this.pairChanged?.();
      this.update({ phase: "idle" });
    }
  }

  private setPaired(paired: boolean) {
    if (this.paired === paired) return;
    this.paired = paired;
    if (paired) this.pairChanged?.();
    const run = this.run;
    if (!run?.uploader) return;
    if (
      !paired &&
      this.view.phase === "recording" &&
      run.recorder.state !== "inactive"
    ) {
      run.recorder.requestData();
      run.recorder.pause();
      run.pausedAt = Date.now();
      if (this.announced?.run === run) {
        this.announced = undefined;
        if (this.statusOnline) void this.release(run.id);
      }
      this.update({ phase: "paused" });
    } else if (
      paired &&
      this.view.phase === "paused" &&
      run.recorder.state !== "inactive"
    ) {
      run.pausedMillis =
        (run.pausedMillis ?? 0) + (Date.now() - (run.pausedAt ?? Date.now()));
      run.pausedAt = undefined;
      run.recorder.resume();
      this.update({ phase: "recording" });
      this.synchronizeAudio();
      this.announce();
    }
  }

  private async waitForPair(video: MediaStreamTrack, revision: number) {
    while (
      !this.paired &&
      revision === this.revision &&
      video.readyState === "live"
    ) {
      this.update({ phase: "waiting" });
      await new Promise<void>((resolve) => {
        const finish = () => {
          video.removeEventListener("ended", finish);
          this.pairChanged = undefined;
          resolve();
        };
        this.pairChanged = finish;
        video.addEventListener("ended", finish, { once: true });
      });
    }
  }

  async record(
    source?: ReturnType<LocalRecorder["requestSource"]>,
    enableCloud?: () => Promise<void>,
  ) {
    if (
      (!this.view.available && !(this.view.canEnableCloud && enableCloud)) ||
      !this.role ||
      !this.scope ||
      this.run ||
      this.view.recovering ||
      this.view.phase === "starting" ||
      this.view.phase === "waiting"
    ) {
      void source?.then((capture) => {
        if (!("error" in capture))
          capture.stream.getTracks().forEach((track) => track.stop());
      });
      return;
    }
    const revision = ++this.revision;
    const scope = this.scope;
    const role = this.role;
    this.update({
      phase: "starting",
      error: undefined,
      cloudBytes: undefined,
      driveRetrying: false,
      checkpoint: undefined,
    });
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    let mixer: AudioMix | undefined;
    let draftKey: string | undefined;
    const draftWriter = new RecordingDrafts();
    let failure: ErrorCode = "capture";
    try {
      context = new AudioContext();
      const ready = context.resume().then(
        () => true,
        () => false,
      );
      const capture = await (source ?? captureMonitor(15, true));
      if ("error" in capture) throw capture.error;
      const { video } = capture;
      stream = capture.stream;
      if (revision !== this.revision) return;
      if (!(await ready)) throw new Error("Audio mixer unavailable");
      if (video.readyState !== "live")
        throw new Error("Recording source ended");
      if (enableCloud && !this.cloudCredentials) {
        failure = "activation";
        await enableCloud();
        if (revision !== this.revision) return;
        if (!this.cloudCredentials)
          throw new Error("Drive recording is unavailable");
      }
      const cloud = this.cloudCredentials;
      failure = "capture";
      if (cloud && !this.paired) await this.waitForPair(video, revision);
      if (revision !== this.revision) return;
      if (video.readyState !== "live")
        throw new Error("Recording source ended");
      const now = new Date();
      const localDay = now.toLocaleDateString("sv-SE");
      const localTime = now
        .toLocaleTimeString("sv-SE", { hour12: false })
        .replaceAll(":", "-");
      const seat = role === "teacher" ? "Bản giáo viên" : "Bản học sinh";
      const name =
        [...this.filenameParts, `${localDay}_${localTime}`, seat].join(" - ") +
        ".webm";
      const id = crypto.randomUUID();
      const key = `${now.getTime()}-${id} ${scope}${cloud ? "-drive" : ""} ${name}`;
      const [systemAudio] = stream.getAudioTracks();
      mixer = new AudioMix(context);
      failure = "write";
      draftKey = key;
      await draftWriter.send({ kind: "open", key: draftKey });
      if (cloud && !this.paired) await this.waitForPair(video, revision);
      if (revision !== this.revision) return;
      void navigator.storage.persist().catch(() => undefined);
      failure = "encoding";
      const mixed = new MediaStream([
        video,
        mixer.output.stream.getAudioTracks()[0],
      ]);
      const recorder = new MediaRecorder(mixed, {
        mimeType,
        videoBitsPerSecond: 700_000,
        audioBitsPerSecond: 64_000,
      });
      if (video.readyState !== "live") {
        failure = "capture";
        throw new Error("Recording source ended");
      }
      failure = "encoding";
      const run: Run = {
        id,
        draftKey,
        name,
        draftWriter,
        source: stream,
        systemAudio,
        mixer,
        recorder,
        waiting: [],
        waitingBytes: 0,
        writingBytes: 0,
        written: 0,
        startedAt: Date.now(),
        maxBytes: cloud ? this.policy?.maxBytes : undefined,
        uploader:
          cloud &&
          new DriveChunkUploader(cloud.token, cloud.seat, id, key, (bytes) =>
            this.update({ cloudBytes: bytes }),
          ),
      };
      mixer.update(this.recordingInputs(run));
      video.onended = () => {
        if (this.run === run) this.stop();
      };
      for (const event of ["mute", "unmute", "ended"]) {
        systemAudio?.addEventListener(event, () => {
          if (this.run === run) this.synchronizeAudio();
        });
      }
      recorder.ondataavailable = ({ data }) => this.write(run, data);
      recorder.onerror = () => this.fail(run, "encoding");
      recorder.onstop = () => void this.finish(run);
      recorder.start(timesliceMs);
      this.run = run;
      window.addEventListener("beforeunload", this.confirmLeaving);
      this.update({ phase: "recording" });
      this.announce();
      this.upload(run);
    } catch (error) {
      if (revision !== this.revision) return;
      if (
        failure === "capture" &&
        error instanceof DOMException &&
        (error.name === "AbortError" || error.name === "NotAllowedError")
      )
        this.update({ phase: "idle" });
      else
        this.update({
          phase: "failed",
          error: error instanceof MonitorSelectionError ? "screen" : failure,
        });
    } finally {
      if (!this.run || this.run.mixer !== mixer) {
        stream?.getTracks().forEach((track) => track.stop());
        if (mixer) mixer.dispose();
        else if (context) void context.close().catch(() => undefined);
        if (draftKey) {
          await draftWriter.send({ kind: "close" }).catch(() => undefined);
          draftWriter.dispose();
          await removeDraft(draftKey).catch(() => undefined);
        }
      }
    }
  }

  private recordingInputs({ systemAudio }: Run): AudioInputs {
    const inputs = this.audioInputs();
    // System audio already carries the remote voice and lesson playing on this device.
    return systemAudio?.readyState === "live" && !systemAudio.muted
      ? [inputs[0], systemAudio, null, null]
      : inputs;
  }

  synchronizeAudio() {
    const run = this.run;
    if (!run || this.view.phase !== "recording") return;
    try {
      run.mixer.update(this.recordingInputs(run));
    } catch {
      this.fail(run, "encoding");
    }
  }

  saveCheckpoint() {
    const run = this.run;
    if (
      !run?.uploader ||
      run.saveCheckpoint ||
      run.error ||
      (this.view.phase !== "recording" && this.view.phase !== "paused")
    )
      return;
    run.saveCheckpoint = {};
    this.update({ checkpoint: "saving" });
    try {
      run.recorder.requestData();
    } catch {
      run.saveCheckpoint = undefined;
      this.update({ checkpoint: "failed" });
    }
  }

  stop(notifyPeer = true) {
    const run = this.run;
    if (!run || this.view.phase === "saving") return;
    this.update({ phase: "saving" });
    if (run.recorder.state !== "inactive") run.recorder.stop();
    run.source.getTracks().forEach((track) => track.stop());
    if (this.announced?.run === run) {
      this.announced = undefined;
      if (notifyPeer) void this.release(run.id);
    }
  }

  private announce() {
    const run = this.run;
    if (
      !this.statusOnline ||
      !run ||
      this.view.phase !== "recording" ||
      this.announced
    )
      return;
    const pending = { run };
    this.announced = pending;
    void this.hub.invoke("StartRecording", run.id).catch(() => {
      if (this.announced === pending) this.announced = undefined;
    });
  }

  private write(run: Run, data: Blob) {
    if (run.error) return;
    if (!data.size) {
      this.markCheckpoint(run);
      return;
    }
    if (
      run.maxBytes &&
      run.written + run.waitingBytes + run.writingBytes + data.size >
        run.maxBytes
    ) {
      this.stop();
      return;
    }
    if (
      run.waitingBytes + run.writingBytes + data.size > maxQueuedBytes ||
      run.waiting.length >= maxWaitingChunks
    ) {
      this.fail(run, "write");
      return;
    }
    run.waiting.push(data);
    run.waitingBytes += data.size;
    this.markCheckpoint(run);
    run.draining ??= Promise.resolve().then(() => this.drain(run));
  }

  private markCheckpoint(run: Run) {
    if (!run.saveCheckpoint) return;
    run.saveCheckpoint.boundary ??=
      run.written + run.writingBytes + run.waitingBytes;
    this.completeCheckpoint(run);
  }

  private completeCheckpoint(run: Run) {
    const boundary = run.saveCheckpoint?.boundary;
    if (boundary === undefined || run.written < boundary) return;
    run.saveCheckpoint = undefined;
    this.update({ checkpoint: boundary > 0 ? "saved" : "failed" });
  }

  private async drain(run: Run) {
    try {
      for (let data = run.waiting.shift(); data; data = run.waiting.shift()) {
        run.waitingBytes -= data.size;
        run.writingBytes = data.size;
        await run.draftWriter.send({ kind: "append", data });
        run.written += data.size;
        this.completeCheckpoint(run);
        this.upload(run);
      }
    } catch {
      this.fail(run, "write");
    } finally {
      run.writingBytes = 0;
      run.draining = undefined;
    }
  }

  private fail(run: Run, error: ErrorCode) {
    run.error ??= error;
    run.waiting.length = 0;
    run.waitingBytes = 0;
    if (run.saveCheckpoint) {
      run.saveCheckpoint = undefined;
      this.update({ checkpoint: "failed" });
    }
    this.stop();
  }

  private upload(run: Run, onlineEvent = false) {
    if (
      !run.uploader ||
      run.uploading ||
      (this.view.phase !== "recording" && this.view.phase !== "paused") ||
      (!onlineEvent && (!navigator.onLine || (run.retryAt ?? 0) > Date.now()))
    )
      return;
    run.uploading = run.uploader
      .sync(run.written, false, 0, this.canUpload)
      .then((value) => {
        run.retries = 0;
        run.retryAt = undefined;
        if (this.run === run && this.view.driveRetrying)
          this.update({ driveRetrying: false });
        return value;
      })
      .catch(() => {
        run.retries = Math.min(5, (run.retries ?? 0) + 1);
        run.retryAt = Date.now() + 1500 * 2 ** run.retries;
        if (this.run === run && !this.view.driveRetrying)
          this.update({ driveRetrying: true });
        return undefined;
      })
      .finally(() => {
        run.uploading = undefined;
      });
  }

  private async finish(run: Run) {
    if (this.run !== run) return;
    this.stop();
    run.mixer.dispose();
    await run.draining;
    try {
      await run.draftWriter.send({ kind: "close" });
    } catch {
      run.error ??= "write";
    } finally {
      run.draftWriter.dispose();
    }
    try {
      if (run.uploader) {
        const transfer = run.uploader;
        const uploaded = await navigator.locks.request(
          "ilw-drive:" + run.draftKey,
          async () => {
            await run.uploading;
            if (
              !run.written ||
              !(await transfer.sync(run.written, true, this.duration(run)))
            )
              return false;
            await removeDraft(run.draftKey);
            return true;
          },
        );
        if (uploaded) {
          this.update({ phase: "requested" });
        } else {
          this.update({ phase: "failed", error: run.error ?? "download" });
        }
      } else if (run.error || !run.written) {
        this.update({ phase: "failed", error: run.error ?? "encoding" });
      } else {
        // Legacy local export is enabled only by the server recording policy.
        const draft = { key: run.draftKey, name: run.name, size: run.written };
        await this.downloads.request(draft, false);
        this.update({ phase: "requested", draft, backupLink: undefined });
      }
    } catch {
      this.update({ phase: "failed", error: "download" });
    } finally {
      window.removeEventListener("beforeunload", this.confirmLeaving);
      this.run = undefined;
      if (this.view.checkpoint) this.update({ checkpoint: undefined });
      if (!this.cloudCredentials) this.update({ cloud: false });
      if (run.uploader && this.view.phase === "failed") {
        const draft = await this.drafts
          .send({ kind: "find", scope: this.scope + "-drive" })
          .catch(() => undefined);
        if (draft) this.update({ draft });
      } else {
        await this.refreshDraft();
      }
    }
  }

  private duration(run: Run) {
    return Math.max(
      0,
      Math.min(
        14_400,
        Math.round(
          ((run.pausedAt ?? Date.now()) -
            run.startedAt -
            (run.pausedMillis ?? 0)) /
            1000,
        ),
      ),
    );
  }

  private async refreshDraft() {
    if (
      !this.policy?.legacyLocal ||
      this.run ||
      this.view.recovering ||
      this.view.phase === "starting"
    )
      return;
    const scope = this.scope;
    try {
      const draft =
        (this.view.phase === "requested" || this.view.phase === "recovered"
          ? this.view.draft
          : undefined) ??
        (await this.drafts.send({ kind: "find", scope })) ??
        (scope ? await this.drafts.send({ kind: "find" }) : undefined);
      const url = draft
        ? await this.downloads.prepare(draft).catch(() => undefined)
        : undefined;
      if (scope === this.scope && !this.run && !this.view.recovering)
        this.update({
          draft,
          backupLink:
            draft && url
              ? { url, name: this.downloads.recoveryName(draft) }
              : undefined,
        });
    } catch {
      // Draft discovery must not interrupt a lesson.
    }
  }

  async recoverOnJoin() {
    if (
      !this.canCapture ||
      !this.scope ||
      !this.role ||
      this.run ||
      this.view.phase === "starting" ||
      this.view.phase === "waiting" ||
      this.view.recovering
    )
      return;
    if (this.cloudCredentials) {
      await this.recoverCloud();
      return;
    }
    if (!this.policy?.legacyLocal) return;
    const scope = this.scope;
    this.update({ phase: "idle", error: undefined, recovering: true });
    try {
      const draft = await this.drafts.send({
        kind: "find",
        scope,
        pending: true,
      });
      if (
        draft &&
        this.role &&
        this.scope === scope &&
        (await this.downloads.request(draft, true))
      )
        this.update({ phase: "recovered", draft, backupLink: undefined });
    } catch {
      this.update({ phase: "failed", error: "download" });
    } finally {
      this.update({ recovering: false });
      await this.refreshDraft();
    }
  }

  private async recoverCloud() {
    const cloud = this.cloudCredentials;
    if (!cloud || !this.scope) return;
    const scope = this.scope + "-drive";
    this.update({ recovering: true });
    try {
      for (let count = 0; count < 8; count++) {
        const draft = await this.drafts.send({ kind: "find", scope });
        if (!draft || !this.role) return;
        this.update({ draft });
        const segment = draft.key.slice(14, 50);
        const elapsed =
          ((draft.lastCheckpoint ?? 0) - Number(draft.key.slice(0, 13))) / 1000;
        const seconds = Math.max(0, Math.min(14_400, Math.round(elapsed)));
        const uploaded = await navigator.locks.request(
          "ilw-drive:" + draft.key,
          async () => {
            const transfer = new DriveChunkUploader(
              cloud.token,
              cloud.seat,
              segment,
              draft.key,
              () => undefined,
            );
            const recovered = await transfer.sync(draft.size, true, seconds);
            if (recovered) await removeDraft(draft.key);
            return recovered;
          },
        );
        if (!uploaded) throw new Error("Pending recording unavailable");
        this.update({ phase: "recovered", draft: undefined });
      }
    } catch {
      this.update({ phase: "failed", error: "download" });
    } finally {
      this.update({ recovering: false });
    }
  }

  backupRequested() {
    const { draft } = this.view;
    if (!draft) return;
    this.update({ phase: "recovered", error: undefined });
    void this.downloads.markRequested(draft).catch(() => undefined);
  }

  async discardDraft() {
    const { draft, recovering, phase } = this.view;
    if (!draft || recovering || this.run || phase === "starting") return;
    this.update({ recovering: true, error: undefined });
    try {
      if (this.cloudCredentials && this.view.cloud)
        await navigator.locks.request("ilw-drive:" + draft.key, () =>
          removeDraft(draft.key),
        );
      else await this.downloads.discard(draft);
      this.update({ phase: "idle", draft: undefined, backupLink: undefined });
    } catch {
      this.update({ phase: "failed", error: "write" });
    } finally {
      this.update({ recovering: false });
      await this.refreshDraft();
    }
  }

  private async release(id: string) {
    try {
      if (this.hub.state === HubConnectionState.Connected)
        await this.hub.invoke("EndRecording", id);
    } catch {
      // Admission cleanup removes this seat's activity when signaling disconnects.
    }
  }

  private readonly confirmLeaving = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = "";
  };

  private update(patch: Partial<Status>) {
    this.view = { ...this.view, ...patch };
    this.listeners.forEach((listener) => listener());
  }
}
