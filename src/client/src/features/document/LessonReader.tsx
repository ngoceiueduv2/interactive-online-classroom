import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getManifest, type LessonReference, type Manifest } from "./contracts";
import { PdfPages, type Frame } from "./PdfPages";
import { PageAudio } from "./PageAudio";
import type { Point } from "./learningTypes";
import type { ListeningCue, LiveStudy } from "./LiveStudy";
import styles from "./reader.module.css";

const words = {
  vi: {
    previous: "Trang trước",
    next: "Trang sau",
    page: "Trang PDF",
    fit: "Vừa trang",
    zoom: "Thu phóng",
    loading: "Đang mở trang PDF…",
    failed: "Chưa mở được trang PDF.",
    retry: "Thử lại",
    file: "Tài liệu",
  },
  en: {
    previous: "Previous page",
    next: "Next page",
    page: "PDF page",
    fit: "Fit page",
    zoom: "Zoom",
    loading: "Opening PDF page…",
    failed: "The PDF page could not be opened.",
    retry: "Retry",
    file: "Document",
  },
} as const;

type Props = {
  lesson: LessonReference;
  language: keyof typeof words;
  active: boolean;
  canPrefetch: boolean;
  pageId?: string;
  onPage?: (id: string) => void;
  onManifest?: (manifest: Manifest) => void;
  onLessonAudio?: (track: MediaStreamTrack | null) => void;
  listening?: ListeningCue | null;
  onListen?: LiveStudy["listen"];
  onComposition?: (active: boolean) => void;
  onCursor?: (page: string, point: Point) => void;
  overlay?: (frame: Frame) => ReactNode;
  panel?: (frame: Frame, manifest?: Manifest) => ReactNode;
  tools?: (manifest: Manifest) => ReactNode;
};

export default function LessonReader({
  lesson,
  language,
  active,
  canPrefetch,
  pageId,
  onPage,
  onManifest,
  onLessonAudio,
  listening,
  onListen,
  onComposition,
  onCursor,
  overlay,
  panel,
  tools,
}: Props) {
  const text = words[language];
  const scroller = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const [manager, setManager] = useState<PdfPages>();
  const [frame, setFrame] = useState<Frame>();
  const [local, setLocal] = useState(0);
  const [zoom, setZoom] = useState(1);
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
  const { id, version, title, manifestPath } = lesson;

  useEffect(() => {
    if (manifest) onManifest?.(manifest);
  }, [manifest, onManifest]);

  useEffect(() => {
    const controller = new AbortController();
    let pages: PdfPages | undefined;
    void getManifest({ id, version, title, manifestPath }, controller.signal)
      .then((manifest) => {
        if (controller.signal.aborted) return;
        pages = new PdfPages(manifest, manifestPath);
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
      <div className={styles.controls}>
        <strong title={lesson.title}>{lesson.title}</strong>
        <div className={styles.navigation}>
          <button
            type="button"
            aria-label={text.previous}
            disabled={index <= 0}
            onClick={() => jump(index - 1)}
          >
            ‹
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
            disabled={!manifest || index + 1 >= manifest.pages.length}
            onClick={() => jump(index + 1)}
          >
            ›
          </button>
          <select
            aria-label={text.zoom}
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
          >
            <option value={0.5}>50%</option>
            <option value={1}>{text.fit}</option>
            <option value={1.5}>150%</option>
            <option value={2}>200%</option>
          </select>
        </div>
        {active && shownPage?.audio?.length ? (
          <PageAudio
            key={shownPage.id}
            clips={shownPage.audio}
            manifestPath={manifestPath}
            language={language}
            onTrack={onLessonAudio}
            cue={listening?.pageId === shownPage.id ? listening : undefined}
            onListen={
              onListen &&
              ((clip, playing, position) =>
                onListen(shownPage.id, clip, playing, position))
            }
          />
        ) : null}
        {manifest && tools?.(manifest)}
      </div>
      <div className={styles.content}>
        <div className={styles.scroll} ref={scroller}>
          {frame && (
            <div
              className={styles.paper}
              style={{ width: frame.width, height: frame.height }}
              data-pdf-page={frame.metadata.pageId}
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
              {overlay?.(frame)}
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
