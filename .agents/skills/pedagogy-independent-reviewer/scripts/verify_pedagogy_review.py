#!/usr/bin/env python3
"""Deterministic Gate (P9 Spatial Geometry + P10 Metalanguage/Age Band) & Independent Review Quorum Verifier."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

REPO_ROOT = Path(__file__).resolve().parents[4]
SCHEMAS_DIR = REPO_ROOT / "contracts" / "schemas"

MAX_SPATIAL_BYTES = 24 * 1024
MAX_UNIT_PACK_BYTES = 128 * 1024

BAND_LIMITS: dict[str, dict] = {
    "YL_STARTERS_6_8": {
        "tier": "T0_SENSORY_CONCRETE",
        "ai": "OFF_STRICT",
        "max_hint_words": 16,
        "forbidden_vi": (
            "chủ ngữ",
            "vị ngữ",
            "tân ngữ",
            "động từ",
            "danh từ",
            "tính từ",
            "trạng từ",
            "giới từ",
            "mạo từ",
            "mệnh đề",
            "ngoại động từ",
            "nội động từ",
            "phân từ",
            "tiền ngữ",
            "paraphrase",
            "collocation",
        ),
    },
    "YL_MOVERS_8_10": {
        "tier": "T1_FUNCTIONAL_LABELS",
        "ai": "OFF_STRICT",
        "max_hint_words": 22,
        "forbidden_vi": (
            "tân ngữ",
            "mệnh đề",
            "ngoại động từ",
            "nội động từ",
            "tính từ vị ngữ",
            "phân từ",
            "đại từ quan hệ",
            "tiền ngữ",
            "paraphrase",
            "collocation",
            "ẩn dụ tu từ",
        ),
    },
    "YL_FLYERS_9_12": {
        "tier": "T2_BASIC_POS_TENSE",
        "ai": "OFF_STRICT",
        "max_hint_words": 30,
        "forbidden_vi": (
            "ngoại động từ",
            "nội động từ",
            "tính từ vị ngữ",
            "mệnh đề quan hệ rút gọn",
            "tiền ngữ",
            "ẩn dụ tu từ",
            "rào đón nhận thức",
        ),
    },
    "TEEN_KET_RE1": {
        "tier": "T3_CLAUSE_COLLOCATION",
        "ai": "ADULT_CONFIG_GUARDED",
        "max_hint_words": 45,
        "forbidden_vi": ("ẩn dụ tu từ học thuật", "rào đón nhận thức"),
    },
    "TEEN_PET_RE2": {
        "tier": "T4_DISCOURSE_COHESION",
        "ai": "ADULT_CONFIG_GUARDED",
        "max_hint_words": 52,
        "forbidden_vi": (),
    },
    "ACADEMIC_RE3_4": {
        "tier": "T5_RHETORICAL_EPISTEMIC",
        "ai": "ADULT_CONFIG_GUARDED",
        "max_hint_words": 60,
        "forbidden_vi": (),
    },
}

NESTED_QUANTIFIER_RE = re.compile(r"\([^()]*[+*][^()]*\)[+*?]")
LOOKAROUND_RE = re.compile(r"\(\?(?:[=!]|<[=!])")
BACKREF_RE = re.compile(r"\\[1-9]")


def load_validator(schema_name: str) -> Draft202012Validator:
    schema = json.loads((SCHEMAS_DIR / schema_name).read_text(encoding="utf-8"))
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema, format_checker=FormatChecker())


def rect_fits(rect: dict) -> bool:
    eps = 1e-9
    return (
        rect["x"] + rect["width"] <= 1.0 + eps
        and rect["y"] + rect["height"] <= 1.0 + eps
    )


def intersection_area(a: dict, b: dict) -> float:
    dx = min(a["x"] + a["width"], b["x"] + b["width"]) - max(a["x"], b["x"])
    dy = min(a["y"] + a["height"], b["y"] + b["height"]) - max(a["y"], b["y"])
    if dx <= 1e-6 or dy <= 1e-6:
        return 0.0
    return dx * dy


def verify_spatial_file(path: Path) -> list[str]:
    errors: list[str] = []
    raw_bytes = path.read_bytes()
    if len(raw_bytes) > MAX_SPATIAL_BYTES:
        errors.append(
            f"[P9_SPATIAL_BUDGET] {path.name} is {len(raw_bytes)} bytes (> {MAX_SPATIAL_BYTES} cap)."
        )
    data = json.loads(raw_bytes.decode("utf-8"))
    validator = load_validator("tutor-spatial-page.schema.json")
    for err in sorted(validator.iter_errors(data), key=lambda e: list(e.path)):
        loc = ".".join(str(p) for p in err.path) or "<root>"
        errors.append(f"[SPATIAL_SCHEMA] {path.name}:{loc}: {err.message}")
    if errors:
        return errors

    seen_ids: set[str] = set()
    by_kind: dict[str, list[dict]] = {}
    for ctrl in data["controls"]:
        cid = ctrl["controlId"]
        if cid in seen_ids:
            errors.append(f"[P9_DUPLICATE_ID] {path.name}: duplicate controlId '{cid}'.")
        seen_ids.add(cid)
        for idx, r in enumerate(ctrl["regions"]):
            if not rect_fits(r):
                errors.append(f"[P9_OUT_OF_BOUNDS] {path.name}:{cid}.regions[{idx}] exceeds [0,1]^4.")
        for l_idx, linked in enumerate(ctrl.get("linkedRegions", [])):
            for r_idx, r in enumerate(linked["regions"]):
                if not rect_fits(r):
                    errors.append(
                        f"[P9_OUT_OF_BOUNDS] {path.name}:{cid}.linkedRegions[{l_idx}].regions[{r_idx}] exceeds [0,1]^4."
                    )
        by_kind.setdefault(ctrl["kind"], []).append(ctrl)

    for kind, ctrls in by_kind.items():
        for i in range(len(ctrls)):
            for j in range(i + 1, len(ctrls)):
                c1, c2 = ctrls[i], ctrls[j]
                overlap = sum(
                    intersection_area(r1, r2)
                    for r1 in c1["regions"]
                    for r2 in c2["regions"]
                )
                if overlap > 1e-6:
                    errors.append(
                        f"[P9_OVERLAP] {path.name} ({kind}): '{c1['controlId']}' overlaps '{c2['controlId']}' (area={overlap:.6f})."
                    )
    return errors


def count_words_vi(text: str) -> int:
    return len(re.findall(r"\S+", text.strip()))


def check_text_band(text: str, label: str, cfg: dict, errors: list[str]) -> None:
    wc = count_words_vi(text)
    if wc > cfg["max_hint_words"]:
        errors.append(
            f"[P10_WORD_CAP] {label} has {wc} words (> {cfg['max_hint_words']} limit for band)."
        )
    lower = text.lower()
    for term in cfg["forbidden_vi"]:
        if re.search(rf"(?<!\w){re.escape(term)}(?!\w)", lower, flags=re.UNICODE):
            errors.append(
                f"[P10_METALANGUAGE] {label} uses forbidden term '{term}' for tier {cfg['tier']}."
            )


def verify_unit_pack(path: Path) -> list[str]:
    errors: list[str] = []
    raw_bytes = path.read_bytes()
    if len(raw_bytes) > MAX_UNIT_PACK_BYTES:
        errors.append(
            f"[P10_SHARD_BUDGET] {path.name} is {len(raw_bytes)} bytes (> {MAX_UNIT_PACK_BYTES} cap)."
        )
    pack = json.loads(raw_bytes.decode("utf-8"))
    validator = load_validator("pedagogy-unit-pack.schema.json")
    for err in sorted(validator.iter_errors(pack), key=lambda e: list(e.path)):
        loc = ".".join(str(p) for p in err.path) or "<root>"
        errors.append(f"[UNIT_SCHEMA] {path.name}:{loc}: {err.message}")
    if errors:
        return errors

    band = pack["audienceProfileBand"]
    cfg = BAND_LIMITS[band]
    if pack["allowedMetalanguageTier"] != cfg["tier"]:
        errors.append(
            f"[P10_BAND_MISMATCH] Band {band} requires tier {cfg['tier']}, got {pack['allowedMetalanguageTier']}."
        )
    if pack["aiRuntimePolicy"] != cfg["ai"]:
        errors.append(
            f"[P10_AI_POLICY] Band {band} requires aiRuntimePolicy={cfg['ai']}, got {pack['aiRuntimePolicy']}."
        )

    for lex in pack["lexicalItems"]:
        pub = lex["publicGuide"]
        priv = lex["privateReveal"]
        cid = lex["controlId"]
        if pub.get("discoveryQuestionVi"):
            check_text_band(pub["discoveryQuestionVi"], f"{cid}.discoveryQuestionVi", cfg, errors)
            sense_chunks = [
                p.strip().lower()
                for p in re.split(r"[,;/]", re.sub(r"\([^)]*\)", "", priv["senseVi"]))
                if len(p.strip()) >= 3
            ]
            for chunk in sense_chunks:
                if re.search(rf"(?<!\w){re.escape(chunk)}(?!\w)", pub["discoveryQuestionVi"].lower()):
                    errors.append(
                        f"[P2_SPOILER_LEAK] {cid}.discoveryQuestionVi leaks sense '{chunk}'."
                    )
        for r_idx, rule in enumerate(priv.get("l1InterferenceRules", [])):
            pat = rule["pattern"]
            if NESTED_QUANTIFIER_RE.search(pat) or LOOKAROUND_RE.search(pat) or BACKREF_RE.search(pat):
                errors.append(f"[P8_REGEX_SAFETY] {cid}.l1InterferenceRules[{r_idx}] unsafe regex.")
            else:
                compiled = re.compile(pat, re.IGNORECASE)
                if compiled.search(rule["correctionExampleEn"]):
                    errors.append(
                        f"[P8_REGEX_SAFETY] {cid}.l1InterferenceRules[{r_idx}] flags its own correctionExampleEn."
                    )

    for sb in pack["sentenceBlueprints"]:
        check_text_band(
            sb["publicGuide"]["coreSvoPromptVi"],
            f"{sb['controlId']}.coreSvoPromptVi",
            cfg,
            errors,
        )

    for tg in pack["taskGuides"]:
        tid = tg["taskId"]
        pub = tg["publicGuide"]
        check_text_band(pub["socraticStep1Vi"], f"{tid}.socraticStep1Vi", cfg, errors)
        check_text_band(pub["step2RescueBridgeVi"], f"{tid}.step2RescueBridgeVi", cfg, errors)
        if tg["taskArchetype"] == "COHESIVE_GAPPED_TEXT":
            if not pub.get("backwardCohesionCueVi") or not pub.get("forwardCohesionCueVi"):
                errors.append(
                    f"[P10_ARCHETYPE_COHESION] {tid} (COHESIVE_GAPPED_TEXT) requires both backwardCohesionCueVi and forwardCohesionCueVi."
                )
        if tg["taskArchetype"] == "MULTI_CRITERIA_PROFILE_MATCH":
            if len(pub.get("criteriaChecklistVi", [])) < 2:
                errors.append(
                    f"[P10_ARCHETYPE_CRITERIA] {tid} (MULTI_CRITERIA_PROFILE_MATCH) requires criteriaChecklistVi."
                )
    return errors


def verify_review_report(unit_path: Path, review_path: Path) -> list[str]:
    errors: list[str] = []
    review = json.loads(review_path.read_text(encoding="utf-8"))
    validator = load_validator("pedagogy-review-report.schema.json")
    for err in sorted(validator.iter_errors(review), key=lambda e: list(e.path)):
        loc = ".".join(str(p) for p in err.path) or "<root>"
        errors.append(f"[REVIEW_SCHEMA] {review_path.name}:{loc}: {err.message}")
    if errors:
        return errors

    actual_sha = hashlib.sha256(unit_path.read_bytes()).hexdigest()
    if review["unitSha256"] != actual_sha:
        errors.append(
            f"[QUORUM_STALE_HASH] Review unitSha256 {review['unitSha256'][:12]} != actual {actual_sha[:12]}."
        )

    personas = {pr["persona"] for pr in review["personaReviews"]}
    expected_personas = {
        "BLIND_AGE_PEER_LEARNER",
        "VN_CLASSROOM_TEACHER",
        "PSYCHOMETRICS_SCIENTIST",
        "TUTOR_ORCHESTRATOR_CRITIC",
    }
    if personas != expected_personas:
        errors.append(f"[QUORUM_PERSONAS] Missing personas: {sorted(expected_personas - personas)}.")

    if not review["trojanHoneypot"]["caught"]:
        errors.append("[QUORUM_TROJAN_MISSED] Reviewer panel failed to catch synthetic Trojan fault.")

    items = review["itemScores"]
    total_points = sum(sum(it["scores"].values()) for it in items)
    max_points = 14 * len(items)
    computed_q = total_points / max_points if max_points else 0.0
    if abs(computed_q - review["packQualityScore"]) > 0.01:
        errors.append(
            f"[QUORUM_MATH] packQualityScore {review['packQualityScore']:.4f} != computed {computed_q:.4f}."
        )

    veto_failed = any(
        it["scores"]["C1"] == 0 or it["scores"]["C2"] == 0 or it["scores"]["C6"] == 0
        for it in items
    )
    low_item = any(sum(it["scores"].values()) < 11 for it in items)
    for pr in review["personaReviews"]:
        for trace in pr.get("ablationTraces", []):
            if trace["s1PassageHiddenConfidence"] >= 0.80 and not trace["spoilerDetected"]:
                errors.append(
                    f"[QUORUM_ABLATION] {trace['itemId']} S1 confidence >= 0.80 must flag spoilerDetected=true."
                )

    if review["verdict"] == "PASS":
        if veto_failed or low_item or computed_q < 0.85:
            errors.append(
                f"[QUORUM_ILLEGAL_PASS] Verdict PASS invalid (veto_failed={veto_failed}, low_item={low_item}, Q={computed_q:.3f})."
            )
    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--spatial", nargs="*", default=[], help="Paths to *.spatial.json files")
    parser.add_argument("--unit", help="Path to *.pedagogy.json unit pack")
    parser.add_argument("--review", help="Path to *.review.json report")
    args = parser.parse_args()

    all_errors: list[str] = []
    for sp in args.spatial:
        all_errors.extend(verify_spatial_file(Path(sp)))
    if args.unit:
        unit_path = Path(args.unit)
        all_errors.extend(verify_unit_pack(unit_path))
        if args.review:
            all_errors.extend(verify_review_report(unit_path, Path(args.review)))

    if all_errors:
        for e in all_errors:
            print(f"FAIL {e}", file=sys.stderr)
        return 1
    print("PASS: All spatial geometry (P9), multi-book band/metalanguage gates (P10), and review quorum checks passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
