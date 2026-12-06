#!/usr/bin/env python3
"""Deterministic Pedagogical Critic Gate (Phase 3 · P1..P8) for v1.pedagogy.json packs."""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

DEMO_ROOT = Path(__file__).resolve().parent.parent
SCHEMA_PATH = DEMO_ROOT / "schemas" / "pedagogy.schema.json"
INDEX_PATH = DEMO_ROOT / "src" / "data" / "book_cumulative_index.json"

FORBIDDEN_SIMPLE_STEMS = (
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
)

SPOILER_PATTERNS = [
    re.compile(r"\b(?:chọn|khoanh|đáp án(?:\s+đúng)?\s+là)\s+[abcd]\b", re.IGNORECASE),
    re.compile(r"\bcircle\s+[abcd]\b", re.IGNORECASE),
]

TECH_JARGON_PREFIX_RE = re.compile(
    r"^\s*(?:gợi ý bậc\s*2|step\s*2|tất định|ai-[12])\b", re.IGNORECASE
)
NESTED_QUANTIFIER_RE = re.compile(r"\([^()]*[+*][^()]*\)[+*?]")
LOOKAROUND_RE = re.compile(r"\(\?(?:[=!]|<[=!])")
BACKREF_RE = re.compile(r"\\[1-9]")
LABEL_SPOILER_ANNOTATION_RE = re.compile(r"\[[^\]]+\]|\([^)]+\)")


def validate_safe_regex(pattern: str, context_label: str, errors: list[str]) -> re.Pattern[str] | None:
    if len(pattern) > 120:
        errors.append(
            f"[P8_REGEX_SAFETY] {context_label} pattern length {len(pattern)} exceeds 120 chars."
        )
    if NESTED_QUANTIFIER_RE.search(pattern):
        errors.append(
            f"[P8_REGEX_SAFETY] {context_label} pattern '{pattern}' has nested quantifiers (ReDoS risk)."
        )
    if LOOKAROUND_RE.search(pattern) or BACKREF_RE.search(pattern):
        errors.append(
            f"[P8_REGEX_SAFETY] {context_label} pattern '{pattern}' uses lookaround/backref incompatible with NonBacktracking."
        )
    try:
        compiled = re.compile(pattern, re.IGNORECASE)
    except re.error as exc:
        errors.append(
            f"[P8_REGEX_SAFETY] {context_label} invalid regex '{pattern}': {exc}."
        )
        return None
    if compiled.search("") is not None:
        errors.append(
            f"[P8_REGEX_SAFETY] {context_label} pattern '{pattern}' matches empty string."
        )
    return compiled

ORDERED_UNIT_CODES = [f"{u}{p}" for u in range(1, 13) for p in ("A", "B")]
UNIT_ORD = {code: i for i, code in enumerate(ORDERED_UNIT_CODES)}


def normalize_sense_chunks(sense_vi: str) -> list[str]:
    cleaned = re.sub(r"\([^)]*\)", "", sense_vi)
    parts = [part.strip().lower() for part in re.split(r"[,;/]", cleaned)]
    return [part for part in parts if len(part) >= 3]


def contains_vi_phrase(haystack: str, phrase: str) -> bool:
    escaped = re.escape(phrase)
    return re.search(rf"(?<!\w){escaped}(?!\w)", haystack.lower(), flags=re.UNICODE) is not None


def audit_pedagogy_dict(
    pack: dict,
    schema: dict | None = None,
    cumulative_index: dict | None = None,
) -> list[str]:
    errors: list[str] = []
    if schema is None:
        schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    if cumulative_index is None and INDEX_PATH.is_file():
        cumulative_index = json.loads(INDEX_PATH.read_text(encoding="utf-8"))

    validator = Draft202012Validator(schema, format_checker=FormatChecker())
    for err in sorted(validator.iter_errors(pack), key=lambda e: list(e.path)):
        loc = ".".join(str(p) for p in err.path) or "<root>"
        errors.append(f"[SCHEMA] {loc}: {err.message}")

    if errors:
        return errors

    unit_code = pack["unitCode"]
    cur_ord = UNIT_ORD.get(unit_code, -1)
    paragraphs = {p["id"]: p["text"] for p in pack["passage"]["paragraphs"]}

    index_future_counts: dict[str, int] = {}
    if cumulative_index:
        for u_entry in cumulative_index.get("units", []):
            if u_entry["unitCode"] == unit_code:
                for tv in u_entry.get("targetVocabulary", []):
                    index_future_counts[tv["lemma"].lower()] = tv["futureCount"]

    # Check checkpoints
    for cp in pack["passageMentalHooks"]["paragraphCheckpoints"]:
        if cp["afterParagraph"] not in paragraphs:
            errors.append(
                f"[P1_SUBSTRING] Checkpoint afterParagraph '{cp['afterParagraph']}' missing."
            )

    gear2_per_paragraph: dict[str, int] = {}
    correct_option_indices: list[int] = []
    sample_answers_by_lemma: dict[str, str] = {
        gc["lemmaOrSkill"].lower(): gc["sampleModelAnswerEn"]
        for gc in pack["endOfLessonGoldenCandidates"]
        if gc.get("kind") != "skill" and gc.get("sampleModelAnswerEn")
    }

    for item in pack["lexicalBlueprint"]:
        lemma = item["lemma"]
        pid = item["paragraph"]
        para_text = paragraphs.get(pid, "")
        if not para_text:
            errors.append(f"[P1_SUBSTRING] '{lemma}' references missing paragraph '{pid}'.")
            continue

        # P1: Token-boundary match for surfaceForm
        sf = item["surfaceForm"]
        if re.search(rf"(?<![A-Za-z]){re.escape(sf)}(?![A-Za-z])", para_text) is None:
            errors.append(
                f"[P1_SUBSTRING] surfaceForm '{sf}' for '{lemma}' not found as whole token in Paragraph {pid}."
            )

        # P4: CEFR guard + non-circular definition on simpleEnglish
        simple_words = re.findall(r"[a-z]+", item["simpleEnglish"].lower())
        bad_stems = sorted(
            {w for w in simple_words if any(w.startswith(st) for st in FORBIDDEN_SIMPLE_STEMS)}
        )
        if bad_stems:
            errors.append(
                f"[P4_CEFR_GUARD] simpleEnglish for '{lemma}' uses B1+/C1 words {bad_stems}; rewrite in A1-A2 English."
            )
        lemma_tokens = re.findall(r"[a-z]+", lemma.lower())
        if len(lemma_tokens) == 1 and lemma_tokens[0] in simple_words:
            errors.append(
                f"[P4_CEFR_GUARD] simpleEnglish for '{lemma}' is circular (contains '{lemma_tokens[0]}')."
            )

        # P6: Prior encounters order
        for pe in item.get("priorEncounters", []):
            pe_ord = UNIT_ORD.get(pe["unitCode"], 999)
            if pe_ord >= cur_ord:
                errors.append(
                    f"[P6_CUMULATIVE_ORDER] '{lemma}' priorEncounter '{pe['unitCode']}' does not precede '{unit_code}'."
                )

        # P8: Lexical tutorNotes L1 interference regex safety & non-contradiction
        t_notes = item.get("tutorNotes") or {}
        for idx_rule, rule in enumerate(t_notes.get("l1InterferenceRules", [])):
            compiled_l1 = validate_safe_regex(
                rule["pattern"],
                f"lexicalBlueprint['{lemma}'].l1InterferenceRules[{idx_rule}]",
                errors,
            )
            if compiled_l1 is not None:
                if compiled_l1.search(rule["correctionExampleEn"]):
                    errors.append(
                        f"[P8_REGEX_SAFETY] '{lemma}' L1 rule [{idx_rule}] falsely flags its own correctionExampleEn."
                    )
                sample_en = sample_answers_by_lemma.get(lemma.lower())
                if sample_en and compiled_l1.search(sample_en):
                    errors.append(
                        f"[P8_REGEX_SAFETY] '{lemma}' L1 rule [{idx_rule}] falsely flags sampleModelAnswerEn."
                    )

        if item.get("reclickPolarityOptions"):
            pol_correct = [o for o in item["reclickPolarityOptions"] if o.get("isCorrect")]
            if len(pol_correct) != 1:
                errors.append(
                    f"[P5_INTEGRITY] '{lemma}' reclickPolarityOptions must have exactly 1 correct option."
                )

        if item["gearTier"] == "GEAR_2_GUIDED_DISCOVERY":
            gear2_per_paragraph[pid] = gear2_per_paragraph.get(pid, 0) + 1
            clue = item.get("clueQuoteExact", "")
            question_vi = item.get("discoveryQuestionVi", "")
            fallback_vi = item.get("seriousnessFallbackHintVi", "")
            options = item.get("quickGuessOptions", [])

            if not clue or clue not in para_text:
                errors.append(
                    f"[P1_SUBSTRING] clueQuoteExact '{clue}' for '{lemma}' not found verbatim in Paragraph {pid}."
                )
            if not question_vi or not fallback_vi or not item.get("mnemonicReclickVi"):
                errors.append(
                    f"[P3_COGNITIVE_CAP] '{lemma}' missing discoveryQuestionVi, seriousnessFallbackHintVi, or mnemonicReclickVi."
                )

            for chunk in normalize_sense_chunks(item["senseVi"]):
                if contains_vi_phrase(question_vi, chunk):
                    errors.append(
                        f"[P2_SPOILER_LEAK] discoveryQuestionVi for '{lemma}' leaks target sense '{chunk}'."
                    )
                if contains_vi_phrase(fallback_vi, chunk):
                    errors.append(
                        f"[P2_SPOILER_LEAK] seriousnessFallbackHintVi for '{lemma}' leaks target sense '{chunk}'."
                    )

            correct_indices = [idx for idx, opt in enumerate(options) if opt.get("isCorrect")]
            if len(correct_indices) != 1:
                errors.append(
                    f"[P5_INTEGRITY] '{lemma}' quickGuessOptions must have exactly 1 correct option."
                )
            else:
                correct_option_indices.append(correct_indices[0])

            for opt in options:
                wc = len(opt["label"].split())
                if wc > 7:
                    errors.append(
                        f"[P3_COGNITIVE_CAP] quickGuessOption '{opt['label']}' for '{lemma}' has {wc} words (max 7)."
                    )
                if not opt.get("isCorrect") and len((opt.get("bridgeFeedbackVi") or "").strip()) < 10:
                    errors.append(
                        f"[P5_INTEGRITY] Distractor '{opt['label']}' for '{lemma}' needs meaningful bridgeFeedbackVi."
                    )

    # P3: Max 3 GEAR_2 per paragraph
    for pid, count in sorted(gear2_per_paragraph.items()):
        if count > 3:
            errors.append(
                f"[P3_COGNITIVE_CAP] Paragraph {pid} has {count} GEAR_2_GUIDED_DISCOVERY items (max 3)."
            )

    # P7: Anti-Position-Bias across quickGuessOptions
    if len(correct_option_indices) >= 4:
        for idx in (0, 1, 2):
            share = correct_option_indices.count(idx) / len(correct_option_indices)
            if share > 0.60:
                errors.append(
                    f"[P7_POSITION_BIAS] {correct_option_indices.count(idx)}/{len(correct_option_indices)} GEAR_2 correct answers sit at index {idx} (max 60% allowed)."
                )

    question_ids: set[str] = set()
    for q in pack["questionDiagnostics"]:
        qid = q["questionId"]
        question_ids.add(qid)
        pid = q["evidenceParagraph"]
        para_text = paragraphs.get(pid, "")
        if not para_text or q["evidenceQuoteExact"] not in para_text:
            errors.append(
                f"[P1_SUBSTRING] evidenceQuoteExact in '{qid}' not found verbatim in Paragraph {pid}."
            )
        step1 = q["socraticStep1Vi"]
        step2 = (q.get("tutorNotes") or {}).get("step2DeterministicRescueVi", "")
        for pattern in SPOILER_PATTERNS:
            if pattern.search(step1):
                errors.append(
                    f"[P2_SPOILER_LEAK] socraticStep1Vi in '{qid}' reveals an option letter."
                )
            if step2 and pattern.search(step2):
                errors.append(
                    f"[P2_SPOILER_LEAK] step2DeterministicRescueVi in '{qid}' reveals an option letter."
                )
        if step2 and TECH_JARGON_PREFIX_RE.search(step2):
            errors.append(
                f"[P2_SPOILER_LEAK] step2DeterministicRescueVi in '{qid}' contains raw technical prefix."
            )
        traps = q["choiceTraps"]
        if set(traps.keys()) != set(q["options"].keys()):
            errors.append(
                f"[P5_INTEGRITY] '{qid}' choiceTraps keys {sorted(traps.keys())} != options keys {sorted(q['options'].keys())}."
            )
        correct_keys = [k for k, v in traps.items() if v["trapType"] == "CORRECT"]
        if len(correct_keys) != 1:
            errors.append(f"[P5_INTEGRITY] '{qid}' must have exactly 1 CORRECT trap.")
        for k, v in traps.items():
            if v["trapType"] == "CORRECT":
                if len((v.get("explanationVi") or "").strip()) < 10:
                    errors.append(f"[P5_INTEGRITY] '{qid}' CORRECT option {k} lacks explanationVi.")
            else:
                if len((v.get("coachingVi") or "").strip()) < 10:
                    errors.append(f"[P5_INTEGRITY] '{qid}' distractor {k} lacks coachingVi.")

    # P1 & P2 on Vocab Practice Guides
    for vp in pack["vocabPracticeGuides"]:
        bank_low = [w.lower() for w in vp["wordBank"]]
        target_low = vp["targetLemma"].lower()
        if target_low not in bank_low:
            errors.append(
                f"[P1_SUBSTRING] vocabPracticeGuide '{vp['itemId']}' targetLemma '{vp['targetLemma']}' not in wordBank."
            )
        combined_hints = f"{vp['grammarSlotHintVi']} {vp['meaningBridgeVi']}".lower()
        if re.search(rf"\b{re.escape(target_low)}\b", combined_hints):
            errors.append(
                f"[P2_SPOILER_LEAK] vocabPracticeGuide '{vp['itemId']}' leaks targetLemma '{vp['targetLemma']}' in pre-check hints."
            )

    # P6: Cross-unit links & Golden candidate futureUnitsCount consistency
    for link in pack["crossUnitLinks"]:
        if link["triggerTarget"] not in question_ids:
            errors.append(
                f"[P6_CUMULATIVE_ORDER] crossUnitLink triggerTarget '{link['triggerTarget']}' missing from questionDiagnostics."
            )
        prior = link["linkedPriorUnit"]
        if prior is not None and UNIT_ORD.get(prior, 999) >= cur_ord:
            errors.append(
                f"[P6_CUMULATIVE_ORDER] crossUnitLink linkedPriorUnit '{prior}' does not precede '{unit_code}'."
            )

    for gc in pack["endOfLessonGoldenCandidates"]:
        key_low = gc["lemmaOrSkill"].lower()
        if gc.get("kind") == "skill" and not gc.get("microDrill"):
            errors.append(
                f"[P5_INTEGRITY] Golden skill candidate '{gc['lemmaOrSkill']}' must include a microDrill."
            )
        if gc.get("microDrill"):
            md_opts = gc["microDrill"]["options"]
            md_correct = [o for o in md_opts if o.get("isCorrect")]
            if len(md_correct) != 1:
                errors.append(
                    f"[P8_MICRO_DRILL_INTEGRITY] Golden candidate '{gc['lemmaOrSkill']}' microDrill must have exactly 1 correct option."
                )
            for opt in md_opts:
                if LABEL_SPOILER_ANNOTATION_RE.search(opt["label"]):
                    errors.append(
                        f"[P8_MICRO_DRILL_INTEGRITY] Golden candidate '{gc['lemmaOrSkill']}' option label '{opt['label']}' leaks bracketed/parenthetical hint; move to feedbackVi."
                    )
        pos_patterns = gc.get("acceptedCollocationPatterns") or []
        compiled_pos: list[re.Pattern[str]] = []
        for idx_pat, pat in enumerate(pos_patterns):
            c_pat = validate_safe_regex(
                pat,
                f"GoldenCandidate['{gc['lemmaOrSkill']}'].acceptedCollocationPatterns[{idx_pat}]",
                errors,
            )
            if c_pat is not None:
                compiled_pos.append(c_pat)
        sample_model = gc.get("sampleModelAnswerEn")
        if sample_model and compiled_pos:
            if not any(c_pat.search(sample_model) for c_pat in compiled_pos):
                errors.append(
                    f"[P8_REGEX_SAFETY] Golden candidate '{gc['lemmaOrSkill']}' sampleModelAnswerEn does not match any acceptedCollocationPatterns."
                )
        if (
            gc.get("kind") != "skill"
            and key_low in index_future_counts
            and "futureUnitsCount" in gc
            and gc["futureUnitsCount"] != index_future_counts[key_low]
        ):
            errors.append(
                f"[P6_CUMULATIVE_ORDER] Golden candidate '{gc['lemmaOrSkill']}' futureUnitsCount={gc['futureUnitsCount']} mismatches book_cumulative_index={index_future_counts[key_low]}."
            )

    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate v1.pedagogy.json files.")
    parser.add_argument(
        "files",
        nargs="*",
        help="Paths to v1.pedagogy.json files (defaults to pedagogy-packs/*.json)",
    )
    args = parser.parse_args()

    paths = (
        [Path(f) for f in args.files]
        if args.files
        else sorted((DEMO_ROOT / "pedagogy-packs").glob("*.v1.pedagogy.json"))
    )
    if not paths:
        print("No pedagogy pack files found to audit.", file=sys.stderr)
        return 1

    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    cumulative = (
        json.loads(INDEX_PATH.read_text(encoding="utf-8"))
        if INDEX_PATH.is_file()
        else None
    )
    failed = 0
    for path in paths:
        pack = json.loads(path.read_text(encoding="utf-8"))
        issues = audit_pedagogy_dict(pack, schema, cumulative)
        if issues:
            failed += 1
            print(f"FAIL {path.name}:")
            for issue in issues:
                print(f"  - {issue}")
        else:
            gear2_count = sum(
                1
                for item in pack["lexicalBlueprint"]
                if item["gearTier"] == "GEAR_2_GUIDED_DISCOVERY"
            )
            gear1_count = len(pack["lexicalBlueprint"]) - gear2_count
            print(
                f"PASS {path.name}: unit={pack['unitCode']} | "
                f"paragraphs={len(pack['passage']['paragraphs'])} | "
                f"vocab={len(pack['lexicalBlueprint'])} (G2={gear2_count}, G1={gear1_count}) | "
                f"questions={len(pack['questionDiagnostics'])} | "
                f"vocabPractice={len(pack['vocabPracticeGuides'])}"
            )
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
