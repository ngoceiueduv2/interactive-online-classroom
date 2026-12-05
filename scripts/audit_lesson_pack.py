"""Validate a book package and show exercise coverage without learner data or answer keys."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from check_project import load, require, validate_package
from grade_lesson import grade


def audit(manifest_path: Path, rubric_path: Path | None = None) -> dict:
    manifest = load(manifest_path)
    if rubric_path is None:
        validate_package(manifest_path)
        keyed = set()
    else:
        # Validate the key through the same comparator using empty page snapshots.
        identity = {"id": manifest["lessonId"], "version": manifest["version"]}
        snapshots = [{"lesson": identity, "pageId": page["id"], "nextAfter": None,
                      "workspaceRevision": 0, "objects": []} for page in manifest["pages"]]
        checked = grade(manifest_path, load(rubric_path), snapshots)
        keyed = {item["fieldId"] for item in checked["items"]}

    def counts(items):
        tracks = {clip["file"] for page, _ in items for clip in page.get("audio", [])}
        videos = {clip["file"] for page, _ in items for clip in page.get("video", [])}
        return {"pages": len(items), "tracks": len(tracks), "videos": len(videos),
                "printedMarkers": sum(len(clip.get("markers", [])) for page, _ in items for clip in page.get("audio", [])),
                "interactivePages": sum(bool(md["fields"]) for _, md in items),
                "fields": sum(len(md["fields"]) for _, md in items),
                "exerciseChecks": sum(len(md.get("exercises", [])) for _, md in items)}

    definitions = [(page, load(manifest_path.parent / page["metadata"])) for page in manifest["pages"]]
    groups = {}
    starts = {section["pageId"]: section["id"] for section in manifest.get("sections", [])}
    expected_hints = set()
    section = None
    for page, metadata in definitions:
        section = starts.get(page["id"], section)
        groups.setdefault(section, []).append((page, metadata))
        for exercise in metadata.get("exercises", []):
            require(set(exercise["fieldIds"]) <= keyed, f"private rubric does not cover exercise {exercise['id']}")
            if exercise.get("hasStudyHint"):
                expected_hints.add((page["id"], exercise["id"]))
    hints_path = rubric_path.with_suffix(".hints.json") if rubric_path else None
    actual_hints = set()
    if hints_path and hints_path.is_file():
        hints = load(hints_path)
        require(isinstance(hints, dict), "expected study hints keyed by page")
        for page_id, exercises in hints.items():
            require(isinstance(exercises, dict), "expected study hints keyed by exercise")
            for exercise_id, item in exercises.items():
                require(isinstance(item, dict) and set(item) == {"vi", "en"} and
                        all(isinstance(value, str) and value.strip() and len(value) <= 480 for value in item.values()),
                        "expected short bilingual study hint")
                actual_hints.add((page_id, exercise_id))
    require(actual_hints == expected_hints, "private study hints do not match the published exercise flags")
    return {"lessonId": manifest["lessonId"], "version": manifest["version"], **counts(definitions),
            "rubricItems": len(keyed), "studyHints": len(actual_hints), "sections": [
                {"id": section, **counts(items)} for section, items in groups.items() if section is not None
            ]}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--rubric", type=Path)
    args = parser.parse_args()
    print(json.dumps(audit(args.manifest, args.rubric), indent=2))


if __name__ == "__main__":
    main()
