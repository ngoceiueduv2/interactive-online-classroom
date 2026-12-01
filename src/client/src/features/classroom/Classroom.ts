import {
  HubConnectionBuilder,
  HubConnectionState,
  HttpTransportType,
  LogLevel,
} from "@microsoft/signalr";
import { Peer, type Signal } from "../media/Peer";

type Role = "teacher" | "student";
type RoomState = {
  sessionId: string;
  revision: number;
  mediaEpoch: number;
  teacherOnline: boolean;
  studentOnline: boolean;
  shareOwner: Role | null;
};
type JoinResult = {
  role: Role;
  teacherName: string;
  studentName: string;
  state: RoomState;
};
export type View = {
  phase: "idle" | "joining" | "joined" | "reconnecting";
  room?: JoinResult;
  media: RTCPeerConnectionState;
  camera?: MediaStream;
  screen?: MediaStream;
  remoteVideo?: MediaStream;
  remoteAudio?: MediaStream;
  muted: boolean;
  videoPaused: boolean;
  picking: boolean;
  notice: string;
};

const idle: View = {
  phase: "idle",
  media: "new",
  muted: true,
  videoPaused: false,
  picking: false,
  notice: "",
};
const messaging = {
  busy: "Vị trí này đang có người sử dụng. Hãy kiểm tra lại link hoặc chờ rồi thử lại.",
  invalid: "Link phòng không hợp lệ. Hãy dùng link được cấp cho bạn.",
  offline: "Không thể kết nối tới phòng. Hãy thử lại.",
};

export class Classroom {
  private view = idle;
  private readonly listeners = new Set<() => void>();
  private readonly hub = new HubConnectionBuilder()
    .withUrl("/hubs/classroom", {
      transport: HttpTransportType.WebSockets,
      skipNegotiation: true,
    })
    .withAutomaticReconnect([0, 1000, 2000, 4000, 8000, 12000])
    .configureLogging(LogLevel.None)
    .build();
  private peer?: Peer;
  private configuring?: number;
  private pendingSignals: Signal[] = [];
  private pendingState?: RoomState;
  private mic: MediaStreamTrack | null = null;
  private camera: MediaStreamTrack | null = null;
  private screen: MediaStreamTrack | null = null;
  private shareId?: string;
  private restartTimer?: number;
  private micPending = false;
  private cameraPending = false;
  private leaving = false;
  private generation = 0;

  constructor(
    private readonly token: string,
    private readonly resumeKey: string,
  ) {
    this.hub.on("RoomChanged", (state: RoomState) => this.updateRoom(state));
    this.hub.on("Signal", (signal: Signal) => {
      if (this.peer?.epoch === signal.epoch) this.feed(this.peer, signal);
      else if (this.pendingSignals.length < 64)
        this.pendingSignals.push(signal);
    });
    this.hub.onreconnecting(() => {
      if (this.view.phase === "idle") return;
      if (this.peer && this.view.media === "connected")
        this.stopSendingScreen();
      else this.resetPeer();
      this.update({
        phase: "reconnecting",
        notice: "Đang kết nối lại. Hãy chia sẻ lại khi cả hai đã vào phòng.",
      });
    });
    this.hub.onreconnected(() => void this.rejoin());
    this.hub.onclose(() => {
      if (this.view.phase !== "idle") this.reset(messaging.offline);
    });
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  snapshot = () => this.view;

  async join() {
    if (this.view.phase !== "idle" || this.leaving) return;
    this.update({ phase: "joining", notice: "" });
    try {
      await this.hub.start();
      await this.joinRoom();
    } catch (error) {
      this.reset(this.joinError(error));
      await this.hub.stop();
    }
  }

  async leave() {
    this.leaving = true;
    this.reset("");
    try {
      if (this.hub.state === HubConnectionState.Connected)
        await this.hub.invoke("Leave");
    } catch {
      // A disconnected seat is released by the server.
    } finally {
      await this.hub.stop();
      this.leaving = false;
    }
  }

  async toggleMic() {
    if (this.view.phase !== "joined" || this.micPending) return;
    if (this.mic?.readyState === "live") {
      this.mic.enabled = !this.mic.enabled;
      this.update({ muted: !this.mic.enabled });
      return;
    }
    const generation = this.generation;
    this.micPending = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      const track = stream.getAudioTracks()[0];
      if (generation !== this.generation) {
        track.stop();
        return;
      }
      this.mic = track;
      track.onended = () => {
        if (this.mic === track) this.update({ muted: true });
      };
      this.update({ muted: false, notice: "" });
      await this.peer?.setMicrophone(track);
    } catch {
      this.update({
        notice: "Không bật được mic. Kiểm tra quyền và thiết bị.",
      });
    } finally {
      this.micPending = false;
    }
  }

  async toggleCamera() {
    if (this.view.phase !== "joined" || this.cameraPending || this.shareId)
      return;
    if (this.camera) {
      this.camera.stop();
      this.camera = null;
      this.update({ camera: undefined });
      await this.peer?.setCamera(null).catch(() => undefined);
      return;
    }
    const generation = this.generation;
    this.cameraPending = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 360 },
          frameRate: { ideal: 15, max: 15 },
        },
      });
      const track = stream.getVideoTracks()[0];
      if (generation !== this.generation) {
        track.stop();
        return;
      }
      this.camera = track;
      track.onended = () => {
        if (this.camera === track) {
          this.camera = null;
          this.update({ camera: undefined });
        }
      };
      this.update({ camera: stream, notice: "" });
      await this.peer?.setCamera(track);
    } catch {
      this.update({
        notice: "Không bật được camera. Kiểm tra quyền và thiết bị.",
      });
    } finally {
      this.cameraPending = false;
    }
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
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 12, max: 15 } },
        audio: false,
        selfBrowserSurface: "exclude",
      } as DisplayMediaStreamOptions);
      track = stream.getVideoTracks()[0];
      if (this.peer !== peer || !track || track.readyState !== "live") return;
      id = await this.hub.invoke<string | null>("AcquireShare", peer.epoch);
      if (!id) {
        this.update({ notice: "Người còn lại đã bắt đầu chia sẻ." });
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
      if (this.camera) this.camera.enabled = false;
      await peer.setScreen(track);
      if (this.screen === track && this.peer === peer)
        this.update({ screen: stream });
    } catch (error) {
      this.update({
        notice:
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "Bạn đã hủy hoặc từ chối chia sẻ."
            : "Không thể bắt đầu chia sẻ. Hãy thử lại khi phòng đã kết nối.",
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
        notice: "Đã dừng chia sẻ. Camera sẽ khôi phục khi kết nối lại.",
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
    if (
      this.view.room &&
      this.view.room.state.sessionId !== room.state.sessionId
    )
      this.resetPeer();
    const pending = this.pendingState;
    this.pendingState = undefined;
    this.update({ phase: "joined", room, notice: "" });
    this.updateRoom(
      pending?.sessionId === room.state.sessionId &&
        pending.revision > room.state.revision
        ? pending
        : room.state,
    );
  }

  private async rejoin() {
    for (
      let attempt = 0;
      attempt < 12 && this.view.phase === "reconnecting";
      attempt++
    ) {
      try {
        await this.joinRoom();
        return;
      } catch (error) {
        if (this.joinError(error) !== messaging.busy) break;
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
      }
    }
    if (this.view.phase === "reconnecting") {
      this.reset(messaging.offline);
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
    this.update({ room: { ...current, state } });
    if (!state.teacherOnline || !state.studentOnline) {
      if (
        this.peer?.epoch === state.mediaEpoch &&
        this.view.media === "connected"
      )
        this.stopSendingScreen();
      else this.resetPeer();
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
    this.update({ media });
    if (media === "connected") {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = undefined;
    } else if (media === "failed" || media === "disconnected") {
      this.scheduleRestart(epoch);
    }
  }

  private scheduleRestart(epoch: number) {
    if (this.restartTimer !== undefined) return;
    this.restartTimer = window.setTimeout(() => {
      this.restartTimer = undefined;
      if (
        this.view.phase !== "joined" ||
        this.view.room?.state.mediaEpoch !== epoch
      )
        return;
      this.update({ notice: "Đang thử nối lại âm thanh và hình ảnh." });
      void this.hub.invoke("RestartMedia", epoch).catch(() => undefined);
    }, 5500);
  }

  private attachRemote(track: MediaStreamTrack, epoch: number) {
    const stream = new MediaStream([track]);
    if (track.kind === "audio") this.update({ remoteAudio: stream });
    else {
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
    if (this.camera) this.camera.enabled = true;
    this.update({ screen: undefined });
  }

  private stopSendingScreen() {
    if (!this.screen) return;
    this.dropScreen();
    void this.peer?.setScreen(null).catch(() => undefined);
  }

  private resetPeer() {
    window.clearTimeout(this.restartTimer);
    this.restartTimer = undefined;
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
    });
  }

  private reset(notice: string) {
    this.generation++;
    this.resetPeer();
    this.mic?.stop();
    this.camera?.stop();
    this.mic = this.camera = null;
    this.pendingState = undefined;
    this.view = { ...idle, notice };
    this.listeners.forEach((listener) => listener());
  }

  private joinError(error: unknown) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("seat is already in use")) return messaging.busy;
    if (message.includes("Invalid room link")) return messaging.invalid;
    return messaging.offline;
  }

  private update(patch: Partial<View>) {
    this.view = { ...this.view, ...patch };
    this.listeners.forEach((listener) => listener());
  }
}
