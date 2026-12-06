import type { PedagogyPack } from "./contracts.ts";

export interface CriticIssue {
  rule:
    | "SUBSTRING_EXACT_MATCH"
    | "SPOILER_LEAK"
    | "COGNITIVE_LOAD_CAP"
    | "CEFR_SIMPLE_ENGLISH"
    | "DIAGNOSTIC_INTEGRITY"
    | "CUMULATIVE_ORDER"
    | "POSITION_BIAS"
    | "REGEX_AND_DRILL_SAFETY";
  target: string;
  messageVi: string;
}

const FORBIDDEN_SIMPLE_STEMS = [
  "utiliz",
  "facilitat",
  "phenomen",
  "subsequent",
  "predominant",
  "manifestat",
  "comprehend",
  "acquir",
  "endeavor",
  "particular",
  "individual",
  "complex",
  "equipment",
];

const ANSWER_LEAK_RE =
  /\b(?:chọn|khoanh|đáp án(?:\s+đúng)?\s+là|circle)\s+[abcd]\b/i;
const TECH_PREFIX_RE = /^\s*(?:gợi ý bậc\s*2|step\s*2|tất định|ai-[12])\b/i;
const NESTED_QUANTIFIER_RE = /\([^()]*[+*][^()]*\)[+*?]/;
const LOOKAROUND_RE = /\(\?(?:[=!]|<[=!])/;
const BACKREF_RE = /\\[1-9]/;
const LABEL_SPOILER_ANNOTATION_RE = /\[[^\]]+\]|\([^)]+\)/;

const ORDERED_UNITS = Array.from({ length: 12 }, (_, idx) => [
  `${idx + 1}A`,
  `${idx + 1}B`,
]).flat();
const UNIT_ORDER_MAP = new Map(ORDERED_UNITS.map((code, idx) => [code, idx]));

function extractSenseChunks(senseVi: string): string[] {
  const withoutParens = senseVi.replace(/\([^)]*\)/g, "");
  return withoutParens
    .split(/[,;/]/)
    .map((token) => token.trim().toLowerCase())
    .filter((token) => token.length >= 3);
}

function escapeRegExp(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsViPhrase(haystack: string, phrase: string): boolean {
  const rx = new RegExp(
    `(?<![\\p{L}\\p{N}])${escapeRegExp(phrase)}(?![\\p{L}\\p{N}])`,
    "iu",
  );
  return rx.test(haystack);
}

function validateSafeRegex(
  pattern: string,
  target: string,
  issues: CriticIssue[],
): RegExp | null {
  if (pattern.length > 120) {
    issues.push({
      rule: "REGEX_AND_DRILL_SAFETY",
      target,
      messageVi: `Biểu thức regex dài ${pattern.length} ký tự (vượt trần an toàn 120 ký tự).`,
    });
  }
  if (
    NESTED_QUANTIFIER_RE.test(pattern) ||
    LOOKAROUND_RE.test(pattern) ||
    BACKREF_RE.test(pattern)
  ) {
    issues.push({
      rule: "REGEX_AND_DRILL_SAFETY",
      target,
      messageVi: `Regex "${pattern}" chứa lượng từ lồng nhau hoặc lookaround không tương thích NonBacktracking (nguy cơ ReDoS).`,
    });
  }
  try {
    const compiled = new RegExp(pattern, "i");
    if (compiled.test("")) {
      issues.push({
        rule: "REGEX_AND_DRILL_SAFETY",
        target,
        messageVi: `Regex "${pattern}" khớp cả chuỗi rỗng "".`,
      });
    }
    return compiled;
  } catch {
    issues.push({
      rule: "REGEX_AND_DRILL_SAFETY",
      target,
      messageVi: `Regex "${pattern}" không hợp lệ cú pháp.`,
    });
    return null;
  }
}

export function runPedagogicalCriticGate(pack: PedagogyPack): CriticIssue[] {
  const issues: CriticIssue[] = [];
  const paragraphs = new Map(
    pack.passage.paragraphs.map((p) => [p.id, p.text]),
  );
  const curUnitOrd = UNIT_ORDER_MAP.get(pack.unitCode) ?? -1;

  const sampleAnswersByLemma = new Map<string, string>();
  for (const gc of pack.endOfLessonGoldenCandidates) {
    if (gc.kind !== "skill" && gc.sampleModelAnswerEn) {
      sampleAnswersByLemma.set(
        gc.lemmaOrSkill.toLowerCase(),
        gc.sampleModelAnswerEn,
      );
    }
  }

  const gear2CountByPara = new Map<string, number>();
  const correctIndices: number[] = [];

  for (const item of pack.lexicalBlueprint) {
    const targetId = `${pack.unitCode}:${item.lemma}`;
    const paraText = paragraphs.get(item.paragraph);
    if (!paraText) {
      issues.push({
        rule: "SUBSTRING_EXACT_MATCH",
        target: targetId,
        messageVi: `Đoạn [${item.paragraph}] không tồn tại trong bài đọc.`,
      });
      continue;
    }

    const tokenBoundaryRe = new RegExp(
      `(?<![A-Za-z])${escapeRegExp(item.surfaceForm)}(?![A-Za-z])`,
    );
    if (!tokenBoundaryRe.test(paraText)) {
      issues.push({
        rule: "SUBSTRING_EXACT_MATCH",
        target: targetId,
        messageVi: `Từ bề mặt "${item.surfaceForm}" không khớp nguyên từ trong đoạn [${item.paragraph}].`,
      });
    }

    const simpleTokens: string[] =
      item.simpleEnglish.toLowerCase().match(/[a-z]+/g) ?? [];
    const hardHits = simpleTokens.filter((w) =>
      FORBIDDEN_SIMPLE_STEMS.some((stem) => w.startsWith(stem)),
    );
    if (hardHits.length > 0) {
      issues.push({
        rule: "CEFR_SIMPLE_ENGLISH",
        target: targetId,
        messageVi: `Định nghĩa Simple English chứa từ học thuật ngoài ngưỡng A1–A2 (${hardHits.join(", ")}).`,
      });
    }
    const lemmaTokens: string[] =
      item.lemma.toLowerCase().match(/[a-z]+/g) ?? [];
    if (lemmaTokens.length === 1 && simpleTokens.includes(lemmaTokens[0])) {
      issues.push({
        rule: "CEFR_SIMPLE_ENGLISH",
        target: targetId,
        messageVi: `Định nghĩa Simple English lặp lại vòng quanh chính từ gốc "${lemmaTokens[0]}".`,
      });
    }

    for (const pe of item.priorEncounters ?? []) {
      const priorOrd = UNIT_ORDER_MAP.get(pe.unitCode) ?? 999;
      if (priorOrd >= curUnitOrd) {
        issues.push({
          rule: "CUMULATIVE_ORDER",
          target: targetId,
          messageVi: `Cầu ký ức Cấp 3A trỏ tới Unit ${pe.unitCode} không đứng trước Unit ${pack.unitCode}.`,
        });
      }
    }

    for (const [idxRule, rule] of (
      item.tutorNotes?.l1InterferenceRules ?? []
    ).entries()) {
      const rx = validateSafeRegex(
        rule.pattern,
        `${targetId}:L1[${idxRule}]`,
        issues,
      );
      if (rx) {
        if (rx.test(rule.correctionExampleEn)) {
          issues.push({
            rule: "REGEX_AND_DRILL_SAFETY",
            target: `${targetId}:L1[${idxRule}]`,
            messageVi: `Quy tắc bắt lỗi L1 lại bắt nhầm chính câu mẫu đúng correctionExampleEn.`,
          });
        }
        const sampleModel = sampleAnswersByLemma.get(item.lemma.toLowerCase());
        if (sampleModel && rx.test(sampleModel)) {
          issues.push({
            rule: "REGEX_AND_DRILL_SAFETY",
            target: `${targetId}:L1[${idxRule}]`,
            messageVi: `Quy tắc bắt lỗi L1 bắt nhầm câu mẫu sampleModelAnswerEn cuối bài.`,
          });
        }
      }
    }

    if (item.gearTier === "GEAR_2_GUIDED_DISCOVERY") {
      gear2CountByPara.set(
        item.paragraph,
        (gear2CountByPara.get(item.paragraph) ?? 0) + 1,
      );

      if (!item.clueQuoteExact || !paraText.includes(item.clueQuoteExact)) {
        issues.push({
          rule: "SUBSTRING_EXACT_MATCH",
          target: targetId,
          messageVi: `Manh mối clueQuoteExact "${item.clueQuoteExact ?? ""}" không khớp 100% ký tự trong đoạn [${item.paragraph}].`,
        });
      }

      const question = item.discoveryQuestionVi ?? "";
      const fallback = item.seriousnessFallbackHintVi ?? "";
      if (question.length > 260) {
        issues.push({
          rule: "COGNITIVE_LOAD_CAP",
          target: targetId,
          messageVi: `Câu hỏi gợi mở dài ${question.length} ký tự (vượt trần 260 ký tự).`,
        });
      }

      for (const senseChunk of extractSenseChunks(item.senseVi)) {
        if (
          containsViPhrase(question, senseChunk) ||
          containsViPhrase(fallback, senseChunk)
        ) {
          issues.push({
            rule: "SPOILER_LEAK",
            target: targetId,
            messageVi: `Câu hỏi gợi mở hoặc gợi ý thái độ làm lộ sẵn nghĩa tiếng Việt "${senseChunk}".`,
          });
        }
      }

      const options = item.quickGuessOptions ?? [];
      const localCorrectIndices = options
        .map((o, idx) => (o.isCorrect ? idx : -1))
        .filter((idx) => idx >= 0);
      if (localCorrectIndices.length !== 1) {
        issues.push({
          rule: "DIAGNOSTIC_INTEGRITY",
          target: targetId,
          messageVi: `quickGuessOptions của "${item.lemma}" phải có đúng 1 đáp án đúng.`,
        });
      } else {
        correctIndices.push(localCorrectIndices[0]);
      }

      for (const opt of options) {
        const words = opt.label.trim().split(/\s+/).length;
        if (words > 7) {
          issues.push({
            rule: "COGNITIVE_LOAD_CAP",
            target: targetId,
            messageVi: `Phương án đoán nhanh "${opt.label}" dài ${words} từ (tối đa 7 từ).`,
          });
        }
      }
    }
  }

  for (const [paraId, count] of gear2CountByPara.entries()) {
    if (count > 3) {
      issues.push({
        rule: "COGNITIVE_LOAD_CAP",
        target: `${pack.unitCode}:Paragraph[${paraId}]`,
        messageVi: `Đoạn [${paraId}] chứa ${count} mục GEAR_2_GUIDED_DISCOVERY (vượt trần 3 mục/đoạn).`,
      });
    }
  }

  if (correctIndices.length >= 4) {
    for (const idx of [0, 1, 2]) {
      const hits = correctIndices.filter((v) => v === idx).length;
      if (hits / correctIndices.length > 0.6) {
        issues.push({
          rule: "POSITION_BIAS",
          target: `${pack.unitCode}:quickGuessOptions`,
          messageVi: `${hits}/${correctIndices.length} câu GEAR_2 đặt đáp án đúng ở vị trí ${idx} (vượt ngưỡng chống đoán mò 60%).`,
        });
      }
    }
  }

  for (const q of pack.questionDiagnostics) {
    const paraText = paragraphs.get(q.evidenceParagraph) ?? "";
    if (!paraText.includes(q.evidenceQuoteExact)) {
      issues.push({
        rule: "SUBSTRING_EXACT_MATCH",
        target: q.questionId,
        messageVi: `Bằng chứng evidenceQuoteExact "${q.evidenceQuoteExact}" không tồn tại nguyên văn trong đoạn [${q.evidenceParagraph}].`,
      });
    }

    const step2 = q.tutorNotes?.step2DeterministicRescueVi ?? "";
    if (ANSWER_LEAK_RE.test(q.socraticStep1Vi) || ANSWER_LEAK_RE.test(step2)) {
      issues.push({
        rule: "SPOILER_LEAK",
        target: q.questionId,
        messageVi: `Gợi ý Socratic nói toẹt chữ cái đáp án đúng.`,
      });
    }
    if (step2 && TECH_PREFIX_RE.test(step2)) {
      issues.push({
        rule: "SPOILER_LEAK",
        target: q.questionId,
        messageVi: `Gợi ý Bậc 2 của ${q.questionId} còn dính tiền tố kỹ thuật.`,
      });
    }

    const optionKeys = Object.keys(q.options).sort().join(",");
    const trapKeys = Object.keys(q.choiceTraps).sort().join(",");
    if (optionKeys !== trapKeys) {
      issues.push({
        rule: "DIAGNOSTIC_INTEGRITY",
        target: q.questionId,
        messageVi: `Tập phương án options (${optionKeys}) không khớp hoàn toàn với choiceTraps (${trapKeys}).`,
      });
    }

    const correctCount = Object.values(q.choiceTraps).filter(
      (t) => t.trapType === "CORRECT",
    ).length;
    if (correctCount !== 1) {
      issues.push({
        rule: "DIAGNOSTIC_INTEGRITY",
        target: q.questionId,
        messageVi: `Câu ${q.questionId} phải có đúng 1 đáp án CORRECT (hiện có ${correctCount}).`,
      });
    }
  }

  for (const vp of pack.vocabPracticeGuides) {
    const bankLow = vp.wordBank.map((w) => w.toLowerCase());
    const targetLow = vp.targetLemma.toLowerCase();
    if (!bankLow.includes(targetLow)) {
      issues.push({
        rule: "SUBSTRING_EXACT_MATCH",
        target: vp.itemId,
        messageVi: `Từ đích "${vp.targetLemma}" không nằm trong wordBank của ${vp.itemId}.`,
      });
    }
    const leakRe = new RegExp(`\\b${escapeRegExp(targetLow)}\\b`, "i");
    if (leakRe.test(`${vp.grammarSlotHintVi} ${vp.meaningBridgeVi}`)) {
      issues.push({
        rule: "SPOILER_LEAK",
        target: vp.itemId,
        messageVi: `Gợi ý của ${vp.itemId} vô tình để lộ từ cần điền "${vp.targetLemma}".`,
      });
    }
  }

  for (const gc of pack.endOfLessonGoldenCandidates) {
    const gcTarget = `${pack.unitCode}:Golden[${gc.lemmaOrSkill}]`;
    if (gc.kind === "skill" && !gc.microDrill) {
      issues.push({
        rule: "DIAGNOSTIC_INTEGRITY",
        target: gcTarget,
        messageVi: `Mục kỹ năng "${gc.lemmaOrSkill}" bắt buộc phải có microDrill chuyên biệt.`,
      });
    }
    if (gc.microDrill) {
      const correctOpts = gc.microDrill.options.filter((o) => o.isCorrect);
      if (correctOpts.length !== 1) {
        issues.push({
          rule: "REGEX_AND_DRILL_SAFETY",
          target: gcTarget,
          messageVi: `microDrill của "${gc.lemmaOrSkill}" phải có đúng 1 phương án đúng.`,
        });
      }
      for (const opt of gc.microDrill.options) {
        if (LABEL_SPOILER_ANNOTATION_RE.test(opt.label)) {
          issues.push({
            rule: "REGEX_AND_DRILL_SAFETY",
            target: gcTarget,
            messageVi: `Nhãn nút "${opt.label}" chứa chú thích trong ngoặc làm lộ bẫy; cần chuyển sang feedbackVi.`,
          });
        }
      }
    }
    for (const [idxPat, pat] of (
      gc.acceptedCollocationPatterns ?? []
    ).entries()) {
      validateSafeRegex(pat, `${gcTarget}:Colloc[${idxPat}]`, issues);
    }
  }

  return issues;
}
