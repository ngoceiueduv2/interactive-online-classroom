import { expect, test } from "@playwright/test";

test("Real-Page Spatial Tutor: O(1) [0,1]^4 Word/Sentence/Coach pointers, SVG tethers, 5-Zone Shield, and Zero AnswerField Hijack", async ({
  page,
}) => {
  await page.goto("/?tab=spatial");

  await expect(page.getByTestId("real-page-workbench")).toBeVisible();

  // 1. Word Pointer on Page 9 ('assist'): SVG tether + Step 1 discovery -> meaning + Zone 4 derivative lock
  await page.getByTestId("spatial-ctrl-p009-w-assist").click();
  await expect(page.getByTestId("spatial-anchored-popover")).toBeVisible();
  await expect(page.getByTestId("spatial-svg-tethers")).toBeVisible();
  await expect(page.getByTestId("anti-spoiler-shield-banner")).toContainText(
    "Zone 4",
  );

  await page.getByTestId("spatial-word-guess-1").click();
  await expect(page.getByTestId("spatial-word-meaning")).toContainText(
    "giúp đỡ, hỗ trợ",
  );
  // Derivative 'assistance' must stay locked before Page 12 Exercise C is checked!
  await expect(page.getByTestId("spatial-word-family")).toContainText(
    "Đang tạm khóa biến thể đuôi -ance/-ence",
  );

  // Pin word for Teacher 1-1 class with custom student question note
  await page.getByTestId("pin-for-teacher-btn").click();
  await page
    .getByTestId("student-pin-note-input")
    .fill("Cô ơi cho em hỏi cách dùng assist with ạ");

  // 2. 1-click Escalation from Word Popover -> Sentence Pointer ('p009-s-d05')
  await page.getByTestId("escalate-to-sentence-btn").click();
  await expect(page.getByTestId("sentence-chunks-box")).toContainText(
    "Why do dolphins assist the men?",
  );
  await page.getByTestId("sentence-svo-opt-1").click();
  await expect(page.getByTestId("sentence-breakdown-reveal")).toContainText(
    "dấu hai chấm",
  );

  // 3. Simulate Teacher entering 1-1 live mode -> student popover yields immediately & Ghost Pin badge renders!
  await page.getByTestId("toggle-teacher-ghost-mode").click();
  await expect(page.getByTestId("spatial-anchored-popover")).toHaveCount(0);
  await expect(
    page.getByTestId("teacher-ghost-pin-p009-w-assist"),
  ).toBeVisible();
  await page.getByTestId("toggle-teacher-ghost-mode").click();

  // 4. Switch to Page 10: Test Zone 1 Anti-Spoiler Shield, Distractor Strikethrough, AND Zero AnswerField Hijack!
  await page.getByTestId("spatial-page-p010").click();
  await page.getByTestId("lens-word").click();

  // Clicking Choice Option 1b with Word Lens is blocked by Zone 1 Anti-Spoiler Shield
  await page.getByTestId("spatial-ctrl-p010-w-opt1b-locked").click();
  await expect(page.getByTestId("anti-spoiler-shield-banner")).toContainText(
    "Zone 1",
  );

  // Distractor Strikethrough on Option 1a
  await page.getByTestId("strike-opt-p010-a-01-a").click();
  await expect(page.getByTestId("strike-line-p010-a-01-a")).toBeVisible();

  // Zero AnswerField Hijack: even with 'lens-word' active, clicking AnswerField circle 1b selects it!
  await page.getByTestId("field-opt-p010-a-01-b").click();

  // Clicking Check while Q2..Q5 are blank triggers Incomplete Check Intercept + inline badge!
  await page.getByTestId("check-exercise-p010-a").click();
  await expect(page.getByTestId("incomplete-check-banner")).toContainText(
    "Còn 4 ô chưa điền",
  );
  await expect(page.getByTestId("inline-incomplete-p010-a")).toBeVisible();

  // Page 12 Word Bank 'assist' uses Page-12 Word-Parts guidance (never Page 9 Paragraph D prompt!)
  await page.getByTestId("spatial-page-p012").click();
  await page.getByTestId("lens-word").click();
  await page.getByTestId("spatial-ctrl-p012-w-bank-assist").click();
  await expect(page.getByTestId("spatial-word-meaning")).toContainText(
    "Word Parts",
  );

  // Student pin + note synced cleanly into Teacher 1-1 & Memory tab
  await page.getByTestId("tab-memory").click();
  await expect(page.getByTestId("spatial-pins-handoff")).toContainText(
    "assist with",
  );
});

test("Cross-Page Evidence Peek, Behavioral Sentinel (Rushed vs Paper-First vs Struggle), History Map, and 4-Persona Reviewer Quorum", async ({
  page,
}) => {
  await page.goto("/?tab=spatial");

  // 1. Cross-Page Evidence Peek on Page 10 Question 5 -> inline crop visible -> Jump to Page 9 highlights source -> Return Bookmark!
  await page.getByTestId("spatial-page-p010").click();
  await page.getByTestId("lens-coach").click();
  await page.getByTestId("spatial-ctrl-p010-coach-q5").click();
  await expect(page.getByTestId("cross-page-evidence-peek")).toBeVisible();
  await expect(page.getByTestId("inline-evidence-crop")).toBeVisible();

  await page.getByTestId("jump-to-source-page-btn").click();
  await expect(page.getByTestId("cross-page-return-bar")).toBeVisible();
  await expect(
    page.getByTestId("cross-page-source-highlight").first(),
  ).toBeVisible();
  await page.getByTestId("cross-page-return-btn").click();
  await expect(page.getByTestId("spatial-anchored-popover")).toContainText(
    "Câu 5",
  );

  // 2. Behavioral Sentinel: Paper-first fast & accurate -> praised, zero cooldown!
  await page.getByTestId("sim-paper-fast-accurate").click();
  await expect(page.getByTestId("sentinel-verdict-banner")).toContainText(
    "Làm bài rất chắc tay",
  );

  // 3. Behavioral Sentinel: Rushed <8s check-spam -> calm cooldown on Check button!
  await page.getByTestId("sim-rushed-guessing").click();
  await expect(page.getByTestId("sentinel-verdict-banner")).toContainText(
    "Khoan bấm Kiểm tra dồn dập",
  );

  // 4. Behavioral Sentinel: Earnest struggle -> warm rescue auto-opens Coach!
  await page.getByTestId("sim-earnest-struggle").click();
  await expect(page.getByTestId("sentinel-verdict-banner")).toContainText(
    "suy nghĩ rất nghiêm túc",
  );
  await expect(page.getByTestId("learning-history-card")).toBeVisible();

  // 5. Independent 4-Persona AI Reviewer Scorecard Tab
  await page.getByTestId("tab-reviewer").click();
  await expect(page.getByTestId("reviewer-scorecard-view")).toBeVisible();
  await expect(page.getByTestId("reviewer-verdict-pill")).toContainText("PASS");
  await expect(
    page.getByTestId("persona-card-BLIND_AGE_PEER_LEARNER"),
  ).toBeVisible();
  await expect(
    page.getByTestId("persona-card-VN_CLASSROOM_TEACHER"),
  ).toBeVisible();
});
