import react from "@vitejs/plugin-react";
import { execFile } from "node:child_process";
import {
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
} from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { defineConfig, type Plugin } from "vite";

const execFileAsync = promisify(execFile);
const demoRoot = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = resolve(demoRoot, "../..");
const downloadsDir =
  process.env.RE1_DOWNLOADS_DIR ?? "D:\\Downloads\\Reading Explorer 3ed 1";
const localRe1Images = join(repoRoot, ".local", "reading-explorer-1", "images");
const localRe1V7 = join(
  repoRoot,
  ".local",
  "reading-explorer-1",
  "lesson-content",
  "reading-explorer-1",
  "v7",
);
const cachedPagesDir = join(repoRoot, ".local", "pedagogy-demo", "pages");

function isSafeRegularFileUnder(filePath: string, rootDir: string): boolean {
  try {
    if (!existsSync(filePath) || !existsSync(rootDir)) return false;
    const lst = lstatSync(filePath);
    if (lst.isSymbolicLink() || !lst.isFile()) return false;
    const realTarget = realpathSync(filePath);
    const realRoot = realpathSync(rootDir);
    return realTarget.startsWith(realRoot + sep);
  } catch {
    return false;
  }
}
const MAX_RANGE_CHUNK_BYTES = 2 * 1024 * 1024;
const inflightExtractions = new Map<number, Promise<string | null>>();

function streamFileWithRange(
  req: IncomingMessage,
  res: ServerResponse,
  filePath: string,
  mimeType: string,
): void {
  const method = req.method ?? "GET";
  if (method !== "GET" && method !== "HEAD") {
    res.statusCode = 405;
    res.setHeader("Allow", "GET, HEAD");
    res.end();
    return;
  }

  const stat = statSync(filePath);
  const total = stat.size;
  const range = req.headers.range;
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", mimeType);
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (!range) {
    res.statusCode = 200;
    res.setHeader("Content-Length", total);
    if (method === "HEAD") {
      res.end();
      return;
    }
    const stream = createReadStream(filePath);
    res.on("close", () => stream.destroy());
    void pipeline(stream, res).catch(() => {
      stream.destroy();
    });
    return;
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match) {
    res.statusCode = 416;
    res.setHeader("Content-Range", `bytes */${total}`);
    res.end();
    return;
  }

  const start = match[1] ? Number.parseInt(match[1], 10) : 0;
  const requestedEnd = match[2]
    ? Number.parseInt(match[2], 10)
    : Math.min(start + MAX_RANGE_CHUNK_BYTES - 1, total - 1);
  const end = Math.min(requestedEnd, total - 1);

  if (
    Number.isNaN(start) ||
    Number.isNaN(end) ||
    start > end ||
    start >= total
  ) {
    res.statusCode = 416;
    res.setHeader("Content-Range", `bytes */${total}`);
    res.end();
    return;
  }

  res.statusCode = 206;
  res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
  res.setHeader("Content-Length", end - start + 1);
  if (method === "HEAD") {
    res.end();
    return;
  }

  const stream = createReadStream(filePath, { start, end });
  res.on("close", () => stream.destroy());
  void pipeline(stream, res).catch(() => {
    stream.destroy();
  });
}

async function tryExtractPageFromBookPdfAsync(
  pageNumber: number,
): Promise<string | null> {
  const bookPdf = join(
    downloadsDir,
    "Reading Explorer 1 (Third Edition) (Paul Macintyre, David Bohlke).pdf",
  );
  if (!existsSync(bookPdf)) return null;
  mkdirSync(cachedPagesDir, { recursive: true });
  const targetJpg = join(
    cachedPagesDir,
    `page-${String(pageNumber - 1).padStart(3, "0")}.jpg`,
  );
  if (existsSync(targetJpg)) return targetJpg;

  const existingJob = inflightExtractions.get(pageNumber);
  if (existingJob) return existingJob;

  const venvPy = join(repoRoot, ".venv", "Scripts", "python.exe");
  const pythonCmd = existsSync(venvPy) ? venvPy : "python";
  const tempPath = `${targetJpg}.${process.pid}.${Date.now()}.tmp`;

  const job = (async () => {
    try {
      await execFileAsync(
        pythonCmd,
        [
          "-c",
          "import sys; from pypdf import PdfReader; r=PdfReader(sys.argv[1]); imgs=r.pages[int(sys.argv[2])].images; open(sys.argv[3],'wb').write(imgs[0].data)",
          bookPdf,
          String(pageNumber - 1),
          tempPath,
        ],
        { timeout: 8000 },
      );
      if (existsSync(tempPath)) {
        renameSync(tempPath, targetJpg);
      }
      return existsSync(targetJpg) ? targetJpg : null;
    } catch {
      try {
        if (existsSync(tempPath)) unlinkSync(tempPath);
      } catch {
        // Ignore cleanup race
      }
      return null;
    } finally {
      inflightExtractions.delete(pageNumber);
    }
  })();

  inflightExtractions.set(pageNumber, job);
  return job;
}

function buildFallbackPageSvg(pageNumber: number): string {
  const safePage = Math.max(1, Math.min(176, Math.trunc(pageNumber)));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1720" height="2200" viewBox="0 0 1720 2200" role="img" aria-label="Reading Explorer 1 Page ${safePage}">
    <rect width="1720" height="2200" fill="#f7f4ea"/>
    <rect x="72" y="72" width="1576" height="2056" rx="20" fill="#ffffff" stroke="#d8dfd4" stroke-width="4"/>
    <rect x="72" y="72" width="1576" height="160" rx="20" fill="#08493d"/>
    <text x="140" y="168" fill="#facc15" font-family="Segoe UI, sans-serif" font-size="44" font-weight="700">READING EXPLORER 1 · SYNTHETIC WIREFRAME PAGE ${safePage} (1720×2200)</text>
    <rect x="160" y="340" width="700" height="720" rx="14" fill="#f3f7f4" stroke="#cbd9d1" stroke-dasharray="10 8"/>
    <rect x="920" y="340" width="660" height="1460" rx="14" fill="#f3f7f4" stroke="#cbd9d1" stroke-dasharray="10 8"/>
    <rect x="160" y="1120" width="700" height="820" rx="14" fill="#eef4f0" stroke="#b9ccc1"/>
    <text x="510" y="1520" text-anchor="middle" fill="#08493d" font-family="Segoe UI, sans-serif" font-size="30" font-weight="600">Pre-Authored [0,1]^4 Spatial Controls Active</text>
  </svg>`;
}

function safeDecodeSegment(rawSegment: string): string | null {
  try {
    return decodeURIComponent(rawSegment);
  } catch {
    return null;
  }
}

function attachMiddleware(middlewares: {
  use: (
    fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void,
  ) => void;
}) {
  middlewares.use((req, res, next) => {
    const rawUrl = req.url?.split("?")[0] ?? "";
    if (!rawUrl.startsWith("/api/re1/")) {
      next();
      return;
    }

    if (rawUrl === "/api/re1/status") {
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.statusCode = 405;
        res.setHeader("Allow", "GET, HEAD");
        res.end();
        return;
      }
      const audioDir = join(downloadsDir, "Reading Explorer 3ed 1 Audio");
      const videoDir = join(downloadsDir, "Reading Explorer 3ed 1 Video");
      const bookPdf = join(
        downloadsDir,
        "Reading Explorer 1 (Third Edition) (Paul Macintyre, David Bohlke).pdf",
      );
      const keyPdf = join(downloadsDir, "Reading Explorer 3ed 1 KEY.pdf");
      const audioCount = existsSync(audioDir)
        ? readdirSync(audioDir).filter((f) => f.endsWith(".mp3")).length
        : 0;
      const videoCount = existsSync(videoDir)
        ? readdirSync(videoDir).filter((f) => f.endsWith(".mp4")).length
        : 0;
      const pageImagesAvailable =
        existsSync(localRe1Images) || existsSync(bookPdf);

      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.end(
        JSON.stringify({
          connected: existsSync(downloadsDir) || existsSync(localRe1Images),
          bookPdfAvailable: existsSync(bookPdf),
          teacherKeyAvailable: existsSync(keyPdf),
          pageImagesAvailable,
          audioCount,
          videoCount,
        }),
      );
      return;
    }

    const pageMatch = /^\/api\/re1\/page\/(\d{1,3})$/.exec(rawUrl);
    if (pageMatch) {
      const pageNum = Number.parseInt(pageMatch[1], 10);
      if (pageNum < 1 || pageNum > 176) {
        res.statusCode = 404;
        res.end("Invalid page number");
        return;
      }
      const padded = `page-${String(pageNum - 1).padStart(3, "0")}.jpg`;
      const preExtracted = join(localRe1Images, padded);
      const v7Candidate = join(
        localRe1V7,
        `p${String(pageNum).padStart(3, "0")}.jpg`,
      );

      void (async () => {
        const resolvedJpg = isSafeRegularFileUnder(preExtracted, localRe1Images)
          ? preExtracted
          : isSafeRegularFileUnder(v7Candidate, localRe1V7)
            ? v7Candidate
            : await tryExtractPageFromBookPdfAsync(pageNum);

        if (resolvedJpg && existsSync(resolvedJpg)) {
          streamFileWithRange(req, res, resolvedJpg, "image/jpeg");
          return;
        }

        res.statusCode = 200;
        res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
        res.setHeader(
          "Content-Security-Policy",
          "sandbox; default-src 'none'; style-src 'unsafe-inline'",
        );
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.end(buildFallbackPageSvg(pageNum));
      })();
      return;
    }

    if (rawUrl.startsWith("/api/re1/audio/")) {
      const decoded = safeDecodeSegment(rawUrl.slice("/api/re1/audio/".length));
      if (
        !decoded ||
        (!/^Unit \d{1,2} Reading \d{1,2}[AB]\.mp3$/.test(decoded) &&
          !/^reading-\d{2}[ab]\.mp3$/.test(decoded))
      ) {
        res.statusCode = 400;
        res.end("Rejected audio filename");
        return;
      }
      const v7AudioPath = join(localRe1V7, decoded);
      if (isSafeRegularFileUnder(v7AudioPath, localRe1V7)) {
        streamFileWithRange(req, res, v7AudioPath, "audio/mpeg");
        return;
      }
      const audioPath = join(
        downloadsDir,
        "Reading Explorer 3ed 1 Audio",
        decoded,
      );
      if (!existsSync(audioPath)) {
        res.statusCode = 404;
        res.end("Audio file not available locally");
        return;
      }
      streamFileWithRange(req, res, audioPath, "audio/mpeg");
      return;
    }

    if (rawUrl.startsWith("/api/re1/video/")) {
      const decoded = safeDecodeSegment(rawUrl.slice("/api/re1/video/".length));
      if (!decoded || !/^Unit \d{1,2} [A-Za-z0-9' -]+\.mp4$/.test(decoded)) {
        res.statusCode = 400;
        res.end("Rejected video filename");
        return;
      }
      const videoPath = join(
        downloadsDir,
        "Reading Explorer 3ed 1 Video",
        decoded,
      );
      if (!existsSync(videoPath)) {
        res.statusCode = 404;
        res.end("Video file not available locally");
        return;
      }
      streamFileWithRange(req, res, videoPath, "video/mp4");
      return;
    }

    res.statusCode = 404;
    res.end("Unknown RE1 endpoint");
  });
}

function re1LocalBridgePlugin(): Plugin {
  return {
    name: "re1-local-bridge",
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [react(), re1LocalBridgePlugin()],
});
