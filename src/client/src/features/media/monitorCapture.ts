type MonitorCaptureOptions = DisplayMediaStreamOptions & {
  monitorTypeSurfaces: "include";
  selfBrowserSurface: "exclude";
  surfaceSwitching: "exclude";
  systemAudio: "include" | "exclude";
};

export class MonitorSelectionError extends Error {}

export async function captureMonitor(frameRate: number, audio: boolean) {
  const options: MonitorCaptureOptions = {
    video: {
      displaySurface: "monitor",
      frameRate: { ideal: frameRate, max: frameRate },
    },
    audio,
    monitorTypeSurfaces: "include",
    selfBrowserSurface: "exclude",
    surfaceSwitching: "exclude",
    systemAudio: audio ? "include" : "exclude",
  };
  const stream = await navigator.mediaDevices.getDisplayMedia(options);
  const [video] = stream.getVideoTracks();
  if (video?.getSettings().displaySurface !== "monitor") {
    stream.getTracks().forEach((track) => track.stop());
    throw new MonitorSelectionError();
  }
  return { stream, video };
}
