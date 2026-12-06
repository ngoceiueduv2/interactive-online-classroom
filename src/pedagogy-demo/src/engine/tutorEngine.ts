import type {
  ChoiceTrapDetail,
  CrossUnitLink,
  GoldenCandidate,
  L1InterferenceRule,
  LearnerSnapshot,
  LexicalBlueprintItem,
  PedagogyPack,
  PriorEncounter,
  QuestionDiagnostic,
  QuickGuessOption,
  ReadingSkillType,
  RuntimeGear,
} from "./contracts.ts";
import {
  applyFrictionImpulse,
  checkFrictionBudget,
  type DownshiftReason,
  type FrictionBudgetState,
} from "./frictionBudget.ts";
import {
  recordDiscoveryOutcomeInMemory,
  recordSkillAttemptInMemory,
  recordWordClickInMemory,
} from "./learnerMemoryStore.ts";

export const SERIOUSNESS_REFLEX_FLOOR_MS = 650;
export const SERIOUSNESS_MIN_DWELL_MS = 1400;
export const MAX_GOLDEN_REVIEW_ITEMS = 3;
export const MAX_PRE_SESSION_WARMUP_ITEMS = 2;

const LOW_EFFORT_PATTERNS = [
  /^(?:ko|k|khong|không)\s*(?:biet|biết|bt|nho|nhớ|hieu|hiểu)?$/i,
  /^(?:idk|dunno|no idea|pass|skip|chịu|chiu|bo tay|bó tay)$/i,
  /^[?.!,\-_0-9\s]+$/,
  /^(?:a|b|c|ab|abc|asdf|qwer|zzz|xxx|hihi|haha)$/i,
];

const VIETNAMESE_DIACRITIC_RE =
  /[ăâđêôơưáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/i;

export interface WordClickResolution {
  gear: RuntimeGear;
  item: LexicalBlueprintItem;
  anchorParagraphId: string;
  downshiftReason?: DownshiftReason;
  remainingCooldownSec: number;
  highlightedClueQuote: string | null;
  priorEncounter?: PriorEncounter;
  pinnedToGoldenReview: boolean;
  nextBudget: FrictionBudgetState;
  nextSnapshot: LearnerSnapshot;
}

export type GuidedGuessVerdictKind =
  "SERIOUSNESS_NUDGE" | "HYPERCORRECTION_UNLOCK" | "CORRECT_DISCOVERY";

export interface GuidedGuessEvaluation {
  kind: GuidedGuessVerdictKind;
  feedbackVi: string;
  unlockedMeaning: boolean;
  confidenceDamped?: boolean;
  nextSnapshot: LearnerSnapshot;
}

export interface WarmupPromptItem {
  lemma: string;
  maskedHintEn: string;
  senseVi: string;
  firstSeenUnit: string;
  teacherPinned: boolean;
}

export interface RankedGoldenItem {
  candidate: GoldenCandidate;
  utilityScore: number;
  priorityReasonVi: string;
  priorityRank: 1 | 2 | 3 | 4;
  assignedTaskType: "ACTIVE_SENTENCE" | "MICRO_DRILL";
}

export interface ShuffledQuickOption {
  option: QuickGuessOption;
  originalIndex: number;
}

export function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getShuffledQuickOptions(
  item: LexicalBlueprintItem,
  studentId: string,
  unitCode: string,
): ShuffledQuickOption[] {
  const base = (item.quickGuessOptions ?? []).map((option, originalIndex) => ({
    option,
    originalIndex,
  }));
  if (base.length <= 1) return base;
  const copy = [...base];
  let seed = deterministicHash(`${studentId}:${unitCode}:${item.lemma}`);
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function computeAdaptiveMinDwellMs(item: LexicalBlueprintItem): number {
  const questionWords = (item.discoveryQuestionVi ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const optionWords = (item.quickGuessOptions ?? []).reduce(
    (sum, opt) => sum + opt.label.trim().split(/\s+/).filter(Boolean).length,
    0,
  );
  const raw = 900 + 30 * questionWords + 25 * optionWords;
  return Math.max(1400, Math.min(2300, raw));
}

export function isLowEffortResponse(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2) return true;
  return LOW_EFFORT_PATTERNS.some((re) => re.test(trimmed));
}

export function detectVietnameseDiacriticsInEnglish(text: string): boolean {
  return VIETNAMESE_DIACRITIC_RE.test(text.normalize("NFC"));
}

export function matchAuditorL1Interference(
  studentSentenceEn: string,
  rules: L1InterferenceRule[] | undefined,
): L1InterferenceRule | null {
  if (!rules || rules.length === 0) return null;
  const bounded = studentSentenceEn.slice(0, 220);
  for (const rule of rules) {
    try {
      const rx = new RegExp(rule.pattern, "i");
      if (rx.test(bounded)) {
        return rule;
      }
    } catch {
      continue;
    }
  }
  return null;
}

export function resolveLexicalClick(
  pack: PedagogyPack,
  item: LexicalBlueprintItem,
  budget: FrictionBudgetState,
  snapshot: LearnerSnapshot,
  nowMs: number = Date.now(),
  options: {
    clickedParagraphId?: string;
    enforceBlankGuard?: boolean;
    submittedVocabPracticeIds?: string[];
  } = {},
): WordClickResolution {
  const effectiveParagraphId = options.clickedParagraphId ?? item.paragraph;
  const key = item.lemma.toLowerCase();
  const prevMemory = snapshot.lexicalMemory[key];

  // 0. GUARD_LOCKED_BLANK when active assessment lock is enabled
  if (options.enforceBlankGuard) {
    const submittedIds = new Set(options.submittedVocabPracticeIds ?? []);
    const forms = new Set([
      key,
      item.surfaceForm.toLowerCase(),
      ...(item.inflections ?? []).map((f) => f.toLowerCase()),
    ]);
    const lockedPractice = pack.vocabPracticeGuides.find(
      (vp) =>
        !submittedIds.has(vp.itemId) && forms.has(vp.targetLemma.toLowerCase()),
    );
    if (lockedPractice) {
      const nextBudget = applyFrictionImpulse(
        budget,
        "GUARD_LOCKED_BLANK",
        effectiveParagraphId,
        nowMs,
      );
      return {
        gear: "GUARD_LOCKED_BLANK",
        item,
        anchorParagraphId: effectiveParagraphId,
        remainingCooldownSec: 0,
        highlightedClueQuote: null,
        pinnedToGoldenReview: false,
        nextBudget,
        nextSnapshot: {
          ...snapshot,
          telemetry: {
            ...snapshot.telemetry,
            auditorLookups: snapshot.telemetry.auditorLookups + 1,
            tutorEngineDecisions: snapshot.telemetry.tutorEngineDecisions + 1,
            lastLatencyMs: 1,
            lastTierUsed: "AUDITOR_TUTOR",
            lastDecisionMode: "SCRIPT_DETERMINISTIC",
          },
        },
      };
    }
  }

  const clickedParaText =
    pack.passage.paragraphs.find((p) => p.id === effectiveParagraphId)?.text ??
    "";
  const localClueValid = Boolean(
    effectiveParagraphId === item.paragraph &&
    item.clueQuoteExact &&
    clickedParaText.includes(item.clueQuoteExact),
  );

  // 1. GEAR 3B: Re-clicked within the same reading session after having already viewed meaning
  if (
    prevMemory &&
    prevMemory.sessionClicks >= 1 &&
    prevMemory.meaningViewedInSession !== false
  ) {
    let nextSnapshot = recordWordClickInMemory(
      snapshot,
      item.lemma,
      item.senseVi,
      pack.unitCode,
      nowMs,
      true,
    );
    const nextBudget = applyFrictionImpulse(
      budget,
      "GEAR_3B_MNEMONIC_LOCK",
      effectiveParagraphId,
      nowMs,
    );
    nextSnapshot = {
      ...nextSnapshot,
      telemetry: {
        ...nextSnapshot.telemetry,
        auditorLookups: nextSnapshot.telemetry.auditorLookups + 1,
        tutorEngineDecisions: nextSnapshot.telemetry.tutorEngineDecisions + 1,
        lastLatencyMs: 2,
        lastTierUsed: "AUDITOR_TUTOR",
        lastDecisionMode: "SCRIPT_DETERMINISTIC",
      },
    };
    return {
      gear: "GEAR_3B_MNEMONIC_LOCK",
      item,
      anchorParagraphId: effectiveParagraphId,
      remainingCooldownSec: checkFrictionBudget(
        nextBudget,
        effectiveParagraphId,
        nowMs,
        clickedParaText,
      ).remainingCooldownSec,
      highlightedClueQuote: localClueValid
        ? (item.clueQuoteExact ?? null)
        : null,
      pinnedToGoldenReview: true,
      nextBudget,
      nextSnapshot,
    };
  }

  // 2. GEAR 3A: Seen in an earlier Unit -> Episodic Story Recall!
  const matchedPrior = item.priorEncounters?.find(
    () =>
      (prevMemory && prevMemory.firstSeenUnit !== pack.unitCode) ||
      snapshot.personaId !== "new-1a",
  );

  if (
    matchedPrior ||
    (prevMemory && prevMemory.firstSeenUnit !== pack.unitCode)
  ) {
    let nextSnapshot = recordWordClickInMemory(
      snapshot,
      item.lemma,
      item.senseVi,
      pack.unitCode,
      nowMs,
      false,
    );
    const fallbackPrior: PriorEncounter = matchedPrior ?? {
      unitCode: prevMemory!.firstSeenUnit,
      episodicStoryCueVi: `Từ người quen ở Unit ${prevMemory!.firstSeenUnit}! Em thử lục lại ký ức câu chuyện bài trước xem "${item.lemma}" mang nét nghĩa gì nào?`,
      gentleRescueHintVi: item.imageryCueVi,
    };
    const nextBudget = applyFrictionImpulse(
      budget,
      "GEAR_3A_EPISODIC_RECALL",
      effectiveParagraphId,
      nowMs,
    );
    nextSnapshot = {
      ...nextSnapshot,
      telemetry: {
        ...nextSnapshot.telemetry,
        auditorLookups: nextSnapshot.telemetry.auditorLookups + 1,
        tutorEngineDecisions: nextSnapshot.telemetry.tutorEngineDecisions + 1,
        lastLatencyMs: 2,
        lastTierUsed: "AUDITOR_TUTOR",
        lastDecisionMode: "SCRIPT_DETERMINISTIC",
      },
    };
    return {
      gear: "GEAR_3A_EPISODIC_RECALL",
      item,
      anchorParagraphId: effectiveParagraphId,
      remainingCooldownSec: checkFrictionBudget(
        nextBudget,
        effectiveParagraphId,
        nowMs,
        clickedParaText,
      ).remainingCooldownSec,
      highlightedClueQuote: null,
      priorEncounter: fallbackPrior,
      pinnedToGoldenReview: false,
      nextBudget,
      nextSnapshot,
    };
  }

  // 3. Check Auditor's blueprint tier, local clue availability & Cognitive Friction Budget
  const budgetStatus = checkFrictionBudget(
    budget,
    effectiveParagraphId,
    nowMs,
    clickedParaText,
  );
  if (
    item.gearTier === "GEAR_1_INSTANT_FLOW" ||
    !localClueValid ||
    !budgetStatus.allowed
  ) {
    let nextSnapshot = recordWordClickInMemory(
      snapshot,
      item.lemma,
      item.senseVi,
      pack.unitCode,
      nowMs,
      true,
    );
    const downshifted =
      item.gearTier === "GEAR_2_GUIDED_DISCOVERY" &&
      localClueValid &&
      !budgetStatus.allowed;
    const nextBudget = applyFrictionImpulse(
      budget,
      "GEAR_1_INSTANT_FLOW",
      effectiveParagraphId,
      nowMs,
    );
    nextSnapshot = {
      ...nextSnapshot,
      telemetry: {
        ...nextSnapshot.telemetry,
        auditorLookups: nextSnapshot.telemetry.auditorLookups + 1,
        tutorEngineDecisions: nextSnapshot.telemetry.tutorEngineDecisions + 1,
        downshiftedByFrictionBudget:
          nextSnapshot.telemetry.downshiftedByFrictionBudget +
          (downshifted ? 1 : 0),
        lastLatencyMs: 1,
        lastTierUsed: "AUDITOR_TUTOR",
        lastDecisionMode: "SCRIPT_DETERMINISTIC",
      },
    };
    return {
      gear: "GEAR_1_INSTANT_FLOW",
      item,
      anchorParagraphId: effectiveParagraphId,
      downshiftReason: downshifted ? budgetStatus.downshiftReason : undefined,
      remainingCooldownSec: budgetStatus.remainingCooldownSec,
      highlightedClueQuote: null,
      pinnedToGoldenReview: false,
      nextBudget,
      nextSnapshot,
    };
  }

  // 4. GEAR 2: Guided Discovery (meaningViewedInSession stays false until student answers)
  let nextSnapshot = recordWordClickInMemory(
    snapshot,
    item.lemma,
    item.senseVi,
    pack.unitCode,
    nowMs,
    false,
  );
  const nextBudget = applyFrictionImpulse(
    budget,
    "GEAR_2_GUIDED_DISCOVERY",
    effectiveParagraphId,
    nowMs,
  );
  nextSnapshot = {
    ...nextSnapshot,
    telemetry: {
      ...nextSnapshot.telemetry,
      auditorLookups: nextSnapshot.telemetry.auditorLookups + 1,
      tutorEngineDecisions: nextSnapshot.telemetry.tutorEngineDecisions + 1,
      lastLatencyMs: 3,
      lastTierUsed: "AUDITOR_TUTOR",
      lastDecisionMode: "SCRIPT_DETERMINISTIC",
    },
  };

  return {
    gear: "GEAR_2_GUIDED_DISCOVERY",
    item,
    anchorParagraphId: effectiveParagraphId,
    remainingCooldownSec: 45,
    highlightedClueQuote: item.clueQuoteExact ?? null,
    pinnedToGoldenReview: false,
    nextBudget,
    nextSnapshot,
  };
}

export function evaluateQuickOptionGuess(
  item: LexicalBlueprintItem,
  optionIndex: number,
  dwellMs: number,
  fallbackAlreadyUsed: boolean,
  snapshot: LearnerSnapshot,
  nowMs: number = Date.now(),
): GuidedGuessEvaluation {
  const option = item.quickGuessOptions?.[optionIndex];
  if (!option) {
    return {
      kind: "SERIOUSNESS_NUDGE",
      feedbackVi:
        item.seriousnessFallbackHintVi ??
        "Em nhìn kỹ cụm từ tô sáng thêm 2 giây rồi chọn lại nhé!",
      unlockedMeaning: false,
      nextSnapshot: snapshot,
    };
  }

  // Outcome-Asymmetric Seriousness Gate:
  // 1) Physiological reflex floor (650ms) applies to every click.
  // 2) Deliberation threshold (1400..2300ms) applies ONLY when choosing an incorrect option on first tap,
  //    so strong readers who already inferred the meaning on the page (>= 650ms) are rewarded immediately.
  const delibMinMs = computeAdaptiveMinDwellMs(item);
  const failedReflexFloor = dwellMs < SERIOUSNESS_REFLEX_FLOOR_MS;
  const failedDeliberationOnWrong = !option.isCorrect && dwellMs < delibMinMs;

  if (
    !fallbackAlreadyUsed &&
    (failedReflexFloor || failedDeliberationOnWrong)
  ) {
    return {
      kind: "SERIOUSNESS_NUDGE",
      feedbackVi:
        item.seriousnessFallbackHintVi ??
        "Khoan đoán vội nè! Đọc cụm màu vàng thêm một nhịp xem câu chuyện đang diễn ra theo hướng nào nhé.",
      unlockedMeaning: false,
      nextSnapshot: {
        ...snapshot,
        telemetry: {
          ...snapshot.telemetry,
          tutorEngineDecisions: snapshot.telemetry.tutorEngineDecisions + 1,
          lastLatencyMs: 1,
          lastTierUsed: "AUDITOR_TUTOR",
          lastDecisionMode: "SCRIPT_DETERMINISTIC",
        },
      },
    };
  }

  const confidenceDamped = option.isCorrect && dwellMs < delibMinMs;
  const updatedSnapshot = recordDiscoveryOutcomeInMemory(
    snapshot,
    item.lemma,
    option.isCorrect,
    nowMs,
    confidenceDamped,
  );

  if (option.isCorrect) {
    return {
      kind: "CORRECT_DISCOVERY",
      feedbackVi: `Chuẩn xác! Em bắt manh mối ngữ cảnh rất nhạy — "${item.surfaceForm}" ở đây nghĩa là ${item.senseVi}.`,
      unlockedMeaning: true,
      confidenceDamped,
      nextSnapshot: {
        ...updatedSnapshot,
        telemetry: {
          ...updatedSnapshot.telemetry,
          tutorEngineDecisions:
            updatedSnapshot.telemetry.tutorEngineDecisions + 1,
          lastLatencyMs: 2,
          lastTierUsed: "AUDITOR_TUTOR",
          lastDecisionMode: "SCRIPT_DETERMINISTIC",
        },
      },
    };
  }

  return {
    kind: "HYPERCORRECTION_UNLOCK",
    feedbackVi: `${option.bridgeFeedbackVi ?? "Suy đoán rất đáng khen nhưng lệch một nhịp nhỏ so với chi tiết trong bài."} Nhờ pha đối chiếu này, em sẽ nhớ rất sâu: "${item.surfaceForm}" nghĩa là ${item.senseVi}!`,
    unlockedMeaning: true,
    nextSnapshot: {
      ...updatedSnapshot,
      telemetry: {
        ...updatedSnapshot.telemetry,
        tutorEngineDecisions:
          updatedSnapshot.telemetry.tutorEngineDecisions + 1,
        lastLatencyMs: 2,
        lastTierUsed: "AUDITOR_TUTOR",
        lastDecisionMode: "SCRIPT_DETERMINISTIC",
      },
    },
  };
}

export function findProactiveSkillWarning(
  pack: PedagogyPack,
  question: QuestionDiagnostic,
  snapshot: LearnerSnapshot,
): CrossUnitLink | null {
  const directLink = pack.crossUnitLinks.find(
    (link) => link.triggerTarget === question.questionId,
  );
  if (!directLink) return null;

  const skillRow = snapshot.skillProfile[question.skillType];
  if (directLink.linkedPriorUnit === null) {
    return directLink;
  }
  if (skillRow && skillRow.trapHits > 0) {
    return directLink;
  }
  return null;
}

export function evaluateComprehensionSelection(
  question: QuestionDiagnostic,
  choiceKey: string,
  snapshot: LearnerSnapshot,
): {
  isCorrect: boolean;
  trapDetail: ChoiceTrapDetail;
  nextSnapshot: LearnerSnapshot;
} {
  const trapDetail = question.choiceTraps[choiceKey] ?? {
    trapType: "NOT_MENTIONED",
    coachingVi: "Hãy đối chiếu lại câu chứa bằng chứng trong đoạn văn nhé.",
  };
  const isCorrect = trapDetail.trapType === "CORRECT";
  const nextSnapshot = recordSkillAttemptInMemory(
    snapshot,
    question.questionId,
    question.skillType,
    trapDetail.trapType,
    choiceKey,
  );

  return {
    isCorrect,
    trapDetail,
    nextSnapshot: {
      ...nextSnapshot,
      telemetry: {
        ...nextSnapshot.telemetry,
        auditorLookups: nextSnapshot.telemetry.auditorLookups + 1,
        tutorEngineDecisions: nextSnapshot.telemetry.tutorEngineDecisions + 1,
        lastLatencyMs: 2,
        lastTierUsed: "AUDITOR_TUTOR",
        lastDecisionMode: "SCRIPT_DETERMINISTIC",
      },
    },
  };
}

export function maskLemmaForActiveRecall(lemma: string): string {
  const parts = lemma.trim().split(/\s+/).filter(Boolean);
  const maskedParts = parts.map((word) => {
    if (word.length <= 3) {
      return [
        word[0],
        ...Array.from({ length: Math.max(1, word.length - 1) }, () => "_"),
      ].join(" ");
    }
    const prefixChars = word.slice(0, 2).split("");
    const blanks = Array.from({ length: word.length - 2 }, () => "_");
    return [...prefixChars, ...blanks].join(" ");
  });
  const counts = parts.map((w) => w.length).join(" + ");
  return `${maskedParts.join("   ")} (${counts})`;
}

export function buildPreSessionWarmup(
  snapshot: LearnerSnapshot,
  nowMs: number = Date.now(),
): WarmupPromptItem[] {
  const dueRows = Object.values(snapshot.lexicalMemory)
    .filter(
      (row) =>
        row.senseVi.length > 0 &&
        (Boolean(row.teacherPinned) || Date.parse(row.nextReviewAt) <= nowMs),
    )
    .sort((a, b) => {
      const pinBoostA = a.teacherPinned ? 100 : 0;
      const pinBoostB = b.teacherPinned ? 100 : 0;
      const overdueDaysA = Math.max(
        0,
        (nowMs - Date.parse(a.nextReviewAt)) / 86_400_000,
      );
      const overdueDaysB = Math.max(
        0,
        (nowMs - Date.parse(b.nextReviewAt)) / 86_400_000,
      );
      const scoreA = pinBoostA + overdueDaysA + 2 * (3 - a.masteryLevel);
      const scoreB = pinBoostB + overdueDaysB + 2 * (3 - b.masteryLevel);
      return scoreB - scoreA;
    })
    .slice(0, MAX_PRE_SESSION_WARMUP_ITEMS);

  return dueRows.map((row) => ({
    lemma: row.lemma,
    maskedHintEn: maskLemmaForActiveRecall(row.lemma),
    senseVi: row.senseVi,
    firstSeenUnit: row.firstSeenUnit,
    teacherPinned: Boolean(row.teacherPinned),
  }));
}

export function selectGoldenReviewItems(
  pack: PedagogyPack,
  snapshot: LearnerSnapshot,
  sessionSkillTraps: Partial<Record<ReadingSkillType, number>>,
  completedSentenceKeys: ReadonlySet<string> = new Set(),
): RankedGoldenItem[] {
  const band1to3: Omit<RankedGoldenItem, "assignedTaskType">[] = [];
  const band4ZeroClick: Omit<RankedGoldenItem, "assignedTaskType">[] = [];

  for (const candidate of pack.endOfLessonGoldenCandidates) {
    const key = candidate.lemmaOrSkill;
    const futureCount = candidate.futureUnitsCount ?? 0;

    if (candidate.kind === "skill") {
      const trapCount =
        sessionSkillTraps[key.toUpperCase() as ReadingSkillType] ?? 0;
      if (trapCount <= 0) continue;
      // Band 2: [130, 185) — Session skill trap
      const utilityScore =
        130 + 12 * Math.min(3, trapCount) + 4 * Math.log(1 + futureCount);
      band1to3.push({
        candidate,
        utilityScore: Number(utilityScore.toFixed(2)),
        priorityRank: 2,
        priorityReasonVi: `Ưu tiên #2 · Kỹ năng ${key} vừa vướng ${trapCount} bẫy nhiễu hôm nay — làm nhanh 1 bài phân biệt bẫy 20 giây.`,
      });
      continue;
    }

    const mem = snapshot.lexicalMemory[key.toLowerCase()];
    const sessionClicks = mem?.sessionClicks ?? 0;
    const rawMastery = mem?.masteryLevel ?? 0;
    const wasSubmittedSentence = completedSentenceKeys.has(key.toLowerCase());
    // Keep submitted sentence item anchored in its exact slot so praise feedback never vanishes or swaps on Mastery 3 promotion!
    const mastery = wasSubmittedSentence ? 0 : rawMastery;

    if (sessionClicks >= 2) {
      // Band 1: [200, 260) — Intra-session re-click >= 2
      const utilityScore =
        200 +
        8 * Math.min(3, sessionClicks - 2) +
        6 * (3 - mastery) +
        4 * Math.log(1 + futureCount);
      band1to3.push({
        candidate,
        utilityScore: Number(utilityScore.toFixed(2)),
        priorityRank: 1,
        priorityReasonVi: `Ưu tiên #1 · Em đã tra lại "${key}" ${sessionClicks} lần trong bài — tự đặt 1 câu ngắn gắn với bản thân để nhớ sâu.`,
      });
    } else if (sessionClicks === 1 && mastery < 3) {
      // Band 3: [60, 105) — Clicked once & not yet mastered
      const utilityScore =
        60 + 8 * (3 - mastery) + 5 * Math.log(1 + futureCount);
      band1to3.push({
        candidate,
        utilityScore: Number(utilityScore.toFixed(2)),
        priorityRank: 3,
        priorityReasonVi: `Ưu tiên #3 · Từ mới vừa khám phá hôm nay (${futureCount > 0 ? `gặp lại ở ${futureCount} bài sau` : "từ trọng tâm của bài"}).`,
      });
    } else if (sessionClicks === 0 && mastery < 3) {
      // Band 4: [0, 45) — Smooth reading anchor (at most 1 item used if < 3 items from Bands 1..3)
      const utilityScore = 6 * (3 - mastery) + 5 * Math.log(1 + futureCount);
      band4ZeroClick.push({
        candidate,
        utilityScore: Number(utilityScore.toFixed(2)),
        priorityRank: 4,
        priorityReasonVi: `Ưu tiên #3 · Từ học thuật cốt lõi của bài (${futureCount > 0 ? `sẽ tái xuất hiện ở ${futureCount} bài kế tiếp` : "củng cố nhẹ cuối buổi"}).`,
      });
    }
  }

  band1to3.sort((a, b) => b.utilityScore - a.utilityScore);
  band4ZeroClick.sort((a, b) => b.utilityScore - a.utilityScore);

  const merged = [...band1to3];
  if (merged.length < MAX_GOLDEN_REVIEW_ITEMS && band4ZeroClick.length > 0) {
    // Cap Band 4 to 1 item if smooth zero-click session, or fill up to 3 if needed for first-time learners
    const needed =
      band1to3.length === 0
        ? Math.min(2, band4ZeroClick.length)
        : Math.min(MAX_GOLDEN_REVIEW_ITEMS - merged.length, 1);
    merged.push(...band4ZeroClick.slice(0, needed));
  }

  const top = merged.slice(0, MAX_GOLDEN_REVIEW_ITEMS);
  let activeSentenceAssigned = top.some((e) =>
    completedSentenceKeys.has(e.candidate.lemmaOrSkill.toLowerCase()),
  );

  return top.map((entry) => {
    const isCompletedSentence = completedSentenceKeys.has(
      entry.candidate.lemmaOrSkill.toLowerCase(),
    );
    if (isCompletedSentence) {
      return {
        ...entry,
        assignedTaskType: "ACTIVE_SENTENCE",
      };
    }
    if (entry.candidate.kind !== "skill" && !activeSentenceAssigned) {
      activeSentenceAssigned = true;
      return {
        ...entry,
        assignedTaskType: "ACTIVE_SENTENCE",
      };
    }
    return {
      ...entry,
      assignedTaskType: entry.candidate.microDrill
        ? "MICRO_DRILL"
        : "ACTIVE_SENTENCE",
    };
  });
}
