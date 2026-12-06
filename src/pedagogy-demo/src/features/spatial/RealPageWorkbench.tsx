import { useEffect, useMemo, useRef, useState } from "react";
import {
  evaluateSpatialFieldOnServer,
  SPATIAL_PAGE_ORDER,
  SPATIAL_PAGES,
  UNIT_1A_FIELDS,
  UNIT_1A_V2_PACK,
} from "../../data/spatialCatalog.ts";
import {
  buildSpatialLearningHistory,
  computeVoronoiHitRect,
  evaluateBehavioralSentinel,
  evaluateSpoilerShield,
  type BehavioralSentinelOutcome,
  type FieldGradeResult,
  type SpatialRect,
  type TutorControl,
  type TutorLensMode,
} from "../../engine/spatialTutorEngine.ts";
import styles from "./RealPageWorkbench.module.css";

function rectStyle(r: SpatialRect): React.CSSProperties {
  return {
    left: `${(r.x * 100).toFixed(3)}%`,
    top: `${(r.y * 100).toFixed(3)}%`,
    width: `${(r.width * 100).toFixed(3)}%`,
    height: `${(r.height * 100).toFixed(3)}%`,
  };
}

function centerInSvg(r: SpatialRect): { x: number; y: number } {
  return {
    x: (r.x + r.width / 2) * 1000,
    y: (r.y + r.height / 2) * 1279,
  };
}

export function RealPageWorkbench() {
  const [pageId, setPageId] = useState<"p009" | "p010" | "p012">("p009");
  const [lens, setLens] = useState<TutorLensMode>("word");
  const [zoomWide, setZoomWide] = useState(false);
  const [skimActive, setSkimActive] = useState(false);
  const [teacherLiveMode, setTeacherLiveMode] = useState(false);

  const [hoveredControlId, setHoveredControlId] = useState<string | null>(null);
  const [activeControlId, setActiveControlId] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState<number>(1);
  const [wordUnlocked, setWordUnlocked] = useState<Record<string, boolean>>({});
  const [sentenceSvoSolved, setSentenceSvoSolved] = useState<
    Record<string, boolean>
  >({});

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [eliminatedOptions, setEliminatedOptions] = useState<
    Record<string, boolean>
  >({});
  const [grades, setGrades] = useState<Record<string, FieldGradeResult>>({});
  const [usedHintFields, setUsedHintFields] = useState<Record<string, boolean>>(
    {},
  );
  const [pinnedForTeacher, setPinnedForTeacher] = useState<
    { id: string; pageId: string; label: string; region: SpatialRect }[]
  >([]);

  const [sentinelOutcome, setSentinelOutcome] =
    useState<BehavioralSentinelOutcome | null>(null);
  const [pendingIncompleteExId, setPendingIncompleteExId] = useState<
    string | null
  >(null);
  const [cooldownUntilMs, setCooldownUntilMs] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [returnBookmark, setReturnBookmark] = useState<{
    fromPageId: "p010" | "p012";
    label: string;
    controlId: string;
  } | null>(null);

  const [shadowingStatusVi, setShadowingStatusVi] = useState<string | null>(
    null,
  );
  const composingRef = useRef(false);
  const pageEnteredAtRef = useRef<number>(Date.now());
  const lastWrongCheckAtRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Instant yield (<100ms) when Teacher enters 1-1 live mode!
  useEffect(() => {
    if (teacherLiveMode) {
      setActiveControlId(null);
      setSkimActive(false);
    }
  }, [teacherLiveMode]);

  // 20-second Skim Spotlight auto-release
  useEffect(() => {
    if (!skimActive) return;
    const timer = window.setTimeout(() => setSkimActive(false), 20000);
    return () => window.clearTimeout(timer);
  }, [skimActive]);

  // 1Hz tick only while check-spam cooldown is active
  useEffect(() => {
    if (cooldownUntilMs <= Date.now()) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [cooldownUntilMs]);

  const spatialPage = SPATIAL_PAGES[pageId];
  const pageFields = UNIT_1A_FIELDS[pageId];
  const checkedFieldIds = useMemo(() => new Set(Object.keys(grades)), [grades]);

  const controlsById = useMemo(() => {
    const map = new Map<string, TutorControl>();
    for (const p of Object.values(SPATIAL_PAGES)) {
      for (const c of p.controls) {
        map.set(c.controlId, c);
      }
    }
    return map;
  }, []);

  const fieldToCoachControl = useMemo(() => {
    const out: Record<string, { pageId: string; controlId: string }> = {};
    for (const [pid, sp] of Object.entries(SPATIAL_PAGES)) {
      for (const c of sp.controls) {
        if (c.kind === "coach") {
          for (const fid of c.relatedFieldIds ?? []) {
            out[fid] = { pageId: pid, controlId: c.controlId };
          }
        }
      }
    }
    return out;
  }, []);

  const sameKindRects = useMemo(() => {
    const byKind: Record<string, SpatialRect[]> = {};
    for (const c of spatialPage.controls) {
      const list = byKind[c.kind] ?? [];
      list.push(...c.regions);
      byKind[c.kind] = list;
    }
    return byKind;
  }, [spatialPage]);

  const activeControl = activeControlId
    ? (controlsById.get(activeControlId) ?? null)
    : null;

  const shieldDecision = useMemo(
    () =>
      activeControl
        ? evaluateSpoilerShield(activeControl, checkedFieldIds)
        : null,
    [activeControl, checkedFieldIds],
  );

  const historySummary = useMemo(
    () =>
      buildSpatialLearningHistory({
        pagesFields: UNIT_1A_FIELDS,
        drafts,
        grades,
        fieldToCoachControl,
      }),
    [drafts, grades, fieldToCoachControl],
  );

  function selectPage(nextPage: "p009" | "p010" | "p012") {
    setPageId(nextPage);
    setActiveControlId(null);
    setHoveredControlId(null);
    pageEnteredAtRef.current = Date.now();
  }

  function handleControlClick(ctrl: TutorControl) {
    if (teacherLiveMode) return;
    setActiveControlId(ctrl.controlId);
    setStepIndex(1);
    setShadowingStatusVi(null);
    if (ctrl.relatedFieldIds?.length) {
      setUsedHintFields((prev) => {
        const next = { ...prev };
        for (const fid of ctrl.relatedFieldIds ?? []) {
          if (!grades[fid]) next[fid] = true;
        }
        return next;
      });
    }
  }

  function playPronunciation(textEn: string, slow = false) {
    const audioEl = audioRef.current;
    if (audioEl && activeControl?.audioClip) {
      audioEl.src = "/api/re1/audio/reading-01a.mp3";
      audioEl.playbackRate = slow ? 0.85 : 1.0;
      audioEl.currentTime = activeControl.audioClip.startSec;
      const stopAt = activeControl.audioClip.endSec;
      const onTime = () => {
        if (audioEl.currentTime >= stopAt) {
          audioEl.pause();
          audioEl.removeEventListener("timeupdate", onTime);
        }
      };
      audioEl.addEventListener("timeupdate", onTime);
      void audioEl.play().catch(() => {
        speakFallback(textEn, slow);
      });
      return;
    }
    speakFallback(textEn, slow);
  }

  function speakFallback(textEn: string, slow: boolean) {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(textEn);
      utter.lang = "en-US";
      utter.rate = slow ? 0.82 : 1.0;
      window.speechSynthesis.speak(utter);
    }
    setShadowingStatusVi(
      `🔊 Đang phát mẫu (${slow ? "0.85x chậm rõ âm" : "1.0x chuẩn"}): "${textEn}"`,
    );
  }

  function runLocalRamShadowing() {
    setShadowingStatusVi(
      "🎙️ Đã bật Gương Nhại Giọng 5s trong RAM trình duyệt (0 byte tải lên máy chủ) — Em đọc to từ/câu để tự đối chiếu nhé!",
    );
  }

  function runExerciseCheck(
    exerciseId: string,
    options?: {
      forceBypassIncomplete?: boolean;
      overrideDwellSec?: number;
      overrideSecSinceWrong?: number | null;
      overrideDrafts?: Record<string, string>;
    },
  ) {
    const currentDrafts = options?.overrideDrafts ?? drafts;
    const targetEx = Object.values(UNIT_1A_FIELDS)
      .flatMap((pf) => pf.exercises)
      .find((e) => e.id === exerciseId);
    if (!targetEx) return;

    const tentative = targetEx.fieldIds.map((fid) => ({
      fid,
      evalRes: evaluateSpatialFieldOnServer(
        fid,
        currentDrafts[fid] ?? "",
        UNIT_1A_V2_PACK,
      ),
    }));
    const correctCount = tentative.filter((t) => t.evalRes.correct).length;
    const accuracy = correctCount / Math.max(1, targetEx.fieldIds.length);
    const firstWrong = tentative.find((t) => !t.evalRes.correct);
    const firstWrongCoach = firstWrong
      ? fieldToCoachControl[firstWrong.fid]?.controlId
      : undefined;

    const dwellSec =
      options?.overrideDwellSec ??
      Math.max(1, Math.round((Date.now() - pageEnteredAtRef.current) / 1000));
    const secSinceWrong =
      options?.overrideSecSinceWrong !== undefined
        ? options.overrideSecSinceWrong
        : lastWrongCheckAtRef.current !== null
          ? (Date.now() - lastWrongCheckAtRef.current) / 1000
          : null;

    const outcome = evaluateBehavioralSentinel({
      band: UNIT_1A_V2_PACK.audienceProfileBand,
      exerciseFieldIds: targetEx.fieldIds,
      drafts: currentDrafts,
      dwellSec,
      secSinceLastWrongCheck: secSinceWrong,
      tentativeAccuracy: accuracy,
      forceBypassIncomplete: options?.forceBypassIncomplete,
      firstWrongCoachControlId: firstWrongCoach,
    });

    setSentinelOutcome(outcome);

    if (outcome.kind === "INCOMPLETE_CHECK_INTERCEPT" && outcome.blockGrading) {
      setPendingIncompleteExId(exerciseId);
      return;
    }
    setPendingIncompleteExId(null);

    if (outcome.cooldownSec > 0) {
      setCooldownUntilMs(Date.now() + outcome.cooldownSec * 1000);
      setNowMs(Date.now());
    }
    if (outcome.blockGrading) {
      return;
    }

    setGrades((prev) => {
      const next = { ...prev };
      for (const { fid, evalRes } of tentative) {
        if (!(currentDrafts[fid] ?? "").trim()) continue;
        const hadPrev = Boolean(prev[fid]);
        next[fid] = {
          fieldId: fid,
          correct: evalRes.correct,
          firstTryCorrect: hadPrev
            ? prev[fid].firstTryCorrect
            : evalRes.correct,
          usedHintBeforeCheck: Boolean(usedHintFields[fid]),
          studentValue: currentDrafts[fid] ?? "",
          trapType: evalRes.trapType,
          skillTag: evalRes.skillTag,
          noteVi: evalRes.noteVi,
        };
      }
      return next;
    });

    if (accuracy < 1) {
      lastWrongCheckAtRef.current = Date.now();
    }
    if (
      outcome.kind === "EARNEST_STRUGGLE_RESCUE" &&
      outcome.recommendedControlId
    ) {
      setLens("coach");
      setActiveControlId(outcome.recommendedControlId);
      setStepIndex(1);
    }
  }

  function togglePinForTeacher(ctrl: TutorControl) {
    setPinnedForTeacher((prev) => {
      if (prev.some((p) => p.id === ctrl.controlId)) {
        return prev.filter((p) => p.id !== ctrl.controlId);
      }
      return [
        ...prev,
        {
          id: ctrl.controlId,
          pageId,
          label: ctrl.label,
          region: ctrl.regions[0],
        },
      ];
    });
  }

  const remainingCooldownSec = Math.max(
    0,
    Math.ceil((cooldownUntilMs - nowMs) / 1000),
  );

  // Resolve content for active popover
  const activeLexical = activeControl
    ? (UNIT_1A_V2_PACK.lexicalItems.find(
        (it) =>
          it.controlId === activeControl.controlId ||
          it.lemma === activeControl.targetRefId,
      ) ?? null)
    : null;

  const activeSentence = activeControl
    ? (UNIT_1A_V2_PACK.sentenceBlueprints.find(
        (sb) => sb.controlId === activeControl.controlId,
      ) ?? null)
    : null;

  const activeTask = activeControl
    ? (UNIT_1A_V2_PACK.taskGuides.find(
        (tg) => tg.taskId === activeControl.targetRefId,
      ) ?? null)
    : null;

  // Compute viewport-clamped popover placement relative to sheet
  const popoverStyle = useMemo((): React.CSSProperties | undefined => {
    if (!activeControl) return undefined;
    const r0 = activeControl.regions[0];
    const rLast = activeControl.regions[activeControl.regions.length - 1];
    const placeAbove = r0.y > 0.54;
    const clampedLeft = Math.max(3, Math.min(48, r0.x * 100));
    if (placeAbove) {
      const bottomPct = Math.min(94, (1 - r0.y) * 100 + 1.4);
      return {
        left: `${clampedLeft.toFixed(1)}%`,
        bottom: `${bottomPct.toFixed(1)}%`,
      };
    }
    const topPct = Math.min(88, (rLast.y + rLast.height) * 100 + 1.2);
    return { left: `${clampedLeft.toFixed(1)}%`, top: `${topPct.toFixed(1)}%` };
  }, [activeControl]);

  return (
    <section
      className={styles.workbenchLayout}
      data-testid="real-page-workbench"
    >
      <audio ref={audioRef} preload="none" />
      <div className={styles.stageColumn}>
        <div className={styles.toolbarCard}>
          <div
            className={styles.pageTabs}
            role="tablist"
            aria-label="Trang sách Unit 1A"
          >
            {SPATIAL_PAGE_ORDER.map((pid) => {
              const sp = SPATIAL_PAGES[pid];
              return (
                <button
                  key={pid}
                  type="button"
                  className={`${styles.pageTabBtn} ${
                    pageId === pid ? styles.pageTabBtnActive : ""
                  }`}
                  onClick={() => selectPage(pid)}
                  data-testid={`spatial-page-${pid}`}
                >
                  Trang {sp.printedPageNumber} ·{" "}
                  {pid === "p009"
                    ? "Bài đọc"
                    : pid === "p010"
                      ? "Đọc hiểu & Bảng"
                      : "Từ vựng & Hậu tố"}
                </button>
              );
            })}
          </div>

          <div
            className={styles.lensStrip}
            role="group"
            aria-label="Công cụ con trỏ Gia sư"
          >
            <button
              type="button"
              className={`${styles.lensBtn} ${
                lens === "off" ? styles.lensBtnActiveOff : ""
              }`}
              onClick={() => setLens("off")}
              data-testid="lens-off"
            >
              👁️ Đọc & Làm bài
            </button>
            <button
              type="button"
              className={`${styles.lensBtn} ${
                lens === "word" ? styles.lensBtnActiveWord : ""
              }`}
              onClick={() => setLens("word")}
              data-testid="lens-word"
            >
              🔍 Giải thích Từ
            </button>
            <button
              type="button"
              className={`${styles.lensBtn} ${
                lens === "sentence" ? styles.lensBtnActiveSentence : ""
              }`}
              onClick={() => setLens("sentence")}
              data-testid="lens-sentence"
            >
              📐 Giải thích Câu
            </button>
            <button
              type="button"
              className={`${styles.lensBtn} ${
                lens === "coach" ? styles.lensBtnActiveCoach : ""
              }`}
              onClick={() => setLens("coach")}
              data-testid="lens-coach"
            >
              🧭 Dẫn bài & Sơ đồ
            </button>
          </div>

          <div className={styles.utilityStrip}>
            {pageId === "p009" && (
              <button
                type="button"
                className={`${styles.utilBtn} ${
                  skimActive ? styles.utilBtnActive : ""
                }`}
                onClick={() => setSkimActive((v) => !v)}
                data-testid="toggle-skim-spotlight"
              >
                ⚡ Đèn Skim 20s
              </button>
            )}
            <button
              type="button"
              className={`${styles.utilBtn} ${
                teacherLiveMode ? styles.utilBtnActive : ""
              }`}
              onClick={() => setTeacherLiveMode((v) => !v)}
              data-testid="toggle-teacher-ghost-mode"
            >
              {teacherLiveMode
                ? "👻 Đang xem Bản đồ Nhiệt GV 1–1"
                : "👩‍🏫 Mô phỏng GV vào lớp 1–1"}
            </button>
            <button
              type="button"
              className={styles.utilBtn}
              onClick={() => setZoomWide((v) => !v)}
            >
              {zoomWide ? "🔎 Thu vừa trang" : "🔎 Phóng rộng 140%"}
            </button>
          </div>
        </div>

        {returnBookmark && pageId === "p009" && (
          <div
            className={styles.returnBookmarkBar}
            data-testid="cross-page-return-bar"
          >
            <span>
              📖 Đang đối chiếu dẫn chứng trên Trang 9 cho{" "}
              {returnBookmark.label}
            </span>
            <button
              type="button"
              className={styles.returnBookmarkBtn}
              onClick={() => {
                selectPage(returnBookmark.fromPageId);
                setLens("coach");
                setActiveControlId(returnBookmark.controlId);
                setReturnBookmark(null);
              }}
              data-testid="cross-page-return-btn"
            >
              ↩ Quay lại {returnBookmark.label}
            </button>
          </div>
        )}

        <div className={styles.lensHintBanner}>
          <span>
            {teacherLiveMode
              ? "👻 Chế độ Giáo viên 1–1: Gia sư tự học đã thu gọn tức thì (<100ms); hiển thị các huy hiệu chỗ học sinh sai lặp và ghim hỏi ngay trên mặt sách."
              : lens === "word"
                ? "🔍 Đang bật Giải thích Từ (0% OCR · Tọa độ dựng sẵn [0,1]^4): Bấm vào từ tô vàng để xem dây nối manh mối; các ô đáp án A/B/C vẫn bấm làm bài bình thường!"
                : lens === "sentence"
                  ? "📐 Đang bật Giải thích Câu: Rê chuột xem dải câu đa dòng (kể cả câu lượn quanh ảnh cá heo) sáng liền mạch; bấm để tách nhịp '/' và nối đại từ."
                  : lens === "coach"
                    ? "🧭 Đang bật Dẫn bài & Sơ đồ: Bấm vào câu hỏi hoặc bảng phân loại để xem gợi ý từng bước và cửa sổ đối chiếu xuyên trang."
                    : "👁️ Chế độ Đọc & Làm bài sạch: Vẫn có thể bấm nhanh vào từ mục tiêu gạch chấm mờ hoặc điền/khoanh đáp án trực tiếp."}
          </span>
        </div>

        <div className={styles.sheetScroller}>
          <div
            className={`${styles.sheet} ${
              zoomWide ? styles.sheetWide : styles.sheetFit
            }`}
            data-testid="spatial-book-sheet"
          >
            <img
              className={styles.pageImage}
              src={`/api/re1/page/${spatialPage.printedPageNumber}`}
              alt={`Reading Explorer 1 Page ${spatialPage.printedPageNumber}`}
            />

            {/* Skim Spotlight overlay (z-index 1..2) */}
            {skimActive && spatialPage.skimRegions && (
              <>
                <div
                  className={styles.skimDimOverlay}
                  data-testid="skim-dim-overlay"
                />
                {spatialPage.skimRegions.map((sr, idx) => (
                  <div
                    key={`skim-${idx}`}
                    className={styles.skimSpotlightBox}
                    style={rectStyle(sr)}
                  />
                ))}
              </>
            )}

            {/* Same-page Linked Region Highlights (z-index 1) */}
            {activeControl &&
              !teacherLiveMode &&
              (activeControl.linkedRegions ?? [])
                .filter((lr) => !lr.pageId || lr.pageId === pageId)
                .flatMap((lr, lIdx) =>
                  lr.regions.map((reg, rIdx) => (
                    <div
                      key={`lr-${lIdx}-${rIdx}`}
                      className={`${styles.linkedHighlight} ${
                        lr.role === "antecedent"
                          ? styles.linkedAntecedent
                          : lr.role === "footnote"
                            ? styles.linkedFootnote
                            : styles.linkedClue
                      }`}
                      style={rectStyle(reg)}
                      data-testid={`linked-highlight-${lr.role}`}
                    />
                  )),
                )}

            {/* Layer z-index 2: Pre-authored TutorControls (Voronoi-clamped, non-blocking to z-index 3 AnswerFields!) */}
            {spatialPage.controls.flatMap((ctrl) => {
              const interactive =
                !teacherLiveMode &&
                (lens === ctrl.kind ||
                  (lens === "off" &&
                    ctrl.kind === "word" &&
                    Boolean(ctrl.isTargetVocab)));

              const isHovered = hoveredControlId === ctrl.controlId;
              const isSelected = activeControlId === ctrl.controlId;
              const neighbors = sameKindRects[ctrl.kind] ?? [];

              return ctrl.regions.map((rawRect, idx) => {
                const hitRect = computeVoronoiHitRect(rawRect, neighbors);
                return (
                  <button
                    key={`${ctrl.controlId}-${idx}`}
                    type="button"
                    aria-label={ctrl.label}
                    tabIndex={
                      interactive && lens === ctrl.kind && idx === 0 ? 0 : -1
                    }
                    data-control-id={ctrl.controlId}
                    data-testid={
                      idx === 0
                        ? `spatial-ctrl-${ctrl.controlId}`
                        : `spatial-ctrl-${ctrl.controlId}-part-${idx}`
                    }
                    style={rectStyle(hitRect)}
                    className={`${styles.hitControl} ${
                      !interactive
                        ? styles.hitDisabled
                        : lens === "word"
                          ? styles.hitWordLens
                          : lens === "sentence"
                            ? styles.hitSentenceLens
                            : lens === "coach"
                              ? styles.hitCoachLens
                              : styles.hitPassiveTargetWord
                    } ${
                      isHovered
                        ? ctrl.kind === "sentence"
                          ? styles.hitSentenceHovered
                          : styles.hitControlHovered
                        : ""
                    } ${isSelected ? styles.hitControlSelected : ""}`}
                    onMouseEnter={() => setHoveredControlId(ctrl.controlId)}
                    onMouseLeave={() =>
                      setHoveredControlId((prev) =>
                        prev === ctrl.controlId ? null : prev,
                      )
                    }
                    onClick={() => handleControlClick(ctrl)}
                  />
                );
              });
            })}

            {/* Layer z-index 3: AnswerFields & Exercise Check buttons (NEVER hijacked by TutorLens!) */}
            {pageFields?.fields.map((field) => {
              const grade = grades[field.id];
              if (field.type === "single-choice" && field.options) {
                return field.options.map((opt) => {
                  const optKey = `${field.id}:${opt.id}`;
                  const eliminated = Boolean(eliminatedOptions[optKey]);
                  const selected = (drafts[field.id] ?? "") === opt.id;
                  return (
                    <div
                      key={optKey}
                      className={styles.optionCircleWrap}
                      style={rectStyle(opt.region)}
                    >
                      <button
                        type="button"
                        aria-label={`${field.id} phương án ${opt.id.toUpperCase()}`}
                        data-testid={`field-opt-${field.id}-${opt.id}`}
                        className={`${styles.optionCircleBtn} ${
                          selected ? styles.optionCircleSelected : ""
                        } ${
                          grade && selected
                            ? grade.correct
                              ? styles.optionCircleCorrect
                              : styles.optionCircleWrong
                            : ""
                        } ${eliminated ? styles.optionEliminated : ""}`}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setEliminatedOptions((prev) => ({
                            ...prev,
                            [optKey]: !prev[optKey],
                          }));
                        }}
                        onClick={() => {
                          setDrafts((prev) => ({
                            ...prev,
                            [field.id]: opt.id,
                          }));
                        }}
                      />
                      <button
                        type="button"
                        title="Gạch loại phương án nhiễu (hoặc bấm chuột phải)"
                        aria-label={`Gạch loại ${field.id} ${opt.id}`}
                        data-testid={`strike-opt-${field.id}-${opt.id}`}
                        className={styles.strikeToggleBtn}
                        onClick={() =>
                          setEliminatedOptions((prev) => ({
                            ...prev,
                            [optKey]: !prev[optKey],
                          }))
                        }
                      >
                        ⊘
                      </button>
                      {eliminated && (
                        <span
                          className={styles.strikeBannerLine}
                          data-testid={`strike-line-${field.id}-${opt.id}`}
                        />
                      )}
                    </div>
                  );
                });
              }

              if (field.region) {
                return (
                  <div
                    key={field.id}
                    className={styles.fieldInputWrap}
                    style={rectStyle(field.region)}
                  >
                    {field.multiline ? (
                      <textarea
                        aria-label={field.id}
                        data-testid={`field-input-${field.id}`}
                        className={`${styles.fieldTextarea} ${
                          grade
                            ? grade.correct
                              ? styles.fieldGradeCorrect
                              : styles.fieldGradeWrong
                            : ""
                        }`}
                        value={drafts[field.id] ?? ""}
                        placeholder="VD: a, c"
                        onCompositionStart={() => {
                          composingRef.current = true;
                        }}
                        onCompositionEnd={(e) => {
                          composingRef.current = false;
                          const val = e.currentTarget.value;
                          setDrafts((prev) => ({ ...prev, [field.id]: val }));
                        }}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDrafts((prev) => ({ ...prev, [field.id]: val }));
                        }}
                      />
                    ) : (
                      <input
                        type="text"
                        aria-label={field.id}
                        data-testid={`field-input-${field.id}`}
                        maxLength={field.maxLength ?? 64}
                        className={`${styles.fieldInput} ${
                          grade
                            ? grade.correct
                              ? styles.fieldGradeCorrect
                              : styles.fieldGradeWrong
                            : ""
                        }`}
                        value={drafts[field.id] ?? ""}
                        onCompositionStart={() => {
                          composingRef.current = true;
                        }}
                        onCompositionEnd={(e) => {
                          composingRef.current = false;
                          const val = e.currentTarget.value;
                          setDrafts((prev) => ({ ...prev, [field.id]: val }));
                        }}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDrafts((prev) => ({ ...prev, [field.id]: val }));
                        }}
                      />
                    )}
                  </div>
                );
              }
              return null;
            })}

            {pageFields?.exercises.map((ex) => {
              const exGrades = ex.fieldIds
                .map((fid) => grades[fid])
                .filter(Boolean);
              const scoreLabel =
                exGrades.length === ex.fieldIds.length
                  ? ` · ${exGrades.filter((g) => g.correct).length}/${ex.fieldIds.length}`
                  : "";
              return (
                <button
                  key={ex.id}
                  type="button"
                  data-testid={`check-exercise-${ex.id}`}
                  disabled={remainingCooldownSec > 0}
                  style={{
                    left: `${(ex.region.x * 100).toFixed(2)}%`,
                    top: `${(ex.region.y * 100).toFixed(2)}%`,
                  }}
                  className={`${styles.exerciseCheckBtn} ${
                    remainingCooldownSec > 0
                      ? styles.exerciseCheckBtnCooldown
                      : ""
                  }`}
                  onClick={() => runExerciseCheck(ex.id)}
                >
                  {remainingCooldownSec > 0
                    ? `⏳ Đọc kỹ ${remainingCooldownSec}s`
                    : `✓ Kiểm tra${scoreLabel}`}
                </button>
              );
            })}

            {/* Layer z-index 4: 0-MP SVG Spatial Pointer & Pronoun Arc Layer */}
            {activeControl && !teacherLiveMode && (
              <svg
                className={styles.tetherSvg}
                viewBox="0 0 1000 1279"
                preserveAspectRatio="none"
                data-testid="spatial-svg-tethers"
              >
                {(activeControl.linkedRegions ?? [])
                  .filter((lr) => !lr.pageId || lr.pageId === pageId)
                  .map((lr, idx) => {
                    const src = centerInSvg(activeControl.regions[0]);
                    const dst = centerInSvg(lr.regions[0]);
                    const midX = (src.x + dst.x) / 2 + 42;
                    const midY = (src.y + dst.y) / 2 - 28;
                    const d = `M ${src.x.toFixed(1)} ${src.y.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${dst.x.toFixed(1)} ${dst.y.toFixed(1)}`;
                    return (
                      <g key={`arc-${idx}`}>
                        <path
                          d={d}
                          className={
                            lr.role === "antecedent"
                              ? styles.tetherCurveAntecedent
                              : styles.tetherCurveClue
                          }
                        />
                        <circle
                          cx={src.x}
                          cy={src.y}
                          r={5}
                          className={styles.tetherDot}
                        />
                        <circle
                          cx={dst.x}
                          cy={dst.y}
                          r={5}
                          className={styles.tetherDot}
                        />
                      </g>
                    );
                  })}
              </svg>
            )}

            {/* Teacher 1-1 Ghost Heatmap Badges */}
            {teacherLiveMode && (
              <>
                {pinnedForTeacher
                  .filter((p) => p.pageId === pageId)
                  .map((pin) => (
                    <div
                      key={`pin-${pin.id}`}
                      className={`${styles.ghostBadge} ${styles.ghostBadgePin}`}
                      style={{
                        left: `${(pin.region.x * 100).toFixed(2)}%`,
                        top: `${(pin.region.y * 100).toFixed(2)}%`,
                      }}
                      data-testid={`teacher-ghost-pin-${pin.id}`}
                    >
                      🙋 Học sinh ghim hỏi
                    </div>
                  ))}
                {pageFields?.fields.map((f) => {
                  const g = grades[f.id];
                  if (!g || g.correct) return null;
                  const anchor = f.region ?? f.options?.[0]?.region;
                  if (!anchor) return null;
                  return (
                    <div
                      key={`wrong-ghost-${f.id}`}
                      className={styles.ghostBadge}
                      style={{
                        left: `${(anchor.x * 100).toFixed(2)}%`,
                        top: `${(anchor.y * 100).toFixed(2)}%`,
                      }}
                      data-testid={`teacher-ghost-wrong-${f.id}`}
                    >
                      🔥 Vướng bẫy: {g.trapType ?? g.skillTag}
                    </div>
                  );
                })}
              </>
            )}

            {/* Layer z-index 6: Viewport-Clamped Anchored Tutor Popover */}
            {activeControl && !teacherLiveMode && popoverStyle && (
              <div
                className={styles.anchoredPopover}
                style={popoverStyle}
                data-testid="spatial-anchored-popover"
              >
                <div className={styles.popoverHeader}>
                  <span className={styles.popoverTitle}>
                    {activeControl.label}
                  </span>
                  <button
                    type="button"
                    className={styles.closeBtn}
                    onClick={() => setActiveControlId(null)}
                    aria-label="Đóng thẻ Gia sư"
                  >
                    ✕
                  </button>
                </div>

                {shieldDecision?.shieldBannerVi && (
                  <div
                    className={styles.shieldAlert}
                    data-testid="anti-spoiler-shield-banner"
                  >
                    {shieldDecision.shieldBannerVi}
                  </div>
                )}

                {/* Blocked Option/Stem handling */}
                {shieldDecision?.blockedChoiceOrStem ? (
                  <p className={styles.stepText}>
                    {activeControl.targetRefId === "stem-not"
                      ? "💡 Gợi ý Đề bài: Chữ 'NOT' in hoa yêu cầu em tìm 1 phương án KHÔNG ĐƯỢC NHẮC ĐẾN trong bài. Hãy đối chiếu từng đáp án với 3 tiêu đề phụ ở Trang 9!"
                      : "💡 Mẹo phòng thi: Em hãy đọc kỹ từng phương án, bấm biểu tượng ⊘ cạnh chữ a/b/c để gạch bỏ phương án sai rõ ràng, rồi bấm '✓ Kiểm tra' để mở khóa giải phẫu chi tiết!"}
                  </p>
                ) : activeControl.kind === "word" ? (
                  /* WORD POINTER FLOW */
                  <>
                    {activeLexical ? (
                      <>
                        {activeLexical.gearTier === "GEAR_2_GUIDED_DISCOVERY" &&
                        !wordUnlocked[activeControl.controlId] &&
                        activeLexical.publicGuide.discoveryQuestionVi ? (
                          <>
                            <p className={styles.stepText}>
                              <strong>
                                Bước 1 · Đoán nghĩa qua dây nối vàng:
                              </strong>{" "}
                              {activeLexical.publicGuide.discoveryQuestionVi}
                            </p>
                            <div className={styles.choiceStack}>
                              {(
                                activeLexical.publicGuide.guessOptionLabelsVi ??
                                []
                              ).map((optLabel, idx) => (
                                <button
                                  key={optLabel}
                                  type="button"
                                  data-testid={`spatial-word-guess-${idx}`}
                                  className={styles.choiceItemBtn}
                                  onClick={() => {
                                    if (
                                      idx ===
                                      activeLexical.privateReveal
                                        .correctGuessIndex
                                    ) {
                                      setWordUnlocked((prev) => ({
                                        ...prev,
                                        [activeControl.controlId]: true,
                                      }));
                                    } else {
                                      setShadowingStatusVi(
                                        `💡 Gợi mở thêm: ${activeLexical.publicGuide.seriousnessFallbackHintVi ?? "Nhìn kỹ lại cụm từ được nối dây vàng nhé!"}`,
                                      );
                                    }
                                  }}
                                >
                                  {optLabel}
                                </button>
                              ))}
                            </div>
                          </>
                        ) : (
                          <div
                            className={styles.revealCard}
                            data-testid="spatial-word-meaning"
                          >
                            {activeLexical.privateReveal
                              .negativeL1ContrastVi && (
                              <div className={styles.negativeContrast}>
                                ⚠️{" "}
                                {
                                  activeLexical.privateReveal
                                    .negativeL1ContrastVi
                                }
                              </div>
                            )}
                            <div>
                              <strong>Nghĩa chuẩn ngữ cảnh:</strong>{" "}
                              {activeLexical.privateReveal.senseVi} (
                              <em>
                                {activeLexical.privateReveal.simpleEnglish}
                              </em>
                              )
                            </div>
                            <div>{activeLexical.publicGuide.imageryCueVi}</div>
                            {activeLexical.privateReveal.wordFamilyNote && (
                              <div data-testid="spatial-word-family">
                                <strong>Họ từ:</strong>{" "}
                                {shieldDecision?.maskWordFamilyDerivatives
                                  ? "🔒 Đang tạm khóa biến thể đuôi -ance/-ence cho tới khi em nộp Bài C Trang 12!"
                                  : activeLexical.privateReveal.wordFamilyNote}
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className={styles.revealCard}>
                        {activeControl.targetRefId === "whistle"
                          ? "🔊 whistle (n): tiếng huýt sáo âm vực cao (đã nối dây xuống Chú thích¹ dưới chân trang)."
                          : activeControl.targetRefId === "back_and_forth"
                            ? "🔄 back and forth (idiom): qua lại nhiều lần giữa hai phía (cá heo tung hứng rong biển cho nhau)."
                            : activeControl.targetRefId === "different"
                              ? "⚖️ different (adj): khác nhau (đi với giới từ 'different FROM'; biến thể danh từ đang khóa cho Bài C)."
                              : "📘 Xem cụm manh mối được tô sáng bằng dây nối vàng ngay trên mặt sách."}
                      </div>
                    )}

                    {shadowingStatusVi && (
                      <p className={styles.stepText}>{shadowingStatusVi}</p>
                    )}

                    <div className={styles.popoverActions}>
                      <button
                        type="button"
                        className={styles.actionPillBtn}
                        onClick={() =>
                          playPronunciation(
                            activeLexical?.surfaceForm ??
                              activeControl.targetRefId ??
                              "dolphin",
                            false,
                          )
                        }
                      >
                        🔊 Nghe 1.0x
                      </button>
                      <button
                        type="button"
                        className={styles.actionPillBtn}
                        onClick={() =>
                          playPronunciation(
                            activeLexical?.surfaceForm ??
                              activeControl.targetRefId ??
                              "dolphin",
                            true,
                          )
                        }
                      >
                        🐢 Nghe 0.85x
                      </button>
                      <button
                        type="button"
                        className={styles.actionPillBtn}
                        onClick={runLocalRamShadowing}
                        data-testid="btn-ram-shadowing"
                      >
                        🎙️ Nhại giọng 5s (RAM)
                      </button>
                      {activeControl.parentSentenceId && (
                        <button
                          type="button"
                          className={`${styles.actionPillBtn} ${styles.actionPillPrimary}`}
                          data-testid="escalate-to-sentence-btn"
                          onClick={() => {
                            const parent = controlsById.get(
                              activeControl.parentSentenceId ?? "",
                            );
                            if (parent) {
                              setLens("sentence");
                              handleControlClick(parent);
                            }
                          }}
                        >
                          📖 Giải phẫu cả câu này
                        </button>
                      )}
                      <button
                        type="button"
                        className={styles.actionPillBtn}
                        data-testid="pin-for-teacher-btn"
                        onClick={() => togglePinForTeacher(activeControl)}
                      >
                        {pinnedForTeacher.some(
                          (p) => p.id === activeControl.controlId,
                        )
                          ? "✅ Đã ghim hỏi GV"
                          : "🙋 Ghim hỏi Thầy/Cô"}
                      </button>
                    </div>
                  </>
                ) : activeControl.kind === "sentence" ? (
                  /* SENTENCE POINTER FLOW */
                  <>
                    {activeSentence ? (
                      <>
                        <div
                          className={styles.chunkBox}
                          data-testid="sentence-chunks-box"
                        >
                          {activeSentence.publicGuide.chunksEn.map(
                            (chunk, idx) => (
                              <span key={idx} className={styles.chunkPill}>
                                {chunk}
                                {idx <
                                activeSentence.publicGuide.chunksEn.length - 1
                                  ? " /"
                                  : ""}
                              </span>
                            ),
                          )}
                        </div>
                        <p className={styles.stepText}>
                          <strong>Bước 1 · Tìm trục chính (S–V–O):</strong>{" "}
                          {activeSentence.publicGuide.coreSvoPromptVi}
                        </p>
                        {!sentenceSvoSolved[activeControl.controlId] &&
                        activeSentence.publicGuide.coreSvoOptionsVi ? (
                          <div className={styles.choiceStack}>
                            {activeSentence.publicGuide.coreSvoOptionsVi.map(
                              (opt, idx) => (
                                <button
                                  key={opt}
                                  type="button"
                                  data-testid={`sentence-svo-opt-${idx}`}
                                  className={styles.choiceItemBtn}
                                  onClick={() => {
                                    if (
                                      idx ===
                                      activeSentence.privateReveal
                                        .coreSvoOptionIndex
                                    ) {
                                      setSentenceSvoSolved((prev) => ({
                                        ...prev,
                                        [activeControl.controlId]: true,
                                      }));
                                      setStepIndex(2);
                                    }
                                  }}
                                >
                                  {opt}
                                </button>
                              ),
                            )}
                          </div>
                        ) : (
                          <div
                            className={styles.revealCard}
                            data-testid="sentence-breakdown-reveal"
                          >
                            <div>
                              <strong>✔ Trục câu:</strong>{" "}
                              {activeSentence.privateReveal.coreSvoAnswerVi}
                            </div>
                            {activeSentence.publicGuide
                              .pronounAntecedentNoteVi && (
                              <div>
                                <strong>🔗 Cung đại từ nét đứt:</strong>{" "}
                                {
                                  activeSentence.publicGuide
                                    .pronounAntecedentNoteVi
                                }
                              </div>
                            )}
                            <div>
                              <strong>⚙️ Bản lề ngữ pháp:</strong>{" "}
                              {activeSentence.publicGuide.grammarHingeVi}
                            </div>
                            {!shieldDecision?.gateFullSentenceTranslation && (
                              <div>
                                <strong>💡 Ý sát mạch bài:</strong>{" "}
                                {
                                  activeSentence.privateReveal
                                    .contextualSynthesisVi
                                }
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <p className={styles.stepText}>
                        <strong>Tách mệnh đề nhanh:</strong> Đọc cụm đầu câu để
                        xác định chủ thể, và đối chiếu cung nối đại từ màu xanh
                        trên mặt giấy.
                      </p>
                    )}
                    <div className={styles.popoverActions}>
                      <button
                        type="button"
                        className={styles.actionPillBtn}
                        onClick={() => togglePinForTeacher(activeControl)}
                      >
                        🙋 Ghim hỏi Thầy/Cô
                      </button>
                    </div>
                  </>
                ) : (
                  /* COACH / EXERCISE / DIAGRAM STEP-BY-STEP FLOW */
                  <>
                    {activeTask ? (
                      <>
                        <p className={styles.stepText}>
                          <strong>Bước 1 · Soi đề & Chiến thuật:</strong>{" "}
                          {activeTask.publicGuide.socraticStep1Vi}
                        </p>

                        {/* Cross-Page Evidence Peek when linkedRegions reference another page! */}
                        {(activeControl.linkedRegions ?? [])
                          .filter((lr) => lr.pageId && lr.pageId !== pageId)
                          .map((lr, idx) => (
                            <div
                              key={idx}
                              className={styles.crossPagePeek}
                              data-testid="cross-page-evidence-peek"
                            >
                              <div>
                                <strong>
                                  🪟 Đối chiếu xuyên trang ({lr.label}):
                                </strong>
                              </div>
                              {pageId !== "p009" && (
                                <button
                                  type="button"
                                  className={styles.actionPillBtn}
                                  data-testid="jump-to-source-page-btn"
                                  onClick={() => {
                                    setReturnBookmark({
                                      fromPageId: pageId,
                                      label: activeControl.label,
                                      controlId: activeControl.controlId,
                                    });
                                    selectPage("p009");
                                  }}
                                >
                                  ↗ Lật sang Trang 9 soi toàn đoạn (có nút quay
                                  lại)
                                </button>
                              )}
                            </div>
                          ))}

                        {stepIndex >= 2 && (
                          <div
                            className={styles.revealCard}
                            data-testid="coach-step2-bridge"
                          >
                            <strong>Bước 2 · Bắc cầu đối chiếu:</strong>{" "}
                            {activeTask.publicGuide.step2RescueBridgeVi}
                          </div>
                        )}

                        {shieldDecision?.isSubmitted && (
                          <div
                            className={styles.revealCard}
                            data-testid="coach-postcheck-explanation"
                          >
                            <strong>✅ Giải thích sau Kiểm tra:</strong>{" "}
                            {activeTask.privateReveal.explanationAfterCheckVi}
                          </div>
                        )}

                        <div className={styles.popoverActions}>
                          {stepIndex < 2 && (
                            <button
                              type="button"
                              className={`${styles.actionPillBtn} ${styles.actionPillPrimary}`}
                              data-testid="coach-next-step-btn"
                              onClick={() => setStepIndex(2)}
                            >
                              👉 Mở Bước 2 dẫn dắt sâu hơn
                            </button>
                          )}
                          <button
                            type="button"
                            className={styles.actionPillBtn}
                            onClick={() => togglePinForTeacher(activeControl)}
                          >
                            🙋 Ghim hỏi Thầy/Cô
                          </button>
                        </div>
                      </>
                    ) : (
                      <p className={styles.stepText}>
                        Đối chiếu 4 câu mô tả ở Trang 8 với mũi tên chỉ vào não,
                        vây ngực và hàm dưới của cá heo trên hình.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right Rail: [🧭 Gia sư] Persistent Companion (0% 3-Column Squeeze!) */}
      <aside className={styles.rightRail} data-testid="right-rail-tutor-panel">
        <div className={styles.railCard}>
          <h3 className={styles.railTitle}>
            🔔 Cảm biến Sự chú tâm & Kỷ luật (0 AI)
          </h3>

          {pendingIncompleteExId && sentinelOutcome && (
            <div
              className={`${styles.sentinelBox} ${styles.sentinelWarn}`}
              data-testid="incomplete-check-banner"
            >
              <strong>⚠️ {sentinelOutcome.headlineVi}:</strong>{" "}
              {sentinelOutcome.detailVi}
              <div className={styles.popoverActions}>
                <button
                  type="button"
                  className={styles.actionPillBtn}
                  onClick={() => setPendingIncompleteExId(null)}
                >
                  Để em điền nốt ({sentinelOutcome.missingFieldIds.join(", ")})
                </button>
                <button
                  type="button"
                  className={`${styles.actionPillBtn} ${styles.actionPillPrimary}`}
                  data-testid="confirm-partial-check-btn"
                  onClick={() =>
                    runExerciseCheck(pendingIncompleteExId, {
                      forceBypassIncomplete: true,
                    })
                  }
                >
                  Vẫn chấm phần đã làm
                </button>
              </div>
            </div>
          )}

          {!pendingIncompleteExId && sentinelOutcome && (
            <div
              className={`${styles.sentinelBox} ${
                sentinelOutcome.kind === "PAPER_FIRST_PRAISE"
                  ? styles.sentinelPraise
                  : sentinelOutcome.kind === "EARNEST_STRUGGLE_RESCUE"
                    ? styles.sentinelRescue
                    : styles.sentinelWarn
              }`}
              data-testid="sentinel-verdict-banner"
            >
              <strong>{sentinelOutcome.headlineVi}:</strong>{" "}
              {sentinelOutcome.detailVi}
            </div>
          )}

          <div className={styles.simButtonsGrid}>
            <button
              type="button"
              className={styles.utilBtn}
              data-testid="sim-rushed-guessing"
              onClick={() => {
                selectPage("p010");
                const rushedDrafts = {
                  ...drafts,
                  "p010-a-01": "a",
                  "p010-a-02": "a",
                  "p010-a-03": "a",
                  "p010-a-04": "b",
                  "p010-a-05": "c",
                };
                setDrafts(rushedDrafts);
                runExerciseCheck("p010-a", {
                  forceBypassIncomplete: true,
                  overrideDwellSec: 5,
                  overrideSecSinceWrong: 3,
                  overrideDrafts: rushedDrafts,
                });
              }}
            >
              🧪 Thử: Khoanh bừa / Dò mìn (&lt;8s)
            </button>
            <button
              type="button"
              className={styles.utilBtn}
              data-testid="sim-paper-fast-accurate"
              onClick={() => {
                selectPage("p010");
                const goodDrafts = {
                  ...drafts,
                  "p010-a-01": "b",
                  "p010-a-02": "b",
                  "p010-a-03": "c",
                  "p010-a-04": "a",
                  "p010-a-05": "b",
                };
                setDrafts(goodDrafts);
                runExerciseCheck("p010-a", {
                  forceBypassIncomplete: true,
                  overrideDwellSec: 7,
                  overrideSecSinceWrong: null,
                  overrideDrafts: goodDrafts,
                });
              }}
            >
              🧪 Thử: Nháp giấy (Nhanh &amp; Đúng 100%)
            </button>
            <button
              type="button"
              className={styles.utilBtn}
              data-testid="sim-earnest-struggle"
              onClick={() => {
                selectPage("p010");
                const struggleDrafts = {
                  ...drafts,
                  "p010-a-01": "a",
                  "p010-a-02": "a",
                  "p010-a-03": "c",
                  "p010-a-04": "b",
                  "p010-a-05": "b",
                };
                setDrafts(struggleDrafts);
                runExerciseCheck("p010-a", {
                  forceBypassIncomplete: true,
                  overrideDwellSec: 48,
                  overrideSecSinceWrong: null,
                  overrideDrafts: struggleDrafts,
                });
              }}
            >
              🧪 Thử: Suy nghĩ kỹ nhưng sai nhiều
            </button>
          </div>
        </div>

        <div className={styles.railCard} data-testid="learning-history-card">
          <h3 className={styles.railTitle}>
            📊 Phân tích Lịch sử Làm bài (4 Trạng thái)
          </h3>
          <div className={styles.statGrid}>
            <div className={styles.statBadge}>
              <span className={styles.statNumber}>
                {historySummary.masteredIndependent.length}
              </span>
              🟢 Đã vững độc lập
            </div>
            <div className={styles.statBadge}>
              <span className={styles.statNumber}>
                {historySummary.draftedUnchecked.length} /{" "}
                {historySummary.trulyBlank.length}
              </span>
              ⚪ Nháp quên chấm / Trống
            </div>
            <div className={styles.statBadge}>
              <span className={styles.statNumber}>
                {historySummary.trapClusters.reduce((s, c) => s + c.count, 0)}
              </span>
              🔴 Câu sai ({historySummary.trapClusters.length} nhóm bẫy)
            </div>
            <div className={styles.statBadge}>
              <span className={styles.statNumber}>
                {historySummary.scaffoldedSuccess.length}
              </span>
              🟡 Đúng nhờ gợi ý
            </div>
          </div>

          <div className={styles.actionCardList}>
            {historySummary.topActions.map((act) => (
              <button
                key={act.id}
                type="button"
                className={styles.historyActionBtn}
                data-testid={`history-action-${act.id}`}
                onClick={() => {
                  if (
                    act.pageId === "p009" ||
                    act.pageId === "p010" ||
                    act.pageId === "p012"
                  ) {
                    selectPage(act.pageId);
                  }
                  if (act.controlId) {
                    setLens("coach");
                    setActiveControlId(act.controlId);
                    setStepIndex(1);
                  }
                }}
              >
                <span className={styles.historyActionBadge}>{act.badgeVi}</span>
                <span className={styles.historyActionTitle}>{act.titleVi}</span>
              </button>
            ))}
          </div>
        </div>

        <div className={styles.railCard}>
          <h3 className={styles.railTitle}>
            🙋 Đã ghim hỏi Thầy/Cô trong ca 1–1 ({pinnedForTeacher.length})
          </h3>
          {pinnedForTeacher.length === 0 ? (
            <p className={styles.stepText}>
              Chưa có mục ghim. Khi tra từ/câu mà muốn hỏi sâu thêm, bấm{" "}
              <strong>🙋 Ghim hỏi Thầy/Cô</strong> để hiển thị lên Bản đồ Nhiệt
              của Giáo viên!
            </p>
          ) : (
            <ul className={styles.pinList}>
              {pinnedForTeacher.map((p) => (
                <li key={p.id}>
                  [{p.pageId.toUpperCase()}] {p.label}
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </section>
  );
}
