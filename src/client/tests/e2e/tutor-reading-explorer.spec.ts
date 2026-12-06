import { expect } from "@playwright/test";
import { createRoom, join, test } from "./classroomFixtures";

test("anchors Reading Explorer comprehension to the same reading section", async ({
  admin,
  browser,
  baseURL,
}) => {
  const version = Number(process.env.ILW_TEST_READING_EXPLORER);
  test.skip(
    !Number.isInteger(version) || version <= 0,
    "Use the private Reading Explorer package.",
  );
  const room = await createRoom(admin, "Reading context fixture");
  const settings = `/api/v1/workspaces/${room.workspaceId}`;
  const availability = await (await admin.get(settings + "/tutor")).json();
  const browserTutor = availability.options.includes("browser");
  expect(
    (
      await admin.put(settings + "/lesson", {
        data: { lessonId: "reading-explorer-1", version },
      })
    ).status(),
  ).toBe(204);
  expect(
    (
      await admin.put(settings + "/tutor", {
        data: { mode: browserTutor ? "browser" : "authored" },
      })
    ).status(),
  ).toBe(204);
  const context = await browser.newContext({ baseURL });
  try {
    const page = await context.newPage();
    const prompts: string[] = [];
    if (browserTutor) {
      await page.addInitScript(() =>
        localStorage.setItem("ilw.tutor.gemini", "fixture-reading-tutor-key"),
      );
      await page.route(
        "https://generativelanguage.googleapis.com/**",
        async (route) => {
          const headers = {
            "access-control-allow-origin": "*",
            "access-control-allow-methods": "POST, OPTIONS",
            "access-control-allow-headers": "content-type, x-goog-api-key",
          };
          if (route.request().method() === "OPTIONS") {
            await route.fulfill({ status: 204, headers });
            return;
          }
          prompts.push(route.request().postData() ?? "");
          await route.fulfill({
            headers,
            json: {
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          replyVi: "Thử tìm một chi tiết.",
                          nextStepVi: "Đọc lại phần nguồn.",
                          exampleEn: "",
                          takeaway: "",
                        }),
                      },
                    ],
                  },
                },
              ],
            },
          });
        },
      );
    }
    await page.goto(room.studentPath);
    await join({ page, context });
    await page
      .getByRole("combobox", { name: "Trang tài liệu" })
      .selectOption({ label: "10" });
    const answer = page.locator('[data-pdf-page="p010"]').getByRole("radio", {
      name: "Reading Comprehension A · 1 · a",
      exact: true,
    });
    await expect(answer).toBeEnabled();
    await answer.click();
    await page.getByRole("button", { name: "Tutor", exact: true }).click();
    const tutor = page.getByRole("dialog", { name: "Tutor", exact: true });
    await expect(tutor.getByText(/Unit 1.*Reading 1A/)).toBeVisible();
    await expect(tutor.getByText(/Câu p010-a-q01/)).toBeVisible();
    const reader = page.locator("[data-document-scroll]");
    const [paper, panel] = await Promise.all([
      reader.boundingBox(),
      tutor.boundingBox(),
    ]);
    expect(paper && panel && paper.x + paper.width <= panel.x + 1).toBeTruthy();
    await tutor.getByText("Xem nhanh phần đọc").click();
    const excerpt = tutor.locator('details [lang="en"]').first();
    await expect(excerpt).toBeVisible();
    if (browserTutor) {
      await expect(
        page.getByRole("complementary", { name: "Gợi ý tự học" }),
      ).toBeHidden();
      await tutor
        .getByRole("button", { name: "Hỏi Tutor AI" })
        .click({ timeout: 6000 });
      await expect(tutor.getByText("Thử tìm một chi tiết.")).toBeVisible();
      expect(prompts).toHaveLength(1);
      const prompt = JSON.parse(prompts[0]);
      expect(prompt.contents[0].parts[0].text).toContain(
        await excerpt.innerText(),
      );
      expect(prompt.contents[0].parts[0].text).toContain("Reading 1A");
      expect(prompts[0]).not.toContain(room.workspaceId);
    }
    await tutor.getByRole("button", { name: "Mở trang nguồn 1" }).click();
    await expect(page.locator('[data-pdf-page="p009"]')).toBeVisible();
  } finally {
    await context.close();
  }
});

test("keeps Tutor answers tied to a saved solo check and carries progress to the teacher", async ({
  browser,
  baseURL,
  admin,
}) => {
  const links = await createRoom(admin);
  const settings = `/api/v1/workspaces/${links.workspaceId}/tutor`;
  const available = await admin.get(settings);
  expect(available.ok()).toBe(true);
  expect((await available.json()).mode).toBe("authored");
  expect(
    (await admin.put(settings, { data: { mode: "invalid" } })).status(),
  ).toBe(400);
  expect(
    (
      await admin.put(`/api/v1/workspaces/${links.workspaceId}/lesson`, {
        data: { lessonId: "lesson-surfaces", version: 1 },
      })
    ).status(),
  ).toBe(204);
  const contexts = await Promise.all([
    browser.newContext({ baseURL }),
    browser.newContext({ baseURL }),
  ]);
  try {
    const student = await contexts[0].newPage();
    const teacher = await contexts[1].newPage();
    await student.goto(links.studentPath);
    await join({ page: student, context: contexts[0] });
    await student
      .getByRole("combobox", { name: "Trang tài liệu" })
      .selectOption("1");
    const launcher = student.getByRole("button", {
      name: "Tutor",
      exact: true,
    });
    await launcher.click();
    const panel = student.getByRole("dialog", { name: "Tutor", exact: true });
    const scenario = panel.getByRole("combobox", { name: "Em muốn học gì?" });
    await scenario.selectOption("vocabulary");
    await panel.getByRole("button", { name: "corner", exact: true }).click();
    await expect(
      panel.getByText("The chair is in the corner of the room."),
    ).toBeVisible();
    await panel.getByRole("button", { name: "Lưu vào sổ ôn" }).click();
    await expect(panel.getByText("Đã lưu vào sổ ôn.")).toBeVisible();
    await scenario.selectOption("spaced");
    await expect(panel.getByText("Hôm nay chưa có thẻ đến hạn.")).toBeVisible();
    await scenario.selectOption("review");
    await expect(
      panel.getByRole("button", { name: "Xem đáp án" }),
    ).toBeDisabled();
    await expect(panel.getByText(/Hãy điền đủ ô/)).toBeVisible();
    await panel.getByRole("button", { name: "Đóng", exact: true }).click();

    const answer = student.locator("[data-field-id=raster-answer]");
    await answer.fill("I see a sign.");
    await answer.press("Tab");
    const check = student.getByRole("button", {
      name: "Kiểm tra · Picture practice",
    });
    await expect(check).toBeEnabled();
    await check.click();
    await expect(check).toContainText("GV");
    await check.click();
    await expect(check).toBeEnabled();
    await launcher.click();
    await scenario.selectOption("review");
    await panel.getByRole("button", { name: "Xem đáp án" }).click();
    await expect(panel.getByText("Describe one visible detail.")).toBeVisible();
    await panel
      .getByRole("button", { name: "The book is on the desk." })
      .click();
    await expect(panel.getByText(/Đúng.*on the desk/)).toBeVisible();

    await panel.getByRole("button", { name: "Đóng", exact: true }).click();
    await answer.fill("I see a sign above the door.");
    await answer.press("Tab");
    await expect(check).toBeEnabled();
    await launcher.click();
    await scenario.selectOption("review");
    await expect(
      panel.getByRole("button", { name: "Xem đáp án" }),
    ).toBeDisabled();
    await expect(panel.getByText(/Hãy điền đủ ô/)).toBeVisible();
    await expect(panel.getByText("Describe one visible detail.")).toHaveCount(
      0,
    );
    expect(
      (await admin.put(settings, { data: { mode: "off" } })).status(),
    ).toBe(204);
    await expect(panel).toBeHidden();
    await expect(launcher).toBeHidden();
    expect(
      (await admin.put(settings, { data: { mode: "authored" } })).status(),
    ).toBe(204);
    await launcher.click();
    await expect(panel).toBeVisible();

    await teacher.goto(links.teacherPath);
    await join({ page: teacher, context: contexts[1] });
    await expect(panel).toBeHidden();
    await teacher
      .getByRole("combobox", { name: "Trang tài liệu" })
      .selectOption("1");
    await teacher.getByRole("button", { name: "Tiến độ tự học" }).click();
    const handoff = teacher.getByRole("dialog", { name: "Tiến độ tự học" });
    await expect(handoff.getByText("p002 · practice · 1 lượt")).toBeVisible();
    await expect(handoff.getByText("1/1", { exact: true })).toBeVisible();
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("keeps a Tutor key on the device and falls back across synthetic Gemini responses", async ({
  browser,
  baseURL,
  admin,
}) => {
  const links = await createRoom(admin);
  const settings = `/api/v1/workspaces/${links.workspaceId}/tutor`;
  const availability = await (await admin.get(settings)).json();
  test.skip(
    !availability.options.includes("browser"),
    "Requires a synthetic deployment with browser Tutor enabled.",
  );
  expect(
    (await admin.put(settings, { data: { mode: "browser" } })).status(),
  ).toBe(204);
  expect(
    (
      await admin.put(`/api/v1/workspaces/${links.workspaceId}/lesson`, {
        data: { lessonId: "lesson-surfaces", version: 1 },
      })
    ).status(),
  ).toBe(204);
  const context = await browser.newContext({ baseURL });
  try {
    const page = await context.newPage();
    const key = "fixture-browser-tutor-key";
    const providerCalls: string[] = [];
    let catalogCalls = 0;
    const signaling: string[] = [];
    page.on("websocket", (socket) =>
      socket.on("framesent", ({ payload }) => signaling.push(String(payload))),
    );
    await page.route(
      "https://generativelanguage.googleapis.com/**",
      async (route) => {
        const request = route.request();
        const headers = {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": "content-type, x-goog-api-key",
        };
        if (request.method() === "OPTIONS") {
          await route.fulfill({ status: 204, headers });
          return;
        }
        expect(request.headers()["x-goog-api-key"]).toBe(key);
        expect(request.url()).not.toContain(key);
        if (request.method() === "GET") {
          catalogCalls++;
          await route.fulfill({
            headers,
            json: {
              models: [
                {
                  name: "models/gemini-4-hydrogen",
                  displayName: "Gemini 4 Hydrogen",
                  supportedGenerationMethods: ["generateContent"],
                },
                {
                  name: "models/gemini-3.8-flash",
                  displayName: "Gemini 3.8 Flash",
                  supportedGenerationMethods: ["generateContent"],
                },
                {
                  name: "models/gemini-3.5-flash-lite",
                  displayName: "Gemini 3.5 Flash-Lite",
                  supportedGenerationMethods: ["generateContent"],
                },
                {
                  name: "models/gemini-3.1-flash-lite",
                  displayName: "Older Flash-Lite",
                  supportedGenerationMethods: ["generateContent"],
                },
                {
                  name: "models/gemini-2.5-flash-lite",
                  displayName: "Legacy Flash-Lite",
                  supportedGenerationMethods: ["generateContent"],
                },
              ],
            },
          });
          return;
        }
        expect(request.postData()).not.toContain(links.workspaceId);
        expect(request.postData()).not.toContain("student1");
        providerCalls.push(request.url());
        if (providerCalls.length === 1) {
          await route.fulfill({ status: 429, headers, json: {} });
          return;
        }
        await route.fulfill({
          headers,
          json: {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        replyVi: "Chỉ ra một chi tiết em thấy.",
                        exampleEn: "The bird is above the window.",
                        nextStepVi: "Thử một câu khác.",
                        takeaway: "",
                      }),
                    },
                  ],
                },
              },
            ],
          },
        });
      },
    );
    await page.goto(links.studentPath);
    await join({ page, context });
    await page
      .getByRole("combobox", { name: "Trang tài liệu" })
      .selectOption("1");
    await page.getByRole("button", { name: "Tutor", exact: true }).click();
    const panel = page.getByRole("dialog", { name: "Tutor", exact: true });
    await panel.getByRole("button", { name: "Thiết lập Tutor AI" }).click();
    const options = page.getByRole("dialog", { name: "Cài đặt lớp học" });
    const keyInput = options.getByLabel("Khóa API Gemini");
    await expect(keyInput).toHaveAttribute("type", "text");
    await keyInput.fill(key);
    await options.getByRole("button", { name: "Kiểm tra và lưu" }).click();
    await expect(
      options.getByText("Đã lưu khóa trên thiết bị này."),
    ).toBeVisible();
    expect(catalogCalls).toBe(1);
    expect(providerCalls).toHaveLength(0);
    await expect(
      options.getByRole("list", { name: "Thứ tự mô hình Gemini" }),
    ).toBeVisible();
    await expect(keyInput).toHaveValue(key);
    expect(
      await page.evaluate(() => localStorage.getItem("ilw.tutor.gemini")),
    ).toBe(key);
    await page.keyboard.press("Escape");
    await expect(options).toHaveCount(0);
    await panel.getByRole("button", { name: "Hỏi Tutor AI" }).click();
    await expect(panel.getByText("Chỉ ra một chi tiết em thấy.")).toBeVisible();
    expect(providerCalls).toHaveLength(2);
    expect(providerCalls[0]).not.toBe(providerCalls[1]);
    const fallback = providerCalls[1].split("/").at(-1)!.split(":")[0];
    await expect(panel.getByLabel("Mô hình vừa trả lời")).toHaveText(fallback);
    await panel.getByRole("button", { name: "Hỏi Tutor AI" }).click();
    await expect(panel.getByText("Chỉ ra một chi tiết em thấy.")).toBeVisible();
    expect(providerCalls).toHaveLength(3);
    expect(providerCalls[2]).toBe(providerCalls[1]);
    expect(signaling.some((frame) => frame.includes("PrepareTutor"))).toBe(
      true,
    );
    expect(signaling.every((frame) => !frame.includes(key))).toBe(true);
    await page.getByRole("button", { name: "Cài đặt lớp học" }).click();
    await expect(keyInput).toHaveValue(key);
    await options
      .getByRole("button", { name: "Xóa khóa khỏi thiết bị" })
      .click();
    await expect(keyInput).toHaveValue("");
    expect(
      await page.evaluate(() => localStorage.getItem("ilw.tutor.gemini")),
    ).toBeNull();
    expect(
      (await admin.put(settings, { data: { mode: "authored" } })).status(),
    ).toBe(204);
    await expect(
      options.getByText("Lớp chưa bật kết nối Gemini."),
    ).toBeVisible();
    await keyInput.fill(key);
    await options.getByRole("button", { name: "Lưu trên thiết bị" }).click();
    await expect(
      options.getByText("Đã lưu khóa trên thiết bị này."),
    ).toBeVisible();
    await expect(keyInput).toHaveValue(key);
    expect(providerCalls).toHaveLength(3);
  } finally {
    await context.close();
  }
});
