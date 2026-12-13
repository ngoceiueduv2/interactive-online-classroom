import { DocumentZoom } from "./DocumentZoom";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getManifest, type LessonReference, type Manifest } from "./contracts";
import { LessonPages, type Frame } from "./LessonPages";
import { AudioTaskbar } from "./AudioTaskbar";
import { LessonAudioController } from "./LessonAudioController";
import { PageAudio } from "./PageAudio";
import { PageVideo } from "./PageVideo";
import {
  getSpatialPage,
  resolveTracksForPage,
  type TutorSpatialPage,
} from "./spatialReading";
import { useMediaAudioTrack } from "./useMediaAudioTrack";
import { ControlIcon } from "../classroom/ControlIcon";
import type { Point, Role } from "./learningTypes";
import type { ListeningCue, LiveStudy, StudyViewport } from "./LiveStudy";
import styles from "./reader.module.css";

const words = {
  vi: {
    previous: "Trang trước",
    next: "Trang sau",
    page: "Trang tài liệu",
    contents: "Mục lục",
    fit: "Vừa trang",
    fitWidth: "Vừa chiều ngang",
    zoomOut: "Thu nhỏ",
    zoomIn: "Phóng to",
    zoom: "Thu phóng",
    loading: "Đang mở trang tài liệu…",
    failed: "Chưa mở được trang tài liệu.",
    retry: "Thử lại",
    file: "Tài liệu",
  },
  en: {
    previous: "Previous page",
    next: "Next page",
    page: "Document page",
    contents: "Contents",
    fit: "Fit page",
    fitWidth: "Fit width",
    zoomOut: "Zoom out",
    zoomIn: "Zoom in",
    zoom: "Zoom",
    loading: "Opening document page…",
    failed: "The document page could not be opened.",
    retry: "Retry",
    file: "Document",
  },
} as const;

type Props = {
  lesson: LessonReference;
  role: Role;
  selfStudy: boolean;
  language: keyof typeof words;
  active: boolean;
  showTitle: boolean;
  followTeacher: boolean;
  canPrefetch: boolean;
  pageId?: string;
  onPage?: (id: string) => void;
  onManifest?: (manifest: Manifest) => void;
  onLessonAudio?: (track: MediaStreamTrack | null) => void;
  onLessonVideoAudio?: (track: MediaStreamTrack | null) => void;
  listening?: ListeningCue | null;
  onListen?: LiveStudy["listen"];
  onComposition?: (active: boolean) => void;
  onCursor?: (page: string, point: Point) => void;
  viewport?: StudyViewport;
  onViewport?: LiveStudy["viewport"];
  overlay?: (
    frame: Frame,
    audioController: LessonAudioController,
    spatialPage: TutorSpatialPage | null,
  ) => ReactNode;
  panel?: (frame: Frame, manifest?: Manifest) => ReactNode;
  tools?: (manifest: Manifest, frame?: Frame) => ReactNode;
};

export default function LessonReader({
  lesson,
  role,
  selfStudy,
  language,
  active,
  showTitle,
  followTeacher,
  canPrefetch,
  pageId,
  onPage,
  onManifest,
  onLessonAudio,
  onLessonVideoAudio,
  listening,
  onListen,
  onComposition,
  onCursor,
  viewport,
  onViewport,
  overlay,
  panel,
  tools,
}: Props) {
  const text = words[language];
  const scroller = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const lessonAudioRef = useRef<HTMLAudioElement>(null);
  const wordAudioRef = useRef<HTMLAudioElement>(null);
  const [audioController] = useState(() => new LessonAudioController());
  const [spatialPage, setSpatialPage] = useState<TutorSpatialPage | null>(null);
  const [manager, setManager] = useState<LessonPages>();
  const [frame, setFrame] = useState<Frame>();
  const [local, setLocal] = useState(0);
  const [zoom, setZoom] = useState(0);
  const appliedViewport = useRef<StudyViewport | undefined>(undefined);
  const [bounds, setBounds] = useState({ width: 0, height: 0, density: 1 });
  const [failed, setFailed] = useState<"manifest" | "page">();
  const [manifestRetry, retryManifest] = useState(0);
  const [pageRetry, retryPage] = useState(0);
  const manifest = manager?.manifest;
  const shownPage = frame && manifest?.pages[frame.index];
  const position =
    manifest?.pages.findIndex(
      (page) => page.id === pageId && pageId !== undefined,
    ) ?? -1;
  const index = position < 0 ? local : position;
  const videos = manifest?.pages[index]?.video;
  const currentSection = useMemo(
    () =>
      manifest?.sections?.reduce<
        NonNullable<Manifest["sections"]>[number] | undefined
      >((current, section) => {
        const start = manifest.pages.findIndex(
          (page) => page.id === section.pageId,
        );
        return start >= 0 && start <= index ? section : current;
      }, undefined),
    [index, manifest],
  );
  const { id, version, title, manifestPath } = lesson;
  const currentPageDef = manifest?.pages[index];
  const resolvedTracks = useMemo(
    () => resolveTracksForPage(manifest, index),
    [manifest, index],
  );
  const hasSentences = useMemo(
    () =>
      Boolean(
        spatialPage?.controls.some(
          (ctrl) => ctrl.kind === "sentence" && ctrl.audioClip !== undefined,
        ),
      ),
    [spatialPage],
  );

  useMediaAudioTrack(lessonAudioRef, onLessonAudio);

  useEffect(() => {
    audioController.attachElements(
      lessonAudioRef.current,
      wordAudioRef.current,
    );
    return () => audioController.dispose();
  }, [audioController]);

  const jumpById = useCallback(
    (targetPageId: string) => {
      const targetIndex =
        manifest?.pages.findIndex((p) => p.id === targetPageId) ?? -1;
      if (targetIndex < 0) return;
      setLocal(targetIndex);
      onPage?.(targetPageId);
      scroller.current?.scrollTo(0, 0);
    },
    [manifest, onPage],
  );

  useEffect(() => {
    audioController.configure({
      manifest,
      manifestPath,
      onListen,
      onNavigatePage: jumpById,
    });
  }, [audioController, manifest, manifestPath, onListen, jumpById]);

  useEffect(() => {
    if (!manifest || !currentPageDef?.spatial) {
      setSpatialPage(null);
      return;
    }
    const controller = new AbortController();
    void getSpatialPage(
      manifestPath,
      manifest,
      currentPageDef,
      controller.signal,
    )
      .then((loaded) => {
        if (!controller.signal.aborted) setSpatialPage(loaded);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSpatialPage(null);
      });
    return () => controller.abort();
  }, [manifest, manifestPath, currentPageDef]);

  useEffect(() => {
    audioController.setPageContext(
      currentPageDef?.id,
      resolvedTracks,
      spatialPage?.pageId === currentPageDef?.id ? spatialPage : null,
    );
  }, [audioController, currentPageDef?.id, resolvedTracks, spatialPage]);

  useEffect(() => {
    audioController.applyCue(listening ?? undefined);
  }, [audioController, listening, manifest, resolvedTracks]);

  useEffect(() => {
    if (manifest) onManifest?.(manifest);
  }, [manifest, onManifest]);

  useEffect(() => {
    const controller = new AbortController();
    let pages: LessonPages | undefined;
    void getManifest({ id, version, title, manifestPath }, controller.signal)
      .then((manifest) => {
        if (controller.signal.aborted) return;
        pages = new LessonPages(manifest, manifestPath);
        setManager(pages);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed("manifest");
      });
    return () => {
      controller.abort();
      pages?.close();
    };
  }, [id, version, title, manifestPath, manifestRetry]);

  useEffect(() => {
    const element = scroller.current;
    if (!element || !active) return;
    const measure = () =>
      setBounds((previous) => {
        const next = {
          width: Math.max(0, element.clientWidth - 16),
          height: Math.max(0, element.clientHeight - 16),
          density: window.devicePixelRatio,
        };
        return previous.width === next.width &&
          previous.height === next.height &&
          previous.density === next.density
          ? previous
          : next;
      });
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener("resize", measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [active]);

  useEffect(() => {
    if (!manager) return;
    manager.window(index, active && canPrefetch, frame?.index === index);
  }, [manager, index, active, canPrefetch, frame?.index]);

  useEffect(() => {
    const { width, height, density } = bounds;
    if (!manager || !active || !width || !height) return;
    let current = true;
    setFailed(undefined);
    void manager
      .show(index, width, height, zoom, density)
      .then((next) => {
        if (current && next) setFrame(next);
      })
      .catch(() => {
        if (current) setFailed("page");
      });
    return () => {
      current = false;
      manager.cancel();
    };
  }, [manager, index, bounds, zoom, pageRetry, active]);

  useLayoutEffect(() => {
    if (manager && frame && slot.current) manager.present(frame, slot.current);
  }, [manager, frame]);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (
      !active ||
      !element ||
      !viewport ||
      appliedViewport.current === viewport ||
      viewport.pageId !== pageId
    )
      return;
    if (zoom !== viewport.zoom) {
      setZoom(viewport.zoom);
      return;
    }
    if (frame?.zoom !== zoom || viewport.pageId !== frame.metadata.pageId)
      return;
    element.scrollTo(
      viewport.x * (element.scrollWidth - element.clientWidth),
      viewport.y * (element.scrollHeight - element.clientHeight),
    );
    appliedViewport.current = viewport;
  }, [active, frame, pageId, viewport, zoom]);

  const publishViewport = useCallback(
    (element: HTMLDivElement) => {
      if (
        !onViewport ||
        !active ||
        !frame ||
        frame.index !== index ||
        frame.zoom !== zoom
      )
        return;
      const ratio = (position: number, max: number) =>
        max > 0
          ? Math.round(1000 * Math.min(1, Math.max(0, position / max))) / 1000
          : 0;
      onViewport({
        pageId: frame.metadata.pageId,
        zoom,
        x: ratio(element.scrollLeft, element.scrollWidth - element.clientWidth),
        y: ratio(
          element.scrollTop,
          element.scrollHeight - element.clientHeight,
        ),
      });
    },
    [active, frame, index, onViewport, zoom],
  );

  useLayoutEffect(() => {
    if (scroller.current) publishViewport(scroller.current);
  }, [publishViewport]);

  function jump(next: number) {
    const target = manifest?.pages[next];
    if (!target) return;
    setLocal(next);
    onPage?.(target.id);
    scroller.current?.scrollTo(0, 0);
  }

  return (
    <div
      className={styles.reader}
      hidden={!active}
      aria-label={text.file}
      onCompositionStartCapture={() => onComposition?.(true)}
      onCompositionEndCapture={() => onComposition?.(false)}
      onBlurCapture={() => onComposition?.(false)}
    >
      <audio ref={lessonAudioRef} data-lesson-audio preload="none" />
      <audio ref={wordAudioRef} data-word-audio preload="none" />
      <div className={styles.header}>
        <div className={styles.controls}>
          <div className={styles.navigation}>
            {manifest?.sections && (
              <select
                aria-label={text.contents}
                disabled={followTeacher}
                title={currentSection?.label ?? text.contents}
                value={currentSection?.pageId ?? ""}
                onChange={(event) =>
                  jump(
                    manifest.pages.findIndex(
                      (page) => page.id === event.currentTarget.value,
                    ),
                  )
                }
              >
                <option value="" disabled>
                  {text.contents}
                </option>
                {manifest.sections.map((section) => (
                  <option key={section.id} value={section.pageId}>
                    {section.label}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              aria-label={text.previous}
              title={text.previous}
              disabled={index <= 0}
              onClick={() => jump(index - 1)}
            >
              <ControlIcon name="back" />
            </button>
            <select
              aria-label={text.page}
              disabled={!manifest}
              value={index}
              onChange={(event) => jump(Number(event.target.value))}
            >
              {manifest?.pages.map((page, i) => (
                <option key={page.id} value={i}>
                  {page.label ?? `${i + 1} / ${manifest.pages.length}`}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label={text.next}
              title={text.next}
              disabled={!manifest || index + 1 >= manifest.pages.length}
              onClick={() => jump(index + 1)}
            >
              <ControlIcon name="next" />
            </button>
          </div>
          {followTeacher && (
            <span className={styles.following}>
              {language === "vi" ? "Theo trang giáo viên" : "Following teacher"}
            </span>
          )}
          <DocumentZoom zoom={zoom} setZoom={setZoom} text={text} />
          {showTitle && <strong title={lesson.title}>{lesson.title}</strong>}
          {active && videos && (
            <PageVideo
              key={
                manifestPath +
                ":" +
                videos.map((clip) => clip.id + "/" + clip.file).join(",")
              }
              clips={videos}
              manifestPath={manifestPath}
              language={language}
              onTrack={onLessonVideoAudio}
            />
          )}
          {manifest && tools?.(manifest, active ? frame : undefined)}
        </div>
        {active && resolvedTracks.length > 0 && (
          <AudioTaskbar
            controller={audioController}
            language={language}
            role={role}
            selfStudy={selfStudy}
            hasSentences={hasSentences}
            onJumpPage={jumpById}
          />
        )}
      </div>
      <div className={styles.content}>
        <div
          className={styles.scroll}
          ref={scroller}
          data-document-scroll
          onScroll={(event) => publishViewport(event.currentTarget)}
        >
          {frame && (
            <div
              key={frame.metadata.pageId}
              className={styles.paper}
              style={{ width: frame.width, height: frame.height }}
              data-pdf-page={frame.metadata.pageId}
              data-document-format={frame.kind}
              onPointerMove={(event) => {
                if (!onCursor) return;
                const bounds = event.currentTarget.getBoundingClientRect();
                const unit = (value: number) =>
                  Math.round(Math.max(0, Math.min(1, value)) * 1000) / 1000;
                onCursor(frame.metadata.pageId, {
                  x: unit((event.clientX - bounds.left) / bounds.width),
                  y: unit((event.clientY - bounds.top) / bounds.height),
                });
              }}
            >
              <div className={styles.canvas} ref={slot} />
              {overlay?.(
                frame,
                audioController,
                spatialPage?.pageId === frame.metadata.pageId
                  ? spatialPage
                  : null,
              )}
              {shownPage?.audio?.length ? (
                <PageAudio
                  key={shownPage.id}
                  clips={shownPage.audio}
                  pageId={shownPage.id}
                  pageLabel={shownPage.label}
                  controller={audioController}
                  language={language}
                  cue={listening ?? undefined}
                  controlsClassAudio={!!onListen}
                  lockedByTeacher={role === "student" && !selfStudy}
                />
              ) : null}
            </div>
          )}
          {failed ? (
            <div className={styles.feedback} role="alert">
              {text.failed}{" "}
              <button
                type="button"
                onClick={() => {
                  if (failed === "manifest")
                    retryManifest((value) => value + 1);
                  else retryPage((value) => value + 1);
                  setFailed(undefined);
                }}
              >
                {text.retry}
              </button>
            </div>
          ) : (
            (!frame || frame.index !== index) && (
              <div className={styles.feedback} role="status">
                {text.loading}
              </div>
            )
          )}
        </div>
        {active && frame && panel?.(frame, manifest)}
      </div>
    </div>
  );
}
