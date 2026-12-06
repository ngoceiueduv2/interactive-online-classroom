import { useState } from "react";
import {
  BOOK_CUMULATIVE_INDEX,
  PEDAGOGY_PACKS,
} from "../../data/pedagogyCatalog.ts";
import type { LearnerSnapshot, PedagogyPack } from "../../engine/contracts.ts";
import {
  exportMemorySqlPreview,
  promoteActiveProductionInMemory,
  toggleTeacherPinInMemory,
} from "../../engine/learnerMemoryStore.ts";
import { runPedagogicalCriticGate } from "../../engine/pedagogyCritic.ts";
import styles from "./Inspectors.module.css";

const MASTERY_LABELS: Record<number, string> = {
  0: "0 · Mới gặp",
  1: "1 · Đang làm quen",
  2: "2 · Nhớ thụ động",
  3: "3 · Chủ động đặt câu",
};

export function LearnerMemoryInspector({
  snapshot,
  currentPack,
  onSnapshotChange,
}: {
  snapshot: LearnerSnapshot;
  currentPack: PedagogyPack;
  onSnapshotChange: (next: LearnerSnapshot) => void;
}) {
  const lexicalRows = Object.values(snapshot.lexicalMemory);
  const skillRows = Object.values(snapshot.skillProfile).filter(
    (r): r is NonNullable<typeof r> => Boolean(r),
  );
  const productionRows = lexicalRows.filter((r) =>
    Boolean(r.lastSampleSentenceEn),
  );
  const firstTrapRows = Object.values(
    snapshot.questionFirstAttempts ?? {},
  ).filter((r) => r.firstOutcome !== "correct");
  const spatialPins = snapshot.spatialTeacherPins ?? [];

  return (
    <div className={styles.container} data-testid="memory-inspector-view">
      {/* Teacher 1-1 Pre-Class 3-Minute Triage & Live Pin Panel */}
      <section className={styles.card} data-testid="teacher-triage-panel">
        <div className={styles.headerRow}>
          <h2 className={styles.title}>
            👩‍🏫 Phiếu Chuẩn bị 3 Phút Trước Lớp 1–1 &amp; Ghim Từ Nóng (Teacher
            Handoff)
          </h2>
          <span className={styles.metaBadge}>
            Khép kín Tự học ở nhà ↔ Lớp 1–1 trực tiếp
          </span>
        </div>

        {spatialPins.length > 0 ? (
          <div className={styles.triageBox} data-testid="spatial-pins-handoff">
            <h3 className={styles.stepTitle}>
              🙋 Mục học sinh ghim hỏi trên Trang Sách Tương Tác (
              {spatialPins.length})
            </h3>
            <ul className={styles.triageList}>
              {spatialPins.map((pin) => (
                <li key={pin.id} className={styles.triageItem}>
                  <span>
                    <strong>
                      [{pin.pageId.replace("p0", "Trang ")}] {pin.label}
                    </strong>
                    {pin.studentNote ? ` — 💬 "${pin.studentNote}"` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className={styles.triageGrid}>
          <div className={styles.triageBox}>
            <h3 className={styles.stepTitle}>
              1. Câu tiếng Anh học sinh tự viết ở nhà (
              <code>last_production_en</code>)
            </h3>
            {productionRows.length === 0 ? (
              <p className={styles.stepDesc}>
                Chưa có câu tự viết nào trong phiên này.
              </p>
            ) : (
              <ul className={styles.triageList}>
                {productionRows.map((row) => (
                  <li key={row.lemma} className={styles.triageItem}>
                    <div>
                      <strong>[{row.lemma}]</strong> &ldquo;
                      {row.lastSampleSentenceEn}&rdquo;{" "}
                      <span
                        className={`${styles.masteryPill} ${
                          row.lastProductionStatus === "pending_teacher"
                            ? styles.pendingPill
                            : styles.masteryHigh
                        }`}
                      >
                        {row.lastProductionStatus === "pending_teacher"
                          ? "📌 Chờ GV xem đầu giờ"
                          : "✅ Đã xác nhận Mức 3"}
                      </span>
                    </div>
                    {row.lastProductionStatus === "pending_teacher" ? (
                      <button
                        type="button"
                        className={styles.pinBtn}
                        onClick={() =>
                          onSnapshotChange(
                            promoteActiveProductionInMemory(
                              snapshot,
                              row.lemma,
                              row.lastSampleSentenceEn ?? "",
                              Date.now(),
                              "verified",
                            ),
                          )
                        }
                        data-testid={`teacher-approve-${row.lemma}`}
                      >
                        ✅ Duyệt lên Mức 3
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className={styles.triageBox}>
            <h3 className={styles.stepTitle}>
              2. Điểm gãy lần thử đầu (<code>question_first_attempts</code>)
            </h3>
            {firstTrapRows.length === 0 ? (
              <p className={styles.stepDesc}>
                Chưa ghi nhận câu đọc hiểu nào chọn sai hoặc phải mở gợi ý ở lần
                đầu.
              </p>
            ) : (
              <ul className={styles.triageList}>
                {firstTrapRows.map((fa) => (
                  <li key={fa.questionId} className={styles.triageItem}>
                    <span>
                      <strong>{fa.questionId}:</strong>{" "}
                      {fa.firstOutcome === "aided"
                        ? "Cần gợi ý trước khi chọn"
                        : `Chọn ${fa.firstChoice ?? "?"} (${fa.firstTrapType ?? "TRAP"})`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className={styles.pinBar}>
          <span className={styles.stepTitle}>
            📌 Giáo viên 1–1 Ghim Từ Nóng của Unit {currentPack.unitCode} (+100
            WarmupScore cho buổi tự học kế tiếp):
          </span>
          <div className={styles.wordChips}>
            {currentPack.lexicalBlueprint
              .filter((item) => item.isTargetVocab)
              .map((item) => {
                const pinned = Boolean(
                  snapshot.lexicalMemory[item.lemma.toLowerCase()]
                    ?.teacherPinned,
                );
                return (
                  <button
                    key={item.lemma}
                    type="button"
                    className={`${styles.pinBtn} ${pinned ? styles.pinBtnActive : ""}`}
                    onClick={() =>
                      onSnapshotChange(
                        toggleTeacherPinInMemory(
                          snapshot,
                          item.lemma,
                          item.senseVi,
                          currentPack.unitCode,
                        ),
                      )
                    }
                    data-testid={`teacher-pin-${item.lemma}`}
                  >
                    {pinned ? "📌 Đã ghim: " : "+ Ghim: "}
                    {item.lemma}
                  </button>
                );
              })}
          </div>
        </div>
      </section>

      <section className={styles.card}>
        <div className={styles.headerRow}>
          <h2 className={styles.title}>
            🧠 Bảng 1: <code>student_lexical_memory</code> (Ký ức Từ vựng &amp;
            Chuỗi FSRS-Lite)
          </h2>
          <span className={styles.metaBadge}>
            {lexicalRows.length} mục đã ghi nhận
          </span>
        </div>

        {lexicalRows.length === 0 ? (
          <p className={styles.emptyText}>
            Chưa có từ nào trong hồ sơ. Hãy bấm vào các từ trong bài đọc hoặc
            chuyển sang Persona Buổi 2 / Unit 4A để quan sát dữ liệu!
          </p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Lemma</th>
                  <th>Unit đầu → gần nhất</th>
                  <th>Clicks (Buổi / Tổng)</th>
                  <th>Tự đoán Cấp 2</th>
                  <th>Mức thông thạo</th>
                  <th>Chuỗi ôn (Streak)</th>
                  <th>Lịch gợi nhớ kế tiếp</th>
                </tr>
              </thead>
              <tbody>
                {lexicalRows.map((row) => (
                  <tr key={row.lemma}>
                    <td>
                      <strong>{row.lemma}</strong>{" "}
                      {row.teacherPinned ? "📌" : ""}
                    </td>
                    <td>
                      {row.firstSeenUnit} → {row.lastSeenUnit}
                    </td>
                    <td>
                      {row.sessionClicks} / {row.totalClicks}
                    </td>
                    <td>
                      {row.discoveryHits}/{row.discoveryAttempts}
                    </td>
                    <td>
                      <span
                        className={`${styles.masteryPill} ${row.masteryLevel >= 2 ? styles.masteryHigh : ""}`}
                      >
                        {MASTERY_LABELS[row.masteryLevel]}
                      </span>
                    </td>
                    <td>{row.reviewStreak ?? 0}</td>
                    <td>{row.nextReviewAt.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.card}>
        <div className={styles.headerRow}>
          <h2 className={styles.title}>
            🎯 Bảng 2: <code>student_skill_profile</code> (Tách bạch Chuẩn Sách
            vs Câu Song song AI-2)
          </h2>
          <span className={styles.metaBadge}>{skillRows.length} kỹ năng</span>
        </div>

        {skillRows.length === 0 ? (
          <p className={styles.emptyText}>
            Chưa có lượt trả lời trắc nghiệm nào được ghi nhận.
          </p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Kỹ năng (skill_type)</th>
                  <th>Lượt làm sách</th>
                  <th>Đúng ngay lần 1 (IRT)</th>
                  <th>Luyện bù AI-2 / Micro-Drill</th>
                  <th>Các loại bẫy hay mắc</th>
                </tr>
              </thead>
              <tbody>
                {skillRows.map((row) => (
                  <tr key={row.skillType}>
                    <td>
                      <strong>{row.skillType}</strong>
                    </td>
                    <td>{row.attempts}</td>
                    <td>{row.correctFirstTry}</td>
                    <td>
                      {row.remediationHits ?? 0}/{row.remediationAttempts ?? 0}
                    </td>
                    <td>
                      {row.recentTrapTypes.length > 0
                        ? row.recentTrapTypes.join(", ")
                        : "Không mắc bẫy"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.card}>
        <div className={styles.headerRow}>
          <h2 className={styles.title}>
            🗄️ MariaDB Upsert Preview (Tương thích{" "}
            <code>StudyLearningStore.cs</code>)
          </h2>
          <span className={styles.metaBadge}>011_adaptive_pedagogy.sql</span>
        </div>
        <pre className={styles.sqlBlock}>
          {exportMemorySqlPreview(snapshot)}
        </pre>
      </section>
    </div>
  );
}

export function CumulativeIndexExplorer() {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const filteredUnits = BOOK_CUMULATIVE_INDEX.units.filter((u) => {
    if (!q) return true;
    return (
      u.unitCode.toLowerCase().includes(q) ||
      u.readingTitle.toLowerCase().includes(q) ||
      u.unitTheme.toLowerCase().includes(q) ||
      u.readingSkill.toLowerCase().includes(q) ||
      u.targetVocabulary.some((v) => v.lemma.toLowerCase().includes(q))
    );
  });

  return (
    <div className={styles.container} data-testid="cumulative-index-view">
      <section className={styles.card}>
        <div className={styles.headerRow}>
          <h2 className={styles.title}>
            📚 Sổ tay Tích lũy Toàn sách (
            <code>book_cumulative_index.json</code>)
          </h2>
          <span className={styles.metaBadge}>
            {BOOK_CUMULATIVE_INDEX.totalReadings} bài đọc ·{" "}
            {BOOK_CUMULATIVE_INDEX.totalTargetWords} từ mục tiêu ·{" "}
            {BOOK_CUMULATIVE_INDEX.totalPages} trang sách gốc
          </span>
        </div>

        <div className={styles.filterBar}>
          <input
            type="search"
            className={styles.searchInput}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo từ vựng (VD: intelligent, communicate, survive, in reality), Unit (1A..12B) hoặc kỹ năng..."
            aria-label="Tìm kiếm trong sổ tay tích lũy toàn sách"
            data-testid="cumulative-search-input"
          />
        </div>

        <div className={styles.unitGrid}>
          {filteredUnits.map((unit) => (
            <article key={unit.unitCode} className={styles.unitBox}>
              <h3 className={styles.unitTitle}>
                Unit {unit.unitCode} · {unit.readingTitle}
              </h3>
              <p className={styles.unitSub}>
                Chủ đề: {unit.unitTheme} · Kỹ năng:{" "}
                <strong>{unit.readingSkill}</strong> · Trang {unit.bookPages[0]}
                –{unit.bookPages[unit.bookPages.length - 1]}
                {unit.videoTitle ? ` · 🎥 ${unit.videoTitle}` : ""}
              </p>

              <div className={styles.wordChips}>
                {unit.targetVocabulary.map((vocab) => (
                  <span key={vocab.lemma} className={styles.wordChip}>
                    <strong>{vocab.lemma}</strong> ({vocab.cefr}
                    {vocab.futureCount > 0 ? ` · ↻${vocab.futureCount}` : ""})
                  </span>
                ))}
              </div>

              {unit.episodicRecallTriggers.length > 0 ? (
                <p className={styles.recallNote}>
                  🔗 Cầu ký ức Cấp 3A:{" "}
                  {unit.episodicRecallTriggers
                    .map((t) => `${t.lemma} (${t.firstTaughtIn})`)
                    .join(", ")}
                </p>
              ) : null}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

type FaultMode =
  | "NONE"
  | "HALLUCINATED_QUOTE"
  | "SPOILER_LEAK"
  | "OVERLOAD_GEAR2"
  | "ACADEMIC_SIMPLE_EN"
  | "REGEX_AND_DRILL_P8";

export function AuditorCriticLab() {
  const [faultMode, setFaultMode] = useState<FaultMode>("NONE");

  const basePack = PEDAGOGY_PACKS["1A"];
  const clonedPack: PedagogyPack = structuredClone(basePack);

  if (faultMode === "HALLUCINATED_QUOTE") {
    clonedPack.lexicalBlueprint[0].clueQuoteExact =
      "dolphins solve calculus equations underwater";
  } else if (faultMode === "SPOILER_LEAK") {
    clonedPack.lexicalBlueprint[0].discoveryQuestionVi =
      "Từ 'intelligent' có nghĩa là thông minh, có trí tuệ cao phải không em?";
    clonedPack.questionDiagnostics[0].socraticStep1Vi =
      "Gợi ý nhanh: Em hãy Chọn B ngay nhé!";
  } else if (faultMode === "OVERLOAD_GEAR2") {
    for (const item of clonedPack.lexicalBlueprint) {
      if (item.paragraph === "B") {
        item.gearTier = "GEAR_2_GUIDED_DISCOVERY";
        item.clueQuoteExact = "Like humans";
        item.discoveryQuestionVi = "Câu hỏi thử tải nhận thức đoạn B?";
        item.quickGuessOptions = [
          { label: "Phương án một", isCorrect: true },
          {
            label: "Phương án hai",
            isCorrect: false,
            bridgeFeedbackVi: "Bắc cầu hợp lệ",
          },
          {
            label: "Phương án ba",
            isCorrect: false,
            bridgeFeedbackVi: "Bắc cầu hợp lệ",
          },
        ];
      }
    }
  } else if (faultMode === "ACADEMIC_SIMPLE_EN") {
    clonedPack.lexicalBlueprint[0].simpleEnglish =
      "predominantly able to comprehend complex phenomena and utilize logic";
  } else if (faultMode === "REGEX_AND_DRILL_P8") {
    clonedPack.lexicalBlueprint[0].tutorNotes = {
      l1InterferenceRules: [
        {
          pattern: "(a+)+",
          diagnosticVi: "Regex lồng nhau gây ReDoS",
          correctionExampleEn: "Dolphins are smart.",
        },
      ],
    };
    if (clonedPack.endOfLessonGoldenCandidates[0].microDrill) {
      clonedPack.endOfLessonGoldenCandidates[0].microDrill.options[0].label =
        "assist [Đáp án đúng lộ trên mặt nút]";
    }
  }

  const unit1AIssues = runPedagogicalCriticGate(clonedPack);
  const unit1BIssues = runPedagogicalCriticGate(PEDAGOGY_PACKS["1B"]);
  const unit4AIssues = runPedagogicalCriticGate(PEDAGOGY_PACKS["4A"]);
  const allIssues = [...unit1AIssues, ...unit1BIssues, ...unit4AIssues];

  const totalLexical =
    PEDAGOGY_PACKS["1A"].lexicalBlueprint.length +
    PEDAGOGY_PACKS["1B"].lexicalBlueprint.length +
    PEDAGOGY_PACKS["4A"].lexicalBlueprint.length;
  const totalQuestions =
    PEDAGOGY_PACKS["1A"].questionDiagnostics.length +
    PEDAGOGY_PACKS["1B"].questionDiagnostics.length +
    PEDAGOGY_PACKS["4A"].questionDiagnostics.length;

  return (
    <div className={styles.container} data-testid="critic-lab-view">
      <section className={styles.card}>
        <div className={styles.headerRow}>
          <h2 className={styles.title}>
            🛠️ Quy trình 4 Pha Offline Auditor &amp; Cổng Kiểm định 8 Vị từ
            (P1–P8)
          </h2>
          <span className={styles.metaBadge}>Run-time 0đ / 0ms</span>
        </div>

        <div className={styles.pipelineSteps}>
          <div className={styles.stepCard}>
            <h3 className={styles.stepTitle}>Pha 1 · Structural Pass</h3>
            <p className={styles.stepDesc}>
              Tách đoạn [A]–[D] sạch không lẫn đề bài, ảnh trang gốc, MP3/MP4 và
              nhãn kỹ năng chuẩn Scope &amp; Sequence.
            </p>
          </div>
          <div className={styles.stepCard}>
            <h3 className={styles.stepTitle}>
              Pha 2 · Master Auditor &amp; Luật Tất định
            </h3>
            <p className={styles.stepDesc}>
              Biên soạn Hộp số từ vựng, giải phẫu 5/5 câu RC, gắn luật bắt lỗi
              L1 (<code>l1InterferenceRules</code>) và gợi ý Bậc 2 tất định.
            </p>
          </div>
          <div className={styles.stepCard}>
            <h3 className={styles.stepTitle}>Pha 3 · Critic Gate (P1–P8)</h3>
            <p className={styles.stepDesc}>
              Chặn trích dẫn bịa, lộ đáp án, nhồi quá 3 từ GEAR_2/đoạn, từ C1,
              thiên lệch vị trí và biểu thức regex ReDoS / lộ nhãn nút bấm.
            </p>
          </div>
          <div className={styles.stepCard}>
            <h3 className={styles.stepTitle}>Pha 4 · Cumulative Index</h3>
            <p className={styles.stepDesc}>
              Cập nhật lũy tiến 240 từ mục tiêu từ 1A → 12B để các Unit sau kích
              hoạt chuẩn xác Ký ức Tình huống Cấp 3A.
            </p>
          </div>
        </div>

        <div className={styles.faultBar}>
          <button
            type="button"
            className={`${styles.faultBtn} ${faultMode === "NONE" ? styles.faultBtnActive : ""}`}
            onClick={() => setFaultMode("NONE")}
            data-testid="fault-none"
          >
            ✅ Dữ liệu chuẩn hiện tại (1A, 1B, 4A)
          </button>
          <button
            type="button"
            className={`${styles.faultBtn} ${faultMode === "HALLUCINATED_QUOTE" ? styles.faultBtnActive : ""}`}
            onClick={() => setFaultMode("HALLUCINATED_QUOTE")}
            data-testid="fault-hallucination"
          >
            🧪 Giả lập AI bịa trích dẫn (P1)
          </button>
          <button
            type="button"
            className={`${styles.faultBtn} ${faultMode === "SPOILER_LEAK" ? styles.faultBtnActive : ""}`}
            onClick={() => setFaultMode("SPOILER_LEAK")}
            data-testid="fault-spoiler"
          >
            🧪 Giả lập lộ đáp án / lộ nghĩa (P2)
          </button>
          <button
            type="button"
            className={`${styles.faultBtn} ${faultMode === "OVERLOAD_GEAR2" ? styles.faultBtnActive : ""}`}
            onClick={() => setFaultMode("OVERLOAD_GEAR2")}
            data-testid="fault-overload"
          >
            🧪 Giả lập nhồi &gt;3 từ GEAR_2 / đoạn (P3)
          </button>
          <button
            type="button"
            className={`${styles.faultBtn} ${faultMode === "ACADEMIC_SIMPLE_EN" ? styles.faultBtnActive : ""}`}
            onClick={() => setFaultMode("ACADEMIC_SIMPLE_EN")}
            data-testid="fault-cefr"
          >
            🧪 Giả lập từ C1 trong Simple English (P4)
          </button>
          <button
            type="button"
            className={`${styles.faultBtn} ${faultMode === "REGEX_AND_DRILL_P8" ? styles.faultBtnActive : ""}`}
            onClick={() => setFaultMode("REGEX_AND_DRILL_P8")}
            data-testid="fault-regex-p8"
          >
            🧪 Giả lập Regex ReDoS &amp; Lộ nhãn nút (P8)
          </button>
        </div>

        {allIssues.length === 0 ? (
          <div className={styles.passBanner} data-testid="critic-pass-banner">
            PASS 100% (P1–P8): Cả 3 gói bài học (Unit 1A, Unit 1B, Unit 4A ·{" "}
            {totalLexical} mục từ vựng &amp; {totalQuestions}/15 câu chẩn đoán
            đọc hiểu kèm luật tất định cho Tutor) đều hợp lệ tuyệt đối!
          </div>
        ) : (
          <ul className={styles.failList} data-testid="critic-fail-list">
            {allIssues.map((issue, idx) => (
              <li key={`${issue.target}-${idx}`}>
                <strong>[{issue.rule}]</strong> ({issue.target}):{" "}
                {issue.messageVi}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
