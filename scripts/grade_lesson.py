"""Check saved responses with a private rubric after a learner finishes."""
from __future__ import annotations

import argparse
import json
import re
import unicodedata
from decimal import Decimal, InvalidOperation
from pathlib import Path

from check_project import load, require, validate_package


def normalized_text(value: str) -> str:
    text = unicodedata.normalize("NFKC", value).casefold().replace("’", "'")
    return " ".join(text.split()).rstrip(".!?").rstrip()


def number(value: str) -> Decimal | None:
    try:
        result = Decimal(value.strip().replace(",", "."))
        return result if result.is_finite() else None
    except InvalidOperation:
        return None


def accepted(kind: str, value: object, expected: list) -> bool:
    if kind == "multiple-choice":
        return isinstance(value, list) and all(isinstance(item, str) for item in value) and \
            len(value) == len(set(value)) and any(set(value) == set(option) for option in expected)
    if not isinstance(value, str):
        return False
    if kind == "number":
        actual = number(value)
        return actual is not None and any(actual == number(answer) for answer in expected)
    if kind == "text":
        return any(normalized_text(value) == normalized_text(answer) for answer in expected)
    return value in expected


def text_aliases(groups: list) -> dict[str, int]:
    require(isinstance(groups, list) and 1 <= len(groups) <= 20, "invalid text answer groups")
    aliases = {}
    for index, alternatives in enumerate(groups):
        require(isinstance(alternatives, list) and bool(alternatives), "missing text answer aliases")
        for alternative in alternatives:
            require(isinstance(alternative, str), "expected a text answer alias")
            alias = normalized_text(alternative)
            require(bool(alias) and alias not in aliases, "empty or duplicate text answer alias")
            aliases[alias] = index
    return aliases


def accepted_text_groups(value: object, count: int, aliases: dict[str, int]) -> bool:
    if not isinstance(value, str):
        return False
    parts = [part for part in re.split(r"[,;/\r\n]", unicodedata.normalize("NFKC", value)) if part.strip()]
    if len(parts) == 1 and count > 1:
        letters = parts[0].split()
        if all(len(normalized_text(letter)) == 1 for letter in letters):
            parts = letters
    matched = {aliases.get(normalized_text(part)) for part in parts}
    return len(parts) == len(matched) == count and None not in matched


def grade(manifest_path: Path, rubric: dict, snapshots: list[dict]) -> dict:
    validate_package(manifest_path)
    manifest = load(manifest_path)
    identity = (manifest["lessonId"], manifest["version"])
    require((rubric["lessonId"], rubric["version"]) == identity, "rubric version differs from the package")
    fields = {}
    for entry in manifest["pages"]:
        for field in load(manifest_path.parent / entry["metadata"])["fields"]:
            fields[field["id"]] = (entry["id"], field)

    answers = {}
    loaded_pages = set()
    revision = None
    for snapshot in snapshots:
        reference, page = snapshot["lesson"], snapshot["pageId"]
        require((reference["id"], reference["version"]) == identity, "snapshot version differs from the package")
        require(snapshot["nextAfter"] is None and page not in loaded_pages,
                "supply one complete snapshot per page")
        current_revision = snapshot["workspaceRevision"]
        require(type(current_revision) is int and (revision is None or revision == current_revision),
                "the workspace changed during export; read the snapshots again")
        revision = current_revision
        loaded_pages.add(page)
        for obj in snapshot["objects"]:
            if obj["kind"] == "responses" and not obj.get("deleted"):
                require(obj["id"] in fields and fields[obj["id"]][0] == page and obj["id"] not in answers,
                        "duplicate response or response belongs to another page")
                answers[obj["id"]] = obj["payload"]["value"]

    totals = {"objectivePoints": 0, "objectiveMaximum": 0, "manualMaximum": 0}
    results = []
    seen = set()
    for item in rubric["items"]:
        field_id, points = item["fieldId"], item["points"]
        require(field_id in fields and field_id not in seen, "missing or duplicate rubric field ID")
        require(type(points) is int and 1 <= points <= 1000, "rubric points must be between 1 and 1000")
        page, field = fields[field_id]
        require(page in loaded_pages, f"missing snapshot for {page}")
        seen.add(field_id)
        value = answers.get(field_id)
        result = {"fieldId": field_id, "questionId": field["questionId"], "maximum": points}
        if "criteria" in item:
            criteria = item["criteria"]
            require("accepted" not in item and "acceptedTextGroups" not in item and
                    isinstance(criteria, list) and bool(criteria) and
                    all(type(c["points"]) is int and 1 <= c["points"] <= 1000 and
                        isinstance(c["label"], str) and c["label"].strip() for c in criteria) and
                    sum(c["points"] for c in criteria) == points, "manual criteria must account for all points")
            totals["manualMaximum"] += points
            result.update(status="manual", criteria=criteria)
            results.append(result)
            continue
        if "acceptedTextGroups" in item:
            require(field["type"] == "text" and "accepted" not in item, "expected a grouped text answer")
            groups = item["acceptedTextGroups"]
            aliases = text_aliases(groups)
            matcher = accepted_text_groups(value, len(groups), aliases)
        else:
            kind, expected = field["type"], item["accepted"]
            require(kind in ("text", "number", "single-choice", "multiple-choice") and
                    isinstance(expected, list) and bool(expected), "expected objective answers")
            if kind == "multiple-choice":
                valid_ids = {option["id"] for option in field["options"]}
                require(all(isinstance(choice, list) and bool(choice) and all(isinstance(key, str) for key in choice)
                            and len(choice) == len(set(choice)) and set(choice) <= valid_ids for choice in expected),
                        "invalid multiple-choice answer key")
            else:
                require(all(isinstance(answer, str) and normalized_text(answer) for answer in expected), "invalid answer key")
                if kind == "single-choice":
                    require(set(expected) <= {option["id"] for option in field["options"]}, "invalid choice answer key")
                if kind == "number":
                    require(all(number(answer) is not None for answer in expected), "invalid number answer key")
            matcher = accepted(kind, value, expected)
        points_earned = points if matcher else 0
        unanswered = value is None or value == [] or isinstance(value, str) and not value.strip()
        totals["objectivePoints"] += points_earned
        totals["objectiveMaximum"] += points
        result.update(status="unanswered" if unanswered else "correct" if points_earned else "incorrect",
                      points=points_earned)
        results.append(result)
    return {"lessonId": identity[0], "version": identity[1], **totals, "items": results}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--rubric", type=Path, required=True)
    parser.add_argument("--snapshots", type=Path, required=True, help="JSON array of complete page snapshots from one workspace")
    args = parser.parse_args()
    result = grade(args.manifest, load(args.rubric), load(args.snapshots))
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
