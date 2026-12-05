import { useEffect, type RefObject } from "react";

export function useMediaAudioTrack(
  player: RefObject<HTMLMediaElement | null>,
  onTrack?: (track: MediaStreamTrack | null) => void,
) {
  useEffect(() => {
    const media = player.current as
      (HTMLMediaElement & { captureStream?: () => MediaStream }) | null;
    if (!media) return;
    if (!media.captureStream || !onTrack) return () => media.pause();
    let stream: MediaStream | undefined;
    const sync = () =>
      onTrack(
        !media.paused && !media.ended
          ? (stream
              ?.getAudioTracks()
              .find((track) => track.readyState === "live") ?? null)
          : null,
      );
    const start = () => {
      if (!stream) {
        try {
          stream = media.captureStream?.();
        } catch {
          return;
        }
        stream?.addEventListener("addtrack", sync);
        stream?.addEventListener("removetrack", sync);
      }
      sync();
    };
    media.addEventListener("playing", start);
    media.addEventListener("pause", sync);
    media.addEventListener("ended", sync);
    return () => {
      media.removeEventListener("playing", start);
      media.removeEventListener("pause", sync);
      media.removeEventListener("ended", sync);
      stream?.removeEventListener("addtrack", sync);
      stream?.removeEventListener("removetrack", sync);
      stream?.getTracks().forEach((track) => track.stop());
      media.pause();
      onTrack(null);
    };
  }, [onTrack, player]);
}
