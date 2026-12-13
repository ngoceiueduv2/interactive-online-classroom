import { ClassroomAudioMixer, type AudioInputs } from "./ClassroomAudioMixer";
import { HubConnectionState, type HubConnection } from "@microsoft/signalr";
import { captureMonitor, MonitorSelectionError } from "../media/monitorCapture";
import {
  DriveChunkUploader,
  PublishedRecording,
  RecordingTransferError,
  ReplacementRejected,
  type DriveIssue,
  type RecordingPolicy,
  type UploadMode,
} from "./DriveChunkUploader";
import {
  RecordingDownloads,
  RecordingDrafts,
  removeDraft,
} from "./RecordingDraft";
import type { Draft } from "./recordingDraftProtocol";
import { OpfsRecordingSpooler } from "./OpfsRecordingSpooler";
import { RecordingUploadPacer } from "./RecordingUploadPacer";
import type { RecordingNetworkSample } from "../media/Peer";

type Role = "teacher" | "student";
export type RecordingActivity = {
  id: string;
  role: Role;
};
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
  | "screen"
  | "capture"
  | "permission"
  | "captureUnavailable"
  | "captureFocus"
  | "activation"
  | "write"
  | "encoding"
  | "download";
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
  localBytes?: number;
  driveIssue?: DriveIssue;
  driveYielding?: boolean;
  pendingParts?: number;
  partial?: boolean;
  screenEnded?: boolean;
  audioWarning?: boolean;
  seconds?: number;
  /** Bytes saved on this device that Drive has not confirmed yet. */
  backlogBytes?: number;
  /** Measured Drive upload throughput in bytes per second. */
  uploadRate?: number;
};

const mimeType = "video/webm;codecs=vp8,opus";
const cloudTimesliceMs = 2_000;
const legacyTimesliceMs = 15_000;
const heartbeatIntervalMs = 15_000;
const uploadIntervalMs = 1_000;
// Start the next file before the per-file Drive limit so long lessons continue recording.
const rolloverRatio = 0.9;

type Run = {
  id: string;
  draftKey: string;
  name: string;
  spool: OpfsRecordingSpooler;
  source: MediaStream;
  systemAudio?: MediaStreamTrack;
  mixer: ClassroomAudioMixer;
  recorder: MediaRecorder;
  error?: ErrorCode;
  startedAt: number;
  pausedAt?: number;
  pausedMillis?: number;
  maxBytes?: number;
  uploader?: DriveChunkUploader;
  uploading?: Promise<boolean | undefined>;
  retryAt?: number;
  retries?: number;
  finishedAt?: number;
  encoded: boolean;
  encoderCheckAt: number;
  requestedData?: boolean;
  replacedEncoder?: boolean;
  missingAudioSamples?: number;
  triedAudioReconnect?: boolean;
  /** The capture continues in a newer run; finishing must keep the source and mixer. */
  rotated?: boolean;
  rotating?: boolean;
  /** Recorded seconds of earlier files in the same continuous capture. */
  baseSeconds?: number;
};
type ClosedPart = {
  segment: string;
  draftKey: string;
  name: string;
  bytes: number;
  seconds: number;
  uploader: DriveChunkUploader;
};
type CloudCredentials = { token: string; seat: string };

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
  private cloudCredentials?: CloudCredentials;
  private paired = false;
  private pairChanged?: () => void;
  private heartbeatTimer?: number;
  private uploadTimer?: number;
  private captureTimer?: number;
  private pendingParts: ClosedPart[] = [];
  private publishingParts = false;
  private retryPartsTimer?: number;
  private readonly uploadPacer: RecordingUploadPacer;
  private guarding = false;

  constructor(
    private readonly hub: HubConnection,
    private readonly audioInputs: () => AudioInputs,
    mediaNetwork: () => {
      mediaConnected: boolean;
      protectedMedia: boolean;
      sample?: RecordingNetworkSample;
    },
  ) {
    this.uploadPacer = new RecordingUploadPacer(() => {
      const { mediaConnected, ...network } = mediaNetwork();
      return { ...network, inCall: this.paired || mediaConnected };
    });
    this.canCapture = !!(
      typeof navigator.mediaDevices?.getDisplayMedia === "function" &&
      navigator.locks &&
      typeof navigator.storage?.getDirectory === "function" &&
      typeof MediaRecorder !== "undefined" &&
      MediaRecorder.isTypeSupported(mimeType)
    );
    window.addEventListener("focus", () => void this.refreshDraft());
    // Closing a tab with unsent recording data asks for confirmation first. The close
    // signal is sent only when the page actually goes away, so a cancelled prompt
    // keeps the upload running.
    window.addEventListener("pagehide", this.closePage);
    document.addEventListener("visibilitychange", () => {
      if (
        document.hidden &&
        this.run?.uploader &&
        this.run.recorder.state === "recording"
      )
        this.run.recorder.requestData();
    });
    window.addEventListener("online", () => {
      this.resumeUploads();
      if (this.cloudCredentials && this.role && !this.run)
        void this.recoverOnJoin();
    });
  }

  configure(policy: RecordingPolicy, token: string, seat: string) {
    const wasCloud = !!this.cloudCredentials;
    this.policy = policy;
    this.cloudCredentials =
      policy.cloud && policy.role === "teacher" ? { token, seat } : undefined;
    // Knowing the scope before Join lets the teacher's link resume unsent recordings
    // as soon as the page opens.
    if (policy.workspaceId && !this.scope) {
      this.scope = policy.workspaceId.toLowerCase() + "." + policy.role;
      this.role ??= policy.role;
    }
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
    // Losing classroom signaling does not stop a local capture. The teacher's screen and
    // voice are still recorded; pairing changes only when the student really leaves.
    this.statusOnline = false;
    this.announced = undefined;
    this.update({ peerRecording: false });
  }

  /** Whether the student is present, reconnecting within grace, or still on the call. */
  setPairing(paired: boolean) {
    this.setPaired(paired);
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
    this.paired = false;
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
      if (this.announced?.run.source === run.source) {
        const announcedId = this.announced.run.id;
        this.announced = undefined;
        if (this.statusOnline) void this.release(announcedId);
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
      run.encoderCheckAt = performance.now() + 5_000;
      run.requestedData = false;
      this.update({ phase: "recording" });
      this.synchronizeAudio();
      this.announce();
      this.resumeUploads();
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
      localBytes: undefined,
      driveIssue: undefined,
      driveYielding: false,
      partial: false,
      screenEnded: false,
      audioWarning: false,
      seconds: 0,
      draft: undefined,
      backupLink: undefined,
    });
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    let mixer: ClassroomAudioMixer | undefined;
    let started = false;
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
      if (cloud) {
        const { width, height } = video.getSettings();
        if ((width ?? 0) > 1920 || (height ?? 0) > 1080)
          await video
            .applyConstraints({
              width: { max: 1920 },
              height: { max: 1080 },
              frameRate: { max: 15 },
            })
            .catch(() => undefined);
      }
      failure = "capture";
      if (cloud && !this.paired) await this.waitForPair(video, revision);
      if (revision !== this.revision) return;
      if (video.readyState !== "live")
        throw new Error("Recording source ended");
      mixer = new ClassroomAudioMixer(context);
      failure = "write";
      const run = await this.preparePart(stream, mixer, scope, role, cloud);
      try {
        if (cloud && !this.paired) await this.waitForPair(video, revision);
        if (revision !== this.revision) return;
        failure = "capture";
        if (video.readyState !== "live")
          throw new Error("Recording source ended");
        failure = "encoding";
        mixer.update(this.recordingInputs(run));
        this.startRun(run);
        started = true;
      } finally {
        if (!started) await run.spool.discard();
      }
      video.onended = () => {
        if (this.run?.source === stream) {
          if (cloud) this.update({ screenEnded: true });
          this.stop();
        }
      };
      for (const event of ["mute", "unmute", "ended"]) {
        run.systemAudio?.addEventListener(event, () => {
          if (this.run?.source === stream) this.synchronizeAudio();
        });
      }
      void navigator.storage.persist().catch(() => undefined);
      this.update({ phase: "recording" });
      this.announce();
      this.upload(run);
    } catch (error) {
      if (revision !== this.revision) return;
      if (
        failure === "capture" &&
        error instanceof DOMException &&
        (error.name === "AbortError" || error.name === "NotAllowedError")
      ) {
        this.update({
          phase: "idle",
          error:
            this.cloudCredentials || enableCloud ? "permission" : undefined,
        });
      } else
        this.update({
          phase: "failed",
          error: this.captureError(error, failure),
        });
    } finally {
      if (!started) {
        stream?.getTracks().forEach((track) => track.stop());
        if (mixer) mixer.dispose();
        else if (context) void context.close().catch(() => undefined);
      }
    }
  }

  private captureError(error: unknown, failure: ErrorCode): ErrorCode {
    if (error instanceof MonitorSelectionError) return "screen";
    if (failure !== "capture" || !(error instanceof DOMException))
      return failure;
    if (error.name === "InvalidStateError") return "captureFocus";
    if (error.name === "NotReadableError" || error.name === "NotFoundError")
      return "captureUnavailable";
    return failure;
  }

  private async preparePart(
    source: MediaStream,
    mixer: ClassroomAudioMixer,
    scope: string,
    role: Role,
    cloud?: CloudCredentials,
  ) {
    const now = new Date();
    const id = crypto.randomUUID();
    const day = now.toLocaleDateString("sv-SE");
    const time = now
      .toLocaleTimeString("sv-SE", { hour12: false })
      .replaceAll(":", "-");
    const seat = role === "teacher" ? "Bản giáo viên" : "Bản học sinh";
    const name =
      [...this.filenameParts, `${day}_${time}`, seat].join(" - ") + ".webm";
    const draftKey = `${now.getTime()}-${id} ${scope}${cloud ? "-drive" : ""} ${name}`;
    const recorder = this.createEncoder(source, mixer);
    const spool = new OpfsRecordingSpooler(draftKey);
    await spool.open();
    const run: Run = {
      id,
      draftKey,
      name,
      spool,
      source,
      mixer,
      recorder,
      systemAudio: source.getAudioTracks()[0],
      startedAt: 0,
      encoded: false,
      encoderCheckAt: 0,
      maxBytes: cloud ? this.policy?.maxBytes : undefined,
      uploader: cloud && this.createUploader(cloud, id, draftKey, "segment"),
    };
    this.observeEncoder(run);
    return run;
  }

  private createUploader(
    cloud: CloudCredentials,
    segment: string,
    draftKey: string,
    mode: UploadMode,
  ) {
    return new DriveChunkUploader(
      cloud.token,
      cloud.seat,
      segment,
      draftKey,
      (bytes) => {
        if (
          this.run?.draftKey === draftKey ||
          (!this.run && this.pendingParts[0]?.draftKey === draftKey)
        )
          this.update({ cloudBytes: bytes });
        this.refreshBacklog();
      },
      mode,
    );
  }

  private createEncoder(source: MediaStream, mixer: ClassroomAudioMixer) {
    return new MediaRecorder(
      new MediaStream([
        source.getVideoTracks()[0],
        mixer.output.stream.getAudioTracks()[0],
      ]),
      { mimeType, videoBitsPerSecond: 700_000, audioBitsPerSecond: 64_000 },
    );
  }

  private observeEncoder(run: Run) {
    const recorder = run.recorder;
    recorder.ondataavailable = ({ data }) => this.write(run, data);
    recorder.onerror = () => this.replaceEncoder(run);
    recorder.onstop = () => void this.finish(run);
  }

  private startRun(run: Run) {
    run.recorder.start(run.uploader ? cloudTimesliceMs : legacyTimesliceMs);
    run.encoderCheckAt = performance.now() + 5_000;
    run.startedAt = Date.now();
    this.run = run;
    if (!run.uploader) return;
    this.captureTimer = window.setInterval(() => this.watchCapture(run), 1_000);
    this.heartbeatTimer = window.setInterval(() => {
      if (this.run === run && navigator.onLine) {
        void run.uploader?.heartbeat().catch(() => undefined);
        if (this.view.driveIssue)
          this.reportDriveIssue(run, this.view.driveIssue);
      }
    }, heartbeatIntervalMs);
    // Also retry when the screen is static and there is no new encoder event.
    this.uploadTimer = window.setInterval(
      () => this.upload(run),
      uploadIntervalMs,
    );
  }

  private watchCapture(run: Run) {
    if (this.run !== run || this.view.phase !== "recording") return;
    const seconds = (run.baseSeconds ?? 0) + this.duration(run);
    if (seconds !== this.view.seconds) this.update({ seconds });
    const now = performance.now();
    if (
      !run.encoded &&
      now >= run.encoderCheckAt &&
      run.recorder.state === "recording"
    ) {
      if (run.requestedData) this.replaceEncoder(run);
      else {
        run.requestedData = true;
        run.encoderCheckAt = now + 3_000;
        try {
          run.recorder.requestData();
        } catch {
          this.replaceEncoder(run);
        }
      }
    }
    if (this.view.phase !== "recording") return;
    const signal = run.mixer.signal();
    if (signal === "present") {
      run.missingAudioSamples = 0;
      run.triedAudioReconnect = false;
      if (this.view.audioWarning) this.update({ audioWarning: false });
    } else if (signal === "missing") {
      run.missingAudioSamples = (run.missingAudioSamples ?? 0) + 1;
      if (run.missingAudioSamples < 3) return;
      if (!run.triedAudioReconnect) {
        run.triedAudioReconnect = true;
        run.missingAudioSamples = 0;
        this.reconnectAudio();
      } else if (!this.view.audioWarning) this.update({ audioWarning: true });
    } else if (!run.triedAudioReconnect) {
      run.missingAudioSamples = 0;
    }
  }

  reconnectAudio() {
    const run = this.run;
    if (!run || this.view.phase !== "recording") return;
    void run.mixer.reconnect(this.recordingInputs(run)).catch(() => {
      if (this.run === run && this.view.phase === "recording")
        this.update({ audioWarning: true });
    });
  }

  private replaceEncoder(run: Run) {
    if (
      !run.uploader ||
      run.encoded ||
      run.replacedEncoder ||
      this.run !== run ||
      this.view.phase !== "recording" ||
      run.source.getVideoTracks()[0]?.readyState !== "live"
    ) {
      this.fail(run, "encoding");
      return;
    }
    run.replacedEncoder = true;
    const previous = run.recorder;
    try {
      run.recorder = this.createEncoder(run.source, run.mixer);
      previous.ondataavailable = previous.onerror = previous.onstop = null;
      if (previous.state !== "inactive") previous.stop();
      this.observeEncoder(run);
      run.recorder.start(cloudTimesliceMs);
      run.encoderCheckAt = performance.now() + 5_000;
      run.requestedData = false;
    } catch {
      this.fail(run, "encoding");
      if (run.recorder !== previous && run.recorder.state === "inactive")
        void this.finish(run);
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

  resumeUploads() {
    void this.publishParts();
    if (this.run) this.upload(this.run);
  }

  stop(notifyPeer = true) {
    const run = this.run;
    if (!run || this.view.phase === "saving") return;
    if (run.recorder.state !== "inactive") run.recorder.stop();
    this.releaseCapture(run, notifyPeer);
  }

  private releaseCapture(run: Run, notifyPeer: boolean) {
    if (this.view.phase === "saving") return;
    window.clearInterval(this.heartbeatTimer);
    window.clearInterval(this.uploadTimer);
    window.clearInterval(this.captureTimer);
    run.finishedAt = Date.now();
    this.update({
      phase: "saving",
      seconds: (run.baseSeconds ?? 0) + this.duration(run),
    });
    run.source.getTracks().forEach((track) => track.stop());
    if (this.announced?.run === run) {
      this.announced = undefined;
      if (notifyPeer) void this.release(run.id);
    }
  }

  private readonly closePage = () => {
    // Page teardown may cancel the last media request. Keep the small close
    // signal independent of the encoder. The server compares Drive's bytes with the
    // reported local backlog before it publishes anything.
    const run = this.run;
    this.requestPageClose();
    if (run?.uploader) this.stop(false);
  };

  private readonly requestPageClose = () => {
    this.run?.uploader?.requestClose();
    for (const part of this.pendingParts) part.uploader.requestClose();
  };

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

  private reportDriveIssue(run: Run, issue?: DriveIssue) {
    if (
      this.announced?.run === run &&
      this.hub.state === HubConnectionState.Connected
    )
      void this.hub
        .invoke("ReportRecordingStorage", run.id, issue ?? null)
        .catch(() => undefined);
  }

  private write(run: Run, data: Blob) {
    if (!data.size || run.error) return;
    run.encoded = true;
    if (run.maxBytes && run.spool.pendingSize + data.size > run.maxBytes) {
      // The rollover below normally prevents this; never exceed the Drive file limit.
      if (this.run === run) this.stop();
      return;
    }
    run.spool.append(
      data,
      () => {
        if (run.uploader && this.run === run) {
          this.uploadPacer.noteProduced(run.spool.size);
          this.update({ localBytes: run.spool.size });
          this.refreshBacklog();
        }
        if (
          run.maxBytes &&
          this.run === run &&
          run.spool.size >= run.maxBytes * rolloverRatio
        )
          void this.rotate(run);
        this.upload(run);
      },
      () => this.fail(run, "write"),
    );
  }

  /**
   * Continue the same capture in a new Drive file. Used before the per-file limit and when
   * the server has already published this file (for example after a long outage).
   */
  private async rotate(run: Run) {
    const scope = this.scope;
    const role = this.role;
    const cloud = this.cloudCredentials;
    if (
      run.rotating ||
      this.run !== run ||
      !scope ||
      !role ||
      !cloud ||
      (this.view.phase !== "recording" && this.view.phase !== "paused") ||
      run.source.getVideoTracks()[0]?.readyState !== "live"
    )
      return;
    run.rotating = true;
    let next: Run | undefined;
    try {
      next = await this.preparePart(run.source, run.mixer, scope, role, cloud);
    } catch {
      run.rotating = false;
      return;
    }
    if (
      this.run !== run ||
      run.source.getVideoTracks()[0]?.readyState !== "live"
    ) {
      await next.spool.discard();
      run.rotating = false;
      return;
    }
    const paused = this.view.phase === "paused";
    window.clearInterval(this.heartbeatTimer);
    window.clearInterval(this.uploadTimer);
    window.clearInterval(this.captureTimer);
    run.rotated = true;
    run.finishedAt = Date.now();
    next.baseSeconds = (run.baseSeconds ?? 0) + this.duration(run);
    next.systemAudio = run.systemAudio;
    if (run.recorder.state !== "inactive") run.recorder.stop();
    else void this.finish(run);
    const announced = this.announced?.run === run;
    this.announced = undefined;
    this.startRun(next);
    if (paused) {
      next.recorder.pause();
      next.pausedAt = Date.now();
    }
    this.update({ localBytes: 0, cloudBytes: 0 });
    if (announced) void this.release(run.id).then(() => this.announce());
    else this.announce();
  }

  private fail(run: Run, error: ErrorCode) {
    run.error ??= error;
    if (this.run === run) this.stop();
  }

  private upload(run: Run) {
    if (
      !run.uploader ||
      this.run !== run ||
      (this.view.phase !== "recording" && this.view.phase !== "paused")
    )
      return;
    const driveYielding = this.uploadPacer.yielding;
    if (!!this.view.driveYielding !== driveYielding)
      this.update({ driveYielding });
    if (
      run.uploading ||
      (this.publishingParts && run.spool.size > 0) ||
      !navigator.onLine ||
      (run.retryAt ?? 0) > Date.now()
    )
      return;
    const initialTicket = !run.uploader.hasTicket;
    const priorConfirmed = this.view.cloudBytes ?? 0;
    run.uploading = run.uploader
      .sync(run.spool.size, false, this.duration(run), this.uploadPacer)
      .then((value) => {
        run.retries = 0;
        run.retryAt = undefined;
        if (
          this.run === run &&
          this.view.driveIssue &&
          ((initialTicket && run.uploader?.hasTicket) ||
            (this.view.cloudBytes ?? 0) > priorConfirmed)
        ) {
          this.update({ driveIssue: undefined });
          this.reportDriveIssue(run);
        }
        return value;
      })
      .catch((error: unknown) => {
        if (error instanceof PublishedRecording) {
          // The server published this file while the lesson continued. Keep recording
          // in a new file; the full copy of this one is uploaded as a replacement.
          if (this.run === run) void this.rotate(run);
          return undefined;
        }
        run.retries = Math.min(5, (run.retries ?? 0) + 1);
        run.retryAt = Date.now() + 1500 * 2 ** run.retries;
        if (this.run === run) {
          const issue =
            error instanceof RecordingTransferError
              ? error.code
              : "unavailable";
          if (this.view.driveIssue !== issue) {
            this.update({ driveIssue: issue });
            this.reportDriveIssue(run, issue);
          }
          if (issue === "classroom_permission") this.stop();
        }
        return undefined;
      })
      .finally(() => {
        run.uploading = undefined;
      });
  }

  private async finish(run: Run) {
    if (run.rotated) {
      await this.finishRotated(run);
      return;
    }
    if (this.run !== run) return;
    this.releaseCapture(run, true);
    run.mixer.dispose();
    try {
      await run.spool.close();
    } catch {
      run.error ??= "write";
    }
    if (run.uploader) {
      await run.uploading;
      if (run.spool.size)
        this.pendingParts.push({
          segment: run.id,
          draftKey: run.draftKey,
          name: run.name,
          bytes: run.spool.size,
          seconds: this.duration(run),
          uploader: run.uploader,
        });
      else await removeDraft(run.draftKey).catch(() => undefined);
      this.update({ pendingParts: this.pendingParts.length, error: run.error });
      this.run = undefined;
      if (!this.run && !this.pendingParts.length)
        this.update({ phase: "failed", error: run.error ?? "encoding" });
      this.refreshBacklog();
      void this.publishParts();
      return;
    }
    try {
      if (run.error || !run.spool.size) {
        this.update({ phase: "failed", error: run.error ?? "encoding" });
      } else {
        // Legacy local export is enabled only by the server recording policy.
        const draft = {
          key: run.draftKey,
          name: run.name,
          size: run.spool.size,
        };
        await this.downloads.request(draft, false);
        this.update({ phase: "requested", draft, backupLink: undefined });
      }
    } catch {
      this.update({ phase: "failed", error: "download" });
    } finally {
      this.run = undefined;
      this.refreshGuard();
      await this.refreshDraft();
    }
  }

  private async finishRotated(run: Run) {
    try {
      await run.spool.close();
    } catch {
      run.error ??= "write";
    }
    await run.uploading;
    if (run.uploader && run.spool.size)
      this.pendingParts.push({
        segment: run.id,
        draftKey: run.draftKey,
        name: run.name,
        bytes: run.spool.size,
        seconds: this.duration(run),
        uploader: run.uploader,
      });
    else await removeDraft(run.draftKey).catch(() => undefined);
    this.update({ pendingParts: this.pendingParts.length });
    this.refreshBacklog();
    void this.publishParts();
  }

  private async publishParts() {
    if (this.publishingParts || !this.pendingParts.length || !navigator.onLine)
      return;
    if (this.retryPartsTimer !== undefined) return;
    this.publishingParts = true;
    try {
      while (this.pendingParts.length && navigator.onLine) {
        const part = this.pendingParts[0];
        void part.uploader.heartbeat().catch(() => undefined);
        let saved: boolean;
        try {
          saved = await navigator.locks.request(
            "ilw-drive:" + part.draftKey,
            () =>
              part.uploader.sync(
                part.bytes,
                true,
                part.seconds,
                this.uploadPacer,
              ),
          );
        } catch (error) {
          const cloud = this.cloudCredentials;
          if (
            error instanceof PublishedRecording &&
            part.uploader.mode === "segment" &&
            error.bytes < part.bytes &&
            cloud
          ) {
            // The server published a shorter prefix (for example after the backlog grace).
            // Upload this device's complete copy so it supersedes that prefix.
            this.pendingParts[0] = {
              ...part,
              uploader: this.createUploader(
                cloud,
                part.segment,
                part.draftKey,
                "replacement",
              ),
            };
            continue;
          }
          if (
            !(error instanceof PublishedRecording) &&
            !(error instanceof ReplacementRejected)
          )
            throw error;
          this.pendingParts.shift();
          await this.offerLocalBackup({
            key: part.draftKey,
            name: part.name,
            size: part.bytes,
          });
          continue;
        }
        if (!saved) {
          const driveYielding = this.uploadPacer.yielding;
          if (!!this.view.driveYielding !== driveYielding)
            this.update({ driveYielding });
          this.retryPendingParts(1_000);
          return;
        }
        await removeDraft(part.draftKey).catch(() => undefined);
        this.pendingParts.shift();
        this.update({
          pendingParts: this.pendingParts.length,
          driveIssue: undefined,
          driveYielding: false,
        });
        this.refreshBacklog();
      }
    } catch (error) {
      const issue =
        error instanceof RecordingTransferError ? error.code : "unavailable";
      this.update({ driveIssue: issue });
      this.retryPendingParts(
        issue === "authorization_required" ? 15_000 : 5_000,
      );
    } finally {
      this.publishingParts = false;
      this.refreshBacklog();
      if (this.run && !this.pendingParts.length) this.upload(this.run);
      else if (!this.run && !this.pendingParts.length) {
        if (this.view.phase === "saving")
          this.update({
            phase: "requested",
            cloud: !!this.cloudCredentials || this.view.cloud,
          });
      }
    }
  }

  private retryPendingParts(delay: number) {
    this.retryPartsTimer = window.setTimeout(() => {
      this.retryPartsTimer = undefined;
      void this.publishParts();
    }, delay);
  }

  private async offerLocalBackup(draft: Draft) {
    const url = await this.downloads.prepare(draft).catch(() => undefined);
    const backup = {
      partial: true,
      draft,
      backupLink: url
        ? { url, name: this.downloads.recoveryName(draft) }
        : undefined,
      pendingParts: this.pendingParts.length,
      recovering: false,
    };
    // A live recording keeps its own status; the download link stays available.
    if (this.run) this.update(backup);
    else
      this.update({
        ...backup,
        phase: "recovered",
        driveIssue: undefined,
        error: undefined,
      });
  }

  private duration(run: Run) {
    return Math.max(
      0,
      Math.min(
        14_400,
        Math.round(
          ((run.pausedAt ?? run.finishedAt ?? Date.now()) -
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
      this.pendingParts.length > 0 ||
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
      this.pendingParts.length > 0 ||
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
      // Queue every unsent journal of this seat. The shared upload queue then sends
      // them in order without blocking a new recording from starting.
      const queued = new Set(this.pendingParts.map((part) => part.draftKey));
      if (this.run) queued.add(this.run.draftKey);
      let found = 0;
      for (let count = 0; count < 8; count++) {
        const draft = await this.drafts.send({
          kind: "find",
          scope,
          oldest: true,
          exclude: [...queued],
        });
        if (!draft) break;
        queued.add(draft.key);
        const elapsed =
          ((draft.lastCheckpoint ?? 0) - Number(draft.key.slice(0, 13))) / 1000;
        const segment = draft.key.slice(14, 50);
        this.pendingParts.push({
          segment,
          draftKey: draft.key,
          name: draft.name,
          bytes: draft.size,
          seconds: Math.max(0, Math.min(14_400, Math.round(elapsed))),
          uploader: this.createUploader(cloud, segment, draft.key, "segment"),
        });
        found++;
      }
      if (found) {
        if (!this.run)
          this.update({
            phase: "saving",
            draft: undefined,
            cloudBytes: undefined,
            localBytes: undefined,
          });
        this.update({ pendingParts: this.pendingParts.length });
        this.refreshBacklog();
        void this.publishParts();
      }
    } catch {
      if (!this.run) this.update({ phase: "failed", error: "download" });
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
      this.update({
        phase: "idle",
        draft: undefined,
        backupLink: undefined,
        partial: false,
      });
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

  /** Bytes on this device that Drive has not confirmed, across the live and queued files. */
  private refreshBacklog() {
    let backlog = 0;
    const run = this.run;
    if (run?.uploader)
      backlog += Math.max(0, run.spool.size - run.uploader.confirmedBytes);
    for (const part of this.pendingParts)
      backlog += Math.max(0, part.bytes - part.uploader.confirmedBytes);
    const rate =
      this.pendingParts[0]?.uploader.throughput ?? run?.uploader?.throughput;
    if (backlog !== this.view.backlogBytes || rate !== this.view.uploadRate)
      this.update({ backlogBytes: backlog, uploadRate: rate });
  }

  /**
   * Ask before closing the page while a recording is active or unsent data remains.
   * Chrome shows its own generic prompt; the page shows the details.
   */
  private refreshGuard() {
    const { phase, cloud, backlogBytes } = this.view;
    const live =
      !!this.run &&
      (phase === "recording" || phase === "paused" || phase === "saving");
    const needed =
      live ||
      this.pendingParts.length > 0 ||
      (!!cloud && phase === "saving") ||
      (backlogBytes ?? 0) > 0;
    if (needed === this.guarding) return;
    this.guarding = needed;
    if (needed) window.addEventListener("beforeunload", this.confirmLeaving);
    else window.removeEventListener("beforeunload", this.confirmLeaving);
  }

  private update(patch: Partial<Status>) {
    this.view = { ...this.view, ...patch };
    this.refreshGuard();
    this.listeners.forEach((listener) => listener());
  }
}
