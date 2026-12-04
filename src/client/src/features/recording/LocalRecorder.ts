import { HubConnectionState, type HubConnection } from "@microsoft/signalr";
import { captureMonitor, MonitorSelectionError } from "../media/monitorCapture";
import { readDraft, RecordingDrafts, removeDraft } from "./RecordingDraft";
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
];
type Phase =
  | "idle"
  | "choosing"
  | "ready"
  | "starting"
  | "recording"
  | "saving"
  | "saved"
  | "failed";
type ErrorCode =
  "file" | "fileBusy" | "screen" | "capture" | "write" | "encoding";
type Status = {
  phase: Phase;
  peerRecording?: boolean;
  available: boolean;
  legacyServer?: boolean;
  error?: ErrorCode;
  draft?: Draft;
  recovering?: boolean;
};

type BrowserPicker = (options: {
  suggestedName: string;
  excludeAcceptAllOption: boolean;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle>;
type FileWindow = Window & { showSaveFilePicker?: BrowserPicker };

const format = {
  mime: "video/webm;codecs=vp8,opus",
  type: "video/webm",
  extension: ".webm",
};
const maxWaitingChunks = 32;
const exclusiveWrite: FileSystemCreateWritableOptions & { mode: "exclusive" } =
  {
    mode: "exclusive",
  };

class AudioMix {
  readonly output: MediaStreamAudioDestinationNode;
  private readonly compressor: DynamicsCompressorNode;
  private readonly tracks: AudioInputs = [null, null, null];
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
  draftWriter: RecordingDrafts;
  source: MediaStream;
  systemAudio?: MediaStreamTrack;
  mixer: AudioMix;
  recorder: MediaRecorder;
  writer: FileSystemWritableFileStream;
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
  private readonly canCapture: boolean;
  private destination?: FileSystemFileHandle;
  private filenameParts: string[] = [];
  private readonly filePicker = (window as FileWindow).showSaveFilePicker;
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
      this.filePicker &&
      typeof navigator.storage?.getDirectory === "function" &&
      typeof MediaRecorder !== "undefined" &&
      MediaRecorder.isTypeSupported(format.mime)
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
    role: Role,
    names: [className: string, teacherName: string, studentName: string],
    independentRecording: boolean,
    entries: RecordingActivity[],
  ) {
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
    else this.cancelOpening();
  }

  async record() {
    if (
      !this.view.available ||
      !this.role ||
      this.run ||
      this.view.recovering ||
      this.view.phase === "choosing" ||
      this.view.phase === "starting"
    )
      return;
    if (this.destination) {
      await this.capture(this.destination, this.revision);
      return;
    }
    const role = this.role;
    const revision = ++this.revision;
    this.update({ phase: "choosing", error: undefined });
    try {
      const now = new Date();
      const localDay = now.toLocaleDateString("sv-SE");
      const localTime = now
        .toLocaleTimeString("sv-SE", { hour12: false })
        .replaceAll(":", "-");
      const seat = role === "teacher" ? "Bản giáo viên" : "Bản học sinh";
      const name = [
        ...this.filenameParts,
        `${localDay}_${localTime}`,
        seat,
      ].join(" - ");
      const file = await this.filePicker!.call(window, {
        suggestedName: name + format.extension,
        excludeAcceptAllOption: true,
        types: [
          {
            description: "Classroom recording",
            accept: { [format.type]: [format.extension] },
          },
        ],
      });
      if (!file.name.toLowerCase().endsWith(format.extension))
        throw new Error("Unexpected recording extension");
      if (revision !== this.revision) return;
      this.destination = file;
      if (navigator.userActivation?.isActive === false)
        this.update({ phase: "ready" });
      else await this.capture(file, revision);
    } catch (error) {
      if (revision !== this.revision) return;
      if (error instanceof DOMException && error.name === "AbortError")
        this.update({ phase: "idle" });
      else this.update({ phase: "failed", error: "file" });
    }
  }

  private async capture(file: FileSystemFileHandle, revision: number) {
    this.update({ phase: "starting" });
    const id = crypto.randomUUID();
    let stream: MediaStream | undefined;
    let writer: FileSystemWritableFileStream | undefined;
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
      failure = "file";
      writer = await file.createWritable(exclusiveWrite);
      if (revision !== this.revision) return;
      failure = "write";
      draftKey = `${Date.now()}-${id} ${filePart(file.name.slice(0, -5), 96) || "Recording"}.webm`;
      await draftWriter.send({ kind: "open", key: draftKey });
      if (revision !== this.revision) return;
      void navigator.storage.persist().catch(() => undefined);
      failure = "encoding";
      const mixed = new MediaStream([
        video,
        mixer.output.stream.getAudioTracks()[0],
      ]);
      const recorder = new MediaRecorder(mixed, {
        mimeType: format.mime,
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
        draftWriter,
        source: stream,
        systemAudio,
        mixer,
        writer,
        recorder,
        waiting: [],
        waitingBytes: 0,
        writingBytes: 0,
        written: 0,
      };
      mixer.update(this.recordingInputs(run));
      video.onended = () => this.stop();
      for (const event of ["mute", "unmute", "ended"]) {
        systemAudio?.addEventListener(event, () => {
          if (this.run === run) this.synchronizeAudio();
        });
      }
      recorder.ondataavailable = ({ data }) => this.write(run, data);
      recorder.onerror = () => this.fail(run, "encoding");
      recorder.onstop = () => void this.finish(run);
      recorder.start(1000);
      this.run = run;
      window.addEventListener("beforeunload", this.confirmLeaving);
      this.update({ phase: "recording" });
      this.announce();
    } catch (error) {
      if (revision !== this.revision) return;
      if (
        failure === "capture" &&
        error instanceof DOMException &&
        error.name === "InvalidStateError"
      )
        this.update({ phase: "ready" });
      else {
        this.destination = undefined;
        if (
          failure === "capture" &&
          error instanceof DOMException &&
          (error.name === "AbortError" || error.name === "NotAllowedError")
        )
          this.update({ phase: "idle" });
        else
          this.update({
            phase: "failed",
            error:
              error instanceof MonitorSelectionError
                ? "screen"
                : failure === "file" &&
                    error instanceof DOMException &&
                    error.name === "NoModificationAllowedError"
                  ? "fileBusy"
                  : failure,
          });
      }
    } finally {
      if (!this.run || this.run.mixer !== mixer) {
        stream?.getTracks().forEach((track) => track.stop());
        if (mixer) mixer.dispose();
        else if (context) void context.close().catch(() => undefined);
        if (writer) await writer.abort().catch(() => undefined);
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
      ? [inputs[0], systemAudio, null]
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

  private cancelOpening() {
    this.revision++;
    this.destination = undefined;
    if (
      this.view.phase === "choosing" ||
      this.view.phase === "ready" ||
      this.view.phase === "starting"
    )
      this.update({ phase: "idle" });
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
        await run.writer.write(data);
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
    this.stop();
    run.mixer.dispose();
    await run.draining;
    let saved = false;
    try {
      if (!run.written || run.error) throw new Error("Recording incomplete");
      await run.writer.close();
      saved = true;
    } catch {
      await run.writer.abort().catch(() => undefined);
    } finally {
      await run.draftWriter.send({ kind: "close" }).catch(() => undefined);
      run.draftWriter.dispose();
      if (saved) await removeDraft(run.draftKey).catch(() => undefined);
      window.removeEventListener("beforeunload", this.confirmLeaving);
      this.run = undefined;
      this.destination = undefined;
      this.update(
        saved
          ? { phase: "saved" }
          : { phase: "failed", error: run.error ?? "write" },
      );
      await this.refreshDraft();
    }
  }

  private async refreshDraft() {
    if (this.run || this.view.recovering) return;
    try {
      const draft = await this.drafts.send({ kind: "find" });
      if (!this.run && !this.view.recovering) this.update({ draft });
    } catch {
      // Draft discovery must not interrupt a lesson.
    }
  }

  async recover() {
    const { draft, recovering, phase } = this.view;
    if (
      !draft ||
      !this.filePicker ||
      recovering ||
      this.run ||
      phase === "choosing" ||
      phase === "starting" ||
      phase === "ready"
    )
      return;
    this.update({ recovering: true, error: undefined });
    let writer: FileSystemWritableFileStream | undefined;
    try {
      const file = await this.filePicker.call(window, {
        suggestedName: draft.name,
        excludeAcceptAllOption: true,
        types: [
          {
            description: "Classroom recording",
            accept: { [format.type]: [format.extension] },
          },
        ],
      });
      if (!file.name.toLowerCase().endsWith(format.extension))
        throw new Error("Unexpected recording extension");
      await navigator.locks.request(
        `ilw-recording-recovery:${draft.key}`,
        async () => {
          const source = await readDraft(draft);
          if (source.size !== draft.size)
            throw new Error("Recording draft is incomplete");
          writer = await file.createWritable(exclusiveWrite);
          await writer.write(source);
          await writer.close();
          await removeDraft(draft.key).catch(() => undefined);
        },
      );
      this.update({ phase: "saved", draft: undefined });
    } catch (error) {
      if (writer) await writer.abort().catch(() => undefined);
      if (!(error instanceof DOMException && error.name === "AbortError"))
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
