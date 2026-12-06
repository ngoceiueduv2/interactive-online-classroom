import unit1ARaw from "../../pedagogy-packs/unit-1A.v1.pedagogy.json" with { type: "json" };
import unit1BRaw from "../../pedagogy-packs/unit-1B.v1.pedagogy.json" with { type: "json" };
import unit4ARaw from "../../pedagogy-packs/unit-4A.v1.pedagogy.json" with { type: "json" };
import cumulativeRaw from "./book_cumulative_index.json" with { type: "json" };
import type { BookCumulativeIndex, PedagogyPack } from "../engine/contracts.ts";

export const PEDAGOGY_PACKS: Record<string, PedagogyPack> = {
  "1A": unit1ARaw as unknown as PedagogyPack,
  "1B": unit1BRaw as unknown as PedagogyPack,
  "4A": unit4ARaw as unknown as PedagogyPack,
};

export const DEMO_UNIT_ORDER = ["1A", "1B", "4A"] as const;

export const BOOK_CUMULATIVE_INDEX: BookCumulativeIndex =
  cumulativeRaw as unknown as BookCumulativeIndex;
