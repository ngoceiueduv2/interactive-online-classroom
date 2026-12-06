export type AudioInputs = [
  MediaStreamTrack | null,
  MediaStreamTrack | null,
  MediaStreamTrack | null,
  MediaStreamTrack | null,
];

export class ClassroomAudioMixer {
  private readonly silence: ConstantSourceNode;
  readonly output: MediaStreamAudioDestinationNode;
  private readonly compressor: DynamicsCompressorNode;
  private readonly inputMeter: AnalyserNode;
  private readonly outputMeter: AnalyserNode;
  private readonly samples = new Float32Array(1024);
  private readonly tracks: AudioInputs = [null, null, null, null];
  private readonly sources: Array<MediaStreamAudioSourceNode | undefined> = [];

  constructor(private readonly context: AudioContext) {
    this.output = context.createMediaStreamDestination();
    this.compressor = context.createDynamicsCompressor();
    this.inputMeter = context.createAnalyser();
    this.outputMeter = context.createAnalyser();
    this.inputMeter.fftSize = this.outputMeter.fftSize = this.samples.length;
    this.compressor.connect(this.outputMeter);
    this.outputMeter.connect(this.output);
    this.silence = context.createConstantSource();
    this.silence.offset.value = 0;
    this.silence.connect(this.output);
    this.silence.start();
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
      source.connect(this.inputMeter);
      this.sources[index] = source;
    });
  }

  signal() {
    if (
      !this.tracks.some(
        (track) =>
          track?.enabled && !track.muted && track.readyState === "live",
      )
    )
      return "quiet";
    if (this.context.state !== "running") return "missing";
    if (this.energy(this.outputMeter) >= 0.000_001) return "present";
    return this.energy(this.inputMeter) >= 0.000_1 ? "missing" : "quiet";
  }

  async reconnect(inputs: AudioInputs) {
    this.update([null, null, null, null]);
    this.compressor.disconnect();
    this.outputMeter.disconnect();
    this.compressor.connect(this.outputMeter);
    this.outputMeter.connect(this.output);
    this.update(inputs);
    if (this.context.state !== "running") await this.context.resume();
  }

  private energy(meter: AnalyserNode) {
    meter.getFloatTimeDomainData(this.samples);
    let sum = 0;
    for (const sample of this.samples) sum += sample * sample;
    return sum / this.samples.length;
  }

  dispose() {
    this.sources.forEach((source) => source?.disconnect());
    this.compressor.disconnect();
    this.outputMeter.disconnect();
    this.silence.stop();
    this.silence.disconnect();
    this.output.stream.getTracks().forEach((track) => track.stop());
    void this.context.close().catch(() => undefined);
  }
}
