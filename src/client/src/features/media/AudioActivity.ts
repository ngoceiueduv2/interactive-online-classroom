export type AudioSlot = "local" | "remote";
type Listener = (level: number) => void;

type Input = {
  track: MediaStreamTrack;
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  samples: Float32Array<ArrayBuffer>;
  envelope: number;
};

export class AudioActivity {
  private context?: AudioContext;
  private timer?: number;
  private readonly inputs = new Map<AudioSlot, Input>();
  private readonly listeners = {
    local: new Set<Listener>(),
    remote: new Set<Listener>(),
  };
  private readonly levels = { local: 0, remote: 0 };

  enable() {
    try {
      this.context ??= new AudioContext();
      if (this.context.state !== "running")
        void this.context.resume().catch(() => undefined);
    } catch {
      // An unavailable meter must never prevent the call.
    }
  }

  subscribe(slot: AudioSlot, listener: Listener) {
    this.listeners[slot].add(listener);
    listener(this.levels[slot]);
    return () => {
      this.listeners[slot].delete(listener);
    };
  }

  setInput(slot: AudioSlot, track?: MediaStreamTrack) {
    const previous = this.inputs.get(slot);
    if (previous?.track === track) return;
    previous?.source.disconnect();
    this.inputs.delete(slot);
    this.publish(slot, 0);

    if (track && this.context) {
      try {
        const analyser = this.context.createAnalyser();
        analyser.fftSize = 512;
        const source = this.context.createMediaStreamSource(
          new MediaStream([track]),
        );
        source.connect(analyser);
        this.inputs.set(slot, {
          track,
          source,
          analyser,
          samples: new Float32Array(analyser.fftSize),
          envelope: 0,
        });
      } catch {
        // Level feedback is optional when a device is removed during attachment.
      }
    }

    if (this.inputs.size)
      this.timer ??= window.setInterval(() => this.sample(), 80);
    else {
      window.clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  close() {
    this.setInput("local");
    this.setInput("remote");
    if (this.context) void this.context.close().catch(() => undefined);
    this.context = undefined;
  }

  private sample() {
    for (const [slot, input] of this.inputs) {
      const { track, samples, analyser } = input;
      if (
        !track.enabled ||
        track.muted ||
        track.readyState !== "live" ||
        this.context?.state !== "running"
      ) {
        input.envelope = 0;
        this.publish(slot, 0);
        continue;
      }
      analyser.getFloatTimeDomainData(samples);
      let energy = 0;
      for (const sample of samples) energy += sample * sample;
      const rms = Math.sqrt(energy / samples.length);
      input.envelope = Math.max(rms, input.envelope * 0.74);
      const db = 20 * Math.log10(input.envelope);
      this.publish(
        slot,
        db >= -18 ? 4 : db >= -28 ? 3 : db >= -38 ? 2 : db >= -48 ? 1 : 0,
      );
    }
  }

  private publish(slot: AudioSlot, level: number) {
    if (this.levels[slot] === level) return;
    this.levels[slot] = level;
    this.listeners[slot].forEach((listener) => listener(level));
  }
}
