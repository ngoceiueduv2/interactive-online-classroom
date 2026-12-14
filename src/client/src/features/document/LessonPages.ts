import type { PDFWorker, PDFDocumentLoadingTask, RenderTask } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { readMetadata, type Manifest, type PageMetadata } from "./contracts";
import { fetchLessonJsonResponse } from "./lessonAssetAccess";

const maxPixels = 8_000_000;
const maxPageBytes = 16 * 1024 * 1024;

type PageData = {
  bytes: ArrayBuffer;
  metadata: PageMetadata;
  contentType: string;
};
type Transfer = {
  abort: AbortController;
  data: Promise<PageData>;
  ready: boolean;
};
export type Frame = {
  index: number;
  key: string;
  width: number;
  height: number;
  zoom: number;
  pixels: number;
  metadata: PageMetadata;
} & (
  | { kind: "pdf"; element: HTMLCanvasElement }
  | { kind: "image" | "svg"; element: HTMLImageElement; url: string }
);

export class LessonPages {
  private worker?: PDFWorker;
  private readonly transfers = new Map<number, Transfer>();
  private readonly frames = new Map<string, Frame>();
  private work: Promise<unknown> = Promise.resolve();
  private loading?: PDFDocumentLoadingTask;
  private painting?: RenderTask;
  private shown?: Frame;
  private generation = 0;
  private closed = false;
  private foreground = 0;

  constructor(
    readonly manifest: Manifest,
    private readonly manifestPath: string,
  ) {}

  window(index: number, allowPrefetch: boolean, currentRendered: boolean) {
    this.foreground = index;
    const end = allowPrefetch ? index + 2 : index;
    for (const [page, transfer] of this.transfers) {
      if (!transfer.ready && (page < index || page > end)) {
        transfer.abort.abort();
        this.transfers.delete(page);
      }
    }
    if (!allowPrefetch || !currentRendered) return;
    for (
      let next = index + 1;
      next <= Math.min(end, this.manifest.pages.length - 1);
      next++
    )
      void this.download(next, "low").catch(() => undefined);
  }

  show(
    index: number,
    width: number,
    height: number,
    zoom: number,
    density: number,
  ) {
    this.cancel();
    const generation = this.generation;
    const key = `${index}:${width}:${height}:${zoom}:${density}`;
    const work = this.work.then(async () => {
      if (generation !== this.generation || this.closed) return;
      const hit = this.frames.get(key);
      if (hit) {
        this.frames.delete(key);
        this.frames.set(key, hit);
        return hit;
      }
      const data = await this.download(index, "high");
      if (generation !== this.generation || this.closed) return;
      const { image } = this.manifest.pages[index];
      if (image) {
        const kind = image.endsWith(".svg") ? "svg" : "image";
        const url = URL.createObjectURL(
          new Blob([data.bytes], {
            type: kind === "svg" ? "image/svg+xml" : data.contentType,
          }),
        );
        const element = new Image();
        element.alt = "";
        element.draggable = false;
        element.src = url;
        let retained = false;
        try {
          await element.decode();
          if (generation !== this.generation || this.closed) return;
          const pixels =
            kind === "image" ? element.naturalWidth * element.naturalHeight : 0;
          if (
            !element.naturalWidth ||
            !element.naturalHeight ||
            pixels > maxPixels
          )
            throw new Error("Invalid image dimensions");
          const fitWidth = width / element.naturalWidth;
          const scale =
            zoom > 0 && zoom <= 1
              ? Math.min(fitWidth, height / element.naturalHeight) * zoom
              : fitWidth * (zoom || 1);
          const frame: Frame = {
            index,
            key,
            zoom,
            width: element.naturalWidth * scale,
            height: element.naturalHeight * scale,
            element,
            url,
            pixels,
            kind,
            metadata: data.metadata,
          };
          this.trim(pixels, 2);
          this.frames.set(key, frame);
          retained = true;
          return frame;
        } finally {
          if (!retained) URL.revokeObjectURL(url);
        }
      }
      const { getDocument, GlobalWorkerOptions, PDFWorker } =
        await import("pdfjs-dist");
      if (generation !== this.generation || this.closed) return;
      GlobalWorkerOptions.workerSrc = workerUrl;
      this.worker ??= new PDFWorker();
      const loading = getDocument({
        data: data.bytes.slice(0),
        worker: this.worker,
        cMapUrl: "/pdf-resources/cmaps/",
        cMapPacked: true,
        standardFontDataUrl: "/pdf-resources/standard_fonts/",
        iccUrl: "/pdf-resources/iccs/",
        wasmUrl: "/pdf-resources/wasm/",
      });
      this.loading = loading;
      let canvas: HTMLCanvasElement | undefined;
      try {
        const document = await loading.promise;
        if (document.numPages !== 1) throw new Error("Expected one PDF page");
        const page = await document.getPage(1);
        if (generation !== this.generation || this.closed) return;
        const natural = page.getViewport({ scale: 1 });
        const fitWidth = width / natural.width;
        const scale =
          zoom > 0 && zoom <= 1
            ? Math.min(fitWidth, height / natural.height) * zoom
            : fitWidth * (zoom || 1);
        const viewport = page.getViewport({ scale });
        // Leave half the pixel budget available for the visible page during a switch.
        const dpr = Math.min(
          density,
          Math.sqrt(maxPixels / 2 / (viewport.width * viewport.height)),
        );
        canvas = window.document.createElement("canvas");
        canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
        canvas.setAttribute("aria-hidden", "true");
        canvas.setAttribute("data-pdf-canvas", "");
        const pixels = canvas.width * canvas.height;
        this.trim(pixels, 2);
        this.painting = page.render({
          canvas,
          viewport,
          transform: [
            canvas.width / viewport.width,
            0,
            0,
            canvas.height / viewport.height,
            0,
            0,
          ],
        });
        await this.painting.promise;
        if (generation !== this.generation || this.closed) return;
        const frame: Frame = {
          index,
          key,
          zoom,
          kind: "pdf",
          width: viewport.width,
          height: viewport.height,
          element: canvas,
          pixels,
          metadata: data.metadata,
        };
        this.frames.set(key, frame);
        canvas = undefined;
        return frame;
      } finally {
        if (canvas) canvas.width = canvas.height = 0;
        this.painting = undefined;
        if (this.loading === loading) {
          this.loading = undefined;
          await loading.destroy();
        }
      }
    });
    this.work = work.catch(() => undefined);
    return work;
  }

  present(frame: Frame, container: HTMLElement) {
    container.replaceChildren(frame.element);
    this.shown = frame;
    this.trim(0, 3);
  }

  cancel() {
    ++this.generation;
    this.painting?.cancel();
  }

  close() {
    this.closed = true;
    this.cancel();
    for (const transfer of this.transfers.values()) transfer.abort.abort();
    this.transfers.clear();
    for (const frame of this.frames.values()) this.release(frame);
    this.frames.clear();
    void this.work.finally(() => this.worker?.destroy());
  }

  private release(frame: Frame) {
    if (frame.kind === "pdf") frame.element.width = frame.element.height = 0;
    else {
      frame.element.removeAttribute("src");
      URL.revokeObjectURL(frame.url);
    }
  }

  private trim(incoming: number, limit: number) {
    let total = incoming;
    for (const { pixels } of this.frames.values()) total += pixels;
    for (const [key, frame] of this.frames) {
      if (total <= maxPixels && this.frames.size <= limit) break;
      if (frame === this.shown) continue;
      total -= frame.pixels;
      this.release(frame);
      this.frames.delete(key);
    }
  }

  private download(index: number, priority: RequestPriority) {
    const active = this.transfers.get(index);
    if (active) {
      this.transfers.delete(index);
      this.transfers.set(index, active);
      return active.data;
    }
    if (this.transfers.size >= 3) {
      for (const [key, transfer] of this.transfers) {
        if (key === this.foreground) continue;
        transfer.abort.abort();
        this.transfers.delete(key);
        break;
      }
    }
    const page = this.manifest.pages[index];
    const url = (name: string) =>
      new URL(name, location.origin + this.manifestPath);
    const abort = new AbortController();
    const timer = window.setTimeout(() => abort.abort(), 25_000);
    const options = { signal: abort.signal, priority };
    const data = Promise.all([
      fetch(url(page.pdf ?? page.image), options),
      fetchLessonJsonResponse(url(page.metadata), options),
    ])
      .then(async ([asset, metadata]) => {
        if (
          !asset.ok ||
          !metadata.ok ||
          Number(asset.headers.get("content-length")) > maxPageBytes
        )
          throw new Error("Page unavailable");
        const [bytes, value] = await Promise.all([
          asset.arrayBuffer(),
          metadata.json(),
        ]);
        if (!bytes.byteLength || bytes.byteLength > maxPageBytes)
          throw new Error("Invalid page size");
        const result = {
          bytes,
          contentType: asset.headers.get("content-type") ?? "",
          metadata: readMetadata(value, this.manifest, page),
        };
        const transfer = this.transfers.get(index);
        if (transfer?.abort === abort) transfer.ready = true;
        return result;
      })
      .catch((error: unknown) => {
        if (this.transfers.get(index)?.abort === abort)
          this.transfers.delete(index);
        throw error;
      })
      .finally(() => window.clearTimeout(timer));
    this.transfers.set(index, { abort, data, ready: false });
    return data;
  }
}
