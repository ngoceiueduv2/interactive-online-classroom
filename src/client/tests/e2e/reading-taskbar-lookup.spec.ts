import { expect } from "@playwright/test";
import { createRoom, join, test } from "./classroomFixtures";

test("supports two-page audio taskbar, sentence mode, conflict-free word lookup with delay gate, and teacher yield", async ({
  browser,
  baseURL,
  admin,
}) => {
  test.setTimeout(60_000);
  const links = await createRoom(admin, "Reading taskbar and lookup");
  expect(
    (
      await admin.put(`/api/v1/workspaces/${links.workspaceId}/lesson`, {
        data: { lessonId: "lesson-reading", version: 1 },
      })
    ).status(),
  ).toBe(204);
  expect(
    (
      await admin.put(`/api/v1/workspaces/${links.workspaceId}/tutor`, {
        data: { mode: "authored" },
      })
    ).status(),
  ).toBe(204);

  const studentContext = await browser.newContext({ baseURL });
  const teacherContext = await browser.newContext({ baseURL });
  try {
    const student = await studentContext.newPage();
    const teacher = await teacherContext.newPage();

    await student.goto(links.studentPath);
    await join({ page: student, context: studentContext });

    // 1. In-page shortcut Play button controls the Top Audio Taskbar and keeps playing across 2 pages.
    const taskbar = student.getByTestId("audio-taskbar");
    await expect(taskbar).toBeVisible();
    const lessonAudio = student.locator("audio[data-lesson-audio]");
    const wordAudio = student.locator("audio[data-word-audio]");

    const playSegA = student.getByRole("button", {
      name: "Phát Track 01 · Reading · Đoạn A",
      exact: true,
    });
    await expect(playSegA).toBeVisible();
    await playSegA.click();

    await expect(student.getByTestId("audio-taskbar-play")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect
      .poll(() => lessonAudio.evaluate((el: HTMLAudioElement) => !el.paused))
      .toBe(true);
    await expect
      .poll(() =>
        lessonAudio.evaluate((el: HTMLAudioElement) =>
          el.currentSrc.startsWith("blob:"),
        ),
      )
      .toBe(true);

    // Adjust playback speed via Taskbar.
    await student.getByTestId("audio-speed-select").selectOption("1.25");
    await expect
      .poll(() =>
        lessonAudio.evaluate((el: HTMLAudioElement) => el.playbackRate),
      )
      .toBe(1.25);

    // Turn from page 1 to page 2 while playing: top taskbar keeps audio alive without unmounting.
    await student
      .getByRole("combobox", { name: "Trang tài liệu" })
      .selectOption("1");
    await expect(student.locator('[data-pdf-page="p002"]')).toBeVisible();
    await expect(taskbar).toBeVisible();

    // Select Đoạn B in Taskbar segment picker and verify playback range.
    await student.getByTestId("audio-segment-select").selectOption("seg-b");
    await expect
      .poll(() =>
        lessonAudio.evaluate((el: HTMLAudioElement) => el.currentTime),
      )
      .toBeGreaterThanOrEqual(2.5);

    // Verify AnswerField on page 2 is never blocked by spatial reading layer.
    const answerInput = student.locator('input[data-field-id="field-q1"]');
    await expect(answerInput).toBeVisible();
    await answerInput.fill("assist");
    await expect(answerInput).toHaveValue("assist");

    // 2. Return to page 1: test unified mode switch (Đọc cả bài | Đọc từng câu), continuous auto-focus, and single-sentence replay.
    await student
      .getByRole("combobox", { name: "Trang tài liệu" })
      .selectOption("0");
    await expect(student.locator('[data-pdf-page="p001"]')).toBeVisible();
    await student.getByTestId("audio-speed-select").selectOption("1");

    const fullModeBtn = student.getByTestId("audio-full-mode");
    const sentenceModeBtn = student.getByTestId("audio-sentence-mode");
    await expect(fullModeBtn).toHaveText("Đọc cả bài");
    await expect(fullModeBtn).toHaveAttribute("aria-pressed", "true");
    await expect(sentenceModeBtn).toHaveText("Đọc từng câu");
    await expect(sentenceModeBtn).toHaveAttribute("aria-pressed", "false");
    await expect(student.getByTestId("reading-click-priority")).toHaveCount(0);
    await expect(student.getByTestId("audio-replay-sentence")).toHaveCount(0);

    const sentence1 = student.getByTestId("reading-sentence-p001-s-01");
    const sentence2 = student.getByTestId("reading-sentence-p001-s-02");

    // In Đọc cả bài mode, clicking sentence 1 continues past its endSec (1.3s) and auto-focuses sentence 2.
    await sentence1.click({ position: { x: 16, y: 8 } });
    await expect(student.getByTestId("audio-taskbar-play")).toContainText(
      "Dừng",
    );
    await expect(sentence2).toHaveAttribute("data-selected-kind", "sentence", {
      timeout: 5000,
    });
    await student.getByTestId("audio-taskbar-play").click();
    await expect(student.getByTestId("audio-taskbar-play")).toContainText(
      "Phát",
    );

    // Switch to Đọc từng câu mode: sentence 1 stops automatically at its authored endSec (1.3s), and Phát replays it.
    await sentenceModeBtn.click();
    await expect(sentenceModeBtn).toHaveAttribute("aria-pressed", "true");
    await expect(fullModeBtn).toHaveAttribute("aria-pressed", "false");

    await sentence1.click({ position: { x: 16, y: 8 } });
    await expect(sentence1).toHaveAttribute("data-selected-kind", "sentence");
    await expect
      .poll(
        () =>
          lessonAudio.evaluate(
            (el: HTMLAudioElement) =>
              el.paused && el.currentTime >= 1.15 && el.currentTime <= 1.55,
          ),
        { timeout: 6000 },
      )
      .toBe(true);

    // Pressing Phát in Đọc từng câu replays the currently focused sentence 1 without advancing.
    await student.getByTestId("audio-taskbar-play").click();
    await expect(sentence1).toHaveAttribute("data-selected-kind", "sentence");
    await expect
      .poll(
        () =>
          lessonAudio.evaluate(
            (el: HTMLAudioElement) =>
              el.paused && el.currentTime >= 1.15 && el.currentTime <= 1.55,
          ),
        { timeout: 6000 },
      )
      .toBe(true);

    // Step to next sentence via Taskbar button.
    await student.getByTestId("audio-next-sentence").click();
    await expect(sentence2).toHaveAttribute("data-selected-kind", "sentence");

    // 3. Conflict resolution: click important word geometrically inside sentence 1.
    const wordIntelligent = student.getByTestId(
      "reading-word-p001-w-intelligent",
    );
    await expect(wordIntelligent).toBeVisible();
    await wordIntelligent.click();
    await expect(wordIntelligent).toHaveAttribute("data-selected-kind", "word");

    const popover = student.getByTestId("word-lookup-popover");
    await expect(popover).toBeVisible();
    await expect(popover.getByTestId("word-meaning-en")).toContainText(
      "good at thinking, understanding, and learning quickly",
    );
    await expect(popover.getByTestId("word-example-en")).toContainText(
      "Crows are intelligent birds",
    );

    // Dedicated isolated word MP3 plays on data-word-audio.
    await popover.getByTestId("word-popup-play").click();
    await expect
      .poll(() =>
        wordAudio.evaluate(
          (el: HTMLAudioElement) =>
            el.getAttribute("data-src")?.endsWith("/vocab-intelligent.mp3") ??
            false,
        ),
      )
      .toBe(true);

    // Vietnamese reveal button is locked during countdown and unlocks after configured delay.
    const viBtn = popover.getByTestId("word-reveal-vi-btn");
    await expect(viBtn).toBeDisabled();
    await expect(viBtn).toBeEnabled({ timeout: 26_000 });
    await viBtn.click();
    await expect(popover.getByTestId("word-meaning-vi")).toContainText(
      "thông minh, có trí tuệ cao",
    );

    // Closing and re-opening the same word resets the countdown.
    await popover.getByTestId("word-popup-close").click();
    await expect(popover).toBeHidden();
    await wordIntelligent.click();
    await expect(student.getByTestId("word-reveal-vi-btn")).toBeDisabled();

    // Bridge button inside popup switches cleanly to parent sentence.
    await student.getByTestId("word-popup-play-sentence").click();
    await expect(popover).toBeHidden();
    await expect(sentence1).toHaveAttribute("data-selected-kind", "sentence");

    // Re-open word popup directly (words & sentences always active together).
    await wordIntelligent.click();
    await expect(student.getByTestId("word-lookup-popover")).toBeVisible();
    await student.getByTestId("word-popup-close").click();

    // 3b. Multi-tier shared glossary & Classroom Settings ("Cài đặt lớp học") level switching:
    // Default Level 2 shows Level 1 target word + Level 2 phrase (from v1.glossary.json), while hiding Level 3.
    const phraseL2 = student.getByTestId(
      "reading-word-p001-w-in-the-open-ocean",
    );
    const wordL3 = student.getByTestId("reading-word-p001-w-remember");
    await expect(phraseL2).toBeVisible();
    await expect(phraseL2).toHaveAttribute("data-phrase", "true");
    await expect(wordL3).toHaveCount(0);
    await phraseL2.click();
    await expect(student.getByTestId("word-lookup-popover")).toContainText(
      "Cụm từ",
    );
    await expect(student.getByTestId("word-meaning-en")).toContainText(
      "far out at sea",
    );
    await student.getByTestId("word-popup-close").click();

    // Open redesigned "Cài đặt lớp học", switch to Level 3 -> Level 3 word appears immediately.
    await student.getByRole("button", { name: "Cài đặt lớp học" }).click();
    const settingsDialog = student.getByRole("dialog", {
      name: "Cài đặt lớp học",
    });
    await expect(
      settingsDialog.getByTestId("lexical-support-section"),
    ).toBeVisible();
    await expect(settingsDialog.getByTestId("lexical-level-2")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await settingsDialog.getByTestId("lexical-level-3").click();
    await settingsDialog
      .getByRole("button", { name: "Đóng", exact: true })
      .click();
    await expect(wordL3).toBeVisible();
    await wordL3.click();
    await expect(student.getByTestId("word-meaning-en")).toContainText(
      "keep information in your mind",
    );
    await student.getByTestId("word-popup-close").click();

    // Turn lexical hints Off (0) -> all word hitboxes hidden; restore Level 2.
    await student.getByRole("button", { name: "Cài đặt lớp học" }).click();
    await settingsDialog.getByTestId("lexical-level-0").click();
    await settingsDialog
      .getByRole("button", { name: "Đóng", exact: true })
      .click();
    await expect(student.locator('[data-control-kind="word"]')).toHaveCount(0);
    await student.getByRole("button", { name: "Cài đặt lớp học" }).click();
    await settingsDialog.getByTestId("lexical-level-2").click();
    await settingsDialog
      .getByRole("button", { name: "Đóng", exact: true })
      .click();
    await expect(wordIntelligent).toBeVisible();
    await expect(phraseL2).toBeVisible();
    await expect(wordL3).toHaveCount(0);
    await wordIntelligent.click();
    await expect(student.getByTestId("word-lookup-popover")).toBeVisible();

    // 4. Teacher joins the classroom: word lookup immediately yields and Student follows Teacher.
    await teacher.goto(links.teacherPath);
    await join({ page: teacher, context: teacherContext });

    await expect(student.getByTestId("word-lookup-popover")).toBeHidden();
    await expect(student.locator('[data-control-kind="word"]')).toHaveCount(0);
    await expect(student.getByTestId("audio-taskbar-play")).toBeDisabled();

    // Teacher clicks sentence 1 on page -> Student highlights and syncs audio.
    const teacherSentence1 = teacher.getByTestId("reading-sentence-p001-s-01");
    await teacherSentence1.click();
    await expect(sentence1).toHaveAttribute("data-selected-kind", "sentence");

    // Teacher inspects student's persisted lookup history from MariaDB.
    await teacher
      .getByRole("button", { name: "Tiến độ tự học", exact: true })
      .click();
    const history = teacher.getByTestId("reading-lookup-history");
    await expect(history).toBeVisible();
    await expect(history).toContainText("intelligent");
    await expect(history).toContainText("Xem nghĩa Việt 1 lần");
    await expect(history).toContainText("Nghe lại 1 lần");

    // Reload teacher tab to confirm durability in MariaDB.
    await teacher.reload();
    await expect(
      teacher.getByRole("button", { name: "Tiến độ tự học", exact: true }),
    ).toBeVisible();
    await teacher
      .getByRole("button", { name: "Tiến độ tự học", exact: true })
      .click();
    await expect(teacher.getByTestId("reading-lookup-history")).toContainText(
      "intelligent",
    );
  } finally {
    await Promise.all([studentContext.close(), teacherContext.close()]);
  }
});
