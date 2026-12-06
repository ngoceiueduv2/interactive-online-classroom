import { expect, test } from "@playwright/test";

test("Adaptive Reading Desk orchestrates sentence-anchored GEAR_2, Seriousness Gate, Friction Downshift, and 2-pole GEAR_3B", async ({
  page,
}) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", {
      name: /Scripted Adaptive Pedagogy · Reading Explorer 1/i,
    }),
  ).toBeVisible();

  // Expert drawer is closed by default so student desk stays clean on 1366x768
  await expect(page.getByTestId("expert-drawer-panel")).toHaveCount(0);

  // 1. Click 'intelligent' in Paragraph A -> GEAR_2 + clue highlight
  await page.getByTestId("word-A-intelligent").first().click();
  const card = page.getByTestId("anchored-lexical-card");
  await expect(card).toHaveAttribute("data-gear", "GEAR_2_GUIDED_DISCOVERY");
  await expect(page.getByTestId("highlighted-clue-span")).toContainText(
    "able to think, understand, and learn things quickly",
  );

  // 2. Test Seriousness Gate rushed click (<650ms) -> gentle fallback hint without unlocking meaning
  await page.getByTestId("simulate-rushed-click").click();
  await expect(page.getByTestId("seriousness-nudge")).toBeVisible();
  await expect(page.getByTestId("unlocked-meaning-box")).toHaveCount(0);

  // 3. Select correct option -> meaning unlocks
  await page.getByTestId("guess-option-1").click();
  await expect(page.getByTestId("unlocked-meaning-box")).toContainText(
    "thông minh",
  );

  // 4. Click 'alike' in same Paragraph A -> Cognitive Friction Budget downshifts to GEAR_1!
  await page.getByTestId("word-A-alike").click();
  await expect(card).toHaveAttribute("data-gear", "GEAR_1_INSTANT_FLOW");
  await expect(page.getByTestId("downshift-banner")).toContainText(
    "Bảo vệ mạch đọc mượt",
  );

  // 5. Re-click 'intelligent' in Paragraph C -> GEAR_3B 2-pole interactive recall + Mnemonic Lock!
  await page.getByTestId("word-C-intelligent").click();
  await expect(card).toHaveAttribute("data-gear", "GEAR_3B_MNEMONIC_LOCK");
  await page.getByTestId("polarity-option-0").click();
  await expect(page.getByTestId("mnemonic-box")).toContainText(
    "Artificial Intelligence",
  );

  // 6. Verify 'intelligent' is pinned as Priority #1 in End-of-Lesson 3 Golden Pieces
  await expect(page.getByTestId("golden-item-intelligent")).toContainText(
    "Ưu tiên #1",
  );
});

test("Progressive Rescue Ladder (Step 1 -> Step 2 -> AI-2 Parallel Drill), 45s Warmup, GEAR_3A, and RE1 Range Bridge", async ({
  page,
  request,
}) => {
  await page.goto("/");

  // Verify RE1 bridge status, HEAD support & bounded Range response
  const statusRes = await request.get("/api/re1/status");
  expect(statusRes.ok()).toBeTruthy();
  const statusJson = (await statusRes.json()) as {
    audioCount: number;
    pageImagesAvailable: boolean;
  };

  const pageRes = await request.get("/api/re1/page/14");
  expect(pageRes.ok()).toBeTruthy();

  if (statusJson.audioCount > 0) {
    const rangeRes = await request.get(
      "/api/re1/audio/Unit%201%20Reading%201B.mp3",
      {
        headers: { Range: "bytes=0-1023" },
      },
    );
    expect(rangeRes.status()).toBe(206);
  }

  // Switch to Session 2 Persona (studied 1A -> entering 1B)
  await page.getByTestId("persona-select").selectOption("continuing-1b");

  // 1. 45s Pre-Session Active Recall Warmup appears with 'assist'
  await expect(page.getByTestId("pre-session-warmup")).toBeVisible();
  await page.getByTestId("warmup-input-assist").fill("assist");
  await page.getByTestId("warmup-check-assist").click();
  await expect(page.getByTestId("warmup-card-assist")).toContainText(
    "Nhớ chính xác",
  );

  // 2. Click 'alike' in Unit 1B Paragraph A -> GEAR_3A Cross-Lesson Episodic Recall!
  await page.getByTestId("word-A-alike").click();
  const card = page.getByTestId("anchored-lexical-card");
  await expect(card).toHaveAttribute("data-gear", "GEAR_3A_EPISODIC_RECALL");
  await page.getByTestId("episodic-rescue-btn").click();
  await expect(page.getByTestId("episodic-rescue-hint")).toBeVisible();
  await page.getByTestId("episodic-remembered-btn").click();
  await expect(page.getByTestId("unlocked-meaning-box")).toBeVisible();

  // 3. Progressive One-Button-At-A-Time Rescue Ladder on 1B-RC-Q3:
  // Wrong choice -> opens Step 2 button -> click Step 2 -> opens AI-2 parallel practice button -> renders interactive parallel drill!
  await expect(page.getByTestId("proactive-tip-1B-RC-Q3")).toBeVisible();
  await expect(page.getByTestId("step2-rescue-btn-1B-RC-Q3")).toHaveCount(0);
  await page.getByTestId("rc-choice-1B-RC-Q3-B").click();
  await expect(page.getByTestId("trap-diagnosis-1B-RC-Q3")).toContainText(
    "LEXICAL_TRAP_EXACT_WORDS",
  );
  await expect(page.getByTestId("highlighted-evidence-span")).toContainText(
    "In blue light",
  );

  await page.getByTestId("step2-rescue-btn-1B-RC-Q3").click();
  await expect(page.getByTestId("step2-rescue-box-1B-RC-Q3")).toContainText(
    "blue light",
  );

  await page.getByTestId("ai2-parallel-btn-1B-RC-Q3").click();
  await expect(page.getByTestId("ai2-parallel-box-1B-RC-Q3")).toContainText(
    "Ví dụ mở rộng dành riêng cho em",
  );
  await page.getByTestId("ai2-option-1B-RC-Q3-A").click();
  await expect(page.getByTestId("ai2-takeaway-1B-RC-Q3")).toBeVisible();
});

test("Auditor L1/Telex Guards, Teacher 1-1 Triage & Pin, Cumulative Index, and Critic Gate P8 Fault Lab", async ({
  page,
}) => {
  await page.goto("/");

  // Switch to Unit 4A to test L1 '*contact with' and Telex warning on 'search' / 'contact'
  await page.getByTestId("select-unit-4A").click();

  // 1. Test accidental Vietnamese Telex diacritic warning (non-punitive) on Slot #1 ('search')
  await page
    .getByTestId("transfer-input-search")
    .fill("I often sêarch for science videos.");
  await page.getByTestId("transfer-submit-search").click();
  await expect(page.getByTestId("transfer-feedback-search")).toContainText(
    "Telex/VNI",
  );

  // 2. Test Auditor deterministic L1 rule on 'search' missing 'for' ('*search science videos')
  await page
    .getByTestId("transfer-input-search")
    .fill("I often search videos after school.");
  await page.getByTestId("transfer-submit-search").click();
  await expect(page.getByTestId("transfer-feedback-search")).toContainText(
    "search FOR",
  );

  // 3. Submit clean collocation -> verified Mastery 3!
  await page
    .getByTestId("transfer-input-search")
    .fill("I often search for science videos at home.");
  await page.getByTestId("transfer-submit-search").click();
  await expect(page.getByTestId("transfer-feedback-search")).toContainText(
    "Tuyệt vời",
  );

  // 4. Check Teacher 1-1 Triage & Live Pin in Memory Inspector (011_adaptive_pedagogy.sql)
  await page.getByTestId("tab-memory").click();
  await expect(page.getByTestId("memory-inspector-view")).toContainText(
    "011_adaptive_pedagogy.sql",
  );
  await expect(page.getByTestId("memory-inspector-view")).toContainText(
    "3 · Chủ động đặt câu",
  );
  await page.getByTestId("teacher-pin-contact").click();
  await page.getByTestId("tab-desk").click();
  await expect(page.getByTestId("warmup-card-contact")).toContainText(
    "Thầy/cô ghim từ lớp 1–1",
  );

  // 5. Check Full-Book Cumulative Index (24 readings, 240 target words)
  await page.getByTestId("tab-index").click();
  await expect(page.getByTestId("cumulative-index-view")).toContainText(
    "24 bài đọc · 240 từ mục tiêu",
  );
  await page.getByTestId("cumulative-search-input").fill("4A");
  await expect(page.getByTestId("cumulative-index-view")).toContainText(
    "Life Beyond Earth?",
  );

  // 6. Check Auditor & Critic Gate Lab P1..P8 fault injection
  await page.getByTestId("tab-critic").click();
  await expect(page.getByTestId("critic-pass-banner")).toBeVisible();
  await page.getByTestId("fault-regex-p8").click();
  await expect(page.getByTestId("critic-fail-list")).toContainText(
    "REGEX_AND_DRILL_SAFETY",
  );
});
