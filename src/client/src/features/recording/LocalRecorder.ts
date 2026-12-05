import { HubConnectionState, type HubConnection } from "@microsoft/signalr";
import { captureMonitor, MonitorSelectionError } from "../media/monitorCapture";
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
  | "recording"
  | "saving"
  | "requested"
  | "recovered"
  | "failed";
type ErrorCode = "screen" | "capture" | "write" | "encoding" | "download";
type Status = {
  phase: Phase;
  peerRecording?: boolean;
  available: boolean;
  legacyServer?: boolean;
  error?: ErrorCode;
  draft?: Draft;
  backupLink?: { url: string; name: string };
  recovering?: boolean;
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

  constructor(
    private readonly hub: HubConnection,
    private readonly audioInputs: () => AudioInputs,
  ) {
    this.canCapture = !!(
      typeof navigator.mediaDevices?.getDisplayMedia === "function" &&
      navigator.locks &&
      typeof navigator.storage?.getDirectory === "function" &&
      typeof MediaRecorder !== "undefined" &&
      MediaRecorder.isTypeSupported(mimeType)
    );
    if (this.canCapture) {
      void this.refreshDraft();
      window.addEventListener("focus", () => void this.refreshDraft());
    }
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
    this.update({
      peerRecording:
        independentRecording && entries.some((item) => item.role !== role),
      available: independentRecording && this.canCapture,
      legacyServer: !independentRecording,
    });
    this.announce();
  }

  connectionLost() {
    this.statusOnline = false;
    this.announced = undefined;
    this.update({ peerRecording: false });
  }

  leave() {
    this.connectionLost();
    this.role = undefined;
    this.update({
      available: false,
      legacyServer: false,
    });
    if (this.run) this.stop(false);
    else if (this.view.phase === "starting") {
      this.revision++;
      this.update({ phase: "idle" });
    }
  }

  async record() {
    if (
      !this.view.available ||
      !this.role ||
      !this.scope ||
      this.run ||
      this.view.recovering ||
      this.view.phase === "starting"
    )
      return;
    const revision = ++this.revision;
    const now = new Date();
    const localDay = now.toLocaleDateString("sv-SE");
    const localTime = now
      .toLocaleTimeString("sv-SE", { hour12: false })
      .replaceAll(":", "-");
    const seat = this.role === "teacher" ? "Bản giáo viên" : "Bản học sinh";
    const name =
      [...this.filenameParts, `${localDay}_${localTime}`, seat].join(" - ") +
      ".webm";
    const id = crypto.randomUUID();
    const key = `${now.getTime()}-${id} ${this.scope} ${name}`;
    this.update({ phase: "starting", error: undefined });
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
      const capture = await captureMonitor(15, true);
      const { video } = capture;
      stream = capture.stream;
      if (revision !== this.revision) return;
      if (!(await ready)) throw new Error("Audio mixer unavailable");
      const [systemAudio] = stream.getAudioTracks();
      mixer = new AudioMix(context);
      failure = "write";
      draftKey = key;
      await draftWriter.send({ kind: "open", key: draftKey });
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
    if (!data.size || run.error) return;
    if (
      run.waitingBytes + run.writingBytes + data.size > maxQueuedBytes ||
      run.waiting.length >= maxWaitingChunks
    ) {
      this.fail(run, "write");
      return;
    }
    run.waiting.push(data);
    run.waitingBytes += data.size;
    run.draining ??= Promise.resolve().then(() => this.drain(run));
  }

  private async drain(run: Run) {
    try {
      for (let data = run.waiting.shift(); data; data = run.waiting.shift()) {
        run.waitingBytes -= data.size;
        run.writingBytes = data.size;
        await run.draftWriter.send({ kind: "append", data });
        run.written += data.size;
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
    this.stop();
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
      if (run.error || !run.written) {
        this.update({ phase: "failed", error: run.error ?? "encoding" });
      } else {
        const draft = { key: run.draftKey, name: run.name, size: run.written };
        await this.downloads.request(draft, false);
        this.update({ phase: "requested", draft, backupLink: undefined });
      }
    } catch {
      this.update({ phase: "failed", error: "download" });
    } finally {
      window.removeEventListener("beforeunload", this.confirmLeaving);
      this.run = undefined;
      await this.refreshDraft();
    }
  }

  private async refreshDraft() {
    if (this.run || this.view.recovering || this.view.phase === "starting")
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
      this.view.recovering
    )
      return;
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
      await this.downloads.discard(draft);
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
