import { HubConnectionState, type HubConnection } from "@microsoft/signalr";

type Role = "teacher" | "student";
type PermissionStatus = "requested" | "approved" | "declined" | "recording";
export type RecordingPermission = {
  id: string;
  role: Role;
  status: PermissionStatus;
};
type AudioInputs = [MediaStreamTrack | null, MediaStreamTrack | null];
type Phase =
  | "idle"
  | "choosing"
  | "ready"
  | "starting"
  | "recording"
  | "saving"
  | "saved"
  | "failed";
type ErrorCode = "request" | "file" | "tab" | "capture" | "write" | "encoding";
type Status = {
  phase: Phase;
  own?: RecordingPermission;
  peer?: RecordingPermission;
  available: boolean;
  error?: ErrorCode;
  fileName?: string;
};

type BrowserPicker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle>;
type CaptureDevice = MediaDevices & {
  setCaptureHandleConfig?: (config: {
    handle: string;
    permittedOrigins: string[];
  }) => void;
};
type CaptureTrack = MediaStreamTrack & {
  getCaptureHandle?: () => { handle: string } | null;
};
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

class AudioMix {
  readonly output: MediaStreamAudioDestinationNode;
  private readonly compressor: DynamicsCompressorNode;
  private readonly tracks: AudioInputs = [null, null];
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
  video: CaptureTrack;
  mixer: AudioMix;
  recorder: MediaRecorder;
  writer: FileSystemWritableFileStream;
  queued: number;
  written: number;
  writes: Promise<void>;
  error?: ErrorCode;
};

export class LocalRecorder {
  private view: Status = { phase: "idle", available: false };
  private readonly listeners = new Set<() => void>();
  private readonly handle = crypto.randomUUID();
  private readonly format =
    typeof MediaRecorder === "undefined"
      ? undefined
      : formats.find((item) => MediaRecorder.isTypeSupported(item.mime));
  private readonly canCapture: boolean;
  private file?: FileSystemFileHandle;
  private run?: Run;
  private revision = 0;
  private requesting = false;

  constructor(
    private readonly hub: HubConnection,
    private readonly audioInputs: () => AudioInputs,
  ) {
    const media = navigator.mediaDevices as CaptureDevice | undefined;
    try {
      media?.setCaptureHandleConfig?.({
        handle: this.handle,
        permittedOrigins: [location.origin],
      });
      this.canCapture = !!(
        media?.setCaptureHandleConfig &&
        typeof media.getDisplayMedia === "function" &&
        (window as FileWindow).showSaveFilePicker &&
        this.format
      );
    } catch {
      this.canCapture = false;
    }
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  snapshot = () => this.view;

  observe(role: Role, bothOnline: boolean, entries: RecordingPermission[]) {
    const own = entries.find((item) => item.role === role);
    const peer = entries.find((item) => item.role !== role);
    this.update({ own, peer, available: bothOnline && this.canCapture });
    if (this.run && (own?.id !== this.run.id || own.status !== "recording"))
      this.stop(false);
    if (
      (this.view.phase === "choosing" ||
        this.view.phase === "ready" ||
        this.view.phase === "starting") &&
      (!own || own.status === "declined")
    )
      this.cancelOpening();
  }

  disconnect() {
    this.update({ own: undefined, peer: undefined, available: false });
    if (this.run) this.stop(false);
    else this.cancelOpening();
  }

  async request() {
    if (
      !this.view.available ||
      this.requesting ||
      this.run ||
      (this.view.own && this.view.own.status !== "declined")
    )
      return;
    this.requesting = true;
    this.update({ phase: "idle", error: undefined, fileName: undefined });
    try {
      await this.hub.invoke("RequestRecording");
    } catch {
      this.update({ phase: "failed", error: "request" });
    } finally {
      this.requesting = false;
    }
  }

  async respond(id: string, allowed: boolean) {
    try {
      await this.hub.invoke("RespondRecording", id, allowed);
    } catch {
      this.update({ error: "request" });
    }
  }

  async endConsent(id: string) {
    if (this.run?.id === id) this.stop();
    else await this.release(id);
  }

  async chooseFile() {
    const own = this.view.own;
    if (
      !this.canCapture ||
      own?.status !== "approved" ||
      this.view.phase === "choosing"
    )
      return;
    const format = this.format!;
    const revision = ++this.revision;
    this.update({ phase: "choosing", error: undefined });
    try {
      const localDay = new Date().toLocaleDateString("sv-SE");
      const file = await (window as FileWindow).showSaveFilePicker!({
        suggestedName: `classroom-${localDay}${format.extension}`,
        types: [
          {
            description: "Classroom recording",
            accept: { [format.type]: [format.extension] },
          },
        ],
      });
      if (revision !== this.revision) return;
      if (!file.name.toLowerCase().endsWith(format.extension))
        throw new Error("Unexpected recording extension");
      this.file = file;
      this.update({ phase: "ready", fileName: file.name });
    } catch (error) {
      if (revision !== this.revision) return;
      if (error instanceof DOMException && error.name === "AbortError")
        this.update({ phase: "idle" });
      else this.update({ phase: "failed", error: "file" });
    }
  }

  async start() {
    const file = this.file;
    const own = this.view.own;
    if (this.view.phase !== "ready" || !file || own?.status !== "approved")
      return;
    const revision = ++this.revision;
    this.update({ phase: "starting" });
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
      stream = await navigator.mediaDevices.getDisplayMedia({
        preferCurrentTab: true,
        surfaceSwitching: "exclude",
        monitorTypeSurfaces: "exclude",
        video: { displaySurface: "browser", frameRate: { ideal: 15, max: 15 } },
        audio: false,
      } as DisplayMediaStreamOptions);
      if (revision !== this.revision) return;
      const video = stream.getVideoTracks()[0] as CaptureTrack | undefined;
      if (
        !video ||
        video.getSettings().displaySurface !== "browser" ||
        video.getCaptureHandle?.()?.handle !== this.handle
      ) {
        failure = "tab";
        throw new Error("Wrong recording source");
      }
      if (!(await ready)) throw new Error("Audio mixer unavailable");
      mixer = new AudioMix(context);
      mixer.update(this.audioInputs());
      failure = "file";
      writer = await file.createWritable();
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
      failure = "request";
      await this.hub.invoke("StartRecording", own.id);
      if (
        revision !== this.revision ||
        this.view.own?.id !== own.id ||
        this.view.own.status !== "recording" ||
        video.readyState !== "live" ||
        video.getCaptureHandle?.()?.handle !== this.handle
      )
        return;
      failure = "encoding";
      const run: Run = {
        id: own.id,
        video,
        mixer,
        writer,
        recorder,
        queued: 0,
        written: 0,
        writes: Promise.resolve(),
      };
      video.onended = () => this.stop();
      video.addEventListener("capturehandlechange", () => {
        if (video.getCaptureHandle?.()?.handle !== this.handle) this.stop();
      });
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
    } catch (error) {
      if (revision !== this.revision) return;
      if (
        failure === "capture" &&
        error instanceof DOMException &&
        error.name === "AbortError"
      )
        this.update({ phase: "ready" });
      else this.update({ phase: "failed", error: failure });
    } finally {
      if (!this.run || this.run.mixer !== mixer) {
        stream?.getTracks().forEach((track) => track.stop());
        if (mixer) mixer.dispose();
        else if (context) void context.close().catch(() => undefined);
        if (writer) await writer.abort().catch(() => undefined);
        if (
          this.view.own?.id === own.id &&
          this.view.own.status === "recording"
        ) {
          if (
            revision === this.revision &&
            this.snapshot().phase === "starting"
          )
            this.update({ phase: "failed", error: "capture" });
          await this.release(own.id);
        }
      }
    }
  }

  synchronizeAudio() {
    if (this.view.phase !== "recording") return;
    try {
      this.run?.mixer.update(this.audioInputs());
    } catch {
      if (this.run) {
        this.run.error = "encoding";
        this.stop();
      }
    }
  }

  stop(notifyPeer = true) {
    const run = this.run;
    if (!run || this.view.phase === "saving") return;
    this.update({ phase: "saving" });
    if (run.recorder.state !== "inactive") run.recorder.stop();
    run.video.stop();
    if (notifyPeer) void this.release(run.id);
  }

  private cancelOpening() {
    this.revision++;
    this.file = undefined;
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
    run.video.stop();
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
      this.file = undefined;
    }
  }

  private async release(id: string) {
    try {
      if (this.hub.state === HubConnectionState.Connected)
        await this.hub.invoke("EndRecording", id);
    } catch {
      // Admission cleanup removes the consent when signaling disconnects.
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
