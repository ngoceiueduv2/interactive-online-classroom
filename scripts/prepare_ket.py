"""Prepare versioned classroom pages and verified audio positions from a local KET export."""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from shutil import copyfile
from tempfile import TemporaryDirectory

from check_project import load, require, validate_package
from pack_lesson import book_sections, write_json

TRACK = re.compile(r"COMPLETE_KFS_SB_(\d{3})\.mp3", re.IGNORECASE)


def source_annotations(source: Path) -> list:
    text = (source / "meta/config.js").read_text(encoding="utf-8-sig")
    start = re.search(r"\bpageEditor\s*=\s*", text)
    require(start is not None, "missing KET pageEditor data")
    # The export uses JavaScript-only escapes such as \: in type names.
    value = re.sub(r'\\(?!["\\/bfnrtu])', lambda _: "\\\\", text[start.end():])
    return json.JSONDecoder().raw_decode(value)[0]["pageAnnos"]


def audio_for_page(annotations: list) -> list[dict]:
    clips: dict[str, dict] = {}
    for annotation in annotations:
        if annotation.get("className") != "StandardAudioPlayer":
            continue
        song = annotation["componentData"]["songs"]["song"]
        match = TRACK.fullmatch(song["url"].rsplit("/", 1)[-1])
        require(match is not None, "invalid local KET audio reference")
        number = match[1]
        clip_id = f"track-{number}"
        require(clip_id not in clips, "duplicate track on a KET page")
        clips[clip_id] = {"id": clip_id, "label": f"Track {number}", "file": f"COMPLETE_KFS_SB_{number}.mp3"}
    return list(clips.values())


def prepare(args: argparse.Namespace) -> tuple[int, int, int]:
    annotations = source_annotations(args.source)
    last = args.last or len(annotations)
    require(1 <= args.first <= last <= len(annotations), "select a valid source page range")
    require(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,99}", args.lesson_id) is not None, "invalid lesson ID")
    require(0 < args.version <= 2_147_483_647, "invalid lesson version")
    target = args.output / args.lesson_id / f"v{args.version}"
    require(not target.exists(), "lesson version already exists")
    target.parent.mkdir(parents=True, exist_ok=True)
    manifest = {"schemaVersion": 1, "lessonId": args.lesson_id, "version": args.version, "title": args.title, "pages": []}
    layouts = {}
    book = load(args.layout) if args.layout else {}
    if book:
        for entry in book["pages"]:
            number = entry["sourcePage"]
            require(type(number) is int and 1 <= number <= len(annotations) and number not in layouts,
                    "layout page numbers must be valid and unique")
            layouts[number] = entry
    page_tracks = [audio_for_page(items) for items in annotations]
    audio_index = {clip["id"]: clip for clips in page_tracks for clip in clips}
    source_index = {}
    if args.exercise_package:
        validate_package(args.exercise_package / "manifest.json")
        source_index = {page["id"]: page for page in load(args.exercise_package / "manifest.json")["pages"]}
    tracks: set[str] = set()
    with TemporaryDirectory(prefix=".ket-", dir=target.parent) as temporary:
        folder = Path(temporary) / args.lesson_id / target.name
        folder.mkdir(parents=True)
        for number in range(args.first, last + 1):
            page_id = f"p{number:03d}"
            metadata_name = f"{page_id}.json"
            base = source_index.get(page_id, {})
            layout = layouts.get(number, {})
            page = {"id": page_id, "metadata": metadata_name, "label": base.get("label", str(number - 1) if number > 1 else "Bìa")}
            if args.pdf:
                require("pdf" in base, f"no source PDF for {page_id}")
                page["pdf"] = f"{page_id}.pdf"
                copyfile(args.exercise_package / base["pdf"], folder / page["pdf"])
            else:
                page["image"] = f"{page_id}.jpg"
                copyfile(args.source / "pages" / f"{number}.jpg", folder / page["image"])
            markers = layout.get("audioMarkers")
            if markers is None:
                clips = page_tracks[number - 1]
            else:
                require(isinstance(markers, dict) and all(clip_id in audio_index for clip_id in markers),
                        f"unknown track in the verified layout for {page_id}")
                clips = [{**audio_index[clip_id], "markers": locations} for clip_id, locations in markers.items()]
            if clips:
                page["audio"] = clips
                for clip in clips:
                    name = clip["file"]
                    if name not in tracks:
                        copyfile(args.source / "audio" / name, folder / name)
                        tracks.add(name)
            manifest["pages"].append(page)
            existing = load(args.exercise_package / base["metadata"]) if base else {"fields": []}
            fields = {field["id"]: field for field in existing["fields"]}
            patches = layout.get("fields", [])
            require(len({field["id"] for field in patches}) == len(patches), f"duplicate field overrides: {page_id}")
            fields.update((field["id"], field) for field in patches)
            metadata = {"schemaVersion": 1, "lessonId": args.lesson_id, "version": args.version,
                        "pageId": page_id, "fields": list(fields.values())}
            if "exercises" in layout or "exercises" in existing:
                metadata["exercises"] = layout.get("exercises", existing.get("exercises"))
            write_json(folder / metadata_name, metadata)
        sections = book_sections(book, {page["id"] for page in manifest["pages"]}, allow_partial=args.first != 1 or last != len(annotations))
        if sections:
            manifest["sections"] = sections
        write_json(folder / "manifest.json", manifest)
        pages, fields = validate_package(folder / "manifest.json")
        folder.rename(target)
    return pages, len(tracks), fields


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--lesson-id", required=True)
    parser.add_argument("--title", required=True)
    parser.add_argument("--version", type=int, default=1)
    parser.add_argument("--first", type=int, default=1)
    parser.add_argument("--last", type=int)
    parser.add_argument("--exercise-package", type=Path)
    parser.add_argument("--layout", type=Path, help="reviewed page geometry, audio markers and exercise fields")
    parser.add_argument("--pdf", action="store_true", help="reuse the existing single-page PDFs")
    pages, tracks, fields = prepare(parser.parse_args())
    print(f"Prepared {pages} original pages, {tracks} audio tracks, and {fields} interaction fields.")


if __name__ == "__main__":
    main()
