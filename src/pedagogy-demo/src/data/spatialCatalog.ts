import p009Raw from "../../spatial-pages/p009.spatial.json" with { type: "json" };
import p010Raw from "../../spatial-pages/p010.spatial.json" with { type: "json" };
import p012Raw from "../../spatial-pages/p012.spatial.json" with { type: "json" };
import fieldsRaw from "../../spatial-pages/unit-1A.fields.json" with { type: "json" };
import unit1AV2Raw from "../../pedagogy-packs/unit-1A.v2.pedagogy.json" with { type: "json" };
import type {
  SpatialPageFields,
  TutorSpatialPage,
  UnitV2PedagogyPack,
} from "../engine/spatialTutorEngine.ts";

export const SPATIAL_PAGES: Record<string, TutorSpatialPage> = {
  p009: p009Raw as unknown as TutorSpatialPage,
  p010: p010Raw as unknown as TutorSpatialPage,
  p012: p012Raw as unknown as TutorSpatialPage,
};

export const SPATIAL_PAGE_ORDER = ["p009", "p010", "p012"] as const;

export const UNIT_1A_FIELDS: Record<string, SpatialPageFields> =
  fieldsRaw as unknown as Record<string, SpatialPageFields>;

export const UNIT_1A_V2_PACK: UnitV2PedagogyPack =
  unit1AV2Raw as unknown as UnitV2PedagogyPack;

/**
 * Simulated server-only grading evaluator (in production ILW.Api, this lives exclusively
 * inside <Content__RubricRoot> behind RevealAsync/CheckExercise).
 */
export function evaluateSpatialFieldOnServer(
  fieldId: string,
  rawStudentValue: string,
  pack: UnitV2PedagogyPack,
): {
  correct: boolean;
  trapType?: string;
  skillTag: string;
  noteVi: string;
} {
  const val = rawStudentValue.trim().toLowerCase();

  const rcFieldToTask: Record<string, string> = {
    "p010-a-01": "1A-RC-Q1",
    "p010-a-02": "1A-RC-Q2",
    "p010-a-03": "1A-RC-Q3",
    "p010-a-04": "1A-RC-Q4",
    "p010-a-05": "1A-RC-Q5",
  };

  if (rcFieldToTask[fieldId]) {
    const tg = pack.taskGuides.find((t) => t.taskId === rcFieldToTask[fieldId]);
    const accepted =
      tg?.privateReveal.acceptedVariants?.[0]?.toLowerCase() ?? "";
    const trap = tg?.privateReveal.choiceTraps?.[val];
    return {
      correct: val === accepted,
      trapType: trap?.trapType,
      skillTag: tg?.privateReveal.skillTag ?? "DETAIL_PARAPHRASE",
      noteVi:
        trap?.noteVi ??
        tg?.privateReveal.explanationAfterCheckVi ??
        "Đối chiếu lại đoạn văn tương ứng ở Trang 9.",
    };
  }

  // Categorizing chart B (accepts comma/space-separated letters in any order)
  const chartExpected: Record<string, string[]> = {
    "p010-b-01": ["a", "c"],
    "p010-b-02": ["b", "d", "f"],
    "p010-b-03": ["e"],
  };
  if (chartExpected[fieldId]) {
    const tokens = Array.from(new Set(val.match(/[a-f]/g) ?? [])).sort();
    const expected = chartExpected[fieldId];
    const ok =
      tokens.length === expected.length &&
      tokens.every((tok, idx) => tok === expected[idx]);
    return {
      correct: ok,
      trapType: ok ? "CORRECT" : "WRONG_PARAGRAPH_MIX",
      skillTag: "GIST",
      noteVi: ok
        ? "Phân loại chuẩn xác theo đúng tiêu đề đoạn!"
        : "Đối chiếu lại từng hành vi a–f với 3 đoạn Communication [B], Play [C], Teamwork [D] ở Trang 9.",
    };
  }

  // Dolphin photo labels on p009 (1=brain, 3=jaw, 4=flipper)
  const labelExpected: Record<string, string> = {
    "p009-a-01": "1",
    "p009-a-02": "4",
    "p009-a-03": "3",
  };
  if (labelExpected[fieldId]) {
    const ok = val === labelExpected[fieldId];
    return {
      correct: ok,
      trapType: ok ? "CORRECT" : "VOCAB_SLOT_MISMATCH",
      skillTag: "DETAIL_PARAPHRASE",
      noteVi: ok
        ? "Đúng vị trí giải phẫu trên hình cá heo!"
        : "Quan sát mũi tên chỉ vào phần đầu (brain=1), vây ngực (flippers=4) hay hàm dưới (lower jaw=3).",
    };
  }

  // Page 12 Vocabulary Practice A, B, C
  const p012Expected: Record<string, string> = {
    "p012-a-01": "method",
    "p012-a-02": "assist",
    "p012-a-03": "smart",
    "p012-a-04": "special",
    "p012-a-05": "advantage",
    "p012-b-01": "alike",
    "p012-b-02": "intelligent",
    "p012-b-03": "system",
    "p012-b-04": "feelings",
    "p012-b-05": "communicate",
    "p012-c-01": "difference",
    "p012-c-02": "intelligence",
    "p012-c-03": "assistance",
  };
  const exp = p012Expected[fieldId];
  const ok = Boolean(exp && val === exp);
  return {
    correct: ok,
    trapType: ok ? "CORRECT" : "VOCAB_SLOT_MISMATCH",
    skillTag: "VOCAB_IN_CONTEXT",
    noteVi: ok
      ? `Chính xác ('${exp}')!`
      : "Bấm công cụ 🧭 Dẫn bài ở đầu mục để soi từ loại và cụm từ cố định đi kèm ô trống nhé.",
  };
}
