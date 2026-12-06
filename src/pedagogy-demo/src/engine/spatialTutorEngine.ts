export interface SpatialRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type TutorToolKind = "word" | "sentence" | "coach" | "hotspot";
export type TutorLensMode = "off" | "word" | "sentence" | "coach";

export type ProtectionZone =
  "PASSAGE" | "QUESTION_STEM" | "CHOICE_OPTION" | "WORD_BANK" | "ILLUSTRATION";

export interface LinkedRegion {
  role:
    | "clue"
    | "antecedent"
    | "footnote"
    | "heading"
    | "chart-slot"
    | "cross-page-evidence"
    | "hotspot-target";
  pageId?: string;
  label?: string;
  regions: SpatialRect[];
}

export interface TutorControl {
  controlId: string;
  kind: TutorToolKind;
  label: string;
  targetRefId?: string;
  regions: SpatialRect[];
  parentSentenceId?: string;
  relatedFieldIds?: string[];
  protectionZone: ProtectionZone;
  isTargetVocab?: boolean;
  isParagraphLead?: boolean;
  tier: "scripted" | "ai1";
  audioClip?: {
    trackId: string;
    startSec: number;
    endSec: number;
  };
  linkedRegions?: LinkedRegion[];
}

export interface TutorSpatialPage {
  schemaVersion: 1;
  lessonId: string;
  version: number;
  pageId: string;
  printedPageNumber: number;
  pagePixelSize?: { width: number; height: number };
  skimRegions?: SpatialRect[];
  controls: TutorControl[];
}

export interface SpatialFieldOption {
  id: string;
  region: SpatialRect;
}

export interface SpatialField {
  id: string;
  questionId: string;
  type: "single-choice" | "text" | "number";
  presentation?: "circle" | "underline";
  label?: string;
  region?: SpatialRect;
  multiline?: boolean;
  maxLength?: number;
  options?: SpatialFieldOption[];
}

export interface SpatialExercise {
  id: string;
  label: string;
  region: SpatialRect;
  fieldIds: string[];
  hasStudyHint?: boolean;
}

export interface SpatialPageFields {
  pageId: string;
  exercises: SpatialExercise[];
  fields: SpatialField[];
}

export interface V2LexicalItem {
  controlId: string;
  lemma: string;
  surfaceForm: string;
  isTargetVocab?: boolean;
  gearTier?: "GEAR_1_INSTANT_FLOW" | "GEAR_2_GUIDED_DISCOVERY";
  publicGuide: {
    discoveryQuestionVi?: string;
    guessOptionLabelsVi?: string[];
    seriousnessFallbackHintVi?: string;
    imageryCueVi: string;
  };
  privateReveal: {
    correctGuessIndex?: number;
    senseVi: string;
    negativeL1ContrastVi?: string;
    simpleEnglish: string;
    wordFamilyNote?: string;
    lockedDerivativeForms?: string[];
    l1InterferenceRules?: {
      pattern: string;
      diagnosticVi: string;
      correctionExampleEn: string;
    }[];
    parallelExampleSeed?: string;
  };
}

export interface V2SentenceBlueprint {
  controlId: string;
  pageId: string;
  paragraphId?: string;
  sentenceEn: string;
  publicGuide: {
    chunksEn: string[];
    coreSvoPromptVi: string;
    coreSvoOptionsVi?: string[];
    pronounAntecedentNoteVi?: string;
    grammarHingeVi: string;
  };
  privateReveal: {
    coreSvoOptionIndex?: number;
    coreSvoAnswerVi: string;
    contextualSynthesisVi: string;
    l1TranslationTrapVi?: string;
  };
}

export interface V2TaskGuide {
  taskId: string;
  pageId: string;
  fieldIds: string[];
  taskArchetype: string;
  sentinelClass:
    | "VISUAL_BINARY_SCAN"
    | "LEXICAL_CLOZE_BANK"
    | "LOCAL_DETAIL_MCQ"
    | "MULTI_CRITERIA_MATCH"
    | "DISCOURSE_GAPPED_TEXT";
  stimulusWordCount?: number;
  publicGuide: {
    promptKeywordsEn?: string[];
    socraticStep1Vi: string;
    step2RescueBridgeVi: string;
    slotDiscriminator?: string;
  };
  privateReveal: {
    skillTag: string;
    acceptedVariants?: string[];
    evidenceQuoteExact?: string;
    paraphrasePair?: { inPrompt: string; inSource: string };
    choiceTraps?: Record<string, { trapType: string; noteVi: string }>;
    explanationAfterCheckVi: string;
    parallelRemediationSeed?: string;
  };
}

export interface UnitV2PedagogyPack {
  schemaVersion: "2.0.0";
  bookFamily: string;
  bookCode: string;
  lessonId: string;
  version: number;
  unitCode: string;
  unitTitle: string;
  audienceProfileBand:
    | "YL_STARTERS_6_8"
    | "YL_MOVERS_8_10"
    | "YL_FLYERS_9_12"
    | "TEEN_KET_RE1"
    | "TEEN_PET_RE2"
    | "ACADEMIC_RE3_4";
  allowedMetalanguageTier: string;
  aiRuntimePolicy: "OFF_STRICT" | "ADULT_CONFIG_GUARDED";
  unitTutorDirectives: {
    bookSkillFocusVi: string;
    aiSystemGuardNote: string;
    deterministicRulesVi: string[];
  };
  lexicalItems: V2LexicalItem[];
  sentenceBlueprints: V2SentenceBlueprint[];
  taskGuides: V2TaskGuide[];
}

export interface SpoilerShieldDecision {
  zone: ProtectionZone;
  isSubmitted: boolean;
  blockedChoiceOrStem: boolean;
  maskWordFamilyDerivatives: boolean;
  gateFullSentenceTranslation: boolean;
  shieldBannerVi: string | null;
}

export function evaluateSpoilerShield(
  control: TutorControl,
  checkedFieldIds: ReadonlySet<string>,
): SpoilerShieldDecision {
  const related = control.relatedFieldIds ?? [];
  const isSubmitted =
    related.length === 0 || related.every((fid) => checkedFieldIds.has(fid));

  if (isSubmitted) {
    return {
      zone: control.protectionZone,
      isSubmitted: true,
      blockedChoiceOrStem: false,
      maskWordFamilyDerivatives: false,
      gateFullSentenceTranslation: false,
      shieldBannerVi: null,
    };
  }

  if (control.protectionZone === "CHOICE_OPTION") {
    return {
      zone: "CHOICE_OPTION",
      isSubmitted: false,
      blockedChoiceOrStem: true,
      maskWordFamilyDerivatives: true,
      gateFullSentenceTranslation: true,
      shieldBannerVi:
        "🛡️ Chưa mở dịch sẵn đáp án (Zone 1): Gia sư giữ quyền tự suy nghĩ cho em! Hãy dùng nút ⊘ bên trái chữ a/b/c để gạch phương án sai, hoặc bấm '🧭 Mở gợi ý câu này' bên dưới.",
    };
  }

  if (control.protectionZone === "WORD_BANK") {
    return {
      zone: "WORD_BANK",
      isSubmitted: false,
      blockedChoiceOrStem: false,
      maskWordFamilyDerivatives: true,
      gateFullSentenceTranslation: false,
      shieldBannerVi:
        "🛡️ Hộp từ gốc Phần C (Zone 2): Gia sư vẫn giải nghĩa gốc nhưng tạm ẩn đuôi danh từ (-ance / -ence) để em tự biến đổi và bấm Kiểm tra trước!",
    };
  }

  if (control.protectionZone === "QUESTION_STEM" && control.kind !== "coach") {
    return {
      zone: "QUESTION_STEM",
      isSubmitted: false,
      blockedChoiceOrStem: true,
      maskWordFamilyDerivatives: true,
      gateFullSentenceTranslation: true,
      shieldBannerVi:
        "🛡️ Từ khóa đề bài (Zone 3): Thay vì dịch hộ cả câu hỏi, Gia sư chỉ làm rõ từ khóa điều kiện quan trọng nhất!",
    };
  }

  if (control.protectionZone === "PASSAGE" && related.length > 0) {
    return {
      zone: "PASSAGE",
      isSubmitted: false,
      blockedChoiceOrStem: false,
      maskWordFamilyDerivatives: true,
      gateFullSentenceTranslation: true,
      shieldBannerVi:
        "🛡️ Dòng chứa đáp án bài tập chưa nộp (Zone 4): Đã tạm ẩn biến thể hậu tố & bản dịch trọn câu để em tự rút ra đáp án!",
    };
  }

  return {
    zone: control.protectionZone,
    isSubmitted: false,
    blockedChoiceOrStem: false,
    maskWordFamilyDerivatives: false,
    gateFullSentenceTranslation: false,
    shieldBannerVi: null,
  };
}

/**
 * Voronoi-clamped hit rect expansion so small 9.5px lines on 1366x768 are easy to click
 * without spilling into adjacent lines or AnswerField regions.
 */
export function computeVoronoiHitRect(
  rect: SpatialRect,
  sameKindNeighbors: readonly SpatialRect[],
  padY = 0.0028,
  padX = 0.002,
): SpatialRect {
  let top = Math.max(0, rect.y - padY);
  let bottom = Math.min(1, rect.y + rect.height + padY);
  const left = Math.max(0, rect.x - padX);
  const right = Math.min(1, rect.x + rect.width + padX);

  for (const other of sameKindNeighbors) {
    if (other === rect) continue;
    const horizOverlap =
      Math.min(right, other.x + other.width) - Math.max(left, other.x);
    if (horizOverlap <= 0) continue;

    const otherBottom = other.y + other.height;
    if (otherBottom <= rect.y + 1e-6) {
      const midY = (otherBottom + rect.y) / 2;
      if (top < midY) top = midY;
    } else if (other.y >= rect.y + rect.height - 1e-6) {
      const midY = (rect.y + rect.height + other.y) / 2;
      if (bottom > midY) bottom = midY;
    }
  }

  return {
    x: left,
    y: top,
    width: Math.max(0.004, right - left),
    height: Math.max(0.004, bottom - top),
  };
}

export interface FieldGradeResult {
  fieldId: string;
  correct: boolean;
  firstTryCorrect: boolean;
  usedHintBeforeCheck: boolean;
  studentValue: string;
  trapType?: string;
  skillTag: string;
  noteVi: string;
}

export type SentinelVerdictKind =
  | "INCOMPLETE_CHECK_INTERCEPT"
  | "CHECK_SPAM_COOLDOWN"
  | "PAPER_FIRST_PRAISE"
  | "EARNEST_STRUGGLE_RESCUE"
  | "STEADY_PROGRESS";

export interface BehavioralSentinelOutcome {
  kind: SentinelVerdictKind;
  blockGrading: boolean;
  cooldownSec: number;
  headlineVi: string;
  detailVi: string;
  missingFieldIds: string[];
  recommendedControlId?: string;
}

const BAND_ALPHA: Record<UnitV2PedagogyPack["audienceProfileBand"], number> = {
  YL_STARTERS_6_8: 1.2,
  YL_MOVERS_8_10: 1.12,
  YL_FLYERS_9_12: 1.05,
  TEEN_KET_RE1: 1.0,
  TEEN_PET_RE2: 0.95,
  ACADEMIC_RE3_4: 0.9,
};

export function computeSentinelMinSec(
  band: UnitV2PedagogyPack["audienceProfileBand"],
  fieldCount: number,
): number {
  const alpha = BAND_ALPHA[band] ?? 1.0;
  return Math.max(4, Math.round(fieldCount * 3.6 * alpha));
}

export function evaluateBehavioralSentinel(params: {
  band: UnitV2PedagogyPack["audienceProfileBand"];
  exerciseFieldIds: readonly string[];
  drafts: Readonly<Record<string, string>>;
  dwellSec: number;
  secSinceLastWrongCheck: number | null;
  tentativeAccuracy: number;
  forceBypassIncomplete?: boolean;
  firstWrongCoachControlId?: string;
}): BehavioralSentinelOutcome {
  const missingFieldIds = params.exerciseFieldIds.filter(
    (fid) => !(params.drafts[fid] ?? "").trim(),
  );

  if (missingFieldIds.length > 0 && !params.forceBypassIncomplete) {
    return {
      kind: "INCOMPLETE_CHECK_INTERCEPT",
      blockGrading: true,
      cooldownSec: 0,
      headlineVi: `Còn ${missingFieldIds.length} ô chưa điền đáp án`,
      detailVi:
        "Em muốn nhảy tới điền nốt trước khi bấm Kiểm tra để giữ trọn thống kê đúng ngay lần đầu không?",
      missingFieldIds,
    };
  }

  if (
    params.secSinceLastWrongCheck !== null &&
    params.secSinceLastWrongCheck < 8 &&
    params.tentativeAccuracy < 1
  ) {
    return {
      kind: "CHECK_SPAM_COOLDOWN",
      blockGrading: true,
      cooldownSec: 7,
      headlineVi: "Khoan bấm Kiểm tra dồn dập (< 8 giây) nhé!",
      detailVi:
        "Đổi đáp án thử vận may sẽ không giúp nhớ bài lâu. Mình mở cửa sổ đối chiếu dòng dẫn chứng trước đã nhé!",
      missingFieldIds: [],
      recommendedControlId: params.firstWrongCoachControlId,
    };
  }

  const minExpectedSec = computeSentinelMinSec(
    params.band,
    params.exerciseFieldIds.length,
  );

  if (params.dwellSec < minExpectedSec && params.tentativeAccuracy < 0.5) {
    return {
      kind: "CHECK_SPAM_COOLDOWN",
      blockGrading: false,
      cooldownSec: 6,
      headlineVi: "Nhịp làm bài hơi vội so với độ dài câu hỏi",
      detailVi: `Em hoàn thành trong ${params.dwellSec}s (ngưỡng đọc tối thiểu ~${minExpectedSec}s) và vướng khá nhiều bẫy. Hãy dùng công cụ 🧭 Dẫn bài soi từ khóa trước khi sửa nhé!`,
      missingFieldIds: [],
      recommendedControlId: params.firstWrongCoachControlId,
    };
  }

  if (params.dwellSec < minExpectedSec && params.tentativeAccuracy >= 0.7) {
    return {
      kind: "PAPER_FIRST_PRAISE",
      blockGrading: false,
      cooldownSec: 0,
      headlineVi: "Làm bài rất chắc tay!",
      detailVi:
        "Em điền nhanh và chính xác ngay lần đầu (phù hợp khi đã đọc kỹ hoặc nháp trước trên sách giấy).",
      missingFieldIds: [],
    };
  }

  const avgSecPerField =
    params.dwellSec / Math.max(1, params.exerciseFieldIds.length);
  if (avgSecPerField >= 6 && params.tentativeAccuracy <= 0.5) {
    return {
      kind: "EARNEST_STRUGGLE_RESCUE",
      blockGrading: false,
      cooldownSec: 0,
      headlineVi: "Em đã suy nghĩ rất nghiêm túc — mình gỡ từng bước nhé!",
      detailVi:
        "Phần này có nhiều từ đồng nghĩa học thuật dễ nhầm. Gia sư đã mở sẵn dẫn chứng câu đầu tiên để em đối chiếu nhẹ nhàng.",
      missingFieldIds: [],
      recommendedControlId: params.firstWrongCoachControlId,
    };
  }

  return {
    kind: "STEADY_PROGRESS",
    blockGrading: false,
    cooldownSec: 0,
    headlineVi: "Đã chấm và cập nhật hồ sơ kỹ năng",
    detailVi:
      "Xem chi tiết từng câu đúng/sai và nút gỡ bẫy ở Bản đồ Lịch sử bên dưới.",
    missingFieldIds: [],
  };
}

export interface HistoryActionCard {
  id: string;
  badgeVi: string;
  titleVi: string;
  pageId: string;
  fieldId?: string;
  controlId?: string;
}

export interface SpatialLearningHistorySummary {
  masteredIndependent: FieldGradeResult[];
  draftedUnchecked: { fieldId: string; pageId: string; exerciseId: string }[];
  trulyBlank: { fieldId: string; pageId: string; exerciseId: string }[];
  trapClusters: {
    clusterKey: string;
    labelVi: string;
    count: number;
    items: FieldGradeResult[];
  }[];
  scaffoldedSuccess: FieldGradeResult[];
  topActions: HistoryActionCard[];
}

const TRAP_LABELS_VI: Record<string, string> = {
  NEGATIVE_STEM_TRUE_DETAIL:
    "Bẫy câu hỏi phủ định 'NOT' (chọn nhầm chi tiết có thật)",
  LEXICAL_TRAP_EXACT_WORDS: "Bẫy trùng chữ bề mặt nhưng sai ý suy luận",
  ANTECEDENT_ROLE_CONFUSION:
    "Bẫy nhầm chủ thể thực hiện hành động trong cùng đoạn",
  OPPOSITE_MEANING: "Bẫy ngược nghĩa từ phủ định hoặc ngược chiều chủ động",
  WRONG_PARAGRAPH_MIX: "Bẫy trộn thông tin giữa hai đoạn văn khác nhau",
  NOT_MENTIONED: "Bẫy suy diễn thông tin ngoài bài đọc",
  VOCAB_SLOT_MISMATCH: "Chưa khớp từ loại hoặc hậu tố danh từ (-ance / -ence)",
};

export function formatSpatialFieldLabelVi(fieldId: string): string {
  const m = /^p0(\d{2})-([abc])-0(\d)$/.exec(fieldId);
  if (!m) return fieldId;
  const pageNum = Number(m[1]);
  const part = m[2].toUpperCase();
  const idx = Number(m[3]);
  if (pageNum === 9) return `Trang 9 · Ô nhãn #${idx}`;
  if (pageNum === 10 && part === "A") return `Trang 10 · Câu ${idx}`;
  if (pageNum === 10 && part === "B") return `Trang 10 · Bảng B Cột ${idx}`;
  return `Trang ${pageNum} · Phần ${part} Ô ${idx}`;
}

export function formatSpatialExerciseLabelVi(exerciseId: string): string {
  const map: Record<string, string> = {
    "p009-a": "Bài A · Nhãn cá heo (Trang 9)",
    "p010-a": "Phần A · Đọc hiểu 1–5 (Trang 10)",
    "p010-b": "Bảng B · Phân loại (Trang 10)",
    "p012-a": "Phần A · Nối nghĩa từ (Trang 12)",
    "p012-b": "Phần B · Điền từ đoạn văn (Trang 12)",
    "p012-c": "Phần C · Đổi đuôi danh từ (Trang 12)",
  };
  return map[exerciseId] ?? exerciseId.toUpperCase();
}

export function buildSpatialLearningHistory(params: {
  pagesFields: Readonly<Record<string, SpatialPageFields>>;
  drafts: Readonly<Record<string, string>>;
  grades: Readonly<Record<string, FieldGradeResult>>;
  fieldToCoachControl: Readonly<
    Record<string, { pageId: string; controlId: string }>
  >;
}): SpatialLearningHistorySummary {
  const masteredIndependent: FieldGradeResult[] = [];
  const scaffoldedSuccess: FieldGradeResult[] = [];
  const draftedUnchecked: {
    fieldId: string;
    pageId: string;
    exerciseId: string;
  }[] = [];
  const trulyBlank: { fieldId: string; pageId: string; exerciseId: string }[] =
    [];
  const wrongByCluster = new Map<string, FieldGradeResult[]>();

  for (const [pageId, pf] of Object.entries(params.pagesFields)) {
    for (const ex of pf.exercises) {
      for (const fid of ex.fieldIds) {
        const grade = params.grades[fid];
        const draftVal = (params.drafts[fid] ?? "").trim();
        if (!grade) {
          if (draftVal.length > 0) {
            draftedUnchecked.push({ fieldId: fid, pageId, exerciseId: ex.id });
          } else {
            trulyBlank.push({ fieldId: fid, pageId, exerciseId: ex.id });
          }
          continue;
        }

        if (grade.correct) {
          if (grade.firstTryCorrect && !grade.usedHintBeforeCheck) {
            masteredIndependent.push(grade);
          } else {
            scaffoldedSuccess.push(grade);
          }
        } else {
          const key = grade.trapType || "VOCAB_SLOT_MISMATCH";
          const arr = wrongByCluster.get(key) ?? [];
          arr.push(grade);
          wrongByCluster.set(key, arr);
        }
      }
    }
  }

  const trapClusters = [...wrongByCluster.entries()]
    .map(([clusterKey, items]) => ({
      clusterKey,
      labelVi: TRAP_LABELS_VI[clusterKey] ?? `Nhóm kỹ năng ${clusterKey}`,
      count: items.length,
      items,
    }))
    .sort((a, b) => b.count - a.count);

  const topActions: HistoryActionCard[] = [];

  for (const cluster of trapClusters) {
    if (topActions.length >= 3) break;
    const firstItem = cluster.items[0];
    const coachRef = params.fieldToCoachControl[firstItem.fieldId];
    topActions.push({
      id: `fix-${firstItem.fieldId}`,
      badgeVi: "🔴 Gỡ bẫy ưu tiên",
      titleVi: `${cluster.labelVi} (${formatSpatialFieldLabelVi(firstItem.fieldId)})`,
      pageId: coachRef?.pageId ?? firstItem.fieldId.slice(0, 4),
      fieldId: firstItem.fieldId,
      controlId: coachRef?.controlId,
    });
  }

  if (topActions.length < 3 && draftedUnchecked.length > 0) {
    const d = draftedUnchecked[0];
    topActions.push({
      id: `check-draft-${d.exerciseId}`,
      badgeVi: "⚪ Đã điền nháp · Quên chấm",
      titleVi: `Bấm Kiểm tra ${formatSpatialExerciseLabelVi(d.exerciseId)}`,
      pageId: d.pageId,
      fieldId: d.fieldId,
    });
  }

  if (topActions.length < 3 && trulyBlank.length > 0) {
    const b = trulyBlank[0];
    topActions.push({
      id: `fill-blank-${b.fieldId}`,
      badgeVi: "⚪ Còn bỏ trống",
      titleVi: `Nhảy tới làm ${formatSpatialFieldLabelVi(b.fieldId)}`,
      pageId: b.pageId,
      fieldId: b.fieldId,
    });
  }

  return {
    masteredIndependent,
    draftedUnchecked,
    trulyBlank,
    trapClusters,
    scaffoldedSuccess,
    topActions,
  };
}
