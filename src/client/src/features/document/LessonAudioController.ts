import type { AudioMarker, AudioSegment, Manifest } from "./contracts";
import type { ListeningCue } from "./LiveStudy";
import {
  findTrackInManifest,
  orderedSentences,
  type ResolvedTrack,
  type TutorControl,
  type TutorSpatialPage,
} from "./spatialReading";

export type PlaybackRate = 0.75 | 0.85 | 1 | 1.15 | 1.25;
export type ClickPriority = "auto" | "sentence-only";

export type AudioSnapshot = {
  tracks: ResolvedTrack[];
  activeTrackId?: string;
  playingTrackId?: string;
  playing: boolean;
  currentTime: number;
  duration: number;
  rate: PlaybackRate;
  selectedSegmentId: string;
  sentenceMode: boolean;
  clickPriority: ClickPriority;
  activeSentenceId: string | null;
  activeRange: { startSec: number; endSec: number } | null;
  failed: boolean;
  blocked: boolean;
  wordPlayingId: string | null;
};

type ListenCallback = (
  pageId: string,
  clipId: string,
  playing: boolean,
  position: number,
  rate?: number,
  endPosition?: number | null,
  controlId?: string | null,
) => Promise<void>;

const RATE_STORAGE_KEY = "ilw.audio.rate";

function readInitialRate(): PlaybackRate {
  try {
    const raw = Number(localStorage.getItem(RATE_STORAGE_KEY));
    if (
      raw === 0.75 ||
      raw === 0.85 ||
      raw === 1 ||
      raw === 1.15 ||
      raw === 1.25
    )
      return raw;
  } catch {
    // Ignore storage unavailability.
  }
  return 1;
}

export class LessonAudioController {
  private audio: HTMLAudioElement | null = null;
  private wordAudio: HTMLAudioElement | null = null;
  private manifest?: Manifest;
  private folder = "";
  private pageId?: string;
  private sentences: TutorControl[] = [];
  private loadedTrackId?: string;
  private shared = false;
  private stopAtSec: number | null = null;
  private stopTimer?: number;
  private stopRaf?: number;
  private lastTimeEmit = 0;
  private autoTurnedPage?: string;
  private cue?: ListeningCue;
  private onListen?: ListenCallback;
  private onNavigatePage?: (pageId: string) => void;
  private readonly listeners = new Set<() => void>();

  private state: AudioSnapshot = {
    tracks: [],
    playing: false,
    currentTime: 0,
    duration: 0,
    rate: readInitialRate(),
    selectedSegmentId: "all",
    sentenceMode: false,
    clickPriority: "auto",
    activeSentenceId: null,
    activeRange: null,
    failed: false,
    blocked: false,
    wordPlayingId: null,
  };

  snapshot = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  attachElements(
    lessonAudio: HTMLAudioElement | null,
    wordAudio: HTMLAudioElement | null,
  ) {
    if (this.audio === lessonAudio && this.wordAudio === wordAudio) return;
    this.detachListeners();
    this.audio = lessonAudio;
    this.wordAudio = wordAudio;
    if (this.audio) {
      this.audio.playbackRate = this.state.rate;
      this.audio.addEventListener("playing", this.handlePlaying);
      this.audio.addEventListener("pause", this.handlePause);
      this.audio.addEventListener("ended", this.handleEnded);
      this.audio.addEventListener("error", this.handleError);
      this.audio.addEventListener("loadedmetadata", this.handleMetadata);
      this.audio.addEventListener("durationchange", this.handleMetadata);
      this.audio.addEventListener("timeupdate", this.handleTimeUpdate);
    }
    if (this.wordAudio) {
      this.wordAudio.addEventListener("ended", this.handleWordEnded);
      this.wordAudio.addEventListener("pause", this.handleWordEnded);
      this.wordAudio.addEventListener("error", this.handleWordEnded);
    }
  }

  dispose() {
    this.clearStopSchedule();
    this.detachListeners();
    this.audio?.pause();
    this.wordAudio?.pause();
    this.audio = null;
    this.wordAudio = null;
  }

  configure(options: {
    manifest?: Manifest;
    manifestPath: string;
    onListen?: ListenCallback;
    onNavigatePage?: (pageId: string) => void;
  }) {
    this.manifest = options.manifest;
    this.folder = options.manifestPath.slice(
      0,
      options.manifestPath.lastIndexOf("/") + 1,
    );
    this.onListen = options.onListen;
    this.onNavigatePage = options.onNavigatePage;
  }

  setPageContext(
    pageId: string | undefined,
    tracks: ResolvedTrack[],
    spatialPage: TutorSpatialPage | null,
  ) {
    const pageChanged = this.pageId !== pageId;
    this.pageId = pageId;
    if (pageChanged) this.autoTurnedPage = undefined;

    const prevTrackId = this.state.activeTrackId;
    const stillAvailable = prevTrackId
      ? tracks.some((item) => item.track.id === prevTrackId)
      : false;
    const nextTrackId = stillAvailable ? prevTrackId : tracks[0]?.track.id;

    // Only pause when leaving the span of the currently loaded track.
    if (pageChanged && this.loadedTrackId && !stillAvailable) {
      this.clearStopSchedule();
      this.audio?.pause();
      this.loadedTrackId = undefined;
      this.stopAtSec = null;
    }

    this.sentences = orderedSentences(spatialPage, nextTrackId);

    const nextActiveSentence =
      this.state.activeSentenceId &&
      this.sentences.some((s) => s.controlId === this.state.activeSentenceId)
        ? this.state.activeSentenceId
        : this.cue?.controlId &&
            this.sentences.some((s) => s.controlId === this.cue?.controlId)
          ? this.cue.controlId
          : null;

    this.update({
      tracks,
      activeTrackId: nextTrackId,
      playingTrackId: stillAvailable ? this.state.playingTrackId : undefined,
      playing: stillAvailable ? this.state.playing : false,
      currentTime: stillAvailable ? this.state.currentTime : 0,
      duration: stillAvailable ? this.state.duration : 0,
      selectedSegmentId: stillAvailable ? this.state.selectedSegmentId : "all",
      activeSentenceId: nextActiveSentence,
      activeRange: stillAvailable ? this.state.activeRange : null,
      failed: stillAvailable ? this.state.failed : false,
    });
  }

  applyCue(cue: ListeningCue | undefined) {
    this.cue = cue;
    const audio = this.audio;
    if (!audio) return;

    if (cue === undefined) {
      if (this.shared) {
        this.clearStopSchedule();
        audio.pause();
      }
      this.shared = false;
      if (this.state.blocked || this.state.activeSentenceId) {
        this.update({
          blocked: false,
          activeSentenceId: this.onListen ? this.state.activeSentenceId : null,
        });
      }
      return;
    }

    const resolved =
      this.state.tracks.find((item) => item.track.id === cue.clipId) ??
      findTrackInManifest(this.manifest, cue.clipId, cue.pageId);
    if (!resolved) return;

    const controlsClassAudio = !!this.onListen;
    if (controlsClassAudio && this.loadedTrackId === resolved.track.id) return;

    this.shared = true;
    const rate =
      cue.rate && Number.isFinite(cue.rate)
        ? Math.min(2, Math.max(0.5, cue.rate))
        : 1;
    audio.playbackRate = rate;

    if (this.loadedTrackId !== resolved.track.id) {
      this.loadedTrackId = resolved.track.id;
      audio.src = this.folder + resolved.track.file;
    }

    const endPosition =
      typeof cue.endPosition === "number" && Number.isFinite(cue.endPosition)
        ? cue.endPosition
        : null;
    this.stopAtSec = endPosition;

    const seekAndSync = () => {
      const elapsed = cue.playing
        ? Math.max(0, ((Date.now() - cue.at) / 1000) * rate)
        : 0;
      const limit =
        endPosition ??
        (Number.isFinite(audio.duration) ? audio.duration : Infinity);
      const target = Math.min(limit, cue.position + elapsed);
      if (Number.isFinite(target)) audio.currentTime = Math.max(0, target);
      if (cue.playing && endPosition !== null && target >= endPosition - 0.02) {
        audio.pause();
        return;
      }
      if (cue.playing && endPosition !== null) this.scheduleStop();
    };

    if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) seekAndSync();
    else audio.addEventListener("loadedmetadata", seekAndSync, { once: true });

    this.update({
      activeTrackId: resolved.track.id,
      activeSentenceId: cue.controlId ?? null,
      activeRange:
        endPosition !== null
          ? { startSec: cue.position, endSec: endPosition }
          : null,
      blocked: false,
    });

    if (cue.playing) {
      void audio.play().catch(() => {
        if (this.cue?.clipId === cue.clipId && this.cue?.playing)
          this.update({ blocked: true });
      });
    } else {
      this.clearStopSchedule();
      audio.pause();
    }
  }

  selectTrack(trackId: string) {
    const resolved = this.state.tracks.find(
      (item) => item.track.id === trackId,
    );
    if (!resolved || this.state.activeTrackId === trackId) return;
    this.clearStopSchedule();
    this.audio?.pause();
    this.stopAtSec = null;
    this.update({
      activeTrackId: trackId,
      selectedSegmentId: "all",
      activeRange: null,
      activeSentenceId: null,
      failed: false,
    });
  }

  setRate(rate: PlaybackRate) {
    try {
      localStorage.setItem(RATE_STORAGE_KEY, String(rate));
    } catch {
      // Ignore storage errors.
    }
    if (this.audio) this.audio.playbackRate = rate;
    this.update({ rate });
    if (this.state.playing && this.stopAtSec !== null) this.scheduleStop();
    const active = this.activeTrack();
    if (active && this.state.playing && this.audio && this.onListen) {
      void this.onListen(
        active.originPageId,
        active.track.id,
        true,
        this.audio.currentTime,
        rate,
        this.stopAtSec,
        this.state.activeSentenceId,
      ).catch(() => undefined);
    }
  }

  setSentenceMode(enabled: boolean) {
    if (!enabled) {
      this.stopAtSec = null;
      this.clearStopSchedule();
      this.update({
        sentenceMode: false,
        selectedSegmentId: "all",
        activeRange: null,
      });
      const active = this.activeTrack();
      if (active && this.state.playing && this.audio && this.onListen) {
        void this.onListen(
          active.originPageId,
          active.track.id,
          true,
          this.audio.currentTime,
          this.state.rate,
          null,
          this.state.activeSentenceId,
        ).catch(() => undefined);
      }
      return;
    }

    this.update({ sentenceMode: true });
    if (this.state.playing && this.audio) {
      const current = this.sentences.find(
        (s) => s.controlId === this.state.activeSentenceId,
      );
      const endSec = current?.audioClip?.endSec;
      if (endSec !== undefined && endSec > this.audio.currentTime) {
        this.stopAtSec = endSec;
        this.update({
          activeRange: {
            startSec: current!.audioClip!.startSec,
            endSec,
          },
        });
        this.scheduleStop();
      }
    }
  }

  setClickPriority(priority: ClickPriority) {
    this.update({ clickPriority: priority });
  }

  async selectSegment(segmentId: string, autoplay = true) {
    const active = this.activeTrack();
    if (!active) return;
    if (segmentId === "all") {
      this.stopAtSec = null;
      this.clearStopSchedule();
      this.update({
        selectedSegmentId: "all",
        activeRange: null,
        activeSentenceId: null,
      });
      return;
    }
    const segment = active.track.segments?.find((s) => s.id === segmentId);
    if (!segment) return;
    this.update({ selectedSegmentId: segment.id });
    if (segment.pageId && segment.pageId !== this.pageId) {
      this.onNavigatePage?.(segment.pageId);
    }
    if (autoplay) {
      await this.playRange(active, segment.startSec, segment.endSec, null);
    } else if (this.audio) {
      this.stopAtSec = segment.endSec;
      this.update({
        activeRange: { startSec: segment.startSec, endSec: segment.endSec },
      });
      await this.seekTrack(active, segment.startSec);
    }
  }

  async togglePlay() {
    const active = this.activeTrack();
    if (!active || !this.audio) return;

    if (this.state.playing && this.loadedTrackId === active.track.id) {
      this.clearStopSchedule();
      this.audio.pause();
      await this.notifyListen(
        active,
        false,
        this.audio.currentTime,
        this.stopAtSec,
        this.state.activeSentenceId,
      );
      return;
    }

    if (this.state.sentenceMode && this.sentences.length > 0) {
      const target =
        this.sentences.find(
          (s) => s.controlId === this.state.activeSentenceId,
        ) ?? this.sentences[0];
      if (target) {
        await this.playSentence(target, { forceSingle: true });
        return;
      }
    }

    if (this.state.selectedSegmentId !== "all") {
      const segment = active.track.segments?.find(
        (s) => s.id === this.state.selectedSegmentId,
      );
      if (segment) {
        const atEnd =
          this.loadedTrackId !== active.track.id ||
          this.audio.currentTime < segment.startSec ||
          this.audio.currentTime >= segment.endSec - 0.05;
        await this.playRange(
          active,
          atEnd ? segment.startSec : this.audio.currentTime,
          segment.endSec,
          this.state.activeSentenceId,
        );
        return;
      }
    }

    // In full-passage mode, start from the focused sentence if one is selected (or resume mid-sentence).
    if (this.state.activeSentenceId && this.sentences.length > 0) {
      const focused = this.sentences.find(
        (s) => s.controlId === this.state.activeSentenceId,
      );
      if (focused?.audioClip) {
        const { startSec, endSec } = focused.audioClip;
        const midSentence =
          this.loadedTrackId === active.track.id &&
          this.audio.currentTime > startSec + 0.05 &&
          this.audio.currentTime < endSec - 0.15;
        await this.playRange(
          active,
          midSentence ? this.audio.currentTime : startSec,
          null,
          focused.controlId,
        );
        return;
      }
    }

    await this.playRange(
      active,
      this.loadedTrackId === active.track.id ? this.audio.currentTime : 0,
      null,
      this.state.activeSentenceId,
    );
  }

  async toggleShortcut(resolved: ResolvedTrack, marker?: AudioMarker) {
    const audio = this.audio;
    if (!audio) return;

    const resumeShared =
      this.cue?.playing === true &&
      this.state.blocked &&
      this.cue.clipId === resolved.track.id;

    const markerSegment: AudioSegment | undefined = marker?.segmentId
      ? resolved.track.segments?.find((s) => s.id === marker.segmentId)
      : undefined;
    const rangeStart = marker?.startSec ?? markerSegment?.startSec;
    const rangeEnd = marker?.endSec ?? markerSegment?.endSec;

    const sameTrackPlaying =
      !resumeShared &&
      this.loadedTrackId === resolved.track.id &&
      !audio.paused &&
      (rangeEnd === undefined ||
        (this.stopAtSec !== null &&
          Math.abs(this.stopAtSec - rangeEnd) < 0.05));

    if (sameTrackPlaying) {
      this.clearStopSchedule();
      audio.pause();
      await this.notifyListen(
        resolved,
        false,
        audio.currentTime,
        this.stopAtSec,
        this.state.activeSentenceId,
      );
      return;
    }

    if (resumeShared && this.cue) {
      const rate = this.cue.rate ?? 1;
      const elapsed = Math.max(0, ((Date.now() - this.cue.at) / 1000) * rate);
      const startPos = Math.min(
        this.cue.endPosition ??
          (Number.isFinite(audio.duration) ? audio.duration : Infinity),
        this.cue.position + elapsed,
      );
      await this.playRange(
        resolved,
        Number.isFinite(startPos) ? startPos : 0,
        this.cue.endPosition ?? null,
        this.cue.controlId ?? null,
        false,
      );
      return;
    }

    if (markerSegment) {
      this.update({ selectedSegmentId: markerSegment.id });
    } else if (!marker || rangeStart === undefined) {
      this.update({ selectedSegmentId: "all" });
    }

    if (rangeStart !== undefined && rangeEnd !== undefined) {
      await this.playRange(resolved, rangeStart, rangeEnd, null);
    } else {
      const startPos =
        this.loadedTrackId === resolved.track.id ? audio.currentTime : 0;
      await this.playRange(resolved, startPos, null, null);
    }
  }

  async playSentence(
    control: TutorControl,
    options?: { forceSingle?: boolean },
  ) {
    if (!control.audioClip) return;
    const { trackId, startSec, endSec } = control.audioClip;
    const resolved =
      this.state.tracks.find((item) => item.track.id === trackId) ??
      findTrackInManifest(this.manifest, trackId, this.pageId);
    if (!resolved) return;

    const singleOnly = this.state.sentenceMode || options?.forceSingle === true;
    this.update({
      activeTrackId: resolved.track.id,
      activeSentenceId: control.controlId,
      selectedSegmentId: singleOnly
        ? (control.segmentId ?? this.state.selectedSegmentId)
        : "all",
    });
    await this.playRange(
      resolved,
      startSec,
      singleOnly ? endSec : null,
      control.controlId,
    );
  }

  async stepSentence(delta: -1 | 0 | 1) {
    if (this.sentences.length === 0) return;
    const currentIndex = this.sentences.findIndex(
      (s) => s.controlId === this.state.activeSentenceId,
    );
    let nextIndex: number;
    if (currentIndex < 0) {
      nextIndex = delta < 0 ? this.sentences.length - 1 : 0;
    } else {
      nextIndex = currentIndex + delta;
    }
    if (nextIndex < 0) nextIndex = 0;
    if (nextIndex >= this.sentences.length) {
      const active = this.activeTrack();
      const span = active?.track.spanPageIds;
      if (delta > 0 && span && this.pageId) {
        const idx = span.indexOf(this.pageId);
        if (idx >= 0 && idx + 1 < span.length) {
          this.onNavigatePage?.(span[idx + 1]);
          return;
        }
      }
      nextIndex = this.sentences.length - 1;
    }
    await this.playSentence(this.sentences[nextIndex]);
  }

  async seekTo(position: number) {
    const active = this.activeTrack();
    if (!active || !this.audio || !Number.isFinite(position)) return;
    const clamped = Math.max(0, position);
    await this.seekTrack(active, clamped);
    this.update({ currentTime: clamped });
    if (this.state.playing && this.stopAtSec !== null) {
      if (clamped >= this.stopAtSec) {
        this.stopAtSec = null;
        this.clearStopSchedule();
        this.update({ activeRange: null });
      } else {
        this.scheduleStop();
      }
    }
    if (this.onListen && this.state.playing) {
      await this.notifyListen(
        active,
        true,
        clamped,
        this.stopAtSec,
        this.state.activeSentenceId,
      );
    }
  }

  async resumeBlocked() {
    if (!this.cue) return;
    const resolved =
      this.state.tracks.find((item) => item.track.id === this.cue?.clipId) ??
      findTrackInManifest(this.manifest, this.cue.clipId, this.cue.pageId);
    if (resolved) await this.toggleShortcut(resolved);
  }

  /**
   * Isolated word pronunciation using dedicated wordAudioFile MP3.
   * Never slices passage MP3s for single words. Falls back to Web Speech API only if
   * a pack omitted wordAudioFile.
   */
  async playWord(control: TutorControl, slow = false) {
    // Pause passage audio gently so two voices never overlap, keeping its position intact.
    if (this.audio && !this.audio.paused) {
      this.clearStopSchedule();
      this.audio.pause();
    }

    if (control.wordAudioFile && this.wordAudio) {
      const src = this.folder + control.wordAudioFile;
      this.wordAudio.pause();
      if (this.wordAudio.getAttribute("data-src") !== src) {
        this.wordAudio.setAttribute("data-src", src);
        this.wordAudio.src = src;
      }
      this.wordAudio.currentTime = 0;
      this.wordAudio.playbackRate = slow ? 0.8 : this.state.rate;
      this.update({ wordPlayingId: control.controlId });
      try {
        await this.wordAudio.play();
      } catch {
        this.update({ wordPlayingId: null });
      }
      return;
    }

    if ("speechSynthesis" in window) {
      const spoken = control.targetRefId || control.label;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(spoken);
      utterance.lang = "en-US";
      utterance.rate = slow ? 0.8 : this.state.rate;
      utterance.onend = () => this.update({ wordPlayingId: null });
      utterance.onerror = () => this.update({ wordPlayingId: null });
      this.update({ wordPlayingId: control.controlId });
      window.speechSynthesis.speak(utterance);
    }
  }

  private activeTrack(): ResolvedTrack | undefined {
    return (
      this.state.tracks.find(
        (item) => item.track.id === this.state.activeTrackId,
      ) ?? this.state.tracks[0]
    );
  }

  private async seekTrack(resolved: ResolvedTrack, position: number) {
    const audio = this.audio;
    if (!audio) return;
    if (this.loadedTrackId !== resolved.track.id) {
      this.loadedTrackId = resolved.track.id;
      audio.preload = "metadata";
      audio.src = this.folder + resolved.track.file;
      audio.load();
      await new Promise<void>((resolve) => {
        if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
          resolve();
          return;
        }
        const done = () => resolve();
        audio.addEventListener("loadedmetadata", done, { once: true });
        audio.addEventListener("error", done, { once: true });
      });
    }
    const clamped = Number.isFinite(audio.duration)
      ? Math.min(audio.duration, Math.max(0, position))
      : Math.max(0, position);
    audio.currentTime = clamped;
  }

  private async playRange(
    resolved: ResolvedTrack,
    startSec: number,
    endSec: number | null,
    controlId: string | null,
    broadcast = true,
  ) {
    const audio = this.audio;
    if (!audio) return;
    this.clearStopSchedule();
    this.update({ failed: false, activeTrackId: resolved.track.id });
    try {
      await this.seekTrack(resolved, startSec);
      audio.playbackRate = this.state.rate;
      this.stopAtSec = endSec;
      this.update({
        activeSentenceId: controlId,
        activeRange: endSec !== null ? { startSec, endSec } : null,
      });
      await audio.play();
      if (this.loadedTrackId !== resolved.track.id || audio.paused) return;
      this.update({ blocked: false });
      if (endSec !== null) this.scheduleStop();
      if (broadcast) {
        await this.notifyListen(
          resolved,
          true,
          audio.currentTime,
          endSec,
          controlId,
        );
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        this.update({ failed: true });
    }
  }

  private async notifyListen(
    resolved: ResolvedTrack,
    playing: boolean,
    position: number,
    endPosition: number | null,
    controlId: string | null,
  ) {
    if (!this.onListen) return;
    try {
      await this.onListen(
        resolved.originPageId,
        resolved.track.id,
        playing,
        position,
        this.state.rate,
        endPosition,
        controlId,
      );
    } catch {
      this.update({ failed: true });
    }
  }

  private scheduleStop() {
    this.clearStopSchedule();
    const audio = this.audio;
    const stopAt = this.stopAtSec;
    if (!audio || stopAt === null || audio.paused) return;

    const remainingMs =
      ((stopAt - audio.currentTime) / (audio.playbackRate || 1)) * 1000;
    if (remainingMs <= 16) {
      this.stopAtBoundary(stopAt);
      return;
    }

    const coarseDelay = Math.max(0, remainingMs - 24);
    this.stopTimer = window.setTimeout(() => {
      this.stopTimer = undefined;
      const poll = () => {
        if (!this.audio || this.stopAtSec === null || this.audio.paused) return;
        if (this.audio.currentTime >= this.stopAtSec - 0.01) {
          this.stopAtBoundary(this.stopAtSec);
          return;
        }
        this.stopRaf = window.requestAnimationFrame(poll);
      };
      this.stopRaf = window.requestAnimationFrame(poll);
    }, coarseDelay);
  }

  private stopAtBoundary(stopAt: number) {
    this.clearStopSchedule();
    const audio = this.audio;
    if (!audio) return;
    audio.pause();
    if (Number.isFinite(stopAt)) audio.currentTime = stopAt;
    this.update({ currentTime: stopAt });
    const active = this.activeTrack();
    if (active && this.onListen && !this.shared) {
      void this.notifyListen(
        active,
        false,
        stopAt,
        null,
        this.state.activeSentenceId,
      );
    }
  }

  private clearStopSchedule() {
    if (this.stopTimer !== undefined) {
      window.clearTimeout(this.stopTimer);
      this.stopTimer = undefined;
    }
    if (this.stopRaf !== undefined) {
      window.cancelAnimationFrame(this.stopRaf);
      this.stopRaf = undefined;
    }
  }

  private detachListeners() {
    if (this.audio) {
      this.audio.removeEventListener("playing", this.handlePlaying);
      this.audio.removeEventListener("pause", this.handlePause);
      this.audio.removeEventListener("ended", this.handleEnded);
      this.audio.removeEventListener("error", this.handleError);
      this.audio.removeEventListener("loadedmetadata", this.handleMetadata);
      this.audio.removeEventListener("durationchange", this.handleMetadata);
      this.audio.removeEventListener("timeupdate", this.handleTimeUpdate);
    }
    if (this.wordAudio) {
      this.wordAudio.removeEventListener("ended", this.handleWordEnded);
      this.wordAudio.removeEventListener("pause", this.handleWordEnded);
      this.wordAudio.removeEventListener("error", this.handleWordEnded);
    }
  }

  private readonly handlePlaying = () => {
    this.update({
      playing: true,
      playingTrackId: this.loadedTrackId,
      failed: false,
    });
    if (this.stopAtSec !== null) this.scheduleStop();
  };

  private readonly handlePause = () => {
    this.clearStopSchedule();
    this.update({
      playing: false,
      playingTrackId: undefined,
      currentTime: this.audio?.currentTime ?? this.state.currentTime,
    });
  };

  private readonly handleEnded = () => {
    this.clearStopSchedule();
    const endedTrack = this.activeTrack();
    this.update({
      playing: false,
      playingTrackId: undefined,
      currentTime: 0,
    });
    if (endedTrack && this.onListen && !this.shared) {
      void this.notifyListen(endedTrack, false, 0, null, null);
    }
  };

  private readonly handleError = () => {
    this.clearStopSchedule();
    this.update({ playing: false, playingTrackId: undefined, failed: true });
  };

  private readonly handleMetadata = () => {
    const duration = this.audio?.duration;
    if (duration !== undefined && Number.isFinite(duration)) {
      this.update({ duration });
    }
  };

  private readonly handleTimeUpdate = () => {
    const audio = this.audio;
    if (!audio) return;
    if (
      this.stopAtSec !== null &&
      !audio.paused &&
      audio.currentTime >= this.stopAtSec - 0.015
    ) {
      this.stopAtBoundary(this.stopAtSec);
      return;
    }
    const now = performance.now();
    if (now - this.lastTimeEmit < 120) return;
    this.lastTimeEmit = now;

    // In continuous full-passage mode, automatically advance the highlighted sentence (and turn page on 2-page spreads).
    let spokenSentenceId = this.state.activeSentenceId;
    if (
      !audio.paused &&
      !this.state.sentenceMode &&
      this.sentences.length > 0
    ) {
      const t = audio.currentTime;
      const trackSentences = this.sentences.filter(
        (s) => s.audioClip && s.audioClip.trackId === this.loadedTrackId,
      );
      if (trackSentences.length > 0) {
        const direct = trackSentences.find(
          (s) =>
            t >= s.audioClip!.startSec - 0.05 && t < s.audioClip!.endSec + 0.12,
        );
        if (direct) {
          spokenSentenceId = direct.controlId;
        } else {
          const last = trackSentences[trackSentences.length - 1];
          if (t <= last.audioClip!.endSec + 0.35) {
            const latest = [...trackSentences]
              .reverse()
              .find((s) => t >= s.audioClip!.startSec - 0.05);
            if (latest) spokenSentenceId = latest.controlId;
          } else {
            const active = this.activeTrack();
            const span = active?.track.spanPageIds;
            if (span && this.pageId && this.autoTurnedPage !== this.pageId) {
              const idx = span.indexOf(this.pageId);
              if (idx >= 0 && idx + 1 < span.length) {
                this.autoTurnedPage = this.pageId;
                this.onNavigatePage?.(span[idx + 1]);
              }
            }
          }
        }
      }
    }

    this.update({
      currentTime: audio.currentTime,
      activeSentenceId: spokenSentenceId,
    });
  };

  private readonly handleWordEnded = () => {
    if (this.state.wordPlayingId !== null) {
      this.update({ wordPlayingId: null });
    }
  };

  private update(patch: Partial<AudioSnapshot>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }
}
