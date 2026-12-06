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
  private readonly tracks: AudioInputs = [null, null, null, null];
  private readonly sources: Array<MediaStreamAudioSourceNode | undefined> = [];

  constructor(private readonly context: AudioContext) {
    this.output = context.createMediaStreamDestination();
    this.compressor = context.createDynamicsCompressor();
    this.compressor.connect(this.output);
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
      this.sources[index] = source;
    });
  }

  dispose() {
    this.sources.forEach((source) => source?.disconnect());
    this.compressor.disconnect();
    this.silence.stop();
    this.silence.disconnect();
    this.output.stream.getTracks().forEach((track) => track.stop());
    void this.context.close().catch(() => undefined);
  }
}
