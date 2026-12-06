import { useEffect, useMemo, useRef, useState } from "react";
import {
  evaluateSpatialFieldOnServer,
  SPATIAL_PAGE_ORDER,
  SPATIAL_PAGES,
  UNIT_1A_FIELDS,
  UNIT_1A_V2_PACK,
} from "../../data/spatialCatalog.ts";
import type {
  ChoiceTrapType,
  LearnerSnapshot,
} from "../../engine/contracts.ts";
import { toggleTeacherPinInMemory } from "../../engine/learnerMemoryStore.ts";
import {
  buildSpatialLearningHistory,
  computeVoronoiHitRect,
  evaluateBehavioralSentinel,
  evaluateSpoilerShield,
  formatSpatialFieldLabelVi,
  type BehavioralSentinelOutcome,
  type FieldGradeResult,
  type SpatialRect,
  type TutorControl,
  type TutorLensMode,
} from "../../engine/spatialTutorEngine.ts";
import styles from "./RealPageWorkbench.module.css";

interface RealPageWorkbenchProps {
  snapshot?: LearnerSnapshot;
  onSnapshotChange?: (next: LearnerSnapshot) => void;
}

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

function buildCropSlices(regions: readonly SpatialRect[]): SpatialRect[] {
  if (regions.length === 0) return [];
  const minX = Math.min(...regions.map((r) => r.x));
  const minY = Math.min(...regions.map((r) => r.y));
  const maxRight = Math.max(...regions.map((r) => r.x + r.width));
  const maxBottom = Math.max(...regions.map((r) => r.y + r.height));
  const spanW = maxRight - minX;
  const spanH = maxBottom - minY;

  const padBox = (boxes: readonly SpatialRect[]): SpatialRect => {
    const x0 = Math.max(0, Math.min(...boxes.map((b) => b.x)) - 0.014);
    const y0 = Math.max(0, Math.min(...boxes.map((b) => b.y)) - 0.006);
    const x1 = Math.min(
      1,
      Math.max(...boxes.map((b) => b.x + b.width)) + 0.014,
    );
    const y1 = Math.min(
      1,
      Math.max(...boxes.map((b) => b.y + b.height)) + 0.007,
    );
    return {
      x: x0,
      y: y0,
      width: Math.max(0.05, x1 - x0),
      height: Math.max(0.016, y1 - y0),
    };
  };

  if (regions.length > 1 && (spanW > 0.54 || spanH > 0.2)) {
    return regions.slice(0, 3).map((r) => padBox([r]));
  }
  return [padBox(regions)];
}

function RealPageCropPreview({
  printedPage,
  regions,
  alt,
}: {
  printedPage: number;
  regions: readonly SpatialRect[];
  alt: string;
}) {
  const slices = useMemo(() => buildCropSlices(regions), [regions]);
  if (slices.length === 0) return null;
  return (
    <div className={styles.evidenceCropList} data-testid="inline-evidence-crop">
      {slices.map((u, idx) => (
        <div
          key={idx}
          className={styles.evidenceCropFrame}
          style={{
            aspectRatio: `${(u.width * 1720).toFixed(1)} / ${(u.height * 2200).toFixed(1)}`,
          }}
        >
          <img
            className={styles.evidenceCropImg}
            src={`/api/re1/page/${printedPage}`}
            alt={`${alt} (${idx + 1})`}
            style={{
              width: `${(100 / u.width).toFixed(3)}%`,
              height: `${(100 / u.height).toFixed(3)}%`,
              transform: `translate(-${(u.x * 100).toFixed(3)}%, -${(u.y * 100).toFixed(3)}%)`,
            }}
          />
        </div>
      ))}
    </div>
  );
}

export function RealPageWorkbench({
  snapshot,
  onSnapshotChange,
}: RealPageWorkbenchProps = {}) {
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
  const [revealedExplanations, setRevealedExplanations] = useState<
    Record<string, boolean>
  >({});
  const [wrongGuessHintVi, setWrongGuessHintVi] = useState<string | null>(null);

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [eliminatedOptions, setEliminatedOptions] = useState<
    Record<string, boolean>
  >({});
  const [grades, setGrades] = useState<Record<string, FieldGradeResult>>({});
  const [usedHintFields, setUsedHintFields] = useState<Record<string, boolean>>(
    {},
  );
  const [pinnedForTeacher, setPinnedForTeacher] = useState<
    {
      id: string;
      pageId: string;
      label: string;
      region: SpatialRect;
      studentNote?: string;
    }[]
  >([]);
  const [pinNoteDraft, setPinNoteDraft] = useState("");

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
    highlightRegions: SpatialRect[];
  } | null>(null);

  const [shadowingStatusVi, setShadowingStatusVi] = useState<string | null>(
    null,
  );
  const composingRef = useRef(false);
  const pageEnteredAtRef = useRef<number>(Date.now());
  const lastWrongCheckAtRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const sentinelCardRef = useRef<HTMLDivElement | null>(null);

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

  // Escape key closes active Tutor Popover cleanly
  useEffect(() => {
    if (!activeControlId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveControlId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeControlId]);

  // Ensure newly opened Popover header & close button are scrolled cleanly into view on 1366x768
  useEffect(() => {
    if (!activeControlId) return;
    const timer = window.setTimeout(() => {
      popoverRef.current?.scrollIntoView({
        block: "nearest",
        behavior: "smooth",
      });
    }, 40);
    return () => window.clearTimeout(timer);
  }, [activeControlId]);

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

  function selectPage(
    nextPage: "p009" | "p010" | "p012",
    scrollTargetY?: number,
  ) {
    setPageId(nextPage);
    setActiveControlId(null);
    setHoveredControlId(null);
    setWrongGuessHintVi(null);
    pageEnteredAtRef.current = Date.now();
    window.setTimeout(() => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      if (scrollTargetY !== undefined) {
        scroller.scrollTo({
          top: Math.max(0, scrollTargetY * scroller.scrollHeight - 90),
          behavior: "smooth",
        });
      } else {
        scroller.scrollTo({ top: 0, behavior: "auto" });
      }
    }, 30);
  }

  function changeLens(nextLens: TutorLensMode) {
    setLens(nextLens);
    if (activeControl && activeControl.kind !== nextLens) {
      setActiveControlId(null);
      setWrongGuessHintVi(null);
    }
  }

  function handleControlClick(ctrl: TutorControl) {
    if (teacherLiveMode) return;
    setActiveControlId(ctrl.controlId);
    setStepIndex(1);
    setShadowingStatusVi(null);
    setWrongGuessHintVi(null);
    const existingPin = pinnedForTeacher.find((p) => p.id === ctrl.controlId);
    setPinNoteDraft(existingPin?.studentNote ?? "");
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
      sentinelCardRef.current?.scrollIntoView({
        block: "nearest",
        behavior: "smooth",
      });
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
    if (snapshot && onSnapshotChange) {
      const nextFirstAttempts = { ...(snapshot.questionFirstAttempts ?? {}) };
      for (const { fid, evalRes } of tentative) {
        const val = (currentDrafts[fid] ?? "").trim();
        if (!val || nextFirstAttempts[fid]) continue;
        nextFirstAttempts[fid] = {
          questionId: formatSpatialFieldLabelVi(fid),
          firstOutcome: evalRes.correct
            ? usedHintFields[fid]
              ? "aided"
              : "correct"
            : "incorrect",
          firstChoice: val,
          firstTrapType: (evalRes.trapType ??
            "VOCAB_SLOT_MISMATCH") as ChoiceTrapType,
        };
      }
      onSnapshotChange({
        ...snapshot,
        questionFirstAttempts: nextFirstAttempts,
      });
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
    const alreadyPinned = pinnedForTeacher.some((p) => p.id === ctrl.controlId);
    const nextPins = alreadyPinned
      ? pinnedForTeacher.filter((p) => p.id !== ctrl.controlId)
      : [
          ...pinnedForTeacher,
          {
            id: ctrl.controlId,
            pageId,
            label: ctrl.label,
            region: ctrl.regions[0],
            studentNote: pinNoteDraft.trim() || undefined,
          },
        ];
    setPinnedForTeacher(nextPins);

    if (snapshot && onSnapshotChange) {
      let nextSnap: LearnerSnapshot = {
        ...snapshot,
        spatialTeacherPins: nextPins.map((p) => ({
          id: p.id,
          pageId: p.pageId,
          label: p.label,
          studentNote: p.studentNote,
        })),
      };
      if (ctrl.kind === "word" && ctrl.targetRefId) {
        const lexSense =
          UNIT_1A_V2_PACK.lexicalItems.find(
            (it) =>
              it.controlId === ctrl.controlId || it.lemma === ctrl.targetRefId,
          )?.privateReveal.senseVi ?? ctrl.label;
        nextSnap = toggleTeacherPinInMemory(
          nextSnap,
          ctrl.targetRefId,
          lexSense,
          "1A",
        );
        nextSnap = {
          ...nextSnap,
          spatialTeacherPins: nextPins.map((p) => ({
            id: p.id,
            pageId: p.pageId,
            label: p.label,
            studentNote: p.studentNote,
          })),
        };
      }
      onSnapshotChange(nextSnap);
    }
  }

  function savePinNote(ctrlId: string, note: string) {
    setPinNoteDraft(note);
    setPinnedForTeacher((prev) => {
      const updated = prev.map((p) =>
        p.id === ctrlId ? { ...p, studentNote: note.trim() || undefined } : p,
      );
      if (snapshot && onSnapshotChange) {
        onSnapshotChange({
          ...snapshot,
          spatialTeacherPins: updated.map((p) => ({
            id: p.id,
            pageId: p.pageId,
            label: p.label,
            studentNote: p.studentNote,
          })),
        });
      }
      return updated;
    });
  }

  const remainingCooldownSec = Math.max(
    0,
    Math.ceil((cooldownUntilMs - nowMs) / 1000),
  );

  // Resolve content for active popover (prefer exact controlId before lemma fallback!)
  const activeLexical = activeControl
    ? (UNIT_1A_V2_PACK.lexicalItems.find(
        (it) => it.controlId === activeControl.controlId,
      ) ??
      UNIT_1A_V2_PACK.lexicalItems.find(
        (it) => it.lemma === activeControl.targetRefId,
      ) ??
      null)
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

  // Compute non-occluding, top-safe popover placement relative to sheet ([0,1]^4 PDF geometry)
  const popoverStyle = useMemo((): React.CSSProperties | undefined => {
    if (!activeControl) return undefined;
    const r0 = activeControl.regions[0];
    const rLast = activeControl.regions[activeControl.regions.length - 1];
    const centerX = r0.x + r0.width / 2;

    // 1. Page 9 (2-column passage + dolphin illustration): place in opposite column so active text & tethers stay 100% uncovered!
    if (pageId === "p009") {
      const leftPct = centerX < 0.5 ? 52 : 3;
      const clampedTop = Math.max(2.5, Math.min(53, r0.y * 100 - 1.5));
      return {
        left: `${leftPct}%`,
        width: "45%",
        top: `${clampedTop.toFixed(1)}%`,
      };
    }

    // 2. Page 10 (Reading Comprehension 1–5 + Categorizing Chart B): never cover options a/b/c or Chart B textareas!
    if (pageId === "p010") {
      if (r0.y > 0.6) {
        return { left: "23%", width: "66%", top: "24%" };
      }
      let maxBottom = rLast.y + rLast.height;
      for (const fid of activeControl.relatedFieldIds ?? []) {
        const f = pageFields?.fields.find((item) => item.id === fid);
        for (const opt of f?.options ?? []) {
          maxBottom = Math.max(maxBottom, opt.region.y + opt.region.height);
        }
      }
      const topPct = Math.max(3, Math.min(58, maxBottom * 100 + 1.4));
      return { left: "24%", width: "68%", top: `${topPct.toFixed(1)}%` };
    }

    // 3. Page 12 (Vocabulary Practice A, B, C & Word Bank): place beside Part A inputs or cleanly above Part B / Part C!
    if (r0.y < 0.36) {
      return { left: "44%", width: "53%", top: "22%" };
    }
    if (r0.y < 0.72) {
      return { left: "23%", width: "68%", top: "9%" };
    }
    return { left: "23%", width: "68%", top: "42%" };
  }, [activeControl, pageFields, pageId]);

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
              onClick={() => changeLens("off")}
              data-testid="lens-off"
            >
              👁️ Đọc & Làm bài
            </button>
            <button
              type="button"
              className={`${styles.lensBtn} ${
                lens === "word" ? styles.lensBtnActiveWord : ""
              }`}
              onClick={() => changeLens("word")}
              data-testid="lens-word"
            >
              🔍 Giải thích Từ
            </button>
            <button
              type="button"
              className={`${styles.lensBtn} ${
                lens === "sentence" ? styles.lensBtnActiveSentence : ""
              }`}
              onClick={() => changeLens("sentence")}
              data-testid="lens-sentence"
            >
              📐 Giải thích Câu
            </button>
            <button
              type="button"
              className={`${styles.lensBtn} ${
                lens === "coach" ? styles.lensBtnActiveCoach : ""
              }`}
              onClick={() => changeLens("coach")}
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
              ? "👻 Chế độ Giáo viên 1–1: Gia sư tự học đã thu gọn tức thì; hiển thị ngay các vị trí học sinh sai lặp hoặc ghim hỏi trên mặt sách."
              : lens === "word"
                ? "🔍 Đang bật Giải thích Từ: Bấm vào từ tô vàng để xem dây nối manh mối; các ô đáp án A/B/C vẫn khoanh làm bài bình thường!"
                : lens === "sentence"
                  ? "📐 Đang bật Giải thích Câu: Rê chuột xem dải câu đa dòng sáng liền mạch; bấm để tách ý chính và xem đại từ thay cho từ nào."
                  : lens === "coach"
                    ? "🧭 Đang bật Dẫn bài & Sơ đồ: Bấm vào câu hỏi hoặc bảng phân loại để xem gợi ý từng bước và đoạn trích dẫn chứng Trang 9."
                    : "👁️ Chế độ Đọc & Làm bài sạch: Có thể bấm nhanh vào từ mục tiêu gạch chấm mờ hoặc điền/khoanh đáp án trực tiếp."}
          </span>
        </div>

        <div className={styles.sheetScroller} ref={scrollerRef}>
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

            {/* Cross-page Evidence Bookmark Highlights on Page 9 when flipped from Page 10 */}
            {returnBookmark &&
              pageId === "p009" &&
              !teacherLiveMode &&
              returnBookmark.highlightRegions.map((reg, idx) => (
                <div
                  key={`bm-hl-${idx}`}
                  className={`${styles.linkedHighlight} ${styles.linkedClue}`}
                  style={rectStyle(reg)}
                  data-testid="cross-page-source-highlight"
                />
              ))}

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
              const isMissingInPendingCheck =
                Boolean(pendingIncompleteExId) &&
                Boolean(sentinelOutcome?.missingFieldIds.includes(field.id));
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
                        title="Gạch loại phương án nhiễu (hoặc bấm chuột phải)"
                        aria-label={`Gạch loại ${formatSpatialFieldLabelVi(field.id)} phương án ${opt.id.toUpperCase()}`}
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
                      <button
                        type="button"
                        aria-label={`${formatSpatialFieldLabelVi(field.id)} phương án ${opt.id.toUpperCase()}`}
                        data-testid={`field-opt-${field.id}-${opt.id}`}
                        className={`${styles.optionCircleBtn} ${
                          selected ? styles.optionCircleSelected : ""
                        } ${
                          grade && selected
                            ? grade.correct
                              ? styles.optionCircleCorrect
                              : styles.optionCircleWrong
                            : ""
                        } ${eliminated ? styles.optionEliminated : ""} ${
                          isMissingInPendingCheck
                            ? styles.optionPendingBlank
                            : ""
                        }`}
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
                        aria-label={formatSpatialFieldLabelVi(field.id)}
                        data-testid={`field-input-${field.id}`}
                        className={`${styles.fieldTextarea} ${
                          grade
                            ? grade.correct
                              ? styles.fieldGradeCorrect
                              : styles.fieldGradeWrong
                            : isMissingInPendingCheck
                              ? styles.fieldPendingBlank
                              : ""
                        }`}
                        value={drafts[field.id] ?? ""}
                        placeholder="Gõ ký hiệu (a–f)"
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
                        aria-label={formatSpatialFieldLabelVi(field.id)}
                        data-testid={`field-input-${field.id}`}
                        maxLength={field.maxLength ?? 64}
                        className={`${styles.fieldInput} ${
                          grade
                            ? grade.correct
                              ? styles.fieldGradeCorrect
                              : styles.fieldGradeWrong
                            : isMissingInPendingCheck
                              ? styles.fieldPendingBlank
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
              const isIncompleteHere =
                pendingIncompleteExId === ex.id && Boolean(sentinelOutcome);
              return (
                <div
                  key={ex.id}
                  className={styles.exerciseCheckWrap}
                  style={{
                    left: `${(ex.region.x * 100).toFixed(2)}%`,
                    top: `${(ex.region.y * 100).toFixed(2)}%`,
                  }}
                >
                  <button
                    type="button"
                    data-testid={`check-exercise-${ex.id}`}
                    disabled={remainingCooldownSec > 0}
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
                  {isIncompleteHere && sentinelOutcome ? (
                    <span
                      className={styles.inlineIncompletePill}
                      data-testid={`inline-incomplete-${ex.id}`}
                    >
                      ⚠️ Còn {sentinelOutcome.missingFieldIds.length} ô trống
                    </span>
                  ) : null}
                </div>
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
                        top: `${Math.max(1, pin.region.y * 100 - 0.6).toFixed(2)}%`,
                      }}
                      data-testid={`teacher-ghost-pin-${pin.id}`}
                    >
                      🙋 Học sinh ghim hỏi
                      {pin.studentNote ? `: "${pin.studentNote}"` : ""}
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

            {/* Layer z-index 6: Viewport-Clamped Non-Occluding Anchored Tutor Popover */}
            {activeControl && !teacherLiveMode && popoverStyle && (
              <div
                ref={popoverRef}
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
                  <>
                    <p className={styles.stepText}>
                      {activeControl.targetRefId === "stem-not"
                        ? "💡 Gợi ý Đề bài: Chữ 'NOT' in hoa yêu cầu em tìm 1 phương án KHÔNG ĐƯỢC NHẮC ĐẾN trong bài. Hãy đối chiếu từng đáp án với 3 tiêu đề phụ ở Trang 9!"
                        : "💡 Mẹo làm bài: Em có thể bấm nút ⊘ bên trái chữ a/b/c để gạch phương án sai, hoặc mở khung dẫn dắt của câu hỏi này để xem đoạn trích dẫn chứng Trang 9!"}
                    </p>
                    {activeControl.relatedFieldIds?.[0] &&
                      fieldToCoachControl[activeControl.relatedFieldIds[0]] && (
                        <div className={styles.popoverActions}>
                          <button
                            type="button"
                            className={`${styles.actionPillBtn} ${styles.actionPillPrimary}`}
                            data-testid="open-question-coach-from-shield"
                            onClick={() => {
                              const ref =
                                fieldToCoachControl[
                                  activeControl.relatedFieldIds![0]
                                ];
                              if (ref) {
                                const coachCtrl = controlsById.get(
                                  ref.controlId,
                                );
                                if (coachCtrl) {
                                  setLens("coach");
                                  handleControlClick(coachCtrl);
                                }
                              }
                            }}
                          >
                            🧭 Mở gợi ý tìm dẫn chứng câu này
                          </button>
                        </div>
                      )}
                  </>
                ) : activeControl.kind === "word" ? (
                  /* WORD POINTER FLOW */
                  <>
                    {/* Inline footnote crop preview when footnote sits far down the page on 1366x768 */}
                    {(activeControl.linkedRegions ?? [])
                      .filter((lr) => lr.role === "footnote")
                      .map((lr, idx) => (
                        <div
                          key={`fn-crop-${idx}`}
                          className={styles.crossPagePeek}
                        >
                          <div>
                            <strong>🔎 {lr.label} (xem nhanh tại chỗ):</strong>
                          </div>
                          <RealPageCropPreview
                            printedPage={spatialPage.printedPageNumber}
                            regions={lr.regions}
                            alt={lr.label ?? "Chú thích chân trang"}
                          />
                        </div>
                      ))}

                    {activeLexical ? (
                      <>
                        {activeLexical.gearTier === "GEAR_2_GUIDED_DISCOVERY" &&
                        !wordUnlocked[activeControl.controlId] &&
                        activeLexical.publicGuide.discoveryQuestionVi ? (
                          <>
                            <p className={styles.stepText}>
                              <strong>
                                Bước 1 · Đoán nghĩa qua dây nối cam:
                              </strong>{" "}
                              {activeLexical.publicGuide.discoveryQuestionVi}
                            </p>
                            {wrongGuessHintVi ? (
                              <div
                                className={styles.wrongGuessBanner}
                                data-testid="spatial-wrong-guess-nudge"
                              >
                                🤔 {wrongGuessHintVi}
                              </div>
                            ) : null}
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
                                      setWrongGuessHintVi(null);
                                      setWordUnlocked((prev) => ({
                                        ...prev,
                                        [activeControl.controlId]: true,
                                      }));
                                    } else {
                                      setWrongGuessHintVi(
                                        activeLexical.publicGuide
                                          .seriousnessFallbackHintVi ??
                                          "Chưa sát manh mối trên trang sách — em thử phương án khác nhé!",
                                      );
                                    }
                                  }}
                                >
                                  {optLabel}
                                </button>
                              ))}
                              <button
                                type="button"
                                className={styles.actionPillBtn}
                                data-testid="spatial-fast-track-word-btn"
                                onClick={() => {
                                  setWrongGuessHintVi(null);
                                  setWordUnlocked((prev) => ({
                                    ...prev,
                                    [activeControl.controlId]: true,
                                  }));
                                }}
                              >
                                ⚡ Em đã biết nghĩa — Mở nhanh Họ từ &amp; Cụm
                                học thuật
                              </button>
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
                                <strong>Họ từ &amp; Cụm đi kèm:</strong>{" "}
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
                          ? "🔊 whistle (n): tiếng huýt sáo âm vực cao (xem ảnh cắt Chú thích¹ ngay phía trên)."
                          : activeControl.targetRefId === "back_and_forth"
                            ? "🔄 back and forth (cụm trạng ngữ): qua lại nhiều lần giữa hai phía (cá heo chuyền rong biển cho nhau)."
                            : "📘 Xem cụm manh mối được nối dây ngay trên mặt sách."}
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
                          <strong>Bước 1 · Tìm ý chính của câu:</strong>{" "}
                          {activeSentence.publicGuide.coreSvoPromptVi}
                        </p>
                        {wrongGuessHintVi ? (
                          <div className={styles.wrongGuessBanner}>
                            🤔 {wrongGuessHintVi}
                          </div>
                        ) : null}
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
                                      setWrongGuessHintVi(null);
                                      setSentenceSvoSolved((prev) => ({
                                        ...prev,
                                        [activeControl.controlId]: true,
                                      }));
                                      setStepIndex(2);
                                    } else {
                                      setWrongGuessHintVi(
                                        "Chưa khớp với các cụm từ được tách nhịp '/' ở trên — em đọc lại mệnh đề chính rồi chọn lại nhé!",
                                      );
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

                        {/* Cross-Page Evidence Peek with inline real-scan crop so students don't have to flip back and forth! */}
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
                                  🪟 Đối chiếu tại chỗ ({lr.label}):
                                </strong>
                              </div>
                              <RealPageCropPreview
                                printedPage={
                                  lr.pageId === "p009"
                                    ? 9
                                    : spatialPage.printedPageNumber
                                }
                                regions={lr.regions}
                                alt={lr.label ?? "Đoạn dẫn chứng Trang 9"}
                              />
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
                                      highlightRegions: lr.regions,
                                    });
                                    selectPage("p009", lr.regions[0]?.y);
                                  }}
                                >
                                  ↗ Mở rộng trên Trang 9 (tô vàng dẫn chứng + có
                                  nút quay lại)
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

                        {shieldDecision?.isSubmitted &&
                          ((activeControl.relatedFieldIds ?? []).every(
                            (fid) => grades[fid]?.correct,
                          ) ||
                            revealedExplanations[activeControl.controlId]) && (
                            <div
                              className={styles.revealCard}
                              data-testid="coach-postcheck-explanation"
                            >
                              <strong>✅ Giải thích đáp án:</strong>{" "}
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
                          {shieldDecision?.isSubmitted &&
                            !(activeControl.relatedFieldIds ?? []).every(
                              (fid) => grades[fid]?.correct,
                            ) &&
                            stepIndex >= 2 &&
                            !revealedExplanations[activeControl.controlId] && (
                              <button
                                type="button"
                                className={styles.actionPillBtn}
                                data-testid="reveal-postcheck-answer-btn"
                                onClick={() =>
                                  setRevealedExplanations((prev) => ({
                                    ...prev,
                                    [activeControl.controlId]: true,
                                  }))
                                }
                              >
                                🔓 Xem đáp án &amp; giải thích sau khi tự đối
                                chiếu
                              </button>
                            )}
                          <button
                            type="button"
                            className={styles.actionPillBtn}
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
                    ) : (
                      <p className={styles.stepText}>
                        Đối chiếu 4 câu mô tả ở Trang 8 với mũi tên chỉ vào não,
                        vây ngực và hàm dưới của cá heo trên hình.
                      </p>
                    )}
                  </>
                )}
                {pinnedForTeacher.some(
                  (p) => p.id === activeControl.controlId,
                ) && (
                  <div className={styles.pinNoteBox}>
                    <input
                      type="text"
                      className={styles.pinNoteInput}
                      value={pinNoteDraft}
                      onChange={(e) =>
                        savePinNote(activeControl.controlId, e.target.value)
                      }
                      placeholder="Ghi câu hỏi ngắn gửi thầy/cô (VD: đại từ 'their' chỉ ai?)..."
                      aria-label="Ghi chú câu hỏi gửi giáo viên 1–1"
                      data-testid="student-pin-note-input"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right Rail: [🧭 Gia sư] Persistent Companion (0% 3-Column Squeeze!) */}
      <aside className={styles.rightRail} data-testid="right-rail-tutor-panel">
        <div className={styles.railCard} ref={sentinelCardRef}>
          <h3 className={styles.railTitle}>
            🔔 Nhịp Làm Bài &amp; Nhắc nhở Chú tâm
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
                  Để em điền nốt (
                  {sentinelOutcome.missingFieldIds
                    .map((fid) => formatSpatialFieldLabelVi(fid))
                    .join(", ")}
                  )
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

          <p className={styles.simCaption}>
            Thử nhanh phản hồi Gia sư theo 3 tình huống học sinh:
          </p>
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
                  <strong>[{p.pageId.replace("p0", "Trang ")}]</strong>{" "}
                  {p.label}
                  {p.studentNote ? ` — 💬 "${p.studentNote}"` : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </section>
  );
}
