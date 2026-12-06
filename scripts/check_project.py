#!/usr/bin/env python3
"""Validate the agent bootstrap package without app infrastructure."""
from __future__ import annotations

import copy
import json
import re
from pathlib import Path
from urllib.parse import unquote
from xml.etree import ElementTree

from jsonschema import Draft202012Validator, FormatChecker
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent.parent
SCHEMAS = ROOT / "contracts/schemas"
EXAMPLES = ROOT / "contracts/examples"


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def validator(filename: str) -> Draft202012Validator:
    schema = load(SCHEMAS / filename)
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema, format_checker=FormatChecker())


def rect_fits(region: dict) -> bool:
    epsilon = 1e-9
    return (
        region["x"] + region["width"] <= 1 + epsilon
        and region["y"] + region["height"] <= 1 + epsilon
    )


def validate_package(manifest_path: Path) -> tuple[int, int]:
    mv = validator("lesson-manifest.schema.json")
    pv = validator("page-metadata.schema.json")
    manifest = load(manifest_path)
    mv.validate(manifest)
    require(manifest_path.parent.name == f"v{manifest['version']}", "version directory mismatch")
    require(manifest_path.parent.parent.name == manifest["lessonId"], "lesson directory mismatch")
    page_order = {page["id"]: index for index, page in enumerate(manifest["pages"])}
    section_ids: set[str] = set()
    previous = -1
    for section in manifest.get("sections", []):
        index = page_order.get(section["pageId"], -1)
        require(section["id"] not in section_ids and index > previous, "sections must reference distinct pages in book order")
        section_ids.add(section["id"])
        previous = index
    page_ids: set[str] = set()
    field_ids: set[str] = set()
    asset_paths: set[str] = set()
    metadata_paths: set[str] = set()
    for page in manifest["pages"]:
        require(page["id"] not in page_ids, "duplicate page id")
        asset_name = page.get("pdf") or page["image"]
        require(asset_name not in asset_paths, "duplicate page asset path")
        require(page["metadata"] not in metadata_paths, "duplicate metadata path")
        page_ids.add(page["id"])
        asset_paths.add(asset_name)
        metadata_paths.add(page["metadata"])
        audio_ids: set[str] = set()
        for clip in page.get("audio", []):
            require(clip["id"] not in audio_ids, "duplicate audio ID")
            require("region" not in clip or rect_fits(clip["region"]), f"audio out of page: {clip['id']}")
            require(all(rect_fits(marker["region"]) for marker in clip.get("markers", [])),
                    f"audio marker out of page: {clip['id']}")
            audio_file = manifest_path.parent / clip["file"]
            require(audio_file.is_file() and audio_file.stat().st_size > 0, f"missing audio file: {clip['file']}")
            audio_ids.add(clip["id"])
        video_ids: set[str] = set()
        for clip in page.get("video", []):
            require(clip["id"] not in video_ids, "duplicate video ID")
            video_file = manifest_path.parent / clip["file"]
            require(video_file.is_file() and video_file.stat().st_size >= 12, f"missing video file: {clip['file']}")
            with video_file.open("rb") as source:
                require(source.read(12)[4:8] == b"ftyp", f"invalid MP4: {clip['file']}")
            video_ids.add(clip["id"])
        asset = manifest_path.parent / asset_name
        require(asset.is_file() and 0 < asset.stat().st_size <= 16 * 1024 * 1024, f"invalid page asset: {asset_name}")
        if "pdf" in page:
            with asset.open("rb") as source:
                pdf = PdfReader(source, strict=True)
                require(not pdf.is_encrypted and len(pdf.pages) == 1, f"expected one readable PDF page: {asset_name}")
                source_page = pdf.pages[0]
                require(source_page.rotation == 0 and source_page.cropbox.width > 0 and source_page.cropbox.height > 0,
                        f"expected normalized PDF page geometry: {asset_name}")
        elif asset.suffix == ".svg":
            require(ElementTree.parse(asset).getroot().tag == "{http://www.w3.org/2000/svg}svg", f"invalid SVG: {asset_name}")
        else:
            with asset.open("rb") as source:
                header = source.read(12)
            valid_raster = (asset.suffix == ".png" and header.startswith(b"\x89PNG\r\n\x1a\n") or
                            asset.suffix in {".jpeg", ".jpg"} and header.startswith(b"\xff\xd8\xff") or
                            asset.suffix == ".webp" and header[:4] == b"RIFF" and header[8:] == b"WEBP")
            require(valid_raster, f"invalid raster image: {asset_name}")
        md = load(manifest_path.parent / page["metadata"])
        pv.validate(md)
        for key in ("lessonId", "version", "schemaVersion"):
            require(md[key] == manifest[key], f"mismatched {key}")
        require(md["pageId"] == page["id"], "mismatched pageId")
        local_fields = {field["id"] for field in md["fields"] if field["type"] != "ink"}
        exercise_ids: set[str] = set()
        used_fields: set[str] = set()
        for exercise in md.get("exercises", []):
            members = set(exercise["fieldIds"])
            require(exercise["id"] not in exercise_ids and rect_fits(exercise["region"]) and
                    members.issubset(local_fields) and not used_fields.intersection(members),
                    f"invalid exercise layout: {exercise['id']}")
            exercise_ids.add(exercise["id"])
            used_fields.update(members)
        for field in md["fields"]:
            require(field["id"] not in field_ids, f"duplicate field: {field['id']}")
            field_ids.add(field["id"])
            if "region" in field:
                require(rect_fits(field["region"]), f"out of page: {field['id']}")
            if "options" in field:
                option_ids: set[str] = set()
                for opt in field["options"]:
                    require(opt["id"] not in option_ids, "duplicate option ID")
                    option_ids.add(opt["id"])
                    require(rect_fits(opt["region"]), "out of page option")
    return len(page_ids), len(field_ids)


def verify_tasks() -> int:
    queue = load(ROOT / "planning/tasks.json")
    require(queue["schemaVersion"] == 1, "unsupported task schema")
    tasks = queue["tasks"]
    by_id = {task["id"]: task for task in tasks}
    require(len(tasks) == len(by_id), "duplicate task IDs")
    fr_ids = set(re.findall(r"\bFR-\d{2}\b", (ROOT / "docs/product.md").read_text()))
    visited: set[str] = set()
    visiting: set[str] = set()

    def walk(task_id: str) -> None:
        require(task_id in by_id, f"missing task {task_id}")
        require(task_id not in visiting, f"dependency cycle at {task_id}")
        if task_id in visited:
            return
        visiting.add(task_id)
        task = by_id[task_id]
        require(re.fullmatch(r"ILW-\d{3}", task_id) is not None, f"invalid ID {task_id}")
        require(task["status"] in {"planned", "in_progress", "blocked", "completed"}, "bad status")
        require(all(task.get(key) for key in ("title", "gate", "priority", "requirements", "outputs", "acceptance", "verification")), f"incomplete task {task_id}")
        require(set(task["requirements"]) <= fr_ids, f"unknown requirement for {task_id}")
        deps = task["dependsOn"]
        require(len(deps) == len(set(deps)), f"duplicate dependency for {task_id}")
        for dep in deps:
            walk(dep)
            if task["status"] == "completed":
                require(by_id[dep]["status"] == "completed", f"unmet dependency for {task_id}")
        if task["status"] == "completed":
            require(bool(task.get("evidence")), f"missing completion evidence for {task_id}")
        visiting.remove(task_id)
        visited.add(task_id)

    for key in by_id:
        walk(key)
    require(fr_ids <= {req for task in tasks for req in task["requirements"]}, "unmapped requirement")
    return len(visited)


def check_links() -> int:
    count = 0
    for path in sorted(ROOT.rglob("*.md")):
        if any(part in {".git", ".venv", "node_modules", "bin", "obj", "dist"} for part in path.relative_to(ROOT).parts):
            continue
        for target in re.findall(r"\]\(([^)\s]+)\)", path.read_text(encoding="utf-8")):
            if re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", target) or target.startswith("#"):
                continue
            relative = unquote(target.split("#", 1)[0])
            if relative:
                require((path.parent / relative).exists(), f"broken relative link {path.relative_to(ROOT)}: {target}")
                count += 1
    return count


def main() -> None:
    from tutor_corpus import audit_tutor

    required = [
        "README.md", "AGENTS.md", ".github/workflows/bootstrap.yml", ".github/pull_request_template.md",
        ".github/ISSUE_TEMPLATE/agent-task.md", "docs/product.md", "docs/architecture.md", "docs/learning-ux.md",
        "docs/document-contract.md", "docs/state-and-data.md", "docs/realtime-protocol.md",
        "docs/media-recording.md", "docs/deployment.md", "docs/quality-and-testing.md",
        "docs/decisions.md", "docs/implementation-plan.md", "reports/README.md", "reports/000-bootstrap.md",
        "docs/google-oauth-production.md", "src/server/ILW.Api/BrandEndpoints.cs", "src/client/public/public-brand.css",
    ]
    for filename in required:
        require((ROOT / filename).is_file(), f"missing {filename}")
    manifests = sorted(EXAMPLES.rglob("manifest.json"))
    require(bool(manifests), "no example manifest")
    pages = fields = 0
    for path in manifests:
        page_count, field_count = validate_package(path)
        pages += page_count
        fields += field_count
        manifest = load(path)
        base = EXAMPLES / "rubrics" / manifest["lessonId"] / f"v{manifest['version']}"
        corpus, tutor = base.with_suffix(".corpus.json"), base.with_suffix(".tutor.json")
        if corpus.is_file() or tutor.is_file():
            audit_tutor(path, base.with_suffix(".json"), corpus, tutor)
    op = validator("durable-operation.schema.json")
    message = load(EXAMPLES / "mutation.example.json")
    op.validate(message)
    negative = copy.deepcopy(message)
    negative["actorRole"] = "teacher"
    require(not op.is_valid(negative), "operation accepted arbitrary trusted actor")
    bad_manifest = load(manifests[0])
    bad_manifest["pages"][0]["pdf"] = "../secret.pdf"
    require(not validator("lesson-manifest.schema.json").is_valid(bad_manifest), "unsafe file path accepted")
    bad_page = load(manifests[0].parent / load(manifests[0])["pages"][0]["metadata"])
    bad_page["fields"][0]["type"] = "arbitrary-script"
    require(not validator("page-metadata.schema.json").is_valid(bad_page), "unsupported field accepted")
    spatial_v = validator("tutor-spatial-page.schema.json")
    unit_pack_v = validator("pedagogy-unit-pack.schema.json")
    review_v = validator("pedagogy-review-report.schema.json")
    require(not spatial_v.is_valid({"schemaVersion": 1, "lessonId": "x", "version": 1, "pageId": "p001", "controls": [{"controlId": "c1", "kind": "word", "label": "w", "regions": [{"x": 0.9, "y": 0.9, "width": 0.3, "height": 0.1}], "protectionZone": "PASSAGE", "tier": "scripted", "answerLeak": "A"}]}), "spatial schema accepted answerLeak")
    _ = (unit_pack_v, review_v)
    tasks = verify_tasks()
    links = check_links()
    print(f"PASS: {len(required)} required files; {len(manifests)} example packages; {pages} page assets; {fields} fields")
    print("PASS: lesson, operation and Tutor schemas; linked private corpus audit; three negative schema checks")
    print(f"PASS: {tasks} task IDs, dependencies acyclic, all FRs mapped; {links} local Markdown links")
    print("Bootstrap only: no app runtime, real media, database or production deployment was tested.")


if __name__ == "__main__":
    main()
