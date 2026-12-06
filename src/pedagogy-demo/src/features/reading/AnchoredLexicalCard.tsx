import { useEffect, useRef, useState } from "react";
import type { LearnerSnapshot, PedagogyPack } from "../../engine/contracts.ts";
import {
  confirmReceptiveRecallInMemory,
  regressMasteryOnForgetInMemory,
} from "../../engine/learnerMemoryStore.ts";
import {
  evaluateFreeTextWordGuess,
  generateParallelPracticeItem,
  type ParallelPracticeItemResult,
  type SemanticGuessResult,
} from "../../engine/semanticAiBridge.ts";
import {
  evaluateQuickOptionGuess,
  getShuffledQuickOptions,
  type WordClickResolution,
} from "../../engine/tutorEngine.ts";
import styles from "./AnchoredLexicalCard.module.css";

interface AnchoredLexicalCardProps {
  pack: PedagogyPack;
  resolution: WordClickResolution;
  snapshot: LearnerSnapshot;
  expertMode: boolean;
  onSnapshotChange: (next: LearnerSnapshot) => void;
  onClose: () => void;
}

const GEAR_META = {
  GEAR_1_INSTANT_FLOW: {
    badge: "⚡ GIẢI NHANH GIỮ MẠCH (3s)",
    className: styles.cardGear1,
  },
  GEAR_2_GUIDED_DISCOVERY: {
    badge: "🔍 SUY LUẬN TỪ MANH MỐI (6–10s)",
    className: styles.cardGear2,
  },
  GEAR_3A_EPISODIC_RECALL: {
    badge: "🐬 KÝ ỨC TỪ BÀI TRƯỚC",
    className: styles.cardGear3a,
  },
  GEAR_3B_MNEMONIC_LOCK: {
    badge: "📌 MẸO GHIM NHỚ NHANH",
    className: styles.cardGear3b,
  },
  GUARD_LOCKED_BLANK: {
    badge: "🔒 ĐANG DÙNG Ở BÀI TẬP CHƯA NỘP",
    className: styles.cardGear1,
  },
} as const;

export function AnchoredLexicalCard({
  pack,
  resolution,
  snapshot,
  expertMode,
  onSnapshotChange,
  onClose,
}: AnchoredLexicalCardProps) {
  const openedAtRef = useRef<number>(Date.now());
  const abortRef = useRef<AbortController | null>(null);

  const [fallbackUsed, setFallbackUsed] = useState(false);
  const [nudgeMessageVi, setNudgeMessageVi] = useState<string | null>(null);
  const [unlockedFeedbackVi, setUnlockedFeedbackVi] = useState<string | null>(
    null,
  );
  const [meaningUnlocked, setMeaningUnlocked] = useState(
    resolution.gear === "GEAR_1_INSTANT_FLOW",
  );
  const [rescueShown3A, setRescueShown3A] = useState(false);
  const [polarityAnswered3B, setPolarityAnswered3B] = useState(false);
  const [polarityFeedbackVi, setPolarityFeedbackVi] = useState<string | null>(
    null,
  );
  const [freeGuess, setFreeGuess] = useState("");
  const [semanticBusy, setSemanticBusy] = useState(false);
  const [coachBadge, setCoachBadge] = useState<string | null>(null);

  const [parallelDrill, setParallelDrill] =
    useState<ParallelPracticeItemResult | null>(null);
  const [parallelBusy, setParallelBusy] = useState(false);
  const [parallelPickedKey, setParallelPickedKey] = useState<string | null>(
    null,
  );

  useEffect(() => {
    openedAtRef.current = Date.now();
    setFallbackUsed(false);
    setNudgeMessageVi(null);
    setUnlockedFeedbackVi(null);
    setMeaningUnlocked(resolution.gear === "GEAR_1_INSTANT_FLOW");
    setRescueShown3A(false);
    setPolarityAnswered3B(false);
    setPolarityFeedbackVi(null);
    setFreeGuess("");
    setCoachBadge(null);
    setParallelDrill(null);
    setParallelPickedKey(null);
  }, [resolution]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        abortRef.current?.abort();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      abortRef.current?.abort();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const { item, gear } = resolution;
  const meta = GEAR_META[gear];
  const shuffledOptions = getShuffledQuickOptions(
    item,
    snapshot.studentId,
    pack.unitCode,
  );

  const handleOptionSelect = (
    originalIndex: number,
    simulatedDwellMs?: number,
  ) => {
    const now = Date.now();
    const dwellMs = simulatedDwellMs ?? now - openedAtRef.current;
    const verdict = evaluateQuickOptionGuess(
      item,
      originalIndex,
      dwellMs,
      fallbackUsed,
      snapshot,
      now,
    );
    onSnapshotChange(verdict.nextSnapshot);

    if (verdict.kind === "SERIOUSNESS_NUDGE") {
      setFallbackUsed(true);
      setNudgeMessageVi(verdict.feedbackVi);
      return;
    }

    setNudgeMessageVi(null);
    setUnlockedFeedbackVi(verdict.feedbackVi);
    setMeaningUnlocked(true);
  };

  const handleFreeGuessSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!freeGuess.trim() || semanticBusy) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSemanticBusy(true);
    const dwellMs = Date.now() - openedAtRef.current;
    try {
      const result: SemanticGuessResult = await evaluateFreeTextWordGuess(
        item,
        freeGuess,
        dwellMs,
        fallbackUsed,
        pack.unitTutorDirectives?.aiSystemGuardNote,
        controller.signal,
      );

      if (!result.unlockedMeaning) {
        setFallbackUsed(true);
        setNudgeMessageVi(result.feedbackVi);
        return;
      }

      setNudgeMessageVi(null);
      setUnlockedFeedbackVi(result.feedbackVi);
      setCoachBadge(
        expertMode
          ? `${result.decisionMode} · ${result.source} (${result.latencyMs}ms)`
          : "💬 Góc nhìn Gia sư",
      );
      setMeaningUnlocked(true);

      const usedAi = result.decisionMode === "AI_COMPREHEND_NOVEL_INPUT";
      onSnapshotChange({
        ...snapshot,
        telemetry: {
          ...snapshot.telemetry,
          tutorEngineDecisions:
            snapshot.telemetry.tutorEngineDecisions + (usedAi ? 0 : 1),
          semanticAiCalls:
            snapshot.telemetry.semanticAiCalls + (usedAi ? 1 : 0),
          ai1ComprehensionCalls:
            snapshot.telemetry.ai1ComprehensionCalls + (usedAi ? 1 : 0),
          lastLatencyMs: result.latencyMs,
          lastTierUsed: usedAi ? "SEMANTIC_AI" : "AUDITOR_TUTOR",
          lastDecisionMode: result.decisionMode,
        },
      });
    } finally {
      setSemanticBusy(false);
    }
  };

  const handleRequestParallelExample = async () => {
    if (parallelBusy || parallelDrill) return;
    setParallelBusy(true);
    try {
      const generated = await generateParallelPracticeItem(pack, {
        mode: "LEXICAL_PARALLEL",
        targetId: item.lemma,
        trapOrSenseKey: item.senseVi,
        lexicalItem: item,
      });
      setParallelDrill(generated);
      onSnapshotChange({
        ...snapshot,
        telemetry: {
          ...snapshot.telemetry,
          semanticAiCalls: snapshot.telemetry.semanticAiCalls + 1,
          ai2GenerationCalls: snapshot.telemetry.ai2GenerationCalls + 1,
          lastLatencyMs: generated.latencyMs,
          lastTierUsed: "SEMANTIC_AI",
          lastDecisionMode: "AI_GENERATE_NOVEL_CONTENT",
        },
      });
    } finally {
      setParallelBusy(false);
    }
  };

  const speakWord = (slow: boolean) => {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(item.surfaceForm);
      utter.lang = "en-US";
      utter.rate = slow ? 0.82 : 1.0;
      window.speechSynthesis.speak(utter);
    }
  };

  return (
    <aside
      className={`${styles.card} ${meta.className}`}
      aria-live="polite"
      data-testid="anchored-lexical-card"
      data-gear={gear}
    >
      <div className={styles.headerRow}>
        <div className={styles.wordHeader}>
          <span className={styles.gearBadge}>{meta.badge}</span>
          <span className={styles.surfaceWord}>{item.surfaceForm}</span>
          {item.cefr ? (
            <span className={styles.cefrTag}>{item.cefr}</span>
          ) : null}
          <button
            type="button"
            className={styles.ghostBtn}
            onClick={() => speakWord(false)}
            aria-label={`Nghe phát âm chuẩn ${item.surfaceForm}`}
          >
            🔊 1.0x
          </button>
          <button
            type="button"
            className={styles.ghostBtn}
            onClick={() => speakWord(true)}
            aria-label={`Nghe phát âm chậm ${item.surfaceForm}`}
          >
            🐢 0.85x
          </button>
          {coachBadge ? (
            <span className={styles.warmTag}>{coachBadge}</span>
          ) : null}
        </div>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={onClose}
          aria-label="Đóng thẻ từ vựng và đọc tiếp"
          data-testid="close-lexical-card"
        >
          Đọc tiếp ✕
        </button>
      </div>

      {gear === "GUARD_LOCKED_BLANK" ? (
        <p className={styles.promptText} data-testid="locked-blank-guard-msg">
          Từ <strong>&ldquo;{item.surfaceForm}&rdquo;</strong> đang xuất hiện
          trong phần <em>Vocabulary Practice</em> bên dưới! Em thử dựa vào vị
          trí ngữ pháp trong câu để hoàn thành bài tập trước khi mở từ điển nhé.
        </p>
      ) : null}

      {resolution.downshiftReason ? (
        <p className={styles.downshiftNotice} data-testid="downshift-banner">
          🌊 Bảo vệ mạch đọc mượt:{" "}
          {resolution.downshiftReason === "PARAGRAPH_CAP_REACHED"
            ? `Đoạn [${resolution.anchorParagraphId}] đã có nhịp suy luận sâu`
            : resolution.downshiftReason === "WORKING_MEMORY_OVERLOAD"
              ? "Em vừa tra liên tiếp nhiều từ nên Gia sư mở nghĩa nhanh để không mỏi mắt"
              : "Em vừa suy luận từ mới cách đây ít giây"}{" "}
          → Mở nhanh nghĩa trong 3 giây!
        </p>
      ) : null}

      {gear === "GEAR_2_GUIDED_DISCOVERY" && !meaningUnlocked ? (
        <div>
          <p className={styles.promptText}>{item.discoveryQuestionVi}</p>
          {nudgeMessageVi ? (
            <div className={styles.nudgeAlert} data-testid="seriousness-nudge">
              💡 {nudgeMessageVi}
            </div>
          ) : null}

          <div className={styles.optionsGrid}>
            {shuffledOptions.map(({ option, originalIndex }) => (
              <button
                key={option.label}
                type="button"
                className={styles.optionBtn}
                onClick={() => handleOptionSelect(originalIndex)}
                data-testid={`guess-option-${originalIndex}`}
              >
                {option.label}
              </button>
            ))}
            {expertMode && !fallbackUsed ? (
              <button
                type="button"
                className={styles.ghostBtn}
                onClick={() => handleOptionSelect(0, 350)}
                title="Kiểm thử Seriousness Gate khi bấm dưới 650ms"
                data-testid="simulate-rushed-click"
              >
                ⚡ Giả lập bấm vội (&lt;650ms)
              </button>
            ) : !fallbackUsed ? (
              <button
                type="button"
                className={styles.ghostBtn}
                onClick={() => handleOptionSelect(0, 350)}
                data-testid="simulate-rushed-click"
              >
                ⚡ Thử bấm vội (&lt;0.65s)
              </button>
            ) : null}
          </div>

          <form
            className={styles.freeGuessForm}
            onSubmit={(e) => void handleFreeGuessSubmit(e)}
          >
            <input
              type="text"
              className={styles.freeGuessInput}
              value={freeGuess}
              onChange={(e) => setFreeGuess(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.nativeEvent.isComposing) {
                  e.preventDefault();
                }
              }}
              placeholder="Hoặc tự gõ 2–4 từ theo cách hiểu riêng của em..."
              aria-label="Gõ dự đoán nghĩa tự do"
              data-testid="free-guess-input"
            />
            <button
              type="submit"
              className={styles.submitBtn}
              disabled={semanticBusy}
              data-testid="free-guess-submit"
            >
              {semanticBusy ? "👀 Đang đọc ý của em..." : "Gửi cách hiểu"}
            </button>
          </form>
        </div>
      ) : null}

      {gear === "GEAR_3A_EPISODIC_RECALL" && !meaningUnlocked ? (
        <div>
          <p className={styles.promptText}>
            {resolution.priorEncounter?.episodicStoryCueVi}
          </p>
          {rescueShown3A ? (
            <div
              className={styles.nudgeAlert}
              data-testid="episodic-rescue-hint"
            >
              🛟 Gợi ý thêm nè: {resolution.priorEncounter?.gentleRescueHintVi}
            </div>
          ) : null}
          <div className={styles.optionsGrid}>
            <button
              type="button"
              className={styles.submitBtn}
              onClick={() => {
                if (!rescueShown3A) {
                  onSnapshotChange(
                    confirmReceptiveRecallInMemory(
                      snapshot,
                      item.lemma,
                      Date.now(),
                      false,
                    ),
                  );
                }
                setUnlockedFeedbackVi(
                  `Tuyệt lắm! Ký ức từ Unit ${resolution.priorEncounter?.unitCode ?? "trước"} đã nối liền mạch sang bài mới!`,
                );
                setMeaningUnlocked(true);
              }}
              data-testid="episodic-remembered-btn"
            >
              Em nhớ ra nghĩa rồi! Mở đối chiếu
            </button>
            {!rescueShown3A ? (
              <button
                type="button"
                className={styles.optionBtn}
                onClick={() => {
                  setRescueShown3A(true);
                  onSnapshotChange(
                    regressMasteryOnForgetInMemory(
                      snapshot,
                      item.lemma,
                      Date.now(),
                      pack.unitCode,
                    ),
                  );
                }}
                data-testid="episodic-rescue-btn"
              >
                Nhắc thêm giúp em 1 chút
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {gear === "GEAR_3B_MNEMONIC_LOCK" ? (
        <div>
          <p className={styles.promptText}>
            {item.reclickPolarityQuestionVi ??
              `Từ "${item.surfaceForm}" vừa gặp lúc nãy trong bài nè 👀 — chọn nhanh chiều nghĩa đúng để khóa mẹo nhớ nhé!`}
          </p>
          {!polarityAnswered3B ? (
            <div className={styles.optionsGrid}>
              {(item.reclickPolarityOptions ?? []).map((pol, idx) => (
                <button
                  key={pol.label}
                  type="button"
                  className={styles.optionBtn}
                  onClick={() => {
                    setPolarityAnswered3B(true);
                    setMeaningUnlocked(true);
                    setPolarityFeedbackVi(
                      pol.isCorrect
                        ? "Chính xác chiều nghĩa! Khóa thêm mẹo hình ảnh bên dưới để không quên nữa nhé:"
                        : "Hơi ngược chiều một chút — ghim ngay mẹo nhớ nhanh bên dưới để phân biệt dứt điểm nhé:",
                    );
                  }}
                  data-testid={`polarity-option-${idx}`}
                >
                  {pol.label}
                </button>
              ))}
              <button
                type="button"
                className={styles.ghostBtn}
                onClick={() => {
                  setPolarityAnswered3B(true);
                  setMeaningUnlocked(true);
                }}
                data-testid="mnemonic-unlock-btn"
              >
                Xem mẹo ghim trí nhớ ngay
              </button>
            </div>
          ) : null}
          {polarityAnswered3B || meaningUnlocked ? (
            <div className={styles.mnemonicBox} data-testid="mnemonic-box">
              {polarityFeedbackVi ? (
                <p className={styles.polarityFeedback}>{polarityFeedbackVi}</p>
              ) : null}
              <div>
                🔑 <strong>Mẹo Ghim Trí Nhớ:</strong>{" "}
                {item.mnemonicReclickVi ?? item.imageryCueVi}
              </div>
              <span className={styles.pinTag}>
                ★ Đã tự động ghim vào Ưu tiên #1 của &ldquo;3 Mảnh ghép Vàng 90
                giây&rdquo; cuối bài!
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      {meaningUnlocked ? (
        <div className={styles.meaningBox} data-testid="unlocked-meaning-box">
          {unlockedFeedbackVi ? (
            <p className={styles.feedbackBanner}>{unlockedFeedbackVi}</p>
          ) : null}
          <p className={styles.simpleEn}>
            <strong>Simple English:</strong> {item.simpleEnglish}
          </p>
          <p className={styles.imagery}>{item.imageryCueVi}</p>
          <p className={styles.senseVi}>👉 Nghĩa trong câu: {item.senseVi}</p>
          {item.wordFamilyNote ? (
            <p className={styles.wordFamily}>
              <strong>Họ từ (Word Family):</strong> {item.wordFamilyNote}
            </p>
          ) : null}

          {!parallelDrill ? (
            <div className={styles.parallelTriggerRow}>
              <button
                type="button"
                className={styles.ghostBtn}
                disabled={parallelBusy}
                onClick={() => void handleRequestParallelExample()}
                data-testid="lexical-parallel-ai2-btn"
              >
                {parallelBusy
                  ? "✍️ Gia sư đang chọn 1 ví dụ gần gũi riêng cho em..."
                  : "🌱 Cần thêm 1 ví dụ gần gũi khác ngoài bài đọc?"}
              </button>
            </div>
          ) : (
            <div
              className={styles.parallelBox}
              data-testid="lexical-parallel-ai2-box"
            >
              <span className={styles.warmTag}>
                ✨ Ví dụ mở rộng dành riêng cho em
                {expertMode
                  ? ` · ${parallelDrill.source}${parallelDrill.cached ? " (Cached)" : ""}`
                  : ""}
              </span>
              <p className={styles.parallelBridge}>{parallelDrill.bridgeVi}</p>
              <blockquote className={styles.parallelQuote}>
                &ldquo;{parallelDrill.parallelTextEn}&rdquo;
              </blockquote>
              <p className={styles.parallelAction}>
                {parallelDrill.actionPromptVi}
              </p>
              <div className={styles.optionsGrid}>
                {parallelDrill.options.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    className={`${styles.optionBtn} ${
                      parallelPickedKey === opt.key
                        ? opt.isCorrect
                          ? styles.optionBtnCorrect
                          : styles.optionBtnWrong
                        : ""
                    }`}
                    onClick={() => setParallelPickedKey(opt.key)}
                  >
                    <strong>{opt.key}.</strong> {opt.label}
                  </button>
                ))}
              </div>
              {parallelPickedKey ? (
                <p className={styles.parallelTakeaway}>
                  💡 {parallelDrill.takeawayVi}
                </p>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </aside>
  );
}
