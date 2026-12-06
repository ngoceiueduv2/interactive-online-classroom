import { useEffect, useRef, useState } from "react";
import styles from "./App.module.css";
import { DEMO_UNIT_ORDER, PEDAGOGY_PACKS } from "./data/pedagogyCatalog.ts";
import type {
  LearnerSnapshot,
  LexicalBlueprintItem,
} from "./engine/contracts.ts";
import {
  clearFrictionCooldown,
  createFrictionBudget,
  FRICTION_COOLDOWN_MS,
  recordCardClosed,
  type FrictionBudgetState,
} from "./engine/frictionBudget.ts";
import {
  confirmReceptiveRecallInMemory,
  createPersonaSnapshot,
  loadLearnerSnapshot,
  regressMasteryOnForgetInMemory,
  resetSessionClicksForUnit,
  saveLearnerSnapshot,
} from "./engine/learnerMemoryStore.ts";
import {
  answerCuriosityQuestion,
  loadOptionalGeminiKey,
  saveOptionalGeminiKey,
  type CuriosityReplyResult,
} from "./engine/semanticAiBridge.ts";
import {
  buildPreSessionWarmup,
  resolveLexicalClick,
  type WordClickResolution,
} from "./engine/tutorEngine.ts";
import {
  AuditorCriticLab,
  CumulativeIndexExplorer,
  LearnerMemoryInspector,
} from "./features/inspectors/Inspectors.tsx";
import { ReviewerScorecardView } from "./features/inspectors/ReviewerScorecardView.tsx";
import { PassageSurface } from "./features/reading/PassageSurface.tsx";
import { PracticeAndReviewZone } from "./features/reading/PracticeAndReviewZone.tsx";
import { RealPageWorkbench } from "./features/spatial/RealPageWorkbench.tsx";

type ActiveTab =
  "desk" | "spatial" | "memory" | "index" | "critic" | "reviewer";

interface Re1BridgeStatus {
  connected: boolean;
  bookPdfAvailable: boolean;
  teacherKeyAvailable: boolean;
  pageImagesAvailable: boolean;
  audioCount: number;
  videoCount: number;
}

const CURIOSITY_CHIPS: Record<string, string> = {
  "1A": "Vì sao đàn cá heo hoang dã ở Brazil lại tự nguyện giúp ngư dân?",
  "1B": "Vì sao bạch tuộc có tới 3 quả tim và nhiều tế bào thần kinh ở xúc tu?",
  "4A": "Vì sao người ngoài hành tinh chưa bay tới Trái Đất mà lại gửi sóng vô tuyến?",
};

/**
 * Isolated 1Hz cooldown badge so ticking never causes <App /> or <PassageSurface /> to re-render.
 */
function FrictionCooldownBadge({
  budget,
  onClear,
}: {
  budget: FrictionBudgetState;
  onClear: () => void;
}) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (budget.lastDeepStopAtMs === null) return;
    if (Date.now() - budget.lastDeepStopAtMs >= FRICTION_COOLDOWN_MS) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [budget.lastDeepStopAtMs]);

  const remainingCooldownSec =
    budget.lastDeepStopAtMs !== null &&
    nowMs - budget.lastDeepStopAtMs < FRICTION_COOLDOWN_MS
      ? Math.max(
          1,
          Math.ceil(
            (FRICTION_COOLDOWN_MS - (nowMs - budget.lastDeepStopAtMs)) / 1000,
          ),
        )
      : 0;

  if (remainingCooldownSec > 0) {
    return (
      <div className={styles.budgetRow}>
        <span
          className={styles.budgetCooldown}
          data-testid="budget-cooldown-status"
        >
          ⏳ Khóa dừng sâu còn {remainingCooldownSec}s (Tự hạ Cấp 1)
        </span>
        <button
          type="button"
          className={styles.smallActionBtn}
          onClick={onClear}
          data-testid="fast-forward-cooldown"
        >
          ⏩ Tua 45s
        </button>
      </div>
    );
  }

  return (
    <span className={styles.budgetReady} data-testid="budget-ready-status">
      🟢 Mạch đọc thoáng: Sẵn sàng suy luận Cấp 2
    </span>
  );
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    const param = new URLSearchParams(window.location.search).get("tab");
    if (
      param === "spatial" ||
      param === "reviewer" ||
      param === "memory" ||
      param === "index" ||
      param === "critic"
    ) {
      return param;
    }
    return "desk";
  });
  const [unitCode, setUnitCode] = useState<string>("1A");
  const [snapshot, setSnapshot] = useState<LearnerSnapshot>(() =>
    loadLearnerSnapshot(),
  );
  const [budget, setBudget] = useState<FrictionBudgetState>(() =>
    createFrictionBudget("1A"),
  );
  const [expertDrawerOpen, setExpertDrawerOpen] = useState(false);

  const [activeResolution, setActiveResolution] =
    useState<WordClickResolution | null>(null);
  const [activeAnchorParagraph, setActiveAnchorParagraph] = useState<
    string | null
  >(null);
  const lastClickedTriggerRef = useRef<HTMLButtonElement | null>(null);

  const [evidenceHighlight, setEvidenceHighlight] = useState<{
    paragraphId: string;
    quote: string;
  } | null>(null);

  const [selectedHypothesis, setSelectedHypothesis] = useState<string | null>(
    null,
  );
  const [selectedBookPage, setSelectedBookPage] = useState<number>(9);

  const [sessionWarmupItems, setSessionWarmupItems] = useState(() =>
    buildPreSessionWarmup(snapshot),
  );
  const [warmupDismissed, setWarmupDismissed] = useState(false);
  const [warmupInputs, setWarmupInputs] = useState<Record<string, string>>({});
  const [warmupStatus, setWarmupStatus] = useState<Record<string, string>>({});

  const [curiosityQuestion, setCuriosityQuestion] = useState("");
  const [curiosityReply, setCuriosityReply] =
    useState<CuriosityReplyResult | null>(null);
  const [curiosityBusy, setCuriosityBusy] = useState(false);

  const [showKeyBar, setShowKeyBar] = useState(false);
  const [geminiKeyDraft, setGeminiKeyDraft] = useState(() =>
    loadOptionalGeminiKey(),
  );
  const [bridgeStatus, setBridgeStatus] = useState<Re1BridgeStatus>({
    connected: false,
    bookPdfAvailable: false,
    teacherKeyAvailable: false,
    pageImagesAvailable: false,
    audioCount: 0,
    videoCount: 0,
  });

  const pack = PEDAGOGY_PACKS[unitCode] ?? PEDAGOGY_PACKS["1A"];

  useEffect(() => {
    saveLearnerSnapshot(snapshot);
  }, [snapshot]);

  useEffect(() => {
    let active = true;
    fetch("/api/re1/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: Re1BridgeStatus | null) => {
        if (active && data) setBridgeStatus(data);
      })
      .catch(() => {
        // Ignore in static preview without middleware
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCloseLexicalCard = () => {
    setBudget((prev) =>
      recordCardClosed(
        prev,
        activeResolution?.gear === "GEAR_2_GUIDED_DISCOVERY",
        Date.now(),
      ),
    );
    setActiveResolution(null);
    setActiveAnchorParagraph(null);
    if (lastClickedTriggerRef.current) {
      lastClickedTriggerRef.current.focus();
    }
  };

  const switchUnit = (nextUnit: string, baseSnapshot?: LearnerSnapshot) => {
    const targetPack = PEDAGOGY_PACKS[nextUnit] ?? PEDAGOGY_PACKS["1A"];
    setUnitCode(nextUnit);
    setBudget(createFrictionBudget(nextUnit));
    setActiveResolution(null);
    setActiveAnchorParagraph(null);
    setEvidenceHighlight(null);
    setSelectedHypothesis(null);
    setCuriosityReply(null);
    setCuriosityQuestion("");
    setSelectedBookPage(
      targetPack.sourceMedia?.bookPages[1] ??
        targetPack.sourceMedia?.bookPages[0] ??
        9,
    );
    if (baseSnapshot) {
      setSnapshot(baseSnapshot);
    } else {
      setSnapshot((prev) => resetSessionClicksForUnit(prev));
    }
  };

  const handlePersonaChange = (personaId: LearnerSnapshot["personaId"]) => {
    const fresh = createPersonaSnapshot(personaId);
    setSessionWarmupItems(buildPreSessionWarmup(fresh));
    setWarmupDismissed(false);
    setWarmupInputs({});
    setWarmupStatus({});
    const recommendedUnit =
      personaId === "new-1a"
        ? "1A"
        : personaId === "continuing-1b"
          ? "1B"
          : "4A";
    switchUnit(recommendedUnit, fresh);
  };

  const handleWordClick = (
    item: LexicalBlueprintItem,
    clickedParagraphId: string,
    triggerEl: HTMLButtonElement,
  ) => {
    lastClickedTriggerRef.current = triggerEl;
    const now = Date.now();
    const resolution = resolveLexicalClick(pack, item, budget, snapshot, now, {
      clickedParagraphId,
    });
    setBudget(resolution.nextBudget);
    setSnapshot(resolution.nextSnapshot);
    setActiveResolution(resolution);
    setActiveAnchorParagraph(clickedParagraphId);
    setEvidenceHighlight(null);
  };

  const warmupItems = warmupDismissed ? [] : sessionWarmupItems;

  const handleWarmupCheck = (lemma: string) => {
    const typed = (warmupInputs[lemma] ?? "").trim().toLowerCase();
    if (typed === lemma.toLowerCase()) {
      setWarmupStatus((prev) => ({
        ...prev,
        [lemma]:
          "✅ Nhớ chính xác! Đã nâng chuỗi ôn tập và giãn lịch gặp lại xa hơn.",
      }));
      setSnapshot((prev) =>
        confirmReceptiveRecallInMemory(prev, lemma, Date.now(), true),
      );
    } else {
      setWarmupStatus((prev) => ({
        ...prev,
        [lemma]: `💡 Từ đầy đủ là "${lemma}" — Gia sư đã xếp lịch nhắc lại sớm để em nhớ chắc hơn nhé!`,
      }));
      setSnapshot((prev) =>
        regressMasteryOnForgetInMemory(prev, lemma, Date.now(), pack.unitCode),
      );
    }
  };

  const handleCuriositySubmit = async (
    event: React.FormEvent,
    overrideQuestion?: string,
  ) => {
    event.preventDefault();
    const q = (overrideQuestion ?? curiosityQuestion).trim();
    if (!q || curiosityBusy) return;
    setCuriosityBusy(true);
    try {
      const reply = await answerCuriosityQuestion(pack, q);
      setCuriosityReply(reply);
      setSnapshot((prev) => ({
        ...prev,
        telemetry: {
          ...prev.telemetry,
          semanticAiCalls: prev.telemetry.semanticAiCalls + 1,
          ai1ComprehensionCalls: prev.telemetry.ai1ComprehensionCalls + 1,
          lastLatencyMs: reply.latencyMs,
          lastTierUsed: "SEMANTIC_AI",
          lastDecisionMode: "AI_COMPREHEND_NOVEL_INPUT",
        },
      }));
    } finally {
      setCuriosityBusy(false);
    }
  };

  const totalTutorTurns =
    snapshot.telemetry.tutorEngineDecisions +
    snapshot.telemetry.semanticAiCalls;
  const deterministicPct =
    totalTutorTurns === 0
      ? 100
      : Math.round(
          (snapshot.telemetry.tutorEngineDecisions / totalTutorTurns) * 100,
        );

  return (
    <div className={styles.appShell}>
      <header className={styles.topHeader}>
        <div className={styles.headerInner}>
          <div className={styles.brandBlock}>
            <h1 className={styles.brandTitle}>
              Scripted Adaptive Pedagogy · Reading Explorer 1
            </h1>
            <p className={styles.brandSub}>
              Gia sư Đọc hiểu Thích ứng theo Sách &amp; Kinh nghiệm Giáo viên
              1–1
            </p>
          </div>

          <div className={styles.headerActions}>
            <span
              className={styles.sourceStatus}
              data-testid="re1-source-status"
            >
              {bridgeStatus.connected
                ? `📦 RE1 Local: 176 trang · ${bridgeStatus.audioCount} MP3 · ${bridgeStatus.videoCount} MP4`
                : "📦 Chế độ Demo Độc lập"}
            </span>
            <button
              type="button"
              className={styles.keyToggleBtn}
              onClick={() => setExpertDrawerOpen((v) => !v)}
              aria-expanded={expertDrawerOpen}
              data-testid="toggle-expert-drawer"
            >
              🛠️ Chế độ Chuyên gia {expertDrawerOpen ? "▲" : "▼"}
            </button>
            <button
              type="button"
              className={styles.keyToggleBtn}
              onClick={() => setShowKeyBar((v) => !v)}
            >
              🔑 AI Key {loadOptionalGeminiKey() ? "(Đã gắn)" : "(Mặc định)"}
            </button>
          </div>
        </div>

        <nav className={styles.navTabs} aria-label="Chế độ xem hệ thống">
          <button
            type="button"
            className={`${styles.tabBtn} ${activeTab === "desk" ? styles.tabBtnActive : ""}`}
            onClick={() => setActiveTab("desk")}
            data-testid="tab-desk"
          >
            📖 Bàn Đọc Học sinh
          </button>
          <button
            type="button"
            className={`${styles.tabBtn} ${activeTab === "spatial" ? styles.tabBtnActive : ""}`}
            onClick={() => setActiveTab("spatial")}
            data-testid="tab-spatial"
          >
            🖼️ Trang Sách Thật
          </button>
          <button
            type="button"
            className={`${styles.tabBtn} ${activeTab === "memory" ? styles.tabBtnActive : ""}`}
            onClick={() => setActiveTab("memory")}
            data-testid="tab-memory"
          >
            👩‍🏫 Lớp 1–1 &amp; Ký ức
          </button>
          <button
            type="button"
            className={`${styles.tabBtn} ${activeTab === "index" ? styles.tabBtnActive : ""}`}
            onClick={() => setActiveTab("index")}
            data-testid="tab-index"
          >
            📚 Sổ tay 24 Bài
          </button>
          <button
            type="button"
            className={`${styles.tabBtn} ${activeTab === "critic" ? styles.tabBtnActive : ""}`}
            onClick={() => setActiveTab("critic")}
            data-testid="tab-critic"
          >
            🛡️ Kiểm định Gói bài
          </button>
          <button
            type="button"
            className={`${styles.tabBtn} ${activeTab === "reviewer" ? styles.tabBtnActive : ""}`}
            onClick={() => setActiveTab("reviewer")}
            data-testid="tab-reviewer"
          >
            ⚖️ Hội đồng Duyệt bài
          </button>
        </nav>
      </header>

      {showKeyBar ? (
        <div className={styles.keyBar}>
          <div className={styles.keyBarInner}>
            <span>
              Tùy chọn gắn khóa Gemini API cho nhánh xử lý/tạo nội dung mới
              (AI-1 &amp; AI-2):
            </span>
            <input
              type="password"
              className={styles.keyInput}
              value={geminiKeyDraft}
              onChange={(e) => setGeminiKeyDraft(e.target.value)}
              placeholder="AIza... (chỉ lưu cục bộ trên trình duyệt demo)"
              aria-label="Gemini API Key cho Semantic AI"
            />
            <button
              type="button"
              className={styles.keyToggleBtn}
              onClick={() => {
                saveOptionalGeminiKey(geminiKeyDraft);
                setShowKeyBar(false);
              }}
            >
              Lưu cấu hình
            </button>
          </div>
        </div>
      ) : null}

      <main className={styles.mainContainer}>
        {activeTab === "spatial" ? (
          <RealPageWorkbench
            snapshot={snapshot}
            onSnapshotChange={setSnapshot}
          />
        ) : null}

        {activeTab === "reviewer" ? <ReviewerScorecardView /> : null}

        {activeTab === "memory" ? (
          <LearnerMemoryInspector
            snapshot={snapshot}
            currentPack={pack}
            onSnapshotChange={(next) => {
              setSnapshot(next);
              setSessionWarmupItems(buildPreSessionWarmup(next));
              setWarmupDismissed(false);
            }}
          />
        ) : null}

        {activeTab === "index" ? <CumulativeIndexExplorer /> : null}

        {activeTab === "critic" ? <AuditorCriticLab /> : null}

        {activeTab === "desk" ? (
          <>
            {/* Sleek Student Lesson & Persona Bar (keeps Passage above the fold on 1366x768) */}
            <section
              className={styles.studentTopBar}
              aria-label="Chọn bài đọc và hành trình học sinh"
            >
              <div className={styles.unitButtons}>
                {DEMO_UNIT_ORDER.map((code) => (
                  <button
                    key={code}
                    type="button"
                    className={`${styles.unitBtn} ${unitCode === code ? styles.unitBtnActive : ""}`}
                    onClick={() => switchUnit(code)}
                    data-testid={`select-unit-${code}`}
                  >
                    Unit {code}
                    {code === "1B" ? " + Video" : ""}
                  </button>
                ))}
              </div>

              <div className={styles.personaInline}>
                <label
                  className={styles.personaInlineLabel}
                  htmlFor="persona-select"
                >
                  Hồ sơ:
                </label>
                <select
                  id="persona-select"
                  className={styles.personaSelect}
                  value={snapshot.personaId}
                  onChange={(e) =>
                    handlePersonaChange(
                      e.target.value as LearnerSnapshot["personaId"],
                    )
                  }
                  data-testid="persona-select"
                >
                  <option value="new-1a">Học sinh mới · Bắt đầu Unit 1A</option>
                  <option value="continuing-1b">
                    Buổi 2 · Đã học 1A → Sang 1B (Ôn 45s + Cấp 3A)
                  </option>
                  <option value="journey-4a">
                    Hành trình dài hạn · Đã qua 1A/1B → Sang Unit 4A
                  </option>
                </select>
              </div>
            </section>

            {/* Collapsible Expert / Inspector Drawer (Closed by Default for Clean Student View) */}
            {expertDrawerOpen ? (
              <section
                className={styles.expertDrawer}
                aria-label="Ngăn thông số kỹ thuật Chuyên gia & Giáo viên"
                data-testid="expert-drawer-panel"
              >
                <div className={styles.ribbonCard}>
                  <span className={styles.ribbonLabel}>
                    Ngân sách Ma sát Nhận thức F(t)
                  </span>
                  <FrictionCooldownBadge
                    budget={budget}
                    onClear={() => setBudget((b) => clearFrictionCooldown(b))}
                  />
                </div>

                <div className={styles.ribbonCard}>
                  <span className={styles.ribbonLabel}>
                    Phân tải Tất định (Auditor/Tutor) vs AI (AI-1 / AI-2)
                  </span>
                  <div className={styles.telemetryRow}>
                    <span>
                      <strong>Kịch bản &amp; Luật Tất định:</strong>{" "}
                      {snapshot.telemetry.tutorEngineDecisions} lượt (
                      {deterministicPct}% · bắt{" "}
                      {snapshot.telemetry.deterministicL1Catches} lỗi L1)
                    </span>
                    <span>
                      <strong>AI-1 (Hiểu ý/câu mới):</strong>{" "}
                      {snapshot.telemetry.ai1ComprehensionCalls} lượt
                    </span>
                    <span>
                      <strong>AI-2 (Tạo bài song song):</strong>{" "}
                      {snapshot.telemetry.ai2GenerationCalls} lượt
                    </span>
                  </div>
                </div>

                {pack.unitTutorDirectives ? (
                  <div className={styles.ribbonCard}>
                    <span className={styles.ribbonLabel}>
                      Luật Tất định Auditor giao cho Tutor (Unit {pack.unitCode}
                      )
                    </span>
                    <ul className={styles.directivesList}>
                      {pack.unitTutorDirectives.deterministicRulesSummaryVi.map(
                        (rule) => (
                          <li key={rule}>{rule}</li>
                        ),
                      )}
                    </ul>
                  </div>
                ) : null}
              </section>
            ) : null}

            {/* 45-Second Pre-Session Reverse Active-Recall Warmup */}
            {warmupItems.length > 0 ? (
              <section
                className={styles.warmupBanner}
                aria-label="Khởi động 45 giây truy xuất ngược"
                data-testid="pre-session-warmup"
              >
                <div className={styles.warmupHeader}>
                  <h2 className={styles.warmupTitle}>
                    ⚡ Khởi động Đầu buổi 45 giây · Nhớ lại tối đa{" "}
                    {warmupItems.length} từ quen trước khi đọc
                  </h2>
                  <button
                    type="button"
                    className={styles.smallActionBtn}
                    onClick={() => setWarmupDismissed(true)}
                  >
                    Vào bài đọc ngay ✕
                  </button>
                </div>

                <div className={styles.warmupGrid}>
                  {warmupItems.map((w) => (
                    <div
                      key={w.lemma}
                      className={styles.warmupCard}
                      data-testid={`warmup-card-${w.lemma}`}
                    >
                      <div>
                        {w.teacherPinned ? (
                          <span className={styles.teacherPinBadge}>
                            📌 Thầy/cô ghim từ lớp 1–1
                          </span>
                        ) : null}{" "}
                        Từ bài <strong>{w.firstSeenUnit}</strong> mang nghĩa:{" "}
                        <strong>&ldquo;{w.senseVi}&rdquo;</strong> — gợi ý chữ
                        cái: <code>{w.maskedHintEn}</code>
                      </div>
                      <form
                        className={styles.warmupForm}
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleWarmupCheck(w.lemma);
                        }}
                      >
                        <input
                          type="text"
                          className={styles.warmupInput}
                          value={warmupInputs[w.lemma] ?? ""}
                          onChange={(e) =>
                            setWarmupInputs((prev) => ({
                              ...prev,
                              [w.lemma]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (
                              e.key === "Enter" &&
                              e.nativeEvent.isComposing
                            ) {
                              e.preventDefault();
                            }
                          }}
                          placeholder={`Gõ từ tiếng Anh (${w.maskedHintEn})...`}
                          aria-label={`Truy xuất từ ${w.maskedHintEn}`}
                          data-testid={`warmup-input-${w.lemma}`}
                        />
                        <button
                          type="submit"
                          className={styles.unitBtn}
                          data-testid={`warmup-check-${w.lemma}`}
                        >
                          Kiểm tra
                        </button>
                      </form>
                      {warmupStatus[w.lemma] ? (
                        <p className={styles.inlineText}>
                          {warmupStatus[w.lemma]}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* 15-Second Opening Image Prediction Hook */}
            <section
              className={styles.openingCard}
              aria-label="Kích hoạt dự đoán từ hình ảnh mở đầu"
              data-testid="opening-image-hook"
            >
              <img
                className={styles.openingThumb}
                src={`/api/re1/page/${pack.passageMentalHooks.openingImagePrompt.pageNumber}`}
                alt={
                  pack.passageMentalHooks.openingImagePrompt.imageCaptionEn ??
                  `Trang mở đầu Unit ${pack.unitCode}`
                }
              />
              <div>
                <span className={styles.openingBadge}>
                  🔭 KHỞI ĐỘNG THỊ GIÁC · TRANG{" "}
                  {pack.passageMentalHooks.openingImagePrompt.pageNumber}
                </span>
                <p className={styles.openingCue}>
                  {pack.passageMentalHooks.openingImagePrompt.observationCueVi}
                </p>
                <h2 className={styles.openingTitle}>
                  {
                    pack.passageMentalHooks.openingImagePrompt
                      .predictionQuestionVi
                  }
                </h2>
                <div className={styles.hypothesisRow}>
                  {pack.passageMentalHooks.openingImagePrompt.quickHypotheses.map(
                    (hyp) => (
                      <button
                        key={hyp}
                        type="button"
                        className={`${styles.hypothesisBtn} ${selectedHypothesis === hyp ? styles.hypothesisBtnSelected : ""}`}
                        onClick={() => setSelectedHypothesis(hyp)}
                      >
                        {hyp}
                      </button>
                    ),
                  )}
                </div>
                {selectedHypothesis ? (
                  <p className={styles.hypothesisConfirm}>
                    ✨{" "}
                    {pack.passageMentalHooks.openingImagePrompt
                      .followUpValidationVi ??
                      "Giả thuyết đã sẵn sàng — giờ mình vào bài đọc để kiểm chứng nhé!"}
                  </p>
                ) : null}
              </div>
            </section>

            {/* Main Living Reading Desk */}
            <div className={styles.deskGrid}>
              <div>
                {pack.sourceMedia?.audioFile && bridgeStatus.audioCount > 0 ? (
                  <div className={styles.audioBar}>
                    <strong>
                      🎧 Nghe Audio Bài đọc ({pack.sourceMedia.audioFile}):
                    </strong>
                    <audio
                      key={pack.sourceMedia.audioFile}
                      className={styles.audioPlayer}
                      controls
                      preload="none"
                      src={`/api/re1/audio/${encodeURIComponent(pack.sourceMedia.audioFile)}`}
                    />
                  </div>
                ) : null}

                <PassageSurface
                  pack={pack}
                  activeResolution={activeResolution}
                  activeAnchorParagraph={activeAnchorParagraph}
                  evidenceHighlight={evidenceHighlight}
                  snapshot={snapshot}
                  expertMode={expertDrawerOpen}
                  onWordClick={handleWordClick}
                  onSnapshotChange={setSnapshot}
                  onCloseCard={handleCloseLexicalCard}
                />

                <PracticeAndReviewZone
                  key={`${pack.unitCode}-${snapshot.personaId}`}
                  pack={pack}
                  snapshot={snapshot}
                  re1VideoAvailable={bridgeStatus.videoCount > 0}
                  expertMode={expertDrawerOpen}
                  onSnapshotChange={setSnapshot}
                  onHighlightEvidence={(paragraphId, quote, shouldScroll) => {
                    setActiveResolution(null);
                    setActiveAnchorParagraph(null);
                    setEvidenceHighlight({ paragraphId, quote });
                    if (shouldScroll) {
                      document
                        .getElementById(`passage-para-${paragraphId}`)
                        ?.scrollIntoView({
                          behavior: "smooth",
                          block: "center",
                        });
                    }
                  }}
                />
              </div>

              <aside className={styles.companionStack}>
                {/* Original Book Scan Viewer */}
                <section
                  className={styles.sideCard}
                  aria-label="Đối chiếu trang sách gốc Reading Explorer 1"
                >
                  <h3 className={styles.sideTitle}>
                    📄 Trang sách Reading Explorer 1
                  </h3>
                  <div className={styles.pageButtons}>
                    {(pack.sourceMedia?.bookPages ?? [8, 9]).map((pg) => (
                      <button
                        key={pg}
                        type="button"
                        className={`${styles.smallActionBtn} ${selectedBookPage === pg ? styles.unitBtnActive : ""}`}
                        onClick={() => setSelectedBookPage(pg)}
                      >
                        Trang {pg}
                      </button>
                    ))}
                  </div>
                  <img
                    className={styles.bookScanImg}
                    src={`/api/re1/page/${selectedBookPage}`}
                    alt={`Reading Explorer 1 Trang ${selectedBookPage}`}
                  />
                </section>

                {/* On-Demand Curiosity Companion */}
                <section
                  className={styles.sideCard}
                  aria-label="Góc Hỏi Tò Mò cùng Gia sư"
                >
                  <h3 className={styles.sideTitle}>
                    🌱 Góc Khám phá &amp; Hỏi Tò mò Mở
                  </h3>
                  <p className={styles.curiosityNote}>
                    Có điều gì thú vị về thiên nhiên hay vũ trụ trong bài làm em
                    thắc mắc thêm không? Gia sư sẽ giải đáp dựa trên bài đọc:
                  </p>
                  <div className={styles.quickCuriosityRow}>
                    <button
                      type="button"
                      className={styles.smallActionBtn}
                      onClick={(e) => {
                        const sample = CURIOSITY_CHIPS[pack.unitCode] ?? "";
                        setCuriosityQuestion(sample);
                        void handleCuriositySubmit(e, sample);
                      }}
                      data-testid="sample-curiosity-btn"
                    >
                      💡 Thử hỏi nhanh câu tò mò mẫu
                    </button>
                  </div>
                  <form
                    className={styles.curiosityForm}
                    onSubmit={(e) => void handleCuriositySubmit(e)}
                  >
                    <input
                      type="text"
                      className={styles.curiosityInput}
                      value={curiosityQuestion}
                      onChange={(e) => setCuriosityQuestion(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && e.nativeEvent.isComposing) {
                          e.preventDefault();
                        }
                      }}
                      placeholder="Hỏi bất kỳ điều gì em tò mò về bài đọc này..."
                      aria-label="Câu hỏi tò mò ngoài kịch bản"
                    />
                    <button
                      type="submit"
                      className={styles.unitBtn}
                      disabled={curiosityBusy}
                    >
                      {curiosityBusy
                        ? "✍️ Gia sư đang tìm dẫn chứng..."
                        : "Gửi câu hỏi cho Gia sư"}
                    </button>
                  </form>
                  {curiosityReply ? (
                    <div
                      className={styles.curiosityReply}
                      data-testid="curiosity-reply-box"
                    >
                      <p className={styles.inlineText}>
                        {curiosityReply.replyVi}
                      </p>
                      <p className={styles.inlineText}>
                        <strong>📌 {curiosityReply.anchoredEvidenceVi}</strong>
                      </p>
                    </div>
                  ) : null}
                </section>
              </aside>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}
