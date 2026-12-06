import { useState } from "react";
import type {
  ChoiceTrapType,
  GoldenCandidate,
  LearnerSnapshot,
  PedagogyPack,
  ReadingSkillType,
} from "../../engine/contracts.ts";
import {
  confirmReceptiveRecallInMemory,
  markQuestionAidedInMemory,
  promoteActiveProductionInMemory,
  recordParallelRemediationAttemptInMemory,
} from "../../engine/learnerMemoryStore.ts";
import {
  evaluateTransferSentence,
  generateParallelPracticeItem,
  type ParallelPracticeItemResult,
  type TransferEvaluationResult,
} from "../../engine/semanticAiBridge.ts";
import {
  evaluateComprehensionSelection,
  findProactiveSkillWarning,
  selectGoldenReviewItems,
} from "../../engine/tutorEngine.ts";
import styles from "./PracticeAndReviewZone.module.css";

interface PracticeAndReviewZoneProps {
  pack: PedagogyPack;
  snapshot: LearnerSnapshot;
  re1VideoAvailable: boolean;
  expertMode: boolean;
  onSnapshotChange: (next: LearnerSnapshot) => void;
  onHighlightEvidence: (
    paragraphId: string,
    quote: string,
    shouldScroll: boolean,
  ) => void;
}

export function PracticeAndReviewZone({
  pack,
  snapshot,
  re1VideoAvailable,
  expertMode,
  onSnapshotChange,
  onHighlightEvidence,
}: PracticeAndReviewZoneProps) {
  const [shownSocraticStep1, setShownSocraticStep1] = useState<
    Record<string, boolean>
  >({});
  const [shownStep2Rescue, setShownStep2Rescue] = useState<
    Record<string, boolean>
  >({});
  const [questionWrongTries, setQuestionWrongTries] = useState<
    Record<string, number>
  >({});
  const [lastWrongTrapByQ, setLastWrongTrapByQ] = useState<
    Record<string, ChoiceTrapType>
  >({});
  const [selectedChoices, setSelectedChoices] = useState<
    Record<string, string>
  >({});
  const [sessionSkillTraps, setSessionSkillTraps] = useState<
    Partial<Record<ReadingSkillType, number>>
  >({});

  const [parallelItems, setParallelItems] = useState<
    Record<string, ParallelPracticeItemResult>
  >({});
  const [parallelBusyQ, setParallelBusyQ] = useState<string | null>(null);
  const [parallelAnswers, setParallelAnswers] = useState<
    Record<string, string>
  >({});

  const [vocabStep, setVocabStep] = useState<Record<string, number>>({});
  const [vocabSelected, setVocabSelected] = useState<Record<string, string>>(
    {},
  );
  const [videoSelected, setVideoSelected] = useState<string | null>(null);

  const [transferInputs, setTransferInputs] = useState<Record<string, string>>(
    {},
  );
  const [transferResults, setTransferResults] = useState<
    Record<string, TransferEvaluationResult>
  >({});
  const [transferBusyKey, setTransferBusyKey] = useState<string | null>(null);
  const [microDrillPicked, setMicroDrillPicked] = useState<
    Record<string, string>
  >({});

  const sessionClickedWordsCount = Object.values(snapshot.lexicalMemory).filter(
    (r) => r.sessionClicks > 0,
  ).length;

  const completedSentenceKeys = new Set<string>(
    Object.keys(transferResults).map((k) => k.toLowerCase()),
  );

  const goldenItems = selectGoldenReviewItems(
    pack,
    snapshot,
    sessionSkillTraps,
    completedSentenceKeys,
  );

  const handleSelectChoice = (questionId: string, choiceKey: string) => {
    const q = pack.questionDiagnostics.find(
      (item) => item.questionId === questionId,
    );
    if (!q) return;

    setSelectedChoices((prev) => ({ ...prev, [questionId]: choiceKey }));
    const outcome = evaluateComprehensionSelection(q, choiceKey, snapshot);
    onSnapshotChange(outcome.nextSnapshot);
    // Highlight evidence in PassageSurface WITHOUT hijacking scroll position away from the trap card
    onHighlightEvidence(q.evidenceParagraph, q.evidenceQuoteExact, false);

    if (!outcome.isCorrect) {
      setQuestionWrongTries((prev) => ({
        ...prev,
        [questionId]: (prev[questionId] ?? 0) + 1,
      }));
      setLastWrongTrapByQ((prev) => ({
        ...prev,
        [questionId]: outcome.trapDetail.trapType,
      }));
      setSessionSkillTraps((prev) => ({
        ...prev,
        [q.skillType]: (prev[q.skillType] ?? 0) + 1,
      }));
    }
  };

  const handleRequestRcParallel = async (questionId: string) => {
    const q = pack.questionDiagnostics.find(
      (item) => item.questionId === questionId,
    );
    if (!q || parallelBusyQ || parallelItems[questionId]) return;
    setParallelBusyQ(questionId);
    try {
      const trapKey =
        lastWrongTrapByQ[questionId] ??
        q.tutorNotes?.aiRemediationSpec.targetTrapType ??
        "WRONG_PARAGRAPH_MIX";
      const generated = await generateParallelPracticeItem(pack, {
        mode: "RC_PARALLEL",
        targetId: q.questionId,
        trapOrSenseKey: trapKey,
        question: q,
      });
      setParallelItems((prev) => ({ ...prev, [questionId]: generated }));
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
      setParallelBusyQ(null);
    }
  };

  const handleAnswerParallelItem = (
    questionId: string,
    skillType: ReadingSkillType,
    optKey: string,
    isCorrect: boolean,
  ) => {
    setParallelAnswers((prev) => ({ ...prev, [questionId]: optKey }));
    // Psychometric separation: AI-2 remediation updates remediationHits, NEVER correctFirstTry!
    const next = recordParallelRemediationAttemptInMemory(
      snapshot,
      skillType,
      isCorrect,
    );
    onSnapshotChange(next);
    if (isCorrect) {
      setSessionSkillTraps((prev) => ({
        ...prev,
        [skillType]: Math.max(0, (prev[skillType] ?? 1) - 1),
      }));
    }
  };

  const handleTransferSubmit = async (candidate: GoldenCandidate) => {
    const key = candidate.lemmaOrSkill;
    const sentence = transferInputs[key] ?? "";
    if (!sentence.trim() || transferBusyKey) return;
    setTransferBusyKey(key);
    try {
      const lexicalItem = pack.lexicalBlueprint.find(
        (item) => item.lemma.toLowerCase() === key.toLowerCase(),
      );
      const evalRes = await evaluateTransferSentence(
        key,
        candidate.transferMiniPromptVi,
        sentence,
        {
          sampleModelEn: candidate.sampleModelAnswerEn,
          lexicalItem,
          goldenCandidate: candidate,
          unitGuardNote: pack.unitTutorDirectives?.aiSystemGuardNote,
        },
      );
      setTransferResults((prev) => ({ ...prev, [key]: evalRes }));

      const usedAi = evalRes.decisionMode === "AI_COMPREHEND_NOVEL_INPUT";
      let next: LearnerSnapshot = {
        ...snapshot,
        telemetry: {
          ...snapshot.telemetry,
          tutorEngineDecisions:
            snapshot.telemetry.tutorEngineDecisions + (usedAi ? 0 : 1),
          deterministicL1Catches:
            snapshot.telemetry.deterministicL1Catches +
            (evalRes.matchedL1Rule ? 1 : 0),
          semanticAiCalls:
            snapshot.telemetry.semanticAiCalls + (usedAi ? 1 : 0),
          ai1ComprehensionCalls:
            snapshot.telemetry.ai1ComprehensionCalls + (usedAi ? 1 : 0),
          lastLatencyMs: evalRes.latencyMs,
          lastTierUsed: usedAi ? "SEMANTIC_AI" : "AUDITOR_TUTOR",
          lastDecisionMode: evalRes.decisionMode,
        },
      };

      if (evalRes.accepted && candidate.kind !== "skill") {
        next = promoteActiveProductionInMemory(
          next,
          key,
          evalRes.polishedSentenceEn || sentence,
          Date.now(),
          evalRes.productionStatus ?? "verified",
        );
      }
      onSnapshotChange(next);
    } finally {
      setTransferBusyKey(null);
    }
  };

  const handleGoldenMicroDrillPick = (
    candidate: GoldenCandidate,
    optId: string,
    isCorrect: boolean,
  ) => {
    const key = candidate.lemmaOrSkill;
    setMicroDrillPicked((prev) => ({ ...prev, [key]: optId }));
    if (candidate.kind === "skill") {
      const skillKey = key.toUpperCase() as ReadingSkillType;
      onSnapshotChange(
        recordParallelRemediationAttemptInMemory(snapshot, skillKey, isCorrect),
      );
      return;
    }
    if (isCorrect) {
      onSnapshotChange(
        confirmReceptiveRecallInMemory(snapshot, key, Date.now(), false),
      );
    }
  };

  const videoExcerpt = pack.sourceMedia?.videoExcerpt;

  return (
    <div className={styles.zoneStack}>
      {/* 1. Reading Comprehension Trap Surgery */}
      <section className={styles.panel} aria-label="Chẩn đoán bẫy đọc hiểu">
        <div className={styles.panelHeader}>
          <h3 className={styles.panelTitle}>
            🎯 Reading Comprehension · Đối chiếu Bằng chứng &amp; Gỡ Bẫy
          </h3>
          <span className={styles.badgePill}>
            {pack.questionDiagnostics.length}/5 câu chuẩn sách
          </span>
        </div>

        {pack.unitTutorDirectives ? (
          <p className={styles.skillBanner}>
            🧭 <strong>Chiến lược trọng tâm của Unit:</strong>{" "}
            {pack.unitTutorDirectives.bookSkillFocus}
          </p>
        ) : null}

        {pack.questionDiagnostics.map((q) => {
          const proactive = findProactiveSkillWarning(pack, q, snapshot);
          const chosen = selectedChoices[q.questionId];
          const chosenTrap = chosen ? q.choiceTraps[chosen] : null;
          const step1Open = Boolean(shownSocraticStep1[q.questionId]);
          const step2Open = Boolean(shownStep2Rescue[q.questionId]);
          const wrongTries = questionWrongTries[q.questionId] ?? 0;
          const parallelItem = parallelItems[q.questionId];
          const parallelPicked = parallelAnswers[q.questionId];

          // Progressive "One Rescue Button at a Time" rule:
          // - Can open Step 2 after 1st wrong try OR after reading Step 1
          const showStep2Button =
            !step2Open &&
            Boolean(q.tutorNotes?.step2DeterministicRescueVi) &&
            (wrongTries >= 1 || step1Open);
          // - Can open AI-2 parallel practice ONLY after Step 2 has been opened AND student had >= 1 wrong try
          const showAi2Button = step2Open && wrongTries >= 1 && !parallelItem;

          return (
            <div
              key={q.questionId}
              className={styles.questionCard}
              data-testid={`rc-card-${q.questionId}`}
            >
              {proactive ? (
                <div
                  className={styles.proactiveAlert}
                  data-testid={`proactive-tip-${q.questionId}`}
                >
                  🔗 <strong>Mẹo từ bài trước dành riêng cho em:</strong>{" "}
                  {proactive.proactiveTipVi}
                </div>
              ) : null}

              <div className={styles.questionTop}>
                <span className={styles.skillChip}>
                  {q.questionId} · Kỹ năng: {q.skillType} (Trang {q.pageNumber})
                </span>
                {!step1Open && !chosen ? (
                  <button
                    type="button"
                    className={styles.socraticBtn}
                    onClick={() => {
                      setShownSocraticStep1((prev) => ({
                        ...prev,
                        [q.questionId]: true,
                      }));
                      onSnapshotChange(
                        markQuestionAidedInMemory(snapshot, q.questionId),
                      );
                      onHighlightEvidence(
                        q.evidenceParagraph,
                        q.evidenceQuoteExact,
                        true,
                      );
                    }}
                    data-testid={`socratic-btn-${q.questionId}`}
                  >
                    🧭 Gợi ý tìm chỗ đọc
                  </button>
                ) : !step1Open ? (
                  <button
                    type="button"
                    className={styles.socraticBtn}
                    onClick={() => {
                      setShownSocraticStep1((prev) => ({
                        ...prev,
                        [q.questionId]: true,
                      }));
                      onHighlightEvidence(
                        q.evidenceParagraph,
                        q.evidenceQuoteExact,
                        true,
                      );
                    }}
                    data-testid={`socratic-btn-${q.questionId}`}
                  >
                    🧭 Gợi ý tìm chỗ đọc
                  </button>
                ) : null}
              </div>

              <p className={styles.questionPrompt}>{q.promptEn}</p>

              {step1Open ? (
                <div
                  className={styles.socraticHintBox}
                  data-testid={`socratic-hint-${q.questionId}`}
                >
                  <div>🧭 {q.socraticStep1Vi}</div>
                  {showStep2Button ? (
                    <div className={styles.progressiveActionRow}>
                      <button
                        type="button"
                        className={styles.step2Btn}
                        onClick={() =>
                          setShownStep2Rescue((prev) => ({
                            ...prev,
                            [q.questionId]: true,
                          }))
                        }
                        data-testid={`step2-rescue-btn-${q.questionId}`}
                      >
                        🔍 Vẫn phân vân? Soi sát câu chốt hơn nhé
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {step2Open && q.tutorNotes?.step2DeterministicRescueVi ? (
                <div
                  className={styles.step2RescueBox}
                  data-testid={`step2-rescue-box-${q.questionId}`}
                >
                  🔎 <strong>Soi sát câu chốt:</strong>{" "}
                  {q.tutorNotes.step2DeterministicRescueVi}
                </div>
              ) : null}

              <div className={styles.choiceList}>
                {Object.entries(q.options).map(([letter, label]) => {
                  const isChosen = chosen === letter;
                  const trap = q.choiceTraps[letter];
                  const stateClass = isChosen
                    ? trap?.trapType === "CORRECT"
                      ? styles.choiceCorrect
                      : styles.choiceWrong
                    : "";
                  return (
                    <button
                      key={letter}
                      type="button"
                      className={`${styles.choiceBtn} ${stateClass}`}
                      onClick={() => handleSelectChoice(q.questionId, letter)}
                      data-testid={`rc-choice-${q.questionId}-${letter}`}
                    >
                      <strong>{letter}.</strong>
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {chosen && chosenTrap ? (
                <div
                  className={styles.trapDiagnosis}
                  data-testid={`trap-diagnosis-${q.questionId}`}
                >
                  <div>
                    <span
                      className={`${styles.trapTag} ${chosenTrap.trapType === "CORRECT" ? styles.trapTagCorrect : ""}`}
                    >
                      {expertMode
                        ? chosenTrap.trapType
                        : chosenTrap.trapType === "CORRECT"
                          ? "✅ Chính xác"
                          : `💡 Gỡ điểm vướng (${chosenTrap.trapType})`}
                    </span>
                    <span>
                      {chosenTrap.trapType === "CORRECT"
                        ? chosenTrap.explanationVi
                        : chosenTrap.coachingVi}
                    </span>
                  </div>
                  <div className={styles.paraphraseMap}>
                    <span>
                      🔍{" "}
                      <strong>
                        Cặp diễn đạt tương đương đoạn [{q.evidenceParagraph}]:
                      </strong>{" "}
                      &ldquo;{q.paraphraseMapping.inQuestion}&rdquo; ↔ &ldquo;
                      {q.paraphraseMapping.inPassage}&rdquo;
                    </span>
                    <button
                      type="button"
                      className={styles.jumpLinkBtn}
                      onClick={() =>
                        onHighlightEvidence(
                          q.evidenceParagraph,
                          q.evidenceQuoteExact,
                          true,
                        )
                      }
                    >
                      ↗ Cuộn tới đoạn [{q.evidenceParagraph}]
                    </button>
                  </div>

                  {/* Single next-step button inside diagnosis card */}
                  {!step1Open && showStep2Button ? (
                    <div className={styles.progressiveActionRow}>
                      <button
                        type="button"
                        className={styles.step2Btn}
                        onClick={() =>
                          setShownStep2Rescue((prev) => ({
                            ...prev,
                            [q.questionId]: true,
                          }))
                        }
                        data-testid={`step2-rescue-btn-${q.questionId}`}
                      >
                        🔍 Vẫn phân vân? Soi sát câu chốt hơn nhé
                      </button>
                    </div>
                  ) : null}

                  {showAi2Button ? (
                    <div className={styles.progressiveActionRow}>
                      <button
                        type="button"
                        className={styles.ai2Btn}
                        disabled={parallelBusyQ === q.questionId}
                        onClick={() =>
                          void handleRequestRcParallel(q.questionId)
                        }
                        data-testid={`ai2-parallel-btn-${q.questionId}`}
                      >
                        {parallelBusyQ === q.questionId
                          ? "✍️ Gia sư đang chọn 1 ví dụ gần gũi riêng cho em..."
                          : "🌱 Thử thêm 1 câu mini tương tự cho quen tay?"}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {parallelItem ? (
                <div
                  className={styles.parallelCard}
                  data-testid={`ai2-parallel-box-${q.questionId}`}
                >
                  <div className={styles.parallelHeader}>
                    <span className={styles.warmBadge}>
                      ✨ Ví dụ mở rộng dành riêng cho em
                    </span>
                    {expertMode ? (
                      <span className={styles.expertMeta}>
                        {parallelItem.source} · {parallelItem.latencyMs}ms
                        {parallelItem.cached ? " · Cached" : ""}
                      </span>
                    ) : null}
                  </div>
                  <p className={styles.parallelBridge}>
                    {parallelItem.bridgeVi}
                  </p>
                  <blockquote className={styles.transcriptQuote}>
                    &ldquo;{parallelItem.parallelTextEn}&rdquo;
                  </blockquote>
                  <p className={styles.questionPrompt}>
                    {parallelItem.actionPromptVi}
                  </p>
                  <div className={styles.choiceList}>
                    {parallelItem.options.map((opt) => {
                      const pickedThis = parallelPicked === opt.key;
                      const cls = pickedThis
                        ? opt.isCorrect
                          ? styles.choiceCorrect
                          : styles.choiceWrong
                        : "";
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          className={`${styles.choiceBtn} ${cls}`}
                          onClick={() =>
                            handleAnswerParallelItem(
                              q.questionId,
                              q.skillType,
                              opt.key,
                              opt.isCorrect,
                            )
                          }
                          data-testid={`ai2-option-${q.questionId}-${opt.key}`}
                        >
                          <strong>{opt.key}.</strong>
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {parallelPicked ? (
                    <p
                      className={styles.parallelTakeaway}
                      data-testid={`ai2-takeaway-${q.questionId}`}
                    >
                      💡 {parallelItem.takeawayVi}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </section>

      {/* 2. Grammar-Slot-First Vocabulary Practice */}
      <section
        className={styles.panel}
        aria-label="Điền từ theo vị trí ngữ pháp"
      >
        <div className={styles.panelHeader}>
          <h3 className={styles.panelTitle}>
            🧩 Vocabulary Practice · Nhận diện Từ loại trước, Ngữ nghĩa sau
          </h3>
          <span className={styles.badgePill}>
            Grammar Slot → Meaning Bridge
          </span>
        </div>

        {pack.vocabPracticeGuides.map((vp) => {
          const step = vocabStep[vp.itemId] ?? 0;
          const picked = vocabSelected[vp.itemId];
          const isRight =
            picked?.toLowerCase() === vp.targetLemma.toLowerCase();

          return (
            <div
              key={vp.itemId}
              className={styles.questionCard}
              data-testid={`vp-card-${vp.itemId}`}
            >
              <div className={styles.questionTop}>
                <span className={styles.skillChip}>
                  {vp.itemId}
                  {vp.taskTypeLabel ? ` · ${vp.taskTypeLabel}` : ""}
                  {vp.pageNumber ? ` (Trang ${vp.pageNumber})` : ""}
                </span>
                <div className={styles.vocabRow}>
                  {step === 0 ? (
                    <button
                      type="button"
                      className={styles.socraticBtn}
                      onClick={() =>
                        setVocabStep((prev) => ({
                          ...prev,
                          [vp.itemId]: 1,
                        }))
                      }
                      data-testid={`vp-step1-${vp.itemId}`}
                    >
                      🧭 1. Gợi ý Từ loại ô trống
                    </button>
                  ) : step === 1 ? (
                    <button
                      type="button"
                      className={styles.step2Btn}
                      onClick={() =>
                        setVocabStep((prev) => ({ ...prev, [vp.itemId]: 2 }))
                      }
                      data-testid={`vp-step2-${vp.itemId}`}
                    >
                      🔍 2. Bắc cầu Ngữ nghĩa
                    </button>
                  ) : null}
                </div>
              </div>

              <p className={styles.questionPrompt}>{vp.sentenceWithBlankEn}</p>

              {step >= 1 ? (
                <div className={styles.socraticHintBox}>
                  📐 <strong>Bước 1 (Từ loại):</strong> {vp.grammarSlotHintVi}
                </div>
              ) : null}
              {step >= 2 ? (
                <div className={styles.step2RescueBox}>
                  💡 <strong>Bước 2 (Ngữ nghĩa):</strong> {vp.meaningBridgeVi}
                </div>
              ) : null}

              <div className={styles.vocabRow}>
                {vp.wordBank.map((word) => {
                  const selectedThis = picked === word;
                  const stateCls = selectedThis
                    ? isRight
                      ? styles.choiceCorrect
                      : styles.choiceWrong
                    : "";
                  return (
                    <button
                      key={word}
                      type="button"
                      className={`${styles.socraticBtn} ${stateCls}`}
                      onClick={() =>
                        setVocabSelected((prev) => ({
                          ...prev,
                          [vp.itemId]: word,
                        }))
                      }
                      data-testid={`vp-word-${vp.itemId}-${word}`}
                    >
                      {word}
                    </button>
                  );
                })}
              </div>

              {picked ? (
                <div className={styles.trapDiagnosis}>
                  {isRight ? (
                    <span>
                      ✅ Chính xác!{" "}
                      {vp.explanationAfterCheckVi ??
                        `"${vp.targetLemma}" khớp cả vị trí ngữ pháp lẫn ngữ nghĩa.`}
                    </span>
                  ) : (
                    <span>
                      ❌ Chưa khớp ô trống rồi!{" "}
                      {vp.tutorNotes?.l1OrTrapHintVi ??
                        "Hãy xét kỹ từ đứng ngay trước và sau chỗ trống nhé."}
                    </span>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </section>

      {/* 3. National Geographic Video Lab (when attached to Unit) */}
      {pack.sourceMedia?.videoFile && videoExcerpt ? (
        <section
          className={styles.panel}
          aria-label="Video National Geographic"
        >
          <div className={styles.panelHeader}>
            <h3 className={styles.panelTitle}>
              🎥 {pack.sourceMedia.videoTitle ?? "National Geographic Video"}
            </h3>
            <span className={styles.badgePill}>
              Verified Transcript + HTTP Range Video
            </span>
          </div>

          {re1VideoAvailable ? (
            <video
              className={styles.videoFrame}
              controls
              preload="metadata"
              src={`/api/re1/video/${encodeURIComponent(pack.sourceMedia.videoFile)}`}
            >
              Trình duyệt không hỗ trợ phát MP4.
            </video>
          ) : null}

          <blockquote className={styles.transcriptQuote}>
            &ldquo;{videoExcerpt.quoteEn}&rdquo;
          </blockquote>
          <p className={styles.questionPrompt}>
            {videoExcerpt.checkQuestionVi}
          </p>
          <div className={styles.choiceList}>
            {videoExcerpt.options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`${styles.choiceBtn} ${
                  videoSelected === opt.id
                    ? opt.isCorrect
                      ? styles.choiceCorrect
                      : styles.choiceWrong
                    : ""
                }`}
                onClick={() => setVideoSelected(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {videoSelected ? (
            <div className={styles.trapDiagnosis}>
              {
                videoExcerpt.options.find((o) => o.id === videoSelected)
                  ?.feedbackVi
              }
            </div>
          ) : null}
        </section>
      ) : null}

      {/* 4. End-of-Lesson: 3 Golden Pieces in 90 Seconds (1 Sentence + 2 Micro-Drills) */}
      <section
        className={styles.panel}
        aria-label="Tổng kết 3 Mảnh ghép Vàng trong 90 giây"
        data-testid="golden-review-section"
      >
        <div className={styles.panelHeader}>
          <h3 className={styles.panelTitle}>
            🏆 Cuối bài · &ldquo;3 Mảnh ghép Vàng trong 90 giây&rdquo;
          </h3>
          <span className={styles.badgePill}>
            1 câu tự viết + tối đa 2 phản xạ nhanh (~81s)
          </span>
        </div>

        <p className={styles.goldenHeaderNote}>
          🛡️ <strong>Cam kết Không Phạt Người Chăm Hỏi:</strong> Hôm nay em đã
          tương tác <strong>{sessionClickedWordsCount}</strong> từ trong bài,
          nhưng Gia sư chỉ chọn đúng{" "}
          <strong>{goldenItems.length} mảnh ghép</strong> đáng nhớ nhất (chỉ{" "}
          <strong>1 câu tự đặt</strong> + các bài chọn nhanh 1 chạm) để em kết
          thúc buổi học thật nhẹ nhàng!
        </p>

        {goldenItems.map(
          ({ candidate, priorityReasonVi, assignedTaskType, utilityScore }) => {
            const key = candidate.lemmaOrSkill;
            const res = transferResults[key];
            const pickedDrillOptId = microDrillPicked[key];

            return (
              <div
                key={key}
                className={styles.goldenItem}
                data-testid={`golden-item-${key}`}
              >
                <p className={styles.goldenReason}>
                  {priorityReasonVi}
                  {expertMode ? ` [U=${utilityScore}]` : ""}
                </p>

                {assignedTaskType === "ACTIVE_SENTENCE" ? (
                  <>
                    <p className={styles.questionPrompt}>
                      <strong>[{key}]</strong> {candidate.transferMiniPromptVi}
                    </p>
                    {candidate.sentenceFrameHintEn ? (
                      <p className={styles.frameHint}>
                        ✍️ {candidate.sentenceFrameHintEn}
                      </p>
                    ) : null}

                    <form
                      className={styles.transferForm}
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleTransferSubmit(candidate);
                      }}
                    >
                      <input
                        type="text"
                        className={styles.transferInput}
                        value={transferInputs[key] ?? ""}
                        onChange={(e) =>
                          setTransferInputs((prev) => ({
                            ...prev,
                            [key]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && e.nativeEvent.isComposing) {
                            e.preventDefault();
                          }
                        }}
                        placeholder={
                          candidate.sampleModelAnswerEn
                            ? `VD mẫu: ${candidate.sampleModelAnswerEn}`
                            : "Viết 1 câu tiếng Anh ngắn gắn với bản thân em..."
                        }
                        aria-label={`Đặt câu tiếng Anh với ${key}`}
                        data-testid={`transfer-input-${key}`}
                      />
                      <button
                        type="submit"
                        className={styles.primaryBtn}
                        disabled={transferBusyKey === key}
                        data-testid={`transfer-submit-${key}`}
                      >
                        {transferBusyKey === key
                          ? "👀 Đang đọc câu của em..."
                          : "Gửi Gia sư xem câu"}
                      </button>
                    </form>

                    {res ? (
                      <div
                        className={`${styles.transferFeedback} ${res.isImeWarning ? styles.imeWarningBox : ""}`}
                        data-testid={`transfer-feedback-${key}`}
                      >
                        <div className={styles.feedbackHeaderRow}>
                          <span className={styles.warmBadge}>
                            💬 Góc nhìn Gia sư
                          </span>
                          {expertMode ? (
                            <span className={styles.expertMeta}>
                              {res.decisionMode} · {res.source} ({res.latencyMs}
                              ms)
                            </span>
                          ) : null}
                        </div>
                        <p className={styles.transferLineBold}>
                          {res.accepted
                            ? "🌟 "
                            : res.isImeWarning
                              ? "⌨️ "
                              : "💡 "}
                          {res.praiseVi}
                        </p>
                        {res.polishedSentenceEn ? (
                          <p className={styles.transferLine}>
                            <strong>Gợi ý câu hoàn chỉnh:</strong>{" "}
                            <em>{res.polishedSentenceEn}</em>
                          </p>
                        ) : null}
                        <p className={styles.transferLineLast}>
                          {res.coachingNoteVi}
                        </p>
                      </div>
                    ) : null}
                  </>
                ) : candidate.microDrill ? (
                  <div data-testid={`micro-drill-${key}`}>
                    <p className={styles.questionPrompt}>
                      <strong>[{key} · Phản xạ 15 giây]</strong>{" "}
                      {candidate.microDrill.promptVi}
                    </p>
                    {candidate.microDrill.excerptEn ? (
                      <blockquote className={styles.transcriptQuote}>
                        &ldquo;{candidate.microDrill.excerptEn}&rdquo;
                      </blockquote>
                    ) : null}
                    <div className={styles.choiceList}>
                      {candidate.microDrill.options.map((opt) => {
                        const isPicked = pickedDrillOptId === opt.id;
                        const stateCls = isPicked
                          ? opt.isCorrect
                            ? styles.choiceCorrect
                            : styles.choiceWrong
                          : "";
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            className={`${styles.choiceBtn} ${stateCls}`}
                            onClick={() =>
                              handleGoldenMicroDrillPick(
                                candidate,
                                opt.id,
                                opt.isCorrect,
                              )
                            }
                            data-testid={`micro-drill-opt-${key}-${opt.id}`}
                          >
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    {pickedDrillOptId ? (
                      <div
                        className={styles.trapDiagnosis}
                        data-testid={`micro-drill-feedback-${key}`}
                      >
                        {
                          candidate.microDrill.options.find(
                            (o) => o.id === pickedDrillOptId,
                          )?.feedbackVi
                        }
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          },
        )}
      </section>
    </div>
  );
}
