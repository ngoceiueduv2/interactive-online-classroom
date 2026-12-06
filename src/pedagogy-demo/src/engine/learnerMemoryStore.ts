import type {
  ChoiceTrapType,
  LearnerSnapshot,
  MasteryLevel,
  QuestionFirstAttemptRecord,
  ReadingSkillType,
  StudentLexicalMemoryRow,
  StudentSkillProfileRow,
} from "./contracts.ts";

const STORAGE_KEY = "ilw.pedagogyDemo.learnerSnapshot.v2";
const BASE_INTERVAL_DAYS: Record<MasteryLevel, number> = {
  0: 1,
  1: 3,
  2: 7,
  3: 21,
};

export function computeSpacedIntervalDays(
  mastery: MasteryLevel,
  discoveryHits: number = 0,
  discoveryAttempts: number = 0,
  sessionClicks: number = 1,
  reviewStreak: number = 0,
): number {
  const base = BASE_INTERVAL_DAYS[mastery];
  const rHit = (discoveryHits + 1) / (discoveryAttempts + 2);
  const accuracyFactor = 0.7 + 0.6 * rHit;
  const streakMultiplier = Math.pow(
    1.6,
    Math.min(4, Math.max(0, reviewStreak)),
  );
  const instabilityDamper = sessionClicks >= 2 ? 0.5 : 1.0;
  const rawDays = Math.round(
    base * streakMultiplier * accuracyFactor * instabilityDamper,
  );
  return Math.max(1, Math.min(90, rawDays));
}

export function computeNextReviewIso(
  mastery: MasteryLevel,
  nowMs: number = Date.now(),
  discoveryHits: number = 0,
  discoveryAttempts: number = 0,
  sessionClicks: number = 1,
  reviewStreak: number = 0,
): string {
  const days = computeSpacedIntervalDays(
    mastery,
    discoveryHits,
    discoveryAttempts,
    sessionClicks,
    reviewStreak,
  );
  return new Date(nowMs + days * 86_400_000).toISOString();
}

function createDefaultTelemetry(
  overrides: Partial<LearnerSnapshot["telemetry"]> = {},
): LearnerSnapshot["telemetry"] {
  return {
    auditorLookups: 0,
    tutorEngineDecisions: 0,
    deterministicL1Catches: 0,
    semanticAiCalls: 0,
    ai1ComprehensionCalls: 0,
    ai2GenerationCalls: 0,
    downshiftedByFrictionBudget: 0,
    lastLatencyMs: 0,
    lastTierUsed: "AUDITOR_TUTOR",
    lastDecisionMode: "SCRIPT_DETERMINISTIC",
    ...overrides,
  };
}

export function createPersonaSnapshot(
  personaId: LearnerSnapshot["personaId"],
  nowMs: number = Date.now(),
): LearnerSnapshot {
  const studentId = "00000000-0000-4000-8000-000000000101";
  const overdueIso = new Date(nowMs - 3_600_000).toISOString();
  const futureIso = new Date(nowMs + 5 * 86_400_000).toISOString();

  if (personaId === "new-1a") {
    return {
      studentId,
      personaId,
      personaLabelVi: "Học sinh mới bắt đầu Unit 1A (Hồ sơ trắng)",
      lexicalMemory: {},
      skillProfile: {},
      attemptedQuestionIds: [],
      aidedQuestionIds: [],
      questionFirstAttempts: {},
      telemetry: createDefaultTelemetry(),
    };
  }

  const base1AMemory: Record<string, StudentLexicalMemoryRow> = {
    assist: {
      studentId,
      lemma: "assist",
      senseVi: "giúp đỡ, hỗ trợ (trang trọng hơn 'help')",
      firstSeenUnit: "1A",
      lastSeenUnit: "1A",
      totalClicks: 2,
      sessionClicks: 0,
      discoveryAttempts: 1,
      discoveryHits: 1,
      masteryLevel: 2,
      reviewStreak: 0,
      nextReviewAt: overdueIso,
      lastSampleSentenceEn: "I often assist my mom with dinner after school.",
      lastProductionStatus: "verified",
    },
    advantage: {
      studentId,
      lemma: "advantage",
      senseVi: "lợi thế, điều có lợi giúp dễ thành công",
      firstSeenUnit: "1A",
      lastSeenUnit: "1A",
      totalClicks: 1,
      sessionClicks: 0,
      discoveryAttempts: 1,
      discoveryHits: 1,
      masteryLevel: 1,
      reviewStreak: 0,
      nextReviewAt: overdueIso,
    },
    alike: {
      studentId,
      lemma: "alike",
      senseVi: "giống nhau ở một số điểm",
      firstSeenUnit: "1A",
      lastSeenUnit: "1A",
      totalClicks: 1,
      sessionClicks: 0,
      discoveryAttempts: 1,
      discoveryHits: 1,
      masteryLevel: 2,
      reviewStreak: 1,
      nextReviewAt: futureIso,
    },
    special: {
      studentId,
      lemma: "special",
      senseVi: "đặc biệt, riêng biệt không lẫn với ai",
      firstSeenUnit: "1A",
      lastSeenUnit: "1A",
      totalClicks: 1,
      sessionClicks: 0,
      discoveryAttempts: 1,
      discoveryHits: 1,
      masteryLevel: 2,
      reviewStreak: 1,
      nextReviewAt: futureIso,
    },
    intelligent: {
      studentId,
      lemma: "intelligent",
      senseVi: "thông minh, có khả năng suy nghĩ và học nhanh",
      firstSeenUnit: "1A",
      lastSeenUnit: "1A",
      totalClicks: 1,
      sessionClicks: 0,
      discoveryAttempts: 1,
      discoveryHits: 1,
      masteryLevel: 2,
      reviewStreak: 1,
      nextReviewAt: futureIso,
    },
    communicate: {
      studentId,
      lemma: "communicate",
      senseVi: "giao tiếp, trao đổi thông tin với nhau",
      firstSeenUnit: "1A",
      lastSeenUnit: "1A",
      totalClicks: 1,
      sessionClicks: 0,
      discoveryAttempts: 1,
      discoveryHits: 1,
      masteryLevel: 2,
      reviewStreak: 0,
      nextReviewAt: futureIso,
    },
    method: {
      studentId,
      lemma: "method",
      senseVi: "phương pháp, cách thức thực hiện",
      firstSeenUnit: "1A",
      lastSeenUnit: "1A",
      totalClicks: 1,
      sessionClicks: 0,
      discoveryAttempts: 1,
      discoveryHits: 1,
      masteryLevel: 2,
      reviewStreak: 0,
      nextReviewAt: futureIso,
    },
  };

  if (personaId === "continuing-1b") {
    return {
      studentId,
      personaId,
      personaLabelVi:
        "Buổi 2 · Đã học xong 1A, bước sang 1B (Kích hoạt Ôn 45s & Cấp 3A)",
      lexicalMemory: base1AMemory,
      skillProfile: {
        INFERENCE: {
          studentId,
          skillType: "INFERENCE",
          attempts: 2,
          correctFirstTry: 0,
          trapHits: 2,
          remediationAttempts: 1,
          remediationHits: 1,
          recentTrapTypes: ["LEXICAL_TRAP_EXACT_WORDS", "NOT_MENTIONED"],
        },
        DETAIL_PARAPHRASE: {
          studentId,
          skillType: "DETAIL_PARAPHRASE",
          attempts: 3,
          correctFirstTry: 2,
          trapHits: 0,
          remediationAttempts: 0,
          remediationHits: 0,
          recentTrapTypes: [],
        },
      },
      attemptedQuestionIds: ["1A-RC-Q2", "1A-RC-Q4", "1A-RC-Q5"],
      aidedQuestionIds: [],
      questionFirstAttempts: {
        "1A-RC-Q2": {
          questionId: "1A-RC-Q2",
          firstOutcome: "incorrect",
          firstChoice: "A",
          firstTrapType: "LEXICAL_TRAP_EXACT_WORDS",
        },
      },
      telemetry: createDefaultTelemetry({
        auditorLookups: 6,
        tutorEngineDecisions: 9,
        deterministicL1Catches: 1,
        semanticAiCalls: 1,
        ai1ComprehensionCalls: 1,
        downshiftedByFrictionBudget: 1,
        lastLatencyMs: 2,
      }),
    };
  }

  return {
    studentId,
    personaId: "journey-4a",
    personaLabelVi:
      "Hành trình dài hạn · Đã qua Unit 1A & 1B, tiến vào Unit 4A (Vũ trụ)",
    lexicalMemory: {
      ...base1AMemory,
      assist: {
        ...base1AMemory.assist,
        nextReviewAt: futureIso,
        masteryLevel: 3,
        reviewStreak: 1,
      },
      advantage: {
        ...base1AMemory.advantage,
        nextReviewAt: futureIso,
        masteryLevel: 2,
      },
      intelligent: {
        ...base1AMemory.intelligent,
        masteryLevel: 3,
        reviewStreak: 2,
        nextReviewAt: futureIso,
      },
      survive: {
        studentId,
        lemma: "survive",
        senseVi: "sống sót vượt qua hiểm nguy",
        firstSeenUnit: "1B",
        lastSeenUnit: "1B",
        totalClicks: 2,
        sessionClicks: 0,
        discoveryAttempts: 1,
        discoveryHits: 1,
        masteryLevel: 2,
        reviewStreak: 0,
        teacherPinned: true,
        nextReviewAt: overdueIso,
        lastSampleSentenceEn:
          "Octopuses change their skin color quickly to survive in the ocean.",
        lastProductionStatus: "pending_teacher",
      },
      system: {
        studentId,
        lemma: "system",
        senseVi: "hệ thống có các phần phối hợp với nhau",
        firstSeenUnit: "1A",
        lastSeenUnit: "1A",
        totalClicks: 1,
        sessionClicks: 0,
        discoveryAttempts: 1,
        discoveryHits: 1,
        masteryLevel: 1,
        reviewStreak: 0,
        nextReviewAt: overdueIso,
      },
      develop: {
        studentId,
        lemma: "develop",
        senseVi: "phát triển, hình thành dần năng lực hoặc sự sống",
        firstSeenUnit: "1B",
        lastSeenUnit: "1B",
        totalClicks: 1,
        sessionClicks: 0,
        discoveryAttempts: 1,
        discoveryHits: 1,
        masteryLevel: 2,
        reviewStreak: 1,
        nextReviewAt: futureIso,
      },
      creature: {
        studentId,
        lemma: "creature",
        senseVi: "sinh vật sống (thường chỉ loài vật)",
        firstSeenUnit: "1B",
        lastSeenUnit: "1B",
        totalClicks: 1,
        sessionClicks: 0,
        discoveryAttempts: 1,
        discoveryHits: 1,
        masteryLevel: 2,
        reviewStreak: 0,
        lastRescueUnit: "1B",
        nextReviewAt: futureIso,
      },
    },
    skillProfile: {
      DETAIL_PARAPHRASE: {
        studentId,
        skillType: "DETAIL_PARAPHRASE",
        attempts: 5,
        correctFirstTry: 3,
        trapHits: 2,
        remediationAttempts: 1,
        remediationHits: 1,
        recentTrapTypes: ["WRONG_PARAGRAPH_MIX"],
      },
      INFERENCE: {
        studentId,
        skillType: "INFERENCE",
        attempts: 4,
        correctFirstTry: 2,
        trapHits: 1,
        remediationAttempts: 0,
        remediationHits: 0,
        recentTrapTypes: ["NOT_MENTIONED"],
      },
      REFERENCE_PRONOUN: {
        studentId,
        skillType: "REFERENCE_PRONOUN",
        attempts: 2,
        correctFirstTry: 1,
        trapHits: 1,
        remediationAttempts: 0,
        remediationHits: 0,
        recentTrapTypes: ["ANTECEDENT_ROLE_CONFUSION"],
      },
    },
    attemptedQuestionIds: [
      "1A-RC-Q2",
      "1A-RC-Q4",
      "1A-RC-Q5",
      "1B-RC-Q2",
      "1B-RC-Q3",
      "1B-RC-Q5",
    ],
    aidedQuestionIds: ["1B-RC-Q5"],
    questionFirstAttempts: {
      "1A-RC-Q2": {
        questionId: "1A-RC-Q2",
        firstOutcome: "incorrect",
        firstChoice: "A",
        firstTrapType: "LEXICAL_TRAP_EXACT_WORDS",
      },
      "1B-RC-Q5": {
        questionId: "1B-RC-Q5",
        firstOutcome: "incorrect",
        firstChoice: "A",
        firstTrapType: "ANTECEDENT_ROLE_CONFUSION",
      },
    },
    telemetry: createDefaultTelemetry({
      auditorLookups: 14,
      tutorEngineDecisions: 21,
      deterministicL1Catches: 3,
      semanticAiCalls: 2,
      ai1ComprehensionCalls: 1,
      ai2GenerationCalls: 1,
      downshiftedByFrictionBudget: 3,
      lastLatencyMs: 2,
    }),
  };
}

export function loadLearnerSnapshot(): LearnerSnapshot {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createPersonaSnapshot("new-1a");
    const parsed = JSON.parse(raw) as LearnerSnapshot;
    if (
      parsed &&
      typeof parsed.studentId === "string" &&
      parsed.lexicalMemory
    ) {
      return {
        ...parsed,
        telemetry: createDefaultTelemetry(parsed.telemetry),
      };
    }
    return createPersonaSnapshot("new-1a");
  } catch {
    return createPersonaSnapshot("new-1a");
  }
}

export function saveLearnerSnapshot(snapshot: LearnerSnapshot): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors in restricted frames
  }
}

export function resetSessionClicksForUnit(
  snapshot: LearnerSnapshot,
): LearnerSnapshot {
  const updated: Record<string, StudentLexicalMemoryRow> = {};
  for (const [lemma, row] of Object.entries(snapshot.lexicalMemory)) {
    updated[lemma] = {
      ...row,
      sessionClicks: 0,
      sessionRegressed: false,
      meaningViewedInSession: false,
    };
  }
  return {
    ...snapshot,
    lexicalMemory: updated,
  };
}

export function recordWordClickInMemory(
  snapshot: LearnerSnapshot,
  lemma: string,
  senseVi: string,
  unitCode: string,
  nowMs: number = Date.now(),
  meaningViewedImmediately: boolean = true,
): LearnerSnapshot {
  const key = lemma.toLowerCase();
  const prev = snapshot.lexicalMemory[key];
  const nextRow: StudentLexicalMemoryRow = prev
    ? (() => {
        const wasViewed = prev.meaningViewedInSession !== false;
        const nextSessionClicks = wasViewed
          ? prev.sessionClicks + 1
          : Math.max(1, prev.sessionClicks);
        const shouldRegress =
          wasViewed &&
          nextSessionClicks >= 2 &&
          prev.masteryLevel >= 2 &&
          !prev.sessionRegressed;
        const regressedMastery: MasteryLevel = shouldRegress
          ? ((prev.masteryLevel - 1) as MasteryLevel)
          : prev.masteryLevel;
        const nextStreak = shouldRegress ? 0 : (prev.reviewStreak ?? 0);

        return {
          ...prev,
          lastSeenUnit: unitCode,
          totalClicks: prev.totalClicks + 1,
          sessionClicks: nextSessionClicks,
          masteryLevel: regressedMastery,
          reviewStreak: nextStreak,
          sessionRegressed: prev.sessionRegressed || shouldRegress,
          meaningViewedInSession: wasViewed || meaningViewedImmediately,
          nextReviewAt:
            nextSessionClicks >= 2
              ? computeNextReviewIso(
                  regressedMastery,
                  nowMs,
                  prev.discoveryHits,
                  prev.discoveryAttempts,
                  nextSessionClicks,
                  nextStreak,
                )
              : prev.nextReviewAt,
        };
      })()
    : {
        studentId: snapshot.studentId,
        lemma: key,
        senseVi,
        firstSeenUnit: unitCode,
        lastSeenUnit: unitCode,
        totalClicks: 1,
        sessionClicks: 1,
        discoveryAttempts: 0,
        discoveryHits: 0,
        masteryLevel: 0,
        reviewStreak: 0,
        sessionRegressed: false,
        meaningViewedInSession: meaningViewedImmediately,
        nextReviewAt: computeNextReviewIso(0, nowMs),
      };

  return {
    ...snapshot,
    lexicalMemory: {
      ...snapshot.lexicalMemory,
      [key]: nextRow,
    },
  };
}

export function regressMasteryOnForgetInMemory(
  snapshot: LearnerSnapshot,
  lemma: string,
  nowMs: number = Date.now(),
  rescueUnitCode?: string,
): LearnerSnapshot {
  const key = lemma.toLowerCase();
  const prev = snapshot.lexicalMemory[key];
  if (!prev) return snapshot;

  const canDrop = !prev.sessionRegressed;
  const regressed: MasteryLevel = canDrop
    ? prev.masteryLevel > 1
      ? ((prev.masteryLevel - 1) as MasteryLevel)
      : 1
    : prev.masteryLevel;

  return {
    ...snapshot,
    lexicalMemory: {
      ...snapshot.lexicalMemory,
      [key]: {
        ...prev,
        masteryLevel: regressed,
        reviewStreak: 0,
        sessionRegressed: true,
        meaningViewedInSession: true,
        teacherPinned: false,
        lastRescueUnit: rescueUnitCode ?? prev.lastRescueUnit,
        nextReviewAt: computeNextReviewIso(
          regressed,
          nowMs,
          prev.discoveryHits,
          prev.discoveryAttempts,
          Math.max(2, prev.sessionClicks),
          0,
        ),
      },
    },
  };
}

export function confirmReceptiveRecallInMemory(
  snapshot: LearnerSnapshot,
  lemma: string,
  nowMs: number = Date.now(),
  isCrossSessionDueWarmup: boolean = false,
): LearnerSnapshot {
  const key = lemma.toLowerCase();
  const prev = snapshot.lexicalMemory[key];
  if (!prev) return snapshot;

  const prevStreak = prev.reviewStreak ?? 0;
  const nextStreak = isCrossSessionDueWarmup ? prevStreak + 1 : prevStreak;
  const promoteToActive =
    isCrossSessionDueWarmup && prev.masteryLevel >= 2 && prevStreak >= 1;
  const targetMastery: MasteryLevel = promoteToActive
    ? 3
    : (Math.max(prev.masteryLevel, 2) as MasteryLevel);

  return {
    ...snapshot,
    lexicalMemory: {
      ...snapshot.lexicalMemory,
      [key]: {
        ...prev,
        masteryLevel: targetMastery,
        reviewStreak: nextStreak,
        meaningViewedInSession: true,
        teacherPinned: isCrossSessionDueWarmup ? false : prev.teacherPinned,
        nextReviewAt: computeNextReviewIso(
          targetMastery,
          nowMs,
          prev.discoveryHits,
          prev.discoveryAttempts,
          prev.sessionClicks,
          nextStreak,
        ),
      },
    },
  };
}

export function recordDiscoveryOutcomeInMemory(
  snapshot: LearnerSnapshot,
  lemma: string,
  isCorrect: boolean,
  nowMs: number = Date.now(),
  confidenceDamped: boolean = false,
): LearnerSnapshot {
  const key = lemma.toLowerCase();
  const prev = snapshot.lexicalMemory[key];
  if (!prev) return snapshot;
  const nextAttempts = prev.discoveryAttempts + 1;
  const nextHits =
    prev.discoveryHits + (isCorrect && !confidenceDamped ? 1 : 0);
  const targetMastery: MasteryLevel = isCorrect
    ? (Math.max(prev.masteryLevel, 2) as MasteryLevel)
    : (Math.max(prev.masteryLevel, 1) as MasteryLevel);
  const streak = prev.reviewStreak ?? 0;

  return {
    ...snapshot,
    lexicalMemory: {
      ...snapshot.lexicalMemory,
      [key]: {
        ...prev,
        discoveryAttempts: nextAttempts,
        discoveryHits: nextHits,
        masteryLevel: targetMastery,
        meaningViewedInSession: true,
        nextReviewAt: computeNextReviewIso(
          targetMastery,
          nowMs,
          nextHits,
          nextAttempts,
          prev.sessionClicks,
          streak,
        ),
      },
    },
  };
}

export function promoteActiveProductionInMemory(
  snapshot: LearnerSnapshot,
  lemma: string,
  sentenceEn: string,
  nowMs: number = Date.now(),
  status: "verified" | "pending_teacher" = "verified",
): LearnerSnapshot {
  const key = lemma.toLowerCase();
  const prev = snapshot.lexicalMemory[key];
  const targetMastery: MasteryLevel =
    status === "verified"
      ? 3
      : (Math.max(prev?.masteryLevel ?? 0, 2) as MasteryLevel);
  const streak = prev?.reviewStreak ?? 0;

  const baseRow: StudentLexicalMemoryRow = prev ?? {
    studentId: snapshot.studentId,
    lemma: key,
    senseVi: "",
    firstSeenUnit: "1A",
    lastSeenUnit: "1A",
    totalClicks: 1,
    sessionClicks: 1,
    discoveryAttempts: 0,
    discoveryHits: 0,
    masteryLevel: targetMastery,
    reviewStreak: 0,
    nextReviewAt: computeNextReviewIso(targetMastery, nowMs),
  };

  return {
    ...snapshot,
    lexicalMemory: {
      ...snapshot.lexicalMemory,
      [key]: {
        ...baseRow,
        masteryLevel: targetMastery,
        reviewStreak: streak,
        nextReviewAt: computeNextReviewIso(
          targetMastery,
          nowMs,
          baseRow.discoveryHits,
          baseRow.discoveryAttempts,
          1,
          streak,
        ),
        lastSampleSentenceEn: sentenceEn,
        lastProductionStatus: status,
      },
    },
  };
}

export function toggleTeacherPinInMemory(
  snapshot: LearnerSnapshot,
  lemma: string,
  senseVi: string,
  unitCode: string,
  nowMs: number = Date.now(),
): LearnerSnapshot {
  const key = lemma.toLowerCase();
  const prev = snapshot.lexicalMemory[key];
  const nextPinned = !(prev?.teacherPinned ?? false);
  const row: StudentLexicalMemoryRow = prev
    ? {
        ...prev,
        teacherPinned: nextPinned,
        nextReviewAt: nextPinned
          ? new Date(nowMs - 60_000).toISOString()
          : prev.nextReviewAt,
      }
    : {
        studentId: snapshot.studentId,
        lemma: key,
        senseVi,
        firstSeenUnit: unitCode,
        lastSeenUnit: unitCode,
        totalClicks: 0,
        sessionClicks: 0,
        discoveryAttempts: 0,
        discoveryHits: 0,
        masteryLevel: 1,
        reviewStreak: 0,
        teacherPinned: true,
        nextReviewAt: new Date(nowMs - 60_000).toISOString(),
      };

  return {
    ...snapshot,
    lexicalMemory: {
      ...snapshot.lexicalMemory,
      [key]: row,
    },
  };
}

export function markQuestionAidedInMemory(
  snapshot: LearnerSnapshot,
  questionId: string,
): LearnerSnapshot {
  const aided = new Set(snapshot.aidedQuestionIds ?? []);
  aided.add(questionId);
  return {
    ...snapshot,
    aidedQuestionIds: [...aided],
  };
}

export function recordSkillAttemptInMemory(
  snapshot: LearnerSnapshot,
  questionId: string,
  skillType: ReadingSkillType,
  trapType: ChoiceTrapType,
  choiceKey?: string,
): LearnerSnapshot {
  const prev: StudentSkillProfileRow = snapshot.skillProfile[skillType] ?? {
    studentId: snapshot.studentId,
    skillType,
    attempts: 0,
    correctFirstTry: 0,
    trapHits: 0,
    remediationAttempts: 0,
    remediationHits: 0,
    recentTrapTypes: [],
  };

  const priorQuestions = new Set(snapshot.attemptedQuestionIds ?? []);
  const wasAided = new Set(snapshot.aidedQuestionIds ?? []).has(questionId);
  const isFirstAttemptOnThisQuestion = !priorQuestions.has(questionId);
  priorQuestions.add(questionId);

  const isCorrect = trapType === "CORRECT";
  const nextTraps = isCorrect
    ? prev.recentTrapTypes
    : [trapType, ...prev.recentTrapTypes.filter((t) => t !== trapType)].slice(
        0,
        4,
      );

  const prevFirstMap = snapshot.questionFirstAttempts ?? {};
  const nextFirstMap: Record<string, QuestionFirstAttemptRecord> = prevFirstMap[
    questionId
  ]
    ? prevFirstMap
    : {
        ...prevFirstMap,
        [questionId]: {
          questionId,
          firstOutcome: !isCorrect
            ? "incorrect"
            : wasAided
              ? "aided"
              : "correct",
          firstChoice: choiceKey,
          firstTrapType: trapType,
        },
      };

  return {
    ...snapshot,
    attemptedQuestionIds: [...priorQuestions],
    questionFirstAttempts: nextFirstMap,
    skillProfile: {
      ...snapshot.skillProfile,
      [skillType]: {
        ...prev,
        attempts: prev.attempts + 1,
        correctFirstTry:
          prev.correctFirstTry +
          (isCorrect && isFirstAttemptOnThisQuestion && !wasAided ? 1 : 0),
        trapHits: prev.trapHits + (isCorrect ? 0 : 1),
        recentTrapTypes: nextTraps,
      },
    },
  };
}

export function recordParallelRemediationAttemptInMemory(
  snapshot: LearnerSnapshot,
  skillType: ReadingSkillType,
  isCorrect: boolean,
): LearnerSnapshot {
  const prev: StudentSkillProfileRow = snapshot.skillProfile[skillType] ?? {
    studentId: snapshot.studentId,
    skillType,
    attempts: 0,
    correctFirstTry: 0,
    trapHits: 0,
    remediationAttempts: 0,
    remediationHits: 0,
    recentTrapTypes: [],
  };

  return {
    ...snapshot,
    skillProfile: {
      ...snapshot.skillProfile,
      [skillType]: {
        ...prev,
        remediationAttempts: (prev.remediationAttempts ?? 0) + 1,
        remediationHits: (prev.remediationHits ?? 0) + (isCorrect ? 1 : 0),
      },
    },
  };
}

export function exportMemorySqlPreview(snapshot: LearnerSnapshot): string {
  const lines: string[] = [
    "-- Live SQL state preview for 011_adaptive_pedagogy.sql (MariaDB ReadCommitted + Parent Row Lock)",
  ];
  for (const row of Object.values(snapshot.lexicalMemory)) {
    const escapedLemma = row.lemma.replace(/'/g, "''");
    const escapedCue = row.senseVi.slice(0, 155).replace(/'/g, "''");
    const prodSql = row.lastSampleSentenceEn
      ? `'${row.lastSampleSentenceEn.slice(0, 275).replace(/'/g, "''")}'`
      : "NULL";
    const prodStatusSql = row.lastProductionStatus
      ? `'${row.lastProductionStatus}'`
      : "NULL";
    lines.push(
      `INSERT INTO student_lexical_memory (student_id, lemma, cue_vi, first_lesson_id, first_unit_code, last_unit_code, total_clicks, window_clicks, discovery_attempts, discovery_hits, mastery_level, review_streak, teacher_pinned, last_production_en, last_production_status, next_review_at)` +
        ` VALUES ('${row.studentId}', '${escapedLemma}', '${escapedCue}', 'reading-explorer-1', '${row.firstSeenUnit}', '${row.lastSeenUnit}', ${row.totalClicks}, ${row.sessionClicks}, ${row.discoveryAttempts}, ${row.discoveryHits}, ${row.masteryLevel}, ${row.reviewStreak ?? 0}, ${row.teacherPinned ? 1 : 0}, ${prodSql}, ${prodStatusSql}, '${row.nextReviewAt.slice(0, 19).replace("T", " ")}')` +
        ` ON DUPLICATE KEY UPDATE last_unit_code = VALUES(last_unit_code), total_clicks = VALUES(total_clicks), window_clicks = VALUES(window_clicks), discovery_attempts = VALUES(discovery_attempts), discovery_hits = VALUES(discovery_hits), mastery_level = VALUES(mastery_level), review_streak = VALUES(review_streak), last_production_en = VALUES(last_production_en), last_production_status = VALUES(last_production_status), next_review_at = VALUES(next_review_at);`,
    );
  }
  for (const skill of Object.values(snapshot.skillProfile)) {
    if (!skill) continue;
    const trapsJson = JSON.stringify(skill.recentTrapTypes).replace(/'/g, "''");
    lines.push(
      `INSERT INTO student_skill_profile (student_id, skill_type, attempts, correct_first_try, trap_hits, remediation_attempts, remediation_hits, recent_trap_types)` +
        ` VALUES ('${skill.studentId}', '${skill.skillType}', ${skill.attempts}, ${skill.correctFirstTry}, ${skill.trapHits}, ${skill.remediationAttempts ?? 0}, ${skill.remediationHits ?? 0}, '${trapsJson}')` +
        ` ON DUPLICATE KEY UPDATE attempts = VALUES(attempts), correct_first_try = VALUES(correct_first_try), trap_hits = VALUES(trap_hits), remediation_attempts = VALUES(remediation_attempts), remediation_hits = VALUES(remediation_hits), recent_trap_types = VALUES(recent_trap_types);`,
    );
  }
  for (const fa of Object.values(snapshot.questionFirstAttempts ?? {})) {
    lines.push(
      `INSERT IGNORE INTO student_question_first_attempts (document_id, question_id, first_outcome, first_choice, first_trap_type)` +
        ` VALUES ('00000000-0000-4000-8000-000000000901', '${fa.questionId}', '${fa.firstOutcome}', ${fa.firstChoice ? `'${fa.firstChoice}'` : "NULL"}, ${fa.firstTrapType ? `'${fa.firstTrapType}'` : "NULL"});`,
    );
  }
  return lines.join("\n");
}
