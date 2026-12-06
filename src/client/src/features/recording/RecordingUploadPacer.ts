import type { RecordingNetworkSample } from "../media/Peer";

type RecordingNetwork = {
  inCall: boolean;
  protectedMedia: boolean;
  sample?: RecordingNetworkSample;
};

export class RecordingUploadPacer {
  private lastCompletion = -Infinity;
  private inFlight = false;
  private lastSample?: RecordingNetworkSample;
  private healthySamples = 0;
  private highRelaySamples = 0;
  private redUntil = -Infinity;
  private wasProtected = false;
  private rttBaseline?: number;

  constructor(
    private readonly network: () => RecordingNetwork,
    private readonly clock = () => performance.now(),
  ) {}

  get yielding() {
    return this.interval(this.clock()) === Infinity;
  }

  get afterClass() {
    return !this.network().inCall;
  }

  begin() {
    const now = this.clock();
    const interval = this.interval(now);
    if (
      this.inFlight ||
      interval === Infinity ||
      now - this.lastCompletion < interval
    )
      return false;
    this.inFlight = true;
    return true;
  }

  end() {
    this.lastCompletion = this.clock();
    this.inFlight = false;
  }

  private interval(now: number) {
    const { inCall, protectedMedia, sample } = this.network();
    if (!inCall) {
      this.lastSample = undefined;
      this.rttBaseline = undefined;
      this.healthySamples = 0;
      this.highRelaySamples = 0;
      this.redUntil = -Infinity;
      this.wasProtected = false;
      return 0;
    }
    if (protectedMedia) {
      this.wasProtected = true;
      this.healthySamples = 0;
      return Infinity;
    }
    if (this.wasProtected) {
      this.wasProtected = false;
      this.redUntil = now + 12_000;
    }
    if (!sample || now - sample.time > 5_000) {
      this.healthySamples = 0;
      this.highRelaySamples = 0;
      return now < this.redUntil ? Infinity : 4_000;
    }
    if (sample !== this.lastSample) {
      if (sample.pairId !== this.lastSample?.pairId) {
        this.rttBaseline = undefined;
        this.healthySamples = 0;
        this.highRelaySamples = 0;
      }
      this.lastSample = sample;
      const { rttMs, loss, outgoingBitrate, relay, sharingScreen } = sample;
      const baseline = this.rttBaseline;
      if (rttMs !== undefined)
        this.rttBaseline = Math.min(rttMs, baseline ?? rttMs);
      const rttJump =
        rttMs !== undefined &&
        baseline !== undefined &&
        rttMs - baseline >= 120;
      const stableRelay =
        relay &&
        rttMs !== undefined &&
        rttMs > 300 &&
        !rttJump &&
        loss !== undefined &&
        loss < 0.02;
      this.highRelaySamples = stableRelay ? this.highRelaySamples + 1 : 0;
      const red =
        (loss ?? 0) >= 0.03 ||
        (rttMs !== undefined && rttMs > 300 && this.highRelaySamples < 3);
      if (red) this.redUntil = now + 12_000;
      const healthy =
        !red &&
        !rttJump &&
        rttMs !== undefined &&
        rttMs < 180 &&
        loss !== undefined &&
        loss < 0.02 &&
        (!sharingScreen || (outgoingBitrate ?? 0) >= 900_000);
      this.healthySamples = healthy ? this.healthySamples + 1 : 0;
    }
    if (now < this.redUntil) return Infinity;
    return this.healthySamples >= 3 ? 400 : 4_000;
  }
}
