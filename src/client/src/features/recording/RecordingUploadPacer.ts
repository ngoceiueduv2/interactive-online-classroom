import type { RecordingNetworkSample } from "../media/Peer";

type RecordingNetwork = {
  inCall: boolean;
  protectedMedia: boolean;
  sample?: RecordingNetworkSample;
};

// Rate-based pacing for Drive uploads during a live lesson.
//
// The recorder produces roughly a constant byte rate. Uploading slower than that rate for the
// whole lesson leaves a backlog that must be sent after class. Fixed pauses between PUTs did
// exactly that on ordinary Wi-Fi. This pacer instead targets a multiple of the measured
// production rate and adapts the multiple with smoothed WebRTC signals (AIMD):
//  - congestion (smoothed loss >= 5%, or a large RTT rise over the recent baseline) shrinks
//    the multiple and pauses new PUTs briefly, so the call keeps priority;
//  - a healthy path grows the multiple so the upload catches up;
//  - protected media (the call is degrading video) pauses uploads, but never for more than
//    maxPauseMs in a row, so a long lesson cannot accumulate an unbounded backlog.
// After class (no call) the limit is released.
export class RecordingUploadPacer {
  static readonly defaultProduction = 100_000; // bytes per second, ~800 kbps
  static readonly minFactor = 0.3;
  static readonly maxFactor = 4;
  static readonly startFactor = 1.5;
  static readonly congestionPauseMs = 6_000;
  static readonly maxPauseMs = 20_000;
  static readonly minGapMs = 300;

  private inFlight = false;
  private lastEnd = -Infinity;
  private lastBytes = 0;
  private lastDuration = 0;
  private started = 0;
  private factor = RecordingUploadPacer.startFactor;
  private pausedUntil = -Infinity;
  private protectedSince?: number;
  private lastSample?: RecordingNetworkSample;
  private loss?: number;
  private rtts: { time: number; rtt: number }[] = [];
  private produced?: { time: number; bytes: number };
  private production = RecordingUploadPacer.defaultProduction;

  constructor(
    private readonly network: () => RecordingNetwork,
    private readonly clock = () => performance.now(),
  ) {}

  /** True while new PUTs are held back to protect the call. */
  get yielding() {
    const now = this.clock();
    this.observe(now);
    return this.network().inCall && this.holdUntil(now) > now;
  }

  get afterClass() {
    return !this.network().inCall;
  }

  /** Current upload target in bytes per second, for status and tests. */
  get targetRate() {
    return this.factor * this.production;
  }

  get productionRate() {
    return this.production;
  }

  /** Report the journal size so the target follows the actual encoder output. */
  noteProduced(totalBytes: number) {
    const now = this.clock();
    const previous = this.produced;
    if (!previous || totalBytes < previous.bytes) {
      this.produced = { time: now, bytes: totalBytes };
      return;
    }
    const elapsed = now - previous.time;
    if (elapsed < 4_000) return;
    const rate = ((totalBytes - previous.bytes) * 1000) / elapsed;
    // Smooth over roughly half a minute and ignore paused periods with no output.
    if (rate > 1_000)
      this.production = Math.min(
        2_000_000,
        Math.max(10_000, this.production * 0.7 + rate * 0.3),
      );
    this.produced = { time: now, bytes: totalBytes };
  }

  begin(bytes = 0) {
    const now = this.clock();
    if (this.inFlight) return false;
    const { inCall } = this.network();
    if (inCall) {
      this.observe(now);
      if (now < this.lastEnd + this.gap()) return false;
      if (this.holdUntil(now) > now) return false;
    }
    this.inFlight = true;
    this.started = now;
    this.lastBytes = bytes;
    return true;
  }

  end(bytes = this.lastBytes, succeeded = true) {
    const now = this.clock();
    this.inFlight = false;
    this.lastEnd = now;
    this.lastBytes = succeeded ? bytes : 0;
    this.lastDuration = now - this.started;
  }

  private gap() {
    // Spread PUTs so the average upload rate matches the target rate.
    const target = Math.max(1, this.factor * this.production);
    const spacing = (this.lastBytes * 1000) / target - this.lastDuration;
    return Math.max(RecordingUploadPacer.minGapMs, spacing);
  }

  private holdUntil(now: number) {
    const { protectedMedia } = this.network();
    if (protectedMedia) {
      this.protectedSince ??= now;
      // Bound each pause; afterwards allow one paced PUT and start a new pause window.
      if (now - this.protectedSince < RecordingUploadPacer.maxPauseMs)
        return this.protectedSince + RecordingUploadPacer.maxPauseMs;
      if (!this.inFlight && now - this.lastEnd > 1_000) {
        this.protectedSince = now;
        return now;
      }
    } else this.protectedSince = undefined;
    return this.pausedUntil;
  }

  private observe(now: number) {
    const { inCall, sample } = this.network();
    if (!inCall) {
      this.lastSample = undefined;
      this.loss = undefined;
      this.rtts = [];
      this.pausedUntil = -Infinity;
      this.protectedSince = undefined;
      return;
    }
    if (!sample || sample === this.lastSample || now - sample.time > 6_000)
      return;
    if (sample.pairId !== this.lastSample?.pairId) {
      this.rtts = [];
      this.loss = undefined;
    }
    this.lastSample = sample;
    if (sample.loss !== undefined)
      this.loss =
        this.loss === undefined
          ? sample.loss
          : this.loss * 0.6 + sample.loss * 0.4;
    let rise = 0;
    if (sample.rttMs !== undefined) {
      this.rtts = this.rtts.filter((entry) => now - entry.time <= 60_000);
      const baseline = this.rtts.reduce(
        (lowest, entry) => Math.min(lowest, entry.rtt),
        sample.rttMs,
      );
      this.rtts.push({ time: now, rtt: sample.rttMs });
      rise = sample.rttMs - baseline;
    }
    const loss = this.loss ?? 0;
    const congested =
      loss >= 0.05 ||
      rise >= 200 ||
      (!sample.relay && (sample.rttMs ?? 0) > 450);
    const healthy =
      loss < 0.02 &&
      rise < 80 &&
      (!sample.sharingScreen || (sample.outgoingBitrate ?? 0) >= 600_000);
    if (congested) {
      this.factor = Math.max(RecordingUploadPacer.minFactor, this.factor * 0.7);
      this.pausedUntil = now + RecordingUploadPacer.congestionPauseMs;
    } else if (healthy)
      this.factor = Math.min(
        RecordingUploadPacer.maxFactor,
        this.factor + 0.25,
      );
  }
}
