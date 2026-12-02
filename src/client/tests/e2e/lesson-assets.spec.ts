import { expect, test } from "@playwright/test";

const root = "/lessons/lesson-001/v1/";

test("serves immutable single-page lesson assets and conditional reads", async ({
  request,
}) => {
  const manifest = await request.get(root + "manifest.json");
  expect(manifest.status()).toBe(200);
  expect(manifest.headers()["content-type"]).toContain("application/json");
  expect(manifest.headers()["cache-control"]).toContain("immutable");
  const entityTag = manifest.headers().etag;
  expect(entityTag).toBeTruthy();
  const unchanged = await request.get(root + "manifest.json", {
    headers: { "If-None-Match": entityTag },
  });
  expect(unchanged.status()).toBe(304);
  expect((await unchanged.body()).length).toBe(0);
  const lesson = (await manifest.json()) as {
    lessonId: string;
    version: number;
    pages: { id: string; metadata: string; pdf: string }[];
  };
  expect(lesson.pages.map((page) => page.id)).toEqual(["p001", "p002", "p003"]);
  expect(lesson.version).toBe(1);
  for (const page of lesson.pages) {
    const [pdf, metadata] = await Promise.all([
      request.get(root + page.pdf, { headers: { Range: "bytes=0-4" } }),
      request.get(root + page.metadata),
    ]);
    expect(pdf.status()).toBe(206);
    expect(pdf.headers()["content-type"]).toBe("application/pdf");
    expect(pdf.headers()["cache-control"]).toContain("immutable");
    expect(pdf.headers()["content-range"]).toMatch(/^bytes 0-4\//);
    expect((await pdf.body()).toString()).toBe("%PDF-");
    expect(metadata.status()).toBe(200);
    expect(await metadata.json()).toMatchObject({
      lessonId: lesson.lessonId,
      version: lesson.version,
      pageId: page.id,
    });
  }
  const head = await request.head(root + lesson.pages[0].pdf);
  expect(head.status()).toBe(200);
  expect(Number(head.headers()["content-length"])).toBeGreaterThan(5);
  expect((await head.body()).length).toBe(0);

  const imageRoot = "/lessons/lesson-surfaces/v1/";
  const [png, svg] = await Promise.all([
    request.head(imageRoot + "page-002.png"),
    request.get(imageRoot + "page-003.svg"),
  ]);
  expect(png.status()).toBe(200);
  expect(png.headers()["content-type"]).toBe("image/png");
  expect(svg.status()).toBe(200);
  expect(svg.headers()["content-type"]).toBe("image/svg+xml");
  expect(svg.headers()["x-content-type-options"]).toBe("nosniff");
  expect(svg.headers()["content-security-policy"]).toContain(
    "sandbox; default-src 'none'",
  );
});

test("does not resolve unknown or unsafe paths in lesson content", async ({
  request,
}) => {
  for (const path of [
    "/lessons/",
    "/lessons/lesson-001/v2/manifest.json",
    "/lessons/lesson-001/1/manifest.json",
    root + "lesson-001.pdf",
    root + "other.txt",
    root + "..%2fmanifest.json",
    root + "folder%5cpage-001.pdf",
    root + "page-001.pdf/extra",
  ]) {
    expect((await request.get(path)).status()).toBe(404);
  }
});
