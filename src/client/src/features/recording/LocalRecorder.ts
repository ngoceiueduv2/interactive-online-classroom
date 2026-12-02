import { HubConnectionState, type HubConnection } from "@microsoft/signalr";
import { captureMonitor, MonitorSelectionError } from "../media/monitorCapture";
import {
  rememberRecordingFolder,
  savedRecordingFolder,
  type DirectoryWindow,
  type RecordingFolder,
} from "./recordingFolder";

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
  folderName?: string;
  error?: ErrorCode;
};

type BrowserPicker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle>;
type FileWindow = Window & { showSaveFilePicker?: BrowserPicker };

const formats = [
  {
    mime: "video/webm;codecs=vp8,opus",
    type: "video/webm",
    extension: ".webm",
  },
  {
    mime: "video/mp4;codecs=avc1.42001E,mp4a.40.2",
    type: "video/mp4",
    extension: ".mp4",
  },
];
const maxQueuedBytes = 16 * 1024 * 1024;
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
  source: MediaStream;
  systemAudio?: MediaStreamTrack;
  mixer: AudioMix;
  recorder: MediaRecorder;
  writer: FileSystemWritableFileStream;
  queued: number;
  written: number;
  writes: Promise<void>;
  error?: ErrorCode;
};

type Destination =
  { file: FileSystemFileHandle } | { folder: RecordingFolder; name: string };

export class LocalRecorder {
  private view: Status = { phase: "idle", available: false };
  private readonly listeners = new Set<() => void>();
  private readonly format =
    typeof MediaRecorder === "undefined"
      ? undefined
      : formats.find((item) => MediaRecorder.isTypeSupported(item.mime));
  private readonly canCapture: boolean;
  private destination?: Destination;
  private folder?: RecordingFolder;
  private readonly directoryPicker = (window as DirectoryWindow)
    .showDirectoryPicker;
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
      (this.directoryPicker || (window as FileWindow).showSaveFilePicker) &&
      this.format
    );
    if (this.canCapture && this.directoryPicker)
      void savedRecordingFolder()
        .then((folder) => {
          if (folder && !this.folder && this.view.phase === "idle")
            this.setFolder(folder, false);
        })
        .catch(() => undefined);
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
    independentRecording: boolean,
    entries: RecordingActivity[],
  ) {
    this.role = role;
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
      this.view.phase === "choosing" ||
      this.view.phase === "starting"
    )
      return;
    if (this.destination) {
      await this.capture(this.destination, this.revision);
      return;
    }
    const format = this.format!;
    const role = this.role;
    const revision = ++this.revision;
    this.update({ phase: "choosing", error: undefined });
    try {
      const now = new Date();
      const localDay = now.toLocaleDateString("sv-SE");
      const localTime = now
        .toLocaleTimeString("sv-SE", { hour12: false })
        .replaceAll(":", "-");
      const suffix = crypto.randomUUID().slice(0, 8);
      const name = `classroom-${role}-${localDay}_${localTime}-${suffix}${format.extension}`;
      let destination: Destination;
      if (this.directoryPicker) {
        const known = this.folder;
        const granted =
          known &&
          (await known
            .queryPermission({ mode: "readwrite" })
            .catch(() => "denied"));
        if (revision !== this.revision) return;
        const folder =
          known && granted === "granted" ? known : await this.chooseFolder();
        if (revision !== this.revision) return;
        this.setFolder(folder);
        destination = { folder, name };
      } else {
        const file = await (window as FileWindow).showSaveFilePicker!({
          suggestedName: name,
          types: [
            {
              description: "Classroom recording",
              accept: { [format.type]: [format.extension] },
            },
          ],
        });
        if (!file.name.toLowerCase().endsWith(format.extension))
          throw new Error("Unexpected recording extension");
        destination = { file };
      }
      if (revision !== this.revision) return;
      this.destination = destination;
      if (navigator.userActivation?.isActive === false)
        this.update({ phase: "ready" });
      else await this.capture(destination, revision);
    } catch (error) {
      if (revision !== this.revision) return;
      if (error instanceof DOMException && error.name === "AbortError")
        this.update({ phase: "idle" });
      else this.update({ phase: "failed", error: "file" });
    }
  }

  async changeFolder() {
    if (
      !this.directoryPicker ||
      !this.view.available ||
      !["idle", "saved", "failed"].includes(this.view.phase)
    )
      return;
    const previous = this.view.phase;
    const revision = ++this.revision;
    this.update({ phase: "choosing", error: undefined });
    try {
      const folder = await this.chooseFolder();
      if (revision !== this.revision) return;
      this.setFolder(folder);
      this.update({ phase: "idle" });
    } catch (error) {
      if (revision !== this.revision) return;
      if (error instanceof DOMException && error.name === "AbortError")
        this.update({ phase: previous === "saved" ? "saved" : "idle" });
      else this.update({ phase: "failed", error: "file" });
    }
  }

  private chooseFolder() {
    return this.directoryPicker!.call(window, {
      mode: "readwrite",
      id: "classroom-recordings",
    });
  }

  private setFolder(folder: RecordingFolder, remember = true) {
    if (folder === this.folder) return;
    this.folder = folder;
    this.update({ folderName: folder.name });
    if (remember) void rememberRecordingFolder(folder).catch(() => undefined);
  }

  private async capture(destination: Destination, revision: number) {
    this.update({ phase: "starting" });
    const id = crypto.randomUUID();
    let stream: MediaStream | undefined;
    let writer: FileSystemWritableFileStream | undefined;
    let context: AudioContext | undefined;
    let mixer: AudioMix | undefined;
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
      const file =
        "file" in destination
          ? destination.file
          : await destination.folder.getFileHandle(destination.name, {
              create: true,
            });
      if (revision !== this.revision) return;
      writer = await file.createWritable(exclusiveWrite);
      if (revision !== this.revision) return;
      failure = "encoding";
      const mixed = new MediaStream([
        video,
        mixer.output.stream.getAudioTracks()[0],
      ]);
      const recorder = new MediaRecorder(mixed, {
        mimeType: this.format!.mime,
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
        source: stream,
        systemAudio,
        mixer,
        writer,
        recorder,
        queued: 0,
        written: 0,
        writes: Promise.resolve(),
      };
      mixer.update(this.recordingInputs(run));
      video.onended = () => this.stop();
      for (const event of ["mute", "unmute", "ended"]) {
        systemAudio?.addEventListener(event, () => {
          if (this.run === run) this.synchronizeAudio();
        });
      }
      recorder.ondataavailable = ({ data }) => this.write(run, data);
      recorder.onerror = () => {
        run.error = "encoding";
        this.stop();
      };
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
      run.error = "encoding";
      this.stop();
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
    if (run.queued + data.size > maxQueuedBytes) {
      run.error = "write";
      this.stop();
      return;
    }
    run.queued += data.size;
    run.writes = run.writes.then(async () => {
      try {
        if (!run.error) {
          await run.writer.write(data);
          run.written += data.size;
        }
      } catch {
        run.error = "write";
        this.stop();
      } finally {
        run.queued -= data.size;
      }
    });
  }

  private async finish(run: Run) {
    this.stop();
    run.mixer.dispose();
    await run.writes;
    try {
      if (!run.written || run.error) throw new Error("Recording incomplete");
      await run.writer.close();
      this.update({ phase: "saved" });
    } catch {
      await run.writer.abort().catch(() => undefined);
      this.update({ phase: "failed", error: run.error ?? "write" });
    } finally {
      window.removeEventListener("beforeunload", this.confirmLeaving);
      this.run = undefined;
      this.destination = undefined;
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
