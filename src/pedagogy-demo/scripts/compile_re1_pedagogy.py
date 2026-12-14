#!/usr/bin/env python3
"""Offline Auditor Compiler Pipeline for Reading Explorer 1 (Third Edition).

Exploits official reference files in D:\\Downloads\\Reading Explorer 3ed 1:
  - Student Book PDF (176 pages) + OCR word/line blocks
  - Teacher's Guide & Answer Key PDF (72 pages)
  - Target Vocabulary Lists (by Unit & A-Z, 240 words with CEFR A2-B2)
  - 24 Reading Audio MP3s (1A-12B)
  - 12 National Geographic Video MP4s + 12 Verified Video Transcripts
"""
from __future__ import annotations

import argparse
import json
import os
import re
from pathlib import Path

from pypdf import PdfReader

from audit_pedagogy_pack import audit_pedagogy_dict

DEMO_ROOT = Path(__file__).resolve().parent.parent
REPO_ROOT = DEMO_ROOT.parent.parent
DEFAULT_DOWNLOADS = Path(r"D:\Downloads\Reading Explorer 3ed 1")

# Verified 100% against Scope & Sequence (p. 5) and printed page footers (p. 7-172)
UNIT_META: dict[int, dict[str, object]] = {
    1: {
        "theme": "Amazing Animals",
        "openerPage": 7,
        "pagesA": [8, 9, 10, 11, 12],
        "passagePagesA": [9],
        "pagesB": [13, 14, 15, 16, 17, 18],
        "passagePagesB": [14, 15],
        "videoPages": [19, 20],
        "skillA": "Skimming for Gist",
        "skillB": "Identifying Main Ideas in Paragraphs",
    },
    2: {
        "theme": "Travel and Adventure",
        "openerPage": 21,
        "pagesA": [22, 23, 24, 25, 26, 27],
        "passagePagesA": [23, 24],
        "pagesB": [28, 29, 30, 31, 32],
        "passagePagesB": [29],
        "videoPages": [33, 34],
        "skillA": "Understanding Maps",
        "skillB": "Scanning for Key Details",
    },
    3: {
        "theme": "The Power of Music",
        "openerPage": 35,
        "pagesA": [36, 37, 38, 39, 40, 41],
        "passagePagesA": [37, 38],
        "pagesB": [42, 43, 44, 45, 46],
        "passagePagesB": [43],
        "videoPages": [47, 48],
        "skillA": "Identifying Supporting Details",
        "skillB": "Identifying Supporting Reasons (1)",
    },
    4: {
        "theme": "Into Space",
        "openerPage": 49,
        "pagesA": [50, 51, 52, 53, 54, 55],
        "passagePagesA": [51, 52],
        "pagesB": [56, 57, 58, 59, 60],
        "passagePagesB": [57],
        "videoPages": [61, 62],
        "skillA": "Summarizing: Using a Concept Map",
        "skillB": "Identifying Supporting Reasons (2)",
    },
    5: {
        "theme": "City Life",
        "openerPage": 63,
        "pagesA": [64, 65, 66, 67, 68, 69],
        "passagePagesA": [65, 66],
        "pagesB": [70, 71, 72, 73, 74],
        "passagePagesB": [71],
        "videoPages": [75, 76],
        "skillA": "Understanding Charts and Graphs",
        "skillB": "Summarizing: Using a T-chart (1)",
    },
    6: {
        "theme": "Backyard Discoveries",
        "openerPage": 77,
        "pagesA": [78, 79, 80, 81, 82, 83],
        "passagePagesA": [79, 80],
        "pagesB": [84, 85, 86, 87, 88],
        "passagePagesB": [85],
        "videoPages": [89, 90],
        "skillA": "Understanding Sequence (1)—Processes",
        "skillB": "Understanding Sequence (2)—Instructions or Directions",
    },
    7: {
        "theme": "When Dinosaurs Ruled",
        "openerPage": 91,
        "pagesA": [92, 93, 94, 95, 96, 97],
        "passagePagesA": [93, 94],
        "pagesB": [98, 99, 100, 101, 102],
        "passagePagesB": [99],
        "videoPages": [103, 104],
        "skillA": "Identifying Supporting Examples",
        "skillB": "Finding Meaning (1)—Using Definitions",
    },
    8: {
        "theme": "Stories and Storytellers",
        "openerPage": 105,
        "pagesA": [106, 107, 108, 109],
        "passagePagesA": [107],
        "pagesB": [110, 111, 112, 113, 114],
        "passagePagesB": [111],
        "videoPages": [115, 116],
        "skillA": "Annotating Text (1)",
        "skillB": "Understanding Pronoun Reference",
    },
    9: {
        "theme": "Unusual Jobs",
        "openerPage": 117,
        "pagesA": [118, 119, 120, 121, 122, 123],
        "passagePagesA": [119, 120],
        "pagesB": [124, 125, 126, 127, 128],
        "passagePagesB": [125],
        "videoPages": [129, 130],
        "skillA": "Identifying Exact vs. Approximate Numbers",
        "skillB": "Annotating Text (2)",
    },
    10: {
        "theme": "Uncovering the Past",
        "openerPage": 131,
        "pagesA": [132, 133, 134, 135, 136, 137],
        "passagePagesA": [133, 134],
        "pagesB": [138, 139, 140, 141, 142],
        "passagePagesB": [139],
        "videoPages": [143, 144],
        "skillA": "Finding Meaning (2)—Identifying Homonyms",
        "skillB": "Creating an Outline Summary",
    },
    11: {
        "theme": "Plastic Planet",
        "openerPage": 145,
        "pagesA": [146, 147, 148, 149, 150, 151],
        "passagePagesA": [147, 148],
        "pagesB": [152, 153, 154, 155, 156],
        "passagePagesB": [153],
        "videoPages": [157, 158],
        "skillA": "Understanding a Writer's Use of Quotes",
        "skillB": "Finding Meaning (3)—Using Context",
    },
    12: {
        "theme": "Vanished!",
        "openerPage": 159,
        "pagesA": [160, 161, 162, 163, 164, 165],
        "passagePagesA": [161, 162],
        "pagesB": [166, 167, 168, 169, 170],
        "passagePagesB": [167],
        "videoPages": [171, 172],
        "skillA": "Summarizing: Using a T-chart (2)",
        "skillB": "Recognizing Degrees of Certainty",
    },
}

LEMMA_NORMALIZATION: dict[str, str] = {
    "forgot": "forget",
}

MULTIWORD_PATTERNS: dict[str, re.Pattern[str]] = {
    "pay attention": re.compile(r"\bpay(?:s|ing|paid)?\s+attention\b", re.I),
    "take part": re.compile(r"\b(?:take|takes|taking|took|taken)\s+part\b", re.I),
    "break down": re.compile(r"\b(?:break|breaks|breaking|broke|broken)\s+down\b", re.I),
    "in reality": re.compile(r"\bin\s+reality\b", re.I),
    "dig up": re.compile(r"\b(?:dig|digs|digging|dug)\s+up\b", re.I),
    "in demand": re.compile(r"\bin\s+demand\b", re.I),
    "according to": re.compile(r"\baccording\s+to\b", re.I),
    "long term": re.compile(r"\blong[\s-]+term\b", re.I),
}

IRREGULAR_FORMS: dict[str, set[str]] = {
    "hide": {"hide", "hides", "hiding", "hid", "hidden"},
    "forget": {"forget", "forgets", "forgetting", "forgot", "forgotten"},
    "feelings": {"feeling", "feelings"},
    "relaxed": {"relax", "relaxes", "relaxed", "relaxing"},
    "damaged": {"damage", "damages", "damaged", "damaging"},
    "hit": {"hit", "hits", "hitting"},
    "tie": {"tie", "ties", "tied", "tying"},
    "lead": {"lead", "leads", "leading", "led"},
    "rise": {"rise", "rises", "rising", "rose", "risen"},
    "sink": {"sink", "sinks", "sinking", "sank", "sunk"},
}

MINOR_TITLE_WORDS = {"a", "an", "the", "of", "in", "on", "to", "for", "with", "about", "and", "or"}

VIDEO_TITLE_OVERRIDES: dict[int, str] = {
    6: "BioBlitz",
    7: "Dinosaurs: A Brief History",
}


def format_reading_title(raw: str) -> str:
    cleaned = " ".join(raw.replace("’", "'").split())
    words = cleaned.split(" ")
    out: list[str] = []
    for idx, word in enumerate(words):
        lower = word.lower()
        if idx > 0 and lower in MINOR_TITLE_WORDS:
            out.append(lower)
        elif "'" in lower:
            parts = lower.split("'")
            out.append(parts[0].capitalize() + "'" + "'".join(parts[1:]))
        else:
            out.append(lower.capitalize())
    return " ".join(out)


def build_lemma_regex(lemma: str) -> re.Pattern[str]:
    low = lemma.lower().strip()
    if low in MULTIWORD_PATTERNS:
        return MULTIWORD_PATTERNS[low]
    if low in IRREGULAR_FORMS:
        alts = "|".join(sorted((re.escape(x) for x in IRREGULAR_FORMS[low]), key=len, reverse=True))
        return re.compile(rf"\b(?:{alts})\b", re.I)

    forms = {low, f"{low}s", f"{low}es", f"{low}ed", f"{low}ing", f"{low}ly"}
    if low.endswith("e") and len(low) > 3:
        root = low[:-1]
        forms.update({f"{low}d", f"{root}ing", f"{root}ation", f"{root}al"})
    if low.endswith("y") and len(low) > 3 and low[-2] not in "aeiou":
        root = low[:-1]
        forms.update({f"{root}ies", f"{root}ied"})
    if low == "assist":
        forms.update({"assistance", "assistant", "assistants"})
    elif low == "intelligent":
        forms.add("intelligence")
    elif low == "communicate":
        forms.update({"communication", "communications"})
    elif low == "survive":
        forms.update({"survival", "survivor", "survivors"})
    elif low == "appear" or low == "appearance":
        forms.update({"appearance", "appearances"})

    alts = "|".join(sorted((re.escape(x) for x in forms), key=len, reverse=True))
    return re.compile(rf"\b(?:{alts})\b", re.I)


def parse_vocab_by_unit(downloads_dir: Path) -> dict[str, list[dict[str, str]]]:
    pdf_path = (
        downloads_dir
        / "Reading Explorer 3ed 1 Video"
        / "rex_3e_level_1_-_vocab_list_by_unit_0.pdf"
    )
    reader = PdfReader(str(pdf_path))
    by_unit: dict[str, list[dict[str, str]]] = {}
    pattern = re.compile(r"^(\d{1,2}[AB])\s+([a-zA-Z\s-]+?)\s+(A1|A2|B1|B2|C1)\b")
    for page in reader.pages:
        text = page.extract_text() or ""
        for raw in text.splitlines():
            match = pattern.match(raw.strip())
            if match:
                unit_code = match.group(1)
                raw_word = match.group(2).strip()
                word = LEMMA_NORMALIZATION.get(raw_word.lower(), raw_word)
                cefr = match.group(3)
                by_unit.setdefault(unit_code, []).append(
                    {"lemma": word, "cefr": cefr}
                )
    return by_unit


def parse_key_overviews(downloads_dir: Path) -> dict[str, dict[str, str]]:
    key_path = downloads_dir / "Reading Explorer 3ed 1 KEY.pdf"
    reader = PdfReader(str(key_path))
    full_text = "\n".join((p.extract_text() or "") for p in reader.pages)
    results: dict[str, dict[str, str]] = {}
    header_re = re.compile(
        r"READING\s+(\d{1,2}[AB])\s+([^\n]+)\nLESSON OVERVIEW", re.MULTILINE
    )
    matches = list(header_re.finditer(full_text))
    for idx, match in enumerate(matches):
        unit_code = match.group(1)
        raw_title = format_reading_title(match.group(2))
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(full_text)
        section = full_text[match.start() : end]
        summary_match = re.search(
            r"Reading Passage Summary:\s*(.+?)\nAnswer Key",
            section,
            re.DOTALL,
        )
        summary = (
            re.sub(r"\s+", " ", summary_match.group(1)).strip()
            if summary_match
            else ""
        )
        results[unit_code] = {"readingTitle": raw_title, "summaryBrief": summary[:260]}
    return results


def parse_video_assets(downloads_dir: Path) -> dict[int, dict[str, str]]:
    video_dir = downloads_dir / "Reading Explorer 3ed 1 Video"
    videos: dict[int, dict[str, str]] = {}
    for mp4 in sorted(video_dir.glob("Unit *.mp4")):
        m = re.match(r"^Unit\s+(\d{1,2})\s+(.+)\.mp4$", mp4.name)
        if m:
            u = int(m.group(1))
            videos[u] = {
                "videoTitle": VIDEO_TITLE_OVERRIDES.get(u, m.group(2)),
                "videoFile": mp4.name,
            }
    for pdf in sorted(video_dir.glob("unit_*.pdf")):
        m = re.match(r"^unit_(\d{1,2})_(.+)\.pdf$", pdf.name)
        if m:
            u = int(m.group(1))
            reader = PdfReader(str(pdf))
            transcript = "\n".join((p.extract_text() or "") for p in reader.pages)
            videos.setdefault(u, {})["transcriptPdf"] = pdf.name
            videos[u]["transcriptText"] = transcript
    return videos


def load_unit_passage_text(unit_num: int, part: str) -> str:
    """Load ONLY verified reading passage pages (excluding Before You Read rubrics & Vocab Practice)."""
    ocr_dir = REPO_ROOT / ".local" / "authoring" / "reading-explorer-1" / "ocr"
    if not ocr_dir.is_dir():
        return ""
    pages = UNIT_META[unit_num][f"passagePages{part}"]
    chunks: list[str] = []
    for p in pages:
        f = ocr_dir / f"page-{int(p) - 1:03d}.json"
        if f.is_file():
            blocks = json.loads(f.read_text(encoding="utf-8"))
            for b in blocks:
                line = b.get("text", "").strip()
                # Filter out page footers and ALL-CAPS section/rubric headers
                if re.match(r"^(?:\d+\s+Unit\s+\d+[AB]|Unit\s+\d+[AB]\s+\d+)$", line, re.I):
                    continue
                if line.isupper() and len(line) > 3:
                    continue
                chunks.append(line)
    text = " ".join(chunks)
    # Strip publisher brand credit if present
    return re.sub(r"\bNational\s+Geographic\b", "", text, flags=re.I)


def build_cumulative_index(downloads_dir: Path) -> dict:
    vocab_by_unit = parse_vocab_by_unit(downloads_dir)
    overviews = parse_key_overviews(downloads_dir)
    videos = parse_video_assets(downloads_dir)
    book_pdf = (
        downloads_dir
        / "Reading Explorer 1 (Third Edition) (Paul Macintyre, David Bohlke).pdf"
    )
    total_book_pages = len(PdfReader(str(book_pdf)).pages) if book_pdf.is_file() else 176

    ordered_codes = [f"{u}{part}" for u in range(1, 13) for part in ("A", "B")]
    code_order = {code: idx for idx, code in enumerate(ordered_codes)}
    passage_corpus: dict[str, str] = {}
    for code in ordered_codes:
        u = int(code[:-1])
        part = code[-1]
        ocr_text = load_unit_passage_text(u, part)
        summary_text = overviews.get(code, {}).get("summaryBrief", "")
        video_text = videos.get(u, {}).get("transcriptText", "") if part == "B" else ""
        passage_corpus[code] = f"{ocr_text} {summary_text} {video_text}"

    lemma_regex_cache: dict[str, re.Pattern[str]] = {}
    word_future_map: dict[str, list[str]] = {}

    for idx, code in enumerate(ordered_codes):
        for item in vocab_by_unit.get(code, []):
            lemma = item["lemma"].lower()
            rx = lemma_regex_cache.setdefault(lemma, build_lemma_regex(lemma))
            reappearances: list[str] = []
            for later_code in ordered_codes[idx + 1 :]:
                if rx.search(passage_corpus[later_code]):
                    reappearances.append(later_code)
            word_future_map[f"{code}:{lemma}"] = reappearances

    seen_words: dict[str, str] = {}
    units_out: list[dict] = []

    for cur_idx, code in enumerate(ordered_codes):
        u = int(code[:-1])
        part = code[-1]
        meta = UNIT_META[u]
        ov = overviews.get(code, {})
        vid = videos.get(u, {})

        raw_triggers: list[tuple[int, str, str]] = []
        for prev_lemma, origin_unit in seen_words.items():
            rx = lemma_regex_cache[prev_lemma]
            if rx.search(passage_corpus[code]):
                distance = cur_idx - code_order[origin_unit]
                # Prefer optimal recent-to-medium spacing (1..8 readings back) so late units aren't starved by Unit 1
                spacing_priority = abs(distance - 4)
                raw_triggers.append((spacing_priority, prev_lemma, origin_unit))

        raw_triggers.sort(key=lambda t: (t[0], -code_order[t[2]]))
        prior_reencounters = [
            {"lemma": lemma, "firstTaughtIn": orig}
            for _, lemma, orig in raw_triggers[:8]
        ]

        unit_vocab_out = []
        for item in vocab_by_unit.get(code, []):
            lemma = item["lemma"]
            key = lemma.lower()
            future_units = word_future_map.get(f"{code}:{key}", [])
            unit_vocab_out.append(
                {
                    "lemma": lemma,
                    "cefr": item["cefr"],
                    "futureUnits": future_units[:8],
                    "futureCount": len(future_units),
                }
            )
            seen_words.setdefault(key, code)

        units_out.append(
            {
                "unitCode": code,
                "unitNumber": u,
                "unitTheme": meta["theme"],
                "openerPage": meta["openerPage"],
                "readingTitle": ov.get("readingTitle", f"Reading {code}"),
                "readingSkill": meta[f"skill{part}"],
                "bookPages": meta[f"pages{part}"],
                "passagePages": meta[f"passagePages{part}"],
                "audioFile": f"Unit {u} Reading {code}.mp3",
                "videoTitle": vid.get("videoTitle") if part == "B" else None,
                "videoFile": vid.get("videoFile") if part == "B" else None,
                "videoPages": meta["videoPages"] if part == "B" else [],
                "targetVocabulary": unit_vocab_out,
                "episodicRecallTriggers": prior_reencounters,
            }
        )

    return {
        "schemaVersion": "1.1.0",
        "bookId": "reading-explorer-1",
        "bookTitle": "Reading Explorer 1 (Third Edition)",
        "isbn": "9780357116258",
        "totalPages": total_book_pages,
        "totalReadings": len(units_out),
        "totalTargetWords": sum(len(u["targetVocabulary"]) for u in units_out),
        "units": units_out,
    }


def render_teacher_preview_md(pack: dict) -> str:
    lines = [
        f"# Hồ sơ Duyệt Chuyên môn — Unit {pack['unitCode']}: {pack['unitTitle']}",
        "",
        f"- **CEFR mục tiêu:** `{pack['cefrTarget']}`",
        f"- **Số đoạn văn:** {len(pack['passage']['paragraphs'])}",
        f"- **Số từ vựng gắn kịch bản:** {len(pack['lexicalBlueprint'])}",
        f"- **Số câu chẩn đoán đọc hiểu:** {len(pack['questionDiagnostics'])}/5",
        f"- **Số bài hướng dẫn điền/chọn từ:** {len(pack['vocabPracticeGuides'])}",
    ]
    directives = pack.get("unitTutorDirectives")
    if directives:
        lines.extend(
            [
                "",
                "## 0. Chỉ dẫn Tất định của Auditor cho Tutor (`unitTutorDirectives`)",
                f"- **Trọng tâm Reading Skill của sách:** {directives['bookSkillFocus']}",
                f"- **Cấu trúc lập luận bài đọc:** {directives['passageStructureNote']}",
                f"- **Rào chắn khi gọi AI (`aiSystemGuardNote`):** {directives['aiSystemGuardNote']}",
            ]
        )
        for rule_vi in directives.get("deterministicRulesSummaryVi", []):
            lines.append(f"  - Luật tất định: {rule_vi}")

    lines.extend(
        [
            "",
            "## 1. Kích hoạt Mô hình Tinh thần (Before & During Reading)",
            f"- **Quan sát ảnh mở đầu (Trang {pack['passageMentalHooks']['openingImagePrompt']['pageNumber']}):** {pack['passageMentalHooks']['openingImagePrompt']['observationCueVi']}",
            f"- **Câu hỏi dự đoán:** {pack['passageMentalHooks']['openingImagePrompt']['predictionQuestionVi']}",
        ]
    )
    for hyp in pack["passageMentalHooks"]["openingImagePrompt"]["quickHypotheses"]:
        lines.append(f"  - Giả thuyết gợi ý: *{hyp}*")
    for cp in pack["passageMentalHooks"]["paragraphCheckpoints"]:
        lines.append(
            f"- **Điểm dừng dựng phim sau đoạn [{cp['afterParagraph']}] ({cp['maxDurationSec']}s):** {cp['imaginationPromptVi']}"
        )

    lines.extend(["", "## 2. Hộp số Từ vựng (Lexical Blueprint — Đầy đủ trường)", ""])
    for item in pack["lexicalBlueprint"]:
        lines.append(
            f"### `{item['surfaceForm']}` (`lemma: {item['lemma']}` · Đoạn `[{item['paragraph']}]` · `{item['gearTier']}`)"
        )
        lines.append(f"- **Simple English (A1–A2):** {item['simpleEnglish']}")
        lines.append(f"- **Nghĩa ngữ cảnh (`senseVi`):** {item['senseVi']}")
        lines.append(f"- **Hình ảnh giác quan:** {item['imageryCueVi']}")
        if item.get("clueQuoteExact"):
            lines.append(f"- **Manh mối tô sáng:** `\"{item['clueQuoteExact']}\"`")
            lines.append(f"- **Câu hỏi dẫn đường:** {item.get('discoveryQuestionVi', '')}")
            for idx, opt in enumerate(item.get("quickGuessOptions", [])):
                mark = "✓ ĐÚNG" if opt["isCorrect"] else f"✗ Nhiễu ({opt.get('bridgeFeedbackVi', '')})"
                lines.append(f"  - [{idx}] {opt['label']} — {mark}")
            lines.append(f"- **Gợi ý cứu trợ thái độ (`seriousnessFallbackHintVi`):** {item.get('seriousnessFallbackHintVi', '')}")
        if item.get("mnemonicReclickVi"):
            lines.append(f"- **Mẹo ghim trí nhớ Cấp 3B:** {item['mnemonicReclickVi']}")
        for pe in item.get("priorEncounters", []):
            lines.append(f"- **Cầu ký ức Cấp 3A (từ Unit {pe['unitCode']}):** {pe['episodicStoryCueVi']}")
        t_notes = item.get("tutorNotes") or {}
        for l1 in t_notes.get("l1InterferenceRules", []):
            lines.append(
                f"- **Luật bắt lỗi L1 tất định (`/{l1['pattern']}/i`):** {l1['diagnosticVi']} *(Mẫu đúng: `{l1['correctionExampleEn']}`)*"
            )
        lines.append("")

    lines.extend(["## 3. Giải phẫu Đầy đủ Câu hỏi Đọc hiểu (`questionDiagnostics`)", ""])
    for q in pack["questionDiagnostics"]:
        lines.append(
            f"### {q['questionId']} (`{q['skillType']}` · Đoạn `[{q['evidenceParagraph']}]` · Trang {q['pageNumber']})"
        )
        lines.append(f"- **Đề bài:** {q['promptEn']}")
        lines.append(f"- **Trích dẫn bằng chứng:** `\"{q['evidenceQuoteExact']}\"`")
        lines.append(f"- **Gợi mở Socratic Bước 1:** {q['socraticStep1Vi']}")
        q_notes = q.get("tutorNotes") or {}
        if q_notes.get("step2DeterministicRescueVi"):
            lines.append(f"- **Cứu trợ Tất định Bước 2:** {q_notes['step2DeterministicRescueVi']}")
        ai_spec = q_notes.get("aiRemediationSpec")
        if isinstance(ai_spec, dict):
            lines.append(
                f"- **Khung sinh câu song song AI-2:** `trap={ai_spec['targetTrapType']}`, `ceiling={ai_spec['lexicalCeiling']}`, `options={ai_spec['optionCount']}` — {ai_spec['parallelTopicSeed']}"
            )
        for key, label in q["options"].items():
            trap = q["choiceTraps"][key]
            detail = trap.get("explanationVi") if trap["trapType"] == "CORRECT" else trap.get("coachingVi")
            lines.append(f"  - **{key}.** {label} → **`[{trap['trapType']}]`** {detail}")
        lines.append("")

    lines.extend(["## 4. Hướng dẫn Bài tập Từ vựng (`vocabPracticeGuides`)", ""])
    for vp in pack["vocabPracticeGuides"]:
        lines.append(f"- **{vp['itemId']} (`target: {vp['targetLemma']}`, bank={vp['wordBank']}):** {vp['sentenceWithBlankEn']}")
        lines.append(f"  - *Bước 1 (Ngữ pháp):* {vp['grammarSlotHintVi']}")
        lines.append(f"  - *Bước 2 (Ngữ nghĩa):* {vp['meaningBridgeVi']}")

    lines.extend(["", "## 5. Ứng viên 3 Mảnh ghép Vàng cuối bài (`endOfLessonGoldenCandidates`)", ""])
    for gc in pack["endOfLessonGoldenCandidates"]:
        lines.append(
            f"- **`{gc['lemmaOrSkill']}`** (`kind={gc.get('kind', 'vocab')}`, `futureCount={gc.get('futureUnitsCount', 0)}`): {gc['transferMiniPromptVi']}"
        )
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Compile RE1 cumulative pedagogy index.")
    parser.add_argument(
        "--downloads",
        default=os.environ.get("RE1_DOWNLOADS_DIR", str(DEFAULT_DOWNLOADS)),
        help="Path to D:\\Downloads\\Reading Explorer 3ed 1",
    )
    args = parser.parse_args()

    downloads_dir = Path(args.downloads)
    out_index = DEMO_ROOT / "src" / "data" / "book_cumulative_index.json"
    out_index.parent.mkdir(parents=True, exist_ok=True)

    if downloads_dir.is_dir():
        cumulative = build_cumulative_index(downloads_dir)
        out_index.write_text(
            json.dumps(cumulative, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print(
            f"COMPILED {out_index.relative_to(REPO_ROOT)}: "
            f"{cumulative['totalReadings']} readings, "
            f"{cumulative['totalTargetWords']} target words, "
            f"{cumulative['totalPages']} source pages."
        )
    else:
        cumulative = json.loads(out_index.read_text(encoding="utf-8"))

    packs_dir = DEMO_ROOT / "pedagogy-packs"
    preview_dir = REPO_ROOT / ".local" / "pedagogy-demo" / "pedagogy-preview"
    if packs_dir.is_dir():
        pack_files = sorted(packs_dir.glob("*.v1.pedagogy.json"))
        if pack_files:
            preview_dir.mkdir(parents=True, exist_ok=True)
            schema = json.loads(
                (DEMO_ROOT / "schemas" / "pedagogy.schema.json").read_text(
                    encoding="utf-8"
                )
            )
            for pf in pack_files:
                pack = json.loads(pf.read_text(encoding="utf-8"))
                issues = audit_pedagogy_dict(pack, schema, cumulative)
                if issues:
                    raise ValueError(f"Critic Gate failed on {pf.name}: {issues}")
                md_path = preview_dir / f"unit-{pack['unitCode']}.md"
                md_path.write_text(render_teacher_preview_md(pack), encoding="utf-8")
                print(
                    f"AUDITED & PREVIEWED {pf.name} -> .local/pedagogy-demo/pedagogy-preview/{md_path.name}"
                )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
