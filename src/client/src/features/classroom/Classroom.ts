import {
  HubConnectionBuilder,
  HubConnectionState,
  HttpTransportType,
  LogLevel,
} from "@microsoft/signalr";
import { Peer, screenFrameRate, type Signal } from "../media/Peer";
import { AudioActivity } from "../media/AudioActivity";
import { captureMonitor, MonitorSelectionError } from "../media/monitorCapture";
import { ChatThread } from "../chat/ChatThread";
import type { LessonReference } from "../document/contracts";
import {
  clearLessonAssetAccess,
  setLessonAssetAccess,
  type LessonAccessGrant,
} from "../document/lessonAssetAccess";
import { LearningWorkspace } from "../document/LearningWorkspace";
import {
  LiveStudy,
  type ListeningCue,
  type Place,
  type StudyViewport,
} from "../document/LiveStudy";
import {
  LocalRecorder,
  type RecordingActivity,
} from "../recording/LocalRecorder";
import {
  recordingRequest,
  type RecordingPolicy,
} from "../recording/DriveChunkUploader";
import type { RoomNotice } from "./roomLanguage";
import { classroomName } from "./className";
import {
  captureInput,
  defaultInput,
  hasInputPermission,
  listInputs,
  type InputChoice,
  type InputKind,
} from "../media/inputs";

type Role = "teacher" | "student";
type RoomState = {
  sessionId: string;
  revision: number;
  mediaEpoch: number;
  teacherOnline: boolean;
  teacherReserved?: boolean;
  studentReserved?: boolean;
  tutorMode?: string;
  cloudRecordingEnabled?: boolean;
  studentOnline: boolean;
  shareOwner: Role | null;
  recordings?: RecordingActivity[];
  independentRecording?: boolean;
  focus?: Place | null;
  studentPage?: string | null;
  studentDocumentId?: string | null;
  listening?: ListeningCue | null;
  viewport?: StudyViewport | null;
};
type JoinResult = {
  workspaceId: string;
  role: Role;
  teacherName: string;
  studentName: string;
  label?: string | null;
  state: RoomState;
  document?: LessonReference | null;
  documents?: LessonReference[];
  assetTicket?: string | null;
  assetKey?: string | null;
};
export type View = {
  phase: "idle" | "joining" | "joined" | "reconnecting" | "leaving";
  room?: JoinResult;
  media: RTCPeerConnectionState;
  camera?: MediaStream;
  screen?: MediaStream;
  remoteVideo?: MediaStream;
  remoteAudio?: MediaStream;
  muted: boolean;
  videoPaused: boolean;
  constrained: boolean;
  linkOffline?: boolean;
  picking: boolean;
  notice: RoomNotice;
  inputs: Record<InputKind, InputChoice>;
  recordingPolicy?: RecordingPolicy | null;
};

const idle: View = {
  phase: "idle",
  media: "new",
  muted: true,
  videoPaused: false,
  constrained: false,
  picking: false,
  notice: "",
  inputs: { mic: defaultInput, camera: defaultInput },
};
export class Classroom {
  readonly audioActivity = new AudioActivity();
  private view = idle;
  private readonly listeners = new Set<() => void>();
  private readonly hub = new HubConnectionBuilder()
    .withUrl("/hubs/classroom", {
      transport: HttpTransportType.WebSockets,
      skipNegotiation: true,
    })
    .withAutomaticReconnect({
      // Keep trying while the page is open. A family Wi-Fi or 4G outage can last longer
      // than half a minute, and non-technical users should not need a reconnect button.
      nextRetryDelayInMilliseconds: ({ previousRetryCount }) =>
        [0, 1000, 2000, 4000, 8000][previousRetryCount] ?? 10_000,
    })
    // Match the server's 5-second keep-alive and 20-second client timeout.
    .withKeepAliveInterval(5_000)
    .withServerTimeout(20_000)
    .configureLogging(LogLevel.None)
    .build();
  readonly chat = new ChatThread(this.hub);
  readonly learning = new LearningWorkspace(this.hub);
  readonly live = new LiveStudy(this.hub);
  readonly recording = new LocalRecorder(
    this.hub,
    () => [
      this.mic,
      this.view.remoteAudio?.getAudioTracks()[0] ?? null,
      this.lessonAudio,
      this.lessonVideoAudio,
    ],
    () => ({
      mediaConnected: this.view.media === "connected",
      protectedMedia: this.view.constrained,
      sample: this.peer?.recordingNetwork,
    }),
  );
  private peer?: Peer;
  private configuring?: number;
  private pendingSignals: Signal[] = [];
  private pendingState?: RoomState;
  private mic: MediaStreamTrack | null = null;
  private lessonAudio: MediaStreamTrack | null = null;
  private lessonVideoAudio: MediaStreamTrack | null = null;
  readonly onLessonAudio = (track: MediaStreamTrack | null) => {
    this.lessonAudio = track;
    this.recording.synchronizeAudio();
  };
  readonly onLessonVideoAudio = (track: MediaStreamTrack | null) => {
    this.lessonVideoAudio = track;
    this.recording.synchronizeAudio();
  };
  private camera: MediaStreamTrack | null = null;
  private activeDocument?: LessonReference;
  private screen: MediaStreamTrack | null = null;
  private shareId?: string;
  private restartTimer?: number;
  private generation = 0;
  private inventoryRevision = 0;
  private readonly refreshOnDeviceChange = () => void this.refreshInputs();
  private readonly tabKey: string;

  constructor(
    private readonly token: string,
    private readonly resumeKey: string,
  ) {
    this.tabKey = `ilw.room-tab.${resumeKey}`;
    this.hub.on("RoomChanged", (state: RoomState) => this.updateRoom(state));
    this.hub.on("Signal", (signal: Signal) => {
      if (this.peer?.epoch === signal.epoch) this.feed(this.peer, signal);
      else if (this.pendingSignals.length < 64)
        this.pendingSignals.push(signal);
    });
    this.hub.on("SeatReplaced", () => {
      // Another tab of this browser took over the same seat (for example a duplicated tab).
      if (this.view.phase === "idle" || this.view.phase === "leaving") return;
      sessionStorage.removeItem(this.tabKey);
      this.reset("busy");
      void this.hub.stop();
    });
    this.hub.onreconnecting(() => {
      if (this.view.phase === "idle" || this.view.phase === "leaving") return;
      this.chat.disconnect();
      this.learning.disconnect();
      this.live.reset(false);
      this.recording.connectionLost();
      // A healthy peer connection keeps audio, video and an active screen share while
      // only the classroom signaling reconnects.
      if (!this.peer || this.view.media !== "connected") this.resetPeer();
      this.update({
        phase: "reconnecting",
        notice: "reconnecting",
      });
    });
    this.hub.onreconnected(() => void this.rejoin());
    this.hub.onclose(() => {
      if (this.view.phase !== "idle" && this.view.phase !== "leaving")
        this.offline();
    });
    window.addEventListener("online", () => {
      if (this.view.linkOffline) void this.reconnect();
    });
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  snapshot = () => this.view;

  private policyLoad?: Promise<void>;
  private loadRecordingPolicy(refresh = false) {
    if (refresh) this.policyLoad = undefined;
    return (this.policyLoad ??= (async () => {
      let policy: RecordingPolicy | null = null;
      try {
        const response = await recordingRequest(this.token, "/policy");
        if (response.ok) policy = await response.json();
      } catch {
        // Recording may be disabled without interrupting the classroom.
      }
      if (policy) this.recording.configure(policy, this.token, this.resumeKey);
      this.update({ recordingPolicy: policy });
      // Resume unsent recordings as soon as the teacher's link opens, before Join.
      if (policy?.cloud && policy.role === "teacher")
        void this.recording.recoverOnJoin();
    })());
  }

  recordingHistoryToken() {
    return this.token;
  }

  startCloudRecording(source?: ReturnType<LocalRecorder["requestSource"]>) {
    const policy = this.view.recordingPolicy;
    const enable =
      !policy?.cloud && policy?.teacherCanEnable
        ? async () => {
            await this.hub.invoke("EnableTeacherRecording");
            if (!this.view.recordingPolicy?.cloud)
              await this.loadRecordingPolicy(true);
          }
        : undefined;
    return this.recording.record(source, enable);
  }

  resume() {
    void this.loadRecordingPolicy();
    if (sessionStorage.getItem(this.tabKey) === "joined") void this.join(true);
  }

  async join(resuming = false) {
    if (this.view.phase !== "idle") return;
    const generation = this.generation;
    const source =
      !resuming && this.view.recordingPolicy?.autoStart
        ? this.recording.requestSource()
        : undefined;
    let usedSource = false;
    this.audioActivity.enable();
    this.update({ phase: "joining", notice: "" });
    try {
      await this.loadRecordingPolicy();
      await this.hub.start();
      for (let attempt = 0; generation === this.generation; attempt++) {
        try {
          await this.joinRoom();
          break;
        } catch (error) {
          if (attempt >= 6 || this.joinError(error) !== "busy") throw error;
          await new Promise((resolve) => window.setTimeout(resolve, 500));
        }
      }
      if (generation !== this.generation) return;
      sessionStorage.setItem(this.tabKey, "joined");
      void this.startJoinInput("mic", generation, resuming);
      void this.startJoinInput("camera", generation, resuming);
      if (source) {
        usedSource = true;
        await this.startCloudRecording(source);
      }
      if (!resuming || this.view.recordingPolicy?.cloud)
        void this.recording.recoverOnJoin();
    } catch (error) {
      if (generation !== this.generation) return;
      this.reset(this.joinError(error));
      await this.hub.stop();
    } finally {
      if (source && !usedSource)
        void source.then((capture) => {
          if (!("error" in capture))
            capture.stream.getTracks().forEach((track) => track.stop());
        });
    }
  }

  private async startJoinInput(
    kind: InputKind,
    generation: number,
    resuming: boolean,
  ) {
    if (
      sessionStorage.getItem(`${this.tabKey}.${kind}`) === "off" ||
      (resuming && !(await hasInputPermission(kind))) ||
      generation !== this.generation ||
      !this.canUseInput(kind) ||
      this.currentInput(kind)
    )
      return;
    if (kind === "camera" && this.screen) return;
    await this.openInput(kind, this.view.inputs[kind].selected, "join");
  }

  async leave() {
    sessionStorage.removeItem(this.tabKey);
    this.reset("", "leaving");
    try {
      if (this.hub.state === HubConnectionState.Connected)
        await this.hub.invoke("Leave");
    } catch {
      // A disconnected seat is released by the server.
    } finally {
      await this.hub.stop();
      this.update({ phase: "idle" });
    }
  }

  async reconnect() {
    if (
      !this.view.linkOffline ||
      this.hub.state !== HubConnectionState.Disconnected
    )
      return;
    this.update({ linkOffline: false, notice: "reconnecting" });
    try {
      await this.hub.start();
      await this.rejoin();
    } catch {
      this.offline();
    }
  }

  openDocument(document: LessonReference) {
    const room = this.view.room;
    if (!room || this.view.phase !== "joined") return;
    this.activeDocument = document;
    const id = document.documentId ?? undefined;
    this.learning.attach(room.workspaceId, room.state.sessionId, room.role, id);
    this.live.attach(room.workspaceId, id);
  }

  private offline(reason: RoomNotice = "offline") {
    if (!this.view.room || reason === "invalid" || reason === "linkDisabled") {
      this.reset(reason);
      return;
    }
    this.chat.disconnect();
    this.learning.disconnect();
    this.live.reset(false);
    this.recording.connectionLost();
    this.update({ phase: "reconnecting", linkOffline: true, notice: reason });
  }

  async toggleMic() {
    if (!this.canUseInput("mic")) return;
    this.audioActivity.enable();
    if (this.mic?.readyState === "live") {
      this.mic.enabled = !this.mic.enabled;
      this.rememberInput("mic", this.mic.enabled);
      this.update({ muted: !this.mic.enabled });
      return;
    }
    await this.openInput("mic", this.view.inputs.mic.selected);
  }

  async toggleCamera() {
    if (!this.canUseInput("camera") || this.shareId) return;
    if (this.camera) {
      this.rememberInput("camera", false);
      this.camera.stop();
      this.camera = null;
      this.update({ camera: undefined });
      this.updateInput("camera", { label: "" });
      await this.peer?.setCamera(null).catch(() => undefined);
      return;
    }
    await this.openInput("camera", this.view.inputs.camera.selected);
  }

  refreshInputs = async () => {
    const revision = ++this.inventoryRevision;
    try {
      const options = await listInputs();
      if (revision !== this.inventoryRevision || this.view.phase === "idle")
        return;
      this.update({
        inputs: {
          mic: { ...this.view.inputs.mic, options: options.mic },
          camera: { ...this.view.inputs.camera, options: options.camera },
        },
      });
    } catch {
      // A hidden document or a browser permission can limit device enumeration.
    }
  };

  async allowInputList(kind: InputKind) {
    if (!this.canUseInput(kind)) return;
    await this.openInput(kind, "", "list");
  }

  async selectInput(kind: InputKind, id: string) {
    if (!this.canUseInput(kind)) return;
    const state = this.view.inputs[kind];
    if (id && !state.options.some((device) => device.id === id)) return;
    if (
      this.currentInput(kind)?.readyState === "live" &&
      id !== state.selected
    ) {
      await this.openInput(kind, id);
      return;
    }
    this.update({ notice: "" });
    this.updateInput(kind, { selected: id, error: "" });
  }

  private canUseInput(kind: InputKind) {
    return this.view.phase === "joined" && !this.view.inputs[kind].busy;
  }

  private currentInput(kind: InputKind) {
    return kind === "mic" ? this.mic : this.camera;
  }

  private rememberInput(kind: InputKind, enabled: boolean) {
    const key = `${this.tabKey}.${kind}`;
    if (enabled) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, "off");
  }

  private async openInput(
    kind: InputKind,
    id: string,
    action: "toggle" | "list" | "join" = "toggle",
  ) {
    const listOnly = action === "list";
    const generation = this.generation;
    const previous = this.currentInput(kind);
    const wasLive = previous?.readyState === "live";
    this.updateInput(kind, { busy: true, error: "" });
    let stream: MediaStream | undefined;
    let committed = false;
    try {
      stream = await captureInput(kind, id);
      if (generation !== this.generation) return;
      if (listOnly) {
        await this.refreshInputs();
        return;
      }
      const track = stream.getTracks()[0];
      if (!track || track.readyState !== "live")
        throw new Error("Capture unavailable");
      if (kind === "mic")
        track.enabled = !wasLive || previous?.enabled === true;
      await this.replaceInput(kind, track, generation);
      if (generation !== this.generation) return;

      if (kind === "mic") {
        this.mic = track;
        this.audioActivity.setInput("local", track);
        this.update({ muted: !track.enabled, notice: this.noticeAfter(kind) });
      } else {
        this.camera = track;
        this.update({ camera: stream, notice: this.noticeAfter(kind) });
      }
      committed = true;
      this.rememberInput(kind, track.enabled);
      previous?.stop();
      this.updateInput(kind, { selected: id, label: track.label });
      track.onended = () => this.inputEnded(kind, track);
      if (!stream.active) this.inputEnded(kind, track);
      void this.refreshInputs();
    } catch (failure) {
      if (generation !== this.generation) return;
      const error = listOnly ? "list" : wasLive ? "switch" : "enable";
      this.updateInput(kind, { error });
      const name = failure instanceof DOMException ? failure.name : "";
      const problem =
        name === "NotAllowedError" || name === "SecurityError"
          ? "blocked"
          : name === "NotFoundError" || name === "OverconstrainedError"
            ? "missing"
            : name === "NotReadableError" || name === "AbortError"
              ? "busy"
              : undefined;
      // A missing microphone at Join must be obvious: the other seat hears nothing.
      // A missing camera stays a quiet device status.
      if (action !== "join" || kind === "mic")
        this.update({ notice: { kind, action: error, problem } });
    } finally {
      if (!committed) stream?.getTracks().forEach((track) => track.stop());
      if (generation === this.generation)
        this.updateInput(kind, { busy: false });
    }
  }

  // A device that starts clears its own warning, not the other device's warning.
  private noticeAfter(kind: InputKind): RoomNotice {
    const { notice } = this.view;
    return typeof notice === "object" && notice.kind !== kind ? notice : "";
  }

  private async replaceInput(
    kind: InputKind,
    track: MediaStreamTrack,
    generation: number,
  ) {
    // A reconnect can replace the peer while the browser opens the new device.
    while (generation === this.generation) {
      const peer = this.peer;
      try {
        if (kind === "mic") await peer?.setMicrophone(track);
        else await peer?.setCamera(track);
      } catch (error) {
        if (generation === this.generation && this.peer === peer) throw error;
      }
      if (this.peer === peer) return;
    }
  }

  private inputEnded(kind: InputKind, track: MediaStreamTrack) {
    if (this.currentInput(kind) !== track) return;
    const notice = kind === "mic" ? "micEnded" : "cameraEnded";
    if (kind === "mic") {
      this.mic = null;
      this.audioActivity.setInput("local");
      this.update({ muted: true, notice });
    } else {
      this.camera = null;
      this.update({ camera: undefined, notice });
    }
    this.updateInput(kind, { label: "" });
    void this.refreshInputs();
  }

  private updateInput(kind: InputKind, patch: Partial<InputChoice>) {
    this.update({
      inputs: {
        ...this.view.inputs,
        [kind]: { ...this.view.inputs[kind], ...patch },
      },
    });
  }

  async startShare() {
    const peer = this.peer;
    if (
      !peer ||
      this.view.media !== "connected" ||
      this.view.room?.state.shareOwner ||
      this.view.picking
    )
      return;
    this.update({ picking: true, notice: "" });
    let stream: MediaStream | undefined;
    let track: MediaStreamTrack | undefined;
    let id: string | null = null;
    try {
      ({ stream, video: track } = await captureMonitor(screenFrameRate, false));
      if (this.peer !== peer || track.readyState !== "live") return;
      id = await this.hub.invoke<string | null>("AcquireShare", peer.epoch);
      if (!id) {
        this.update({ notice: "shareTaken" });
        return;
      }
      if (
        this.peer !== peer ||
        this.view.phase !== "joined" ||
        this.view.room?.state.shareOwner !== this.view.room?.role ||
        track.readyState !== "live"
      )
        return;
      this.shareId = id;
      this.screen = track;
      track.contentHint = "detail";
      track.onended = () => {
        if (this.screen === track) void this.stopShare();
      };
      await peer.setScreen(track);
      if (this.screen === track && this.peer === peer)
        this.update({ screen: stream });
    } catch (error) {
      this.update({
        notice:
          error instanceof MonitorSelectionError
            ? "shareWrongSource"
            : error instanceof DOMException && error.name === "NotAllowedError"
              ? "shareCanceled"
              : "shareFailed",
      });
      if (this.screen === track && track) await this.stopShare();
    } finally {
      if (!track || this.screen !== track) {
        stream?.getTracks().forEach((item) => item.stop());
        if (id) await this.release(id);
      }
      this.update({ picking: false });
    }
  }

  async stopShare() {
    const id = this.shareId;
    const peer = this.peer;
    this.dropScreen();
    try {
      await peer?.setScreen(null);
    } catch {
      this.update({
        notice: "shareStopped",
      });
    }
    if (id) await this.release(id);
  }

  private async release(id: string) {
    try {
      if (this.hub.state === HubConnectionState.Connected)
        await this.hub.invoke("ReleaseShare", id);
    } catch {
      // The room clears the reservation when the signaling connection leaves.
    }
  }

  private async joinRoom() {
    const generation = this.generation;
    const room = await this.hub.invoke<JoinResult>(
      "Join",
      this.token,
      this.resumeKey,
      this.view.media === "connected" ? (this.peer?.epoch ?? null) : null,
    );
    if (generation !== this.generation) return;
    setLessonAssetAccess(room.assetTicket ?? null, room.assetKey ?? null, () =>
      this.refreshLessonAssetAccess(),
    );
    if (
      this.view.room &&
      this.view.room.state.sessionId !== room.state.sessionId
    )
      this.resetPeer();
    const pending = this.pendingState;
    this.pendingState = undefined;
    this.update({ phase: "joined", room, notice: "", linkOffline: false });
    navigator.mediaDevices?.addEventListener(
      "devicechange",
      this.refreshOnDeviceChange,
    );
    void this.refreshInputs();
    this.updateRoom(
      pending?.sessionId === room.state.sessionId &&
        pending.revision > room.state.revision
        ? pending
        : room.state,
    );
    void this.chat.connect(room.workspaceId, room.role);
    const document =
      room.documents?.find(
        (book) => book.documentId === this.activeDocument?.documentId,
      ) ?? room.document;
    if (document) this.openDocument(document);
  }

  private async rejoin() {
    let reason: RoomNotice = "offline";
    for (
      let attempt = 0;
      attempt < 22 && this.view.phase === "reconnecting";
      attempt++
    ) {
      try {
        await this.joinRoom();
        return;
      } catch (error) {
        reason = this.joinError(error);
        if (reason !== "busy") break;
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
      }
    }
    if (this.view.phase === "reconnecting") {
      this.offline(reason);
      await this.hub.stop();
    }
  }

  private updateRoom(state: RoomState) {
    const current = this.view.room;
    if (this.view.phase !== "joined" || !current) {
      this.pendingState = state;
      return;
    }
    if (
      state.sessionId !== current.state.sessionId ||
      state.revision < current.state.revision
    )
      return;
    let policy = this.view.recordingPolicy;
    if (
      policy?.configured &&
      state.cloudRecordingEnabled !== undefined &&
      policy.cloud !== state.cloudRecordingEnabled
    ) {
      policy = {
        ...policy,
        cloud: state.cloudRecordingEnabled,
        autoStart:
          (state.cloudRecordingEnabled || policy.teacherCanEnable === true) &&
          policy.role === "teacher" &&
          (policy.autoStartEnabled ?? true),
      };
      this.recording.configure(policy, this.token, this.resumeKey);
    }
    this.update({ room: { ...current, state }, recordingPolicy: policy });
    this.recording.observe(
      current.workspaceId,
      current.role,
      [
        classroomName(current.workspaceId, current.label),
        current.teacherName,
        current.studentName,
      ],
      state.independentRecording === true,
      state.recordings ?? [],
      this.recordingPaired(),
    );
    if (!state.teacherOnline || !state.studentOnline) {
      // Keep a healthy call (and any screen share) while the other seat reconnects within
      // its grace. Rebuild only when media is not connected.
      if (
        this.peer?.epoch !== state.mediaEpoch ||
        this.view.media !== "connected"
      )
        this.resetPeer();
      return;
    }
    if (this.peer?.epoch === state.mediaEpoch) {
      if (!state.shareOwner) this.stopSendingScreen();
      if (this.view.media === "failed" || this.view.media === "disconnected")
        this.scheduleRestart(state.mediaEpoch);
      return;
    }
    if (this.configuring === state.mediaEpoch) return;
    const buffered = this.pendingSignals.filter(
      (signal) => signal.epoch === state.mediaEpoch,
    );
    this.resetPeer();
    this.pendingSignals = buffered;
    this.configuring = state.mediaEpoch;
    void this.configurePeer(state.mediaEpoch, current.role);
  }

  private async configurePeer(epoch: number, role: Role) {
    const generation = this.generation;
    try {
      const iceServers = await this.hub.invoke<RTCIceServer[]>("IceServers");
      if (this.configuring !== epoch || generation !== this.generation) return;
      const peer = new Peer(epoch, iceServers, {
        signal: (signal) =>
          this.hub.invoke(
            "SendSignal",
            signal.epoch,
            signal.kind,
            signal.payload,
          ),
        remote: (track) => this.attachRemote(track, epoch),
        status: (media) => this.setMediaState(media, epoch),
        paused: (videoPaused) => this.update({ videoPaused }),
        constrained: (constrained) => {
          const resumedUpload = this.view.constrained && !constrained;
          this.update({ constrained });
          if (resumedUpload) this.recording.resumeUploads();
        },
        error: () => {
          if (this.peer === peer) this.scheduleRestart(epoch);
        },
      });
      this.peer = peer;
      const start = peer.start(role === "teacher", this.mic, this.camera);
      for (const signal of this.pendingSignals.splice(0))
        this.feed(peer, signal);
      await start;
    } catch {
      if (this.configuring === epoch && generation === this.generation)
        this.scheduleRestart(epoch);
    }
  }

  private feed(peer: Peer, signal: Signal) {
    void peer.receive(signal).catch(() => {
      if (this.peer === peer) this.scheduleRestart(peer.epoch);
    });
  }

  private setMediaState(media: RTCPeerConnectionState, epoch: number) {
    if (this.peer?.epoch !== epoch) return;
    const notice =
      media === "connected" && this.view.notice === "mediaRestarting"
        ? ""
        : this.view.notice;
    this.update({ media, notice });
    if (media === "connected") {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = undefined;
      window.clearTimeout(this.iceRestartTimer);
      this.iceRestartTimer = undefined;
    } else if (media === "failed" || media === "disconnected") {
      // First try an ICE restart on the same call (network switch, NAT rebinding). It
      // keeps tracks and needs one offer/answer. Rebuild the call only if that fails.
      this.scheduleIceRestart(epoch, media === "failed" ? 0 : 2_000);
      this.scheduleRestart(epoch);
    }
  }

  private iceRestartTimer?: number;
  private scheduleIceRestart(epoch: number, delay: number) {
    if (this.iceRestartTimer !== undefined) return;
    this.iceRestartTimer = window.setTimeout(() => {
      this.iceRestartTimer = undefined;
      const peer = this.peer;
      if (
        !peer ||
        peer.epoch !== epoch ||
        this.view.phase !== "joined" ||
        this.view.media === "connected"
      )
        return;
      void peer.restartIce().catch(() => undefined);
    }, delay);
  }

  private scheduleRestart(epoch: number) {
    if (this.restartTimer !== undefined) return;
    this.restartTimer = window.setTimeout(() => {
      this.restartTimer = undefined;
      if (
        this.view.phase !== "joined" ||
        this.view.room?.state.mediaEpoch !== epoch ||
        this.view.media === "connected"
      )
        return;
      this.update({ notice: "mediaRestarting" });
      void this.hub.invoke("RestartMedia", epoch).catch(() => undefined);
    }, 9_000);
  }

  private attachRemote(track: MediaStreamTrack, epoch: number) {
    const stream = new MediaStream([track]);
    if (track.kind === "audio") {
      this.audioActivity.setInput("remote", track);
      this.update({ remoteAudio: stream });
    } else {
      const updateFrameSource = () => {
        if (this.peer?.epoch === epoch)
          this.update({
            remoteVideo:
              track.muted || track.readyState === "ended" ? undefined : stream,
          });
      };
      track.onmute = track.onunmute = track.onended = updateFrameSource;
      updateFrameSource();
    }
  }

  private dropScreen() {
    this.shareId = undefined;
    this.screen?.stop();
    this.screen = null;
    this.update({ screen: undefined });
  }

  private stopSendingScreen() {
    if (!this.screen) return;
    this.dropScreen();
    void this.peer?.setScreen(null).catch(() => undefined);
  }

  private resetPeer() {
    this.audioActivity.setInput("remote");
    window.clearTimeout(this.restartTimer);
    this.restartTimer = undefined;
    window.clearTimeout(this.iceRestartTimer);
    this.iceRestartTimer = undefined;
    this.configuring = undefined;
    this.peer?.close();
    this.peer = undefined;
    this.pendingSignals = [];
    this.dropScreen();
    this.update({
      media: "new",
      remoteVideo: undefined,
      remoteAudio: undefined,
      videoPaused: false,
      constrained: false,
    });
  }

  private async refreshLessonAssetAccess(): Promise<LessonAccessGrant | null> {
    if (this.hub.state !== HubConnectionState.Connected) return null;
    return this.hub.invoke<LessonAccessGrant>("RefreshLessonAccess");
  }

  private reset(notice: RoomNotice, phase: "idle" | "leaving" = "idle") {
    this.generation++;
    clearLessonAssetAccess();
    this.chat.reset();
    this.learning.reset();
    this.live.reset();
    this.activeDocument = undefined;
    this.recording.leave();
    this.inventoryRevision++;
    navigator.mediaDevices?.removeEventListener(
      "devicechange",
      this.refreshOnDeviceChange,
    );
    this.resetPeer();
    this.audioActivity.close();
    this.mic?.stop();
    this.camera?.stop();
    this.mic = this.camera = null;
    this.pendingState = undefined;
    this.view = {
      ...idle,
      phase,
      notice,
      recordingPolicy: this.view.recordingPolicy,
    };
    this.listeners.forEach((listener) => listener());
  }

  private joinError(error: unknown) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("seat is already in use")) return "busy";
    if (message.includes("Invalid room link")) return "invalid";
    if (message.includes("classroom link is disabled")) return "linkDisabled";
    if (message.includes("classroom database is unavailable"))
      return "dataUnavailable";
    return "offline";
  }

  /**
   * The teacher's recorder pauses only when the student has really left: not online, not
   * reconnecting within the seat grace, and not connected on the call.
   */
  private recordingPaired() {
    const room = this.view.room;
    if (
      !room ||
      (this.view.phase !== "joined" && this.view.phase !== "reconnecting")
    )
      return false;
    return (
      room.state.studentOnline ||
      room.state.studentReserved === true ||
      this.view.media === "connected"
    );
  }

  private update(patch: Partial<View>) {
    this.view = { ...this.view, ...patch };
    this.recording.setPairing(this.recordingPaired());
    this.recording.synchronizeAudio();
    const room = this.view.room;
    this.live.setConditions(
      !!room &&
        (room.role === "teacher"
          ? room.state.studentOnline
          : room.state.teacherOnline),
      this.view.constrained,
    );
    this.listeners.forEach((listener) => listener());
  }
}
