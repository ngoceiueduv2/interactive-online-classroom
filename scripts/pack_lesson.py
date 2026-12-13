"""Build an immutable lesson package from a PDF or a directory of page images."""
from __future__ import annotations

import argparse
import json
import re
from shutil import copyfile
from pathlib import Path
from tempfile import TemporaryDirectory

from pypdf import PdfReader, PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject, NumberObject

from check_project import load, require, validate_package


def jpeg_frame(data: bytes) -> tuple[int, int, int]:
    require(data.startswith(b"\xff\xd8"), "expected a JPEG image")
    offset = 2
    while offset < len(data) and data[offset] == 0xFF:
        while offset < len(data) and data[offset] == 0xFF:
            offset += 1
        if offset + 2 >= len(data) or data[offset] in (0xD9, 0xDA):
            break
        marker = data[offset]
        offset += 1
        length = int.from_bytes(data[offset:offset + 2], "big")
        require(length >= 2 and offset + length <= len(data), "invalid JPEG segment")
        if marker in (0xC0, 0xC1, 0xC2):
            require(length >= 8 and data[offset + 2] == 8, "expected an 8-bit JPEG frame")
            height = int.from_bytes(data[offset + 3:offset + 5], "big")
            width = int.from_bytes(data[offset + 5:offset + 7], "big")
            channels = data[offset + 7]
            require(width > 0 and height > 0 and channels in (1, 3), "expected grayscale or RGB JPEG")
            return width, height, channels
        offset += length
    raise ValueError("JPEG frame information not found")


def add_jpeg_page(writer: PdfWriter, path: Path) -> None:
    data = path.read_bytes()
    width, height, channels = jpeg_frame(data)
    page_width = 612
    page_height = page_width * height / width
    page = writer.add_blank_page(page_width, page_height)
    image = DecodedStreamObject()
    image.set_data(data)
    image.update({
        NameObject("/Type"): NameObject("/XObject"),
        NameObject("/Subtype"): NameObject("/Image"),
        NameObject("/Filter"): NameObject("/DCTDecode"),
        NameObject("/Width"): NumberObject(width),
        NameObject("/Height"): NumberObject(height),
        NameObject("/BitsPerComponent"): NumberObject(8),
        NameObject("/ColorSpace"): NameObject("/DeviceGray" if channels == 1 else "/DeviceRGB"),
    })
    page[NameObject("/Resources")] = DictionaryObject({
        NameObject("/XObject"): DictionaryObject({NameObject("/PageImage"): writer._add_object(image)}),
    })
    content = DecodedStreamObject()
    content.set_data(f"q {page_width} 0 0 {page_height:.8f} 0 0 cm /PageImage Do Q\n".encode("ascii"))
    page.replace_contents(content)


def write_json(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def book_sections(layout: dict, page_ids: set[str], *, allow_partial: bool = False) -> list[dict]:
    sections = []
    for section in layout.get("sections", []):
        number = section["sourcePage"]
        require(type(number) is int and number > 0, "section sourcePage must be positive")
        page_id = f"p{number:03d}"
        if allow_partial and page_id not in page_ids:
            continue
        sections.append({"id": section["id"], "label": section["label"], "pageId": page_id})
    return sections


def pack(source: Path, layout_path: Path, output: Path, audio_source: Path | None = None,
         *, keep_images: bool = False, video_source: Path | None = None) -> tuple[Path, int, int]:
    layout = load(layout_path)
    lesson_id = layout["lessonId"]
    version = layout["version"]
    require(isinstance(lesson_id, str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,99}", lesson_id) is not None,
            "invalid lesson ID")
    require(type(version) is int and 1 <= version <= 2_147_483_647, "expected a positive lesson version")
    require(source.is_dir() or source.is_file() and source.suffix.lower() == ".pdf",
            "source must be a PDF or a directory of page images")
    require(not keep_images or source.is_dir(), "provide a directory to preserve original image pages")
    target = output / lesson_id / f"v{version}"
    require(not target.exists(), "version already exists; select a new version")
    require(isinstance(layout["pages"], list) and bool(layout["pages"]), "select at least one source page")
    reader = None if source.is_dir() else PdfReader(source, strict=True)
    require(reader is None or not reader.is_encrypted, "the source PDF is encrypted")

    target.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=".lesson-", dir=target.parent) as staging:
        folder = Path(staging) / lesson_id / target.name
        folder.mkdir(parents=True)
        manifest = {"schemaVersion": 1, "lessonId": lesson_id, "version": version, "title": layout["title"], "pages": []}
        seen: set[int] = set()
        for entry in layout["pages"]:
            number = entry["sourcePage"]
            require(type(number) is int and number > 0 and number not in seen, "source page numbers must be positive and unique")
            seen.add(number)
            page_id = f"p{number:03d}"
            pdf_name, metadata_name = f"{page_id}.pdf", f"{page_id}.json"
            reference = {"id": page_id, "metadata": metadata_name}
            if "label" in entry:
                reference["label"] = entry["label"]
            for key, extension, media_source in (("audio", "mp3", audio_source), ("video", "mp4", video_source)):
                if key not in entry:
                    continue
                require(media_source is not None and media_source.is_dir(), f"provide the source {key} directory")
                for clip in entry[key]:
                    name = clip["file"]
                    require(isinstance(name, str) and re.fullmatch(rf"[A-Za-z0-9][A-Za-z0-9_-]{{0,96}}\.{extension}", name) is not None,
                            f"expected a safe {extension.upper()} filename")
                    if not (folder / name).exists():
                        copyfile(media_source / name, folder / name)
                reference[key] = entry[key]
            manifest["pages"].append(reference)
            if keep_images:
                filename = entry.get("sourceFile", f"{number}.jpg")
                require(isinstance(filename, str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,180}\.(png|jpe?g|webp|svg)", filename, re.IGNORECASE),
                        "expected an original image filename")
                image = source / filename
                reference["image"] = page_id + image.suffix.lower()
                copyfile(image, folder / reference["image"])
            else:
                reference["pdf"] = pdf_name
                writer = PdfWriter()
                if reader is None:
                    add_jpeg_page(writer, source / f"{number}.jpg")
                else:
                    require(number <= len(reader.pages), f"source PDF has no page {number}")
                    page = writer.add_page(reader.pages[number - 1], excluded_keys=("/Annots", "/AA"))
                    if page.rotation:
                        page.transfer_rotation_to_content()
                writer.write(folder / pdf_name)
            metadata = {
                "schemaVersion": 1, "lessonId": lesson_id, "version": version,
                "pageId": page_id, "fields": entry.get("fields", []),
            }
            if "exercises" in entry:
                metadata["exercises"] = entry["exercises"]
            write_json(folder / metadata_name, metadata)
            if "spatial" in entry:
                spatial_name = f"{page_id}-spatial.json"
                spatial_data = entry["spatial"]
                if isinstance(spatial_data, str):
                    spatial_data = load(layout_path.parent / spatial_data)
                for ctrl in spatial_data.get("controls", []):
                    word_audio = ctrl.get("wordAudioFile")
                    if word_audio:
                        require(audio_source is not None and audio_source.is_dir(), "provide the source audio directory for wordAudioFile")
                        require(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,96}\.mp3", word_audio) is not None, "expected a safe MP3 filename")
                        if not (folder / word_audio).exists():
                            copyfile(audio_source / word_audio, folder / word_audio)
                write_json(folder / spatial_name, {
                    **spatial_data,
                    "schemaVersion": 1,
                    "lessonId": lesson_id,
                    "version": version,
                    "pageId": page_id,
                })
                reference["spatial"] = spatial_name
        sections = book_sections(layout, {page["id"] for page in manifest["pages"]})
        if sections:
            manifest["sections"] = sections
        write_json(folder / "manifest.json", manifest)
        pages, fields = validate_package(folder / "manifest.json")
        folder.rename(target)
    return target, pages, fields


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--layout", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--audio-source", type=Path)
    parser.add_argument("--video-source", type=Path)
    parser.add_argument("--keep-images", action="store_true", help="preserve original JPEG, PNG, WebP or SVG page files")
    args = parser.parse_args()
    target, pages, fields = pack(args.source, args.layout, args.output, args.audio_source,
                                 keep_images=args.keep_images, video_source=args.video_source)
    print(f"Packed {pages} validated pages and {fields} fields into {target}")


if __name__ == "__main__":
    main()
