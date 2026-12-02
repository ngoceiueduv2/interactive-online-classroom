import type { PDFWorker, PDFDocumentLoadingTask, RenderTask } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { readMetadata, type Manifest, type PageMetadata } from "./contracts";

const maxPixels = 8_000_000;
const maxPageBytes = 16 * 1024 * 1024;

type PageData = { bytes: ArrayBuffer; metadata: PageMetadata };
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
  canvas: HTMLCanvasElement;
  metadata: PageMetadata;
};

export class PdfPages {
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
        const scale =
          Math.min(width / natural.width, height / natural.height) * zoom;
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
        this.trim(canvas.width * canvas.height);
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
        const frame = {
          index,
          key,
          width: viewport.width,
          height: viewport.height,
          canvas,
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
    container.replaceChildren(frame.canvas);
    this.shown = frame;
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
    for (const frame of this.frames.values())
      frame.canvas.width = frame.canvas.height = 0;
    this.frames.clear();
    void this.work.finally(() => this.worker?.destroy());
  }

  private trim(incoming: number) {
    let total = incoming;
    for (const { canvas } of this.frames.values())
      total += canvas.width * canvas.height;
    for (const [key, frame] of this.frames) {
      if (total <= maxPixels && this.frames.size < 3) break;
      if (frame === this.shown) continue;
      total -= frame.canvas.width * frame.canvas.height;
      frame.canvas.width = frame.canvas.height = 0;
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
    const options = { signal: abort.signal, priority };
    const data = Promise.all([
      fetch(url(page.pdf), options),
      fetch(url(page.metadata), options),
    ])
      .then(async ([pdf, metadata]) => {
        if (
          !pdf.ok ||
          !metadata.ok ||
          Number(pdf.headers.get("content-length")) > maxPageBytes
        )
          throw new Error("Page unavailable");
        const [bytes, value] = await Promise.all([
          pdf.arrayBuffer(),
          metadata.json(),
        ]);
        if (!bytes.byteLength || bytes.byteLength > maxPageBytes)
          throw new Error("Invalid PDF size");
        const result = {
          bytes,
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
      });
    this.transfers.set(index, { abort, data, ready: false });
    return data;
  }
}
