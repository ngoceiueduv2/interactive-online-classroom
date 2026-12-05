"""Scaffold and audit versioned private Tutor assets using stable book IDs."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from check_project import load, require, validator


MAX_TUTOR_ASSET_BYTES = 256 * 1024


def definitions(manifest_path: Path) -> tuple[dict, dict]:
    manifest = load(manifest_path)
    validator("lesson-manifest.schema.json").validate(manifest)
    pages = {}
    for page in manifest["pages"]:
        metadata = load(manifest_path.parent / page["metadata"])
        require(metadata["pageId"] == page["id"] and metadata["lessonId"] == manifest["lessonId"] and
                metadata["version"] == manifest["version"], "page/manifest mismatch")
        pages[page["id"]] = metadata
    return manifest, pages


def audit_tutor(manifest_path: Path, rubric_path: Path, corpus_path: Path, tutor_path: Path) -> dict:
    manifest, pages = definitions(manifest_path)
    paths = (rubric_path, corpus_path, tutor_path)
    require(all(not path.resolve().is_relative_to(manifest_path.parent.resolve()) for path in paths),
            "Tutor assets and rubric must be private")
    for path in (corpus_path, tutor_path):
        require(path.stat().st_size <= MAX_TUTOR_ASSET_BYTES, f"Tutor asset exceeds the server size limit: {path.name}")
    rubric, corpus, tutor = (load(path) for path in paths)
    validator("page-corpus.schema.json").validate(corpus)
    validator("private-tutor.schema.json").validate(tutor)
    for asset in (rubric, corpus, tutor):
        require(all(asset.get(key) == manifest[key] for key in ("lessonId", "version")), "Tutor/rubric version mismatch")
    keyed = {item["fieldId"] for item in rubric["items"]}
    require(set(corpus["pages"]) <= set(pages), "unknown corpus page")
    require(set(tutor["pages"]) <= set(corpus["pages"]), "tutor page missing its reading context")
    entries = 0
    for page in corpus["pages"].values():
        for part in ("vocabulary", "grammar"):
            ids = [item["id"] for item in page[part]]
            require(len(ids) == len(set(ids)), "duplicate Tutor example identifier")
            entries += len(ids)
    exercises = 0
    guided_exercises = 0
    transfers = 0
    for page_id, items in tutor["pages"].items():
        scopes = {item["id"]: set(item["fieldIds"]) for item in pages[page_id].get("exercises", [])}
        for exercise_id, item in items.items():
            fields = set(item["fieldIds"])
            require(fields == scopes.get(exercise_id) and fields <= keyed,
                    f"Tutor exercise fields or rubric mismatch: {page_id}/{exercise_id}")
            transfer = item.get("transfer")
            if transfer:
                require(transfer["answerIndex"] < len(transfer["options"]), "invalid transfer answer index")
                transfers += 1
            exercises += 1
            guided_exercises += bool(item.get("hintVi") and item.get("explanationVi"))
    return {
        "pages": len(corpus["pages"]), "examples": entries, "exercises": exercises,
        "guidedExercises": guided_exercises, "transfers": transfers,
        "pagesWithExamples": sum(bool(page["vocabulary"] or page["grammar"]) for page in corpus["pages"].values()),
    }


def scaffold(manifest_path: Path, rubric_path: Path, output: Path, start: int, end: int | None) -> tuple[Path, Path]:
    manifest, pages = definitions(manifest_path)
    require(1 <= start <= (end or len(pages)) <= len(pages), "invalid page interval")
    selected = list(pages)[start - 1:end]
    rubric = load(rubric_path)
    require(all(rubric.get(key) == manifest[key] for key in ("lessonId", "version")), "rubric version mismatch")
    keyed = {item["fieldId"] for item in rubric["items"]}
    corpus = {}
    tutor = {}
    for page_id in selected:
        corpus[page_id] = {"goalVi": "Xác định yêu cầu của trang và chọn một câu để tự luyện.",
                           "readingEn": "", "vocabulary": [], "grammar": []}
        authored = {item["id"]: {"fieldIds": item["fieldIds"], "skill": item["label"][:80]}
                    for item in pages[page_id].get("exercises", []) if set(item["fieldIds"]) <= keyed}
        if authored:
            tutor[page_id] = authored
    scope = output / manifest["lessonId"]
    require(not scope.resolve().is_relative_to(manifest_path.parent.resolve()), "use a private output directory")
    corpus_path = scope / f"v{manifest['version']}.corpus.json"
    tutor_path = scope / f"v{manifest['version']}.tutor.json"
    require(not corpus_path.exists() and not tutor_path.exists(), "Tutor assets already exist")
    scope.mkdir(parents=True, exist_ok=True)
    envelope = {"schemaVersion": 1, "lessonId": manifest["lessonId"], "version": manifest["version"]}
    for path, pages_map in ((corpus_path, corpus), (tutor_path, tutor)):
        with path.open("x", encoding="utf-8") as stream:
            json.dump({**envelope, "pages": pages_map}, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
    return corpus_path, tutor_path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--rubric", type=Path, required=True)
    parser.add_argument("--corpus", type=Path)
    parser.add_argument("--tutor", type=Path)
    parser.add_argument("--scaffold", type=Path)
    parser.add_argument("--from-page", type=int, default=1)
    parser.add_argument("--to-page", type=int)
    args = parser.parse_args()
    if args.scaffold:
        corpus, tutor = scaffold(args.manifest, args.rubric, args.scaffold, args.from_page, args.to_page)
    elif args.corpus and args.tutor:
        corpus, tutor = args.corpus, args.tutor
    else:
        parser.error("provide --scaffold or both --corpus and --tutor")
    print(json.dumps(audit_tutor(args.manifest, args.rubric, corpus, tutor), indent=2))


if __name__ == "__main__":
    main()
