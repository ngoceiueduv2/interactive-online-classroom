import type {
  ChoiceTrapType,
  GoldenCandidate,
  LexicalBlueprintItem,
  PedagogyPack,
  QuestionDiagnostic,
  TutorDecisionMode,
} from "./contracts.ts";
import {
  deterministicHash,
  detectVietnameseDiacriticsInEnglish,
  isLowEffortResponse,
  matchAuditorL1Interference,
  SERIOUSNESS_REFLEX_FLOOR_MS,
} from "./tutorEngine.ts";

const GEMINI_KEY_STORAGE = "sap.pedagogyDemo.geminiKey";
const AI2_CACHE_PREFIX = "sap.ai2.v1";
const GEMINI_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models";
const CASCADE_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
];

const MAX_STUDENT_INPUT_CHARS = 220;
const MAX_AI_CALLS_PER_HOUR = 12;
const MODEL_COOLDOWN_MS = 60_000;

const modelCooldownUntil = new Map<string, number>();
const liveAiCallTimestamps: number[] = [];
const memoryAi2Cache = new Map<string, ParallelPracticeItemResult>();

const ANSWER_LEAK_RE =
  /\b(?:chọn|khoanh|đáp án(?:\s+đúng)?\s+là|circle|answer\s+is)\s+[abcd]\b/i;
const NEGATION_PREFIX_RE = /\b(?:không|chẳng|chưa|chả|not|never|no)\s+/iu;
const FINITE_VERB_HINT_RE =
  /\b(?:am|is|are|was|were|be|can|could|will|would|should|must|have|has|had|do|does|did|assist|assists|assisted|communicate|communicates|communicated|make|makes|made|use|uses|used|change|changes|changed|survive|survives|survived|search|searches|searched|identify|identifies|identified|contact|contacts|contacted|exist|exists|circle|circles|allow|allows|help|helps|live|lives|play|plays|need|needs|want|wants|see|sees|find|finds|think|thinks|study|studies|learn|learns)\b/i;
const COP_OUT_SENTENCE_RE =
  /\b(?:i\s+don'?t\s+know|what\s+does\s+.*\s+mean|this\s+word\s+is)\b/i;

export interface SemanticGuessResult {
  source: "AUDITOR_RULE" | "GEMINI_LIVE" | "LOCAL_SEMANTIC_FALLBACK";
  decisionMode: TutorDecisionMode;
  latencyMs: number;
  verdict:
    "SERIOUSNESS_NUDGE" | "MATCHED_CORE_SENSE" | "BRIDGE_FROM_MISCONCEPTION";
  feedbackVi: string;
  unlockedMeaning: boolean;
}

export interface TransferEvaluationResult {
  source: "AUDITOR_RULE" | "GEMINI_LIVE" | "LOCAL_SEMANTIC_FALLBACK";
  decisionMode: TutorDecisionMode;
  latencyMs: number;
  accepted: boolean;
  isImeWarning?: boolean;
  matchedL1Rule?: boolean;
  productionStatus?: "verified" | "pending_teacher";
  praiseVi: string;
  polishedSentenceEn: string;
  coachingNoteVi: string;
}

export interface CuriosityReplyResult {
  source: "GEMINI_LIVE" | "LOCAL_SEMANTIC_FALLBACK";
  decisionMode: TutorDecisionMode;
  latencyMs: number;
  replyVi: string;
  anchoredEvidenceVi: string;
}

export interface ParallelPracticeOption {
  key: "A" | "B" | "C";
  label: string;
  isCorrect: boolean;
}

export interface ParallelPracticeItemResult {
  source: "GEMINI_LIVE" | "AUDITOR_SEED_FALLBACK";
  decisionMode: "AI_GENERATE_NOVEL_CONTENT";
  cached: boolean;
  latencyMs: number;
  bridgeVi: string;
  parallelTextEn: string;
  evidenceQuoteEn?: string;
  actionPromptVi: string;
  options: ParallelPracticeOption[];
  takeawayVi: string;
}

export function loadOptionalGeminiKey(): string {
  try {
    return localStorage.getItem(GEMINI_KEY_STORAGE)?.trim() ?? "";
  } catch {
    return "";
  }
}

export function saveOptionalGeminiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
    else localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch {
    // Ignore storage failures
  }
}

function canInvokeLiveAiNow(): boolean {
  const now = Date.now();
  while (
    liveAiCallTimestamps.length > 0 &&
    now - liveAiCallTimestamps[0] > 3_600_000
  ) {
    liveAiCallTimestamps.shift();
  }
  return liveAiCallTimestamps.length < MAX_AI_CALLS_PER_HOUR;
}

async function callGeminiStructured<T>(
  systemInstruction: string,
  userContext: string,
  requiredFields: string[],
  externalSignal?: AbortSignal,
): Promise<T | null> {
  const apiKey = loadOptionalGeminiKey();
  if (!apiKey || !canInvokeLiveAiNow()) return null;

  const now = Date.now();
  for (const model of CASCADE_MODELS) {
    const cooldownUntil = modelCooldownUntil.get(model) ?? 0;
    if (cooldownUntil > now) continue;

    const timeoutSignal = AbortSignal.timeout(9000);
    const combinedSignal = externalSignal
      ? AbortSignal.any([externalSignal, timeoutSignal])
      : timeoutSignal;

    try {
      const response = await fetch(
        `${GEMINI_ENDPOINT}/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: [{ parts: [{ text: userContext }] }],
            generationConfig: {
              responseMimeType: "application/json",
              maxOutputTokens: 480,
              responseSchema: {
                type: "OBJECT",
                properties: Object.fromEntries(
                  requiredFields.map((f) => [f, { type: "STRING" }]),
                ),
                required: requiredFields,
              },
            },
          }),
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: combinedSignal,
        },
      );
      if (
        response.status === 429 ||
        response.status === 503 ||
        response.status === 404
      ) {
        modelCooldownUntil.set(model, Date.now() + MODEL_COOLDOWN_MS);
        continue;
      }
      if (!response.ok) continue;

      const payload = (await response.json()) as {
        candidates?: {
          content?: { parts?: { text?: string; thought?: boolean }[] };
        }[];
      };
      // Filter out Gemini 2.5+ internal thought parts just like TutorProvider.cs
      const nonThoughtPart = payload.candidates?.[0]?.content?.parts?.find(
        (part) => typeof part.text === "string" && part.thought !== true,
      );
      if (!nonThoughtPart?.text) continue;
      liveAiCallTimestamps.push(Date.now());
      return JSON.parse(nonThoughtPart.text) as T;
    } catch {
      if (externalSignal?.aborted) return null;
      continue;
    }
  }
  return null;
}

function normalizeViText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFC")
    .replace(/[.,!?;:"'()[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsWholePhrase(haystack: string, needle: string): boolean {
  if (!needle) return false;
  const rx = new RegExp(
    `(?<![\\p{L}\\p{N}])${escapeRegExp(needle)}(?![\\p{L}\\p{N}])`,
    "iu",
  );
  return rx.test(haystack);
}

function sharesFiveGram(candidateEn: string, lockedSourceEn: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
  const srcTokens = norm(lockedSourceEn);
  const candTokens = norm(candidateEn);
  if (srcTokens.length < 5 || candTokens.length < 5) return false;
  const srcGrams = new Set<string>();
  for (let i = 0; i <= srcTokens.length - 5; i++) {
    srcGrams.add(srcTokens.slice(i, i + 5).join(" "));
  }
  for (let i = 0; i <= candTokens.length - 5; i++) {
    if (srcGrams.has(candTokens.slice(i, i + 5).join(" "))) {
      return true;
    }
  }
  return false;
}

export async function evaluateFreeTextWordGuess(
  item: LexicalBlueprintItem,
  freeGuess: string,
  dwellMs: number,
  fallbackAlreadyUsed: boolean,
  unitGuardNote?: string,
  signal?: AbortSignal,
): Promise<SemanticGuessResult> {
  const started = performance.now();
  const boundedGuess = freeGuess.trim().slice(0, 80);

  // Step 1 (Deterministic): Form & Seriousness Floor
  if (
    isLowEffortResponse(boundedGuess) ||
    (!fallbackAlreadyUsed && dwellMs < SERIOUSNESS_REFLEX_FLOOR_MS)
  ) {
    return {
      source: "AUDITOR_RULE",
      decisionMode: "SCRIPT_DETERMINISTIC",
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
      verdict: "SERIOUSNESS_NUDGE",
      feedbackVi:
        item.seriousnessFallbackHintVi ??
        "Khoan đoán vội nè! Em thử gõ 2–3 từ diễn tả ý chính của cụm màu vàng nhé.",
      unlockedMeaning: false,
    };
  }

  const normalizedGuess = normalizeViText(boundedGuess);
  const correctOptLabel =
    item.quickGuessOptions?.find((o) => o.isCorrect)?.label ?? "";
  const positiveKeywords = [
    ...(item.acceptedFreeGuessKeywords ?? []),
    ...item.senseVi.split(/[,;/()]/),
    correctOptLabel,
  ]
    .map(normalizeViText)
    .filter((token) => token.length >= 2);

  // Step 2 (Deterministic Negative): Negation reversal guard ("không thông minh", "not help")
  if (NEGATION_PREFIX_RE.test(normalizedGuess)) {
    const strippedNeg = normalizedGuess.replace(NEGATION_PREFIX_RE, "").trim();
    if (positiveKeywords.some((kw) => containsWholePhrase(strippedNeg, kw))) {
      return {
        source: "AUDITOR_RULE",
        decisionMode: "SCRIPT_DETERMINISTIC",
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        verdict: "BRIDGE_FROM_MISCONCEPTION",
        feedbackVi: `Em đã chạm đúng nét nghĩa rồi nhưng đang gắn chữ phủ định ngược chiều! Bỏ từ phủ định đi là khớp chuẩn: "${item.surfaceForm}" nghĩa là ${item.senseVi}.`,
        unlockedMeaning: true,
      };
    }
  }

  // Step 3 (Deterministic Positive): Whole-phrase match against Auditor's accepted keywords
  const matchedPositive = positiveKeywords.some((kw) =>
    containsWholePhrase(normalizedGuess, kw),
  );
  if (matchedPositive) {
    return {
      source: "AUDITOR_RULE",
      decisionMode: "SCRIPT_DETERMINISTIC",
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
      verdict: "MATCHED_CORE_SENSE",
      feedbackVi: `Tuyệt vời! Cách hiểu "${boundedGuess}" của em nắm trúng ý cốt lõi. Trong câu này, "${item.surfaceForm}" nghĩa là ${item.senseVi}.`,
      unlockedMeaning: true,
    };
  }

  // Step 4 (Deterministic Misconception Bridge): Match Auditor's known misconceptions
  for (const mc of item.tutorNotes?.knownMisconceptions ?? []) {
    if (
      containsWholePhrase(normalizedGuess, normalizeViText(mc.triggerKeyword))
    ) {
      return {
        source: "AUDITOR_RULE",
        decisionMode: "SCRIPT_DETERMINISTIC",
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        verdict: "BRIDGE_FROM_MISCONCEPTION",
        feedbackVi: `${mc.bridgeVi} Chốt gọn trong bài: "${item.surfaceForm}" nghĩa là ${item.senseVi}.`,
        unlockedMeaning: true,
      };
    }
  }

  // Step 5 (AI-1 — Novel Student Expression): Invoke AI guided by Auditor's notes
  const aiResult = await callGeminiStructured<{
    matched: string;
    feedbackVi: string;
  }>(
    `Bạn là Gia sư Đọc hiểu đồng hành theo phương pháp National Geographic Reading Explorer 1. Đánh giá câu đoán nghĩa tự do mới của học sinh dựa trên Ghi chú của Auditor. Trả về matched='yes' nếu trúng ý cốt lõi, 'no' nếu lệch ý (chú ý phát hiện từ phủ định làm ngược nghĩa). feedbackVi tối đa 2 câu ấm áp (<= 220 ký tự), không lộ đáp án A/B/C. ${unitGuardNote ?? ""}`,
    JSON.stringify({
      word: item.surfaceForm,
      clue: item.clueQuoteExact,
      targetSenseVi: item.senseVi,
      simpleEnglish: item.simpleEnglish,
      auditorNote: item.tutorNotes?.pedagogyNoteVi ?? "",
      studentGuess: boundedGuess,
    }),
    ["matched", "feedbackVi"],
    signal,
  );

  if (
    aiResult &&
    aiResult.feedbackVi &&
    aiResult.feedbackVi.length <= 280 &&
    !ANSWER_LEAK_RE.test(aiResult.feedbackVi)
  ) {
    const matched = aiResult.matched.toLowerCase().startsWith("y");
    return {
      source: "GEMINI_LIVE",
      decisionMode: "AI_COMPREHEND_NOVEL_INPUT",
      latencyMs: Math.max(12, Math.round(performance.now() - started)),
      verdict: matched ? "MATCHED_CORE_SENSE" : "BRIDGE_FROM_MISCONCEPTION",
      feedbackVi: aiResult.feedbackVi,
      unlockedMeaning: true,
    };
  }

  return {
    source: "LOCAL_SEMANTIC_FALLBACK",
    decisionMode: "AI_COMPREHEND_NOVEL_INPUT",
    latencyMs: Math.max(4, Math.round(performance.now() - started)),
    verdict: "BRIDGE_FROM_MISCONCEPTION",
    feedbackVi: `Cách diễn đạt "${boundedGuess}" rất đáng khích lệ! Đối chiếu sát cụm "${item.clueQuoteExact ?? item.surfaceForm}", mạch văn chốt nghĩa là: ${item.senseVi}.`,
    unlockedMeaning: true,
  };
}

export async function evaluateTransferSentence(
  targetWordOrSkill: string,
  promptVi: string,
  studentSentenceEn: string,
  options: {
    sampleModelEn?: string;
    lexicalItem?: LexicalBlueprintItem;
    goldenCandidate?: GoldenCandidate;
    unitGuardNote?: string;
    signal?: AbortSignal;
  } = {},
): Promise<TransferEvaluationResult> {
  const started = performance.now();
  const trimmed = studentSentenceEn.trim().slice(0, MAX_STUDENT_INPUT_CHARS);
  const sampleModelEn =
    options.sampleModelEn ?? options.goldenCandidate?.sampleModelAnswerEn ?? "";

  // Step 1 (Deterministic IME Guard): Detect accidental Vietnamese Telex/VNI diacritics in English input
  if (detectVietnameseDiacriticsInEnglish(trimmed)) {
    return {
      source: "AUDITOR_RULE",
      decisionMode: "SCRIPT_DETERMINISTIC",
      latencyMs: 1,
      accepted: false,
      isImeWarning: true,
      praiseVi:
        "Hình như bộ gõ tiếng Việt (Telex/VNI) đang bật nên câu bị dính dấu!",
      polishedSentenceEn: "",
      coachingNoteVi:
        "Em chuyển bộ gõ sang tiếng Anh (EN) để sửa lại chữ bị dính dấu rồi bấm gửi lại nhé — lượt này hoàn toàn không tính lỗi!",
    };
  }

  const words = trimmed.split(/\s+/).filter(Boolean);
  const uniqueWords = new Set(words.map((w) => w.toLowerCase()));

  // Step 2 (Deterministic Negative-Before-Length & Negative-Before-Positive Law):
  // Scan Auditor's l1InterferenceRules FIRST whenever >= 2 words are present so short L1 calques
  // (e.g., 3-word "*Dolphins very intelligent" or "*I contact with...") get exact veteran-teacher coaching
  // instead of a generic 4-word length prompt!
  if (words.length >= 2 && uniqueWords.size >= 2) {
    const matchedL1 = matchAuditorL1Interference(
      trimmed,
      options.lexicalItem?.tutorNotes?.l1InterferenceRules,
    );
    if (matchedL1) {
      return {
        source: "AUDITOR_RULE",
        decisionMode: "SCRIPT_DETERMINISTIC",
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        accepted: false,
        matchedL1Rule: true,
        praiseVi: "Ý tưởng đặt câu của em rất sát thực tế!",
        polishedSentenceEn: matchedL1.correctionExampleEn,
        coachingNoteVi: matchedL1.diagnosticVi,
      };
    }
  }

  // Step 3 (Deterministic Form & Anti-Spam Guard)
  if (
    words.length < 4 ||
    uniqueWords.size < 3 ||
    COP_OUT_SENTENCE_RE.test(trimmed)
  ) {
    return {
      source: "AUDITOR_RULE",
      decisionMode: "SCRIPT_DETERMINISTIC",
      latencyMs: 1,
      accepted: false,
      praiseVi: "Câu còn hơi ngắn hoặc chưa thành ý trọn vẹn nè!",
      polishedSentenceEn: sampleModelEn,
      coachingNoteVi: `Em thử viết 1 câu hoàn chỉnh (có chủ ngữ + động từ rõ nghĩa, từ 4 chữ trở lên) gắn với "${targetWordOrSkill}" nhé!`,
    };
  }

  // Step 4 (Deterministic Target Word Presence): Whole-word inflection check
  const allowedForms = options.goldenCandidate?.acceptedWordForms ??
    options.lexicalItem?.inflections ?? [targetWordOrSkill];
  const hasTargetForm = allowedForms.some((form) =>
    new RegExp(`\\b${escapeRegExp(form)}\\b`, "i").test(trimmed),
  );

  if (!hasTargetForm) {
    return {
      source: "AUDITOR_RULE",
      decisionMode: "SCRIPT_DETERMINISTIC",
      latencyMs: 2,
      accepted: false,
      praiseVi:
        "Câu tiếng Anh có ý hay lắm, nhưng chưa thấy từ mục tiêu xuất hiện!",
      polishedSentenceEn: sampleModelEn,
      coachingNoteVi: `Em nhớ đưa từ "${targetWordOrSkill}" vào trong câu của mình rồi bấm gửi lại nhé!`,
    };
  }

  // Step 5 (Deterministic Positive Collocation Match): Zero AI tokens when matching Auditor's vetted collocations + finite verb
  const positivePatterns =
    options.goldenCandidate?.acceptedCollocationPatterns ?? [];
  const matchesCollocation = positivePatterns.some((pat) => {
    try {
      return new RegExp(pat, "i").test(trimmed);
    } catch {
      return false;
    }
  });

  const capitalized =
    trimmed[0].toUpperCase() +
    trimmed.slice(1) +
    (/[.!?]$/.test(trimmed) ? "" : ".");

  if (matchesCollocation && FINITE_VERB_HINT_RE.test(trimmed)) {
    return {
      source: "AUDITOR_RULE",
      decisionMode: "SCRIPT_DETERMINISTIC",
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
      accepted: true,
      productionStatus: "verified",
      praiseVi: `Tuyệt vời! Em đã vận dụng chuẩn cấu trúc của từ "${targetWordOrSkill}" vào câu riêng của mình.`,
      polishedSentenceEn: capitalized,
      coachingNoteVi:
        capitalized !== trimmed
          ? "Gia sư chỉ chỉnh nhẹ chữ hoa đầu câu và dấu chấm kết câu cho thật chỉn chu nhé!"
          : "Cấu trúc tự nhiên, chuẩn xác — từ này chính thức thăng lên Mức thông thạo 3!",
    };
  }

  // Step 6 (AI-1 — Comprehend Creative Novel Sentence outside Auditor's templates)
  const aiResult = await callGeminiStructured<{
    accepted: string;
    praiseVi: string;
    polishedSentenceEn: string;
    coachingNoteVi: string;
  }>(
    `Bạn là Gia sư tiếng Anh 1-1 chấm câu tự viết của học sinh (trình độ A2+-B1). Bám sát nghĩa mục tiêu và Ghi chú của Auditor. Khen ý tưởng cá nhân của học sinh trước, sau đó nếu có lỗi ngữ pháp/dùng từ thì sửa nhẹ trong polishedSentenceEn và giải thích ngắn gọn ấm áp trong coachingNoteVi (<= 220 ký tự). ${options.unitGuardNote ?? ""}`,
    JSON.stringify({
      targetWord: targetWordOrSkill,
      targetSenseVi: options.lexicalItem?.senseVi ?? "",
      auditorNote: options.lexicalItem?.tutorNotes?.pedagogyNoteVi ?? "",
      promptVi,
      studentSentenceEn: trimmed,
    }),
    ["accepted", "praiseVi", "polishedSentenceEn", "coachingNoteVi"],
    options.signal,
  );

  if (
    aiResult &&
    aiResult.praiseVi &&
    !ANSWER_LEAK_RE.test(aiResult.coachingNoteVi)
  ) {
    const accepted = aiResult.accepted.toLowerCase().startsWith("y");
    return {
      source: "GEMINI_LIVE",
      decisionMode: "AI_COMPREHEND_NOVEL_INPUT",
      latencyMs: Math.max(15, Math.round(performance.now() - started)),
      accepted,
      productionStatus: accepted ? "verified" : undefined,
      praiseVi: aiResult.praiseVi,
      polishedSentenceEn: aiResult.polishedSentenceEn,
      coachingNoteVi: aiResult.coachingNoteVi,
    };
  }

  // Graceful offline handoff to Teacher 1-1 Triage (never falsely claim grammar perfection without AI on novel structure!)
  return {
    source: "LOCAL_SEMANTIC_FALLBACK",
    decisionMode: "AI_COMPREHEND_NOVEL_INPUT",
    latencyMs: Math.max(4, Math.round(performance.now() - started)),
    accepted: true,
    productionStatus: "pending_teacher",
    praiseVi: `Rất khen tinh thần tự sáng tạo câu riêng với từ "${targetWordOrSkill}"!`,
    polishedSentenceEn: capitalized,
    coachingNoteVi:
      "📌 Đã ghim câu sáng tạo của em vào Phiếu đầu giờ để thầy/cô cùng xem và góp ý thêm trong buổi học 1–1 tới!",
  };
}

function shuffleParallelOptions(
  rawOptions: ParallelPracticeOption[],
  seedKey: string,
): ParallelPracticeOption[] {
  const labels: ("A" | "B" | "C")[] = ["A", "B", "C"];
  const copy = [...rawOptions];
  let seed = deterministicHash(seedKey);
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy.map((opt, idx) => ({
    key: labels[idx],
    label: opt.label,
    isCorrect: opt.isCorrect,
  }));
}

function buildSeededOfflineParallelItem(
  pack: PedagogyPack,
  mode: "LEXICAL_PARALLEL" | "RC_PARALLEL",
  targetId: string,
  question?: QuestionDiagnostic,
  lexicalItem?: LexicalBlueprintItem,
): Omit<ParallelPracticeItemResult, "latencyMs" | "cached"> {
  if (mode === "LEXICAL_PARALLEL" && lexicalItem) {
    const seedNote =
      lexicalItem.tutorNotes?.parallelExampleSeed ?? lexicalItem.simpleEnglish;
    const correctSentence =
      lexicalItem.tutorNotes?.l1InterferenceRules?.[0]?.correctionExampleEn ??
      `Scientists study how ${lexicalItem.surfaceForm} works in nature.`;
    const options = shuffleParallelOptions(
      [
        {
          key: "A",
          label: lexicalItem.senseVi.split(",")[0].trim(),
          isCorrect: true,
        },
        {
          key: "B",
          label: "Ngược hẳn với manh mối trong câu",
          isCorrect: false,
        },
      ],
      `${pack.unitCode}:${targetId}`,
    );
    return {
      source: "AUDITOR_SEED_FALLBACK",
      decisionMode: "AI_GENERATE_NOVEL_CONTENT",
      bridgeVi: `Đổi sang một ví dụ gần gũi ngoài bài đọc để em nhìn rõ từ "${lexicalItem.lemma}" hơn nhé:`,
      parallelTextEn: correctSentence,
      actionPromptVi: `Gợi mở tình huống (${seedNote}) — trong câu mới này, "${lexicalItem.lemma}" mang nét nghĩa nào?`,
      options,
      takeawayVi: `Ghim gọn: "${lexicalItem.lemma}" = ${lexicalItem.senseVi}. Giờ em tự tin đọc tiếp đoạn [${lexicalItem.paragraph}] nhé!`,
    };
  }

  const trapType: ChoiceTrapType =
    question?.tutorNotes?.aiRemediationSpec.targetTrapType ??
    "WRONG_PARAGRAPH_MIX";

  if (trapType === "NEGATIVE_STEM_TRUE_DETAIL") {
    const opts = shuffleParallelOptions(
      [
        { key: "A", label: "how fast elephants can run", isCorrect: true },
        {
          key: "B",
          label: "how elephants talk using low sounds",
          isCorrect: false,
        },
        {
          key: "C",
          label: "how elephants live in family groups",
          isCorrect: false,
        },
      ],
      `${pack.unitCode}:${targetId}`,
    );
    return {
      source: "AUDITOR_SEED_FALLBACK",
      decisionMode: "AI_GENERATE_NOVEL_CONTENT",
      bridgeVi:
        "Cùng thử 1 câu ngắn cùng dạng câu hỏi có chữ NOT để quen mắt loại trừ nhé:",
      parallelTextEn:
        "Elephants live in close family groups. They use very low sounds to talk to each other across long distances.",
      evidenceQuoteEn: "live in close family groups",
      actionPromptVi: "What does this short text NOT mention?",
      options: opts,
      takeawayVi:
        "Bí quyết câu có chữ NOT: gạch 2 ý CÓ THẬT trong đoạn trước, phương án vắng mặt còn lại chính là đáp án — giờ em áp lại vào câu trên nhé!",
    };
  }

  if (trapType === "ANTECEDENT_ROLE_CONFUSION") {
    const opts = shuffleParallelOptions(
      [
        { key: "A", label: "hawks", isCorrect: true },
        { key: "B", label: "rabbits", isCorrect: false },
        { key: "C", label: "open fields", isCorrect: false },
      ],
      `${pack.unitCode}:${targetId}`,
    );
    return {
      source: "AUDITOR_SEED_FALLBACK",
      decisionMode: "AI_GENERATE_NOVEL_CONTENT",
      bridgeVi:
        "Thử tách vai Chủ ngữ – Tân ngữ trên một câu tương tự cực ngắn nhé:",
      parallelTextEn:
        "Hawks chase rabbits across open fields, and they can spot them from high in the sky.",
      evidenceQuoteEn: "Hawks chase rabbits",
      actionPromptVi:
        "Trong vế sau, chữ 'they' (nhìn thấy con mồi từ trên trời cao) chỉ ai?",
      options: opts,
      takeawayVi:
        "Chuẩn quy tắc: Kẻ đi săn đứng làm chủ ngữ ('they'), con mồi bị nhìn thấy đứng làm tân ngữ ('them') — quay lại câu gốc kiểm tra y hệt nhé!",
    };
  }

  if (trapType === "OPPOSITE_MEANING") {
    const opts = shuffleParallelOptions(
      [
        {
          key: "A",
          label: "Whale songs are hard for people to understand.",
          isCorrect: true,
        },
        {
          key: "B",
          label: "Humans can easily understand every whale song.",
          isCorrect: false,
        },
        {
          key: "C",
          label: "Whales never send messages under water.",
          isCorrect: false,
        },
      ],
      `${pack.unitCode}:${targetId}`,
    );
    return {
      source: "AUDITOR_SEED_FALLBACK",
      decisionMode: "AI_GENERATE_NOVEL_CONTENT",
      bridgeVi:
        "Soi nhanh một câu mini để luyện mắt bắt từ phủ định 'not' và chiều hành động nhé:",
      parallelTextEn:
        "Whales share many messages under the sea, but understanding their songs is not easy for people.",
      evidenceQuoteEn: "understanding their songs is not easy for people",
      actionPromptVi: "Câu nào dưới đây khớp đúng sự thật của đoạn ngắn trên?",
      options: opts,
      takeawayVi:
        "Nhớ khoanh tròn chữ 'not' hoặc chiều 'ai giúp ai / ai nhận tin của ai' trước khi chốt đáp án ở câu trong sách nhé!",
    };
  }

  const opts = shuffleParallelOptions(
    [
      {
        key: "A",
        label: "Camera lights were not bright enough.",
        isCorrect: true,
      },
      {
        key: "B",
        label: "Water pressure was too strong for divers.",
        isCorrect: false,
      },
      {
        key: "C",
        label: "There were no fish in the deep sea.",
        isCorrect: false,
      },
    ],
    `${pack.unitCode}:${targetId}`,
  );
  return {
    source: "AUDITOR_SEED_FALLBACK",
    decisionMode: "AI_GENERATE_NOVEL_CONTENT",
    bridgeVi:
      "Thử tách 2 ý ở 2 câu liền nhau để không bị trộn râu ông nọ cắm cằm bà kia nhé:",
    parallelTextEn:
      "[1] In the past, it was hard to film the deep sea. Today, bright camera lights help scientists see small sea animals. [2] Divers still cannot swim there because water pressure is too strong.",
    evidenceQuoteEn: "Today, bright camera lights help scientists",
    actionPromptVi: "Theo ý [1], vì sao trước kia khó quay phim dưới biển sâu?",
    options: opts,
    takeawayVi:
      "Đúng rồi! Hỏi chuyện ở đoạn nào thì khóa chặt bằng chứng ở đúng đoạn đó, đừng lấy lý do đúng của đoạn sau lắp sang!",
  };
}

export async function generateParallelPracticeItem(
  pack: PedagogyPack,
  params: {
    mode: "LEXICAL_PARALLEL" | "RC_PARALLEL";
    targetId: string;
    trapOrSenseKey: string;
    question?: QuestionDiagnostic;
    lexicalItem?: LexicalBlueprintItem;
    signal?: AbortSignal;
  },
): Promise<ParallelPracticeItemResult> {
  const started = performance.now();
  const cacheKey = `${AI2_CACHE_PREFIX}:${pack.bookId}:${pack.schemaVersion}:${pack.unitCode}:${params.targetId}:${params.trapOrSenseKey}`;

  const memHit = memoryAi2Cache.get(cacheKey);
  if (memHit) {
    return { ...memHit, cached: true, latencyMs: 1 };
  }
  try {
    const rawCached = sessionStorage.getItem(cacheKey);
    if (rawCached) {
      const parsed = JSON.parse(rawCached) as ParallelPracticeItemResult;
      memoryAi2Cache.set(cacheKey, parsed);
      return { ...parsed, cached: true, latencyMs: 1 };
    }
  } catch {
    // Ignore sessionStorage restrictions
  }

  const spec = params.question?.tutorNotes?.aiRemediationSpec;
  const expectedOptionCount: 2 | 3 =
    params.mode === "RC_PARALLEL" ? (spec?.optionCount ?? 3) : 2;
  const lockedSourceText = params.question
    ? `${params.question.promptEn} ${params.question.evidenceQuoteExact}`
    : (params.lexicalItem?.clueQuoteExact ?? "");

  const aiRaw = await callGeminiStructured<{
    bridgeVi: string;
    parallelTextEn: string;
    evidenceQuoteEn: string;
    actionPromptVi: string;
    optionA: string;
    optionB: string;
    optionC: string;
    correctKey: string;
    takeawayVi: string;
  }>(
    `Bạn là Gia sư Sư phạm sinh bài tập vi mô song song (AI-2 GenerateParallelContent) theo chỉ dẫn của Auditor cho sách Reading Explorer 1.
Yêu cầu bắt buộc:
- Giữ trần từ vựng tiếng Anh mức ${spec?.lexicalCeiling ?? "A2"}, parallelTextEn <= 220 ký tự, hoàn toàn KHÁC ngữ liệu câu gốc đang chấm và KHÔNG chứa các từ cấm.
- evidenceQuoteEn <= 90 ký tự, phải là chuỗi con nguyên văn nằm trong parallelTextEn.
- Nếu optionCount=${expectedOptionCount}: khi bằng 2 thì optionC="" và correctKey thuộc {"A","B"}; khi bằng 3 thì optionC khác rỗng và 3 lựa chọn A, B, C đôi một khác nhau.
- Tuyệt đối không tiết lộ đáp án câu gốc trong sách. ${pack.unitTutorDirectives?.aiSystemGuardNote ?? ""}`,
    JSON.stringify({
      mode: params.mode,
      optionCount: expectedOptionCount,
      seedTopic:
        spec?.parallelTopicSeed ??
        params.lexicalItem?.tutorNotes?.parallelExampleSeed ??
        "",
      targetTrapOrSense: params.trapOrSenseKey,
      forbiddenSourceTokens: spec?.forbiddenSourceTokens ?? [],
    }),
    [
      "bridgeVi",
      "parallelTextEn",
      "evidenceQuoteEn",
      "actionPromptVi",
      "optionA",
      "optionB",
      "optionC",
      "correctKey",
      "takeawayVi",
    ],
    params.signal,
  );

  if (aiRaw) {
    const a = aiRaw.optionA.trim();
    const b = aiRaw.optionB.trim();
    const c = aiRaw.optionC.trim();
    const keyUpper = aiRaw.correctKey.trim().toUpperCase();
    const countValid =
      expectedOptionCount === 2
        ? c === "" && (keyUpper === "A" || keyUpper === "B") && a !== b
        : c !== "" &&
          (keyUpper === "A" || keyUpper === "B" || keyUpper === "C") &&
          a !== b &&
          b !== c &&
          a !== c;
    const forbiddenHit = (spec?.forbiddenSourceTokens ?? []).some((tok) =>
      new RegExp(`\\b${escapeRegExp(tok)}\\b`, "i").test(aiRaw.parallelTextEn),
    );
    const quoteValid =
      !spec?.requireEvidenceQuote ||
      (aiRaw.evidenceQuoteEn.trim().length > 0 &&
        aiRaw.parallelTextEn
          .toLowerCase()
          .includes(aiRaw.evidenceQuoteEn.trim().toLowerCase()));
    const leakDetected =
      ANSWER_LEAK_RE.test(aiRaw.bridgeVi) ||
      ANSWER_LEAK_RE.test(aiRaw.takeawayVi) ||
      sharesFiveGram(aiRaw.parallelTextEn, lockedSourceText);

    if (
      countValid &&
      !forbiddenHit &&
      quoteValid &&
      !leakDetected &&
      aiRaw.parallelTextEn.length <= 240
    ) {
      const rawOptions: ParallelPracticeOption[] =
        expectedOptionCount === 2
          ? [
              { key: "A", label: a, isCorrect: keyUpper === "A" },
              { key: "B", label: b, isCorrect: keyUpper === "B" },
            ]
          : [
              { key: "A", label: a, isCorrect: keyUpper === "A" },
              { key: "B", label: b, isCorrect: keyUpper === "B" },
              { key: "C", label: c, isCorrect: keyUpper === "C" },
            ];
      const verified: ParallelPracticeItemResult = {
        source: "GEMINI_LIVE",
        decisionMode: "AI_GENERATE_NOVEL_CONTENT",
        cached: false,
        latencyMs: Math.max(18, Math.round(performance.now() - started)),
        bridgeVi: aiRaw.bridgeVi.trim(),
        parallelTextEn: aiRaw.parallelTextEn.trim(),
        evidenceQuoteEn: aiRaw.evidenceQuoteEn.trim(),
        actionPromptVi: aiRaw.actionPromptVi.trim(),
        options: shuffleParallelOptions(rawOptions, cacheKey),
        takeawayVi: aiRaw.takeawayVi.trim(),
      };
      memoryAi2Cache.set(cacheKey, verified);
      try {
        sessionStorage.setItem(cacheKey, JSON.stringify(verified));
      } catch {
        // Ignore storage quota
      }
      return verified;
    }
  }

  const fallback = buildSeededOfflineParallelItem(
    pack,
    params.mode,
    params.targetId,
    params.question,
    params.lexicalItem,
  );
  const result: ParallelPracticeItemResult = {
    ...fallback,
    cached: false,
    latencyMs: Math.max(4, Math.round(performance.now() - started)),
  };
  memoryAi2Cache.set(cacheKey, result);
  return result;
}

export async function answerCuriosityQuestion(
  pack: PedagogyPack,
  studentQuestion: string,
  signal?: AbortSignal,
): Promise<CuriosityReplyResult> {
  const started = performance.now();
  const q = studentQuestion.trim().slice(0, MAX_STUDENT_INPUT_CHARS);

  const aiResult = await callGeminiStructured<{
    replyVi: string;
    anchoredEvidenceVi: string;
  }>(
    `Bạn là Gia sư Đọc hiểu trả lời câu hỏi tò mò mở (AI-1) khi học sinh đọc sách National Geographic Reading Explorer 1. Trả lời ngắn gọn (2-3 câu tiếng Việt, <= 280 ký tự), khơi gợi tư duy khoa học, neo chặt vào bài đọc hiện tại và TUYỆT ĐỐI KHÔNG làm lộ đáp án trắc nghiệm. ${pack.unitTutorDirectives?.aiSystemGuardNote ?? ""}`,
    JSON.stringify({
      unitTitle: pack.unitTitle,
      auditorStructureNote:
        pack.unitTutorDirectives?.passageStructureNote ?? "",
      paragraphs: pack.passage.paragraphs,
      studentQuestion: q,
    }),
    ["replyVi", "anchoredEvidenceVi"],
    signal,
  );

  if (aiResult && aiResult.replyVi && !ANSWER_LEAK_RE.test(aiResult.replyVi)) {
    return {
      source: "GEMINI_LIVE",
      decisionMode: "AI_COMPREHEND_NOVEL_INPUT",
      latencyMs: Math.max(15, Math.round(performance.now() - started)),
      replyVi: aiResult.replyVi,
      anchoredEvidenceVi: aiResult.anchoredEvidenceVi,
    };
  }

  const lower = q.toLowerCase();
  const firstPara = pack.passage.paragraphs[0];
  if (
    lower.includes("laguna") ||
    lower.includes("brazil") ||
    lower.includes("lưới") ||
    lower.includes("cá heo")
  ) {
    return {
      source: "LOCAL_SEMANTIC_FALLBACK",
      decisionMode: "AI_COMPREHEND_NOVEL_INPUT",
      latencyMs: 6,
      replyVi:
        "Ở vùng biển phía nam Brazil (như Laguna), đàn cá heo hoang dã thật sự hợp tác tự nguyện với ngư dân qua nhiều thế hệ chứ không hề bị nuôi nhốt! Cả hai bên đều có lợi: người bắt được nhiều cá trong lưới, còn cá heo đớp gọn những con cá hoảng loạn bung ra ngoài.",
      anchoredEvidenceVi:
        "Neo vào Đoạn [D] — Teamwork: sự hợp tác đôi bên cùng có lợi (mutual advantage).",
    };
  }
  if (
    lower.includes("bạch tuộc") ||
    lower.includes("octopus") ||
    lower.includes("tim") ||
    lower.includes("heart") ||
    lower.includes("máu")
  ) {
    return {
      source: "LOCAL_SEMANTIC_FALLBACK",
      decisionMode: "AI_COMPREHEND_NOVEL_INPUT",
      latencyMs: 6,
      replyVi:
        "Câu hỏi cực kỳ tinh mắt! Sơ đồ trang 15 cho thấy bạch tuộc có tới 3 quả tim và 2/3 số tế bào thần kinh (neurons) nằm ngay trong 8 chiếc xúc tu — nhờ vậy mỗi cánh tay có thể phản xạ đổi màu và uốn hình cực nhanh!",
      anchoredEvidenceVi:
        "Neo vào Sơ đồ trang 15 (All Muscle, No Bones) & Đoạn [B]–[C].",
    };
  }
  if (
    lower.includes("ngoài hành tinh") ||
    lower.includes("alien") ||
    lower.includes("vũ trụ") ||
    lower.includes("kepler") ||
    lower.includes("sao")
  ) {
    return {
      source: "LOCAL_SEMANTIC_FALLBACK",
      decisionMode: "AI_COMPREHEND_NOVEL_INPUT",
      latencyMs: 6,
      replyVi:
        "Theo hai nhà thiên văn Shostak và Barnett, vũ trụ có ít nhất 100 tỷ thiên hà nên xác suất có hành tinh giống Trái Đất là rất lớn. Tuy khoảng cách quá xa để tàu vũ trụ ghé thăm, sóng vô tuyến (radio signals) đi với tốc độ ánh sáng hoàn toàn có thể mang tín hiệu tới chúng ta!",
      anchoredEvidenceVi:
        "Neo vào Đoạn [B] (quy mô vũ trụ) & Đoạn [D] (liên lạc bằng sóng vô tuyến / chớp sáng).",
    };
  }

  return {
    source: "LOCAL_SEMANTIC_FALLBACK",
    decisionMode: "AI_COMPREHEND_NOVEL_INPUT",
    latencyMs: 5,
    replyVi: `Một câu hỏi tò mò rất hay xoay quanh chủ đề "${pack.unitTitle}"! Trong bài đọc này, tác giả gợi mở góc nhìn cốt lõi ngay từ đoạn [${firstPara.id}] để em đối chiếu giả thuyết của mình với bằng chứng khoa học của National Geographic.`,
    anchoredEvidenceVi: `Neo vào mạch bài ${pack.unitCode} (${pack.passage.title}).`,
  };
}
