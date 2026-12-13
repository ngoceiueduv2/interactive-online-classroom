export type Signal =
  | {
      epoch: number;
      kind: "offer" | "answer";
      payload: RTCSessionDescriptionInit;
    }
  | { epoch: number; kind: "ice"; payload: RTCIceCandidateInit }
  | { epoch: number; kind: "restart"; payload: Record<string, never> };

export const screenFrameRate = 24;

type PeerEvents = {
  signal: (message: Signal) => Promise<void>;
  remote: (track: MediaStreamTrack) => void;
  status: (state: RTCPeerConnectionState) => void;
  paused: (paused: boolean) => void;
  constrained: (constrained: boolean) => void;
  error: () => void;
};

type AudioReport = { revision: string; time: number; lost: boolean };
type LossReport = { revision: string; time: number; fraction: number };

export type RecordingNetworkSample = {
  time: number;
  pairId?: string;
  relay: boolean;
  rttMs?: number;
  outgoingBitrate?: number;
  loss?: number;
  sharingScreen: boolean;
};

export class Peer {
  private readonly connection: RTCPeerConnection;
  private audio?: RTCRtpSender;
  private video?: RTCRtpSender;
  private microphone: MediaStreamTrack | null = null;
  private camera: MediaStreamTrack | null = null;
  private screen: MediaStreamTrack | null = null;
  private readonly candidates: RTCIceCandidateInit[] = [];
  private work: Promise<unknown> = Promise.resolve();
  private readonly statsTimer: number;
  private badSamples = 0;
  private goodSamples = 0;
  private quality = 0;
  private audioReports = new Map<string, AudioReport>();
  private lossReports = new Map<string, LossReport>();
  private recordingSample?: RecordingNetworkSample;
  private closed = false;
  private offerer = false;

  constructor(
    readonly epoch: number,
    iceServers: RTCIceServer[],
    private readonly events: PeerEvents,
  ) {
    const pc = new RTCPeerConnection({ iceServers });
    this.connection = pc;
    pc.onicecandidate = ({ candidate }) => {
      if (!this.closed && candidate) {
        void this.events
          .signal({ epoch, kind: "ice", payload: candidate.toJSON() })
          .catch(this.events.error);
      }
    };
    pc.ontrack = ({ track }) => this.events.remote(track);
    pc.onconnectionstatechange = () => this.events.status(pc.connectionState);
    this.statsTimer = window.setInterval(() => {
      if (pc.connectionState === "connected")
        void this.sampleQuality().catch(() => undefined);
    }, 2000);
  }

  start(
    teacher: boolean,
    microphone: MediaStreamTrack | null,
    camera: MediaStreamTrack | null,
  ) {
    return this.enqueue(async () => {
      this.microphone = microphone;
      this.camera = camera;
      if (!teacher) return;
      this.offerer = true;
      this.audio = this.connection.addTransceiver("audio", {
        direction: "sendrecv",
      }).sender;
      this.video = this.connection.addTransceiver("video", {
        direction: "sendrecv",
      }).sender;
      await this.applyTracks();
      await this.description("offer");
    });
  }

  receive(signal: Signal) {
    return this.enqueue(async () => {
      const pc = this.connection;
      if (signal.kind === "restart") {
        if (this.offerer) await this.iceRestart();
        return;
      }
      if (signal.kind === "ice") {
        if (pc.remoteDescription) await pc.addIceCandidate(signal.payload);
        else if (this.candidates.length < 64)
          this.candidates.push(signal.payload);
        return;
      }

      await pc.setRemoteDescription(signal.payload);
      for (const candidate of this.candidates.splice(0))
        await pc.addIceCandidate(candidate);
      if (signal.kind === "offer") {
        for (const transceiver of pc.getTransceivers()) {
          transceiver.direction = "sendrecv";
          if (transceiver.receiver.track.kind === "audio")
            this.audio = transceiver.sender;
          if (transceiver.receiver.track.kind === "video")
            this.video = transceiver.sender;
        }
        await this.applyTracks();
        await this.description("answer");
      } else {
        await this.applyVideo();
      }
    });
  }

  setMicrophone(track: MediaStreamTrack | null) {
    return this.enqueue(async () => {
      await this.audio?.replaceTrack(track);
      this.microphone = track;
    });
  }

  setCamera(track: MediaStreamTrack | null) {
    return this.enqueue(async () => {
      const previous = this.camera;
      this.camera = track;
      try {
        await this.applyVideo();
      } catch (error) {
        this.camera = previous;
        throw error;
      }
    });
  }

  setScreen(track: MediaStreamTrack | null) {
    return this.enqueue(async () => {
      this.screen = track;
      await this.applyVideo();
    });
  }

  /**
   * Recover the transport without rebuilding the call. The teacher re-offers with new ICE
   * credentials; the student asks the teacher to do so.
   */
  restartIce() {
    return this.enqueue(async () => {
      if (this.offerer) await this.iceRestart();
      else
        await this.events.signal({
          epoch: this.epoch,
          kind: "restart",
          payload: {},
        });
    });
  }

  private async iceRestart() {
    const pc = this.connection;
    if (pc.signalingState !== "stable") return;
    pc.restartIce();
    await this.description("offer");
  }

  close() {
    this.closed = true;
    window.clearInterval(this.statsTimer);
    this.connection.ontrack = null;
    this.connection.onicecandidate = null;
    this.connection.onconnectionstatechange = null;
    this.connection.close();
    if (this.camera) this.camera.enabled = true;
  }

  private enqueue<T>(action: () => Promise<T>) {
    const next = this.work.then(() => {
      if (this.closed) return;
      return action();
    });
    this.work = next.catch(() => undefined);
    return next;
  }

  private async description(kind: "offer" | "answer") {
    const pc = this.connection;
    await pc.setLocalDescription();
    if (pc.localDescription && !this.closed) {
      await this.events.signal({
        epoch: this.epoch,
        kind,
        payload: pc.localDescription.toJSON(),
      });
    }
  }

  private async applyTracks() {
    await this.audio?.replaceTrack(this.microphone);
    await this.prioritizeAudio();
    await this.applyVideo();
  }

  // Ask Chrome to schedule speech ahead of video and other traffic on a congested link.
  private async prioritizeAudio() {
    if (!this.audio) return;
    const params = this.audio.getParameters();
    if (!params.encodings.length) return;
    for (const encoding of params.encodings as (RTCRtpEncodingParameters & {
      priority?: string;
      networkPriority?: string;
    })[]) {
      encoding.priority = "high";
      encoding.networkPriority = "high";
    }
    await this.audio.setParameters(params).catch(() => undefined);
  }

  private async applyVideo() {
    if (this.camera) this.camera.enabled = this.screen === null;
    if (!this.video) return;
    const paused = this.quality === 2;
    const track = paused ? null : (this.screen ?? this.camera);
    if (this.video.track !== track) await this.video.replaceTrack(track);
    this.events.paused(paused && !!(this.screen ?? this.camera));
    const params = this.video.getParameters();
    if (!params.encodings.length) return;
    const bitrate = this.screen ? 1_200_000 : 240_000;
    params.encodings[0].maxBitrate =
      this.quality === 1 ? Math.round(bitrate * 0.45) : bitrate;
    params.encodings[0].maxFramerate =
      this.quality === 1 ? 8 : this.screen ? screenFrameRate : 15;
    await this.video.setParameters(params).catch(() => undefined);
  }

  private async sampleQuality() {
    const stats = await this.connection.getStats();
    this.sampleRecordingNetwork(stats);
    let congested = false;
    const activeAudioReports = new Map<string, AudioReport>();
    stats.forEach((report) => {
      if (report.type === "remote-inbound-rtp" && report.kind === "audio") {
        const revision = `${report.packetsReceived}/${report.packetsLost}/${report.roundTripTimeMeasurements}`;
        const previous = this.audioReports.get(report.id);
        const sample =
          previous?.revision === revision
            ? previous
            : {
                revision,
                time: performance.now(),
                lost: report.fractionLost > 0.08,
              };
        activeAudioReports.set(report.id, sample);
        if (sample.lost && performance.now() - sample.time < 6_000)
          congested = true;
      }
      if (
        report.type === "candidate-pair" &&
        report.nominated &&
        report.state === "succeeded" &&
        (report.currentRoundTripTime > 0.65 ||
          // A paused sender cannot refresh the video bandwidth estimate.
          (this.quality < 2 &&
            typeof report.availableOutgoingBitrate === "number" &&
            report.availableOutgoingBitrate < 120_000))
      )
        congested = true;
    });
    this.audioReports = activeAudioReports;
    this.badSamples = congested ? this.badSamples + 1 : 0;
    this.goodSamples = congested ? 0 : this.goodSamples + 1;
    if (this.badSamples >= 3 && this.quality < 2) {
      this.quality++;
      this.badSamples = 0;
    } else if (this.goodSamples >= 5 && this.quality > 0) {
      this.quality--;
      this.goodSamples = 0;
    } else {
      return;
    }
    this.events.constrained(this.quality > 0);
    await this.enqueue(() => this.applyVideo());
  }

  get recordingNetwork() {
    if (this.connection.connectionState !== "connected") return undefined;
    return this.recordingSample;
  }

  private sampleRecordingNetwork(stats: RTCStatsReport) {
    const now = performance.now();
    const reports = Array.from(stats.values());
    const transport = reports.find(
      (report) => report.type === "transport" && report.selectedCandidatePairId,
    );
    const pair =
      (transport && stats.get(transport.selectedCandidatePairId)) ??
      reports.find(
        (report) =>
          report.type === "candidate-pair" &&
          report.nominated &&
          report.state === "succeeded",
      );
    const lossReports = new Map<string, LossReport>();
    let loss: number | undefined;
    for (const report of reports) {
      if (
        report.type !== "remote-inbound-rtp" ||
        !Number.isFinite(report.fractionLost)
      )
        continue;
      const outbound = stats.get(report.localId);
      const kind = report.kind ?? outbound?.kind;
      if (kind !== "audio" && kind !== "video") continue;
      if (!outbound || (kind === "video" && !this.video?.track)) continue;
      const revision = [
        report.packetsReceived,
        report.packetsLost,
        report.roundTripTimeMeasurements,
        report.fractionLost,
      ].join("/");
      const previous = this.lossReports.get(report.id);
      const sample =
        previous?.revision === revision
          ? previous
          : { revision, time: now, fraction: report.fractionLost as number };
      lossReports.set(report.id, sample);
      if (now - sample.time <= 5_000)
        loss = Math.max(loss ?? 0, sample.fraction);
    }
    this.lossReports = lossReports;
    this.recordingSample = {
      time: now,
      pairId: pair?.id,
      relay:
        stats.get(pair?.localCandidateId)?.candidateType === "relay" ||
        stats.get(pair?.remoteCandidateId)?.candidateType === "relay",
      rttMs: Number.isFinite(pair?.currentRoundTripTime)
        ? pair.currentRoundTripTime * 1000
        : undefined,
      outgoingBitrate: Number.isFinite(pair?.availableOutgoingBitrate)
        ? pair.availableOutgoingBitrate
        : undefined,
      loss,
      sharingScreen: !!this.screen,
    };
  }
}
