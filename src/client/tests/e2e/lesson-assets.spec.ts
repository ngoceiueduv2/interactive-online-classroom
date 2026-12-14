import { expect } from "@playwright/test";
import { createRoom, join, test } from "./classroomFixtures";

const root = "/lessons/lesson-001/v1/";

test("blocks anonymous lesson JSON while keeping static media immutable and admin reads working", async ({
  request,
  admin,
}) => {
  // Anonymous requests to authored lesson JSON must be rejected.
  expect((await request.get(root + "manifest.json")).status()).toBe(401);
  expect((await request.get(root + "page-001.json")).status()).toBe(401);

  // Authenticated admin can still read JSON for operations with conditional ETag support.
  const manifest = await admin.get(root + "manifest.json");
  expect(manifest.status()).toBe(200);
  expect(manifest.headers()["content-type"]).toContain("application/json");
  expect(manifest.headers()["cache-control"]).toContain("private");
  const entityTag = manifest.headers().etag;
  expect(entityTag).toBeTruthy();
  const unchanged = await admin.get(root + "manifest.json", {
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
    // Heavy static PDF stays public immutable with Range support.
    const [pdf, metadata] = await Promise.all([
      request.get(root + page.pdf, { headers: { Range: "bytes=0-4" } }),
      admin.get(root + page.metadata),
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

test("encrypts lesson JSON per classroom session, enforces course scope, and refreshes on new bindings", async ({
  browser,
  baseURL,
  request,
  admin,
}) => {
  const room = await createRoom(admin, "Protected lesson JSON");
  expect(
    (
      await admin.put(`/api/v1/workspaces/${room.workspaceId}/lesson`, {
        data: { lessonId: "lesson-001", version: 1 },
      })
    ).status(),
  ).toBe(204);

  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();

  try {
    await page.goto(room.studentPath);
    const firstManifestPromise = page.waitForResponse((response) =>
      response.url().endsWith("/lessons/lesson-001/v1/manifest.json"),
    );
    await join({ context, page });
    const firstManifestResp = await firstManifestPromise;
    const capturedTicket =
      firstManifestResp.request().headers()["x-lesson-ticket"] ?? "";
    const manifestContentType =
      firstManifestResp.headers()["content-type"] ?? "";
    const manifestCacheControl =
      firstManifestResp.headers()["cache-control"] ?? "";
    const manifestEnvelope = await firstManifestResp.body();
    await expect(page.locator("[data-pdf-page=p001]")).toBeVisible({
      timeout: 15_000,
    });

    // Verify wire response was encrypted ILW1 binary, not plaintext JSON.
    expect(capturedTicket.length).toBeGreaterThan(20);
    expect(manifestContentType).toContain("application/octet-stream");
    expect(manifestCacheControl).toContain("private");
    expect(manifestCacheControl).toContain("no-store");
    expect(manifestEnvelope.subarray(0, 4).toString("ascii")).toBe("ILW1");
    expect(() => JSON.parse(manifestEnvelope.toString("utf8"))).toThrow();

    // Ticket bound only to lesson-001 cannot read lesson-002 (cross-course block).
    const crossCourse = await request.get(
      "/lessons/lesson-002/v1/manifest.json",
      {
        headers: { "X-Lesson-Ticket": capturedTicket },
      },
    );
    expect(crossCourse.status()).toBe(403);

    // Tampered ticket must be rejected with 401.
    const tampered =
      capturedTicket.slice(0, -1) + (capturedTicket.endsWith("A") ? "B" : "A");
    const invalidTicket = await request.get(root + "manifest.json", {
      headers: { "X-Lesson-Ticket": tampered },
    });
    expect(invalidTicket.status()).toBe(401);

    // Assigning lesson-002 mid-session allows opening it cleanly with encrypted JSON after reload.
    expect(
      (
        await admin.post(`/api/v1/workspaces/${room.workspaceId}/documents`, {
          data: { lessonId: "lesson-002", version: 1 },
        })
      ).status(),
    ).toBe(204);
    await page.reload();
    const bookPicker = page.getByRole("combobox", { name: "Tài liệu của lớp" });
    await expect(bookPicker).toBeVisible({ timeout: 15_000 });
    const secondManifestPromise = page.waitForResponse((response) =>
      response.url().endsWith("/lessons/lesson-002/v1/manifest.json"),
    );
    await bookPicker.selectOption({ label: "Synthetic practice sheet · v1" });
    const secondManifestEnvelope = await (await secondManifestPromise).body();
    await expect(
      page.getByRole("combobox", { name: "Trang tài liệu" }),
    ).toContainText("1 / 1", { timeout: 15_000 });
    expect(secondManifestEnvelope.subarray(0, 4).toString("ascii")).toBe(
      "ILW1",
    );
  } finally {
    await context.close();
  }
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
